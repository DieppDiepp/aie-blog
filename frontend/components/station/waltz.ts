import { MathUtils, Vector3 } from "three";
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
  [4.58, 0.06, -0.59, -1.32, 0.09, -1.18, 0.05, 0.16],
  [5.02, 0.08, -0.47, -0.94, 0.36, -0.91, 0.15, 0.26],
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
  step(t: number, dt: number, reset: boolean, strength = 1, still = false) {
    if (reset) {
      this.time =
        this.weight =
        this.spin =
        this.pivot =
        this.point =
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
    this.pivot = w * windowed(at, 1.84, 2.64, 3.79, 4.58);
    // The guide answers the dancer's bow a beat later. Read the
    // authored time, including the hold and release of a single click.
    this.salute = w * windowed(at, 7.14, 7.67, 7.81, 8.32);
    this.point = w * windowed(at, 5.69, 6.58, 7.46, 8.35);
    this.sink =
      w *
      (0.05 * windowed(at, 0.37, 1.28, 1.35, 2.04) +
        0.055 * windowed(at, 3.85, 4.71, 4.97, 5.91) +
        0.071 * windowed(at, 6.6, 7.54, 7.65, 8.45));
  }
  upperBody(rig: Rig) {
    const w = this.weight;
    if (!w) return;
    const t = this.time,
      { head, torso, gaze, mood } = rig;
    const high = windowed(t, 2.48, 3.19, 3.52, 4.38);
    const low = windowed(t, 4.01, 4.83, 5, 5.75);
    const bow = windowed(t, 6.65, 7.51, 7.68, 8.45);
    const spot =
      windowed(t, 2.22, 2.8, 2.93, 3.28) - windowed(t, 3.1, 3.5, 3.62, 4.11);
    const wind = windowed(t, 0.35, 1.36, 1.47, 2.66);
    torso.rotation.x = lerp(
      torso.rotation.x,
      -0.035 + 0.14 * low + 0.21 * bow - 0.09 * high,
      w,
    );
    torso.rotation.y = lerp(
      torso.rotation.y,
      -0.39 * wind + 0.28 * spot + 0.18 * low - 0.14 * bow,
      w,
    );
    torso.rotation.z = lerp(
      torso.rotation.z,
      0.062 * wind - 0.065 * high + 0.068 * bow,
      w,
    );
    head.rotation.x = lerp(
      head.rotation.x,
      -0.12 * high + 0.19 * low + 0.15 * bow - 0.082 * wind,
      w,
    );
    head.rotation.y = lerp(
      head.rotation.y,
      0.26 * wind - 0.56 * spot - 0.24 * bow,
      w,
    );
    head.rotation.z = lerp(head.rotation.z, -0.1 + 0.13 * high + 0.16 * bow, w);
    gaze.x = lerp(gaze.x, -0.58 * spot + 0.37 * wind - 0.46 * bow, w);
    gaze.y = lerp(gaze.y, 0.28 * high - 0.53 * low - 0.41 * bow, w);
    gaze.z = Math.max(
      gaze.z,
      Math.round(
        4 *
          w *
          Math.max(
            windowed(t, 3.68, 3.86, 4.15, 4.4),
            windowed(t, 6.7, 6.92, 7.67, 8.02),
          ),
      ),
    );
    mood.x = lerp(mood.x, 0.28 - 0.19 * low + 0.1 * bow, w);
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
      const fold =
        windowed(beat, 0.86, 1.34, 1.43, 1.84) +
        windowed(beat, 4.06, 4.55, 4.8, 5.56);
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
      const reach = w * (1 - 0.9 * fold);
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
  }
}
