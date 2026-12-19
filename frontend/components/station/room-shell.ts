import * as T from "three";
import type { Pavilion } from "./entry-lens";
import { zones } from "./zones";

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
    Array<{
      index: T.BufferAttribute;
      start: number;
      end: number;
      hidden?: Uint32Array;
    }>
  >();
  function mark(node: T.Object3D, id: Pavilion) {
    node.traverse((o) => {
      if (o instanceof T.Mesh) o.geometry.userData.room = id;
    });
  }
  function merged(g: T.BufferGeometry, parts: T.BufferGeometry[]) {
    let start = 0;
    for (const p of parts) {
      const end = start + (p.index?.count ?? p.attributes.position.count);
      const room = p.userData.room as Pavilion | undefined;
      if (room && end > start) {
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
  // Each room shares the normal material batches. Tag its index spans
  // before the spatial sort so all removable triangles land together.
  // Small or unsorted meshes keep the original spans from the bake.
  function sectors(
    g: T.BufferGeometry,
    tags: Uint16Array,
    locate: (x: number, z: number) => number,
  ) {
    const rooms = owners.get(g);
    if (!rooms) return;
    const keys = new Map<number, Pavilion>();
    for (const [id, spans] of rooms) {
      const site = zones.find((s) => s.id === id)!;
      let key = locate(site.x, site.z);
      // Odd keys are reserved for removable scenery. Two nearby sites
      // can share a bearing but must never share a visibility switch.
      while (keys.has(key)) key += 2;
      keys.set(key, id);
      for (const [start, end] of spans) tags.fill(key, start / 3, end / 3);
    }
    return (patches: { start: number; end: number }[]) => {
      for (const [key, id] of keys) {
        const { start, end } = patches[key];
        rooms.set(id, [[start, end]]);
      }
    };
  }
  function sorted(g: T.BufferGeometry) {
    const rooms = owners.get(g);
    if (!rooms) return;
    owners.delete(g);
    if (!g.index)
      g.setIndex(
        Array.from({ length: g.attributes.position.count }, (_, i) => i),
      );
    const index = g.index!;
    for (const [room, spans] of rooms) {
      const list = blocks.get(room) ?? [];
      for (const [start, end] of spans) list.push({ index, start, end });
      blocks.set(room, list);
    }
  }
  function upload(index: T.BufferAttribute, start: number, end: number) {
    // Only the second corner of each triangle changes. Preserve pending
    // updates from other doors after a quick return or a teleport.
    const count = end - start - 2;
    start++;
    if (
      !index.updateRanges.some(
        (r) => start >= r.start && start + count <= r.start + r.count,
      )
    )
      index.addUpdateRange(start, count);
    index.needsUpdate = true;
  }
  // A quick arrival can expose a room before the shading worker finishes.
  // Apply the same vertex map to corners temporarily outside the index.
  function remap(
    index: T.BufferAttribute,
    vertices: Uint16Array | Uint32Array,
  ) {
    for (const spans of blocks.values())
      for (const span of spans) {
        if (span.index !== index || !span.hidden) continue;
        const hidden = span.hidden;
        for (let i = 0; i < hidden.length; i++) hidden[i] = vertices[hidden[i]];
      }
  }
  function open(id: Pavilion) {
    const restore = (blocks.get(id) ?? []).map((span) => {
      const { index, start, end } = span;
      const previous = (span.hidden = new Uint32Array((end - start) / 3));
      for (let i = start, j = 0; i < end; i += 3) {
        previous[j++] = index.getX(i + 1);
        index.setX(i + 1, index.getX(i));
      }
      upload(index, start, end);
      return () => {
        for (let i = start, j = 0; i < end; i += 3)
          index.setX(i + 1, previous[j++]);
        span.hidden = undefined;
        upload(index, start, end);
      };
    });
    return () => restore.forEach((reset) => reset());
  }
  return { mark, merged, sectors, sorted, open, remap };
}
