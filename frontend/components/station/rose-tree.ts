import * as T from "three";
import { hillPart as part } from "./hill-motion";
import { scatter } from "./scatter";

type Point = [number, number, number];
type Ring = [Point, number];
type Boughs = {
  print(p: Point, kind: number, u: number, v: number, pigment: number): number;
  edge(a: number, b: number, c: number, d: number): void;
  join(a: number, b: number, n: number): void;
  cap(start: number, n: number, tip: number, down?: boolean): void;
  lamp(p: Point, length: number, phase: number): void;
  detail(): void;
};

const tau = Math.PI * 2;
function plus(p: Point, q: Point): Point {
  return [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
}
function offset(a: number, r: number, y: number): Point {
  return [r * Math.cos(a), y, r * Math.sin(a)];
}

// Face the gap between the two low arms towards the vista landing.
const yaw = 0.47;
const cos = Math.cos(yaw),
  sin = Math.sin(yaw);
function orient([x, y, z]: Point, scale: number): Point {
  return [scale * (x * cos + z * sin), scale * y, scale * (z * cos - x * sin)];
}

// Each arm starts at a knot on the central leader, bends out to a tip
// and branches off at the bend to support a second crown.
const arms: [number, Point, Point, Point][] = [
  [2, [-3.63, 5.38, 1.2], [-6.63, 8.03, 1.42], [-3.47, 9.23, 1.89]],
  [3, [3.74, 6.48, 0.51], [6.54, 9.42, 1.22], [3.96, 10.73, 0.25]],
  [3, [0.49, 7.31, -2.95], [1.69, 10.13, -4.8], [-0.93, 11.5, -3.2]],
  [4, [-2.91, 8.52, -1.54], [-5.13, 11.19, -2.08], [-2.51, 12.52, -1.41]],
  [4, [1.61, 8.14, 2.76], [3.2, 9.74, 4.14], [0.3, 11.21, 3.08]],
  [3, [-1.98, 7.28, 2.76], [-3.53, 9.75, 4.51], [-0.92, 10.26, 3.67]],
  [5, [2.86, 10.63, -1.92], [5.05, 11.78, -2.81], [2.53, 12.91, -1.59]],
  [5, [-1.79, 10.52, 0.33], [-3.44, 12.31, 0.9], [-1.72, 13.45, -0.16]],
];

export function wishingTree(
  big: boolean,
  { print, edge, join, cap, lamp, detail }: Boughs,
) {
  const s = big ? 1 : 0.54,
    rand = scatter(big ? 8120 : 965);
  const pos = (p: Point) => orient(p, s);
  const leader: Ring[] = [
    [[0, -0.39, 0], 1.55],
    [[0.08, 1.08, 0.15], 1.16],
    [[-0.78, 3.76, -0.19], 0.84],
    [[-0.41, 5.16, -0.54], 0.75],
    [[0.8, 6.74, -0.61], 0.64],
    [[0.2, 9.02, -0.24], 0.46],
    [[0.72, 11.5, 0.58], 0.235],
    [[0.32, 13.22, 0.32], 0.081],
  ];
  // Carry the cross-section through each bend. A shared ring avoids
  // the open elbows of overlapping straight cylinders. Alternate ridges
  // double as seam-free coordinates along the grain.
  function limb(path: Ring[], n: number) {
    const axis = new T.Vector3(),
      u = new T.Vector3(0, 0, 1),
      v = new T.Vector3();
    let last = -1;
    for (let j = 0; j < path.length; j++) {
      const [center, r] = path[j];
      const prev = path[Math.max(0, j - 1)][0],
        next = path[Math.min(path.length - 1, j + 1)][0];
      axis
        .set(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2])
        .normalize();
      u.addScaledVector(axis, -axis.dot(u)).normalize();
      v.crossVectors(axis, u);
      let first = -1;
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n + 0.18 * j;
        const d = r * (i % 2 ? 0.86 : 1.06),
          x = d * Math.cos(a),
          y = d * Math.sin(a);
        const p: Point = [
          center[0] + u.x * x + v.x * y,
          center[1] + u.y * x + v.y * y,
          center[2] + u.z * x + v.z * y,
        ];
        const id = print(
          pos(p),
          part.crown,
          i % 2,
          Math.max(0, Math.min(1, p[1] / 15)),
          0,
        );
        if (!i) first = id;
      }
      if (j) join(last, first, n);
      last = first;
    }
  }
  limb(leader, big ? 10 : 6);
  for (let i = 0; i < 7; i++) {
    const a = (i * tau) / 7;
    limb(
      [
        [[-0.23, 2.17, 0], 0.48],
        [offset(a, 1.21, 1.09), 0.435],
        [offset(a + 0.19, 2.08, 0.54), 0.3],
        [offset(a + 0.22, 3.03, -0.09), 0.105],
      ],
      4,
    );
  }

  const flowers: { center: Point; r: number; angle: number; shade: number }[] =
    [];
  function flower(center: Point, r: number) {
    const angle = rand() * tau,
      shade = 0.08 + 0.81 * rand();
    // Incline two cupped fans at different heights. The extra petals
    // around their rims flutter freely outside the rounded shadow.
    for (let k = 0; k < 2; k++) {
      const phi = angle + 1.55 * k + 0.26;
      const lift = k === 0 ? 0.71 : 1.12;
      const size = k === 0 ? 1.23 : 1.15;
      const n = 8;
      const top = print(
        pos(
          plus(
            center,
            offset(phi, k === 0 ? 0 : 0.16 * r, (0.32 - 0.13 * k) * r),
          ),
        ),
        part.crown,
        0.5,
        0.5,
        shade,
      );
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n;
        const x = Math.cos(a),
          y = Math.sin(a);
        const d = r * size * (0.95 + 0.14 * rand());
        const side = offset(phi + Math.PI / 2, x * d, 0);
        const point = plus(
          center,
          plus(
            side,
            offset(
              phi,
              y * Math.cos(lift) * d,
              (0.12 - 0.1 * k) * r +
                y * Math.sin(lift) * d * (k === 0 ? 1 : 0.73),
            ),
          ),
        );
        print(pos(point), part.crown, 0.5 + 0.47 * x, 0.5 + 0.47 * y, shade);
      }
      cap(top + 1, n, top);
    }
    flowers.push({ center, r, angle, shade });
  }
  flower(leader[7][0], 2.59);
  const lamps: { p: Point; len: number; phase: number }[] = [];
  for (let i = 0; i < (big ? arms.length : 5); i++) {
    const [k, bend, tip, spur] = arms[i],
      root = leader[k][0];
    const between = (a: Point, b: Point, dip: number): Point => [
      (a[0] + b[0]) * 0.5,
      (a[1] + b[1]) * 0.5 + dip,
      (a[2] + b[2]) * 0.5 + 0.26,
    ];
    const mid = between(bend, tip, (i % 3) * 0.24 - 0.49);
    const joint = between(root, bend, 0.51 * Math.sin(i * 5.6 + 0.72));
    const heel = between(joint, bend, 0.086);
    const elbow = between(bend, mid, -0.056);
    const start: Ring[] = [
      [root, 0.42],
      [joint, 0.331],
    ];
    if (big) start.push([heel, 0.253], [bend, 0.218], [elbow, 0.175]);
    else start.push([bend, 0.218]);
    limb([...start, [mid, 0.129], [tip, 0.031]], big ? 6 : 4);
    const crook = plus(between(bend, spur, 0.31), offset(i * 2.54, 0.46, 0.08));
    limb(
      [
        [bend, 0.173],
        [crook, 0.114],
        [spur, 0.049],
      ],
      4,
    );
    flower(tip, 2.04 + 0.49 * rand());
    if (big) {
      // A smaller fork ends inside the lower flower, clear of the main tip.
      const a = flowers[flowers.length - 1].angle + 0.56;
      const twig = plus(mid, offset(a, 0.69, 0.62));
      limb(
        [
          [mid, 0.088],
          [twig, 0.053],
          [plus(tip, offset(a, 1.6, -0.03)), 0.021],
        ],
        4,
      );
    }
    flower(spur, 1.87 + 0.42 * rand());
    if (big && i < 5)
      lamps.push({
        p: pos(bend),
        len: [1.74, 2.14, 1.52, 2.91, 2.32][i],
        phase: i,
      });
  }
  for (const { p, len, phase } of lamps) lamp(p, len, phase);

  // Only the taller tree keeps these little side forks in the far pass.
  // One tilted disc per fork, meeting the bloom at the fork's tip.
  if (!big) detail();
  for (const { center, r, angle, shade } of flowers) {
    const a = angle + 0.56;
    const p = plus(center, offset(a, 0.6 * r, (0.19 * rand() - 0.14) * r));
    const w = (0.55 + 0.145 * rand()) * r;
    const tip = print(pos(p), part.trail, 0.5, 0.5, shade);
    for (let i = 0; i < 6; i++) {
      const x = Math.sin((tau * i) / 6),
        y = Math.cos((tau * i) / 6);
      const q = plus(p, offset(a + Math.PI / 2, x * w, -0.85 * y * w));
      print(
        pos(plus(q, offset(a, -0.39 * y * w, 0))),
        part.trail,
        0.5 + 0.47 * x,
        0.5 + 0.47 * y,
        shade,
      );
    }
    cap(tip + 1, 6, tip);
  }
  if (!big) return;
  detail();
  for (const { center, r, angle } of flowers) {
    for (let j = 0; j < 2; j++) {
      const a = angle + Math.PI * j + 0.27 * rand();
      const w = 0.3 + 0.22 * rand(),
        h = 2.15 + rand() * 2.54,
        shade = 0.13 + 0.79 * rand();
      let last = -1;
      for (let k = 0; k <= 3; k++) {
        const v = k / 3;
        const p = plus(
          center,
          offset(a, 0.35 * r + 0.43 * Math.sin(2.81 * v), 0.18 * r - v * h),
        );
        const point = (side: number) =>
          pos(
            plus(
              p,
              offset(
                a + Math.PI / 2,
                side * w * (1 - 0.67 * v) + 0.21 * Math.sin(5.42 * v + angle),
                0.13 * w * side,
              ),
            ),
          );
        const left = print(point(-1), part.pendant, 0, v, shade);
        print(point(1), part.pendant, 1, v, shade);
        if (k) edge(last, last + 1, left, left + 1);
        last = left;
      }
    }
  }
  // Folded prayer slips hang from the same knot as the lamp cord.
  for (const { p, phase } of lamps) {
    for (const sign of [-1, 1]) {
      let last = -1;
      const length = 1.72 + 1.82 * rand();
      for (let j = 0; j <= 4; j++) {
        const v = j / 4;
        const dx = sign * (0.68 * v + 0.105 * Math.sin(6 * v));
        const corner = (u: number) =>
          print(
            plus(p, orient([dx + (u - 0.5) * 0.174, -v * length, 0.14 * v], 1)),
            part.wish,
            u,
            v,
            (phase * 2 + (sign + 1) / 2) / 10,
          );
        const left = corner(0);
        corner(1);
        if (j) edge(last, last + 1, left, left + 1);
        last = left;
      }
    }
  }
  // The four corners keep a common seed through position packing.
  // Their rest quad lies inside the crown they fall from.
  for (let i = 0; i < 72; i++) {
    const { center, r } = flowers[i % flowers.length];
    const p = pos(plus(center, offset(rand() * tau, r * 0.8, -0.21 * r)));
    const corner = (u: number, v: number) =>
      print(
        plus(p, [(u - 0.5) * 0.14, (v - 0.5) * 0.19, 0]),
        part.drift,
        u,
        v,
        i / 255,
      );
    const a = corner(0, 0);
    corner(1, 0);
    corner(0, 1);
    corner(1, 1);
    edge(a, a + 1, a + 2, a + 3);
  }
}
