import * as T from "three";
import { assembly } from "./assembly";
import { repeatAround } from "./bays";
import { bake, rigidTools, group, lit, metal, part } from "./parts";

// Fixed parts above and below the three rotating magazines. Each hose
// bundle shares its geometry with the other nine sectors. Round fittings
// are modelled as lathed profiles instead of stacks of capped cylinders.
type Profile = [number, number][];
function turn(g: T.Group, m: T.Material, points: Profile, segments = 64) {
  part(
    g,
    new T.LatheGeometry(
      points.map(([r, y]) => new T.Vector2(r, y)),
      segments,
    ),
    m,
    0,
    0,
    0,
  );
}
function pipe(
  g: T.Group,
  m: T.Material,
  points: Profile,
  width: number,
  segments: number,
  x = 0,
) {
  const path = new T.CatmullRomCurve3(
    points.map(([r, y]) => new T.Vector3(x, y, r)),
  );
  part(
    g,
    new T.TubeGeometry(path, segments, width, width > 0.1 ? 9 : 6, false),
    m,
    0,
    0,
    0,
  );
}

// Both axial sections are fixed in archive space. Queue the lower parts
// first in every material batch. A close shot can then skip the plumbing
// above the frame without splitting the batch or uploading new indices.
function axialRange(mesh: T.Mesh) {
  const g = mesh.geometry;
  const p = g.attributes.position;
  const index = g.index!;
  let split = 0;
  while (split < index.count && p.getY(index.getX(split)) < 0) split += 3;
  function section(start: number, end: number) {
    let bottom = Infinity,
      top = -Infinity,
      r2 = 0;
    for (let i = start; i < end; i++) {
      const j = index.getX(i),
        x = p.getX(j),
        y = p.getY(j),
        z = p.getZ(j);
      r2 = Math.max(r2, x * x + z * z);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
    }
    const radius = Math.sqrt(r2) + 0.001;
    // The ten instances rotate around Y. One cylinder encloses every
    // copy, including the bent hose tips on the far side of the drum.
    return (view: T.Frustum) => {
      if (start === end) return false;
      for (const plane of view.planes) {
        const n = plane.normal;
        const edge = n.y * (n.y < 0 ? bottom : top) + plane.constant;
        if (edge < 0 && edge * edge > radius * radius * (n.x * n.x + n.z * n.z))
          return false;
      }
      return true;
    };
  }
  const low = section(0, split),
    high = section(split, index.count);
  return (view: T.Frustum, covered: boolean) => {
    const start = !covered && low(view) ? 0 : split;
    const end = high(view) ? index.count : split;
    mesh.visible = end > start;
    g.setDrawRange(start, end - start);
  };
}

export function suspension(scene: T.Scene) {
  return assembly(assembleSuspension(scene)).finish();
}

