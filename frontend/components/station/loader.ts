import * as T from "three";
import { box, drum, group, part, radial } from "./parts";

import { alloy, type Weld, type Metals, shell, cap, hinge } from "./metalwork";
import { housing, transmission } from "./transmission";
const span = 0.456;
// A rigid two-link arm on a swivelling shoulder. Solve from the rail
// position in either direction, including a skip straight to the last pose.
function linkage(head: T.Group, m: Metals, weld: Weld, s: number) {
  const limbs = [0, 1].map((index) => {
    const link = group(head);
    link.name = index ? "forearm" : "upper-arm";
    const center = 0.665 / 2;
    // Local Y follows the bone. A pair of chromed rods runs inside
    // the fork, with a flexible return line along the outside.
    box(link, m.void, 0, center, -0.031, 0.118, 0.665, 0.072);
    for (const side of [-1, 1]) {
      const x = side * 0.057;
      drum(link, m.chrome, x, center, 0.017, 0.024, 0.548, 10);
      drum(link, m.carbon, x, 0.168, 0.017, 0.034, 0.171, 10);
      for (const y of [0.12, 0.232, 0.481, 0.51])
        drum(link, m.copper, x, y, 0.017, 0.035, 0.014, 10);
    }
    const line = new T.CatmullRomCurve3([
      new T.Vector3(0, 0.037, 0),
      new T.Vector3(0.103, 0.17, 0.012),
      new T.Vector3(0.112, 0.394, 0.018),
      new T.Vector3(0.077, 0.532, 0.01),
      new T.Vector3(0, 0.613, 0),
    ]);
    part(link, new T.TubeGeometry(line, 14, 0.019, 6, false), m.void, 0, 0, 0);
    const a = index ? 0.235 : 0.419;
    shell(link, m.iron, 0, a, 0.037, 0.181, 0.249, 0.079, 0.047);
    shell(link, m.white, 0, a, 0.067, 0.166, 0.223, 0.044, 0.039);
    if (index) {
      for (let j = -2; j <= 2; j++)
        box(link, m.void, j * 0.024, a, 0.091, 0.012, 0.063, 0.004).rotation.z =
          -0.42;
    } else {
      for (let j = -1; j <= 1; j++)
        box(link, m.red, j * 0.033, a, 0.091, 0.02, 0.069, 0.005).rotation.z =
          -0.43;
    }
    for (const side of [-1, 1]) {
      cap(link, m.void, 0.052 * side, a - 0.077, 0.091, 0.009, 0.008, 6);
      cap(link, m.void, -0.052 * side, a + 0.077, 0.091, 0.009, 0.008, 6);
    }
    hinge(link, m, 0, 0, 0.036, index ? 0.119 : 0.125);
    if (index) hinge(link, m, 0, 0.665, 0.019, 0.088);
    weld(link);
    link.scale.set(0.61, span / 0.665, 0.61);
    return link;
  });
  const base = new T.Vector3(0.723 * s, 0.003, 0.532),
    elbow = new T.Vector3(),
    wrist = new T.Vector3();
  const axis = new T.Vector3(),
    pole = new T.Vector3(),
    normal = new T.Vector3(),
    across = new T.Vector3();
  const frame = new T.Matrix4();
  const joints = { elbow, wrist };
  function point(link: T.Group, start: T.Vector3, end: T.Vector3) {
    axis.subVectors(end, start).normalize();
    across.crossVectors(axis, normal);
    link.position.copy(start);
    link.quaternion.setFromRotationMatrix(
      frame.makeBasis(across, axis, normal),
    );
  }
  return (gap: number, spacing: number, take: number, z: number) => {
    wrist.set(
      s * T.MathUtils.lerp(0.807, spacing, take),
      -gap,
      T.MathUtils.lerp(0.55, Math.max(0.528, z + 0.045), take),
    );
    axis.subVectors(wrist, base);
    const length = axis.length();
    axis.normalize();
    pole.set(s, -0.7, 0.45 + 1.44 * (1 - take));
    normal.crossVectors(axis, pole).normalize().multiplyScalar(s);
    pole.crossVectors(normal, axis).multiplyScalar(s);
    elbow
      .lerpVectors(base, wrist, 0.5)
      .addScaledVector(
        pole,
        Math.sqrt(Math.max(0, span * span - (length * length) / 4)),
      );
    point(limbs[0], base, elbow);
    point(limbs[1], elbow, wrist);
    return joints;
  };
}

