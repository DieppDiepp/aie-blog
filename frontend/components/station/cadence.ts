// One canvas can be invalidated by a scene during its own paint. Share a
// single cancellable frame across controls, worker completions and animation.
export class FrameQueue {
  private raf?: number;
  private timer?: number;
  private disposed = false;
  private previous = -Infinity;
  private lead = 12;
  sleeping = false;
  constructor(
    private readonly paint: FrameRequestCallback,
    private readonly host: Window,
  ) {}
  get pending() {
    return this.raf !== undefined;
  }
  private readonly deliver = (time: number) => {
    this.raf = undefined;
    // A 12 ms lead can wake two or three refreshes early on fast panels.
    // Learn from adjacent frames only, ignoring the longer ambient waits.
    // Leave room for timer jitter, including when switching displays.
    const interval = time - this.previous;
    this.previous = time;
    if (interval > 2 && interval < 20)
      this.lead = Math.max(5.5, Math.min(12, interval * 0.75));
    this.sleeping = false;
    if (!this.disposed && !this.host.document.hidden) this.paint(time);
  };
  private readonly enqueue = () => {
    this.timer = undefined;
    if (!this.disposed && !this.pending && !this.host.document.hidden)
      this.raf = this.host.requestAnimationFrame(this.deliver);
  };
  request() {
    if (this.timer !== undefined) this.host.clearTimeout(this.timer);
    this.sleeping = false;
    this.enqueue();
  }
  // A frame already requested by input takes priority over an ambient timer.
  defer(now: number, wait: number) {
    if (
      this.pending ||
      this.timer !== undefined ||
      this.disposed ||
      this.host.document.hidden
    )
      return;
    if (wait <= 0) return this.request();
    this.sleeping = true;
    if (!Number.isFinite(wait)) return;
    const delay = now + wait - this.host.performance.now() - this.lead;
    if (delay > 3) this.timer = this.host.setTimeout(this.enqueue, delay);
    else this.enqueue();
  }
  dispose() {
    this.disposed = true;
    if (this.timer !== undefined) this.host.clearTimeout(this.timer);
    if (this.raf !== undefined) this.host.cancelAnimationFrame(this.raf);
    this.raf = this.timer = undefined;
  }
}

// The browser may accept a long run of WebGL commands faster than it
// can present them. In particular, unloading the old page can wait for
// that entire run. Keep two outdoor frames in flight, without waiting on
// the main thread or changing the cadence of the walker.
export class WalkSubmissions {
  private gl?: WebGL2RenderingContext;
  private readonly pending: WebGLSync[] = [];
  private fenced = false;
  private lastPoll?: number;
  private stalled = 0;
  private reserveUntil = 0;
  private idle = 0;
  private missed = 0;
  interval = 0;

  constructor(
    context: WebGLRenderingContext | WebGL2RenderingContext,
    private opening = false,
  ) {
    if (
      "fenceSync" in context &&
      typeof context.fenceSync === "function" &&
      typeof context.clientWaitSync === "function" &&
      typeof context.deleteSync === "function"
    )
      this.gl = context;
  }

  private retire(gl: WebGL2RenderingContext, now: number) {
    const oldest = this.pending[0];
    try {
      const state = gl.clientWaitSync(oldest, 0, 0);
      if (state === gl.TIMEOUT_EXPIRED) {
        // A cold shader can leave a multi-second gap between two RAFs.
        // Only sustained polling indicates a stuck fence. One long gap
        // must not switch off the limit for the rest of the visit.
        if (this.lastPoll !== undefined)
          this.stalled += Math.min(100, now - this.lastPoll);
        this.lastPoll = now;
        // Don't fill both slots with idle animation on a backed-up GPU.
        // Leave one available for new input and less work for a reload.
        if (this.stalled >= 100) this.reserveUntil = now + 1000;
        // Early shader setup lets the CPU submit the first frame well
        // before the GPU has finished its cold pipelines. Keep the normal
        // broken-fence escape for every subsequent frame.
        if (this.stalled < (this.opening ? 5000 : 1500)) return false;
      } else if (
        state === gl.ALREADY_SIGNALED ||
        state === gl.CONDITION_SATISFIED
      ) {
        gl.deleteSync(oldest);
        this.pending.shift();
        this.opening = false;
        this.lastPoll = undefined;
        this.stalled = 0;
        return true;
      }
    } catch {
      // Broken sync support must never keep the last frame on screen.
    }
    this.dispose();
    return true;
  }

