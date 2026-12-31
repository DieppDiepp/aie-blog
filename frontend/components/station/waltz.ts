import { MathUtils, Vector3 } from "three";
import { lidFrame } from "./visitor-glance";
import type { explorer } from "./visitorModel";

const { lerp, smootherstep: smooth } = MathUtils;
type Rig = ReturnType<typeof explorer>;

// Seconds, upper-arm opening and reach, elbow fold, forearm rotation,
// elbow sweep, wrist incline, finger curl. Mirror the blocking, not the
// timing: the trailing arm keeps its line as the leading hand ascends.
const phrase = [
  [0, 0.32, -0.04, -0.44, 0.15, -0.04, 0, 0.18],
  [0.72, 0.47, -0.18, -0.66, 0.47, -0.19, 0.18, 0.29],
  [1.36, 0.14, -0.62, -1.24, 0.12, -1.12, 0.07, 0.13],
  [1.94, 0.89, -0.55, -0.74, 0.75, -0.16, -0.19, -0.04],
  [2.54, 1.38, -0.36, -0.39, 0.99, 0.34, -0.24, -0.09],
  [3.25, 1.3, -0.08, -0.37, 0.68, 0.15, -0.12, -0.06],
  [3.94, 1.14, -0.32, -0.37, 2.56, -0.54, -0.21, -0.04],
  // Lower the open arms to either side of the skirt before drawing
  // them behind the waist. Return along the same arc into figure four.
  [4.43, 0.28, 0.05, -0.34, 0.12, -0.09, 0.06, 0.16],
  [5.12, 0.28, 0.05, -0.34, 0.12, -0.09, 0.06, 0.16],
  [5.8, 1.31, -0.29, -0.41, 1.01, 0.22, -0.11, -0.06],
  [6.44, 1.71, -0.23, -0.4, 2.34, -0.33, -0.26, 0.02],
  [6.85, 1.43, -0.18, -0.36, 2.62, -0.34, -0.08, 0.14],
  [7.5, 0.86, -0.31, -0.39, 2.88, -0.59, -0.03, 0.15],
  [8.45, 0.32, -0.04, -0.44, 0.15, -0.04, 0.07, 0.21],
];
// Hermite tangents vanish only at a reversal, so the wrist continues
// through intermediate marks instead of stopping at every key.
const slopes = phrase.map((b, i) => {
  const a = phrase[i - 1],
    c = phrase[i + 1];
  return b.map((v, j) => {
    if (!a || !c) return 0;
    const left = (v - a[j]) / (b[0] - a[0]),
      right = (c[j] - v) / (c[0] - b[0]);
    return left * right > 0 ? (2 * left * right) / (left + right) : 0;
  });
});
function arc(t: number, j: number) {
  let i = 1;
  while (i < phrase.length - 1 && t > phrase[i][0]) i++;
  const a = phrase[i - 1],
    b = phrase[i],
    d = b[0] - a[0],
    u = MathUtils.clamp((t - a[0]) / d, 0, 1);
  return (
    lerp(a[j], b[j], u * u * (3 - 2 * u)) +
    d * u * (1 - u) * ((1 - u) * slopes[i - 1][j] - u * slopes[i][j])
  );
}
function windowed(t: number, a: number, b: number, c: number, d: number) {
  return smooth(t, a, b) * (1 - smooth(t, c, d));
}

