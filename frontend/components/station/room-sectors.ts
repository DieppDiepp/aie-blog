import * as T from "three";

type Span = { start: number; end: number; box: T.Box3 };

// Order indices around the circular room with the seam at the door.
// Leave vertices in stamp order so the lift can update a contiguous strip.
// Printed surfaces have stable face IDs and don't use these ranges.
export function roomSectors() {
  const cells: Span[] = [];
  function reserve(transform: T.Matrix4, count: number) {
    const m = transform.elements,
      x = m[12],
      y = m[13],
      z = m[14];
    const sector = Math.floor(32 * (1 + Math.atan2(x, -z) / Math.PI));
    const slot =
      sector * 8 +
      (x * x + z * z < 4 ? 0 : 4) +
      T.MathUtils.clamp(Math.floor(y / 0.75), 0, 3);
    const cell = (cells[slot] ??= { start: 0, end: 0, box: new T.Box3() });
    cell.end += count;
    return cell;
  }
  function allocate() {
    let cursor = 0;
    for (const cell of cells) {
      if (!cell) continue;
      cell.start = cursor;
      cursor += cell.end;
      cell.end = cell.start;
    }
  }
  function install(mesh: T.Mesh, room: T.Group) {
    const spans = cells.filter(Boolean);
    // Reuse the sector extrema before padding. Rounding the two ends is
    // equivalent to scanning the stamped Float32 positions for min/max.
    const bounds = new T.Box3();
    for (const { box } of spans) {
      bounds.union(box);
      box.expandByScalar(0.001);
    }
    for (const v of [bounds.min, bounds.max])
      v.set(Math.fround(v.x), Math.fround(v.y), Math.fround(v.z));
    mesh.geometry.boundingBox = bounds;
    clip(mesh, room, spans);
  }
  return { reserve, allocate, install };
}

function clip(mesh: T.Mesh, room: T.Group, spans: Span[]) {
  const g = mesh.geometry,
    view = new T.Matrix4(),
    last = new T.Matrix4().multiplyScalar(0),
    frustum = new T.Frustum();
  let first = 0,
    count = 0;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    view
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(room.matrixWorld);
    if (!last.equals(view)) {
      last.copy(view);
      frustum.setFromProjectionMatrix(view);
      // A single contiguous range keeps the four original draws. Looking
      // back through the door can include some unseen pieces between ends.
      let left = 0,
        right = spans.length - 1;
      while (left <= right && !frustum.intersectsBox(spans[left].box)) left++;
      while (right > left && !frustum.intersectsBox(spans[right].box)) right--;
      first = left > right ? 0 : spans[left].start;
      count = left > right ? 0 : spans[right].end - first;
    }
    g.setDrawRange(first, count);
  };
  mesh.onAfterRender = () => g.setDrawRange(0, Infinity);

  // A click can precede the first paint after a camera turn. Use its
  // actual ray, never the draw range selected by the previous camera.
  const local = new T.Ray(),
    inverse = new T.Matrix4();
  mesh.raycast = (caster, hits) => {
    local
      .copy(caster.ray)
      .applyMatrix4(inverse.copy(room.matrixWorld).invert());
    const { start, count } = g.drawRange;
    try {
      for (const p of spans) {
        if (!local.intersectsBox(p.box)) continue;
        g.setDrawRange(p.start, p.end - p.start);
        T.Mesh.prototype.raycast.call(mesh, caster, hits);
      }
    } finally {
      g.setDrawRange(start, count);
    }
  };
}