  // Only due paints reach here. Budget against actual submissions, never
  // the quick CPU-only updates in between. A parked clock starts afresh.
  begin(now: number, interval: number, ambient = false) {
    if (!interval) this.missed = 0;
    // While the first frame is unfinished, keep slot two free for input.
    const limit = ambient && (this.opening || now < this.reserveUntil) ? 1 : 2;
    // At most two non-blocking polls when returning from movement.
    // A failed poll disposes the queue, including any remaining fence.
    while (this.gl && this.pending.length >= limit) {
      if (!this.retire(this.gl, now)) {
        this.missed += interval;
        return false;
      }
    }
    // A sustained backlog is pressure even when presentations are over
    // 500 ms apart. Preserve the usual exclusion for isolated JS stalls.
    this.interval = this.missed ? Math.min(500, this.missed + interval) : interval;
    this.missed = 0;
    return true;
  }

  get hasFrame() {
    return this.fenced;
  }

  // Optional room work can use spare time after begin(). Never consume
  // a fence or alter the input budget. A full queue needs no extra poll.
  get drained() {
    const gl = this.gl;
    if (!gl || !this.fenced || this.pending.length > 1 || gl.isContextLost())
      return false;
    if (!this.pending.length) return true;
    try {
      const state = gl.clientWaitSync(this.pending[0], 0, 0);
      return state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED;
    } catch {
      return false;
    }
  }

  // Under pressure only, batch a few unobservable ambient updates.
  // Input always gets its own dt, never the accumulated idle time.
  step(dt: number, ambient: boolean) {
    if (!ambient) {
      this.idle = 0;
      return dt;
    }
    this.idle += dt;
    if (this.lastPoll !== undefined && this.idle < 0.05) return -1;
    const seconds = Math.min(0.1, this.idle);
    this.idle = 0;
    return seconds;
  }

  submitted() {
    const gl = this.gl;
    if (!gl) return;
    try {
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (fence) {
        this.pending.push(fence);
        this.fenced = true;
        return;
      }
    } catch {
      // Some implementations expose the API but cannot allocate a sync.
    }
    this.dispose();
  }

  reset() {
    const gl = this.gl;
    if (gl && !gl.isContextLost())
      for (const fence of this.pending) {
        try {
          gl.deleteSync(fence);
        } catch {
          this.gl = undefined;
        }
      }
    if (this.pending.length) this.opening = false;
    this.pending.length = 0;
    this.fenced = false;
    this.reserveUntil = 0;
    this.missed = this.interval = this.idle = this.stalled = 0;
    this.lastPoll = undefined;
  }

  dispose() {
    this.reset();
    this.gl = undefined;
  }
}

export function previewRate(
  pavilion: "desk" | "lab" | "sky" | "plaza",
  quality: "auto" | "light" | "sharp",
  limited: boolean,
  reduced: boolean,
  focused: boolean,
) {
  if (reduced || !focused || pavilion === "desk") return 0;
  if (quality === "sharp") return 24;
  if (quality === "light" || limited) return 12;
  return pavilion === "lab" ? 20 : 12;
}

