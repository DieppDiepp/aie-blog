import { superstructure } from "./ship-layout";
import { aperture, trim, channel } from "./dock-finish";

// Each frame runs from the western edge past the southern landing,
// then clockwise around the stern. The long glass faces and the cut
// corners share their seams with the bands above and below.
type Point = [number, number, number];
type Frame = [height: number, west: number, east: number, halfBeam: number];
type Hull = { xyz: number[]; uv: number[]; indices: number[]; finish(): void };
const tau = 2 * Math.PI;
const footprint = [
  [-1, 0.65],
  [-0.59, 1],
  [0.46, 1],
  [1, 0.63],
  [1, -0.63],
  [0.46, -1],
  [-0.59, -1],
  [-1, -0.65],
];
const x0 = superstructure.dock.x;
const corner = (frame: Frame, i: number, z0 = 0): Point => {
  const [h, w, e, r] = frame;
  const [x, z] = footprint[i % 8];
  return [w + (1 + x) * 0.5 * (e - w), h, z0 + r * z];
};

// The entire hangar travels in the same packed hull buffer. Allocate
// the spare orange panel code to its fittings. U selects the part at
// the vertex, with half a panel between successive codes.
export function serviceDock({ xyz, uv, indices, finish }: Hull) {
  function vertex(p: Point, surface: number, u: number, v: number) {
    const i = xyz.length / 3;
    xyz.push(x0 + p[0], p[1], p[2]);
    uv.push(6 * (channel.width * surface + u), 2 * channel.id + v);
    return i;
  }
  function edge(i: number) {
    indices.push(i - 2, i, i - 1, i - 1, i, i + 1);
  }
  function plate(a: Point, b: Point, c: Point, d: Point, kind: number) {
    vertex(a, kind, 0, 0);
    vertex(c, kind, 0, 1);
    edge(vertex(b, kind, 1, 0));
    vertex(d, kind, 1, 1);
  }
  // Non-negative surface numbers are dock trims. For the lower keel pass
  // a negative stock finish, retaining the ship's original panel pitch.
  function band(from: Frame, to: Frame, surface: number, z = 0) {
    for (let j = 0; j <= 8; j++) {
      const first = xyz.length / 3;
      for (const [k, row] of [from, to].entries()) {
        const p = corner(row, j, z);
        if (surface >= 0) vertex(p, surface, j / 8, k);
        else {
          xyz.push(x0 + p[0], p[1], p[2]);
          uv.push(9 * j, -2 * surface + 1 - k);
        }
      }
      if (j) edge(first);
    }
  }
  // A pane is one optical surface. Split the corners at its jambs so the
  // reflected horizon and the depth of the workshop follow the face normal.
  function windows(from: Frame, to: Frame, kind: number, count: number) {
    for (let j = 0; j < count; j++) {
      for (const i of [j, j + 1]) {
        const p = vertex(corner(from, i), kind, i / 8, 0);
        vertex(corner(to, i), kind, i / 8, 1);
        if (i > j) edge(p);
      }
    }
  }
  function cap(frame: Frame, kind: number, z = 0) {
    // A convex, level roof with affine UVs can fan from a rim vertex.
    const i = xyz.length / 3;
    for (let j = 0; j < 8; j++) {
      const [s, t] = footprint[j];
      vertex(corner(frame, j, z), kind, 0.5 + 0.5 * s, 0.5 + 0.5 * t);
      if (j >= 2) indices.push(i, i + j - 1, i + j);
    }
  }
  const keel: Frame = [-9.2, -2.24, 2.52, 2.2],
    chine: Frame = [-4.74, -4.85, 5.07, 5.51],
    lower: Frame = [-2.41, -5.67, 5.65, 6.2],
    stripe: Frame = [-2.02, -5.76, 5.76, 6.32],
    inset: Frame = [-0.52, -5.46, 5.5, 6.14];
  band(keel, chine, -11);
  band(chine, lower, -1);
  band(lower, stripe, -3);
  band(stripe, inset, -4);
  finish();

  const skirt: Frame = [-0.06, -6.06, 5.96, 6.66],
    sill: Frame = [0.08, -5.56, 5.27, 6.21],
    lintel: Frame = [2.84, -5.56, 5.27, 6.21],
    wing: Frame = [3.64, -6.07, 5.74, 6.72],
    rail: Frame = [3.78, -4.91, 5.26, 5.78],
    flight: Frame = [5.53, -3.57, 4.95, 5.06],
    roof: Frame = [6.04, -3.74, 5.06, 5.27];
  band(inset, skirt, trim.belt);
  band(skirt, sill, -2);
  windows(sill, lintel, trim.cells, 7);
  band(lintel, wing, trim.ivory);
  band(wing, rail, trim.belt);
  finish();

  // Open recess: four returns meet a real bulkhead 1.38 m behind the
  // door tracks. All moving parts stay inside those four corners.
  const a = corner(sill, 7),
    b = corner(sill, 0),
    c = corner(lintel, 7),
    d = corner(lintel, 0);
  const deep = ([, y, z]: Point): Point => [-4.18, y, z];
  plate(a, b, deep(a), deep(b), trim.grate);
  plate(deep(c), deep(d), c, d, trim.grate);
  plate(a, deep(a), c, deep(c), trim.grate);
  plate(deep(b), b, deep(d), d, trim.grate);

  for (const side of [-1, 1]) {
    // The folded back braces meet the sill and lintel inside the track.
    // Reverse one strip to keep both front chamfers facing the well.
    const beam = [
      [-4.18, 1.51],
      [-4.71, 1.59],
      [-4.71, 1.84],
      [-4.18, 1.97],
    ];
    if (side < 0) beam.reverse();
    for (const [k, [y, splay]] of [
      [0.08, 0],
      [1.04, 0],
      [2.84, 0.55],
    ].entries()) {
      for (const [j, [x, z]] of beam.entries()) {
        const p = vertex(
          [x, y, side * (z + splay)],
          trim.brace,
          j / 3,
          (y - 0.08) / 2.76,
        );
        if (k && j) indices.push(p - 5, p - 4, p - 1, p - 1, p - 4, p);
      }
    }
    // The projecting face and both reveals move as one. Reversing
    // the order on the left keeps both skins facing the well.
    const profile = [
      [-5.49, 0.024],
      [-5.83, 0.136],
      [-5.83, 1.72],
      [-5.47, 1.84],
    ];
    if (side < 0) profile.reverse();
    for (let j = 1; j < profile.length; j++) {
      const at = (i: number, y: number): Point => [
        profile[i][0],
        y,
        side * profile[i][1],
      ];
      plate(
        at(j - 1, 0.085),
        at(j, 0.085),
        at(j - 1, 2.835),
        at(j, 2.835),
        j === 2 ? trim.gate : trim.guide,
      );
    }
  }
  // A deep copper intake rim, eight swept blades, and a convex boss.
  const fan = (a: number, r: number, x: number): Point => [
    x,
    aperture.y + r * Math.sin(a),
    r * Math.cos(a),
  ];
  const n = 16;
  for (let j = 0; j <= n; j++) {
    const u = j / n;
    const p = vertex(fan(u * tau, 1.36, -4.21), trim.rim, u, 0);
    vertex(fan(u * tau, 1.105, -4.72), trim.rim, u, 1);
    if (j) edge(p);
  }
  // Keep the normals of the dark throat independent of the raised rim.
  for (let j = 0; j <= n; j++) {
    const u = j / n;
    const p = vertex(fan(u * tau, 1.105, -4.72), trim.throat, u, 0);
    vertex(fan(u * tau, 1.105, -4.18), trim.throat, u, 1);
    if (j) edge(p);
  }
  for (let j = 0; j < 8; j++) {
    const a = (j * tau) / 8;
    // Radial tangent crossed with the angular tangent faces west.
    for (const [r, skew, width, x] of [
      [0.198, -0.31, 0.53, -4.808],
      [0.66, -0.21, 0.49, -4.81],
      [1.066, 0.074, 0.36, -4.69],
    ]) {
      const p = vertex(fan(a + skew, r, x), trim.blade, r - 0.13, 0);
      vertex(fan(a + skew + width, r, x + 0.103), trim.blade, r - 0.13, 1);
      if (r > 0.3) edge(p);
    }
  }
  const hub = vertex(fan(0, 0, -5.19), trim.hub, 0.5, 0.5);
  for (let j = 0; j < 8; j++) {
    const a = (j * tau) / 8;
    vertex(
      fan(a, 0.348, -4.68),
      trim.hub,
      0.5 + 0.5 * Math.cos(a),
      0.5 + 0.5 * Math.sin(a),
    );
    indices.push(hub, hub + 1 + j, hub + 1 + ((j + 1) % 8));
  }
  // Let the moving leaves and impeller occlude the back wall first.
  plate(deep(a), deep(b), deep(c), deep(d), trim.bulkhead);
  finish();

  windows(rail, flight, trim.glass, 8);
  band(flight, roof, trim.belt);
  cap(roof, trim.grate);
  finish();
  for (const side of [-1, 1]) {
    const x = 0.64 + side * 1.99;
    const intake: Frame = [5.74, x - 1.04, x + 1.04, 2.11],
      duct: Frame = [6.88, x - 1.22, x + 1.22, 2.23],
      crown: Frame = [7.39, x - 0.87, x + 0.87, 1.97];
    band(intake, duct, trim.exhaust, -0.38);
    band(duct, crown, trim.ivory, -0.38);
    cap(crown, trim.grate, -0.38);
  }
  finish();
}
