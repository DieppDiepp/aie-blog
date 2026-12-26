const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  defaults,
  walkOptions,
  loadOptions,
  saveOptions,
  displayLimit,
  portraitRatio,
  composeWalk,
  WalkMeter,
} = require("./.compiled/walk-options");
const {
  Cadence,
  MotionClock,
  RenderBudget,
  FrameQueue,
  WalkSubmissions,
  PreviewClock,
  previewRate,
} = require("./.compiled/cadence.js");
function testGPU(lag = 0, opening = false) {
  const pending = new Set();
  const waits = [];
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    TIMEOUT_EXPIRED: 2,
    CONDITION_SATISFIED: 3,
    ALREADY_SIGNALED: 4,
    WAIT_FAILED: 5,
    now: 0,
    peak: 0,
    deleted: 0,
    lost: false,
    isContextLost: () => gl.lost,
    fenceSync(kind, flags) {
      const token = { when: gl.now + lag, kind, flags };
      pending.add(token);
      gl.peak = Math.max(gl.peak, pending.size);
      return token;
    },
    clientWaitSync(token, flags, timeout) {
      waits.push({ token, flags, timeout, oldest: pending.values().next().value });
      return token.when <= gl.now ? gl.CONDITION_SATISFIED : gl.TIMEOUT_EXPIRED;
    },
    deleteSync(token) {
      gl.deleted++;
      pending.delete(token);
    },
  };
  return { gl, pending, waits, queue: new WalkSubmissions(gl, opening) };
}

test("outdoor paints poll only the oldest of two fences and never wait on the CPU", () => {
  const { gl, pending, waits, queue } = testGPU(55);
  const painted = [];
  for (let i = 0; i <= 10; i++) {
    gl.now = i * 10;
    if (!queue.begin(gl.now, i ? 10 : 0)) continue;
    painted.push([gl.now, queue.interval]);
    queue.submitted();
  }
  assert.deepEqual(painted, [[0, 0], [10, 10], [60, 50], [70, 10]]);
  assert.equal(gl.peak, 2);
  assert.equal(waits.length, 9);
  for (const { token, flags, timeout, oldest } of waits) {
    assert.equal(token, oldest);
    assert.equal(token.kind, gl.SYNC_GPU_COMMANDS_COMPLETE);
    assert.equal(token.flags, 0);
    assert.equal(flags, 0);
    assert.equal(timeout, 0);
  }
  queue.reset();
  assert.equal(pending.size, 0);
  assert.equal(gl.deleted, painted.length);
  assert.ok(queue.begin(10000, 0));
  assert.equal(queue.interval, 0);
  queue.submitted();
  assert.equal(pending.size, 1);
  queue.dispose();
  queue.dispose();
  assert.equal(pending.size, 0);
  assert.equal(gl.deleted, painted.length + 1);
});

test("opportunistic room links reuse the last outdoor fence without consuming a slot", () => {
  const { gl, queue, pending, waits } = testGPU(45);
  assert.equal(queue.hasFrame, false);
  assert.equal(queue.drained, false);
  queue.submitted();
  assert.equal(queue.hasFrame, true);
  assert.equal(queue.drained, false);
  gl.now = 50;
  assert.ok(queue.drained);
  assert.equal(gl.deleted, 0);
  assert.equal(pending.size, 1);
  gl.lost = true;
  assert.equal(queue.drained, false);
  gl.lost = false;
  queue.submitted();
  assert.equal(queue.drained, false);
  assert.equal(waits.length, 2);
  assert.ok(waits.every((w) => w.flags === 0 && w.timeout === 0));
  assert.ok(queue.begin(51, 16));
  assert.equal(pending.size, 1);
  gl.clientWaitSync = () => { throw Error("broken sync"); };
  assert.equal(queue.drained, false);
  assert.equal(new WalkSubmissions({}).drained, false);
  queue.reset();
  assert.equal(queue.hasFrame, false);
  assert.equal(queue.drained, false);
  queue.dispose();
  assert.equal(pending.size, 0);
});

test("a backed-up idle plaza reserves one slot for the first input, then recovers", () => {
  const { gl, queue, pending, waits } = testGPU(220);
  function frame(now, ambient = true) {
    gl.now = now;
    if (!queue.begin(now, 20, ambient)) return false;
    queue.submitted();
    return true;
  }
  assert.ok(frame(0) && frame(20));
  for (let ms = 40; ms < 240; ms += 20) assert.equal(frame(ms), false);
  assert.equal(pending.size, 1, "the newer frame is still running at 220 ms");
  assert.ok(frame(240));
  assert.equal(pending.size, 1);
  assert.equal(frame(260), false);
  assert.ok(frame(280, false), "W or a fresh camera update uses the spare slot");
  assert.equal(pending.size, 2);
  assert.equal(frame(300, false), false);
  const prior = waits.length;
  assert.ok(frame(510));
  assert.equal(waits.length - prior, 2);
  assert.equal(pending.size, 1);
  assert.ok(frame(1550) && frame(1570), "a single slow compile does not persist");
  assert.equal(pending.size, 2);
  assert.equal(gl.peak, 2);
  for (const w of waits) {
    assert.equal(w.timeout, 0);
    assert.equal(w.token, w.oldest);
  }
  queue.dispose();
});