// After docking, only the model moves. Give the laboratory a faster beat
// for its projectile. Orbit input and actual page turns always lead.
export class PreviewClock {
  private painted?: number;
  private due = 0;
  private quietAt = 0;
  private rotated = false;
  moving = false;
  wait = 0;
  reset() {
    this.painted = undefined;
    this.due = this.quietAt = 0;
    this.rotated = this.moving = false;
    this.wait = 0;
  }
  rotate() {
    this.rotated = true;
  }
  tick(
    now: number,
    dirty: boolean,
    turning: boolean,
    rate: ReturnType<typeof previewRate>,
  ) {
    const force =
      dirty || this.rotated || turning || this.painted === undefined;
    if (!force && ((rate === 0 && !this.moving) || now + 0.5 < this.due)) {
      this.wait = rate === 0 && !this.moving ? Infinity : this.due - now;
      return -1;
    }
    // Do not charge time spent in a menu or an unfocused window.
    const dt =
      this.painted === undefined ||
      this.wait === Infinity ||
      (!rate && !turning)
        ? 0
        : Math.min(0.1, Math.max(0, (now - this.painted) / 1000));
    this.painted = now;
    if (this.rotated) this.quietAt = now + 150;
    this.rotated = false;
    this.moving = turning || now + 0.5 < this.quietAt;
    if (turning) this.due = now;
    else if (!rate) this.due = this.moving ? this.quietAt : Infinity;
    else {
      const period = 1000 / rate;
      this.due =
        !force && now - this.due < period ? this.due + period : now + period;
    }
    this.wait = this.due - now;
    return dt;
  }
}

// One clock for continuous motion, whether walking or following a mechanism.
// The mechanism can also force a draw for a pick, resize or loading event.
export class MotionClock {
  private skipped = 0;
  private parked = true;
  interval = 0;

  park() {
    this.skipped = this.interval = 0;
    this.parked = true;
  }

  tick(elapsed: number, mode: "auto" | "light" | "sharp", force = false) {
    this.interval = 0;
    if (this.parked || elapsed <= 0) {
      this.parked = false;
      this.skipped = 0;
      return Math.max(0, Math.min(elapsed, 1000 / 60));
    }
    // Auto keeps 60/90 Hz and pairs refreshes at 120/144 Hz.
    const minPeriod = mode === "light" ? 19 : mode === "auto" ? 9.25 : 0;
    const dt = elapsed + this.skipped;
    if (!force && dt < minPeriod) {
      this.skipped = dt;
      return -1;
    }
    // Count late frames in Auto, but exclude Light's intentional wait.
    this.interval = mode === "light" ? elapsed : dt;
    this.skipped = 0;
    return dt;
  }
}

// Camera input arrives faster than many screens can present. Accumulate
// the pose outside this clock and keep the last update pending across a
// skipped refresh. The preview clock still owns the actual time between
// paints, including the transition back to the slow aerial orbit.
export class TourClock {
  private readonly motion = new MotionClock();
  private readonly preview = new PreviewClock();
  private pending = false;
  private continuous = false;
  wait = 0;
  interval = 0;

  get moving() {
    return this.preview.moving;
  }
  reset() {
    this.motion.park();
    this.preview.reset();
    this.pending = this.continuous = false;
    this.wait = this.interval = 0;
  }
  adjust() {
    this.pending = true;
  }
  tick(
    now: number,
    elapsed: number,
    quality: "auto" | "light" | "sharp",
    dirty: boolean,
    continuous: boolean,
    rate: ReturnType<typeof previewRate>,
  ) {
    this.interval = 0;
    if (continuous || this.pending) {
      if (this.motion.tick(elapsed, quality, dirty) < 0) {
        this.wait = 0;
        return -1;
      }
      // Sparse drag events and the first frame after a low-rate orbit
      // must never be charged to the walking resolution budget.
      if (continuous && this.continuous) this.interval = this.motion.interval;
    } else this.motion.park();
    this.continuous = continuous;
    if (this.pending) this.preview.rotate();
    this.pending = false;
    const dt = this.preview.tick(now, dirty, continuous, rate);
    this.wait = this.preview.wait;
    return dt;
  }
}

