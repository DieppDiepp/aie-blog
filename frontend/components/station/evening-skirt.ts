import * as T from "three";

// The pressure of each knee travels through both layers via the same
// tailoring weights. The long petals live to either side of the stride.
export function eveningSkirt() {
  const position: number[] = [],
    color: number[] = [],
    indices: number[] = [],
    weights: number[] = [];
  const ink = new T.Color();
  const gold = 0xe4b365,
    pearl = 0xf9fcff,
    night = 0x18173f,
    ice = 0x9fe9ff;
  const tau = 2 * Math.PI;
  function vertex(
    a: number,
    t: number,
    hex: number,
    outer = false,
    offset = 0,
  ) {
    const x = Math.sin(a),
      z = Math.cos(a);
    const back = (1 - z) * 0.5;
    const wave = 0.5 + 0.5 * Math.cos(8 * a - 0.36);
    const lobe = Math.pow(0.5 - 0.5 * Math.cos(6 * a + 0.39 * x), 1.6);
    // The high front leaves the knees free. Let the train fall farther
    // down on one side, with shallow pleats rolling towards the back.
    const length = outer
      ? 0.263 + 0.29 * back + 0.148 * lobe + 0.038 * x
      : 0.381 + 0.176 * back + 0.038 * wave;
    const drop = t * length;
    const ridge = Math.cos(12 * a + 0.45 * t - 0.34);
    const flute = (0.02 * ridge + 0.008 * Math.sin(6 * a)) * drop * 2;
    const radius =
      drop * (0.625 - 0.143 * drop) +
      flute +
      (outer ? 0.022 + 0.054 * t : 0.006) +
      offset;
    position.push(
      x * (0.219 + radius),
      -drop,
      z * (0.151 + 0.86 * radius) - drop * (0.034 + 0.098 * back),
    );
    ink.setHex(hex).multiplyScalar(0.88 + 0.12 * ridge);
    color.push(
      Math.round(ink.r * 65535),
      Math.round(ink.g * 65535),
      Math.round(ink.b * 65535),
    );
    weights.push(
      Math.round(x * 100),
      Math.min(100, Math.round(drop * 180)),
      4,
      Math.round(z * 100),
    );
    return position.length / 3 - 1;
  }
  // A continuous midnight skirt shades to glacial blue at its silk edge.
  const rows = [
    [0, night],
    [0.21, 0x242556],
    [0.51, 0x31377e],
    [0.71, 0x405dac],
    [0.83, 0x6da6e7],
    [0.9, 0x6894d7],
    [0.913, gold],
    [0.924, 0xffedd5],
    [0.981, ice],
    [1, 0x5389bd],
  ];
  const segments = 80;
  for (const [row, [t, hex]] of rows.entries()) {
    for (let i = 0; i < segments; i++) {
      const b = vertex((i * tau) / segments, t, hex);
      if (!row) continue;
      const next = row * segments + ((i + 1) % segments);
      indices.push(b - segments, b, next - segments, next - segments, b, next);
    }
  }
  // Two open panels with a narrow champagne selvedge. Their curved
  // leading edges frame the constellation rather than crossing the legs.
  const top = [
    [0, 0xb3c6e4],
    [0.17, pearl],
    [0.41, 0xf4f6ff],
    [0.62, 0xd3ecfd],
    [0.76, 0x91d7f9],
    [0.815, 0x5e91d8],
    [0.837, 0xcdfaff],
    [0.904, pearl],
    [0.944, gold],
    [0.966, 0xffedb5],
    [1, 0x5287bb],
  ];
  const steps = 44;
  for (const side of [-1, 1]) {
    for (const [row, [t, hex]] of top.entries()) {
      const open = 0.39 + 0.17 * t + 0.31 * t * t;
      const slit = 0.21 + 0.31 * t;
      for (let j = 0; j <= steps; j++) {
        const r = Math.min(j, steps - j);
        const q =
          r <= 2 ? r * 0.006 : 0.012 + ((r - 2) * 0.488) / (steps / 2 - 2);
        const a =
          side * (open + (Math.PI - open - slit) * (j < steps / 2 ? q : 1 - q));
        const tint =
          r === 0 ? 0x9d6d43 : r === 1 ? 0xffdf92 : r === 2 ? pearl : hex;
        const b = vertex(a, t, tint, true);
        if (!row || !j) continue;
        const c = b - steps - 1;
        if (side > 0) indices.push(c - 1, b - 1, c, c, b - 1, b);
        else indices.push(c - 1, c, b - 1, c, b, b - 1);
      }
    }
  }
  // Gilt drops follow the same fabric and share its knee deformation.
  // Two catches on each facet create a blue highlight when seen edge-on.
  function drop(a: number, t: number, size: number) {
    const middle = vertex(a, t, ice, true, 0.011);
    const outline = [
      [0, 0.16],
      [0.038, 0.044],
      [0.055, -0.024],
      [0.032, -0.055],
      [0, -0.142],
      [-0.032, -0.055],
      [-0.055, -0.024],
      [-0.038, 0.044],
    ];
    for (const k of [0.72, 1]) {
      for (const [i, [u, v]] of outline.entries()) {
        const c =
          k === 1
            ? i % 2
              ? 0xc08848
              : 0xffecae
            : i === 0
              ? 0x244b91
              : i % 3 === 0
                ? 0x3778b5
                : 0x76c7ed;
        vertex(
          a + u * size * k,
          t + v * size * k,
          c,
          true,
          k === 1 ? 0.005 : 0.008,
        );
      }
    }
    for (let i = 0; i < 8; i++) {
      const j = middle + i + 1,
        k = middle + 1 + ((i + 1) % 8);
      indices.push(middle, j, k, j, j + 8, k, j + 8, k + 8, k);
    }
  }
  for (const side of [-1, 1]) {
    for (const a of [0.86, 1.52, 2.47]) {
      drop(a * side, 0.564, 1);
      drop(a * side, 0.323, 0.37);
    }
  }
  // Four-point water stars, part of the same mesh as the lining. The
  // lifted centre catches the light while the narrow tips follow the fold.
  function star(a: number, t: number, r: number, large: boolean) {
    const c = vertex(a, t, pearl, false, 0.008);
    const n = large ? 8 : 4;
    for (let i = 0; i < n; i++) {
      const dir = (tau * i) / n;
      const k = (large && i % 2 ? 0.3 : 1) * r;
      vertex(
        a + k * Math.sin(dir) * 0.76,
        t + k * Math.cos(dir),
        i % 2 ? 0x89d7ff : i === 0 ? 0xffe3ad : pearl,
        false,
        0.005,
      );
    }
    for (let j = 0; j < n; j++)
      indices.push(c, c + 1 + j, c + 1 + ((j + 1) % n));
  }
  for (const a of [0, Math.PI]) {
    star(a, 0.29, 0.116, true);
    star(a, 0.49, 0.039, false);
    star(a, 0.14, 0.027, false);
    for (let i = 1; i <= 28; i++) {
      const t = 0.14 + 0.69 * ((i * 0.754877666) % 1);
      const u = ((i * 0.56984029) % 1) - 0.5;
      const width = a === 0 ? 0.69 + 0.6 * t : 0.38 + 0.21 * t;
      if (Math.abs(u * width) < 0.083 && t < 0.58) continue;
      star(
        a + u * width,
        t,
        i % 8 === 0 ? 0.047 : 0.011 + 0.009 * Math.sin(i * 7) ** 2,
        i % 8 === 0,
      );
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new T.Uint16BufferAttribute(color, 3, true));
  geometry.setAttribute("tailoring", new T.Int8BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
