import { MathUtils } from "three";
import type { explorer } from "./visitorModel";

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
  clasp = 0;
  dip = 0;
  breath = 0;

  get phase() {
    return this.age;
  }
  get cycle() {
    return this.age % 17.4;
  }
  reset() {
    this.age = this.blend = this.amount = 0;
    this.hip = this.shoulder = this.wrist = 0;
    this.clasp = this.dip = this.breath = 0;
  }

  step(dt: number, still: boolean, reduced: boolean) {
    if (!still && !this.age) return;
    if (reduced) {
      this.reset();
      return;
    }
    if (dt <= 0) return;
    const step = Math.min(dt, 0.1);
    // Yield both hands quickly when a walk or dance starts.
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
    const t = this.cycle;
    const strength = smooth(this.blend, 0, 1);
    this.amount = strength;
    this.breath =
      strength * Math.sin(this.age * 1.68 + 0.34 * Math.sin(this.age * 0.91));
    this.hip = strength * balance(t) + 0.042 * this.breath;
    this.shoulder = strength * balance(t - 0.23);
    this.wrist = strength * balance(t - 0.47);
    // Gather both hands, bend the knees, then rise before letting go.
    this.clasp =
      strength * smooth(t, 8.1, 9.51) * (1 - smooth(t, 10.65, 12.13));
    this.dip = strength * smooth(t, 9.36, 9.97) * (1 - smooth(t, 10.06, 10.86));
  }
}

// In torso space the palms overlap near the small of the back.
// Open the elbows on the way past the flared skirt, on both entry and exit.
export function foldBehind(
  rig: ReturnType<typeof explorer>,
  clasp: number,
  breath: number,
) {
  const { lerp } = MathUtils;
  for (let i = 0; i < 2; i++) {
    const { arm, forearm, s } = rig.limbs[i];
    const lead = i === 0;
    const arc = 4 * clasp * (1 - clasp);
    const t = clasp + (lead ? 0.036 : -0.036) * arc;
    arm.rotation.x =
      lerp(arm.rotation.x, (lead ? 0.757 : 0.778) + 0.008 * breath, t) +
      0.124 * arc;
    arm.rotation.z = lerp(arm.rotation.z, -s * 0.07, t) + s * 0.233 * arc;
    forearm.rotation.x = lerp(forearm.rotation.x, lead ? -0.55 : -0.49, t);
    forearm.rotation.y = lerp(
      forearm.rotation.y,
      s * (lead ? 0.093 : 0.025),
      t,
    );
    forearm.rotation.z = lerp(
      forearm.rotation.z,
      -s * (lead ? 0.81 : 0.842),
      t,
    );
    const hand = rig.hands[i],
      fingers = rig.fingers[i];
    const close = smooth(t, 0.42, 1);
    hand.x = lerp(hand.x, lead ? 0.15 : 0.26, close);
    hand.y = lerp(hand.y, lead ? -0.08 : 0.12, close);
    hand.z = lerp(hand.z, lead ? 0.028 : 0.05, close);
    hand.w = lerp(hand.w, 0.04 * s, close);
    const curl = (lead ? 0.1 : 0.23) + 0.035 * breath;
    fingers.x = lerp(fingers.x, curl + 0.23, close);
    fingers.y = lerp(fingers.y, curl + 0.12, close);
    fingers.z = lerp(fingers.z, curl + 0.05, close);
    fingers.w = lerp(fingers.w, curl, close);
  }
}
