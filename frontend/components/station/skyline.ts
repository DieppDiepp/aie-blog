import * as T from "three";
import { pocketGarden } from "./pocket-garden";
import { surfaceNormals } from "./float-xyz";
import { clipRanges } from "./plaza-batches";
import { flowerBed, planters, sailHeights, superstructure } from "./ship-layout";
import type { foliageCanopy } from "./foliage";

// These districts share the hull's cladding, reflections and night lights.
// Work from the outside in. A continuous profile has hard chines but a
// soft radius along the direction of the sweep.
type Point = [number, number, number];
type Crown = ReturnType<typeof foliageCanopy>["crown"];
const tau = 2 * Math.PI;
const steel = 0,
  service = 1,
  bronze = 2,
  light = 3,
  pane = 4,
  grille = 5,
  ivory = 6,
  sail = 7,
  vault = 8,
  orange = 9,
  turf = 10,
  engineBay = 11;

export function skyline(
  scene: T.Scene,
  paint: T.ShaderMaterial,
  land: T.Group,
  crown: Crown,
  bark: T.Material,
  vines: T.Material,
) {
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const sectors: {
    box: T.Box3;
    start: number;
    end: number;
    ceiling: number;
  }[] = [];
  let base = 0;
  function finish() {
    const box = new T.Box3();
    const p = new T.Vector3();
    for (let i = base; i < xyz.length; i += 3)
      box.expandByPoint(p.fromArray(xyz, i));
    box.expandByScalar(0.001);
    base = xyz.length;
    sectors.push({
      box,
      start: sectors.at(-1)?.end ?? 0,
      end: indices.length,
      ceiling: box.max.y,
    });
  }
  // Panel coordinates are sixths of a bay. Invert the order for strips
  // running vertically along a fin instead of around a balcony.
  function sweep(
    material: number,
    n: number,
    bays: number,
    point: (i: number, k: number) => Point,
    vertical = false,
  ) {
    for (let i = 0; i <= n; i++) {
      const index = xyz.length / 3;
      for (let k = 0; k < 2; k++) {
        xyz.push(...point(i / n, k));
        uv.push((6 * bays * i) / n, material * 2 + 1 - k);
      }
      if (i) {
        const a = index - 2;
        if (vertical) indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
        else indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      }
    }
  }
  // An elliptical cross-section with optional squared shoulders. Each
  // station in the profile gives height, relative radius and facing.
  function deck(
    x: number,
    z: number,
    rx: number,
    rz: number,
    rows: [number, number, number][],
    n = 16,
    square = false,
  ) {
    function curve(t: number) {
      return square ? Math.sign(t) * Math.pow(Math.abs(t), 0.56) : t;
    }
    for (let j = 1; j < rows.length; j++) {
      if (!rows[j][1]) {
        const center = xyz.length / 3;
        xyz.push(x, rows[j][0], z);
        uv.push(0, rows[j][2] * 2);
        for (let i = 0; i < n; i++) {
          const a = (tau * i) / n,
            r = rows[j - 1][1];
          xyz.push(
            x + curve(Math.sin(a)) * rx * r,
            rows[j - 1][0],
            z + curve(Math.cos(a)) * rz * r,
          );
          uv.push(6 * i, rows[j][2] * 2 + 1);
          indices.push(center, center + 1 + i, center + 1 + ((i + 1) % n));
        }
        continue;
      }
      sweep(rows[j][2], n, Math.round(rx + rz), (t, k) => {
        const [y, r] = rows[j - 1 + k];
        return [
          x + curve(Math.sin(tau * t)) * rx * r,
          y,
          z + curve(Math.cos(tau * t)) * rz * r,
        ];
      });
    }
  }
  // Paired tapered service arches underneath the railings. Both ends
  // disappear into existing skin; no new walk surfaces above the water.
  function span(x: number, z: number, dx: number, dz: number, bend: number) {
    const length = Math.hypot(dx, dz),
      nx = dz / length,
      nz = -dx / length;
    const ribs = [
      [1.05, -0.62, ivory],
      [1.32, -1.08, ivory],
      [0.94, -2.51, pane],
      [-0.94, -2.51, steel],
      [-1.32, -1.08, pane],
      [-1.05, -0.62, ivory],
      [1.05, -0.62, ivory],
    ];
    for (let i = 1; i < ribs.length; i++) {
      sweep(ribs[i][2], 4, 3, (u, k) => {
        const t = 0.31 + 0.69 * u;
        const [side, y] = ribs[i - 1 + k];
        const arc = Math.sin(Math.PI * t);
        const d = side * (1.33 - 0.38 * arc) + bend * arc;
        return [x + dx * t + nx * d, y - 0.31 * arc, z + dz * t + nz * d];
      });
    }
  }
  function hedge(
    x: number,
    y: number,
    z: number,
    rx: number,
    rz: number,
    n: number,
    offset: number,
  ) {
    for (let i = 0; i < n; i++) {
      const a = ((i + offset) * tau) / n;
      const r = 1.21 + 0.4 * Math.cos(7.62 * i + offset);
      crown(
        land,
        x + rx * Math.sin(a),
        y + 0.18 * r,
        z + rz * Math.cos(a),
        r,
        i % 5 === 1 ? 1 : i % 3 === 2 ? 2 : 0,
      );
    }
  }
  // To port, three barrel vaults step down towards the bay. Vertical
  // end panes close the ends while the skylights turn over the ridges.
  function greenhouse(
    x: number,
    y: number,
    z: number,
    width: number,
    rise: number,
    length: number,
  ) {
    function rib(t: number, k: number): Point {
      const a = Math.PI * t;
      return [
        x + (k - 0.5) * length,
        y + rise * Math.sin(a),
        z + width * Math.cos(a),
      ];
    }
    sweep(vault, 8, 8, rib, true);
    for (const side of [0, 1]) {
      // Fan out from the sill centre. Duplicating the first and last
      // samples as a strip would give two zero-area end panes.
      const hub = xyz.length / 3;
      xyz.push(x + (side - 0.5) * length, y, z);
      uv.push(24, 2 * vault + 1);
      for (let j = 0; j <= 8; j++) {
        const t = side ? 1 - j / 8 : j / 8;
        const p = rib(t, side);
        xyz.push(...p);
        uv.push(
          24 * (1 + (p[2] - z) / width),
          2 * vault + 1 - (p[1] - y) / rise,
        );
        if (j) indices.push(hub, hub + j, hub + j + 1);
      }
    }
  }
  const west = superstructure.conservatory;
  deck(
    west.x,
    0,
    7.65,
    7.65,
    [
      [-10, 0.23, steel],
      [-5.1, 0.77, engineBay],
      [-4.2, 0.89, grille],
      [-2.6, 0.98, service],
      [-2.25, 1, light],
      [-0.44, 0.96, pane],
      [0.19, 1, ivory],
      [0.26, 0.82, ivory],
      [2.21, 0.82, pane],
      [2.52, 0.87, light],
      [2.94, 0.89, ivory],
      [3, 0.72, ivory],
      [4.71, 0.71, pane],
      [5.1, 0.76, ivory],
      [5.12, 0, steel],
    ],
    14,
  );
  hedge(west.x, 0.27, 0, 7.15, 7.15, 13, 0.3);
  hedge(west.x, 3.12, 0, 6, 6, 10, 0.68);
  // An eye at deck level can see a glazed roof but miss its base.
  finish();
  greenhouse(west.x - 1.36, 5.09, -1.84, 2.83, 6.95, 6.7);
  greenhouse(west.x + 0.13, 5.09, 1.71, 2.46, 4.44, 8.15);
  greenhouse(west.x + 0.69, 5.09, 3.88, 1.21, 2.25, 5.53);
  finish();

  for (const side of [-1, 1]) span(west.x, 0, -12, side * 13, side * 2.3);
  finish();
  // Two cantilevered beds bridge the gap between the paving and the first
  // collar. Leave the four walkable bridge mouths open on either side.
  for (const bed of planters) {
    const { x, z } = bed;
    const { rimX, rimZ, inset, soilX, soilZ } = flowerBed;
    deck(
      x,
      z,
      rimX,
      rimZ,
      [
        [-3.28, 0.51, steel],
        [-1.12, 0.96, service],
        [-0.94, 1, light],
        [-0.08, 1, ivory],
        [0.08, inset, bronze],
      ],
      12,
    );
    // Use continuous local coordinates over the mound. Pinching the
    // hull's panel UVs into a fan used to leave spokes around the roots.
    const hub = xyz.length / 3;
    xyz.push(x, 0.23, z);
    uv.push(3, 2 * turf + 0.5);
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12;
      const u = Math.sin(a),
        v = Math.cos(a);
      xyz.push(x + u * soilX, 0.08, z + v * soilZ);
      uv.push(3 + 3 * u, 2 * turf + 0.5 + 0.5 * v);
      indices.push(hub, hub + i + 1, hub + ((i + 1) % 12) + 1);
    }
    pocketGarden(land, bed, crown, bark, vines);
    finish();
  }
  // The three fins flare into the upper concourse, sweep aft and narrow
  // to a bronze leading edge. Separate front, back and recessed side skins.
  const hub = superstructure.sails;
  for (const side of [-1, 1]) span(8 * side, hub.z, 14 * side, 3, side * 1.73);
  deck(
    0,
    hub.z,
    13,
    9.4,
    [
      [-10, 0.4, steel],
      [-5.1, 0.73, engineBay],
      [-4.4, 0.81, light],
      [-1.8, 0.985, service],
      [-1.48, 1, bronze],
      [0.41, 0.985, pane],
      [0.71, 1, light],
      [1.28, 1, ivory],
      [1.38, 0.87, ivory],
      [3.65, 0.85, pane],
      [4.18, 0.9, ivory],
      [4.22, 0, steel],
    ],
    18,
  );
  finish();
  hedge(0, 1.72, hub.z, 12.07, 8.59, 16, 0.71);
  hedge(0, 4.26, hub.z, 10.79, 7.45, 12, 0.21);
  for (const [j, height] of sailHeights.entries()) {
    const cx = (j - 1) * 5.72;
    // Cross section starts on the port edge and proceeds clockwise.
    const corners = [
      [-1, 0.34],
      [-0.86, 1],
      [0.86, 1],
      [1, 0.32],
      [0.89, -1],
      [-0.89, -1],
      [-1, 0.34],
    ];
    const skin = [bronze, sail, ivory, pane, ivory, steel];
    for (let i = 0; i < skin.length; i++) {
      sweep(
        skin[i],
        10,
        1,
        (t, k) => {
          const [a, b] = corners[i + k];
          const r = Math.pow(1 - t, 0.56);
          const front =
            (5.85 - 1.93 * Math.abs(j - 1)) * Math.pow(1 - t, 4) - 5.1 * t;
          return [
            cx + 3.9 * t * t + a * (0.04 + 2.61 * r),
            4.16 + height * t,
            hub.z + front + b * (0.055 + 2.18 * r),
          ];
        },
        true,
      );
    }
    finish();
  }

  // A low, swept maintenance hangar, with copper drive vanes at the
  // waterline and long panoramic windows instead of another dome.
  const east = superstructure.dock;
  for (const side of [-1, 1]) span(east.x, 0, 12, side * 13, -side * 2.3);
  finish();
  deck(
    east.x,
    0,
    6.32,
    6.14,
    [
      [-9.2, 0.37, steel],
      [-5.4, 0.66, engineBay],
      [-4.31, 0.87, grille],
      [-2.46, 1, service],
      [-2.14, 1, light],
      [-0.51, 0.97, pane],
      [0.28, 1, ivory],
      [0.4, 0.9, bronze],
      [2.43, 0.91, pane],
      [3.17, 0.96, service],
      [3.24, 0, ivory],
    ],
    12,
    true,
  );
  finish();
  deck(
    east.x + 0.82,
    -0.38,
    4.71,
    4.36,
    [
      [3.2, 1, steel],
      [3.6, 1, orange],
      [5.81, 0.74, pane],
      [6.2, 0.72, ivory],
      [6.3, 0.58, bronze],
      [6.38, 0, steel],
    ],
    12,
    true,
  );
  for (const s of [-1, 1]) {
    deck(
      east.x + 0.82 + 2.04 * s,
      -0.38,
      1.14,
      1.64,
      [
        [5.74, 1, steel],
        [6.39, 0.95, grille],
        [6.78, 1, orange],
        [7.19, 0.89, steel],
        [7.43, 0.81, light],
        [7.53, 0, steel],
      ],
      8,
    );
  }
  hedge(east.x, 3.51, 0, 5.37, 5.14, 9, 0.4);
  finish();

  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  surfaceNormals(g, 8);
  // Use the same instance transform as the hull to decode fixed-point
  // metres. All districts fit in ±64 m. The half-step (0.977 mm) is
  // inside the world-space margin used by finish(), even at the sails.
  const units = 512;
  const packed = new Int16Array(xyz.length);
  for (let i = 0; i < xyz.length; i++) {
    const q = Math.round(xyz[i] * units);
    if (q < -32768 || q > 32767) throw new RangeError("Skyline outside ±64 m");
    packed[i] = q;
  }
  g.setAttribute("position", new T.BufferAttribute(packed, 3));
  const mesh = new T.InstancedMesh(g, [paint], 1);
  const step = 1 / units;
  mesh.setMatrixAt(0, new T.Matrix4().makeScale(step, step, step));
  mesh.name = "Station superstructure";
  mesh.renderOrder = 95;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  return clipRanges(g, sectors, 320);
}
