import * as T from "three";
import { windbreak } from "./glazing";
import { surfaceNormals } from "./float-xyz";
import {
  gripOffset,
  gripRadius,
  gripY,
  lanternY,
  postInset,
  spans,
  stageRails,
} from "./rail-contact";
import { islandRelief } from "./terrain";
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
  // Stop the flat triangulation at each bridge mouth, then stitch the
  // radial hillside grid to the same two vertices on the shoreline.
  const central = shore.filter(
    (_, i) =>
      !bridges.some(({ rim }) => i > rim.first && i < rim.first + rim.count),
  );
  const outline = new T.Shape(central.map((p) => new T.Vector2(p.x, -p.z)));
  const well = new T.Path();
  well.absarc(0, 0, deckOpening, 0, Math.PI * 2, true);
  outline.holes.push(well);
  const main = new T.ShapeGeometry(outline, 64);
  const middle = main.getAttribute("position");
  let count = middle.count,
    elements = main.index!.count;
  for (const bridge of bridges) {
    const { profile } = islandRelief(bridge);
    count += 1 + profile.length * profile[0].length;
    elements += profile.length * (3 + 6 * (profile[0].length - 1));
  }
  const position = new T.BufferAttribute(new Float32Array(3 * count), 3);
  const uv = new T.BufferAttribute(new Float32Array(2 * count), 2);
  const index = new Uint16Array(elements);
  position.array.set(middle.array);
  index.set(main.index!.array);
  let v = middle.count,
    e = main.index!.count;
  for (const bridge of bridges) {
    const { profile } = islandRelief(bridge);
    const center = v++,
      stride = profile[0].length;
    position.setXYZ(center, bridge.site.x, -bridge.site.z, 0);
    for (let i = 0; i < profile.length; i++) {
      const row = profile[i];
      const next = center + 1 + ((i + 1) % profile.length) * stride;
      index[e++] = center;
      index[e++] = next;
      index[e++] = v;
      for (let j = 0; j < row.length; j++) {
        const { x, z, height } = row[j];
        const p = v++;
        position.setXYZ(p, x, -z, height);
        if (!j) continue;
        const q = next + j;
        // Keep this diagonal in sync with terrainHeight.
        index[e++] = p - 1;
        index[e++] = q - 1;
        index[e++] = p;
        index[e++] = p;
        index[e++] = q - 1;
        index[e++] = q;
      }
    }
  }
  for (let i = 0; i < count; i++)
    uv.setXY(
      i,
      0.5 + position.getX(i) / (2 * deckRadius),
      0.5 + position.getY(i) / (2 * deckRadius),
    );
  main.setIndex(new T.BufferAttribute(index, 1));
  main.setAttribute("position", position);
  main.setAttribute("uv", uv);
  main.deleteAttribute("normal");
  surfaceNormals(main);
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
    // The island rim itself has a separate natural cliff profile.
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

// Six fluted faces frame a frosted lens. The two ribs sit just clear
// of the glass, between the rolled collar and the rim of the blue cap.
// All four tools share the existing rail materials and batch ranges.
export function bridgeLantern() {
  const sides = 6;
  function turn(...points: [number, number][]) {
    return new T.LatheGeometry(
      points.map(([r, y]) => new T.Vector2(r, y)),
      sides,
      Math.PI / sides,
    );
  }
  const housing = turn([0.132, 0.041], [0.078, 0.65]);
  const collar = turn([0.077, 0.626], [0.157, 0.701], [0.094, 0.743]);
  const diffuser = turn([0.096, lanternY - 0.112], [0.117, lanternY + 0.112]);

  // One shared apex. Under the projecting lip the cap returns towards
  // the glass, so no open underside is visible while leaning at the rail.
  const points = [0, 1.068, 0];
  const faces: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) * 2 * Math.PI) / sides;
    const x = Math.sin(a),
      z = Math.cos(a);
    const j = 1 + i * 2,
      next = 1 + ((i + 1) % sides) * 2;
    points.push(0.16 * x, 0.962, 0.16 * z, 0.078 * x, 0.928, 0.078 * z);
    faces.push(0, j, next, j + 1, next + 1, j, j, next + 1, next);
  }
  for (const sign of [-1, 1]) {
    const j = points.length / 3;
    for (const [x, y] of [[0.094, 0.718], [0.127, 0.958]])
      points.push(x * sign, y, 0.011 * sign, x * sign, y, -0.011 * sign);
    faces.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
  }
  const hood = new T.BufferGeometry();
  hood.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  hood.setIndex(faces);
  hood.computeVertexNormals();
  return { housing, collar, diffuser, hood };
}

