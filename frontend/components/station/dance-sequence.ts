// Boundaries on the same timeline as the full solo. Pause at 2.24
// with both feet down, just before the free leg starts to rise.
const marks = [0, 1.36, 2.24, 4.58, 6.44, 8.45];
const count = marks.length - 1;
const hold = 0.24,
  release = 0.46,
  ramp = 0.2,
  blend = 0.5;
function ease(x: number) {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
}

// Hermite distance from a stop, with unit speed at the far end.
// A queued phrase follows the original clock through the join.
function pickup(seconds: number) {
  const u = seconds / ramp;
  return seconds * u * (2 - u);
}

export class DanceSequence {
  move = 0;
  private next = 1;
  private queued = 0;
  private elapsed = 0;
  private released = 0;
  private starting = false;
  private braking = false;

  get busy() {
    return this.move !== 0;
  }
  private get duration() {
    return marks[this.move] - marks[this.move - 1];
  }
  get time() {
    if (!this.move) return -1;
    if (this.starting && this.elapsed < ramp)
      return marks[this.move - 1] + pickup(this.elapsed);
    const remaining = this.duration - this.elapsed;
    if (remaining <= 0) return marks[this.move];
    return marks[this.move] - (this.braking ? pickup(remaining) : remaining);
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
    if (this.elapsed >= this.duration)
      return 1 - ease((this.elapsed - this.duration - hold) / release);
    if (!this.released || this.elapsed >= blend) return 1;
    // A late click inherits the downward velocity of the previous
    // gesture. Ease that motion to rest over at most 120 ms.
    const coast = Math.min(this.released, 0.06);
    const brake = Math.min(1, this.elapsed / (2 * coast));
    const age = this.released + coast * brake * (2 - brake);
    return 1 - ease(age / release) * (1 - ease(this.elapsed / blend));
  }
  press() {
    if (!this.move) this.begin(true, release);
    else if (this.elapsed >= this.duration)
      this.begin(true, Math.max(0, this.elapsed - this.duration - hold));
    else if (this.queued < count) this.queued++;
    else return false;
    return true;
  }
  private begin(starting: boolean, released = 0) {
    this.move = this.next;
    this.next = (this.next % count) + 1;
    this.starting = starting && this.move !== 1;
    this.released = this.starting ? released : 0;
    this.braking = false;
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
      this.begin(this.braking);
      this.elapsed = extra;
    }
    // A click during deceleration must not jump back to the linear clock.
    if (
      !this.queued &&
      this.move < count &&
      this.elapsed > this.duration - ramp
    )
      this.braking = true;
  }
  cancel() {
    this.move = this.queued = this.elapsed = 0;
  }
  reset() {
    this.cancel();
    this.next = 1;
  }
}