test("a fresh viewport forgets the idle reserve, including after a lost context", () => {
  for (const lost of [false, true]) {
    const { gl, queue, waits } = testGPU(Infinity);
    queue.submitted();
    queue.submitted();
    for (const now of [10, 70, 130]) assert.equal(queue.begin(now, 60, true), false);
    gl.lost = lost;
    queue.reset();
    gl.lost = false;
    queue.submitted();
    assert.ok(queue.begin(140, 0, true));
    assert.equal(waits.length, 3);
    queue.dispose();
  }
});

test("a fast GPU keeps every due paint at all supported refresh rates", () => {
  for (const hz of [60, 90, 120, 144, 240])
    for (const mode of ["light", "auto", "sharp"]) {
      const { gl, queue } = testGPU(1000 / hz);
      const clock = new Cadence();
      for (let i = 0; i <= hz; i++) {
        gl.now = (1000 * i) / hz;
        const dt = clock.tickWorld(gl.now, i ? 1000 / hz : 0, i < hz / 2, mode);
        if (dt < 0) continue;
        assert.ok(queue.begin(gl.now, clock.motionInterval));
        assert.equal(queue.interval, clock.motionInterval);
        queue.submitted();
      }
      assert.equal(gl.peak, 2);
      queue.dispose();
    }
});

test("a slow GPU does not change a held W, turns around the well, braking or quality feedback", () => {
  const { Walker, spawn } = require("./.compiled/movement");
  function run(delay) {
    const { gl, queue } = testGPU(delay);
    const walker = new Walker({ ...spawn });
    const clock = new Cadence();
    const budget = new RenderBudget();
    let paints = 0;
    const path = [];
    for (let i = 0; i <= 180; i++) {
      gl.now = (1000 * i) / 60;
      if (i === 1) walker.keys.add("w", gl.now);
      if (i === 108) walker.keys.delete("w", gl.now);
      if (i >= 70 && i < 96) walker.pose.yaw += 0.03;
      const dt = clock.tickWorld(gl.now, i ? 1000 / 60 : 0, i < 120, "auto");
      if (dt < 0) continue;
      const paint = queue.begin(gl.now, clock.motionInterval);
      walker.step(dt);
      path.push({ ...walker.pose, keys: walker.keys.directions });
      if (!paint) continue;
      budget.present(queue.interval, true, "auto");
      queue.submitted();
      paints++;
    }
    assert.deepEqual(path.at(-1), path.at(-12));
    assert.equal(path.at(-1).keys, "");
    assert.ok(Math.abs(path[95].x) > 1);
    queue.dispose();
    return { path, paints, limited: budget.limited };
  }
  const fast = run(0);
  const slow = run(120);
  assert.deepEqual(slow.path, fast.path);
  assert.ok(slow.paints < fast.paints / 2);
  assert.equal(slow.limited, true);
  assert.equal(fast.limited, false);
});

test("missing, failed or permanently pending WebGL sync cannot freeze the world", () => {
  const unsupported = new WalkSubmissions({});
  for (let i = 0; i < 10; i++) {
    assert.ok(unsupported.begin(i, 1));
    unsupported.submitted();
  }
  for (const mode of ["create", "null", "poll", "failed", "timeout", "delete"]) {
    const { gl, queue, pending } = testGPU(Infinity);
    const fail = () => { throw Error("sync unavailable"); };
    queue.submitted();
    if (mode === "create") gl.fenceSync = fail;
    if (mode === "null") gl.fenceSync = () => null;
    queue.submitted();
    if (mode === "poll") gl.clientWaitSync = fail;
    if (mode === "failed") gl.clientWaitSync = () => gl.WAIT_FAILED;
    if (mode === "delete") {
      gl.clientWaitSync = () => gl.ALREADY_SIGNALED;
      gl.deleteSync = fail;
    }
    if (mode === "timeout") {
      for (let i = 0; i < 15; i++)
        assert.equal(queue.begin(3500 + i * 100, 100), false);
    }
    for (let i = 0; i < 8; i++) {
      assert.ok(queue.begin(5010 + i * 16, 16), mode);
      queue.submitted();
    }
    if (mode !== "delete") assert.equal(pending.size, 0, mode);
    queue.dispose();
  }
});

test("a cold opening reserves an input slot and survives several seconds of GPU work", () => {
  const { gl, pending, queue, waits } = testGPU(3600, true);
  queue.reset(); // the initial canvas resize precedes any submission
  queue.submitted();
  for (gl.now = 50; gl.now < 3600; gl.now += 50) {
    const input = gl.now === 250;
    const paint = queue.begin(gl.now, 50, !input);
    assert.equal(paint, input);
    if (paint) queue.submitted();
    assert.equal(pending.size, gl.now < 250 ? 1 : 2);
  }
  assert.equal(queue.begin(gl.now, 50, true), false, "second frame still busy");
  assert.equal(pending.size, 1);
  gl.now = 3850;
  assert.ok(queue.begin(gl.now, 50, true));
  queue.submitted();
  assert.equal(pending.size, 1, "a slow first frame must not disable the queue");
  assert.equal(gl.peak, 2);
  assert.ok(waits.every((p) => !p.flags && !p.timeout && p.token === p.oldest));
  queue.dispose();
});

