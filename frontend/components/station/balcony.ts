import { deckRadius as rim } from "./deck-bounds";
import * as T from "three";
import { box, drum, group, part, radial } from "./parts";

type Finish = Record<
  | "ivory"
  | "ink"
  | "copper"
  | "brass"
  | "glass"
  | "amber"
  | "grey"
  | "white"
  | "cyan",
  T.Material
>;

function shell(
  parent: T.Group,
  m: T.Material,
  radius: number,
  top: number,
  depth: number,
  sides: number,
  inset = 0,
) {
  part(
    parent,
    new T.CylinderGeometry(radius, radius - inset, depth, sides, 1, true),
    m,
    0,
    top - depth / 2,
    0,
  );
}

// From the upper line the deck rim is in the foreground. Give it a real
// cross-section under the tiles. No side faces inside the plinth.
export function promenadeEdge(land: T.Group, m: Finish) {
  shell(land, m.ivory, rim, -0.078, 0.225, 128);
  shell(land, m.copper, rim, -0.303, 0.062, 128);
  shell(land, m.ink, rim, -0.365, 1.49, 128, 1.37);
  shell(land, m.amber, rim - 0.02, -0.416, 0.043, 128, 0.039);
  shell(land, m.grey, rim - 1.33, -1.855, 0.27, 128, 0.39);
  radial(land, 48, (frame, i) => {
    const rib = group(frame, 0, -0.98, rim - 0.502);
    rib.rotation.x = 0.75;
    box(rib, m.grey, 0, 0, 0, 0.25, 1.66, 0.135);
    box(rib, i % 4 ? m.brass : m.white, 0, 0.37, 0.076, 0.105, 0.62, 0.043);
  });
}

export function observatoryTrim(dome: T.Group, scope: T.Group, m: Finish) {
  // Rotating instrument deck and the bearing at the pivot.
  shell(dome, m.ink, 3.49, 0.73, 0.32, 48);
  shell(dome, m.brass, 3.52, 0.77, 0.057, 48);
  shell(dome, m.copper, 3.52, 0.49, 0.05, 48);
  radial(dome, 32, (arm, i) => {
    box(
      arm,
      i % 4 === 0 ? m.amber : m.grey,
      0,
      0.61,
      3.497,
      i % 4 === 0 ? 0.38 : 0.24,
      0.085,
      0.047,
    );
  });
  shell(dome, m.brass, 1.51, 1.28, 0.11, 36);
  shell(dome, m.grey, 1.47, 0.71, 0.14, 36);
  const pivot = group(dome, 0, 2.73, 0);
  pivot.rotation.y = scope.rotation.y;
  for (const side of [-1, 1]) {
    const fork = group(pivot, 0.77 * side, 0, 0);
    box(fork, m.ivory, 0, -0.71, 0, 0.22, 1.5, 0.52);
    box(fork, m.ink, 0, -0.83, 0.24, 0.16, 1.13, 0.09);
    const joint = group(fork);
    joint.rotation.z = -Math.PI / 2;
    drum(joint, m.ink, 0, 0, 0, 0.426, 0.41, 16);
    drum(joint, m.brass, 0, side * 0.22, 0, 0.346, 0.071, 16);
    drum(joint, m.glass, 0, side * 0.27, 0, 0.235, 0.045, 16);
    drum(joint, m.cyan, 0, side * 0.3, 0, 0.068, 0.045, 10);
  }
  // Optical baffles, focus rails and separate spotting scope.
  for (const y of [-2.67, -2.54, -2.41, 2.53])
    shell(scope, m.copper, 0.56, y, 0.062, 24);
  drum(scope, m.ink, 0, -3.21, 0, 0.36, 0.23, 20);
  drum(scope, m.brass, 0, -3.345, 0, 0.294, 0.11, 20);
  drum(scope, m.glass, 0, -3.413, 0, 0.237, 0.038, 20);
  for (const side of [-1, 1]) {
    box(scope, m.grey, side * 0.55, 1.51, 0, 0.092, 1.92, 0.095);
    for (const y of [0.64, 2.37])
      box(scope, m.brass, side * 0.55, y, 0, 0.127, 0.136, 0.16);
  }
  for (const y of [0.83, 1.96])
    box(scope, m.grey, 0, y, -0.61, 0.15, 0.13, 0.24);
  drum(scope, m.ink, 0, 1.52, -0.73, 0.125, 1.88, 10);
  drum(scope, m.brass, 0, 2.46, -0.73, 0.143, 0.11, 10);
  drum(scope, m.cyan, 0, 2.52, -0.73, 0.09, 0.021, 10);
}