// The thin inboard plate runs over the thicker outboard one. Both move
// on separate tracks and park behind the shoulder bearings.
function shields(head: T.Group, m: Metals, weld: Weld, side: number) {
  const unit = group(head);
  unit.scale.x = side;
  const outer = group(unit, 0, 0, 0.124),
    inner = group(unit, 0, 0, 0.215);
  outer.name = "outer-shield";
  inner.name = "inner-shield";
  shell(outer, m.carbon, 0.756, 0, 0, 0.442, 1.235, 0.044, 0.172);
  shell(outer, m.iron, 0.713, 0, 0.022, 0.342, 1.199, 0.027, 0.151);
  for (const sign of [-1, 1])
    box(outer, m.copper, 0.837, 0.32 * sign, 0.048, 0.064, 0.324, 0.03);
  weld(outer);
  shell(inner, m.void, 0.346, 0, 0, 0.677, 1.442, 0.047, 0.195);
  shell(inner, m.iron, 0.334, 0, 0.025, 0.623, 1.369, 0.032, 0.156);
  shell(inner, m.carbon, 0.329, 0, 0.046, 0.579, 1.315, 0.021, 0.143);
  housing(inner, m);
  box(inner, m.copper, 0.067, 0, 0.062, 0.046, 1.147, 0.03);
  box(inner, m.fire, 0.064, 0, 0.082, 0.018, 1.038, 0.018);
  box(inner, m.lamp, 0.064, 0, 0.093, 0.008, 0.745, 0.004);
  weld(inner, "loader");
  const shift = transmission(inner, m, weld);
  return (t: number, focus: number, feed: number) => {
    const separation = T.MathUtils.smoothstep(t, 0.254, 0.592);
    const lock = T.MathUtils.smoothstep(t, 0.45, 0.673);
    outer.position.x = 0.307 * lock + 0.143 * focus;
    inner.position.x = 0.698 * separation + 0.055 * lock + 0.161 * focus;
    shift((inner.position.x - outer.position.x) * 0.78 + feed * 0.69);
    return inner.position.x;
  };
}
function chuck(head: T.Group, m: Metals, weld: Weld) {
  const carrier = group(head);
  carrier.name = "locking-collar";
  const axial = group(carrier);
  axial.rotation.x = Math.PI / 2;
  radial(axial, 32, (g, i) => {
    box(g, m.iron, 0, 0.029, 0.839, 0.139, 0.062, 0.093);
    box(g, m.carbon, 0, 0.067, 0.85, 0.126, 0.024, 0.089);
    if (i % 4 === 0) {
      box(g, m.copper, 0, 0.084, 0.857, 0.101, 0.019, 0.052);
      box(g, m.lamp, 0, 0.095, 0.857, 0.062, 0.006, 0.017);
    } else {
      box(g, m.chrome, 0, 0.082, 0.818, 0.102, 0.01, 0.012);
      for (const x of [-0.035, 0, 0.035]) {
        const slit = part(
          g,
          new T.PlaneGeometry(0.019, 0.04),
          m.void,
          x,
          0.081,
          0.855,
        );
        slit.rotation.set(-Math.PI / 2, 0.36, 0, "YXZ");
      }
    }
  });
  weld(carrier);
  return carrier;
}

export function loader(head: T.Group, gap: number, spacing: number) {
  const { m, weld, hingeShadow, fingers } = alloy();
  const collar = chuck(head, m, weld);
  const brackets = group(head);
  for (const s of [-1, 1]) {
    const x = s * 0.721;
    shell(brackets, m.carbon, x, 0.338, 0.485, 0.104, 0.845, 0.046, 0.031);
    cap(brackets, m.iron, x, 0.003, 0.504, 0.092, 0.042);
    box(brackets, m.iron, x, 0.753, 0.233, 0.108, 0.063, 0.523);
    drum(brackets, m.chrome, x, 0.376, 0.52, 0.029, 0.566, 10);
    for (const y of [0.106, 0.14, 0.573, 0.614, 0.65])
      drum(brackets, m.copper, x, y, 0.52, 0.041, 0.019, 10);
  }
  weld(brackets);
  const pairs = [-1, 1].map((s) => ({
    open: shields(head, m, weld, s),
    move: linkage(head, m, weld, s),
  }));
  return (t: number, focus: number, z: number, feed: number) => {
    const release = T.MathUtils.smoothstep(t, 0.092, 0.299);
    const engage = T.MathUtils.smoothstep(t, 0.781, 0.934);
    collar.rotation.z =
      ((release * 2.5 - engage * 0.5 + focus + feed * 6) * Math.PI) / 16;
    const take = T.MathUtils.smoothstep(t, 0.463, 0.69);
    for (const pair of pairs) {
      const x = pair.open(t, focus, feed);
      const { elbow, wrist } = pair.move(gap, spacing, take, z);
      if (elbow.x > 0) {
        hingeShadow.set(elbow.x, elbow.y, x, 0);
        fingers.set(wrist.x, wrist.y);
      }
    }
  };
}
