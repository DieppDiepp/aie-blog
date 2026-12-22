import { codex, tiltCos, tiltSin } from "./arcade-finish";
import { hillPart as part } from "./hill-motion";

type Point = [number, number, number];
type Pen = {
  vertex(p: Point, color: number): number;
  print(p: Point, kind: number, u: number, v: number, paint: number): number;
  edge(a: number, b: number, c: number, d: number): void;
  face(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    color: number,
    top?: number,
  ): void;
  beam(
    a: Point,
    b: Point,
    r: number,
    t: number,
    color: number,
    n: number,
  ): void;
  cap(start: number, n: number, tip: number, down?: boolean): void;
  detail(): void;
};

const brass = 0xffbe59,
  umber = 0x843c25,
  vellum = 0xffedb6;
const { width, halfHeight, height } = codex;

// The backing, printed sheets, gilt edges and ribbon roots are all
// measured from the same tilted binding. Only the loose leaf can turn.
function bind(x: number, y: number, z: number): Point {
  return [x, height + tiltCos * y - tiltSin * z, tiltSin * y + tiltCos * z];
}
function leaf(d: number, u: number, v: number, lift = 0): Point {
  const bow = Math.sin(Math.PI * u);
  return bind(
    d * width * u,
    (2 * v - 1) * halfHeight + 0.061 * bow,
    0.59 * u + 0.196 * bow + lift * u,
  );
}

