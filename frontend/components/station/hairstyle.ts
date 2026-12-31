import * as T from "three";
import { surfaceNormals } from "./float-xyz";

type Point = [number, number, number];
const section = [
  [-1, 0],
  [-0.78, 0.65],
  [-0.21, 1],
  [0.61, 0.72],
  [1, 0],
  [0, -0.89],
];
// A narrow section keeps the nape light through the tighter bends.
const napeSection = [
  section[0],
  [-0.61, 0.74],
  [0.09, 1],
  section[4],
  section[5],
];
// Sample either side of the high curvature turn into the temples.
// The points below the clasp keep their original phase and taper.
const napeStops = [
  0, 0.1, 0.202, 0.302, 0.37, 0.44, 0.524, 0.638, 0.748, 0.88, 1,
];
const napeTaper = [
  0.28, 0.58, 0.82, 0.95, 0.99, 1, 0.97, 0.88, 0.67, 0.32, 0.008,
];
// Radius, height and turn at the tip, then radius and height just above it.
const napeEnds = [
  [154, 51, -0.068, 152, 108],
  [231, 1, 0.058, 196, 71],
  [160, 48, -0.12, 152, 93],
  [187, 88, 0.21, 156, 123],
  [160, 64, -0.094, 152, 108],
];
const wisp = [section[0], section[2], section[4], section[5]];
const stops = [0, 0.17, 0.34, 0.5, 0.555, 0.695, 0.82, 0.922, 1];
const taper = [0.16, 0.74, 1, 0.96, 0.94, 0.705, 0.444, 0.183, 0.008];

// Shape the locks together in head space before computing normals.
// Shorten only the hair above the brow, carrying the free curl down
// with the part. Leave the loose ends and the pins on the nape in place.
function shapeCrown(v: T.Vector3) {
  if (v.y <= 170) return;
  const side =
    T.MathUtils.smoothstep(v.y, 170, 227) *
    (1 - T.MathUtils.smoothstep(v.y, 232, 344));
  const free = T.MathUtils.smoothstep(v.z, -160, -65);
  const crown =
    T.MathUtils.smoothstep(v.y, 230, 354) *
    (1 - T.MathUtils.smoothstep(v.y, 356, 455)) *
    free;
  const radiusSq = v.x * v.x + v.z * v.z;
  v.x *= 1 + 0.048 * side + 0.055 * crown;
  if (v.z > 0) v.z *= 1 + 0.023 * side + 0.05 * crown;
  v.y += crown * (34 - 0.00112 * radiusSq);
  v.y -= 35 * free * T.MathUtils.smoothstep(v.y, 172, 388);
}

