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
  const ink = new T.Color(0x6676a8),
    base = new T.Color(0xf5f9ff),
    glint = new T.Color(0xffffff);
  const blue = new T.Color(0x89ccfc),
    deep = new T.Color(0x263c83),
    aqua = new T.Color(0x74bffd);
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
  let fringe = false;
  function lock(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    r: number,
    out: Point,
    azure = false,
    striped = false,
    turns: Point[] = [],
  ) {
    const ring = striped
      ? [
          [-1, 0],
          [-0.78, 0.65],
          [-0.21, 1],
          [0.15, 0.96],
          [0.22, 0.925],
          [0.52, 0.81],
          [0.58, 0.745],
          [1, 0],
          [0, -0.89],
        ]
      : r <= 15
        ? wisp
        : section;
    const sides = ring.length;
    const curve = turns.length
      ? new T.CatmullRomCurve3(
          [a, b, c, ...turns, d].map((p) => new T.Vector3(...p)),
        )
      : new T.CubicBezierCurve3(
          new T.Vector3(...a),
          new T.Vector3(...b),
          new T.Vector3(...c),
          new T.Vector3(...d),
        );
    const front = new T.Vector3(...out).normalize();
    const offset = Math.sin(++id * 7.51);
    // Spend the extra samples where the silhouette turns the fastest.
    // The back locks only need the denser spacing near their roots.
    const full =
      turns.length > 0 ||
      striped ||
      d[1] > 400 ||
      (!tail && a[1] > 300 && d[1] > 140 && r > 42);
    // Save the three extra crown samples on the overlapping nape locks
    // and spend them on the visible flyaways instead.
    const split = full
      ? stops.length - 1
      : !tail && a[1] > 300 && out[2] >= 0
        ? 3
        : 0;
    const curl = turns.length > 0 && !tail;
    const segments = curl
      ? turns.length > 3
        ? 28
        : 20
      : stops.length + split - 1;
    for (let row = 0; row <= segments; row++) {
      const j = curl
          ? (8 * row) / segments
          : row < split * 2
            ? row / 2
            : row - split,
        left = Math.floor(j),
        right = Math.min(left + 1, stops.length - 1);
      const first = pos.length / 3;
      const t = turns.length
        ? j / 8
        : T.MathUtils.lerp(stops[left], stops[right], j - left);
      curve.getPoint(t, p);
      // Match Three's centred tangent sample without two fresh vectors
      // per row. v is free until the section is swept below.
      curve.getPoint(Math.max(0, t - 0.0001), v);
      curve
        .getPoint(Math.min(1, t + 0.0001), tan)
        .sub(v)
        .normalize();
      lateral.crossVectors(tan, front).normalize();
      normal.crossVectors(lateral, tan);
      const width =
        r *
        (curl
          ? Math.sin(t * Math.PI) ** 0.78 *
            (1 - 0.61 * T.MathUtils.smoothstep(t, 0.59, 0.94))
          : T.MathUtils.lerp(taper[left], taper[right], j - left));
      for (let k = 0; k < sides; k++) {
        const [x, y] = ring[k];
        v.copy(p)
          .addScaledVector(lateral, width * x)
          .addScaledVector(
            normal,
            width * (tail ? 0.28 : curl ? 0.19 : 0.36) * y,
          );
        pos.push(v.x * 0.001, v.y * 0.001, v.z * 0.001);
        // Width, distance from root, material/motion region and lock phase.
        strands.push(
          Math.round(x * 100),
          // Negative length marks the fringe, including its pinned root.
          fringe ? -1 - Math.round(t * 100) : Math.round(t * 100),
          tail ? 2 : 1,
          Math.round(offset * 100),
        );
        // Dark separation at either edge, with a narrow broken crest of light.
        const highlight =
          (j === 3 ? 0.32 : j === 4 ? 0.09 : 0) *
          Math.max(0, y) *
          (0.63 + 0.31 * offset);
        paint
          .copy(azure ? deep : ink)
          .lerp(
            azure ? blue : base,
            (k === sides - 1 ? 0.34 : 0.14) +
              0.8 * Math.max(0, y) +
              0.05 * offset,
          )
          .lerp(glint, highlight);
        if (y === 1) paint.lerp(glint, j === 3 ? 0.39 : 0.065);
        if (striped && (k === 4 || k === 5))
          paint.lerp(blue, T.MathUtils.smoothstep(t, 0, 0.35));
        if (tail) {
          const turn = T.MathUtils.smoothstep(t, 0.16, 0.99);
          paint.lerp(
            azure ? blue : aqua,
            turn * (0.58 + 0.32 * Math.max(0, y)),
          );
        }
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
    // The two cascades start at the nape. Open the centre at the
    // shoulders to keep the waist clasp visible in motion.
    for (const s of [-1, 1]) {
      const back: Point = [s * 0.27, 0.06, -1];
      // Two interleaved ribbons turn back in towards the calves.
      lock(
        [s * 52, 54, -18],
        [s * 74, -136, -44],
        [s * 148, -345, -125],
        [s * 235, -958, -164],
        86,
        back,
        false,
        false,
        [
          [s * 292, -541, -169],
          [s * 347, -725, -184],
        ],
      );
      lock(
        [s * 85, 45, 21],
        [s * 103, -192, -71],
        [s * 203, -416, -126],
        [s * 301, -885, -184],
        57,
        back,
        false,
        false,
        [
          [s * 365, -633, -175],
          [s * 378, -783, -150],
        ],
      );
      lock(
        [s * 36, 27, -19],
        [s * 67, -264, -137],
        [s * 389, -715, -158],
        [s * 165, -921, -191],
        59,
        back,
      );
      lock(
        [s * 89, 30, 21],
        [s * 160, -374, -51],
        [s * 535, -657, -134],
        [s * 268, -889, -101],
        33,
        [s * 0.72, 0.06, 0.8],
      );
      lock(
        [s * 30, 14, -6],
        [s * 134, -128, -166],
        [s * 257, -785, -228],
        [s * 179, -874, -209],
        18,
        back,
        true,
      );
      lock(
        [s * 40, 34, -29],
        [s * 105, -372, -111],
        [s * 451, -563, -245],
        [s * 242, -767, -200],
        14,
        back,
      );
      lock(
        [s * 120, 0, 44],
        [s * 71, -421, -73],
        [s * 606, -597, -149],
        [s * 295, -835, -116],
        9,
        forward,
      );
    }
  } else {
    // Layer the crown into a short bell at the nape, over the long hair.
    for (const s of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        const a = (j + 0.5) * 0.31,
          x = s * Math.sin(a),
          z = -Math.cos(a);
        lock(
          [s * 8, 346, -9],
          [168 * x, 362, 173 * z - 6],
          [193 * x, 155, 175 * z - 12],
          [
            135 * x,
            15 + 24 * Math.sin(j * 3.9) + Math.abs(x) * 34,
            124 * z - 9,
          ],
          47,
          [x, 0.27, z],
        );
      }
      const outer: Point = [s * 0.92, 0.12, 0.32];
      lock(
        [s * 24, 342, -18],
        [s * 170, 344, 8],
        [s * 132, 195, 49],
        [s * 204, 197, 54],
        45,
        outer,
      );
      lock(
        [s * 94, 265, 27],
        [s * 141, 185, 54],
        [s * 167, 111, 66],
        [s * 123, 57, 100],
        30,
        outer,
        false,
        false,
        [[s * 156, 76, 92]],
      );
      lock(
        [s * 128, 219, 31],
        [s * 159, 121, 51],
        [s * 117, 90, 102],
        [s * 134, 9, 84],
        35,
        outer,
        true,
      );
      lock(
        [s * 113, 181, 73],
        [s * 124, 111, 89],
        [s * 151, 74, 92],
        [s * 185, 53, 89],
        10,
        forward,
        false,
        false,
        [[s * 157, 49, 87]],
      );
      lock(
        [s * 124, 192, 56],
        [s * 136, 132, 92],
        [s * 107, 102, 108],
        [s * 72, 111, 119],
        8,
        forward,
        false,
        false,
        [[s * 84, 99, 117]],
      );
      // The short cheek curls spiral inward, in front of the collar.
      lock(
        [s * 123, 153, 55],
        [s * 114, 99, 90],
        [s * 87, 64, 105],
        [s * 64, -12, 112],
        19,
        forward,
        false,
        false,
        [
          [s * 94, 36, 119],
          [s * 63, 7, 121],
          [s * 55, -22, 114],
          [s * 80, -31, 107],
          [s * 89, -17, 104],
        ],
      );
      lock(
        [s * 118, 140, 78],
        [s * 110, 80, 118],
        [s * 61, 57, 118],
        [s * 70, -18, 124],
        7,
        forward,
      );
    }
    fringe = true;
    // Sweep away from an off-centre part. The gaps between ridges
    // trace blue arcs, leaving both pupils visible from the front.
    lock(
      [-33, 328, 8],
      [-114, 345, 97],
      [-109, 184, 116],
      [-181, 148, 76],
      47,
      [-0.5, 0.4, 1],
    );
    lock(
      [-27, 334, 21],
      [-85, 339, 142],
      [-58, 186, 147],
      [-146, 150, 114],
      45,
      forward,
    );
    lock(
      [-35, 348, 12],
      [-106, 322, 131],
      [-74, 172, 155],
      [-182, 163, 106],
      28,
      forward,
    );
    lock(
      [-42, 345, 27],
      [-99, 302, 134],
      [-67, 165, 174],
      [-173, 167, 126],
      9,
      forward,
    );
    lock(
      [-24, 341, 32],
      [-73, 302, 128],
      [-17, 185, 149],
      [-134, 153, 130],
      32,
      forward,
    );
    lock(
      [-26, 344, 23],
      [-73, 291, 144],
      [-27, 183, 169],
      [-108, 158, 136],
      7,
      forward,
    );
    lock(
      [-27, 330, 0],
      [74, 353, 47],
      [145, 243, 58],
      [178, 107, 61],
      57,
      [0.53, 0.37, 0.8],
    );
    lock(
      [-34, 341, 12],
      [32, 356, 148],
      [95, 182, 147],
      [186, 124, 63],
      52,
      forward,
    );
    lock(
      [-30, 334, 33],
      [-8, 344, 138],
      [84, 175, 148],
      [168, 152, 114],
      52,
      forward,
    );
    lock(
      [-30, 340, 27],
      [-49, 261, 150],
      [29, 173, 175],
      [141, 164, 119],
      42,
      forward,
    );
    lock(
      [-18, 345, 19],
      [-22, 303, 151],
      [-27, 215, 165],
      [94, 132, 113],
      16,
      forward,
      false,
      false,
      [
        [-12, 170, 150],
        [18, 125, 143],
        [62, 113, 126],
      ],
    );
    lock(
      [-20, 329, 36],
      [-39, 227, 184],
      [1, 88, 155],
      [90, 122, 116],
      4,
      forward,
    );
    lock(
      [-23, 346, 17],
      [17, 339, 175],
      [83, 161, 188],
      [189, 202, 112],
      36,
      forward,
      false,
      true,
    );
    lock(
      [-28, 349, 14],
      [59, 337, 136],
      [83, 200, 187],
      [168, 196, 122],
      10,
      forward,
    );
    lock(
      [-14, 337, 28],
      [47, 372, 102],
      [93, 282, 123],
      [115, 222, 125],
      7,
      forward,
      true,
    );
    // A single loop lifts off the crown, with a tapered reverse curl.
    lock(
      [-12, 340, 0],
      [-93, 375, -9],
      [-142, 433, 7],
      [-10, 433, 6],
      15,
      [0, 0, 1],
      false,
      false,
      [
        [-129, 480, 17],
        [-78, 502, 14],
        [-31, 480, 10],
      ],
    );
    // Fine flyaways trace the silver fringe in front of the thicker sections.
    lock(
      [-31, 344, 26],
      [-71, 308, 147],
      [-63, 190, 185],
      [-166, 170, 121],
      4,
      forward,
    );
    lock(
      [-28, 337, 44],
      [-44, 290, 163],
      [-33, 178, 162],
      [-125, 143, 117],
      5,
      forward,
    );
    lock(
      [-15, 340, 36],
      [4, 303, 179],
      [58, 130, 195],
      [156, 169, 127],
      6,
      forward,
    );
    lock(
      [-16, 339, 42],
      [23, 332, 168],
      [96, 183, 190],
      [190, 216, 108],
      4,
      forward,
    );
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("tailoring", new T.Int8BufferAttribute(strands, 4));
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute(
    "color",
    new T.BufferAttribute(new Uint16Array(colors), 3, true),
  );
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