// All distances are local to the rig. Neither the walker nor the
// camera acquires root motion, a heading change, or a new footstep.
export class Waltz {
  private readonly axis = new Vector3();
  private time = 0;
  weight = 0;
  spin = 0;
  pivot = 0;
  point = 0;
  sink = 0;
  salute = 0;
  clasp = 0;
  opening = 0;
  step(t: number, dt: number, reset: boolean, strength = 1, still = false) {
    if (reset) {
      this.time =
        this.weight =
        this.spin =
        this.pivot =
        this.point =
        this.opening =
        this.clasp =
        this.salute =
        this.sink =
          0;
      return;
    }
    if (t < 0 || t >= 8.45) return this.release(dt);
    this.time = t;
    this.weight = strength * windowed(t, 0, 0.78, 7.54, 8.45);
    const rotation = smooth(t, 2.5, 4.04);
    this.spin = still || rotation === 1 ? 0 : 2 * Math.PI * rotation;
    this.footwork();
  }
  release(dt: number, turn = 0, lead = 0) {
    if (!this.weight || !dt) return;
    const before = this.weight;
    this.weight = Math.max(0, before - dt / 0.18);
    if (this.spin) {
      // Steering has already advanced by "turn". Follow one arc from
      // the old visual bearing to the actual path. Let the navigation
      // heading catch up as the foot descends.
      const target =
        Math.atan2(Math.sin(lead), Math.cos(lead)) *
        MathUtils.smoothstep(this.weight, 0, 0.46);
      const delta = this.spin - turn - target;
      const arc = Math.atan2(Math.sin(delta), Math.cos(delta));
      // Ratios of remaining distances yield the same ease at any cadence.
      const remaining =
        MathUtils.smoothstep(this.weight, 0, 1) /
        MathUtils.smoothstep(before, 0, 1);
      this.spin = this.weight ? target + arc * remaining : 0;
    }
    this.footwork();
  }
  private footwork() {
    const at = this.time,
      w = this.weight;
    this.opening = windowed(at, 0.31, 1.32, 1.46, 2.51);
    this.pivot = w * windowed(at, 1.84, 2.64, 3.79, 4.58);
    // The guide answers the dancer's bow a beat later. Read the
    // authored time, including the hold and release of a single click.
    this.salute = w * windowed(at, 7.14, 7.67, 7.81, 8.32);
    this.point = w * windowed(at, 5.69, 6.58, 7.46, 8.35);
    // Hold the smile and joined hands at the third click's stop (4.58).
    // Keep the same timing on a continuous turn, pause or early release.
    this.clasp = w * windowed(at, 3.99, 4.46, 5.06, 5.68);
    this.sink =
      w *
      (0.011 * windowed(at, 0.37, 1.28, 1.35, 2.04) +
        0.045 * windowed(at, 4.32, 4.63, 4.73, 5.22) +
        0.071 * windowed(at, 6.6, 7.54, 7.65, 8.45));
  }
  upperBody(rig: Rig) {
    const w = this.weight;
    if (!w) return;
    const t = this.time,
      { head, torso, gaze, mood } = rig;
    const high = windowed(t, 2.48, 3.19, 3.52, 4.38);
    const low = windowed(t, 4.18, 4.63, 4.73, 5.28);
    const glance = windowed(t, 4.05, 4.38, 4.67, 5.02);
    const bow = windowed(t, 6.65, 7.51, 7.68, 8.45);
    const spot =
      windowed(t, 2.22, 2.8, 2.93, 3.28) - windowed(t, 3.1, 3.5, 3.62, 4.11);
    // Turn the shoulders away while the face keeps the audience in view.
    const wind = this.opening;
    torso.rotation.x = lerp(
      torso.rotation.x,
      -0.035 + 0.14 * low + 0.21 * bow - 0.09 * high + 0.068 * wind,
      w,
    );
    torso.rotation.y = lerp(
      torso.rotation.y,
      0.78 * wind + 0.28 * spot + 0.18 * low - 0.14 * bow,
      w,
    );
    torso.rotation.z = lerp(
      torso.rotation.z,
      0.035 * wind - 0.065 * high + 0.068 * bow,
      w,
    );
    head.rotation.x = lerp(
      head.rotation.x,
      -0.12 * high + 0.19 * low + 0.15 * bow + 0.139 * wind,
      w,
    );
    head.rotation.y = lerp(
      head.rotation.y,
      -0.89 * wind - 0.56 * spot - 0.24 * bow,
      w,
    );
    head.rotation.z = lerp(
      head.rotation.z,
      -0.1 + 0.13 * high + 0.16 * bow - 0.105 * low + 0.055 * wind,
      w,
    );
    gaze.x = lerp(
      gaze.x,
      -0.58 * spot - 0.14 * wind - 0.46 * bow - 0.46 * glance,
      w,
    );
    gaze.y = lerp(gaze.y, 0.28 * high - 0.53 * glance - 0.41 * bow - 0.18 * wind, w);
    gaze.z = Math.max(
      gaze.z,
      Math.round(w * lidFrame(t - 4.64)),
      Math.round(
        4 *
          w *
          Math.max(
            windowed(t, 3.68, 3.86, 4.15, 4.4),
            windowed(t, 6.7, 6.92, 7.67, 8.02),
          ),
      ),
    );
    mood.x = lerp(mood.x, 0.28 + 0.44 * low + 0.1 * bow - 0.085 * wind, w);
  }
  pose(rig: Rig) {
    const w = this.weight;
    if (!w) return;
    const t = this.time,
      { limbs } = rig;
    const high = windowed(t, 2.48, 3.19, 3.52, 4.38);
    const bow = windowed(t, 6.65, 7.51, 7.68, 8.45);
    for (let i = 0; i < 2; i++) {
      const { arm, forearm, s } = limbs[i];
      const beat = t - 0.085 * s,
        hand = rig.hands[i],
        f = rig.fingers[i];
      const up = s < 0 ? high : 0;
      const fold = windowed(beat, 0.86, 1.34, 1.43, 1.84);
      arm.rotation.z = lerp(
        arm.rotation.z,
        s * (arc(beat, 1) + 0.79 * up - 0.18 * s * high),
        w,
      );
      arm.rotation.x = lerp(arm.rotation.x, arc(beat, 2) - s * 0.16 * fold, w);
      forearm.rotation.x = lerp(
        forearm.rotation.x,
        arc(beat - 0.05, 3) - 0.22 * up,
        w,
      );
      forearm.rotation.y = lerp(
        forearm.rotation.y,
        s * (arc(beat - 0.13, 4) + 0.17 * up),
        w,
      );
      forearm.rotation.z = lerp(
        forearm.rotation.z,
        s * (arc(beat - 0.06, 5) - 0.17 * high),
        w,
      );
      // The fitted jacket narrows the torso. Compensate for the
      // inherited scale along each bone as it rotates out to the side.
      const axis = this.axis;
      const length = rig.torso.scale.y;
      const reach = w * (1 - 0.9 * fold) * (1 - this.clasp);
      axis
        .set(0, 1, 0)
        .applyQuaternion(arm.quaternion)
        .multiply(rig.torso.scale);
      arm.scale.y = lerp(1, length / axis.length(), reach);
      axis
        .set(0, 1, 0)
        .applyQuaternion(forearm.quaternion)
        .multiply(arm.scale)
        .applyQuaternion(arm.quaternion)
        .multiply(rig.torso.scale);
      forearm.scale.y = lerp(1, length / axis.length(), reach);
      const curl = arc(beat - 0.19, 7);
      hand.x = lerp(hand.x, curl - 0.13, w);
      hand.y = lerp(hand.y, arc(beat - 0.15, 6), w);
      hand.z = lerp(hand.z, 0.126 - 0.076 * fold, w);
      hand.w = lerp(
        hand.w,
        0.18 * Math.sin(beat * 3) - 0.23 * up - 0.14 * bow,
        w,
      );
      for (let j = 0; j < 4; j++)
        f.setComponent(
          j,
          lerp(
            f.getComponent(j),
            arc(beat - 0.3 + 0.053 * j, 7) + 0.17 - 0.094 * j,
            w,
          ),
        );
    }
    if (this.opening) openTurn(rig, t, w);
    if (this.clasp) foldBehind(rig, this.clasp, Math.sin(3 * t));
  }
}

