import * as T from "three";
import type { explorer } from "./visitorModel";
import type { SwordSequence } from "./sword-sequence";
import { tip } from "./sword";

// Radians in the traveller's frame (+Z forward). Shoulder bearing and
// elevation, elbow flexion, blade bearing and elevation, wrist roll, waist.
// The blade trails the hand on acceleration and leads it on the follow-through.
type Key = [number, number, number, number, number, number, number];
const forms: [Key, Key, Key][] = [
  // Open low with a rising flourish, wrist leading the point.
  [
    [-1.32, -0.51, 0.8, -2.08, -0.64, 0.23, -0.53],
    [-0.19, -0.12, 0.2, -0.45, -0.08, 0.67, 0.11],
    [0.92, 0.48, 0.56, 1.31, 0.77, 1.25, 0.65],
  ],
  // Roll the blade over the shoulder and trace a descending crescent.
  [
    [0.88, 0.62, 0.75, 1.45, 0.97, 1.32, 0.58],
    [-0.12, 0.16, 0.24, 0.27, 0.44, 0.5, 0.14],
    [-1.37, -0.29, 0.42, -1.96, -0.56, -0.07, -0.59],
  ],
  // Draw the elbow in for a fencing thrust, then present the free hand.
  [
    [-0.93, -0.88, 1.55, -0.48, 0.22, 1.14, -0.39],
    [-0.05, 0.025, 0.1, 0.02, 0.1, 1.58, 0.56],
    [-0.88, 0.24, 0.55, -1.08, 0.46, 1.05, -0.18],
  ],
  // A wide level sweep during the turn. Leave the arm extended so
  // the point draws an arc outside the skirts.
  [
    [-1.29, 0.17, 0.59, -1.78, 0.36, 0.43, -0.54],
    [-1.14, -0.24, 0.16, -1.42, -0.14, 0.18, -0.29],
    [-0.83, 0.4, 0.69, -1.15, 0.66, 0.98, 0.14],
  ],
  // Lift into a salute and finish on a long diagonal.
  [
    [-0.69, 0.94, 0.96, -1.19, 1.35, 1.47, -0.43],
    [-0.15, 0.17, 0.2, -0.27, 0.62, 1.65, 0.17],
    [0.38, -0.52, 0.48, 0.59, -0.91, 1.29, 0.46],
  ],
];
// When the feet are running, let the shoulder carry the fourth cut
// across the front instead of holding the blade out for a body turn.
// The entry and exit stay common so stopping never breaks a link.
const passingCut: Key = [0.29, -0.18, 0.23, 0.54, 0.025, 1.07, 0.49];
// Upper arm spread, backward reach, elbow fold, body inclination,
// lateral tilt and chin. These also interpolate through linked cuts.
const accents = [
  [
    [0.35, 0.23, 0.38, 0.09, -0.06, 0.01],
    [1.06, 0.31, 0.68, 0.085, 0.13, -0.025],
    [1.77, -0.24, 0.87, -0.1, 0.17, -0.14],
  ],
  [
    [1.54, -0.13, 0.92, -0.07, 0.11, -0.06],
    [0.64, 0.53, 0.31, 0.12, 0, 0.04],
    [0.41, 0.88, 0.86, 0.15, -0.12, 0.08],
  ],
  [
    [0.56, 0.35, 1.2, 0.04, 0, -0.05],
    [1.24, 0.73, 0.46, 0.22, 0.08, -0.055],
    [1.37, -0.21, 0.52, -0.07, -0.1, -0.14],
  ],
  [
    [1.01, 0.16, 0.73, 0.03, -0.08, -0.05],
    [1.09, 0.46, 0.63, 0.085, 0.09, -0.06],
    [1.87, 0.12, 0.46, 0.06, -0.08, -0.14],
  ],
  [
    [2.17, -0.08, 0.96, -0.09, -0.09, -0.13],
    [1.67, 0.39, 0.31, 0.08, 0.05, 0.01],
    [1.18, 0.71, 0.27, 0.21, 0.12, 0.09],
  ],
];
const smooth = T.MathUtils.smoothstep;
const mix = T.MathUtils.lerp;
type Rig = ReturnType<typeof explorer>;
export function swordPose(rig: Rig) {
  const { torso, head, blade } = rig;
  const { arm, forearm } = rig.limbs[0];
  const { arm: off, forearm: free } = rig.limbs[1];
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
    bow: number,
    pivoting: boolean,
  ) => {
    const reachTime = sequence.drawn;
    free.rotation.z = free.rotation.y = arm.rotation.y = 0;
    forearm.rotation.y = forearm.rotation.z = 0;
    const p = sequence.move ? sequence.phase : 1;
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
    const figure = sequence.figure;
    const form = forms[figure - 1];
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
      const loop = sequence.previous === 5;
      const wind = smooth(p, 0, loop ? 0.35 : 0.24);
      const last = forms[sequence.previous - 1]?.[2];
      const carry = (1 - wind) * sequence.previousStrength;
      const weight = (wind + carry) * sequence.strength;
      const blend = wind / (wind + carry || 1);
      // The thrust arrives early and suspends for a beat. Keep the
      // waist just ahead of the shoulder, the point just behind it.
      const t =
        figure === 3
          ? 0.5 * (smooth(p, 0.18, 0.4) + smooth(p, 0.485, 0.74))
          : smooth(
              p,
              loop ? 0.24 : figure === 2 ? 0.12 : figure === 5 ? 0.23 : 0.17,
              0.74,
            );
      const arc = 4 * t * (1 - t);
      const lead = figure === 3 ? 0 : arc;
      const port = t - 0.128 * lead;
      // Quadratic through the authored contact. Timing offsets vanish
      // at either end, including on the fifth-to-first low moulinet.
      const contact = figure === 4 && !pivoting ? passingCut : form[1];
      function curve(i: number, at = t) {
        const a = form[0][i],
          b = contact[i],
          c = form[2][i];
        const value = mix(a, c, at) + 4 * at * (1 - at) * (b - (a + c) * 0.5);
        return last ? mix(last[i], value, blend) : value;
      }
      function accent(i: number) {
        const row = accents[figure - 1];
        const at = i < 3 ? port : t;
        const q =
          at < 0.5
            ? mix(row[0][i], row[1][i], smooth(at, 0, 0.5))
            : mix(row[1][i], row[2][i], smooth(at, 0.5, 1));
        return last ? mix(accents[sequence.previous - 1][2][i], q, blend) : q;
      }
      const flex = Math.max(0.075, curve(2));
      const twist = curve(6, t + 0.079 * lead);
      torso.rotation.y = mix(torso.rotation.y, twist, weight);
      torso.rotation.x = mix(torso.rotation.x, accent(3), weight);
      torso.rotation.z += weight * accent(4);
      head.rotation.y -= 0.65 * weight * twist;
      head.rotation.x += weight * accent(5);
      head.rotation.z -= weight * 0.56 * accent(4);
      arm.rotation.y = weight * (curve(0) - twist);
      arm.rotation.x = mix(
        arm.rotation.x,
        -Math.PI / 2 - curve(1) + flex * 0.52 + torso.rotation.x,
        weight,
      );
      arm.rotation.z *= 1 - weight;
      forearm.rotation.x = mix(forearm.rotation.x, -flex, weight);
      off.rotation.z = mix(off.rotation.z, accent(0), weight);
      off.rotation.x = mix(off.rotation.x, accent(1), weight);
      free.rotation.x = mix(free.rotation.x, -accent(2), weight);
      // Open the palm with the lifted arm, then soften the wrist.
      free.rotation.y = weight * (0.57 * accent(0) - 0.36 * accent(2));
      forearm.rotation.y = weight * (curve(5) - 0.68) * 0.52;
      // Unwrap the return arc so the blade stays outside the head.
      if ((figure === 1 && p >= 0.74) || (figure === 2 && p <= 0.24))
        yaw += 2 * Math.PI;
      const point = t - (figure === 4 ? 0.04 : 0.087) * lead;
      yaw = mix(yaw, curve(3, point), weight);
      elevation = mix(elevation, curve(4, point), weight);
      roll = mix(roll, curve(5, port) + 0.29 * lead, weight);
    }
    if (bow) {
      // Keep the point clear of the skirt. Take the free hand in first,
      // then fold from the hips and let the chin follow the chest.
      const hand = smooth(bow, 0, 0.82);
      const incline = smooth(bow, 0.14, 1);
      torso.rotation.x += 0.42 * incline;
      torso.rotation.y -= 0.185 * bow;
      torso.rotation.z -= 0.062 * bow;
      head.rotation.x += 0.155 * incline;
      head.rotation.z += 0.078 * bow;
      off.rotation.x = mix(off.rotation.x, -0.53, hand);
      off.rotation.z = mix(off.rotation.z, 0.135, hand);
      free.rotation.x = mix(free.rotation.x, -2.12, hand);
      free.rotation.z = -0.99 * hand;
      arm.rotation.z = mix(arm.rotation.z, -1.06, bow);
      arm.rotation.x = mix(arm.rotation.x, 0.06, bow);
      forearm.rotation.x = mix(forearm.rotation.x, -0.48, bow);
      yaw = mix(yaw, -1.93, bow);
      elevation = mix(elevation, -0.27, bow);
      roll = mix(roll, 1.44, bow);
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
