import * as T from "three";
import { hullPaint } from "./flight-hull";
import { serviceDock } from "./dock-hangar";
import { skylineUV } from "./skyline-panels";
import { winterGarden } from "./winter-garden";
import { pocketGarden } from "./pocket-garden";
import { surfaceNormals } from "./float-xyz";
import { clipRanges } from "./plaza-batches";
import {
  flowerBed,
  planters,
  sailHeights,
  superstructure,
} from "./ship-layout";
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
  turf = 10,
  engineBay = 11,
  atrium = 12,
  gable = 13,
  lip = 14,
  soil = 15;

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
  const glassNormals: number[] = [];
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
    startBay = 0,
  ) {
    for (let i = 0; i <= n; i++) {
      const index = xyz.length / 3;
      for (let k = 0; k < 2; k++) {
        xyz.push(...point(i / n, k));
        uv.push(6 * (startBay + (bays * i) / n), material * 2 + 1 - k);
      }
      if (i) {
        const a = index - 2;
        if (vertical) indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
        else indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      }
    }
  }
  // Each elliptical station gives height, relative radius and facing.
  function deck(
    x: number,
    z: number,
    rx: number,
    rz: number,
    rows: [number, number, number][],
    n = 16,
  ) {
    for (let j = 1; j < rows.length; j++) {
      if (!rows[j][1]) {
        const center = xyz.length / 3;
        xyz.push(x, rows[j][0], z);
        uv.push(0, rows[j][2] * 2);
        for (let i = 0; i < n; i++) {
          const a = (tau * i) / n,
            r = rows[j - 1][1];
          xyz.push(
            x + Math.sin(a) * rx * r,
            rows[j - 1][0],
            z + Math.cos(a) * rz * r,
          );
          uv.push(6 * i, rows[j][2] * 2 + 1);
          indices.push(center, center + 1 + i, center + 1 + ((i + 1) % n));
        }
        continue;
      }
      sweep(rows[j][2], n, Math.round(rx + rz), (t, k) => {
        const sin = Math.sin(tau * t), cos = Math.cos(tau * t);
        // Area weighting tilts the two ends of a jamb in opposite
        // directions. Use the ellipse tangent and the rake of the glass
        // so the interior does not kink across the UV seam or diagonals.
        if (k === 0 && rows[j][2] === atrium) {
          const [y0, r0] = rows[j - 1];
          const [y1, r1] = rows[j];
          const nx = sin / rx, nz = cos / rz;
          const ny = (r0 - r1) / (y1 - y0);
          const s = 1 / Math.hypot(nx, ny, nz);
          glassNormals.push(xyz.length / 3, nx * s, ny * s, nz * s);
        }
        const [y, r] = rows[j - 1 + k];
        return [x + sin * rx * r, y, z + cos * rz * r];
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
      sweep(ribs[i][2], 3, 3, (u, k) => {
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
    first?: { angle: number; radius: number },
  ) {
    for (let i = 0; i < n; i++) {
      const start = i === 0 ? first : undefined;
      const a = start?.angle ?? ((i + offset) * tau) / n;
      const r = start?.radius ?? 1.21 + 0.4 * Math.cos(7.62 * i + offset);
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
  // Three adjacent conservatory halls. The rounded shoulders are tangent
  // to tall side lights and a shallow crown. A separate end fan keeps
  // the window grid vertical. Both sills penetrate the planted roof.
  const west = superstructure.conservatory;
  function greenhouse(cx: number, half: number, depth: number, height: number) {
    const profile = [
      [-1, 0],
      [-1, 0.54],
      [-0.94, 0.75],
      [-0.72, 0.92],
      [-0.43, 0.992],
      [0.43, 0.992],
      [0.72, 0.92],
      [0.94, 0.75],
      [1, 0.54],
      [1, 0],
    ];
    const row = profile.length - 1;
    const base = 5.07;
    // Walk the arch from west to east. The outward face on the roof
    // follows +Z crossed with the local tangent to the arch.
    const rib = (j: number, k: number): Point => [
      west.x + cx + half * profile[j][0],
      base + height * profile[j][1],
      (2 * k - 1) * depth,
    ];
    let last = -1;
    const arc = [0, 0.22, 0.304, 0.394, 0.44, 0.56, 0.606, 0.696, 0.78, 1];
    for (let j = 0; j <= row; j++) {
      const p = xyz.length / 3;
      for (let k = 0; k < 2; k++) {
        xyz.push(...rib(j, k));
        uv.push(6 * 10 * arc[j], vault * 2 + k);
      }
      if (j) indices.push(last, last + 1, p, p, last + 1, p + 1);
      last = p;
    }
    for (let k = 0; k < 2; k++) {
      const center = xyz.length / 3;
      xyz.push(west.x + cx, base, (2 * k - 1) * depth);
      uv.push(18, 2 * gable + 1);
      for (let j = 0; j <= row; j++) {
        const i = k ? row - j : j;
        xyz.push(...rib(i, k));
        uv.push(18 * (1 + profile[i][0]), 2 * gable + 1 - profile[i][1]);
        if (j) indices.push(center, center + j, center + j + 1);
      }
    }
  }
  // Keep each spar at the outer end of the visible index range. Sharing
  // a box with its opposite would include the whole gap between islands.
  for (const side of [-1, 1]) {
    span(west.x, 0, -12, side * 13, side * 2.3);
    finish();
  }
  // The lower engine and its wraps can disappear when the camera looks
  // up at the planted balconies. Use the same seam in both sweeps.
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
    ],
    14,
  );
  finish();
  deck(
    west.x,
    0,
    7.65,
    7.65,
    [
      [-0.44, 0.96, pane],
      [0.19, 1, lip],
      [0.26, 0.811, soil],
      [2.21, 0.79, atrium],
      [2.94, 0.89, lip],
      [3, 0.675, soil],
      [4.61, 0.67, atrium],
      [5.1, 0.76, lip],
      [5.12, 0, soil],
    ],
    14,
  );
  finish();
  // Pair of cantilever ribs. A narrow sill turns up from the first
  // balcony, skims the second and curves back into the roof planter.
  // Each cross section is radial, measured in bays of the 14-gon.
  const brace = [
    [0.12, 7.23, 2.68, 0.31],
    [0.33, 7.21, 2.37, 0.25],
    [1.07, 6.97, 1.955, 0.208],
    [2.35, 6.91, 1.74, 0.189],
    [3.13, 6.82, 1.61, 0.18],
    [4.23, 6.39, 1.34, 0.198],
    [4.82, 5.96, 1.07, 0.206],
    [5.06, 5.46, 0.64, 0.31],
  ];
  for (const sign of [-1, 1]) {
    const shape = [
      [-1, -0.31],
      [1, -0.31],
      [1, 0],
      [-1, 0],
      [-1, -0.31],
    ];
    for (let i = 0; i < 4; i++) {
      sweep(
        [steel, bronze, sail, bronze][i],
        brace.length - 1,
        4,
        (t, k) => {
          const [y, r, b, w] = brace[Math.round(t * (brace.length - 1))];
          const [side, depth] = shape[i + 1 - k];
          const a =
            Math.PI / 2 + (sign * (b - 3.5) * Math.PI) / 7 + (side * w) / r;
          return [
            west.x + Math.sin(a) * (r + depth),
            y,
            Math.cos(a) * (r + depth),
          ];
        },
        true,
        // The rib face shares the fin finish. The tall sails occupy U=0..1.
        i === 2 ? 2 : 0,
      );
    }
  }
  winterGarden(land, west.x, crown, vines);
  finish();
  greenhouse(3.08, 1.09, 3.49, 2.18);
  greenhouse(0.41, 1.47, 4.29, 3.45);
  greenhouse(-2.74, 1.62, 3.38, 4.94);
  finish();

  // Two cantilevered beds bridge the gap between the paving and the first
  // collar. Leave the four walkable bridge mouths open on either side.
  function planter(bed: (typeof planters)[number]) {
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
    finish();
  }
  planter(planters[0]);
  // Keep foliage batching in traversal order even though the eastern
  // bed now sits next to the dock in the opaque index buffer.
  for (const bed of planters) pocketGarden(land, bed, crown, bark, vines);

  // The three fins flare into the upper concourse, sweep aft and narrow
  // to a bronze leading edge. Separate front, back and recessed side skins.
  const hub = superstructure.sails;
  for (const side of [-1, 1]) {
    span(8 * side, hub.z, 14 * side, 3, side * 1.73);
    finish();
  }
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
      [0.41, 0.985, atrium],
      [0.71, 1, light],
      [1.28, 1, lip],
      [1.38, 0.87, soil],
      [3.65, 0.85, atrium],
      [4.18, 0.9, lip],
      [4.22, 0, steel],
    ],
    18,
  );
  finish();
  hedge(0, 1.36, hub.z, 12.07, 8.59, 16, 0.71);
  // The middle fin extends through the front edge of the upper roof.
  // Set the first shrub just beside it instead of inside the shell.
  hedge(0, 4.11, hub.z, 10.78, 8.09, 12, 0.21, { angle: 0.31, radius: 1.13 });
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

  // The two beds project onto opposite sides of the well. Keeping the
  // right bed with its own spars avoids drawing the sails between them.
  const eastStart = sectors.length;
  planter(planters[1]);

  // A low, swept maintenance hangar, with copper drive vanes at the
  // waterline and long panoramic windows instead of another dome.
  const east = superstructure.dock;
  for (const side of [-1, 1]) {
    span(east.x, 0, 12, side * 13, -side * 2.3);
    finish();
  }
  serviceDock({ xyz, uv, indices, finish });
  // Keep the planted edge away from the control room windows.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      crown(
        land,
        east.x - 4.96,
        3.82,
        side * (0.92 + i * 1.13),
        0.66 + 0.16 * i,
        i === 1 ? 1 : 0,
      );
  }
  for (let i = -1; i <= 1; i++)
    crown(land, east.x + 0.5 + i * 1.24, 3.8, 6.21, 0.73, i ? 0 : 2);

  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", skylineUV(uv));
  g.setIndex(indices);
  surfaceNormals(g, 8);
  const normal = g.getAttribute("normal");
  for (let i = 0; i < glassNormals.length; i += 4) {
    const v = glassNormals[i];
    const x = glassNormals[i + 1];
    const y = glassNormals[i + 2];
    const z = glassNormals[i + 3];
    normal.setXYZ(v, x, y, z);
    normal.setXYZ(v + 1, x, y, z);
  }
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
  const gardens = hullPaint(paint.uniforms, "gardens");
  const mesh = new T.InstancedMesh(g, [paint, gardens], 1);
  const step = 1 / units;
  mesh.setMatrixAt(0, new T.Matrix4().makeScale(step, step, step));
  mesh.name = "Station superstructure";
  mesh.renderOrder = 95;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  // A range spanning the two districts would feed incompatible panel
  // codes to one program. Cull independently but reuse both sets of
  // spans, the instance and every attribute, including the index.
  const port: Pick<T.BufferGeometry, "groups"> = { groups: [] };
  const clipPort = clipRanges(port, sectors.slice(0, eastStart), 320);
  const clipDock = clipRanges(g, sectors.slice(eastStart), 320);
  return (lens: T.Frustum, hidden?: number) => {
    clipDock(lens, hidden);
    clipPort(lens, hidden);
    for (let i = 0; i < port.groups.length; i++) {
      const group = port.groups[i];
      group.materialIndex = 1;
      g.groups.push(group);
    }
  };
}
