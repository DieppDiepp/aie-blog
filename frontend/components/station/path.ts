import { woods } from "./woodland";
import { bridges, dryLeg, junctions, onLand } from "./archipelago";
import { walkObstacles as zones } from "./island-paths";
import type { Position } from "./movement";

import { perimeter } from "./deck-bounds";
export { perimeter };
const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);
// Each pavilion occupies a convex polygon with one opening to its bridge.
// Only classify the inscribed disc. Points near a rail still use the exact
// polygon test, even if they sit just past the end of a bridge.
const islands = bridges.map(
  ({ site, radius, rim, x, z, half, start, length }) => ({
    site,
    x,
    z,
    half,
    length,
    mouth: start + length,
    inner2: Math.min(
      radius * radius - half * half,
      (radius * Math.cos(Math.PI / rim.count)) ** 2,
    ),
    outer2: (radius + 1e-6) ** 2,
    obstacles: zones.filter((o) => distance(o, site) < radius + o.radius),
  }),
);
function islandAt(p: Position) {
  for (const island of islands) {
    const dx = p.x - island.site.x,
      dz = p.z - island.site.z;
    if (dx * dx + dz * dz < island.inner2) return island;
  }
}
type Island = (typeof islands)[number];

// A route leaving an island has to fit through both ends of its bridge.
// Interpolate the lateral offset without dividing by the axial span.
// A point on the bridge itself only needs to pass the first opening.
function reachesMouth(a: Position, b: Position, island: Island) {
  const { site, x, z, half, mouth } = island;
  if ((b.x - site.x) ** 2 + (b.z - site.z) ** 2 <= island.outer2) return true;
  const near = a.x * x + a.z * z - mouth;
  const far = mouth - b.x * x - b.z * z;
  if (far < 0) return false;
  const u = a.x * z - a.z * x,
    v = b.x * z - b.z * x;
  const width = (half + 1e-6) * (near + far);
  const side = u * far + v * near;
  if (Math.abs(side) > width) return false;
  return (
    far <= island.length || Math.abs(side + (v - u) * island.length) <= width
  );
}

function segmentFree(
  a: Position,
  b: Position,
  from: Island | undefined,
  to: Island | undefined,
) {
  const local = from === to ? from : undefined;
  if (
    !local &&
    ((from && !reachesMouth(a, b, from)) || (to && !reachesMouth(b, a, to)))
  )
    return false;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const len = dx * dx + dz * dz || 1;
  // Reject rays through the well and pavilions before testing the coast.
  for (const o of local?.obstacles ?? zones) {
    const t = Math.max(
      0,
      Math.min(1, ((o.x - a.x) * dx + (o.z - a.z) * dz) / len),
    );
    const x = o.x - a.x - dx * t,
      z = o.z - a.z - dz * t;
    if (x * x + z * z < (o.radius - 0.00001) ** 2) return false;
  }
  return !!local || dryLeg(a, b);
}
// Include both banks of every bridge, plus tangents around each building.
const via = [
  ...junctions,
  ...zones.flatMap((o) =>
    Array.from({ length: o.id === "grove" ? 10 : 16 }, (_, i) => {
      const angle = (i * Math.PI) / (o.id === "grove" ? 5 : 8);
      return {
        x: o.x + Math.cos(angle) * (o.radius + 0.45),
        z: o.z + Math.sin(angle) * (o.radius + 0.45),
      };
    }),
  ),
].filter(
  (p) => onLand(p.x, p.z) && zones.every((o) => distance(o, p) > o.radius),
);
const regions = via.map(islandAt);
type Neighbor = { index: number; cost: number };
// Resolve sight lines only from corners that an actual trip reaches.
// A completed row has also populated the reverse links in all other rows.
const network = via.map(() => ({ ready: false, links: [] as Neighbor[] }));
function neighbors(i: number) {
  const node = network[i];
  if (node.ready) return node.links;
  for (let j = 0; j < via.length; j++) {
    if (
      j === i ||
      network[j].ready ||
      !segmentFree(via[i], via[j], regions[i], regions[j])
    )
      continue;
    const cost = distance(via[i], via[j]);
    node.links.push({ index: j, cost });
    network[j].links.push({ index: i, cost });
  }
  node.ready = true;
  return node.links;
}

