export const barkSize = 256;
// A repeatable patch of ridged bark. Long fibres follow the branch UVs,
// while the small cross-grain cracks break up continuous bands. One map
// supplies both albedo and relief for the whole grove.
export function barkPixels() {
  const size = barkSize;
  const field = new Float32Array(size * size);
  let seed = 7931;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const lattice = new Float32Array(256 * 256);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand() - 0.5;
  function noise(u: number, v: number, w: number, h: number) {
    const x = u * w,
      y = v * h,
      ix = Math.floor(x),
      iy = Math.floor(y);
    const a = ix & (w - 1),
      b = (ix + 1) & (w - 1),
      l = (iy & (h - 1)) * 256,
      k = ((iy + 1) & (h - 1)) * 256;
    const dx = x - ix,
      dy = y - iy;
    const t = dx * dx * (3 - 2 * dx),
      s = dy * dy * (3 - 2 * dy);
    const low = lattice[l + a] + t * (lattice[l + b] - lattice[l + a]);
    const high = lattice[k + a] + t * (lattice[k + b] - lattice[k + a]);
    return low + (high - low) * s;
  }
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = i / size,
        y = j / size;
      const u =
        x +
        0.072 * noise(x, y, 4, 4) +
        0.017 * noise(x, y, 16, 16) +
        0.008 * noise(x, y, 64, 64);
      const v = y + 0.062 * noise(x, y, 8, 4);
      const ridge =
        noise(u, v, 16, 4) +
        0.42 * noise(u, v, 32, 8) +
        0.21 * noise(u, v, 64, 32);
      const split = Math.max(0, 1 - Math.abs(ridge) * 13);
      const chip = noise(u, v, 64, 16) + 0.53 * noise(u, v, 128, 64);
      const grain = 0.36 * ridge + 0.46 * chip + 0.16 * noise(x, y, 128, 128);
      field[i + j * size] = grain - 0.39 * split;
    }
  const data = new Uint8ClampedArray(size * size * 4);
  for (let n = 0; n < field.length; n++) {
    const tone = field[n] * 116 + (rand() - 0.5) * 34;
    const lichen = Math.max(
      0,
      noise((n % size) / size, Math.floor(n / size) / size, 8, 16) +
        tone * 0.002 -
        0.235,
    );
    data[4 * n] = 119 + tone + lichen * 45;
    data[4 * n + 1] = 85 + tone + lichen * 88;
    data[4 * n + 2] = 65 + tone * 0.89 + lichen * 69;
    data[4 * n + 3] = 255;
  }
  return new Uint8Array(data.buffer);
}
