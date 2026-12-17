import * as T from "three";

// The overskirt and the midnight lining share one draw and one waist.
// Each hem follows its own scallop, with contrasting woven borders.
export function eveningSkirt() {
  const position: number[] = [],
    color: number[] = [],
    indices: number[] = [],
    weights: number[] = [];
  const ink = new T.Color();
  const segments = 96;
  const night = 0x20254e,
    sea = 0x206078,
    pearl = 0xfff9ee,
    gold = 0xfad287;
  function layer(upper: boolean, rows: number[][]) {
    const base = position.length / 3;
    for (const [row, [t, hex]] of rows.entries()) {
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * 2 * Math.PI;
        const x = Math.sin(a),
          z = Math.cos(a);
        const scallop = 0.5 + 0.5 * Math.cos(8 * a);
        const ridge = Math.cos(16 * a + 0.45 * t);
        const length = upper
          ? 0.174 + 0.079 * scallop + 0.102 * (1 - z)
          : 0.342 + 0.038 * scallop + 0.065 * (1 - z);
        const drop = t * length;
        const fold = (upper ? 0.015 : 0.021) * ridge * t;
        const radius = drop * 0.68 + fold + (upper ? 0.017 + 0.031 * t : 0.009);
        const h = 0.018 * Math.cos(8 * a) * t * t;
        position.push(
          x * (0.22 + radius),
          -drop + h,
          z * (0.154 + radius * 0.75) - drop * 0.09,
        );
        ink
          .setHex(hex)
          .multiplyScalar(0.81 + 0.13 * ridge + 0.055 * Math.cos(8 * a));
        color.push(
          Math.round(ink.r * 65535),
          Math.round(ink.g * 65535),
          Math.round(ink.b * 65535),
        );
        weights.push(
          Math.round(x * 100),
          Math.round(drop * 180),
          4,
          Math.round(z * 100),
        );
        if (!row) continue;
        const b = base + row * segments + i,
          next = base + row * segments + ((i + 1) % segments);
        indices.push(
          b - segments,
          b,
          next - segments,
          next - segments,
          b,
          next,
        );
      }
    }
  }
  layer(false, [
    [0, night],
    [0.34, night],
    [0.71, 0x383b78],
    [0.79, sea],
    [0.8, gold],
    [0.814, gold],
    [0.825, night],
    [0.94, night],
    [0.95, 0x80dcd8],
    [0.968, pearl],
    [1, 0xb3c8e4],
  ]);
  layer(true, [
    [0, 0x949fcb],
    [0.19, pearl],
    [0.49, pearl],
    [0.72, 0xd6e9f9],
    [0.84, 0x8abbae],
    [0.86, pearl],
    [0.91, pearl],
    [0.94, gold],
    [0.976, gold],
    [1, 0x774f47],
  ]);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new T.Uint16BufferAttribute(color, 3, true));
  geometry.setAttribute("tailoring", new T.Int8BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