export function mountLantern(
  land: T.Group,
  m: Pick<Finish, "ink" | "brass" | "white">,
  lamps: ReturnType<typeof bridgeLantern>,
  x: number,
  z: number,
) {
  part(land, lamps.housing, m.ink, x, 0, z);
  part(land, lamps.collar, m.brass, x, 0, z);
  part(land, lamps.diffuser, m.white, x, 0, z);
  part(land, lamps.hood, m.ink, x, 0, z);
}

// Open balustrades leave a clear sightline past the concert piano.
// A single lamp on the prow and one at either end frame each stage.
// Reuse all the bridge tools and the static paint batches.
function stageBalustrades(
  land: T.Group,
  m: Finish,
  lamps: ReturnType<typeof bridgeLantern>,
) {
  const post = sleeve(0.147, 0.092, 0.609);
  const cap = new T.CylinderGeometry(0.048, 0.086, 0.097, 6);
  const grip = new T.CylinderGeometry(gripRadius, gripRadius, 1, 8, 1, true)
    .rotateX(Math.PI / 2);
  const bar = sleeve(0.036, 0.036, 1).rotateX(Math.PI / 2);
  const light = sleeve(0.044, 0.044, 1).rotateX(Math.PI / 2);
  for (const rail of stageRails) {
    for (const [i, { a, b, nx, nz, length }] of rail.entries()) {
      if (!i || i === Math.floor(rail.length / 2)) {
        mountLantern(land, m, lamps, a.x, a.z);
      } else {
        part(land, post, m.ink, a.x, 0.35, a.z);
        part(land, cap, m.brass, a.x, gripY + 0.018, a.z);
      }
      const run = group(land, (a.x + b.x) / 2, 0, (a.z + b.z) / 2);
      run.rotation.y = Math.atan2(-nz, nx);
      run.scale.z = length;
      part(run, grip, m.copper, 0, gripY, 0);
      part(run, light, m.amber, 0, gripY - 0.05, 0).scale.y = 0.5;
      part(run, bar, m.grey, 0, 0.308, 0);
    }
    const { b } = rail[rail.length - 1];
    mountLantern(land, m, lamps, b.x, b.z);
  }
}

export function islandEdges(land: T.Group, m: Finish, pane: Paint) {
  const { box } = rigidTools();
  // The sector edge points along the coast. With increasing XZ winding
  // the raised curb faces the traveller, the retaining wall faces the sea.
  const rims = new Set<number>();
  for (const { rim } of bridges)
    for (let i = 0; i < rim.count; i++) rims.add(rim.first + i);
  trim(land, m.ink, 0.24, deckY, 0.24, 0.055, rims);
  trim(land, m.brass, 0.24, 0.055, 0.43, 0.055, rims);
  trim(land, m.ivory, 0.43, 0.055, 0.43, -0.26, rims);
  trim(land, m.amber, 0.43, -0.26, 0.43, -0.314, rims);
  // The packed promenade hull continues beneath the illuminated lip.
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
  const lamps = bridgeLantern();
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
    const post = length * 0.5 - postInset;
    const grip = new T.CylinderGeometry(
      gripRadius,
      gripRadius,
      post * 2,
      8,
      1,
      true,
    );
    grip.rotateX(Math.PI / 2);
    const light = sleeve(0.055, 0.055, post * 2)
      .rotateX(Math.PI / 2)
      .scale(1, 0.5, 1);
    // The glass fits below the palm rest, from the brass curb into the
    // underside of the lamp. Keep the same post pitch as RailContact.
    const sections = spans(length);
    const sillY = 0.055,
      lightY = gripY - 0.05;
    const screen = windbreak(post * 2, lightY - sillY, sections);
    const bar = sleeve(0.048, 0.048, post * 2).rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const rail = side * (half + gripOffset);
      box(bridge, m.brass, side * 1.25, deckY + 0.008, 0, 0.08, 0.006, length);
      part(bridge, grip, m.copper, rail, gripY, 0);
      part(bridge, light, m.amber, rail, lightY, 0);
      part(bridge, bar, m.grey, rail, 0.32, 0);
      part(bridge, screen, pane, rail, (sillY + lightY) / 2, 0).rotation.y =
        Math.PI / 2;
      for (let i = 0; i <= sections; i++) {
        const at = post * ((2 * i) / sections - 1);
        mountLantern(bridge, m, lamps, rail, at);
      }
    }
  }
  stageBalustrades(land, m, lamps);
  return lamps;
}
