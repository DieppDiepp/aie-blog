import * as T from "three";
import { stitchBands } from "./stitch-bands";
import { surfaceNormals } from "./float-xyz";

// The short pleated lining covers the hips. The two long overskirts
// turn away from the knees and return on either side of the spine.
export function eveningSkirt() {
  const position: number[] = [],
    color: number[] = [],
    weights: number[] = [],
    index: number[] = [];
  const tint = new T.Color();
  const pearl = 0xe8ecff;
  function vertex(
    x: number,
    y: number,
    z: number,
    hex: number,
    light: number,
    u: number,
    v: number,
    front: number,
  ) {
    position.push(x, y, z);
    tint.setHex(hex).multiplyScalar(light);
    color.push(
      Math.round(tint.r * 65535),
      Math.round(tint.g * 65535),
      Math.round(tint.b * 65535),
    );
    weights.push(
      Math.round(u * 100),
      Math.round(v * 100),
      4,
      Math.round(front * 100),
    );
    return position.length / 3 - 1;
  }
  function stitch(k: number, n: number, reverse: boolean) {
    const j = k - n;
    if (reverse) index.push(j - 1, j, k - 1, j, k, k - 1);
    else index.push(j - 1, k - 1, j, j, k - 1, k);
  }
  const pleats = 32;
  const rows = [
    [0, 0x191734],
    [0.26, 0x424778],
    [0.44, 0xa4acd3],
    [0.51, pearl],
    [0.64, 0xf8faff],
    [0.66, 0x9ea5c8],
    [0.68, pearl],
    [0.8, 0xfefeff],
    [0.83, 0xadb6da],
    [0.86, pearl],
    [0.97, 0xf8f7ff],
    [1, 0x9baacc],
  ];
  for (const [i, [t, paint]] of rows.entries()) {
    for (let j = 0; j <= pleats; j++) {
      const a = (j * 2 * Math.PI) / pleats,
        x = Math.sin(a),
        z = Math.cos(a);
      const ridge = 0.5 + 0.5 * Math.cos(12 * a);
      const depth =
        (0.224 + 0.047 * (1 - z) + 0.062 * Math.max(0, 1 - Math.abs(x) * 2.5)) *
        t;
      const r = 0.051 * t + 0.009 * ridge * t;
      const k = vertex(
        x * (0.227 + r),
        -depth,
        z * (0.15 + r * 0.79) - 0.016 * t,
        paint,
        0.86 + 0.14 * ridge,
        x,
        depth * 1.86,
        z,
      );
      if (i && j) stitch(k, pleats + 1, false);
    }
  }
  // Negative lengths distinguish the painted panels from the lining.
  // The curve parameters double as UVs after the vertex motion is applied.
  const stops = [
    0, 0.1, 0.18, 0.245, 0.32, 0.41, 0.52, 0.64, 0.76, 0.86, 0.95, 1,
  ];
  const steps = 16;
  for (const s of [-1, 1]) {
    for (const [i, t] of stops.entries()) {
      // Cut the gold border in horizontal distance. An angle alone makes
      // the slit bulge at the thighs as the fabric fans out lower down.
      const width = 0.229 + 0.219 * t - 0.094 * Math.max(0, t - 0.32);
      const slit = (0.176 + 0.037 * t) * T.MathUtils.smoothstep(t, 0.025, 0.35);
      const open = Math.asin(slit / (width + 0.014 * t * Math.cos(t * 0.71)));
      // Keep the leading edge plumb as the slit opens. Give the back
      // its own gradual fall so the hem never curls under the knee.
      const front =
        0.167 + 0.022 * (T.MathUtils.smoothstep(t, 0, 0.28) + t);
      const back = 0.167 + 0.197 * t;
      const lip = Math.cos(open);
      const train = Math.cos(0.24 * t);
      for (let j = 0; j <= steps; j++) {
        const q = j / steps;
        const a = open + (Math.PI - open - 0.24 * t) * q;
        const x = Math.sin(a) * s,
          z = Math.cos(a);
        const fluting = Math.cos(6 * Math.PI * q + t * 0.71);
        const sweep =
          0.768 -
          0.065 * Math.sin(Math.PI * q) ** 2 -
          0.041 * Math.sin(3 * Math.PI * q);
        const y = t * sweep;
        const w =
          width + t * (0.014 * fluting + 0.026 * Math.sin(4 * Math.PI * q));
        const fall = T.MathUtils.lerp(-back, front, (z + train) / (lip + train));
        const fold = 0.012 * t * fluting * z;
        const k = vertex(
          x * w,
          -y,
          fall + fold,
          t < 0.13
            ? 0x191734
            : t < 0.24
              ? 0x6270a6
              : t < 0.72
                ? pearl
                : 0x6379bd,
          0.9 + 0.1 * fluting,
          0.01 + 0.99 * q,
          -t - 0.01,
          z,
        );
        if (i && j) stitch(k, steps + 1, s < 0);
      }
    }
    // Satin lining is visible through the long slit. Use a separate
    // winding so the solid arms and hair can still cull back faces.
    const patch = (steps + 1) * stops.length;
    const first = position.length / 3 - patch,
      start = index.length - steps * (stops.length - 1) * 6;
    for (let i = first; i < first + patch; i++) {
      const t = -weights[4 * i + 1] / 100 - 0.01;
      vertex(
        position[3 * i],
        position[3 * i + 1],
        position[3 * i + 2],
        t < 0.4 ? 0x171735 : 0x445593,
        0.8 + 0.18 * t,
        -weights[4 * i] / 100,
        weights[4 * i + 1] / 100,
        weights[4 * i + 3] / 100,
      );
    }
    const end = index.length;
    for (let j = start; j < end; j += 3)
      index.push(index[j] + patch, index[j + 2] + patch, index[j + 1] + patch);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new T.Uint16BufferAttribute(color, 3, true));
  geometry.setAttribute("tailoring", new T.Int8BufferAttribute(weights, 4));
  const indices = new Uint16Array(index);
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  surfaceNormals(geometry);
  stitchBands(indices, pleats, rows.length - 1);
  // Each panel and its reverse lining occupy separate grids.
  const panelSize = 6 * steps * (stops.length - 1);
  for (
    let start = 6 * pleats * (rows.length - 1);
    start < indices.length;
    start += panelSize
  )
    stitchBands(indices, steps, stops.length - 1, start);
  return geometry;
}
