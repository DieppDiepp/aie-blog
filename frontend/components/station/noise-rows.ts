// Sample a periodic lattice in scan order. The texture size is divisible
// by both lattice dimensions. Each horizontal interpolant serves the bands
// above and below it. Keep doubles until the painter rounds the final value.
export function noiseRows(
  size: number,
  lattice: Float32Array,
  width: number,
  height = width,
  stride = width,
) {
  const dx = size / width,
    dy = size / height;
  const weights = new Float64Array(dx);
  for (let x = 0; x < dx; x++) {
    const t = x / dx;
    weights[x] = t * t * (3 - 2 * t);
  }
  function expand(row: number, line: Float64Array) {
    const base = (row % height) * stride;
    for (let cell = 0, x = 0; cell < width; cell++) {
      const left = lattice[base + cell];
      const range = lattice[base + ((cell + 1) % width)] - left;
      for (let k = 0; k < dx; k++) line[x++] = left + weights[k] * range;
    }
  }
  let low = new Float64Array(size),
    high = new Float64Array(size);
  const values = new Float64Array(size);
  expand(0, high);
  return function sample(y: number) {
    const offset = y % dy;
    if (offset === 0) {
      const tmp = low;
      low = high;
      high = tmp;
      expand(y / dy + 1, high);
      return low;
    }
    const t = offset / dy;
    const s = t * t * (3 - 2 * t);
    for (let x = 0; x < size; x++) values[x] = low[x] + (high[x] - low[x]) * s;
    return values;
  };
}
