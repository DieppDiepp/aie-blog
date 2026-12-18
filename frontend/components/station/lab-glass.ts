// One replaceable glass insert. Bake all the etched lines into its colour map
// so even the finest divisions fade into the mip chain at grazing angles.
export const glassWidth = 1536,
  glassHeight = 448;
export function etchGlass() {
  const pixels = new Uint8Array(glassWidth * glassHeight * 4);
  paint(pixels, 0, glassHeight);
  return pixels;
}

// Browsers without a painting worker can make the same insert a band at
// a time. An immediate visit finishes the remaining bands in place.
export function* etchBands() {
  const pixels = new Uint8Array(glassWidth * glassHeight * 4);
  const rows = 32;
  for (let start = 0; start < glassHeight; start += rows) {
    paint(pixels, start, Math.min(start + rows, glassHeight));
    yield;
  }
  return pixels;
}

function paint(pixels: Uint8Array, start: number, end: number) {
  const w = glassWidth,
    h = glassHeight;
  const grid = (n: number, pitch: number) =>
    Math.abs(n - pitch * Math.round(n / pitch));
  // All the graduations repeat on the two axes. Compute each column's
  // spacing once, instead of rounding four times per texel on room entry.
  const major = new Float32Array(w),
    minor = new Float32Array(w),
    tick = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const x = Math.abs(i + 0.5 - w / 2);
    major[i] = grid(x, 64);
    minor[i] = grid(x, 16);
    tick[i] = grid(x, 8);
  }
  for (let j = start; j < end; j++) {
    const y = Math.abs(j + 0.5 - h / 2),
      b = grid(y, 64),
      row = grid(y, 16),
      mark = grid(y, 8);
    for (let i = 0; i < w; i++) {
      const x = Math.abs(i + 0.5 - w / 2),
        a = major[i];
      const sheen = Math.max(0, 1 - Math.abs(i + 0.42 * j - 560) / 540);
      const light = 13 * sheen + (12 * j) / h;
      let r = 34 + light,
        g = 50 + light,
        bv = 64 + light;
      if (y < 193 && x < 737) {
        const line =
          Math.min(a, b) < 1 ? 40 : Math.min(minor[i], row) < 1 ? 11 : 0;
        r += line;
        g += line;
        bv += line;
        if ((a < 1 && b < 6) || (b < 1 && a < 6)) {
          r = 215;
          g = 218;
          bv = 206;
        }
        if (y < 1.5 && minor[i] < 6) {
          r = 247;
          g = 181;
          bv = 92;
        }
      } else {
        const depth = y >= 193 ? y - 193 : x - 737;
        const long = (y >= 193 ? a : b) < 1.5;
        if (
          depth < 2 ||
          (depth > 5 &&
            (long ? depth < 24 : (y >= 193 ? tick[i] : mark) < 1 && depth < 14))
        ) {
          r = long ? 255 : 175;
          g = long ? 181 : 192;
          bv = long ? 81 : 195;
        }
      }
      const k = (j * w + i) * 4;
      pixels[k] = r;
      pixels[k + 1] = g;
      pixels[k + 2] = bv;
      pixels[k + 3] = 255;
    }
  }
}