export function* assembleSuspension(scene: T.Scene) {
  const { box, drum } = rigidTools();
  const gun = metal(0x29272a, 0.78, 0.34);
  const brass = metal(0xf7ad4d, 0.81, 0.23);
  const bronze = metal(0x9a5022, 0.76, 0.29);
  const insulator = metal(0x100f13, 0.24, 0.51);
  const shell = metal(0xe8d8c3, 0.38, 0.37);
  const catchPlate = metal(0xe8580c, 0.33, 0.34);
  const light = lit(0xffcf78);
  const hot = lit(0xff8521);
  const body = group(scene);
  body.name = "Cryostat";
  // The spindle terminates in a needle, leaving the shaft below it open.
  turn(
    body,
    gun,
    [
      [0, -7.38],
      [0.18, -7.36],
      [0.18, -6.85],
      [0.41, -6.78],
      [0.41, -6.09],
      [0.82, -6.04],
      [0.82, -5.9],
      [1.08, -5.9],
      [1.08, -5.02],
      [1.65, -5],
      [1.65, -4.81],
      [1.95, -4.8],
      [1.95, -4.25],
      [2.4, -4.22],
      [2.4, -3.64],
    ],
    48,
  );
  turn(
    body,
    brass,
    [
      [0, -7.8],
      [0.047, -7.55],
      [0.047, -7.25],
    ],
    12,
  );
  for (const [r, y] of [
    [0.29, -6.96],
    [0.53, -6.59],
    [0.7, -6.11],
    [1.19, -5.83],
    [1.42, -5.18],
    [1.99, -4.8],
    [2.25, -4.47],
    [2.48, -3.94],
  ]) {
    const n = r > 1.6 ? 56 : 32;
    turn(
      body,
      bronze,
      [
        [r * 0.56, y - 0.1],
        [r, y - 0.1],
        [r, y + 0.085],
        [r * 0.56, y + 0.085],
      ],
      n,
    );
    turn(
      body,
      brass,
      [
        [r, y - 0.055],
        [r + 0.025, y - 0.039],
        [r + 0.025, y + 0.031],
        [r, y + 0.051],
      ],
      n,
    );
    turn(
      body,
      light,
      [
        [r, y + 0.055],
        [r + 0.004, y + 0.069],
      ],
      n,
    );
  }
  drum(body, light, 0, -7.19, 0, 0.19, 0.26, 20);
  drum(body, hot, 0, -7.42, 0, 0.104, 0.12, 12);
  // The wide upper coupling carries the reaction load of the carousel.
  turn(body, gun, [
    [0.34, 3.68],
    [0.34, 5.31],
    [2.94, 5.31],
    [2.99, 5.47],
    [3.64, 5.47],
    [3.71, 5.64],
    [3.71, 6.91],
    [3.56, 7.01],
    [3.56, 7.79],
    [2.6, 7.8],
    // Narrow the neck at the joint with the generator in the plaza.
    [2.6, 11],
    [1.35, 12.65],
    [1.35, 13],
  ]);
  turn(body, bronze, [
    [0.45, 3.59],
    [2.63, 3.59],
    [2.63, 3.8],
    [2.49, 3.86],
    [2.49, 3.96],
    [1.21, 3.96],
    [1.21, 4.19],
    [0.54, 4.19],
  ]);
  for (const [r, y] of [
    [1.43, 4.03],
    [2.66, 3.74],
    [3.76, 5.67],
    [3.77, 6.91],
    [3.62, 7.21],
    [3.59, 7.53],
  ]) {
    turn(body, brass, [
      [r - 0.14, y - 0.05],
      [r, y - 0.05],
      [r, y + 0.05],
      [r - 0.14, y + 0.05],
    ]);
  }
  drum(body, hot, 0, 4.77, 0, 0.57, 1.28);
  for (const y of [4.23, 4.41, 5.07, 5.24])
    drum(body, light, 0, y, 0, 0.582, 0.048);
  bake(body, "compact");
  yield;

  const slice = new T.Group(),
    lower = group(slice);
  // Parallel goosenecks flare out from the hot column into socket strips.
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.137;
    const r = 2.71 - Math.abs(i) * 0.13;
    pipe(
      slice,
      i % 2 ? bronze : brass,
      [
        [1.08, 4.08],
        [1.1, 4.41],
        [1.33, 4.6],
        [r - 0.28, 4.83],
        [r, 5.04],
        [r, 5.35],
      ],
      0.056,
      14,
      x,
    );
    drum(slice, gun, x, 5.27, r, 0.076, 0.16, 8);
    drum(slice, brass, x, 5.2, r, 0.078, 0.032, 8);
  }
  pipe(
    slice,
    brass,
    [
      [1.87, 3.88],
      [1.96, 4.22],
      [3.23, 4.92],
      [3.27, 5.63],
    ],
    0.079,
    14,
    0.54,
  );
  pipe(
    slice,
    insulator,
    [
      [3.52, 6.29],
      [4.37, 6.34],
      [5.07, 6.84],
      [5.64, 9.4],
      [5.73, 12.83],
    ],
    0.265,
    20,
  );
  for (const [r, y] of [
    [4.29, 6.34],
    [4.59, 6.41],
  ]) {
    const collar = drum(
      slice,
      y < 6.4 ? bronze : catchPlate,
      0,
      y,
      r,
      0.292,
      0.143,
      16,
    );
    collar.rotation.x = 1.14;
  }
  for (const sign of [-1, 1]) {
    pipe(
      slice,
      bronze,
      [
        [3.25, 7.73],
        [3.42, 8.53],
        [4.68, 9.91],
        [4.75, 13],
      ],
      0.11,
      12,
      sign * 0.41,
    );
    pipe(
      lower,
      brass,
      [
        [3.83, -3.49],
        [3.8, -4.21],
        [3.5, -4.48],
        [2.02, -4.5],
      ],
      0.061,
      12,
      sign * 0.118,
    );
    drum(lower, bronze, sign * 0.118, -3.77, 3.83, 0.103, 0.24, 8);
    drum(lower, brass, sign * 0.118, -3.9, 3.83, 0.111, 0.055, 8);
  }
  yield;
  // Lower feed loops follow the cold stages down instead of mirroring the roof.
  pipe(
    lower,
    brass,
    [
      [2.08, -4.16],
      [2.08, -5.42],
      [1.81, -5.66],
      [1.12, -5.66],
    ],
    0.052,
    11,
  );
  pipe(
    lower,
    bronze,
    [
      [1.09, -5.18],
      [1.07, -6.23],
      [0.89, -6.48],
      [0.38, -6.48],
    ],
    0.042,
    10,
  );
  for (const [r, y, h] of [
    [1.74, -4.96, 0.53],
    [0.98, -5.55, 0.89],
    [0.49, -6.41, 0.98],
    [0.25, -6.94, 0.51],
    [0.62, 4.7, 1.15],
  ])
    drum(y < 0 ? lower : slice, brass, 0, y, r, 0.034, h, 7);
  box(slice, light, 0, 4.66, 0.581, 0.073, 0.83, 0.039);
  box(lower, hot, 0, -5.52, 1.081, 0.058, 0.38, 0.045);
  const tile = group(slice);
  tile.rotation.y = Math.PI / 10;
  box(tile, gun, 0, 6.26, 3.55, 2.17, 1.07, 0.33);
  box(tile, shell, 0, 6.25, 3.75, 1.73, 0.92, 0.174);
  box(tile, shell, 0, 6.82, 3.72, 1.93, 0.132, 0.17);
  box(tile, bronze, 0, 5.74, 3.72, 1.94, 0.089, 0.17);
  for (const s of [-1, 1]) {
    box(tile, gun, s * 0.89, 6.27, 3.72, 0.095, 0.65, 0.33);
    box(tile, catchPlate, s * 0.95, 6.02, 3.82, 0.146, 0.31, 0.12);
    for (const y of [5.92, 6.56])
      box(tile, insulator, s * 0.74, y, 3.84, 0.058, 0.058, 0.03);
  }
  for (let k = -1; k <= 1; k++)
    box(
      tile,
      catchPlate,
      k * 0.18,
      6.24,
      3.842,
      0.104,
      0.32,
      0.018,
    ).rotation.z = -0.54;
  const bundles = repeatAround(scene, 10, slice);
  const clip = [...body.children, ...bundles].map((mesh) =>
    axialRange(mesh as T.Mesh),
  );
  return (view: T.Frustum, covered = false) => {
    for (const update of clip) update(view, covered);
  };
}
