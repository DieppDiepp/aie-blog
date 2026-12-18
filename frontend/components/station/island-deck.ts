import * as T from "three";
import type { WindowPanels } from "./windows";
import { bridges, coastline, shore } from "./archipelago";
import {
  deckOpening,
  elderRadius,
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
  openings?: ReadonlySet<number>,
) {
  const a = coastline(outer),
    b = coastline(inner);
  const vertices: number[] = [],
    indices: number[] = [];
  a.forEach((p, i) => {
    // The strip starts on the solid central rim. Along a window run
    // keep only the two jambs that join the adjoining solid panels.
    const gap = openings?.has(i);
    if (gap && openings?.has(i - 1)) return;
    const j = vertices.length / 3,
      k = i + 1 === a.length ? 0 : j + 2;
    vertices.push(p.x, top, p.z, b[i].x, bottom, b[i].z);
    if (gap) return;
    indices.push(j, k, j + 1, j + 1, k, k + 1);
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  part(land, g, paint, 0, 0, 0);
}

// Rows of lit galleries under the four landings, between the bevel and
// the copper keel. Replace the wall here so there is no second skin.
// Each bank narrows towards the keel between two sloping ceramic plates.
function lowerGallery(land: T.Group, m: Finish, panes: WindowPanels) {
  const high = coastline(0.23),
    low = coastline(-0.3);
  const upper = -0.62,
    lower = -2.3;
  type Point = [number, number, number];
  const plate: number[] = [],
    faces: number[] = [];
  const openings = new Set<number>();
  const light = [0.32, 0.67, 0.55, 0.26, 0.76, 0.43];
  for (const { site, rim } of bridges) {
    const tile = site.id === "lab" ? 1 : site.id === "plaza" ? 2 : 0;
    for (let j = 0; j < rim.count; j++) {
      const bay = j % 6;
      if (bay === 0 || bay === 5) continue;
      const i = rim.first + j;
      openings.add(i);
      const top = (u: number): Point => [
        high[i].x + (high[i + 1].x - high[i].x) * u,
        upper,
        high[i].z + (high[i + 1].z - high[i].z) * u,
      ];
      const bottom = (u: number): Point => [
        low[i].x + (low[i + 1].x - low[i].x) * u,
        lower,
        low[i].z + (low[i + 1].z - low[i].z) * u,
      ];
      const left = bay === 1,
        right = bay === 4;
      const a = top(left ? 0.19 : 0),
        b = top(right ? 0.81 : 1);
      const c = bottom(left ? 0.68 : 0),
        d = bottom(right ? 0.32 : 1);
      if (left || right) {
        const n = plate.length / 3;
        if (left) plate.push(...top(0), ...a, ...bottom(0), ...c);
        else plate.push(...b, ...top(1), ...d, ...bottom(1));
        faces.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
      }
      panes.quad(
        d,
        c,
        a,
        b,
        tile + (j % 2) * 3,
        0,
        light[Math.floor(j / 6)] * (left || right ? 0.7 : 1),
        j % 3 === 0,
      );
    }
  }
  trim(land, m.ink, 0.23, upper, -0.3, lower, openings);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(plate, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  part(land, g, m.ivory, 0, 0, 0);
  panes.build();
}

// Each landing slab sinks into its base. The lower half of the roof
// similarly overlaps its cap. Keep the two exposed faces and the sides
// on the same 48 bearings as the neighbouring drums.
export function pavilionSlabs() {
  const floor = new T.CylinderGeometry(3.54, 3.54, 0.19, 48, 1, true);
  const tread = new T.CircleGeometry(3.54, 48).rotateX(-Math.PI / 2);
  const roof = new T.CylinderGeometry(3.52, 3.52, 0.26, 48, 1, true);
  const ceiling = new T.CircleGeometry(3.52, 48).rotateX(Math.PI / 2);
  // Only the outer two facets of this diamond light tube emerge from
  // the 3.52 m roof. Continue their slope a few mm inside the drum.
  const light = new T.LatheGeometry(
    [
      new T.Vector2(3.505, -0.046),
      new T.Vector2(3.551, 0),
      new T.Vector2(3.505, 0.046),
    ],
    60,
  );
  return {
    base(parent: T.Group, paint: Paint) {
      part(parent, floor, paint, 0, 0.31, 0);
      part(parent, tread, paint, 0, 0.405, 0);
    },
    lintel(parent: T.Group, paint: Paint, amber: Paint) {
      part(parent, roof, paint, 0, 3.46, 0);
      part(parent, ceiling, paint, 0, 3.33, 0);
      part(parent, light, amber, 0, 3.45, 0);
    },
  };
}

// Square sections terminate inside their sockets. Use flat normals at
// the creases and omit the hidden ends, even on the tapered housings.
function sleeve(base: number, top: number, height: number) {
  const g = new T.CylinderGeometry(
    top * Math.SQRT1_2,
    base * Math.SQRT1_2,
    height,
    4,
    1,
    true,
    Math.PI / 4,
  ).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

export function islandEdges(land: T.Group, m: Finish, panes: WindowPanels) {
  const { box } = rigidTools();
  // The sector edge points along the coast. With increasing XZ winding
  // the raised curb faces the traveller, the retaining wall faces the sea.
  trim(land, m.ink, 0.24, deckY, 0.24, 0.055);
  trim(land, m.brass, 0.24, 0.055, 0.43, 0.055);
  trim(land, m.ivory, 0.43, 0.055, 0.43, -0.26);
  trim(land, m.amber, 0.43, -0.26, 0.43, -0.314);
  trim(land, m.grey, 0.43, -0.314, 0.23, -0.62);
  lowerGallery(land, m, panes);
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
  // The elder now has its own suspended root cradle inside the garden.
  part(
    land,
    new T.CylinderGeometry(2.15, 1.24, 2.1, 32),
    m.ink,
    0,
    deckY - 1.06,
    -elderRadius,
  );
  part(
    land,
    new T.CylinderGeometry(1.58, 1.5, 0.16, 32, 1, true),
    m.copper,
    0,
    deckY - 1.53,
    -elderRadius,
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
  const housing = sleeve(0.24, 0.171, 0.78);
  const diffuser = sleeve(0.2, 0.146, 0.24);
  for (const { x, z, start, length, half } of bridges) {
    const bridge = group(
      land,
      x * (start + length * 0.5),
      0,
      z * (start + length * 0.5),
    );
    bridge.rotation.y = Math.atan2(x, z);
    // Panel tops share the landing atlas. The ends of the rounded
    // handrails terminate inside the lamp posts and need no end caps.
    const post = length * 0.5 - 0.13;
    const grip = new T.CylinderGeometry(0.045, 0.045, post * 2, 8, 1, true);
    grip.rotateX(Math.PI / 2);
    const light = sleeve(0.055, 0.055, post * 2)
      .rotateX(Math.PI / 2)
      .scale(1, 0.5, 1);
    const bar = sleeve(0.048, 0.048, post * 2).rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const rail = side * (half + 0.3);
      box(bridge, m.brass, side * 1.25, deckY + 0.008, 0, 0.08, 0.006, length);
      part(bridge, grip, m.copper, rail, 0.64, 0);
      part(bridge, light, m.amber, rail, 0.59, 0);
      part(bridge, bar, m.grey, rail, 0.32, 0);
      for (const end of [-1, 1]) {
        const at = post * end;
        part(bridge, housing, m.ink, rail, 0.297, at);
        box(bridge, m.brass, rail, 0.699, at, 0.285, 0.071, 0.285);
        part(bridge, diffuser, m.white, rail, 0.845, at);
        box(bridge, m.copper, rail, 0.994, at, 0.24, 0.083, 0.24);
      }
    }
  }
}