// Read controls every refresh during motion, but avoid submitting two
// near-identical worlds per 60 Hz frame on fast displays. Accumulate only
// skipped *motion* time. An idle interval never becomes a long first step.
export class Cadence {
  private live = false;
  private activeUntil = 0;
  private painted = 0;
  private next = 0;
  private readonly motion = new MotionClock();
  private settled = false;
  wait = 0;
  // Unclamped time between motion paints. A physics step is capped at
  // 100 ms, but the quality controller must still recognise a real stall.
  motionInterval = 0;
  // In first person the exterior simulation and avatar are already
  // stationary. Leave the final frame on screen until input invalidates
  // it. Discard any fractional time from a previous high-refresh frame.
  park() {
    this.live = false;
    this.motion.park();
    this.next = 0;
    this.settled = true;
    this.wait = Infinity;
  }
  get resting() {
    // The archive can prefetch once the camera settles, even though
    // cloth, wildlife, water and the sky are still animating.
    return (this.live || this.next !== 0) && this.painted >= this.activeUntil;
  }
  // The whole plaza shares one canvas. A still camera is not a still
  // scene. Keep the same refresh grouping and adaptive pixel budget
  // across the last pan, idle gestures and the first step of a new run.
  tickWorld(
    now: number,
    elapsed: number,
    moving: boolean,
    mode: "auto" | "light" | "sharp",
    redraw = false,
  ) {
    if (!this.live || elapsed <= 0) {
      this.motion.park();
      this.activeUntil = now;
    }
    this.live = true;
    this.next = this.wait = 0;
    this.settled = false;
    if (moving) this.activeUntil = now + 600;
    const ms = this.motion.tick(elapsed, mode, redraw && !moving);
    this.motionInterval = this.motion.interval;
    if (ms < 0) return -1;
    this.painted = now;
    return Math.min(0.1, ms / 1000);
  }
  tick(
    now: number,
    elapsed: number,
    moving: boolean,
    reduced: boolean,
    mode: "auto" | "light" | "sharp" = "sharp",
    focused = true,
    limited = false,
    redraw = false,
    recovering = false,
    holdingPose = false,
    expressive = false,
  ) {
    this.live = false;
    // When Auto already identified a slow device, pay for the sharper
    // resting image with fewer ambient frames, not fewer movement frames.
    const conserve = mode === "auto" && limited;
    const holdMs = conserve ? 450 : 600;
    this.motionInterval = 0;
    const parked = this.wait === Infinity;
    this.wait = 0;
    const wake = elapsed <= 0 || this.next !== 0 || this.settled;
    // A label, bitmap or resize needs one paint at reading resolution.
    // It must not restart the high-frequency motion interval every time.
    // A held pose still owns a running timer. Coast at ambient speed
    // without sleeping, resizing or sampling the wait as GPU pressure.
    const coast = moving && holdingPose && !recovering && mode !== "sharp";
    const refresh = redraw && (!moving || coast);
    if (refresh && !moving && elapsed <= 0) this.activeUntil = now - 1;
    else if (moving || elapsed <= 0) {
      this.activeUntil = now + holdMs;
      if (!coast || elapsed <= 0) this.next = 0;
      this.settled = false;
    }
    let dt = elapsed;
    // Give cloth and gait 180 ms to settle at movement speed. During
    // the rest of the resize delay, keep input live but paint at 24 Hz.
    const holding = now < this.activeUntil;
    const easing =
      !moving &&
      !recovering &&
      mode !== "sharp" &&
      now >= this.activeUntil - holdMs + 180;
    // A short spoken remark or the end of a blink can outlive the last
    // indoor movement. Keep the sharp frame and pace only the expression.
    const face = expressive && !moving && !reduced && focused;
    if (face || !holding || easing || coast) {
      this.motion.park();
      const delay =
        mode === "light" || conserve ? 0 : mode === "auto" ? 900 : 1900;
      const stop = !holding && (reduced || !focused);
      const deep =
        stop ||
        (face
          ? mode === "light" || conserve
          : !holding && now >= this.activeUntil + delay);
      const period = 1000 / (deep ? 12 : 24);
      if (!refresh && this.settled && stop) {
        this.wait = Infinity;
        return -1;
      }
      // rAF timestamps can straddle an exact 12 Hz deadline by a fraction
      // of a millisecond. Keep that frame on its intended refresh.
      // A scheduled resize must actually reach its deadline.
      const tolerance = this.next === this.activeUntil ? 0 : 0.5;
      if (!refresh && now + tolerance < this.next && this.settled === deep) {
        this.wait = this.next - now;
        return -1;
      }
      dt = elapsed <= 0 || parked ? 0 : now - this.painted;
      this.next =
        !refresh &&
        this.settled === deep &&
        this.next > 0 &&
        now - this.next < period
          ? this.next + period
          : now + period;
      // Never delay the first sharp paint by a full ambient interval.
      if (holding) this.next = Math.min(this.next, this.activeUntil);
      this.settled = deep;
      this.wait = stop ? Infinity : this.next - now;
    } else {
      if (wake) this.motion.park();
      dt = this.motion.tick(elapsed, mode);
      if (dt < 0) return -1;
      if (moving) this.motionInterval = this.motion.interval;
    }
    this.painted = now;
    return Math.max(0, Math.min(0.1, dt / 1000));
  }
}