test("the extra startup grace ends on a good fence or resize and always expires", () => {
  for (const mode of ["cold", "warm", "resize"]) {
    const { gl, queue, pending } = testGPU(Infinity, true);
    queue.submitted();
    if (mode === "resize") queue.reset();
    if (mode === "warm") {
      pending.values().next().value.when = 0;
      assert.ok(queue.begin(0, 0, true));
    }
    if (mode !== "cold") {
      queue.submitted();
      assert.ok(queue.begin(10, 10, true), "normal two-frame cadence");
      queue.submitted();
    }
    const limit = mode === "cold" ? 5000 : 1500;
    for (let ms = 0; ms < limit; ms += 100)
      assert.equal(queue.begin(ms + 100, 100, true), false, mode);
    assert.ok(queue.begin(limit + 100, 100, true), mode);
    assert.equal(pending.size, 0);
    queue.dispose();
  }
});

test("a cold shader gap between polls keeps the next reload protected", () => {
  const { gl, queue, pending } = testGPU(5100);
  queue.submitted();
  queue.submitted();
  assert.equal(queue.begin(2878, 17), false);
  // No requests were made during this gap. The second poll is still busy.
  gl.now = 4978;
  assert.equal(queue.begin(4978, 2100), false);
  assert.equal(pending.size, 2);
  gl.now = 5128;
  assert.equal(queue.begin(5128, 150), true);
  queue.submitted();
  assert.equal(pending.size, 2);
  assert.equal(gl.deleted, 1);
  queue.dispose();
});

test("only unseen ambient updates coalesce and never advance the first step", () => {
  const { queue, gl } = testGPU(120);
  queue.submitted();
  queue.submitted();
  const step = (ms, ambient = true) => {
    gl.now = ms;
    queue.begin(ms, 20);
    return queue.step(0.02, ambient);
  };
  assert.equal(step(20), -1);
  assert.equal(step(40), -1);
  assert.equal(step(60), 0.06);
  assert.equal(step(80), -1);
  assert.equal(step(100, false), 0.02);
  assert.equal(step(120), 0.02);
  queue.submitted();
  queue.reset();
  assert.equal(step(140), 0.02);
});

test("a long GPU queue still triggers adaptive detail, a lone script stall does not", () => {
  const { queue, gl } = testGPU(0);
  const fence = gl.fenceSync;
  let due = 0;
  gl.fenceSync = (...args) => {
    const token = fence(...args);
    due = Math.max(due, gl.now) + 650;
    token.when = due;
    return token;
  };
  const budget = new RenderBudget();
  for (let i = 0; i < 4; i++) {
    assert.ok(queue.begin(600 * i, 600));
    budget.present(queue.interval, true, "auto");
  }
  assert.equal(budget.limited, false);
  for (let i = 0; i < 100; i++) {
    gl.now = 2400 + i * 40;
    if (!queue.begin(gl.now, 40)) continue;
    budget.present(queue.interval, true, "auto");
    queue.submitted();
  }
  assert.equal(budget.limited, true);
  queue.dispose();
});

test("a context loss abandons its fences and a replacement starts with an empty queue", () => {
  const lost = testGPU(Infinity);
  lost.queue.submitted();
  lost.queue.submitted();
  assert.equal(lost.queue.begin(100, 17), false);
  lost.gl.lost = true;
  lost.queue.dispose();
  assert.equal(lost.gl.deleted, 0);
  const fresh = testGPU();
  fresh.gl.clientWaitSync = () => fresh.gl.ALREADY_SIGNALED;
  for (let i = 0; i < 5; i++) {
    assert.equal(fresh.queue.begin(i * 16, 16), true);
    assert.equal(fresh.queue.interval, 16);
    fresh.queue.submitted();
  }
  assert.equal(fresh.gl.deleted, 3);
  fresh.queue.dispose();
});

test("portrait resolution supersamples low-density screens within one QHD buffer and leaves motion history alone", () => {
  const budget = new RenderBudget();
  for (let i = 0; i < 50; ++i) budget.sample(44, true);
  assert.equal(budget.limited, true);
  const walk = () => budget.ratio(1920, 1080, 1, 1.35, 2304000);
  const moving = walk();
  for (const [w, h, dpr] of [
    [1920, 1080, 1],
    [390, 844, 3],
    [844, 390, 3],
    [1536, 864, 2],
    [2560, 1440, 1],
    [3840, 2160, 2],
  ]) {
    const ratio = portraitRatio(w, h, dpr);
    const pixels = Math.floor(w * ratio) * Math.floor(h * ratio);
    assert.ok(pixels <= 3686400);
    assert.ok(pixels > Math.min(w * h * Math.min(1.6, dpr) ** 2, 1800000));
  }
  assert.equal(portraitRatio(390, 844, 3), 2.5);
  assert.equal(portraitRatio(1920, 1080, 1), 1.25);
  assert.equal(portraitRatio(3840, 2160, 2), 2 / 3);
  assert.equal(walk(), moving);
});

test("the live plaza keeps the same cadence through a ten-second camera stop, then parks on blur", () => {
  for (const hz of [60, 90, 120, 144, 240])
    for (const mode of ["auto", "light", "sharp"]) {
      const c = new Cadence(),
        step = 1000 / hz;
      const samples = [0, 0, 0];
      for (let i = 0; i < hz * 14; i++) {
        const phase = i < hz * 2 ? 0 : i < hz * 12 ? 1 : 2;
        const dt = c.tickWorld(i * step, i ? step : 0, phase !== 1, mode);
        if (dt < 0) continue;
        assert.ok(dt <= 0.034);
        samples[phase]++;
        if (i > hz * 3) assert.equal(c.resting, phase === 1);
      }
      const [pan, rest, resume] = samples;
      assert.ok(
        pan >= 60 &&
          Math.abs(pan * 5 - rest) <= 5 &&
          Math.abs(pan - resume) <= 1,
      );
      c.tick(15000, 1000, false, false, mode, false);
      c.tick(16000, 1000, false, false, mode, false);
      assert.equal(c.wait, Infinity);
      const dt = c.tickWorld(20000, 4000, false, mode);
      assert.ok(dt >= 0 && dt <= 1 / 60);
      assert.equal(c.motionInterval, 0);
    }
});

