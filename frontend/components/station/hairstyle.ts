import * as T from "three";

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
const stops = [0, 0.17, 0.34, 0.5, 0.555, 0.695, 0.82, 0.922, 1];
const taper = [0.16, 0.74, 1, 0.96, 0.94, 0.705, 0.444, 0.183, 0.008];

// A closed, tapered cross section swept down each lock. Curves use local
// millimetres. The highlight band follows the bend rather than the camera.
export function hairstyle(tail = false) {
  const ink = new T.Color(0xb98256),
    base = new T.Color(0xffe3a7),
    glint = new T.Color(0xfff5cd);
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
            (k === sides - 1 ? 0.5 : 0.19) +
              0.735 * Math.max(0, y) +
              0.05 * offset,
          )
          .lerp(glint, highlight);
        if (y === 1) paint.lerp(glint, j === 3 ? 0.39 : 0.065);
        if (tail) paint.lerp(glint, 0.36 * t * t);
        colors.push(
          Math.round(65535 * paint.r),
          Math.round(65535 * paint.g),
          Math.round(65535 * paint.b),
        );
        if (!j) continue;
        const i = first + k,
          n = first + ((k + 1) % sides);
        indices.push(i - sides, n - sides, i, i, n - sides, n);
      }
    }
  }
  const forward: Point = [0, 0.4, 1];
  if (tail) {
    for (let i = -3; i <= 3; i++) {
      const edge = Math.abs(i);
      lock(
        [i * 6, 0, -8],
        [i * 52, 70 - edge * 21, -177 + edge * 31],
        [i * 28 - 152, -386, -154 - edge * 11],
        [
          i * 62 + 63,
          -697 + edge * 64 + 23 * Math.sin(i * 4),
          -202 + 26 * Math.cos(i * 3),
        ],
        60 - edge * 6,
        [0.21 * i, 0.26, -1],
      );
    }
    for (const s of [-1, 1]) {
      lock(
        [0, 10, 0],
        [s * 166, -90, -167],
        [s * 100 - 60, -388, -218],
        [s * 222, -526, -173],
        18,
        [s * 0.42, 0.1, -1],
      );
      lock(
        [0, -19, 0],
        [s * 198, 24, -117],
        [s * 209, -405, -80],
        [s * 144 - 54, -450, -110],
        26,
        [s * 0.53, 0.24, -1],
      );
      lock(
        [s * 24, -8, -17],
        [s * 236, 55, -117],
        [s * 232, -344, -171],
        [s * 200, -380, -70],
        8,
        [s * 0.5, 0.4, -1],
      );
    }
  } else {
    // Fine overlapping locks break the line between fringe and skin.
    lock(
      [-14, 336, -2],
      [-12, 344, 149],
      [62, 227, 161],
      [28, 172, 146],
      14,
      forward,
    );
    lock(
      [-32, 326, 25],
      [47, 322, 158],
      [-79, 215, 183],
      [-45, 161, 141],
      10,
      forward,
    );
    lock(
      [6, 329, 43],
      [86, 331, 127],
      [66, 222, 151],
      [103, 194, 122],
      9,
      forward,
    );
    lock(
      [-46, 326, 10],
      [-104, 289, 172],
      [-64, 234, 141],
      [-124, 148, 108],
      11,
      forward,
    );
    lock(
      [0, 334, 24],
      [56, 348, 144],
      [56, 245, 179],
      [91, 180, 113],
      5,
      forward,
    );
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
      [162, 171, 54],
      37,
      [0.72, 0.6, 0.6],
    );
    lock(
      [-19, 344, 1],
      [18, 350, 101],
      [-16, 263, 186],
      [-63, 183, 155],
      37,
      forward,
    );
    lock(
      [-11, 348, 27],
      [37, 323, 155],
      [-12, 233, 167],
      [6, 212, 157],
      16,
      forward,
    );
    for (const s of [-1, 1]) {
      const side: Point = [s, 0.4, 0.36];
      lock(
        [-8, 328, -18],
        [s * 160, 357, 60],
        [s * 126, 202, 82],
        [s * 145, -6, 81],
        42,
        side,
      );
      lock(
        [s * 76, 283, 60],
        [s * 165, 242, 99],
        [s * 68, 105, 94],
        [s * 128, 30, 87],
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
        [s * 153, 81, -68],
        47,
        [s, 0.37, -0.45],
      );
    }
    // Separate tapered ribbons frame the jaw. Each end curls back towards
    // the cheek, leaving the earrings visible between the two layers.
    for (const s of [-1, 1]) {
      lock(
        [s * 96, 275, 94],
        [s * 161, 181, 130],
        [s * 74, -9, 156],
        [s * 149, -39, 121],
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
      [-42, 398, -5],
      [-125, 347, -40],
      [-122, 313, -53],
      9,
      [0, 0.74, 1],
    );
  }
  if (!tail)
    for (const s of [-1, 1]) {
      lock(
        [108 * s, 235, 32],
        [211 * s, 146, 39],
        [111 * s, 2, 183],
        [183 * s, -42, 142],
        24,
        [0.53 * s, 0.05, 1],
      );
      lock(
        [113 * s, 206, 5],
        [223 * s, 132, 0],
        [101 * s, -11, 160],
        [185 * s, -35, 106],
        9,
        [0.6 * s, 0.08, 1],
      );
      lock(
        [0, 315, 12],
        [172 * s, 339, -11],
        [173 * s, 160, -112],
        [58 * s, 158, -169],
        21,
        [0.78 * s, 0.46, -0.77],
      );
    }
  if (!tail) {
    // Wrap behind the comb and the ear. Keep the lower ends apart from
    // the long locks so the pendant still peeks through in profile.
    for (const s of [-1, 1]) {
      lock(
        [s * 67, 297, 80],
        [s * 141, 276, 103],
        [s * 144, 194, 83],
        [s * 132, 136, 35],
        28,
        [s * 0.65, 0.2, 1],
      );
      lock(
        [s * 83, 305, 8],
        [s * 176, 254, 50],
        [s * 132, 93, -77],
        [s * 116, 40, -29],
        31,
        [s, 0.38, -0.27],
      );
      lock(
        [s * 105, 270, 103],
        [s * 152, 184, 162],
        [s * 68, 67, 128],
        [s * 141, 3, 110],
        6,
        [s * 0.4, 0.22, 1],
      );
      lock(
        [s * 89, 290, 89],
        [s * 181, 215, 109],
        [s * 59, 116, 99],
        [s * 109, 53, 91],
        4,
        [s * 0.4, 0.16, 1],
      );
    }
    // A fine rising forelock follows the part instead of meeting the
    // heavier sections at a hard point.
    lock(
      [-7, 348, 27],
      [-5, 391, 64],
      [112, 349, 127],
      [121, 257, 100],
      6,
      forward,
    );
    lock(
      [-6, 345, 22],
      [32, 387, 109],
      [-83, 257, 194],
      [-52, 171, 140],
      5,
      forward,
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