function baseRoute(start: Position, end: Position): Position[] {
  const from = islandAt(start),
    to = islandAt(end);
  if (segmentFree(start, end, from, to)) return [end];
  const cost = new Float64Array(via.length).fill(Infinity);
  // Search the discovered frontier only. Compute the lower bound for
  // a corner once, when a clear path first reaches it.
  const open: number[] = [];
  const remaining = new Float64Array(via.length);
  function discover(i: number) {
    remaining[i] = distance(via[i], end);
    open.push(i);
  }
  for (let i = 0; i < via.length; i++) {
    if (!segmentFree(start, via[i], from, regions[i])) continue;
    cost[i] = distance(start, via[i]);
    discover(i);
  }
  const parent = new Int16Array(via.length).fill(-1);
  const closed = new Uint8Array(via.length);
  while (open.length) {
    let best = 0,
      minimum = Infinity;
    for (let k = 0; k < open.length; k++) {
      const j = open[k];
      const estimate = cost[j] + remaining[j];
      // Preserve the original corner order on symmetric routes.
      if (estimate < minimum || (estimate === minimum && j < open[best])) {
        minimum = estimate;
        best = k;
      }
    }
    const i = open[best];
    open[best] = open[open.length - 1];
    open.pop();
    if (segmentFree(via[i], end, regions[i], to)) {
      const path = [end];
      for (let j = i; j !== -1; j = parent[j]) path.push(via[j]);
      return path.reverse();
    }
    closed[i] = 1;
    for (const edge of neighbors(i)) {
      const j = edge.index;
      if (closed[j] || cost[i] + edge.cost >= cost[j]) continue;
      if (cost[j] === Infinity) discover(j);
      cost[j] = cost[i] + edge.cost;
      parent[j] = i;
    }
  }
  return [];
}

// A trunk's safety ring never overlaps another ring, building or cliff.
// Splice a short arc into any chord through a trunk instead of adding
// thousands of permanent corners to the global visibility graph.
type Detour = { x: number; z: number; r: number; along: number; half: number };
export function route(start: Position, end: Position) {
  const result: Position[] = [];
  let a = start;
  for (const b of baseRoute(start, end)) {
    const length = distance(a, b),
      dx = (b.x - a.x) / (length || 1),
      dz = (b.z - a.z) / (length || 1);
    const detours: Detour[] = [];
    for (const {
      bridge: { site, radius },
      solids,
    } of woods) {
      if (
        site.x + radius < Math.min(a.x, b.x) ||
        site.x - radius > Math.max(a.x, b.x) ||
        site.z + radius < Math.min(a.z, b.z) ||
        site.z - radius > Math.max(a.z, b.z)
      )
        continue;
      for (const tree of solids) {
        const u = tree.x - a.x,
          v = tree.z - a.z;
        const along = u * dx + v * dz,
          side = u * dz - v * dx;
        if (along <= 0 || along >= length || Math.abs(side) >= tree.radius)
          continue;
        const r = tree.radius + 0.32;
        detours.push({
          x: tree.x,
          z: tree.z,
          r,
          along,
          half: Math.sqrt(r * r - side * side),
        });
      }
    }
    for (const { x, z, r, along, half } of detours.sort(
      (a, b) => a.along - b.along,
    )) {
      const bearing = (s: number) =>
        Math.atan2(a.x + s * dx - x, a.z + s * dz - z);
      const first = bearing(Math.max(0, along - half)),
        last = bearing(Math.min(length, along + half));
      const arc = Math.atan2(Math.sin(last - first), Math.cos(last - first));
      const n = Math.ceil(Math.abs(arc) / 0.92) || 1;
      for (let i = 0; i <= n; i++) {
        const angle = first + (arc * i) / n;
        result.push({ x: x + r * Math.sin(angle), z: z + r * Math.cos(angle) });
      }
    }
    result.push(b);
    a = b;
  }
  return result;
}