test("a single frame wins over ambient waits, re-entrant requests and disposal, even with a zero handle", () => {
  let clock = 0,
    serial = 0,
    paints = 0;
  const frames = new Map(),
    timers = new Map();
  function schedule(queue, cb) {
    const n = serial++;
    queue.set(n, cb);
    return n;
  }
  function run(queue, time) {
    clock = time;
    assert.equal(queue.size, 1);
    const [[id, cb]] = queue;
    queue.delete(id);
    cb(time);
  }
  const host = {
    document: { hidden: false },
    performance: { now: () => clock },
    requestAnimationFrame: (cb) => schedule(frames, cb),
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout: (cb, ms) => {
      assert.ok(ms > 0 && Number.isFinite(ms));
      return schedule(timers, cb);
    },
    clearTimeout: (id) => timers.delete(id),
  };
  const q = new FrameQueue((now) => {
    if (++paints === 1) {
      q.request();
      q.request();
    }
    q.defer(now, 80);
  }, host);
  q.request();
  q.request();
  run(frames, 16);
  assert.ok(q.pending && !q.sleeping);
  assert.equal(timers.size, 0);
  run(frames, 32);
  assert.ok(q.sleeping && !q.pending);
  assert.equal(timers.size, 1);
  q.request();
  assert.equal(timers.size, 0);
  run(frames, 48);
  run(timers, 116);
  assert.ok(q.sleeping && q.pending);
  q.request();
  host.document.hidden = true;
  run(frames, 128);
  assert.equal(paints, 3);
  q.request();
  assert.equal(frames.size, 0);
  host.document.hidden = false;
  q.defer(128, Infinity);
  assert.ok(q.sleeping && !q.pending && !timers.size);
  q.request();
  run(frames, 900);
  assert.equal(timers.size, 1);
  q.dispose();
  assert.equal(timers.size, 0);
  const other = new FrameQueue(() => assert.fail(), host);
  other.request();
  other.dispose();
  other.request();
  assert.equal(frames.size, 0);
});

test("ambient timers avoid redundant refreshes on fast panels and yield to input", () => {
  for (const hz of [60, 90, 120, 144, 165, 240]) {
    for (const latency of [0, 2, 5]) {
      const clock = new Cadence(),
        frame = 1000 / hz;
      let now = 0,
        last = 0,
        due,
        timer,
        raf;
      let callbacks = 0,
        paints = 0,
        resumed = false;
      const host = {
        document: { hidden: false },
        performance: { now: () => now },
        requestAnimationFrame(fn) {
          assert.equal(raf, undefined);
          raf = fn;
          return 1;
        },
        setTimeout(fn, delay) {
          assert.equal(timer, undefined);
          due = now + Math.trunc(delay) + latency;
          timer = fn;
          return 2;
        },
        clearTimeout() {
          timer = undefined;
        },
      };
      const queue = new FrameQueue((t) => {
        const dt = clock.tick(t, t - last, resumed || t < 1000, false, "auto");
        last = t;
        if (resumed) {
          assert.ok(dt >= 0 && dt <= 1 / 60);
          return;
        }
        if (t >= 3000) {
          callbacks++;
          if (dt >= 0) paints++;
        }
        queue.defer(t, clock.wait);
      }, host);
      queue.request();
      for (let i = 0; i < 13 * hz; i++) {
        if (timer && due < i * frame) {
          now = due;
          const fire = timer;
          timer = undefined;
          fire();
        }
        now = i * frame;
        if (raf) {
          const draw = raf;
          raf = undefined;
          draw(now);
        }
      }
      assert.equal(paints, 120);
      assert.ok(callbacks <= paints * ([60, 120, 144].includes(hz) ? 1 : 2));
      resumed = true;
      queue.request();
      assert.equal(timer, undefined);
      assert.ok(queue.pending);
      raf(now + frame);
      assert.equal(last, now + frame);
    }
  }
});

test("ambient invalidations paint immediately without rearming a burst of motion frames", () => {
  for (const hz of [60, 90, 120, 144, 240]) {
    const c = new Cadence(),
      frame = 1000 / hz;
    let draws = 0,
      background = 0;
    for (let i = 0; i < hz * 30; i++) {
      const focused = i < hz * 20;
      const redraw = i % (hz * 2) === 0;
      const dt = c.tick(
        i * frame,
        i ? frame : 0,
        false,
        false,
        "auto",
        focused,
        false,
        redraw,
      );
      if (redraw) assert.ok(dt >= 0 && c.resting);
      if (dt >= 0) focused ? draws++ : background++;
    }
    assert.ok(draws >= 240 && draws <= 264);
    assert.equal(background, 5);
    assert.equal(c.wait, Infinity);
    assert.equal(
      c.tick(60000, 30000, false, false, "auto", true, false, true),
      0,
    );
    assert.ok(c.resting && Number.isFinite(c.wait));
    assert.ok(c.tick(60001, 1, true, false, "auto", true, false, true) > 0);
    assert.equal(c.wait, 0);
    assert.equal(c.resting, false);
  }
});

