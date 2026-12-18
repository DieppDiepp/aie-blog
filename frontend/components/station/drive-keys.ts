// A keydown and keyup can both arrive between two animation frames.
// Keep only direction taps that physics hasn't sampled yet. Held keys
// and mouse buttons still release immediately, including during a dash.
export class DriveKeys {
  private held = new Set<string>();
  private fresh = new Map<string, number>();
  private taps = new Map<string, number>();
  nextRelease = Infinity;

  get size() {
    return this.held.size + this.taps.size;
  }
  // A tap can outlive its physical key. A pair of opposite presses
  // must also be sampled before either release can become a new tap.
  get pending() {
    return !!(this.fresh.size || this.taps.size);
  }
  get right() {
    return (
      Number(this.has("d") || this.has("arrowright")) -
      Number(this.has("a") || this.has("arrowleft"))
    );
  }
  get back() {
    return (
      Number(this.has("s") || this.has("arrowdown")) -
      Number(this.has("w") || this.has("arrowup"))
    );
  }
  // The footer mirrors only physically held keys, never a buffered tap,
  // an automatic route or the short braking tail.
  get directions() {
    const down = this.held;
    if (!down.size) return "";
    return (
      (down.has("w") || down.has("arrowup") ? "w" : "") +
      (down.has("a") || down.has("arrowleft") ? "a" : "") +
      (down.has("s") || down.has("arrowdown") ? "s" : "") +
      (down.has("d") || down.has("arrowright") ? "d" : "")
    );
  }
  has(key: string) {
    return this.held.has(key) || this.taps.has(key);
  }
  add(key: string, time?: number) {
    if (this.held.has(key)) return;
    this.held.add(key);
    this.taps.delete(key);
    if (time !== undefined && key !== "touchSprint" && key !== "rmb")
      this.fresh.set(key, time);
  }
  delete(key: string, time?: number) {
    this.held.delete(key);
    const start = this.fresh.get(key);
    this.fresh.delete(key);
    if (
      start === undefined ||
      time === undefined ||
      !Number.isFinite(time - start)
    )
      return;
    // One short intentional stride, bounded even after a browser stall.
    const duration = Math.min(0.05, Math.max(1 / 60, (time - start) / 1000));
    this.taps.set(key, duration);
    this.nextRelease = Math.min(this.nextRelease, duration);
  }
  clear() {
    this.held.clear();
    this.cancelTaps();
  }
  cancelTaps() {
    this.fresh.clear();
    this.taps.clear();
    this.nextRelease = Infinity;
  }
  // Called after the movement step. Return true when the axis must be read again.
  consume(dt: number) {
    if (this.fresh.size) this.fresh.clear();
    if (!this.taps.size) {
      this.nextRelease = Infinity;
      return false;
    }
    let changed = false;
    this.nextRelease = Infinity;
    for (const [key, time] of this.taps) {
      const remaining = time - dt;
      if (remaining <= 1e-9) {
        this.taps.delete(key);
        changed = true;
      } else {
        this.taps.set(key, remaining);
        this.nextRelease = Math.min(this.nextRelease, remaining);
      }
    }
    return changed;
  }
}
