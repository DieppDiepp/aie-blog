// Boundaries on the same timeline as the full solo. Keep the pirouette
// inside one figure so an isolated click always lands on a stable pose.
const marks = [0, 1.36, 2.32, 4.58, 6.44, 8.45];
const count = marks.length - 1;
const hold = 0.24,
  release = 0.46;
function ease(x: number) {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
}

export class DanceSequence {
  move = 0;
  private next = 1;
  private queued = 0;
  private elapsed = 0;
  private entry = 0;

  get busy() {
    return this.move !== 0;
  }
  private get duration() {
    return marks[this.move] - marks[this.move - 1];
  }
  get time() {
    return this.move
      ? marks[this.move - 1] + Math.min(this.elapsed, this.duration)
      : -1;
  }
  get holdingPose() {
    return (
      this.busy &&
      this.move < count &&
      this.elapsed >= this.duration &&
      this.elapsed < this.duration + hold
    );
  }
  get weight() {
    if (!this.move) return 0;
    // Only isolated middle steps need a pickup. The first has one in the solo.
    const enter =
      this.move === 1
        ? 1
        : this.entry + (1 - this.entry) * ease(this.elapsed / 0.42);
    return enter * (1 - ease((this.elapsed - this.duration - hold) / release));
  }
  press() {
    if (!this.move) this.begin(0);
    else if (this.elapsed >= this.duration) this.begin(this.weight);
    else if (this.queued < count) this.queued++;
    else return false;
    return true;
  }
  private begin(weight: number) {
    this.move = this.next;
    this.next = (this.next % count) + 1;
    this.entry = weight;
    this.elapsed = 0;
  }
  advance(dt: number) {
    if (!this.move || !(dt > 0) || !Number.isFinite(dt)) return;
    this.elapsed += dt;
    while (this.elapsed + 1e-9 >= this.duration) {
      const extra = Math.max(0, this.elapsed - this.duration);
      if (!this.queued) {
        // The last bow already returns to neutral in the authored solo.
        if (this.move === count || extra >= hold + release - 1e-9)
          this.cancel();
        return;
      }
      this.queued--;
      this.begin(1);
      this.elapsed = extra;
    }
  }
  cancel() {
    this.move = this.queued = this.elapsed = this.entry = 0;
  }
  reset() {
    this.cancel();
    this.next = 1;
  }
}
