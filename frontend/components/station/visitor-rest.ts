import { MathUtils } from "three";

const smooth = MathUtils.smootherstep;

// Transfer weight slowly and stay on one leg for a few breaths. A short
// half-transfer breaks up the long holds. Each end has the same tangent.
function balance(t: number) {
  return (
    -0.87 +
    1.8 * smooth(t, 2.7, 4.8) -
    0.64 * smooth(t, 7.3, 8.94) +
    0.49 * smooth(t, 9.2, 10.7) -
    1.65 * smooth(t, 12.3, 14.9)
  );
}

// Local to the skeleton. The shoulders settle behind the hips and the
// hands trail both. Never advance while the scene or preview is paused.
export class RestPose {
  private age = 0;
  private blend = 0;
  amount = 0;
  hip = 0;
  shoulder = 0;
  wrist = 0;
  lift = 0;
  breath = 0;

  get phase() {
    return this.age;
  }
  reset() {
    this.age = this.blend = this.amount = 0;
    this.hip = this.shoulder = this.wrist = 0;
    this.lift = this.breath = 0;
  }

  step(dt: number, still: boolean, reduced: boolean) {
    if (!still && !this.age) return;
    if (reduced) {
      this.reset();
      return;
    }
    if (dt <= 0) return;
    const step = Math.min(dt, 0.1);
    // Ease off the lifted hand before the drawing arm reaches the hilt.
    // Reverse the blend from its current value on a quick tap and release.
    if (still) this.age += step;
    this.blend = MathUtils.clamp(
      this.blend + step / (still ? 0.78 : -0.19),
      0,
      1,
    );
    if (!this.blend) {
      this.reset();
      return;
    }
    const t = this.age % 17.4;
    const strength = smooth(this.blend, 0, 1);
    this.amount = strength;
    this.breath =
      strength * Math.sin(this.age * 1.68 + 0.34 * Math.sin(this.age * 0.91));
    this.hip = strength * balance(t) + 0.042 * this.breath;
    this.shoulder = strength * balance(t - 0.23);
    this.wrist = strength * balance(t - 0.47);
    // Open the free hand briefly, then let the elbow unfold on the exhale.
    this.lift =
      strength * smooth(t, 8.25, 9.67) * (1 - smooth(t, 10.19, 11.95));
  }
}
