import * as T from "three";
import { bridges, coastline, shore } from "./archipelago";
import {
  deckOpening,
  deckRadius,
  deckY,
  gardenInner as garden,
} from "./deck-bounds";
import { rigidTools, group, part, type Paint } from "./parts";

// Preserve world-space paving and baked lighting across the separate
// garden ring, the four causeways and their island landings.
export function islandDeck() {
  const outline = new T.Shape(shore.map((p) => new T.Vector2(p.x, -p.z)));
  const well = new T.Path();
  well.absarc(0, 0, deckOpening, 0, Math.PI * 2, true);
  outline.holes.push(well);
  const main = new T.ShapeGeometry(outline, 64);
  const { position, uv } = main.attributes;
  for (let i = 0; i < position.count; i++)
    uv.setXY(
      i,
      0.5 + position.getX(i) / (2 * deckRadius),
      0.5 + position.getY(i) / (2 * deckRadius),
    );
  return [main, new T.RingGeometry(garden, deckRadius, 128)];
}

type Finish = Record<
  "ink" | "grey" | "ivory" | "brass" | "amber" | "white" | "copper",
  Paint
>;
// Sweep a strip, sharing vertices along the curve. These surfaces are
// folded into the existing plaza finish batches, never per-post draws.
function trim(
  land: T.Group,
  paint: Paint,
  outer: number,
  top: number,
  inner: number,
  bottom: number,
) {
  const a = coastline(outer),
    b = coastline(inner);
  const vertices: number[] = [],
    indices: number[] = [];
  a.forEach((p, i) => {
    vertices.push(p.x, top, p.z, b[i].x, bottom, b[i].z);
    const j = i * 2,
      k = 2 * ((i + 1) % a.length);
    indices.push(j, k, j + 1, j + 1, k, k + 1);
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  part(land, g, paint, 0, 0, 0);
}

export function islandEdges(land: T.Group, m: Finish) {
  const { box } = rigidTools();
  // The sector edge points along the coast. With increasing XZ winding
  // the raised curb faces the traveller, the retaining wall faces the sea.
  trim(land, m.ink, 0.24, deckY, 0.24, 0.055);
  trim(land, m.brass, 0.24, 0.055, 0.43, 0.055);
  trim(land, m.ivory, 0.43, 0.055, 0.43, -0.26);
  trim(land, m.amber, 0.43, -0.26, 0.43, -0.314);
  trim(land, m.grey, 0.43, -0.314, 0.23, -0.62);
  trim(land, m.ink, 0.23, -0.62, -0.3, -2.3);
  trim(land, m.copper, -0.3, -2.3, -0.38, -2.44);
  // The core is enclosed below the plaza, including from the new gaps.
  part(
    land,
    new T.CylinderGeometry(5.08, 4.92, 7.5, 64, 1, true),
    m.ink,
    0,
    deckY - 3.75,
    0,
  );
  const fascia = new T.CylinderGeometry(
    garden,
    garden + 0.66,
    1.67,
    128,
    1,
    true,
  );
  fascia.scale(-1, 1, 1);
  const normals = fascia.getAttribute("normal");
  for (let i = 0; i < normals.count; i++)
    normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i));
  part(land, fascia, m.grey, 0, deckY - 0.835, 0);
  for (const { x, z, start, length, half } of bridges) {
    const bridge = group(
      land,
      x * (start + length * 0.5),
      0,
      z * (start + length * 0.5),
    );
    bridge.rotation.y = Math.atan2(x, z);
    // A recessed runway with black expansion joints and a pair of
    // low lantern rails, so the entire horizon stays visible while running.
    const tiles = Math.ceil(length / 0.5);
    for (let i = 0; i < tiles; i++) {
      const along = ((i + 0.5 - tiles / 2) * length) / tiles;
      box(
        bridge,
        i % 2 ? m.grey : m.ink,
        0,
        deckY + 0.003,
        along,
        2.98,
        0.009,
        length / tiles - 0.012,
      );
    }
    for (const side of [-1, 1]) {
      const rail = side * (half + 0.3);
      box(bridge, m.brass, side * 1.25, deckY + 0.008, 0, 0.08, 0.006, length);
      box(bridge, m.copper, rail, 0.64, 0, 0.088, 0.082, length);
      box(bridge, m.amber, rail, 0.59, 0, 0.055, 0.027, length);
      box(bridge, m.grey, rail, 0.32, 0, 0.048, 0.048, length);
      for (const end of [-1, 1]) {
        const at = (length * 0.5 - 0.13) * end;
        box(bridge, m.ink, rail, 0.405, at, 0.24, 0.78, 0.24);
        box(bridge, m.brass, rail, 0.699, at, 0.285, 0.071, 0.285);
        box(bridge, m.white, rail, 0.846, at, 0.173, 0.214, 0.173);
        box(bridge, m.copper, rail, 0.994, at, 0.24, 0.083, 0.24);
      }
    }
  }
}
