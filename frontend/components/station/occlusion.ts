export type Surface = {
  position: Float32Array;
  index?: Uint16Array | Uint32Array;
  // A sheet without normals blocks light but receives no tint.
  normal?: Int16Array | Float32Array;
};

// Local, short-range occlusion for the permanent metalwork. A quarter-metre
// cell is enough to pick up the underside of a deck and the gaps under
// eaves. No lightmaps are uploaded and moving objects never enter this grid.
const half = 72,
  row = 8 * half,
  slice = row * row;
export function bakeOcclusion(surfaces: Surface[]) {
  // One occupancy bit per cell. The quarter-metre grid covers all four
  // pavilions with 2.53 MiB of temporary bits, independent of the far sky.
  const field = new Uint32Array((slice * 64) / 32);
  function occupied(cell: number) {
    return (field[cell >>> 5] >>> (cell & 31)) & 1;
  }
  function stamp(x: number, y: number, z: number) {
    const u = Math.floor(x * 4) + row / 2,
      v = Math.floor(z * 4) + row / 2,
      h = Math.floor(y * 4) + 4;
    if (u >= 0 && u < row && v >= 0 && v < row && h >= 0 && h < 64) {
      const cell = u + v * row + h * slice;
      field[cell >>> 5] |= 1 << (cell & 31);
    }
  }
  function face(p: Float32Array, a: number, b: number, c: number) {
    const x = p[a],
      y = p[a + 1],
      z = p[a + 2];
    // Cull only faces wholly beyond a grid plane. A long girder can
    // still cross the field when none of its vertices land inside.
    if (
      (y < -1 && p[b + 1] < -1 && p[c + 1] < -1) ||
      (y >= 15 && p[b + 1] >= 15 && p[c + 1] >= 15) ||
      (x < -half && p[b] < -half && p[c] < -half) ||
      (x >= half && p[b] >= half && p[c] >= half) ||
      (z < -half && p[b + 2] < -half && p[c + 2] < -half) ||
      (z >= half && p[b + 2] >= half && p[c + 2] >= half)
    )
      return;
    const abx = p[b] - x,
      aby = p[b + 1] - y,
      abz = p[b + 2] - z;
    const acx = p[c] - x,
      acy = p[c + 1] - y,
      acz = p[c + 2] - z;
    const length = Math.max(
      Math.abs(abx),
      Math.abs(aby),
      Math.abs(abz),
      Math.abs(acx),
      Math.abs(acy),
      Math.abs(acz),
    );
    if (length < 0.23) return;
    const n = Math.min(22, Math.ceil(length * 5));
    // All three corners are stamped once in the vertex pass.
    for (let i = 0; i < n; i++) {
      const end = i === 0 ? n - 1 : n - i;
      for (let j = i === 0 ? 1 : 0; j <= end; j++) {
        stamp(
          x + (abx * i + acx * j) / n,
          y + (aby * i + acy * j) / n,
          z + (abz * i + acz * j) / n,
        );
      }
    }
  }
  function block({ position: p, index }: Surface) {
    for (let i = 0; i < p.length; i += 3) stamp(p[i], p[i + 1], p[i + 2]);
    if (index) {
      for (let i = 0; i < index.length; i += 3)
        face(p, index[i] * 3, index[i + 1] * 3, index[i + 2] * 3);
    } else {
      for (let i = 0; i < p.length; i += 9) face(p, i, i + 3, i + 6);
    }
  }
  function density(x: number, y: number, z: number) {
    const u = Math.floor(x * 4) + row / 2,
      v = Math.floor(z * 4) + row / 2,
      h = Math.floor(y * 4) + 4;
    if (u < 1 || u >= row - 1 || v < 1 || v >= row - 1 || h < 1 || h >= 63)
      return 0;
    const k = u + v * row + h * slice;
    return (
      (occupied(k) * 2 +
        occupied(k - 1) +
        occupied(k + 1) +
        occupied(k - row) +
        occupied(k + row) +
        occupied(k - slice) +
        occupied(k + slice)) *
      0.125
    );
  }
  function tintSurface(p: Float32Array, n: NonNullable<Surface["normal"]>) {
    const tint = new Uint8Array(p.length);
    const divisor = n instanceof Int16Array ? 32767 : 1;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2];
      const nx = Math.max(-1, n[i] / divisor),
        ny = Math.max(-1, n[i + 1] / divisor),
        nz = Math.max(-1, n[i + 2] / divisor);
      const near = density(x + 0.39 * nx, y + 0.39 * ny, z + 0.39 * nz);
      const far = density(x + 0.83 * nx, y + 0.83 * ny, z + 0.83 * nz);
      const cover = density(x + 0.32 * nx, y + 0.64 + 0.32 * ny, z + 0.32 * nz);
      const occlusion = Math.min(
        0.65,
        0.47 * near +
          0.28 * far +
          0.25 * cover +
          0.24 * Math.max(0, 1 - y * 2.2) +
          0.14 * Math.max(0, -ny),
      );
      tint[i] = Math.round(255 * (1 - occlusion));
      tint[i + 1] = Math.round(255 * (1 - 0.91 * occlusion));
      tint[i + 2] = Math.round(255 * (1 - 0.72 * occlusion));
    }
    return tint;
  }
  for (const surface of surfaces) block(surface);
  const colors: Uint8Array[] = [];
  for (const { position, normal } of surfaces) {
    if (normal) colors.push(tintSurface(position, normal));
  }
  return colors;
}
