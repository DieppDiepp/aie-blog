import * as T from "three";
import { box, drum, part, radial, ring } from "./parts";

type Finish = Record<
  | "ivory"
  | "ink"
  | "grey"
  | "glass"
  | "brass"
  | "copper"
  | "orange"
  | "white"
  | "amber",
  T.Material
>;

// Height above the socket, inner and outer distances from the axis, front
// and rear Z. The waist clears the whole tilted rotor, including its lamps.
const sections = [
  [0, 1.94, 3.86, -0.19, -2.07],
  [0.46, 2.08, 3.81, -0.32, -2.08],
  [1.08, 2.32, 3.77, -0.68, -2.09],
  [1.72, 2.52, 3.73, -0.96, -2.1],
  [2.96, 2.57, 3.67, -1.14, -2.13],
  [4.25, 2.55, 3.59, -1.21, -2.16],
  [5.54, 2.5, 3.51, -1.26, -2.18],
  [6.7, 2.47, 3.46, -1.32, -2.19],
  [7.8, 2.48, 3.43, -1.4, -2.2],
  [8.72, 2.54, 3.42, -1.49, -2.22],
  [9.54, 2.68, 3.46, -1.62, -2.25],
  [10.28, 2.95, 3.53, -1.82, -2.29],
  [10.87, 3.33, 3.65, -2.07, -2.32],
  [11.32, 3.77, 3.77, -2.35, -2.35],
];

function spire(p: T.Group, m: Finish, sign: number) {
  const rise = sign < 0 ? 0.83 : 1;
  function point(i: number, u: number, v: number) {
    const [h, inner, outer, front, back] = sections[i];
    return new T.Vector3(
      sign * T.MathUtils.lerp(inner, outer, u),
      0.7 + rise * h,
      T.MathUtils.lerp(front, back, v),
    );
  }

  // Walk around a single folded skin. Each finish starts at its listed
  // corner. The reveals and their lights share edges with the cladding.
  const skin: [number, number, T.Material][] = [
    [0.08, 0, m.brass],
    [0.135, 0, m.ink],
    [0.16, 0.05, m.ink],
    [0.2, 0.05, m.amber],
    [0.275, 0.05, m.ink],
    [0.32, 0.05, m.brass],
    [0.355, 0, m.ivory],
    [0.91, 0, m.ivory],
    [1, 0.11, m.ivory],
    [1, 0.69, m.brass],
    [1, 0.74, m.ink],
    [0.95, 0.77, m.glass],
    [0.95, 0.85, m.amber],
    [0.95, 0.91, m.ink],
    [0.89, 1, m.brass],
    [0.84, 1, m.ink],
    [0.81, 0.95, m.ink],
    [0.77, 0.95, m.amber],
    [0.7, 0.95, m.ink],
    [0.65, 0.95, m.brass],
    [0.61, 1, m.ivory],
    [0.14, 1, m.grey],
    [0, 0.84, m.ink],
    [0, 0.26, m.brass],
    [0, 0.11, m.glass],
  ];
  // Separate strips keep bevels crisp while sharing normals up the sweep.
  skin.forEach(([u, v, finish], k) => {
    const [x, z] = skin[(k + 1) % skin.length];
    const vertices: T.Vector3[] = [];
    const indices: number[] = [];
    const last = sections.length - 1;
    for (let i = 0; i <= last; i++) {
      const j = vertices.length;
      vertices.push(point(i, u, v));
      if (i === last) break;
      vertices.push(point(i, x, z));
      indices.push(j, j + 1, j + 2);
      if (i + 1 < last) indices.push(j + 2, j + 1, j + 3);
    }
    const geo = new T.BufferGeometry().setFromPoints(vertices);
    geo.setIndex(sign < 0 ? indices.reverse() : indices);
    geo.computeVertexNormals();
    // Match the vertex layout of the primitives before the static bake.
    const uv = new Float32Array(vertices.length * 2);
    geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
    part(p, geo, finish, 0, 0, 0);
  });

  // Horizontal ferrules divide the long light wells into individual panes.
  for (let i = 1; i <= 11; i++) {
    const [, inner, outer, front, back] = sections[i];
    const w = outer - inner;
    const d = front - back;
    const a = point(i, 0.237, 0.05);
    const b = point(i, 0.95, 0.86);
    const c = point(i, 0.735, 0.95);
    box(p, m.ink, a.x, a.y, a.z, 0.16 * w, 0.1, 0.06);
    box(p, m.ink, b.x, b.y, b.z, 0.06, 0.1, 0.14 * d);
    box(p, m.ink, c.x, c.y, c.z, 0.16 * w, 0.1, 0.06);
  }

  // Raked enamel insignia on the broad, planar lower panel.
  const center = point(3, 0.63, 0).lerp(point(4, 0.63, 0), 0.5);
  const slope = point(4, 0, 0).sub(point(3, 0, 0));
  for (const offset of [-0.16, 0, 0.16]) {
    const stripe = new T.Shape();
    stripe.moveTo(-0.135, -0.29);
    stripe.lineTo(-0.03, -0.29);
    stripe.lineTo(0.135, 0.29);
    stripe.lineTo(0.03, 0.29);
    const badge = part(
      p,
      new T.ShapeGeometry(stripe),
      m.orange,
      center.x + offset,
      center.y,
      center.z + 0.012,
    );
    badge.rotation.x = Math.atan2(slope.z, slope.y);
  }
}

export function crownAssembly(p: T.Group, m: Finish) {
  spire(p, m, -1);
  spire(p, m, 1);

  // A low stepped bonnet over the motor. Keep the aperture visible from
  // the train and carry the same twelve spokes as the vertical light cage.
  ring(p, m.brass, 2.916, 6.42, 0.046);
  drum(p, m.ivory, 0, 6.51, 0, 2.82, 0.1);
  drum(p, m.ink, 0, 6.56, 0, 2.48, 0.08);
  ring(p, m.copper, 2.46, 6.6, 0.048);
  radial(p, 12, (arm, i) => {
    box(arm, m.brass, 0, 6.62, 1.98, 0.09, 0.08, 0.84);
    box(arm, i % 3 ? m.grey : m.orange, 0, 6.56, 2.66, 0.26, 0.06, 0.24);
    for (let j = 1; j <= 3; j++) {
      const angle = (j * Math.PI) / 24;
      const x = 2 * Math.sin(angle);
      const z = 2 * Math.cos(angle);
      box(arm, m.grey, x, 6.61, z, 0.11, 0.055, 0.64).rotation.y = angle;
    }
  });
  drum(p, m.grey, 0, 6.65, 0, 1.6, 0.16);
  ring(p, m.amber, 1.6, 6.68, 0.045);
  drum(p, m.glass, 0, 6.73, 0, 1.39, 0.11);
  ring(p, m.brass, 1.37, 6.79, 0.053);
  ring(p, m.white, 0.82, 6.79, 0.029);
  drum(p, m.copper, 0, 6.82, 0, 0.53, 0.105, 24);
  drum(p, m.amber, 0, 6.87, 0, 0.39, 0.07, 24);
}
