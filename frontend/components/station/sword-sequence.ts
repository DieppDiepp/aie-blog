// One press per cut. Carry leftover time into the next pose so fast clicks
// behave the same on 30 Hz and 144 Hz displays. No hit targets or impulses.
const readySeconds = 1.05;
const duration = [0.43, 0.42, 0.46, 0.39, 0.61];
export class SwordSequence {
  // Reversing mid-return continues from the exact current reach.
  private reach = 0;
  private rest = 0;
  get drawn() {
    return this.reach;
  }
  get busy() {
    return this.current !== 0 || this.reach > 0;
  }
  // Keep the trail and cloth at full speed after the cut. Resume a few
  // frames early so returning the blade always starts at motion cadence.
  get holdingPose() {
    return this.rest <= readySeconds - 0.18 && this.rest > 0.1;
  }
  get carry() {
    if (this.current) return this.reach < 1 ? "drawing" : "swing";
    return this.rest > 0 ? "ready" : this.reach > 0 ? "stowing" : "back";
  }
  private elapsed = 0;
  private next = 1;
  private pending = 0;
  private current = 0;
  private link = false;
  private from = 0;
  get previous() {
    return this.from;
  }
  get chained() {
    return this.link;
  }
  get move() {
    return this.reach === 1 ? this.current : 0;
  }
  get phase() {
    return this.current ? this.elapsed / duration[this.current - 1] : 0;
  }
  press() {
    this.rest = 0;
    if (!this.current) this.start();
    else if (this.pending < duration.length) {
      this.pending++;
      if (this.phase <= 0.69) this.link = true;
    } else return false;
    return true;
  }
  private start() {
    this.from = this.link ? this.current : 0;
    this.link = this.pending > 0;
    this.current = this.next;
    this.next = (this.next % duration.length) + 1;
  }
  advance(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (!this.current) return this.holster(dt);
    const draw = (1 - this.reach) * 0.235;
    if (dt + 1e-9 < draw) {
      this.reach += dt / 0.235;
      return;
    }
    this.reach = 1;
    this.elapsed += Math.max(0, dt - draw);
    while (this.current) {
      const length = duration[this.current - 1] * (this.link ? 0.74 : 1);
      if (this.elapsed + 1e-9 < length) break;
      this.elapsed = Math.max(0, this.elapsed - length);
      if (!this.pending) {
        const leftover = this.elapsed;
        this.cancel();
        this.rest = readySeconds;
        return this.holster(leftover);
      }
      this.pending--;
      this.start();
    }
  }
  private holster(dt: number) {
    const leftover = Math.max(0, dt - this.rest);
    this.rest = Math.max(0, this.rest - dt);
    this.reach = Math.max(0, this.reach - leftover / 0.48);
    if (this.reach < 1e-9) this.reach = 0;
  }
  cancel() {
    // Interrupting the reach before a cut starts must not skip a form.
    if (this.current && this.reach < 1) this.next = this.current;
    this.rest = 0;
    this.link = false;
    this.from = this.pending = this.current = this.elapsed = 0;
  }
  reset() {
    this.cancel();
    this.reach = 0;
    this.next = 1;
  }
}
