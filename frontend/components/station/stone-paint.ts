// A seamless 2 m patch cut from superposed strata. R is stone variation,
// G/B the two local slopes, A the aggregate and pinholes. Generated once
// per plaza and mip-filtered by the GPU at grazing incidence.
export const stoneSize = 256;
export function stonePixels() {
  const size = stoneSize;
  let seed = 32879;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const field = new Float32Array(size * size);
  for (const n of [4, 8, 16, 32, 64, 128]) {
    const lattice = Float32Array.from({ length: n * n }, () => rand() - 0.5);
    const amp = 0.56 * Math.pow(4 / n, 0.37);
    for (let row = 0; row < size; row++) {
      const y = (row * n) / size,
        lo = Math.floor(y),
        dy = y - lo,
        sy = dy * dy * (3 - 2 * dy);
      const a = lo * n,
        b = ((lo + 1) % n) * n;
      for (let col = 0; col < size; col++) {
        const x = (col * n) / size,
          i = Math.floor(x),
          j = (i + 1) % n,
          dx = x - i,
          sx = dx * dx * (3 - 2 * dx);
        const l = lattice[a + i] + sx * (lattice[a + j] - lattice[a + i]);
        const h = lattice[b + i] + sx * (lattice[b + j] - lattice[b + i]);
        field[col + row * size] += amp * (l + (h - l) * sy);
      }
    }
  }
  const data = new Uint8Array(field.length * 4);
  const channel = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
  for (let i = 0; i < field.length; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    const dx =
      field[y * size + ((x + 1) % size)] -
      field[y * size + ((x + size - 1) % size)];
    const dy =
      field[(i + size) % field.length] -
      field[(i + field.length - size) % field.length];
    data[4 * i] = channel(128 + 255 * field[i]);
    data[4 * i + 1] = channel(128 + 940 * dx);
    data[4 * i + 2] = channel(128 + 940 * dy);
    data[4 * i + 3] = rand() < 0.023 ? 12 : channel(139 + (rand() - 0.5) * 134);
  }
  return data;
}
