// Sample input on every display tick. Once the camera and avatar settle,
// only the rotor, breathing and hovering need occasional updates. Never
// charge the first movement frame for time spent waiting while idle.
export class Cadence {
  private activeUntil = 0;
  private painted = 0;
  private next = 0;
  tick(now: number, elapsed: number, moving: boolean, reduced: boolean) {
    if (moving || elapsed <= 0) {
      this.activeUntil = now + 600;
      this.next = 0;
    }
    let dt = elapsed;
    if (now > this.activeUntil) {
      if (reduced || now < this.next) return -1;
      dt = now - this.painted;
      const period = 1000 / 24;
      this.next =
        this.next > 0 && now - this.next < period
          ? this.next + period
          : now + period;
    }
    this.painted = now;
    return Math.max(0, Math.min(0.1, dt / 1000));
  }
}

// Change resolution only on sustained *active* frames. A static 24 Hz plaza,
// a tab switch or a single shader compile is not a measure of GPU load.
export class RenderBudget {
  private level = 0;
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