// One arm follows the turn, the other folds across the bodice. The
// wrist arrives after the elbow and the index stays long as the other
// fingers close. Keep the shoulder pivots and keyboard grip unchanged.
function openTurn(rig: Rig, time: number, weight: number) {
  for (let i = 0; i < 2; i++) {
    const { arm, forearm, s } = rig.limbs[i];
    const near = s < 0;
    const reach = weight * windowed(time, 0.31, near ? 1.24 : 1.16, 1.46, 2.51);
    const turn = weight * windowed(time, 0.4, near ? 1.3 : 1.24, 1.46, 2.51);
    const relax = weight * windowed(time, 0.52, 1.36, 1.46, 2.51);
    arm.rotation.x = lerp(arm.rotation.x, near ? -0.04 : 0.23, reach);
    arm.rotation.z = lerp(arm.rotation.z, near ? -0.87 : 1.18, reach);
    forearm.rotation.x = lerp(forearm.rotation.x, near ? -1.79 : -0.21, turn);
    forearm.rotation.y = lerp(forearm.rotation.y, near ? -1 : -0.82, turn);
    forearm.rotation.z = lerp(forearm.rotation.z, near ? 0.605 : 0.14, turn);
    arm.scale.y = lerp(arm.scale.y, 1, reach);
    forearm.scale.y = lerp(forearm.scale.y, near ? 1.19 : 1.1, turn);
    const hand = rig.hands[i],
      digits = rig.fingers[i];
    hand.x = lerp(hand.x, near ? 0.12 : 0.08, relax);
    hand.y = lerp(hand.y, near ? -0.09 : 0.14, relax);
    hand.z = lerp(hand.z, near ? 0.045 : 0.05, relax);
    hand.w = lerp(hand.w, near ? -0.012 : -0.24, relax);
    digits.x = lerp(digits.x, near ? 0.78 : 0.24, relax);
    digits.y = lerp(digits.y, near ? 0.52 : 0.16, relax);
    digits.z = lerp(digits.z, near ? 0.46 : 0.1, relax);
    digits.w = lerp(digits.w, near ? -0.035 : 0.045, relax);
  }
}

// In torso space the palms overlap near the small of the back.
// Open the elbows on the way past the flared skirt, on both entry and exit.
function foldBehind(rig: Rig, clasp: number, breath: number) {
  const sweep = 4 * clasp * (1 - clasp);
  for (let i = 0; i < 2; i++) {
    const { arm, forearm, s } = rig.limbs[i];
    const lead = i === 0;
    const t = clasp + (lead ? 0.036 : -0.036) * sweep;
    arm.rotation.x =
      lerp(arm.rotation.x, (lead ? 0.757 : 0.778) + 0.008 * breath, t) +
      0.124 * sweep;
    arm.rotation.z = lerp(arm.rotation.z, -s * 0.07, t) + s * 0.358 * sweep;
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
