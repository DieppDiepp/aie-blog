import { zones } from "./zones";
import type { Position } from "./movement";

// The plaza has circular footprints. Route only on tap, never in the animation
// loop. A visibility graph of 16 points around each footprint is enough here.
const perimeter = 19.85;
const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);
function segmentFree(a: Position, b: Position) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  return zones.every((o) => {
    const t = Math.max(
      0,
      Math.min(
        1,
        ((o.x - a.x) * dx + (o.z - a.z) * dz) / (dx * dx + dz * dz || 1),
      ),
    );
    return (
      Math.hypot(o.x - a.x - dx * t, o.z - a.z - dz * t) >= o.radius - 0.001
    );
  });
}
const via = zones
  .flatMap((o) =>
    Array.from({ length: 16 }, (_, i) => {
      const t = (i * Math.PI) / 8;
      return {
        x: o.x + Math.cos(t) * (o.radius + 0.45),
        z: o.z + Math.sin(t) * (o.radius + 0.45),
      };
    }),
  )
  .filter(({ x, z }) => Math.hypot(x, z) < perimeter);

export function route(start: Position, end: Position) {
  if (segmentFree(start, end)) return [end];
  const nodes = [start, end, ...via];
  const cost = nodes.map(() => Infinity),
    viaNode = nodes.map(() => -1),
    visited = new Set<number>();
  cost[0] = 0;
  while (true) {
    let i = -1;
    for (let k = 0; k < nodes.length; k++) {
      if (!visited.has(k) && cost[k] < (i < 0 ? Infinity : cost[i])) i = k;
    }
    if (i < 0) return [];
    if (i === 1) break;
    visited.add(i);
    for (let j = 1; j < nodes.length; j++) {
      if (visited.has(j)) continue;
      const next = cost[i] + distance(nodes[i], nodes[j]);
      if (next < cost[j] && segmentFree(nodes[i], nodes[j])) {
        cost[j] = next;
        viaNode[j] = i;
      }
    }
  }
  const path: Position[] = [];
  for (let i = 1; i > 0; i = viaNode[i]) path.unshift(nodes[i]);
  return path;
}
export { perimeter };
