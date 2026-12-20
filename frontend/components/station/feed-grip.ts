import * as T from "three";
import { haulStroke, type poseAt } from "./extraction";
import { alloy, cap, shell, type Metals } from "./metalwork";
import { box, drum, group, part, rigidTools } from "./parts";
import { rigidCopies } from "./rig";

// The leading book hinge points down the rails until the index turns.
// These dimensions are in the carriage frame with the book still edge on.
const pinX = -0.116,
  pinZ = 0.535,
  height = -0.512;
const reach = 0.43,
  shoulder = 0.818,
  wristX = 0.109,
  toe = 0.091;
const level = 0.051;
const stowed = -0.49;

function rails(frame: T.Group, slide: T.Group, m: Metals) {
  const { box, drum } = rigidTools();
  for (const side of [-1, 1]) {
    const x = shoulder * side;
    box(frame, m.carbon, x, -0.638, 0.065, 0.111, 0.047, 1.326);
    for (const s of [-1, 1]) {
      const edge = x + s * 0.034;
      cap(frame, m.chrome, edge, -0.593, 0.066, 0.015, 1.303, 10);
      for (const z of [-0.536, 0.53])
        cap(frame, m.copper, edge, -0.593, z, 0.02, 0.052, 10);
    }
    for (const z of [-0.574, 0.715]) {
      box(frame, m.iron, x, -0.596, z, 0.123, 0.089, 0.041);
      box(frame, m.copper, x, -0.599, z + 0.023, 0.084, 0.044, 0.01);
      box(frame, m.lamp, x, -0.598, z + 0.03, 0.053, 0.009, 0.006);
    }
    // A replaceable shoe straddles the guide rods and carries the upright.
    box(slide, m.void, x, -0.062, 0, 0.132, 0.063, 0.121);
    box(slide, m.white, x, -0.038, 0, 0.138, 0.048, 0.112);
    box(slide, m.red, x, -0.037, 0.059, 0.075, 0.032, 0.009);
    drum(slide, m.iron, x, -0.006, 0, 0.057, 0.052, 14);
    drum(slide, m.copper, x, 0.029, 0, 0.031, 0.065, 12);
  }
}

// Identical links run on two levels so a fully folded pair can pass
// over itself without changing the pin-to-pin length.
function link(body: T.Group, m: Metals) {
  const { box, drum } = rigidTools();
  box(body, m.carbon, 0, 0, reach / 2, 0.083, 0.055, reach);
  box(body, m.white, 0, 0.003, reach / 2, 0.092, 0.049, reach - 0.115);
  for (const side of [-1, 1]) {
    box(body, m.iron, side * 0.047, 0.001, reach / 2, 0.004, 0.033, 0.224);
    box(body, m.copper, side * 0.05, 0.001, reach / 2, 0.004, 0.011, 0.145);
  }
  for (const z of [0, reach]) {
    drum(body, m.iron, 0, 0, z, 0.051, 0.063, 14);
    drum(body, m.copper, 0, 0.032, z, 0.038, 0.009, 12);
    drum(body, m.void, 0, 0.039, z, 0.022, 0.009, 8);
    drum(body, m.chrome, 0, 0.044, z, 0.014, 0.006, 6);
  }
  for (let j = -1; j <= 1; j++)
    box(
      body,
      m.red,
      0,
      0.029,
      reach / 2 + j * 0.026,
      0.043,
      0.005,
      0.014,
    ).rotation.y = -0.43;
  drum(body, m.carbon, 0, -level, reach, 0.03, 0.054, 12);
}

function shoe(g: T.Group, m: Metals) {
  // The concave bronze inserts embrace only the forward arc of the
  // 54 mm knuckle. The other half remains attached to the cover.
  const path = new T.Shape();
  path.absarc(0, 0, 0.08, 0, 1.02, false);
  path.absarc(0, 0, 0.054, 1.02, 0, true);
  path.closePath();
  const pad = new T.ExtrudeGeometry(path, {
    depth: 0.102,
    curveSegments: 5,
    bevelEnabled: false,
  });
  part(g, pad, m.copper, -wristX, 0.051, -toe).rotation.x = Math.PI / 2;
  box(g, m.void, -0.022, 0, -0.05, 0.056, 0.096, 0.053);
  shell(g, m.iron, 0, 0.02, -0.018, 0.088, 0.058, 0.059, 0.015);
  box(g, m.carbon, 0, 0.017, 0.012, 0.092, 0.061, 0.016);
  box(g, m.lamp, 0, 0.017, 0.022, 0.05, 0.012, 0.006);
  drum(g, m.copper, 0, -0.039, 0, 0.024, 0.105, 10);
  drum(g, m.void, 0, -0.093, 0, 0.031, 0.011, 12);
}

// The drive uses an absolute pose, even on a rewind, photo or manual seek.
export function feedGrip(carriage: T.Group) {
  const root = group(carriage);
  root.name = "Archive transfer forks";
  const { m, weld } = alloy();
  const frame = group(root),
    slide = group(root);
  rails(frame, slide, m);
  weld(frame);
  weld(slide);
  const links = rigidCopies(root, 4, (g) => link(g, m), weld);
  const casting = new T.Group();
  shoe(casting, m);
  weld(casting);
  const forks = [-1, 1].map((side, i) => {
    const jaw = casting.clone();
    jaw.scale.x = side;
    root.add(jaw);
    const upper = links.pivots[i * 2],
      lower = links.pivots[i * 2 + 1];
    lower.rotation.z = Math.PI;
    return { side, jaw, upper, lower };
  });
  let previousZ = NaN,
    previousGrip = NaN;
  function set({ grip, haul, approach, stow }: ReturnType<typeof poseAt>) {
    // Clear the whole sweep of the covers, including the inside of the
    // near hinge at the widest presentation angle. The rails slide as one
    // in the saddles after the jaws let go, before either cover opens.
    root.position.z = -1.025 * stow;
    const z = T.MathUtils.lerp(
      stowed,
      pinZ + toe - haulStroke * (1 - haul),
      approach,
    );
    if (previousZ === z && previousGrip === grip) return;
    previousZ = z;
    previousGrip = grip;
    slide.position.set(0, height, z);
    for (const { side, jaw, upper, lower } of forks) {
      const x = side * shoulder;
      const wrist = T.MathUtils.lerp(side * 0.687, pinX + side * wristX, grip);
      const half = (wrist - x) / 2;
      const bow = Math.sqrt(reach * reach - half * half);
      const angle = Math.atan2(half, bow);
      jaw.position.set(wrist, height, z);
      upper.position.set(x, height + level, z);
      lower.position.set(wrist, height - level, z);
      upper.rotation.y = angle;
      lower.rotation.y = -angle;
    }
    links.update();
  }
  return { root, forks, set };
}
