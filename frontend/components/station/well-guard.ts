import * as T from "three";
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

// Flush inlays share a template per finish. No buried backs or side
// faces on the two bolt heads, the flutes or the three lamp lenses.
function inlays(rows: [number, number, number, number, number][]) {
  const positions: number[] = [], indices: number[] = [];
  for (const [x, y, z, w, h] of rows) {
    const i = positions.length / 3;
    for (const v of [-0.5, 0.5])
      for (const u of [-0.5, 0.5]) positions.push(x + u * w, y + v * h, z);
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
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
  const ports = inlays([
    [-0.124, wellRail.lampY, lamp, 0.044, 0.044],
    [0, wellRail.lampY, lamp, 0.178, 0.044],
    [0.124, wellRail.lampY, lamp, 0.044, 0.044],
  ]);
  const hardware = inlays([
    [-0.016, 0.636, 0.05, 0.009, 0.624],
    [0.016, 0.636, 0.05, 0.009, 0.624],
    [0, 1.021, 0.086, 0.029, 0.021],
    [0, 1.078, 0.086, 0.029, 0.021],
    [0, 0.208, 0.093, 0.074, 0.015],
  ]);
  const housing = new T.BoxGeometry(0.391, 0.23, 0.074);
  const vertices = housing.attributes.position;
  for (let i = 0; i < vertices.count; i++)
    if (vertices.getY(i) > 0) vertices.setX(i, 0.85 * vertices.getX(i));
  housing.computeVertexNormals();
  radial(land, bays, (post, i) => {
    part(post, foot, m.ink, 0, 0, rim);
    part(post, stem, m.grey, 0, 0, rim);
    part(post, clamp, i % 3 ? m.orange : m.copper, 0, 0, rim);
    part(post, hardware, m.brass, 0, 0, rim);
    part(post, housing, m.ink, 0, 0.031, wellRail.lamp - 0.042);
    part(post, ports, m.white, 0, 0, rim);
  });
}
