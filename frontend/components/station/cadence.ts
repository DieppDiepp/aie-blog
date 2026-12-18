// Read controls every refresh during motion, but avoid submitting two
// near-identical worlds per 60 Hz frame on fast displays. Accumulate only
// skipped *motion* time. An idle interval never becomes a long first step.
export class Cadence {
  private activeUntil = 0;
  private painted = 0;
  private next = 0;
  private skipped = 0;
  private settled = false;
  wait = 0;
  // In first person the exterior simulation and avatar are already
  // stationary. Leave the final frame on screen until input invalidates
  // it. Discard any fractional time from a previous high-refresh frame.
  park() {
    this.skipped = 0;
    this.next = 0;
    this.settled = true;
    this.wait = Infinity;
  }
  get resting() {
    // Restore detail with the first ambient frame, independently of
    // when the slower background cadence takes over.
    return this.next !== 0;
  }
  tick(
    now: number,
    elapsed: number,
    moving: boolean,
    reduced: boolean,
    mode: "auto" | "light" | "sharp" = "sharp",
    focused = true,
    limited = false,
  ) {
    // When Auto already identified a slow device, pay for the sharper
    // resting image with fewer ambient frames, not fewer movement frames.
    const conserve = mode === "auto" && limited;
    this.wait = 0;
    const wake = elapsed <= 0 || this.next !== 0 || this.settled;
    if (moving || elapsed <= 0) {
      this.activeUntil = now + (conserve ? 450 : 600);
      this.next = 0;
      this.settled = false;
    }
    let dt = elapsed;
    if (now > this.activeUntil) {
      this.skipped = 0;
      const delay =
        mode === "light" || conserve ? 0 : mode === "auto" ? 900 : 1900;
      const deep = now >= this.activeUntil + delay || reduced || !focused;
      const stop = reduced || !focused;
      const period = 1000 / (deep ? 12 : 24);
      if (this.settled && stop) {
        this.wait = Infinity;
        return -1;
      }
      // rAF timestamps can straddle an exact 12 Hz deadline by a fraction
      // of a millisecond. Keep that frame on its intended refresh.
      if (now + 0.5 < this.next && this.settled === deep) {
        this.wait = this.next - now;
        return -1;
      }
      dt = now - this.painted;
      this.next =
        this.settled === deep && this.next > 0 && now - this.next < period
          ? this.next + period
          : now + period;
      this.settled = deep;
      this.wait = stop ? Infinity : this.next - now;
    } else {
      // A 120/144 Hz display draws at 60/72 Hz in Auto. Leave 60 and
      // 90 Hz untouched, and keep native refresh as an explicit option.
      const minPeriod = mode === "light" ? 19 : mode === "auto" ? 9.25 : 0;
      if (!wake && elapsed + this.skipped < minPeriod) {
        this.skipped += elapsed;
        return -1;
      }
      dt = wake ? Math.min(elapsed, 1000 / 60) : elapsed + this.skipped;
      this.skipped = 0;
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
