import * as T from "three";
import type { Pavilion } from "./entry-lens";

// Preserve the low-detail facades in the normal plaza batches. Record the
// triangles belonging to each set after the culling sort and before vertex
// compaction. Opening a room changes index data only at the two thresholds.
export function roomShells() {
  const owners = new WeakMap<
    T.BufferGeometry,
    Map<Pavilion, Array<[number, number]>>
  >();
  const blocks = new Map<
    Pavilion,
    Array<{ index: T.BufferAttribute; faces: number[] }>
  >();
  function mark(node: T.Object3D, id: Pavilion) {
    node.traverse((o) => {
      if (o instanceof T.Mesh) o.geometry.userData.room = id;
    });
  }
  function merged(g: T.BufferGeometry, parts: T.BufferGeometry[]) {
    let start = 0;
    for (const p of parts) {
      const end = start + p.attributes.position.count;
      const room = p.userData.room as Pavilion | undefined;
      if (room) {
        if (!owners.has(g)) owners.set(g, new Map());
        const rooms = owners.get(g)!;
        const spans = rooms.get(room) ?? [];
        const last = spans[spans.length - 1];
        if (last && last[1] === start) last[1] = end;
        else spans.push([start, end]);
        rooms.set(room, spans);
      }
      start = end;
    }
  }
  function sorted(g: T.BufferGeometry) {
    const rooms = owners.get(g);
    if (!rooms) return;
    if (!g.index)
      g.setIndex(
        Array.from({ length: g.attributes.position.count }, (_, i) => i),
      );
    const index = g.index!;
    for (const [room, spans] of rooms) {
      const faces: number[] = [];
      for (let i = 0; i < index.count; i += 3) {
        const vertex = index.getX(i);
        for (const [a, b] of spans)
          if (vertex >= a && vertex < b) {
            faces.push(i);
            break;
          }
      }
      const list = blocks.get(room) ?? [];
      list.push({ index, faces });
      blocks.set(room, list);
    }
  }
  function open(id: Pavilion) {
    const restore = (blocks.get(id) ?? []).map(({ index, faces }) => {
      const previous = faces.map((i) => index.getX(i + 1));
      for (const i of faces) index.setX(i + 1, index.getX(i));
      index.needsUpdate = true;
      return () => {
        faces.forEach((i, j) => index.setX(i + 1, previous[j]));
        index.needsUpdate = true;
      };
    });
    return () => restore.forEach((reset) => reset());
  }
  return { mark, merged, sorted, open };
}
