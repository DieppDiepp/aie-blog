import * as T from "three";
import { deckY } from "./deck-bounds";
import type { Finish } from "./crown";
import { paneGrid } from "./glazing";
import { part, radial, ring } from "./parts";
import { wellRail } from "./well-rail";

const rim = wellRail.radius;
const sill = 0.125;
const bays = wellRail.posts;

// Follow the exposed surface from the street up to the ledge, then
// down into the lily bed. A lathe wound the other way hides the top
// from the walking camera and shows the far wall through the curb.
function turned(profile: [number, number][], sides = 4 * bays, start = 0) {
  return new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    sides,
    start,
  ).deleteAttribute("uv");
}

type Edge = [halfWidth: number, y: number, z: number];
type Face = [x: number, bottom: Edge, top: Edge];

function strip(x: number, y: number, z: number, w: number, h: number): Face {
  return [x, [w / 2, y - h / 2, z], [w / 2, y + h / 2, z]];
}

// Join the flat inserts and folded metal of each finish in one template.
// The two end caps follow the same convex section as the exposed faces.
function panels(faces: Face[], section: Edge[] = []) {
  const positions: number[] = [], indices: number[] = [];
  for (const [x, bottom, top] of faces) {
    const i = positions.length / 3;
    for (const [w, y, z] of [bottom, top])
      positions.push(x - w, y, z, x + w, y, z);
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  for (const sign of [-1, 1]) {
    const i = positions.length / 3;
    for (const [w, y, z] of section) positions.push(sign * w, y, z);
    for (let j = i + 1; j + 1 < i + section.length; j++) {
      if (sign < 0) indices.push(i, j, j + 1);
      else indices.push(i, j + 1, j);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function wellGuard(land: T.Group, m: Finish, glass: T.Material) {
  // Seat a brushed copper bevel between the two ceramic courses.
  part(land, turned([[4.85, -0.1], [4.85, 0.058]]), m.ivory, 0, 0, 0);
  part(land, turned([[4.85, 0.058], [4.833, 0.1]]), m.copper, 0, 0, 0);
  const coping = turned([
    [4.833, 0.1],
    [4.8, sill],
    [4.63, sill],
    [4.59, 0.08],
    [4.59, -0.13],
  ]);
  part(land, coping, m.ivory, 0, 0, 0);

  const top = wellRail.trim;
  // Three chords per bay track the rail within 5 mm and leave room for
  // both windings in the packed station glass. Match the lower channel.
  const pane = paneGrid(
    new T.CylinderGeometry(rim, rim, top - sill, 3 * bays, 1, true),
    true,
  );
  // The descent also sees the inside face. As on the bridges, reverse
  // only the indices so the glazing shader and sky sample remain shared.
  const outside = pane.index!.array;
  const both = new Uint16Array(2 * outside.length);
  // Draw the more distant inside face before the near outside face.
  for (let i = 0; i < outside.length; i++)
    both[i] = outside[outside.length - 1 - i];
  both.set(outside, outside.length);
  pane.setIndex(new T.BufferAttribute(both, 1));
  part(land, pane, glass, 0, (top + sill) / 2, 0);

  ring(land, m.brass, rim, wellRail.height, 0.043);
  const seat = wellRail.height - 0.026;
  const channel = turned([
    [rim - 0.021, seat],
    [rim - 0.025, top - 0.018],
    [rim + 0.025, top - 0.018],
    [rim + 0.021, seat],
  ], 3 * bays);
  part(land, channel, m.ink, 0, 0, 0);

  // Flat faces outwards for the keyed clamp and its keeper. All three
  // castings overlap at their open ends, including under the handrail.
  const hex = (profile: [number, number][]) => turned(profile, 6, Math.PI / 6);
  const foot = hex([[0.102, 0.114], [0.102, 0.245], [0.046, 0.319]]);
  const stem = hex([[0.053, 0.294], [0.053, 0.975]]);
  const clamp = hex([
    [0.046, 0.954],
    [0.094, 0.991],
    [0.094, 1.109],
    [0.031, 1.17],
  ]);
  const lamp = wellRail.lamp - rim;
  const ports = panels([
    strip(-0.124, wellRail.lampY, lamp, 0.044, 0.044),
    strip(0, wellRail.lampY, lamp, 0.178, 0.044),
    strip(0.124, wellRail.lampY, lamp, 0.044, 0.044),
  ]);

  // The base is buried in the deck and the return disappears into the
  // coping. Spend those faces on a brushed lip catching the sun instead.
  const base = deckY - 0.006;
  const toe: Edge = [0.196, base, lamp - 0.005];
  const lip: Edge = [0.17, wellRail.lampY + 0.041, lamp - 0.005];
  const crest: Edge = [0.161, sill + 0.021, lamp - 0.032];
  const seatBack: Edge = [0.165, sill - 0.007, lamp - 0.093];
  const housing = panels(
    [[0, toe, lip], [0, crest, seatBack]],
    [[0.196, base, lamp - 0.093], toe, lip, crest, seatBack],
  );
  const hardware = panels([
    strip(-0.016, 0.636, 0.05, 0.009, 0.624),
    strip(0.016, 0.636, 0.05, 0.009, 0.624),
    strip(0, 1.021, 0.086, 0.029, 0.021),
    strip(0, 1.078, 0.086, 0.029, 0.021),
    strip(0, 0.208, 0.093, 0.074, 0.015),
    [0, lip, crest],
  ]);
  radial(land, bays, (post, i) => {
    part(post, foot, m.ink, 0, 0, rim);
    part(post, stem, m.grey, 0, 0, rim);
    part(post, clamp, i % 3 ? m.orange : m.copper, 0, 0, rim);
    part(post, hardware, m.brass, 0, 0, rim);
    part(post, housing, m.ink, 0, 0, rim);
    part(post, ports, m.white, 0, 0, rim);
  });
}
