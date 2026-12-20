// Keep neighbouring rows within a short run of vertices for the coat
// shader. Four quads share ten vertices across two rows. Reorder only
// after computing normals, retaining both triangle winding and the last
// vertex (the source of flat varyings). Caps stay outside the grid.
export function stitchBands(
  indices: Uint16Array,
  columns: number,
  rows: number,
  start = 0,
) {
  if (columns <= 8 || rows < 2) return;
  const source = indices.slice(start, start + 6 * rows * columns);
  let cursor = start;
  for (let x = 0; x < columns; x += 4) {
    const length = 6 * Math.min(4, columns - x);
    for (let row = 0; row < rows; row++) {
      const from = 6 * (row * columns + x);
      for (let i = 0; i < length; i++) indices[cursor++] = source[from + i];
    }
  }
}
