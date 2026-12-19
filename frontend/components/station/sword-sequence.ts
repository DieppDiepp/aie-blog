// One press per cut. Carry leftover time into the next pose so fast clicks
// behave the same on 30 Hz and 144 Hz displays. No hit targets or impulses.
const readySeconds = 1.05;
// Let a single cut follow through into the first part of ready time.
// This is visual only: a press can still begin the next figure immediately.
const follow = 0.18;
const join = 0.74;
// Pick-up, brisk reply, suspended point, turn, then a longer cadence.
const duration = [0.43, 0.374, 0.543, 0.737, 0.66];
function ease(t: number) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}
export class SwordSequence {
  // Reversing mid-return continues from the exact current reach.
  private reach = 0;
  private rest = 0;
  private lastBow = 0;
  // The acknowledgement lives inside the existing ready window. Queueing
  // the next phrase skips it; a later click unwinds from the exact pose.
  get bow() {
    if (this.current) return this.lastBow * (1 - ease(this.phase / 0.32));
    if (this.next !== 1 || !this.rest) return 0;
    const time = readySeconds - this.rest;
    return ease((time - 0.04) / 0.38) * (1 - ease((time - 0.52) / 0.46));
  }
  get drawn() {
    return this.reach;
  }
  get busy() {
    return this.current !== 0 || this.reach > 0;
  }
  // Keep the trail and cloth at full speed after the cut. Resume a few
  // frames early so returning the blade always starts at motion cadence.
  get holdingPose() {
    return (
      this.next !== 1 && this.rest <= readySeconds - follow && this.rest > 0.1
    );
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
  private fromWeight = 0;
  private finishing = 0;
  get figure() {
    return this.move || this.finishing;
  }
  // Remaining contribution of the final pose. Early links skip recovery.
  private release(id: number, remaining: number) {
    const t = Math.min(
      1,
      (remaining + follow) / ((1 - join) * duration[id - 1] + follow),
    );
    return t * t * (3 - 2 * t);
  }
  get strength() {
    if (this.link) return 1;
    if (this.finishing)
      return this.release(this.finishing, this.rest - readySeconds);
    return this.current
      ? this.release(this.current, duration[this.current - 1] - this.elapsed)
      : 0;
  }
  get previousStrength() {
    return this.fromWeight;
  }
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
    if (!this.current) this.start();
    else if (this.pending < duration.length) {
      this.pending++;
      if (this.phase <= 0.69) this.link = true;
    } else return false;
    return true;
  }
  private start() {
    // Carry the exact remaining pose across a late click, including
    // presses made just as the last cut enters the ready interval.
    this.lastBow = this.current ? 0 : this.bow;
    this.from = this.figure;
    this.fromWeight =
      this.current && !this.link
        ? this.release(this.current, 0)
        : this.strength;
    this.finishing = this.rest = 0;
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
      const length = duration[this.current - 1] * (this.link ? join : 1);
      if (this.elapsed + 1e-9 < length) break;
      this.elapsed = Math.max(0, this.elapsed - length);
      if (!this.pending) {
        const leftover = this.elapsed;
        const finished = this.current;
        this.cancel();
        this.finishing = finished;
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
    if (this.rest <= readySeconds - follow) this.finishing = 0;
    this.reach = Math.max(0, this.reach - leftover / 0.48);
    if (this.reach < 1e-9) this.reach = 0;
  }
  cancel() {
    // Interrupting the reach before a cut starts must not skip a form.
    if (this.current && this.reach < 1) this.next = this.current;
    this.lastBow = this.rest = 0;
    this.link = false;
    this.finishing = this.fromWeight = 0;
    this.from = this.pending = this.current = this.elapsed = 0;
  }
  reset() {
    this.cancel();
    this.reach = 0;
    this.next = 1;
  }
}