// Change resolution only on sustained *active* frames. A static 24 Hz plaza,
// a tab switch or a single shader compile is not a measure of GPU load.
export class RenderBudget {
  private level = 0;
  private still = false;
  get limited() {
    return this.level > 0;
  }
  // A slow pan must not leave the scene blurry indefinitely. Preserve
  // the learned motion level for the next walk, including brief stops.
  settle(value: boolean) {
    if (this.still === value) return false;
    this.still = value;
    return this.level !== 0;
  }
  // A static shot has no following ambient frame. Apply its detail before
  // painting, without letting time spent reading masquerade as GPU load.
  present(
    elapsed: number,
    moving: boolean,
    quality: "auto" | "light" | "sharp",
  ) {
    const resized = this.settle(!moving && quality !== "light");
    return this.sample(elapsed, moving && !resized) || resized;
  }
  reset() {
    this.level = this.stalls = this.pressure = this.spare = 0;
    this.recovery = 2800;
    this.sinceUpgrade = Infinity;
    this.still = false;
  }
  private stalls = 0;
  private pressure = 0;
  private spare = 0;
  private recovery = 2800;
  private sinceUpgrade = Infinity;

  ratio(
    width: number,
    height: number,
    device: number,
    cap: number,
    pixels: number,
  ) {
    const native = Math.min(
      device,
      cap,
      Math.sqrt(pixels / Math.max(1, width * height)),
    );
    if (this.still) return native;
    const floor = Math.min(0.7, native * 0.74);
    return native - ((native - floor) * this.level) / 3;
  }

  sample(elapsed: number, active: boolean) {
    if (!active || elapsed <= 0 || elapsed > 500) {
      this.stalls = this.pressure = this.spare = 0;
      return false;
    }
    // A shader compile can take hundreds of ms. Ignore isolated hitches,
    // but recover even when a slow GPU never produces a sub-160ms frame.
    this.stalls = elapsed > 160 ? this.stalls + 1 : 0;
    if (this.stalls) {
      this.spare = 0;
      if (this.stalls < 4) return false;
      this.pressure = 600;
      this.stalls = 0;
    }
    // Use wall time, so a device running at 20 Hz can react as quickly as
    // one running at 40 Hz. Limit the contribution of a single hitch.
    const time = Math.min(elapsed, 50);
    this.sinceUpgrade += time;
    this.pressure = Math.max(0, this.pressure + (elapsed > 23 ? time : -time));
    this.spare = Math.max(0, this.spare + (elapsed < 19 ? time : -time * 3));
    if (this.level < 3 && this.pressure >= 600) {
      if (this.sinceUpgrade < 1800)
        this.recovery = Math.min(16000, this.recovery * 2);
      this.sinceUpgrade = Infinity;
      this.level++;
    } else if (this.level > 0 && this.spare >= this.recovery) {
      this.level--;
      this.sinceUpgrade = 0;
    } else return false;
    this.pressure = this.spare = 0;
    return true;
  }
}
