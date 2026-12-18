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
  const ink = new T.Color(0x7885b7),
    base = new T.Color(0xe3ecff),
    glint = new T.Color(0xffffff);
  const blue = new T.Color(0x4174ca),
    deep = new T.Color(0x263c83),
    aqua = new T.Color(0x65dfff);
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
  function lock(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    r: number,
    out: Point,
    azure = false,
    striped = false,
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
      : r <= 22
        ? wisp
        : section;
    const sides = ring.length;
    const curve = new T.CubicBezierCurve3(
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
      striped || d[1] > 400 || (!tail && a[1] > 300 && d[1] > 140 && r > 42);
    const split = full ? stops.length - 1 : !tail && a[1] > 300 ? 3 : 0;
    for (let row = 0; row < stops.length + split; row++) {
      const j = row < split * 2 ? row / 2 : row - split,
        left = Math.floor(j),
        right = Math.min(left + 1, stops.length - 1);
      const first = pos.length / 3;
      const t = T.MathUtils.lerp(stops[left], stops[right], j - left);
      curve.getPoint(t, p);
      curve.getTangent(t, tan);
      lateral.crossVectors(tan, front).normalize();
      normal.crossVectors(lateral, tan);
      const width = r * T.MathUtils.lerp(taper[left], taper[right], j - left);
      for (let k = 0; k < sides; k++) {
        const [x, y] = ring[k];
        v.copy(p)
          .addScaledVector(lateral, width * x)
          .addScaledVector(normal, width * (tail ? 0.55 : 0.43) * y);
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
          .copy(azure ? deep : ink)
          .lerp(
            azure ? blue : base,
            (k === sides - 1 ? 0.5 : 0.19) +
              0.735 * Math.max(0, y) +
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
            turn * (0.45 + 0.33 * Math.max(0, y)),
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
    // shoulders so the diagonal sword and the waist clasp read in motion.
    for (const s of [-1, 1]) {
      const back: Point = [s * 0.27, 0.06, -1];
      lock(
        [s * 48, 55, -13],
        [s * 167, -81, -82],
        [s * 136, -681, -150],
        [s * 363, -982, -152],
        86,
        back,
      );
      lock(
        [s * 84, 32, 23],
        [s * 215, -94, -104],
        [s * 185, -633, -177],
        [s * 394, -873, -178],
        60,
        back,
      );
      lock(
        [s * 36, 27, -19],
        [s * 86, -184, -132],
        [s * 84, -754, -173],
        [s * 264, -965, -246],
        52,
        back,
      );
      lock(
        [s * 89, 30, 21],
        [s * 231, -167, -56],
        [s * 169, -621, -159],
        [s * 386, -789, -73],
        29,
        [s * 0.88, 0.06, 0.48],
      );
      lock(
        [s * 30, 14, -6],
        [s * 217, -71, -154],
        [s * 114, -751, -210],
        [s * 283, -837, -229],
        16,
        back,
        true,
      );
      lock(
        [s * 40, 34, -29],
        [s * 61, -192, -87],
        [s * 143, -605, -260],
        [s * 163, -742, -196],
        14,
        back,
      );
      lock(
        [s * 120, 0, 44],
        [s * 183, -245, -76],
        [s * 281, -816, -98],
        [s * 430, -828, -101],
        8,
        [s, 0.06, -0.42],
      );
      // These fine outer locks turn inward again just above the train.
      lock(
        [s * 101, 18, -12],
        [s * 128, -267, -156],
        [s * 418, -742, -245],
        [s * 313, -901, -226],
        17,
        back,
      );
      lock(
        [s * 82, 25, -32],
        [s * 282, -216, -128],
        [s * 121, -563, -261],
        [s * 328, -940, -202],
        12,
        back,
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
        [s * 24, 341, -18],
        [s * 162, 331, 8],
        [s * 166, 166, 48],
        [s * 177, 106, 75],
        46,
        outer,
      );
      lock(
        [s * 145, 219, 31],
        [s * 207, 119, 46],
        [s * 101, 128, 108],
        [s * 134, 4, 83],
        34,
        outer,
        true,
      );
      lock(
        [s * 133, 184, 64],
        [s * 170, 119, 77],
        [s * 99, 152, 133],
        [s * 131, 51, 100],
        23,
        [s * 0.61, 0, 1],
      );
      lock(
        [s * 137, 136, 78],
        [s * 157, 86, 116],
        [s * 106, 61, 128],
        [s * 151, 45, 93],
        11,
        forward,
      );
      // Paired curled sidelocks resting against the high collar.
      lock(
        [s * 126, 148, 53],
        [s * 91, 41, 122],
        [s * 50, -25, 101],
        [s * 96, -32, 111],
        23,
        [s * 0.15, 0, 1],
      );
      lock(
        [s * 96, 59, 101],
        [s * 100, 1, 131],
        [s * 69, -66, 119],
        [s * 32, -32, 124],
        18,
        forward,
      );
      lock(
        [s * 119, 119, 74],
        [s * 89, -9, 128],
        [s * 63, -32, 108],
        [s * 108, -19, 115],
        7,
        forward,
      );
    }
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
      [-63, 261, 147],
      [42, 201, 179],
      [129, 151, 111],
      42,
      forward,
    );
    lock(
      [-31, 345, 21],
      [-52, 265, 147],
      [-6, 164, 171],
      [55, 146, 145],
      26,
      forward,
    );
    lock(
      [-29, 326, 50],
      [-36, 255, 165],
      [20, 156, 172],
      [52, 146, 139],
      7,
      forward,
    );
    lock(
      [-23, 346, 17],
      [17, 339, 175],
      [93, 178, 188],
      [194, 215, 112],
      36,
      forward,
      false,
      true,
    );
    lock(
      [-28, 349, 14],
      [59, 337, 136],
      [83, 200, 187],
      [183, 224, 122],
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
      [-27, 345, 0],
      [-117, 370, -17],
      [-159, 464, 7],
      [-55, 481, 16],
      10,
      [0, 0, 1],
    );
    lock(
      [-97, 466, 12],
      [-31, 518, 17],
      [58, 467, 10],
      [4, 441, 6],
      7,
      [0, 0, 1],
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