export function openCodex({
  vertex,
  print,
  edge,
  face,
  beam,
  cap,
  detail,
}: Pen) {
  const rows = 6;
  // Three strips share one hinge line. The moving sheet sits just above
  // the printed page when at rest, with zero displacement at the spine.
  for (const side of [-1, 1, 0]) {
    const d = side || 1;
    const count = side ? rows : 2 * rows;
    let last = -1;
    for (let j = 0; j <= count; j++) {
      const u = j / count;
      const point = (v: number) =>
        print(
          leaf(d, u, v, side ? 0 : 0.038),
          part.sheet,
          u,
          v,
          (side ? (side + 1) / 2 : 2) / 255,
        );
      const bottom = point(0);
      point(1);
      if (last >= 0) {
        if (d > 0) edge(last, bottom, last + 1, bottom + 1);
        else edge(last, last + 1, bottom, bottom + 1);
      }
      last = bottom;
    }
  }
  // Clothbound boards, metal lip and gilded page block on the three
  // exposed sides. The curved profile also reads from below the arch.
  const top = halfHeight + 0.13,
    outer = width + 0.127;
  for (const d of [-1, 1]) {
    const board = (x: number, y: number, depth = 0) =>
      bind(d * x, y, (0.59 * x) / width - 0.193 + depth);
    face(
      board(0, -top),
      board(outer, -top),
      board(outer, top),
      board(0, top),
      0x122644,
      0x15606a,
    );
    face(
      board(outer, -top),
      board(outer, top),
      board(outer, top, 0.073),
      board(outer, -top, 0.073),
      umber,
      brass,
    );
    face(
      board(outer, -top, 0.073),
      board(outer, top, 0.073),
      board(width, top, 0.073),
      board(width, -top, 0.073),
      brass,
      umber,
    );
    face(
      leaf(d, 1, 0),
      leaf(d, 1, 1),
      board(width, halfHeight, 0.065),
      board(width, -halfHeight, 0.065),
      vellum,
      brass,
    );
    for (const sign of [-1, 1]) {
      const y = sign * top;
      face(
        board(0, y),
        board(outer, y),
        board(outer, y, 0.074),
        board(0, y, 0.074),
        umber,
        brass,
      );
      face(
        board(0, y, 0.074),
        board(outer, y, 0.074),
        board(outer, sign * halfHeight, 0.074),
        board(0, sign * halfHeight, 0.074),
        brass,
        0xa54226,
      );
      let previous = -1;
      for (let j = 0; j <= rows; j++) {
        const u = j / rows;
        const start = vertex(board(u * width, sign * halfHeight, 0.063), umber);
        vertex(leaf(d, u, sign > 0 ? 1 : 0), vellum);
        if (previous >= 0) edge(previous, start, previous + 1, start + 1);
        previous = start;
      }
    }
    // Woven silk. The last row folds back to form a swallowtail.
    let previous = -1;
    const pin = d > 0 ? 0.72 : 0.38;
    const length = d > 0 ? 0.92 : 1.29;
    for (let j = 0; j <= 5; j++) {
      const t = j / 5;
      const x = pin * d * width + d * 0.15 * t * t;
      const z =
        pin * 0.59 +
        0.196 * Math.sin(Math.PI * pin) +
        0.023 +
        0.24 * Math.sin(2.14 * t);
      const y = -halfHeight + 0.041 - t * length;
      const start = print(
        bind(x - 0.093, y, z),
        part.silk,
        0,
        t,
        d > 0 ? 0 : 1,
      );
      print(
        bind(x, y + (j === 5 ? 0.113 : 0), z + 0.025),
        part.silk,
        0.5,
        t,
        d > 0 ? 0 : 1,
      );
      print(bind(x + 0.093, y, z), part.silk, 1, t, d > 0 ? 0 : 1);
      if (previous >= 0)
        for (let k = 0; k < 2; k++)
          edge(previous + k, start + k, previous + k + 1, start + k + 1);
      previous = start;
    }
  }
  beam(bind(0, -top, -0.182), bind(0, top, -0.182), 0.182, 0.182, 0x742a2d, 8);
  // Close both ends of the hinge, including in the far silhouette.
  for (const d of [-1, 1]) {
    const y = d * top;
    const center = vertex(bind(0, y, -0.182), brass);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      vertex(bind(0.182 * Math.sin(a), y, 0.182 * Math.cos(a) - 0.182), umber);
    }
    cap(center + 1, 8, center, d < 0);
  }
  detail();
  for (const y of [-top, -1.03, 1.03, top]) {
    beam(
      bind(0, y - 0.052, -0.182),
      bind(0, y + 0.052, -0.182),
      0.207,
      0.207,
      brass,
      8,
    );
  }
  // A fine inlaid frame and wind rose on each outer board. The
  // ornaments follow the same lift even when circling behind the book.
  for (const d of [-1, 1]) {
    function inlay(x: number, y: number) {
      return bind(d * x, y, (0.59 * x) / width - 0.205);
    }
    const gild = (x: number, y: number, w: number, h: number) =>
      face(
        inlay(x, y),
        inlay(x + w, y),
        inlay(x + w, y + h),
        inlay(x, y + h),
        brass,
        0xffe0a1,
      );
    for (const sign of [-1, 1]) {
      gild(1.08 + sign * 0.8, -1.31, 0.028, 2.62);
      gild(0.28, sign * 1.29, 1.62, 0.028);
      gild(0.39, sign * 1.18, 1.4, 0.015);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const ray = (x: number, y: number) =>
        inlay(
          1.09 + x * Math.sin(a) + y * Math.cos(a),
          x * Math.cos(a) - y * Math.sin(a),
        );
      face(
        ray(0.046, 0),
        ray(0.151, 0.067),
        ray(i % 2 ? 0.39 : 0.62, 0),
        ray(0.151, -0.067),
        umber,
        brass,
      );
    }
  }
  for (const d of [-1, 1])
    for (const sign of [-1, 1]) {
      const x = d * outer,
        y = sign * top;
      const point = (u: number, v: number) =>
        bind(x - d * u, y - sign * v, (0.59 * (outer - u)) / width - 0.107);
      face(
        point(0.36, 0),
        point(0.05, 0.02),
        point(0, 0.37),
        point(0.1, 0.14),
        brass,
        0xffed94,
      );
    }
}