test("docked instruments reserve native input and page turns while idle rates follow quality and focus", () => {
  for (const id of ["lab", "plaza", "sky", "desk"]) {
    for (const q of ["auto", "sharp", "light"]) {
      assert.equal(previewRate(id, q, false, true, true), 0);
      assert.equal(previewRate(id, q, false, false, false), 0);
      const rate = previewRate(id, q, false, false, true);
      assert.equal(
        rate,
        id === "desk"
          ? 0
          : q === "sharp"
            ? 24
            : q === "auto" && id === "lab"
              ? 20
              : 12,
      );
      if (id !== "desk")
        assert.equal(previewRate(id, "auto", true, false, true), 12);
      for (const hz of [60, 144, 240]) {
        const clock = new PreviewClock();
        let draws = 0,
          seconds = 0;
        for (let i = 0; i <= hz * 10; i++) {
          const dt = clock.tick((i * 1000) / hz, i === 0, false, rate);
          if (dt < 0) continue;
          draws++;
          seconds += dt;
        }
        assert.equal(draws, 1 + rate * 10);
        assert.ok(Math.abs(seconds - (rate ? 10 : 0)) < 0.001);
        assert.equal(clock.tick(10001, true, false, 0), 0);
        assert.equal(clock.wait, Infinity);
        assert.equal(clock.tick(50000, true, false, rate), 0);
        clock.rotate();
        assert.ok(clock.tick(50001, false, false, rate) >= 0);
        assert.ok(clock.moving);
        clock.rotate();
        assert.ok(clock.tick(50010, false, false, rate) >= 0);
        assert.ok(clock.tick(50180, false, false, rate) >= 0);
        assert.ok(!clock.moving);
      }
    }
  }
  const book = new PreviewClock();
  assert.equal(book.tick(1, true, false, 0), 0);
  assert.equal(book.tick(60000, true, true, 0), 0);
  assert.equal(book.tick(60016, false, true, 0), 0.016);
  assert.equal(book.wait, 0);
  assert.ok(book.moving);
  assert.equal(book.tick(60032, false, false, 0), 0);
  assert.ok(!book.moving);
  assert.equal(book.wait, Infinity);
  book.reset();
  assert.equal(book.tick(61000, false, false, 12), 0);
});
test("movement readings count only submitted views and keep the last buffer size and any long gap", () => {
  for (const [hz, rate] of [
    [60, 60],
    [90, 90],
    [120, 60],
    [144, 72],
    [240, 80],
  ]) {
    const report = new WalkMeter(),
      cadence = new Cadence();
    let previous;
    for (let i = 0; i < hz * 6; i++) {
      const now = (1000 * i) / hz;
      const dt = cadence.tick(now, i ? 1000 / hz : 0, true, false, "auto");
      if (dt < 0) continue;
      if (previous !== undefined)
        report.record(now - previous, 1920, 1080, "auto");
      previous = now;
    }
    const before = report.snapshot();
    assert.equal(before.rate, rate);
    assert.equal(before.longest, Math.round(1000 / rate));
    assert.ok(Math.abs(before.seconds - 240 / rate) < 0.001);
    report.record(134, 1400, 788, "auto");
    const slow = report.snapshot();
    assert.equal(slow.longest, 134);
    assert.ok(slow.rate < rate);
    assert.deepEqual([slow.width, slow.height], [1400, 788]);
    assert.equal(before.width, 1920);
    for (let k = 0; k < 240; k++)
      report.record(1000 / rate, 1920, 1080, "auto");
    assert.deepEqual(report.snapshot(), before);
  }
});

