import { deckRadius as rim } from "./deck-bounds";
import * as T from "three";
import { rigidTools, group, part, radial } from "./parts";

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
  const { box } = rigidTools();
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
