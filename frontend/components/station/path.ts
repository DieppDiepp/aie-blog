import { obstacles as zones } from "./chess-place";
import type { Position } from "./movement";

import { perimeter } from "./deck-bounds";
export { perimeter };
const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);
function segmentFree(a: Position, b: Position) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const len = dx * dx + dz * dz || 1;
  return zones.every((o) => {
    const t = Math.max(
      0,
      Math.min(1, ((o.x - a.x) * dx + (o.z - a.z) * dz) / len),
    );
    const x = o.x - a.x - dx * t,
      z = o.z - a.z - dz * t;
    return x * x + z * z >= (o.radius - 0.00001) ** 2;
  });
}
// Fixed tangent points make the same graph available to the map and walker.
// A narrow gap where a footprint intersects the rim needs an extra point
// on each side. Otherwise a legal position can have no visible neighbor.
const via = zones.flatMap((o) => {
  const points: Position[] = [];
  function add(t: number, r: number) {
    const x = o.x + Math.cos(t) * r,
      z = o.z + Math.sin(t) * r;
    if (Math.hypot(x, z) < perimeter) points.push({ x, z });
  }
  for (let i = 0; i < 16; i++) add((i * Math.PI) / 8, o.radius + 0.45);
  const d = Math.hypot(o.x, o.z);
  if (d + o.radius > perimeter) {
    const axis = Math.atan2(o.z, o.x);
    const half = Math.acos(
      (perimeter ** 2 - d * d - o.radius ** 2) / (2 * d * o.radius),
    );
    for (const sign of [-1, 1])
      add(axis + sign * (half + 0.16), o.radius + 0.15);
  }
  return points;
});
type Neighbor = { index: number; cost: number };
function buildNetwork() {
  const neighbors: Neighbor[][] = via.map(() => []);
  for (let i = 0; i < via.length; i++)
    for (let j = i + 1; j < via.length; j++) {
      if (!segmentFree(via[i], via[j])) continue;
      const cost = distance(via[i], via[j]);
      neighbors[i].push({ index: j, cost });
      neighbors[j].push({ index: i, cost });
    }
  return neighbors;
}
let network: Neighbor[][] | undefined;

export function route(start: Position, end: Position): Position[] {
  if (segmentFree(start, end)) return [end];
  // Build the fixed edges only once, on the first indirect journey.
  const neighbors = (network ??= buildNetwork());
  const cost = via.map((p) =>
    segmentFree(start, p) ? distance(start, p) : Infinity,
  );
  const toEnd = via.map((p) =>
    segmentFree(p, end) ? distance(p, end) : Infinity,
  );
  const parent = new Int16Array(via.length).fill(-1);
  const closed = new Uint8Array(via.length);
  let best = Infinity,
    last = -1;
  while (true) {
    let i = -1,
      minimum = best;
    for (let k = 0; k < via.length; k++) {
      if (!closed[k] && cost[k] < minimum) {
        minimum = cost[k];
        i = k;
      }
    }
    if (i < 0) break;
    closed[i] = 1;
    if (minimum + toEnd[i] < best) {
      best = minimum + toEnd[i];
      last = i;
    }
    for (const edge of neighbors[i]) {
      const j = edge.index;
      if (closed[j] || minimum + edge.cost >= cost[j]) continue;
      cost[j] = minimum + edge.cost;
      parent[j] = i;
    }
  }
  if (last === -1) return [];
  const path = [end];
  for (let i = last; i !== -1; i = parent[i]) path.push(via[i]);
  return path.reverse();
}
