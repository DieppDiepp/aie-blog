import * as T from "three";
import type { Avatar } from "./walk-options";

type Point = [number, number, number];
const section = [
  [-1, 0],
  [-0.78, 0.65],
  [-0.21, 1],
  [0.61, 0.72],
  [1, 0],
  [0, -0.89],
];
const wisp = [section[0], section[2], section[4], section[5]];
const stops = [0, 0.2, 0.405, 0.51, 0.555, 0.69, 0.86, 1];
const taper = [0.16, 0.78, 1, 0.98, 0.94, 0.71, 0.38, 0.012];

// A closed, tapered cross section swept down each lock. Curves use local
// millimetres. The highlight band follows the bend rather than the camera.
export function hairstyle(avatar: Avatar, tail = false) {
  const tied = avatar === "female";
  const ink = new T.Color(tied ? 0xa1653f : 0x121328),
    base = new T.Color(tied ? 0xffda8c : 0x2b2949),
    glint = new T.Color(tied ? 0xfff5cd : 0x777ba6);
  const strands: number[] = [];
  const pos: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  const tan = new T.Vector3(),
    lateral = new T.Vector3(),
    normal = new T.Vector3();
  const p = new T.Vector3(),
    v = new T.Vector3(),
    paint = new T.Color();
  let id = 0;
  function lock(a: Point, b: Point, c: Point, d: Point, r: number, out: Point) {
    const ring = r <= 22 ? wisp : section;
    const sides = ring.length;
    const curve = new T.CubicBezierCurve3(
      new T.Vector3(...a),
      new T.Vector3(...b),
      new T.Vector3(...c),
      new T.Vector3(...d),
    );
    const front = new T.Vector3(...out).normalize();
    const offset = Math.sin(++id * 7.51);
    for (let j = 0; j < stops.length; j++) {
      const first = pos.length / 3;
      const t = stops[j];
      curve.getPoint(t, p);
      curve.getTangent(t, tan);
      lateral.crossVectors(tan, front).normalize();
      normal.crossVectors(lateral, tan);
      const width = r * taper[j];
      for (let k = 0; k < sides; k++) {
        const [x, y] = ring[k];
        v.copy(p)
          .addScaledVector(lateral, width * x)
          .addScaledVector(normal, width * 0.55 * y);
        pos.push(v.x * 0.001, v.y * 0.001, v.z * 0.001);
        // Width, distance from root, material/motion region and lock phase.
        strands.push(
          Math.round(x * 100),
          Math.round(t * 100),
          tail ? 2 : 1,
          Math.round(offset * 100),
        );
        // Dark separation at either edge, with a narrow broken crest of light.
        const highlight =
          (j === 3 ? 0.32 : j === 4 ? 0.09 : 0) *
          Math.max(0, y) *
          (0.63 + 0.31 * offset);
        paint
          .copy(ink)
          .lerp(
            base,
            (tied ? (k === sides - 1 ? 0.46 : 0.115) : 0.3) +
              (tied ? 0.83 : 0.65) * Math.max(0, y) +
              0.05 * offset,
          )
          .lerp(glint, highlight);
        if (y === 1) paint.lerp(glint, j === 3 ? 0.39 : 0.065);
        colors.push(65535 * paint.r, 65535 * paint.g, 65535 * paint.b);
        if (!j) continue;
        const i = first + k,
          n = first + ((k + 1) % sides);
        indices.push(i - sides, n - sides, i, i, n - sides, n);
      }
    }
  }
  const forward: Point = [0, 0.4, 1];
  if (tail) {
    for (let i = -2; i <= 2; i++) {
      const offset = Math.abs(i);
      lock(
        [0, 0, -10],
        [i * 24, 129 + 22 * Math.sin(i * 4), -182],
        [i * 44, -336, -126 + 55 * Math.sin(i * 2)],
        [i * 55 - 48, -526 + offset * 55, -240 + i * 37],
        56 - offset * 5,
        [0, 0.6, -1],
      );
    }
    lock(
      [0, 0, -8],
      [160, 48, -126],
      [30, -280, -247],
      [68, -378, -302],
      22,
      [0.4, 0, -1],
    );
  } else {
    // The hairline is asymmetric and the central fringe parts over the eyes.
    lock(
      [-8, 325, -19],
      [-112, 343, 54],
      [-91, 244, 149],
      [-146, 165, 95],
      44,
      [-0.4, 0.65, 1],
    );
    lock(
      [1, 321, -31],
      [-65, 345, 107],
      [-100, 242, 138],
      [-59, 189, 143],
      45,
      forward,
    );
    lock(
      [-34, 324, -18],
      [24, 380, 100],
      [-2, 237, 156],
      [69, 189, 147],
      48,
      forward,
    );
    lock(
      [-17, 326, -37],
      [93, 381, 67],
      [71, 248, 143],
      [115, 144, 97],
      46,
      [0.4, 0.5, 1],
    );
    lock(
      [-14, 346, 0],
      [102, 382, 52],
      [132, 284, 103],
      [162, tied ? 171 : 183, 54],
      37,
      [0.72, 0.6, 0.6],
    );
    lock(
      [-19, 344, 1],
      [tied ? 18 : -78, 350, 101],
      [tied ? -16 : 12, 263, 186],
      [tied ? -63 : -18, tied ? 183 : 157, 155],
      37,
      forward,
    );
    lock(
      [-11, 348, 27],
      [37, 323, 155],
      [-12, 233, 167],
      [tied ? 6 : 23, tied ? 212 : 177, 157],
      16,
      forward,
    );
    for (const s of [-1, 1]) {
      const side: Point = [s, 0.4, 0.36];
      lock(
        [-8, 328, -18],
        [s * 160, 357, 60],
        [s * 126, 202, 82],
        [s * (tied ? 145 : 108), tied ? -6 : 71, tied ? 81 : 101],
        42,
        side,
      );
      lock(
        [s * 76, 283, 60],
        [s * 165, 242, 99],
        [s * 68, 105, 94],
        [s * (tied ? 128 : 121), tied ? 30 : 101, 87],
        18,
        side,
      );
      lock(
        [-35, 322, -47],
        [s * 129, 386, -51],
        [s * 155, 253, 26],
        [s * 161, 146, 25],
        50,
        side,
      );
      lock(
        [-28, 337, -38],
        [s * 98, 343, -159],
        [s * 159, 172, -122],
        [s * 153, tied ? 81 : 99, -68],
        47,
        [s, 0.37, -0.45],
      );
      if (!tied)
        lock(
          [13, 325, -21],
          [s * 118, 388, -57],
          [s * 113, 232, -84],
          [s * 185, 211, -91],
          29,
          [s, 0.44, -0.4],
        );
    }
    if (tied) {
      // Separate tapered ribbons frame the jaw. Each end curls back towards
      // the cheek, leaving the earrings visible between the two layers.
      for (const s of [-1, 1]) {
        lock(
          [s * 96, 275, 94],
          [s * 161, 181, 130],
          [s * 76, -19, 146],
          [s * 161, -51, 103],
          19,
          [s * 0.44, 0.21, 1],
        );
        lock(
          [s * 100, 246, 91],
          [s * 169, 121, 111],
          [s * 116, 28, 111],
          [s * 152, 4, 134],
          6,
          [s * 0.31, 0.07, 1],
        );
        lock(
          [0, 327, 8],
          [s * 179, 398, -73],
          [s * 169, 121, 0],
          [s * 115, 38, -80],
          36,
          [s, 0.13, -0.2],
        );
      }
      lock(
        [-16, 340, -9],
        [58, 330, 145],
        [-75, 237, 201],
        [-88, 144, 138],
        8,
        forward,
      );
      lock(
        [-8, 336, -18],
        [77, 380, 95],
        [28, 225, 159],
        [95, 176, 135],
        15,
        forward,
      );
    }
    // Overlapping whorls can be seen from the usual over-the-shoulder view.
    for (let i = -3; i <= 3; i++) {
      const edge = Math.abs(i);
      const a = i * 0.453;
      const x = Math.sin(a),
        z = -Math.cos(a);
      lock(
        [-18, 347, -28],
        [x * 179, 363, z * 189 - 23],
        [x * 171, 174, z * 187 - 25],
        [x * 114 - 32, 39 + 12 * edge + 10 * Math.sin(i * 5), z * 142 - 32],
        47,
        [x, 0.41, z],
      );
    }
    lock(
      [14, 328, -37],
      [-42, tied ? 398 : 409, -5],
      [-125, tied ? 347 : 344, -40],
      [tied ? -122 : -143, tied ? 313 : 361, -53],
      tied ? 9 : 17,
      [0, 0.74, 1],
    );
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("tailoring", new T.Int8BufferAttribute(strands, 4));
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute(
    "uv",
    new T.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2),
  );
  geo.setAttribute(
    "color",
    new T.BufferAttribute(new Uint16Array(colors), 3, true),
  );
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