// A closed, tapered cross section swept down each lock. Curves use local
// millimetres. The highlight band follows the bend rather than the camera.
export function hairstyle(tie?: T.Group) {
  const tail = !!tie;
  const ink = new T.Color(0x6676a8),
    base = new T.Color(0xf5f9ff),
    glint = new T.Color(0xffffff);
  const blue = new T.Color(0x89ccfc),
    deep = new T.Color(0x263c83),
    ice = new T.Color(0x648ecf),
    aqua = new T.Color(0x74bffd);
  const strands: number[] = [];
  const pos: number[] = [],
    strips: number[][] = [],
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
    style: "silver" | "azure" | "stripe" | "nape" = "silver",
    turns: Point[] = [],
  ) {
    // Lay the outer fringe down first for early depth rejection in
    // portraits. Each lock keeps its winding, vertex order and wind phase.
    const indices: number[] = [];
    if (fringe) strips.unshift(indices);
    else strips.push(indices);
    const nape = style === "nape",
      striped = style === "stripe",
      azure = style === "azure";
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
      : nape
        ? napeSection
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
      (!tail &&
        a[1] > 300 &&
        r > 42 &&
        (fringe ? front.z > 0.85 : d[1] > 150));
    const split = full
      ? stops.length - 1
      : !tail && a[1] > 300 && out[2] >= 0
        ? 3
        : 0;
    const curl = turns.length > 0 && !tail;
    // Resolve the bend under the eye independently of the cap's taper.
    // Both curves retain the same root and tip wind weights.
    const curlSteps = fringe && d[1] < 300 ? 16 : 20;
    const segments = nape
      ? napeTaper.length - 1
      : curl
        ? curlSteps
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
      const t = nape
        ? napeStops[row]
        : turns.length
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
      if (nape) {
        // Keep the width across the crown as the tips turn outwards.
        lateral.set(-front.z, 0, front.x);
        normal.crossVectors(lateral, tan).normalize();
        lateral.crossVectors(tan, normal);
      } else {
        lateral.crossVectors(tan, front).normalize();
        normal.crossVectors(lateral, tan);
      }
      const width =
        r *
        (nape
          ? napeTaper[row]
          : curl
            ? Math.sin(t * Math.PI) ** 0.78 *
              (1 - 0.61 * T.MathUtils.smoothstep(t, 0.59, 0.94))
            : T.MathUtils.lerp(taper[left], taper[right], j - left));
      for (let k = 0; k < sides; k++) {
        const [x, y] = ring[k];
        v.copy(p)
          .addScaledVector(lateral, width * x)
          .addScaledVector(
            normal,
            width * (tail ? 0.28 : nape ? 0.31 : curl ? 0.19 : 0.36) * y,
          );
        if (!tail) shapeCrown(v);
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
        if (nape) {
          // A cool half-tone below the silver crown turns into the
          // blue underpainting at the nape.
          paint.r *= 0.765;
          paint.g *= 0.82;
          paint.b *= 0.96;
          paint.lerp(
            ice,
            (0.57 + 0.16 * offset) * T.MathUtils.smoothstep(t, 0.36, 0.96),
          );
        }
        if (tail) {
          // The short locks cast a cool, soft shadow over the ties.
          const tie = T.MathUtils.smoothstep(t, 0.09, 0.31);
          if (azure) paint.lerp(base, 0.42 * (1 - tie));
          paint.lerp(ink, 0.31 * (1 - tie));
          const turn = T.MathUtils.smoothstep(t, 0.16, 0.99);
          paint.lerp(
            azure ? blue : aqua,
            turn * (0.58 + 0.32 * Math.max(0, y)),
          );
        }
        // The tied locks use the bow pivot. Paint the occlusion in
        // head space, so both layers meet at the same fold.
        if (nape || (tail && t < 0.45)) {
          const x = Math.abs(
            tie ? tie.position.x * 1000 + v.x * tie.scale.x : v.x,
          );
          const h = tie ? tie.position.y * 1000 + v.y * tie.scale.y : v.y;
          const wing =
            1 -
            T.MathUtils.smoothstep(
              Math.abs(h - 116) - Math.min(59, 0.4 * x),
              6,
              84,
            );
          const veil = nape
            ? (1 - T.MathUtils.smoothstep(x, 0, 44)) *
              T.MathUtils.smoothstep(h, 110, 200) *
              (1 - T.MathUtils.smoothstep(h, 277, 333))
            : (1 - T.MathUtils.smoothstep(x, 36, 148)) *
              T.MathUtils.smoothstep(h, -340, -97);
          const back = nape
            ? T.MathUtils.smoothstep(-v.z, 65, 128)
            : 1 - T.MathUtils.smoothstep(x, 130, 192);
          const shade = back * Math.max(0.72 * wing, 0.59 * veil);
          paint.r *= 1 - 0.99 * shade;
          paint.g *= 1 - 0.86 * shade;
          paint.b *= 1 - 0.45 * shade;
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
        "silver",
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
        "silver",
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
        [s * 130, -146, -139],
        [s * 260, -736, -261],
        [s * 179, -874, -209],
        18,
        back,
        "azure",
      );
      lock(
        [s * 40, 34, -16],
        [s * 105, -372, -89],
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
      id = s < 0 ? 0 : 12;
      // The nape fans out from the silver part. Turn adjacent ends
      // in opposite directions so they nest over the two long ribbons.
      for (const [j, end] of napeEnds.entries()) {
        const [radius, height, angle, bend, level] = end;
        const a = (j + 0.5) * 0.31,
          wave = j % 2 ? 1 : -1;
        const arc = (r: number, y: number, offset: number): Point => [
          s * r * Math.sin(a + offset),
          y,
          -r * Math.cos(a + offset) - 12,
        ];
        lock(
          [-6, 354, 6],
          arc(91, 335, 0.056),
          arc(147, 265, 0.079),
          arc(radius, height, angle),
          46,
          [s * Math.sin(a), 0.27, -Math.cos(a)],
          "nape",
          [
            arc(156 + wave * 4, 177, 0.048 * wave + 0.006),
            arc(bend, level, 0.036 * wave - 0.04),
          ],
        );
      }
      const outer: Point = [s * 0.92, 0.12, 0.32];
      lock(
        [s * 24, 342, -4],
        [s * 156, 339, 43],
        [s * 139, 201, 82],
        [s * 196, 195, 68],
        47,
        outer,
      );
      lock(
        [s * 84, 286, 78],
        [s * 135, 194, 89],
        [s * 164, 111, 70],
        [s * 123, 57, 100],
        30,
        outer,
        "silver",
        [[s * 156, 76, 92]],
      );
      lock(
        [s * 128, 219, 31],
        [s * 159, 121, 51],
        [s * 117, 90, 102],
        [s * 134, 9, 84],
        35,
        outer,
        "azure",
      );
      lock(
        [s * 113, 181, 73],
        [s * 124, 111, 89],
        [s * 151, 74, 92],
        [s * 185, 53, 89],
        10,
        forward,
        "silver",
        [[s * 157, 49, 87]],
      );
      lock(
        [s * 124, 192, 56],
        [s * 136, 132, 92],
        [s * 107, 102, 108],
        [s * 72, 111, 119],
        8,
        forward,
        "silver",
        [[s * 84, 99, 117]],
      );
    }
    // Keep independent wind phases for the crown, sides and fringe.
    id = 24;
    fringe = true;
    // Sweep away from an off-centre part. The gaps between ridges
    // trace blue arcs, leaving both pupils visible from the front.
    lock(
      [-33, 328, 8],
      [-114, 345, 97],
      [-108, 148, 122],
      [-174, 108, 83],
      47,
      [-0.5, 0.4, 1],
    );
    lock(
      [-27, 334, 21],
      [-85, 339, 142],
      [-74, 160, 151],
      [-148, 119, 115],
      45,
      forward,
    );
    lock(
      [-35, 348, 12],
      [-106, 322, 131],
      [-80, 126, 161],
      [-174, 136, 108],
      28,
      forward,
    );
    lock(
      [-42, 345, 27],
      [-99, 302, 134],
      [-72, 122, 173],
      [-165, 140, 122],
      9,
      forward,
    );
    lock(
      [-24, 341, 32],
      [-61, 307, 130],
      [-27, 151, 153],
      [-136, 132, 127],
      32,
      forward,
    );
    lock(
      [-26, 344, 23],
      [-73, 291, 144],
      [-32, 147, 165],
      [-118, 131, 135],
      7,
      forward,
    );
    lock(
      [-27, 330, 0],
      [74, 353, 47],
      [137, 215, 64],
      [176, 87, 69],
      57,
      [0.53, 0.37, 0.8],
    );
    lock(
      [-34, 341, 12],
      [32, 356, 148],
      [99, 154, 149],
      [179, 91, 74],
      52,
      forward,
    );
    lock(
      [-30, 334, 33],
      [-8, 344, 138],
      [102, 147, 147],
      [171, 100, 108],
      52,
      forward,
    );
    lock(
      [-30, 340, 27],
      [-30, 252, 156],
      [39, 166, 167],
      [139, 137, 113],
      42,
      forward,
    );
    lock(
      [-18, 345, 19],
      [-22, 303, 151],
      [-26, 224, 170],
      [84, 100, 147],
      19,
      forward,
      "silver",
      [
        [-17, 174, 163],
        [3, 136, 156],
        [43, 110, 156],
      ],
    );
    lock(
      [-20, 329, 36],
      [-42, 213, 184],
      [-6, 107, 167],
      [76, 101, 146],
      4,
      forward,
    );
    lock(
      [-23, 346, 17],
      [17, 339, 175],
      [73, 153, 186],
      [189, 184, 112],
      36,
      forward,
      "stripe",
    );
    lock(
      [-28, 349, 14],
      [59, 337, 136],
      [86, 170, 187],
      [172, 173, 122],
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
      "azure",
    );
    // A single loop lifts off the crown, with a tapered reverse curl.
    lock(
      [-12, 340, 0],
      [-93, 375, -9],
      [-142, 433, 7],
      [-10, 433, 6],
      15,
      [0, 0, 1],
      "silver",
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
      [-67, 145, 175],
      [-168, 137, 120],
      4,
      forward,
    );
    lock(
      [-28, 337, 44],
      [-44, 290, 163],
      [-41, 153, 162],
      [-137, 116, 113],
      5,
      forward,
    );
    lock(
      [-15, 340, 36],
      [4, 303, 179],
      [66, 129, 175],
      [147, 128, 119],
      6,
      forward,
    );
    lock(
      [-16, 339, 42],
      [23, 332, 168],
      [96, 157, 187],
      [190, 193, 108],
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
  const index = new Uint16Array(
    strips.reduce((n, strip) => n + strip.length, 0),
  );
  let at = 0;
  for (const strip of strips) {
    index.set(strip, at);
    at += strip.length;
  }
  geo.setIndex(new T.BufferAttribute(index, 1));
  surfaceNormals(geo);
  return geo;
}
