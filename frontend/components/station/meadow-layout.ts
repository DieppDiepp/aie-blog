import * as T from "three";
import type { bridges } from "./archipelago";
import { meadowReach } from "./branch-light";
import { clipRanges } from "./plaza-batches";

// The heavier clusters around the water make it worth skipping slightly
// smaller gaps. Keep little tufts together across the island sweep.
export function clipMeadow(
  geometry: T.BufferGeometry,
  beds: ReturnType<typeof meadowLayout>["beds"],
) {
  return clipRanges(geometry, beds, 1376);
}

// Record one angular key per tuft. The seam points towards the bridge
// so an incoming view usually spans one consecutive range of indices.
// Build directly from the generator's arrays before position packing.
export function meadowLayout(
  bridge: (typeof bridges)[number],
  positions: number[],
  indices: number[],
) {
  const beds: {
    floating: boolean;
    bearing: number;
    start: number;
    end: number;
    box: T.Box3;
    ceiling: number;
  }[] = [];
  let nextVertex = 0;
  const point = new T.Vector3();
  function record(worldX: number, worldZ: number, floating = false) {
    const box = new T.Box3();
    for (; nextVertex < positions.length; nextVertex += 3)
      box.expandByPoint(point.fromArray(positions, nextVertex));
    const x = worldX - bridge.site.x,
      z = worldZ - bridge.site.z;
    beds.push({
      floating,
      bearing: Math.atan2(
        z * bridge.x - x * bridge.z,
        x * bridge.x + z * bridge.z,
      ),
      start: beds.at(-1)?.end ?? 0,
      end: indices.length,
      box: box.expandByScalar(meadowReach + 0.004),
      ceiling: Infinity,
    });
  }
  function sortedIndex() {
    const sorted = new Uint16Array(indices.length);
    let offset = 0;
    beds.sort((a, b) => a.bearing - b.bearing);
    for (const bed of beds) {
      const start = offset;
      for (let j = bed.start; j < bed.end; j++) sorted[offset++] = indices[j];
      bed.start = start;
      bed.end = offset;
    }
    return new T.BufferAttribute(sorted, 1);
  }
  return { record, sortedIndex, beds };
}
