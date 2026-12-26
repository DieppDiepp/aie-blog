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

// A square brass socket and a low blue hood cradle the glass. Turn
// the centre course an eighth of a turn so each window is a kite.
// All four sides share their seam vertices, including at the eaves.
export function bridgeLantern() {
  function ring(r: number, y: number, turn = 0) {
    const points: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = turn + i * Math.PI / 2;
      points.push(r * Math.sin(a), y, r * Math.cos(a));
    }
    return points;
  }
  function tool(points: number[], faces: number[]) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    return g;
  }
  function band(low: number, high: number) {
    const faces: number[] = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      faces.push(low + i, low + j, high + i, high + i, low + j, high + j);
    }
    return faces;
  }
  const bevel = Math.PI / 4;

  // Both open ends of the stem are buried, even at the four corners.
  const housing = tool(
    [...ring(0.126, 0.041, bevel), ...ring(0.079, 0.687, bevel)],
    band(0, 4),
  );
  const low = ring(0.088, lanternY - 0.118);
  const waist = ring(0.116, lanternY + 0.022, bevel);
  const high = ring(0.112, lanternY + 0.118);
  const glass: number[] = [];
  const brass = [...band(0, 4), ...band(4, 8)];
  const frame = [
    ...ring(0.054, 0.625),
    ...ring(0.132, 0.694),
    ...low,
    ...waist,
  ];
  const lid = [...ring(0.168, 0.982), ...high, ...waist, 0, 1.033, 0];
  const roof = band(4, 0);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, k = (i + 3) % 4;
    glass.push(i, 4 + i, 4 + k, 4 + k, 4 + i, 8 + i);
    brass.push(8 + i, 8 + j, 12 + i);
    roof.push(i, j, 12, 8 + i, 4 + j, 4 + i);
  }
  // Two tapered inlays, facing along the bridge, end inside the socket.
  for (const side of [-1, 1]) {
    const i = frame.length / 3;
    frame.push(
      0, 0.16, 0.086 * side,
      0.015 * side, 0.65, 0.061 * side,
      -0.015 * side, 0.65, 0.061 * side,
    );
    brass.push(i, i + 1, i + 2);
  }
  return {
    housing,
    collar: tool(frame, brass),
    diffuser: tool([...low, ...waist, ...high], glass),
    hood: tool(lid, roof),
  };
}

// Keep the original ivory of the other fixtures in this static batch.
// Tint only the glass tools. Linear RGB fades towards amber at the
// socket and the upper edge, leaving a bright filament at the fold.
export function tintLanterns(
  geometry: T.BufferGeometry,
  sources: T.BufferGeometry[],
  diffuser: T.BufferGeometry,
) {
  const positions = diffuser.attributes.position;
  const lens = new Uint8Array(positions.count * 3).fill(255);
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    if (y < lanternY - 0.1) lens.set([249, 91, 31], 3 * i);
    if (y > lanternY + 0.1) lens.set([234, 125, 65], 3 * i);
  }
  const colors = new Uint8Array(geometry.attributes.position.count * 3).fill(255);
  let offset = 0;
  for (const source of sources) {
    if (source === diffuser) colors.set(lens, offset);
    offset += source.attributes.position.count * 3;
  }
  geometry.setAttribute("color", new T.BufferAttribute(colors, 3, true));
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
    for (const { a, b, nx, nz, length, lamp } of rail) {
      if (lamp) mountLantern(land, m, lamps, a.x, a.z);
      else {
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