test("a new quality gets a fresh sample and old stalls expire after five seconds of motion", () => {
  const report = new WalkMeter();
  for (const invalid of [-1, 0, NaN, Infinity])
    report.record(invalid, 1, 1, "light");
  assert.equal(report.snapshot(), undefined);
  report.record(410, 390, 844, "light");
  for (let i = 0; i < 125; i++) report.record(40, 330, 717, "light");
  assert.deepEqual(report.snapshot(), {
    quality: "light",
    width: 330,
    height: 717,
    seconds: 5,
    rate: 25,
    longest: 40,
  });
  for (let i = 0; i < 49; i++) report.record(10, 780, 1688, "sharp");
  assert.equal(report.snapshot(), undefined);
  report.record(10, 780, 1688, "sharp");
  assert.deepEqual(report.snapshot(), {
    quality: "sharp",
    width: 780,
    height: 1688,
    seconds: 0.5,
    rate: 100,
    longest: 10,
  });
});
test("auto pacing preserves full walking time when it combines fast refreshes", () => {
  for (const [hz, hits] of [
    [30, 30],
    [60, 60],
    [90, 90],
    [120, 60],
    [144, 72],
    [165, 82.5],
    [240, 80],
  ]) {
    for (const quality of ["auto", "sharp", "light"]) {
      const c = new Cadence(),
        frame = 1000 / hz;
      c.tick(0, 0, true, false, quality);
      let n = 0,
        sum = 0;
      for (let i = 1; i <= hz * 4; i++) {
        const dt = c.tick(frame * i, frame, true, false, quality);
        assert.equal(c.wait, 0);
        if (dt < 0) continue;
        n++;
        sum += dt;
      }
      assert.ok(Math.abs(4 - sum) < 0.04);
      if (quality === "auto") assert.equal(n, hits * 4);
      if (quality === "sharp") assert.equal(n, hz * 4);
      if (quality === "light") assert.ok(n <= 4 * 53);
    }
  }
});
test("a pick or resize interrupts a paired refresh without losing time or billing the next gesture for sleep", () => {
  const clock = new MotionClock();
  assert.equal(clock.tick(0, "auto"), 0);
  assert.equal(clock.tick(4, "auto"), -1);
  assert.equal(clock.tick(4, "auto", true), 8);
  assert.equal(clock.interval, 8);
  assert.equal(clock.tick(5, "auto"), -1);
  assert.equal(clock.tick(20, "auto"), 25);
  assert.equal(clock.interval, 25);
  assert.equal(clock.tick(6, "auto"), -1);
  clock.park();
  assert.equal(clock.tick(60000, "auto", true), 1000 / 60);
  assert.equal(clock.interval, 0);
  assert.equal(clock.tick(6, "auto"), -1);
  assert.equal(clock.tick(0, "auto"), 0);
  assert.equal(clock.tick(5, "auto"), -1);
  assert.equal(clock.tick(5, "auto"), 10);
  assert.equal(clock.tick(16, "light"), -1);
  assert.equal(clock.tick(16, "light"), 32);
  assert.equal(clock.interval, 16);
});

test("Auto samples complete motion intervals without billing idle waits or the Light cap", () => {
  for (const [mode, pattern, slow] of [
    ["auto", [1000 / 120, 1000 / 60], true],
    ["auto", [1000 / 144], false],
    ["auto", [1000 / 120], false],
    ["light", [1000 / 60], false],
    ["sharp", [1000 / 60], false],
  ]) {
    const c = new Cadence(),
      budget = new RenderBudget();
    const ratio = () => budget.ratio(1920, 1080, 1, 1.35, 2304000);
    c.tick(0, 0, true, false, mode);
    let now = 0;
    for (let i = 0; now < 850; i++) {
      const elapsed = pattern[i % pattern.length];
      now += elapsed;
      if (c.tick(now, elapsed, true, false, mode) < 0) {
        assert.equal(c.motionInterval, 0);
        continue;
      }
      if (slow) assert.ok(Math.abs(c.motionInterval - 25) < 1e-6);
      budget.present(c.motionInterval, true, mode);
    }
    assert.equal(ratio(), slow ? 0.9 : 1);
    budget.present(0, false, mode);
    assert.equal(ratio(), 1);
    c.park();
    c.tick(now + 250, 250, true, false, mode);
    assert.equal(c.motionInterval, 0);
    const physics = c.tick(now + 500, 250, true, false, mode);
    assert.equal(physics, 0.1);
    assert.equal(c.motionInterval, 250);
  }
});
test("static interiors park until the next input without consuming the wait or a skipped high-refresh frame", () => {
  for (const mode of ["auto", "sharp", "light"]) {
    for (const hz of [30, 60, 90, 144, 240]) {
      const c = new Cadence();
      c.tick(100, 0, true, false, mode);
      c.tick(104, 4, true, false, mode);
      c.park();
      assert.equal(c.wait, Infinity);
      const first = c.tick(20104, 20000, true, false, mode);
      assert.equal(first, 1 / 60);
      assert.equal(c.wait, 0);
      c.park();
      const after = c.tick(20104 + 1000 / hz, 1000 / hz, true, false, mode);
      assert.ok(Math.abs(after - Math.min(1 / 60, 1 / hz)) < 1e-12);
    }
  }
});
test("an indoor remark uses ambient frames and yields immediately to movement", () => {
  for (const [mode, limited, rate] of [
    ["auto", false, 24],
    ["sharp", false, 24],
    ["light", false, 12],
    ["auto", true, 12],
  ]) {
    for (const hz of [60, 90, 144]) {
      const c = new Cadence(),
        refresh = 1000 / hz;
      const tick = (time, moving = false, dirty = false) =>
        c.tick(
          time,
          refresh,
          moving,
          false,
          mode,
          true,
          limited,
          dirty,
          false,
          false,
          true,
        );
      c.tick(0, 0, true, false, mode);
      c.park();
      let frames = 0;
      for (let i = 0; i < hz * 2; i++) {
        const dt = tick(5000 + i * refresh, false, !i);
        if (dt >= 0) frames++;
        assert.equal(c.motionInterval, 0);
      }
      assert.equal(frames, rate * 2, mode + " at " + hz);
      assert.ok(tick(7000, true, true) > 0);
      assert.equal(c.wait, 0);
      assert.equal(c.motionInterval, 0);
    }
  }
});

