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
