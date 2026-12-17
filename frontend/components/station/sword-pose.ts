import * as T from "three";
import type { explorer } from "./visitorModel";
import type { SwordSequence } from "./sword-sequence";
import { tip } from "./sword";

// Radians in the traveller's frame (+Z forward). Shoulder bearing and
// elevation, elbow flexion, blade bearing and elevation, wrist roll, waist.
// The blade trails the hand on acceleration and leads it on the follow-through.
type Key = [number, number, number, number, number, number, number];
const forms: [Key, Key, Key][] = [
  // Descending diagonal.
  [
    [-1.32, 0.4, 0.97, -2.22, 0.95, 0.6, -0.54],
    [-0.12, 0.09, 0.23, -0.45, 0.21, 0.76, 0.12],
    [0.84, -0.27, 0.51, 1.42, -0.45, 0.82, 0.72],
  ],
  // Return from the opposite hip.
  [
    [0.75, -0.44, 0.69, 1.17, -0.59, 0.64, 0.55],
    [-0.16, -0.03, 0.23, 0.26, -0.18, 0.69, 0.04],
    [-1.43, 0.61, 0.85, -2, 0.83, 0.78, -0.62],
  ],
  // Level draw across the chest.
  [
    [-1.48, -0.38, 0.86, -2.39, -0.24, 0.11, -0.62],
    [-0.02, -0.18, 0.21, -0.56, -0.08, 0.04, 0.05],
    [1.04, -0.1, 0.35, 1.63, 0.09, -0.05, 0.89],
  ],
  // Pull back, extend, retract. Keep the point on the same line.
  [
    [-0.92, -1.05, 1.84, -0.07, 0.32, 1.42, -0.37],
    [-0.06, -0.14, 0.09, 0.01, 0.02, 1.53, 0.54],
    [0.02, -0.24, 0.52, -0.08, 0.13, 1.52, 0.34],
  ],
  // High guard followed by a two-stage overhead arc.
  [
    [-0.67, 0.99, 0.94, -1.26, 1.52, 1.54, -0.45],
    [-0.24, 0.25, 0.24, -0.28, 0.82, 1.6, 0.16],
    [0.38, -0.51, 0.28, 0.55, -0.8, 1.69, 0.55],
  ],
];
const smooth = T.MathUtils.smoothstep;
const mix = T.MathUtils.lerp;
type Rig = ReturnType<typeof explorer>;
export function swordPose(rig: Rig) {
  const { torso, head, blade } = rig;
  const { arm, forearm } = rig.limbs[0];
  const off = rig.limbs[1].arm;
  arm.rotation.order = "YXZ";
  blade.rotation.order = "YXZ";
  // Solve the high elbow once in torso space. Project the socket onto
  // the hand's reach, accounting for the sleeve's non-uniform X scale.
  const grip = new T.Vector3(0, -0.375, 0.003);
  const reach = new T.Quaternion().setFromEuler(
    new T.Euler(-2.24, -1.94, 0, "YXZ"),
  );
  const elbow = forearm.position
    .clone()
    .applyQuaternion(reach)
    .add(arm.position);
  const toward = new T.Vector3(-0.304, 0.553, -0.31)
    .sub(elbow)
    .applyQuaternion(reach.clone().invert())
    .divide(arm.scale);
  const fold = new T.Quaternion().setFromUnitVectors(
    grip.clone().normalize(),
    toward.normalize(),
  );
  const hook = grip
    .clone()
    .applyQuaternion(fold)
    .multiply(arm.scale)
    .applyQuaternion(reach)
    .add(elbow);
  const resting = new T.Quaternion().setFromEuler(
    new T.Euler(0.84, 1.64, Math.PI / 2, "YXZ"),
  );
  const sweep = new T.Quaternion().setFromEuler(
    new T.Euler(0.06, -2.81, 0.92, "YXZ"),
  );
  const wide = new T.Quaternion().setFromEuler(
    new T.Euler(-1.49, -1.97, -0.17, "YXZ"),
  );
  const release = new T.Quaternion().setFromEuler(new T.Euler(-0.42, 0, 0));
  const onBack = new T.Quaternion();
  return (
    sequence: SwordSequence,
    run: number,
    dash: number,
    air: number,
    reduce: boolean,
  ) => {
    const reachTime = sequence.drawn;
    arm.rotation.y = 0;
    forearm.rotation.y = forearm.rotation.z = 0;
    const p = sequence.phase;
    onBack.copy(torso.quaternion).multiply(resting);
    if (!reachTime) {
      // Follow the outfit while running, jumping, turning or dashing.
      torso.updateMatrix();
      blade.position.copy(hook).applyMatrix4(torso.matrix);
      blade.quaternion.copy(onBack);
      return;
    }
    // The same reversible arc seats the weapon and releases the hand.
    if (reachTime <= 0.4) {
      const k = smooth(reachTime, 0, 0.4);
      arm.quaternion.slerp(reach, k);
      forearm.quaternion.slerp(fold, k);
      torso.updateMatrix();
      blade.position.copy(hook).applyMatrix4(torso.matrix);
      blade.quaternion.copy(onBack);
      return;
    }
    const form = forms[sequence.move - 1];
    let yaw = -2.23 - 0.28 * run - 0.21 * dash;
    let elevation = -0.55 + 0.29 * run + 0.47 * dash + 0.13 * air;
    let roll = 0.68;
    // Let the free arm pump normally. Carry the point well outside the
    // stride and trail it behind the body during a sprint or a dash.
    arm.rotation.z = -0.245 - 0.17 * air - 0.105 * run;
    arm.rotation.x =
      0.16 +
      0.46 * run +
      0.37 * dash +
      0.27 * run * Math.cos(arm.rotation.x + 1.62);
    forearm.rotation.x = -0.31 - 0.29 * run + 0.19 * dash;
    if (form) {
      const wind = smooth(p, 0, 0.24);
      const last = forms[sequence.previous - 1]?.[2];
      const recover = sequence.chained ? 0 : smooth(p, 0.74, 1);
      const weight = (last ? 1 : wind) * (1 - recover);
      const t = smooth(p, 0.22, 0.74);
      // Quadratic through the authored contact at mid-swing.
      function curve(i: number) {
        const a = form[0][i],
          b = form[1][i],
          c = form[2][i];
        const value = mix(a, c, t) + 4 * t * (1 - t) * (b - (a + c) * 0.5);
        return last ? mix(last[i], value, wind) : value;
      }
      const follow = last ? 1 - wind + t : t;
      const flex = Math.max(0.075, curve(2));
      const twist = curve(6);
      const reach = sequence.move === 4 ? 1 : 0.69;
      const dip = weight * (0.024 + 0.042 * t);
      torso.rotation.y = mix(torso.rotation.y, twist, weight);
      torso.rotation.x = mix(
        torso.rotation.x,
        0.025 + 0.19 * follow * reach,
        weight,
      );
      torso.rotation.z +=
        weight *
        (sequence.move === 5 ? 0.045 : -0.08 * Math.cos(Math.PI * follow));
      // Keep the gaze on the forward line. No root translation or view kick.
      head.rotation.y -= 0.65 * weight * twist;
      head.rotation.x += weight * (0.07 * follow - 0.067);
      arm.rotation.y = weight * (curve(0) - twist);
      arm.rotation.x = mix(
        arm.rotation.x,
        -Math.PI / 2 - curve(1) + flex * 0.52 + torso.rotation.x,
        weight,
      );
      arm.rotation.z *= 1 - weight;
      forearm.rotation.x = mix(forearm.rotation.x, -flex, weight);
      off.rotation.z += weight * (0.37 + 0.36 * follow);
      off.rotation.x = mix(off.rotation.x, 0.94 - 0.38 * twist, weight);
      yaw = mix(yaw, curve(3), weight);
      elevation = mix(elevation, curve(4), weight);
      roll = mix(roll, curve(5), weight);
      if (!reduce)
        rig.bend.y = T.MathUtils.clamp(
          rig.bend.y - 1.6 * dip * twist,
          -0.48,
          0.48,
        );
    }
    if (reachTime < 0.72) {
      const k = smooth(reachTime, 0.4, 0.72);
      arm.quaternion.copy(reach).slerp(wide, k);
      forearm.quaternion.copy(fold).slerp(release, k);
    } else if (reachTime < 1) {
      const k = 1 - smooth(reachTime, 0.72, 1);
      arm.quaternion.slerp(wide, k);
      forearm.quaternion.slerp(release, k);
    }
    // Resolve the grip after both arm joints. Keep blade length independent
    // of the non-uniform scale of the fitted sleeves and either body type.
    torso.updateMatrix();
    arm.updateMatrix();
    forearm.updateMatrix();
    blade.position
      .set(0, -0.375, 0.003)
      .applyMatrix4(forearm.matrix)
      .applyMatrix4(arm.matrix)
      .applyMatrix4(torso.matrix);
    const lowest = Math.asin(
      T.MathUtils.clamp(
        (0.057 - blade.position.y) / (tip * blade.scale.z),
        -1,
        1,
      ),
    );
    blade.rotation.set(-Math.max(elevation, lowest), yaw, roll);
    if (reachTime < 0.72) {
      blade.quaternion.copy(onBack).slerp(sweep, smooth(reachTime, 0.4, 0.72));
    } else if (reachTime < 1) {
      blade.quaternion.slerp(sweep, 1 - smooth(reachTime, 0.72, 1));
    }
  };
}