test("deep idle halves ambient draws, stops outside the focused window and wakes without a long first step", () => {
  for (const hz of [60, 90, 120, 144]) {
    const c = new Cadence(),
      frame = 1000 / hz;
    let paints = 0;
    for (let i = 0; i < 6 * hz; i++) {
      const dt = c.tick(frame * i, i ? frame : 0, false, false, "auto");
      if (i >= 4 * hz && dt >= 0) paints++;
    }
    assert.equal(paints, 24);
    assert.ok(c.resting && c.wait > 0);
    assert.equal(c.tick(6000, frame, false, false, "auto", false), -1);
    assert.equal(c.wait, Infinity);
    const dt = c.tick(11000, 5000, true, false, "auto");
    assert.ok(dt > 0 && dt <= 0.017);
    assert.equal(c.wait, 0);
    assert.equal(c.resting, false);
    c.tick(12000, 1000, false, true, "auto");
    assert.equal(c.wait, Infinity);
    assert.equal(c.tick(15000, 0, true, true, "auto"), 0);
    assert.equal(c.wait, 0);
  }
});
test("full HD and high density portrait views regain native detail at rest without losing the measured movement budget", () => {
  const b = new RenderBudget();
  const view = (w, h, d, mode = "auto", touch = false) => {
    const { cap, pixels } = displayLimit(mode, touch);
    return b.ratio(w, h, d, cap, pixels);
  };
  assert.equal(view(1920, 1080, 1), 1);
  assert.equal(view(2560, 1440, 1, "sharp"), 1);
  assert.equal(view(390, 844, 3, "auto", true), 1.5);
  assert.equal(view(390, 844, 3, "sharp", true), 2);
  for (let i = 0; i < 80; i++) b.sample(33, true);
  const moving = view(1920, 1080, 1);
  assert.ok(moving < 0.8);
  assert.equal(b.settle(true), true);
  assert.equal(view(1920, 1080, 1), 1);
  assert.equal(b.settle(true), false);
  assert.equal(b.settle(false), true);
  assert.equal(view(1920, 1080, 1), moving);
  b.reset();
  assert.equal(view(1920, 1080, 1), 1);
});
test("Auto draws fewer frames between turns without skipping any walking frames", () => {
  for (const [hz, expected] of [
    [60, 360],
    [90, 540],
    [120, 360],
    [144, 432],
    [240, 480],
  ]) {
    for (const limited of [false, true]) {
      const clock = new Cadence(),
        frame = 1000 / hz;
      let pauses = 0,
        walking = 0;
      for (let i = 0; i < hz * 12; i++) {
        const moving = i % hz < hz / 2;
        const dt = clock.tick(
          i * frame,
          i ? frame : 0,
          moving,
          false,
          "auto",
          true,
          limited,
        );
        if (i % hz === 0) {
          assert.ok(dt >= 0 && dt <= 1 / 60);
          assert.equal(clock.motionInterval, 0);
          assert.equal(clock.wait, 0);
        }
        if (dt < 0) continue;
        if (moving) walking++;
        else pauses++;
      }
      assert.equal(walking, expected);
      assert.ok(pauses <= walking * 0.65);
    }
  }
});
test("input during the resize delay wakes immediately at the learned scale", () => {
  for (const mode of ["auto", "light"]) {
    for (const limited of [false, true]) {
      const c = new Cadence();
      c.tick(0, 0, true, false, mode, true, limited);
      for (let i = 1; i <= 13; i++)
        c.tick(i * 16, 16, false, false, mode, true, limited);
      assert.ok(c.wait > 12 && !c.resting);
      const t = c.tick(220, 28, true, false, mode, true, limited, true);
      assert.ok(t > 0 && t <= 1 / 60);
      assert.equal(c.motionInterval, 0);
      assert.equal(c.wait, 0);
      assert.equal(c.resting, false);
    }
  }
});
test("short stops keep their motion scale, longer ones recover on the first ambient draw", () => {
  for (const hz of [60, 90, 120, 144]) {
    const clock = new Cadence(),
      budget = new RenderBudget();
    const ratio = () => budget.ratio(1920, 1080, 1, 1.35, 2304000);
    for (let i = 0; i < 80; i++) budget.present(33, true, "auto");
    const learned = ratio();
    assert.ok(learned < 0.8);
    const interval = 1000 / hz;
    clock.tick(0, 0, true, false, "auto");
    let first,
      paints = 0;
    for (let i = 1; i <= hz * 4; i++) {
      const now = interval * i;
      const dt = clock.tick(now, interval, false, false, "auto");
      if (dt < 0) continue;
      if (now < 600) assert.equal(ratio(), learned);
      if (clock.resting) {
        const changed = budget.present(interval, false, "auto");
        if (!first) {
          first = now;
          assert.ok(changed);
        } else assert.equal(changed, false);
        assert.equal(ratio(), 1);
      }
      if (now > 2001) paints++;
    }
    assert.ok(first >= 600 && first < 621);
    assert.equal(paints, 24);
    assert.ok(clock.tick(4030, 30, true, false, "auto") <= 1 / 60);
    assert.ok(budget.present(30, true, "auto"));
    assert.equal(ratio(), learned);
  }
});
test("the last frame of a close-up restores native detail before sleeping, without losing the learned scale", () => {
  for (const quality of ["sharp", "auto", "light"]) {
    const budget = new RenderBudget();
    const ratio = () => budget.ratio(1440, 900, 1.5, 1.5, 2000000);
    const upper = ratio();
    for (let i = 0; i < 80; i++) budget.present(33, true, quality);
    const lower = ratio();
    assert.ok(lower < upper);
    assert.equal(budget.present(16, false, quality), quality !== "light");
    assert.equal(ratio(), quality === "light" ? lower : upper);
    for (const elapsed of [0, 180, 4000, 0])
      assert.equal(budget.present(elapsed, false, quality), false);
    assert.equal(budget.present(120, true, quality), quality !== "light");
    assert.equal(ratio(), lower);
  }
});
test("fractional refresh timestamps do not add a whole refresh to an idle frame", () => {
  const clock = new Cadence();
  clock.tick(0, 0, false, false, "light");
  const t = 1000 / 60;
  let previous = 0,
    paints = 0;
  for (let i = 0; i < 120; i++) {
    const now = 700 + i * t + (i % 2 ? 0.08 : -0.08);
    if (clock.tick(now, t, false, false, "light") < 0) continue;
    if (paints) assert.equal(i - previous, 5);
    previous = i;
    paints++;
  }
  assert.equal(paints, 24);
});
test("a loaded GPU can restore sharpness without increasing the ten second idle pixel budget", () => {
  for (const hz of [60, 90, 120, 144]) {
    const clock = new Cadence(),
      b = new RenderBudget(),
      dt = 1000 / hz;
    for (let i = 0; i < 80; i++) b.present(33, true, "auto");
    assert.ok(b.limited);
    clock.tick(0, 0, true, false, "auto", true, b.limited);
    let pixels = 0,
      first = 0;
    for (let i = 1; i <= hz * 10; i++) {
      const now = i * dt;
      if (clock.tick(now, dt, false, false, "auto", true, b.limited) < 0)
        continue;
      if (clock.resting) {
        if (!first) first = now;
        b.present(dt, false, "auto");
      }
      pixels += 1920 * 1080 * b.ratio(1920, 1080, 1, 1.35, 2304000) ** 2;
    }
    assert.ok(first >= 450 && first < 471);
    assert.ok(pixels <= (hz === 90 ? 288 : hz === 144 ? 277 : 270) * 1e6);
    assert.ok(
      clock.tick(10000 + dt, dt, true, false, "auto", true, b.limited) > 0,
    );
    assert.equal(clock.wait, 0);
  }
});
test("walk preferences recover from damaged data and denied storage", (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  let json;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem() {
        return json;
      },
      setItem(k, v) {
        json = v;
      },
    },
  });
  for (json of [
    "null",
    "false",
    "{",
    "[]",
    '{"inverted":"true","framing":"x","sensitivity":false,"tap":1}',
  ])
    assert.deepEqual(loadOptions(), defaults);
  assert.deepEqual(walkOptions({ sensitivity: NaN }), defaults);
  assert.deepEqual(
    walkOptions({ musicVolume: NaN, pianoVolume: "100" }),
    defaults,
  );
  assert.equal(
    walkOptions({ musicTheme: "invalid" }).musicTheme,
    "interstellar",
  );
  assert.equal(walkOptions({ musicVolume: 55 }).musicTheme, "interstellar");
  assert.equal(defaults.autoScenic, false);
  assert.equal(walkOptions({ autoScenic: "true" }).autoScenic, false);
  assert.equal(walkOptions({ pianoVolume: 0 }).pianoVolume, 0);
  assert.equal(walkOptions({ pianoVolume: 150 }).pianoVolume, 100);
  assert.equal(walkOptions({ musicVolume: -1 }).musicVolume, 5);
  assert.equal(walkOptions({ sensitivity: 250 }).sensitivity, 180);
  assert.equal(walkOptions({ sensitivity: -40 }).sensitivity, 40);
  const value = {
    ...defaults,
    pianoVolume: 35,
    musicVolume: 65,
    musicTheme: "nocturne",
    sensitivity: 140,
    inverted: true,
    labels: false,
    tap: false,
    steady: true,
    autoScenic: true,
    quality: "light",
    framing: "left",
  };
  for (const avatar of ["male", "female"]) {
    json = JSON.stringify({ ...value, avatar });
    assert.deepEqual(
      loadOptions(),
      value,
      "discard the obsolete selection only",
    );
  }
  assert.ok(saveOptions(value));
  assert.deepEqual(loadOptions(), value);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("deny");
    },
  });
  assert.deepEqual(loadOptions(), defaults);
  assert.equal(saveOptions(value), false);
  assert.deepEqual(loadOptions(), value);
});
test("shoulder framing preserves camera position, picking and the centered default across rotations", () => {
  const camera = new T.PerspectiveCamera(53, 1, 0.1, 200);
  camera.position.set(0, 2, 7);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const ray = new T.Raycaster();
  for (const [w, h] of [
    [390, 844],
    [1360, 820],
    [568, 320],
  ]) {
    for (const frame of ["left", "right", "center"]) {
      composeWalk(camera, frame, w, h);
      const p = new T.Vector3(0, 1, 0);
      const q = p.clone().project(camera);
      assert.equal(
        Math.sign(q.x),
        frame === "left" ? -1 : frame === "right" ? 1 : 0,
      );
      assert.ok(Math.abs(q.x) < 0.3);
      ray.setFromCamera(new T.Vector2(q.x, q.y), camera);
      assert.ok(ray.ray.distanceToPoint(p) < 0.00001);
      assert.deepEqual(camera.position.toArray(), [0, 2, 7]);
    }
  }
  for (const touch of [true, false]) {
    const lite = displayLimit("light", touch),
      base = displayLimit("auto", touch),
      sharp = displayLimit("sharp", touch);
    assert.ok(lite.cap < base.cap && base.cap < sharp.cap);
    assert.ok(lite.pixels < base.pixels && base.pixels < sharp.pixels);
  }
});
