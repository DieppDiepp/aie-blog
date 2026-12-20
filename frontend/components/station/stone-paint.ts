import { noiseRows } from "./noise-rows";

// A seamless 2 m patch cut from superposed strata. R is stone variation,
// G/B the two local slopes, A the aggregate and pinholes. Generated once
// per plaza and mip-filtered by the GPU at grazing incidence.
export const stoneSize = 256;
// Linear channel averages for the unresolved sediment and spray layers.
// Verify against the seeded pixels in scenery.cjs instead of scanning at load.
export const stoneMean = [0.568, 0.502, 0.502, 0.534] as const;
export function stonePixels() {
  const size = stoneSize;
  let seed = 32879;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  const field = new Float32Array(size * size);
  for (const n of [4, 8, 16, 32, 64, 128]) {
    const lattice = new Float32Array(n * n);
    for (let i = 0; i < lattice.length; i++) lattice[i] = rand() - 0.5;
    const amp = 0.56 * Math.pow(4 / n, 0.37);
    const sample = noiseRows(size, lattice, n);
    addLayer(field, sample, amp);
  }
  return encodeStone(field, rand);
}

function addLayer(
  field: Float32Array,
  sample: ReturnType<typeof noiseRows>,
  amp: number,
) {
  for (let y = 0; y < stoneSize; y++) {
    const row = sample(y);
    for (let x = 0; x < stoneSize; x++)
      field[y * stoneSize + x] += amp * row[x];
  }
}

// Power-of-two tile. Wrap the slopes across its seams before mipmapping.
function encodeStone(field: Float32Array, rand: () => number) {
  const size = stoneSize;
  const mask = size - 1;
  const data = new Uint8ClampedArray(field.length * 4);
  for (let y = 0; y < size; y++) {
    const row = y * size,
      previous = ((y - 1) & mask) * size,
      next = ((y + 1) & mask) * size;
    for (let x = 0; x < size; x++) {
      const i = row + x;
      const dx = field[row + ((x + 1) & mask)] - field[row + ((x - 1) & mask)];
      const dy = field[next + x] - field[previous + x];
      data[4 * i] = Math.round(128 + 255 * field[i]);
      data[4 * i + 1] = Math.round(128 + 940 * dx);
      data[4 * i + 2] = Math.round(128 + 940 * dy);
      data[4 * i + 3] =
        rand() < 0.023 ? 12 : Math.round(139 + (rand() - 0.5) * 134);
    }
  }
  return new Uint8Array(data.buffer);
}
