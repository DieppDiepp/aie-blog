import type { Pavilion } from "./entry-lens";
import type { Position } from "./movement";
import { zones } from "./zones";
import { centralReach, islandRadius, perimeter } from "./deck-bounds";

// One continuous coastline. Build a pair of straight approaches and the
// long arc of each island, leaving an opening exactly as wide as its bridge.
const path: Position[] = [];
const point = (x: number, z: number) => {
  path.push({ x, z });
};
const half = 1.36,
  throat = 9.45;
export const bridges: {
  site: Extract<(typeof zones)[number], { id: Pavilion }>;
  x: number;
  z: number;
  start: number;
  length: number;
  half: number;
  radius: number;
  rim: { first: number; count: number };
}[] = [];
function island(id: Pavilion) {
  const site = zones.find((o) => o.id === id)!;
  if (site.id === "core")
    throw new Error("The well belongs on the central island");
  const d = Math.hypot(site.x, site.z),
    x = site.x / d,
    z = site.z / d;
  const r = islandRadius,
    angle = Math.atan2(z, x);
  const opening = Math.asin(half / r);
  point(x * throat + z * half, z * throat - x * half);
  const segments = 36;
  const rim = { first: path.length, count: segments };
  for (let i = 0; i <= segments; i++) {
    const a =
      angle + Math.PI + opening + ((2 * Math.PI - 2 * opening) * i) / segments;
    point(site.x + r * Math.cos(a), site.z + r * Math.sin(a));
  }
  point(x * throat - z * half, z * throat + x * half);
  bridges.push({
    site,
    x,
    z,
    rim,
    radius: r,
    start: throat,
    length: d - Math.sqrt(r * r - half * half) - throat,
    half,
  });
}
// Trace east to south past spawn and the chess court, then loop
// round the western landings and the north lookout at the elder tree.
point(7.95, 0);
island("lab");
point(6.35, 7.5);
// The recital terrace shares its outline with movement, the atlas,
// the floor mesh and the rail. Leave a full aisle around the piano.
const recitalStart = path.length;
point(7.42, 10.56);
point(10.76, 11.57);
point(12.21, 13.14);
point(12.62, 15.17);
point(11.81, 17.75);
point(9.26, 19.16);
const recitalEnd = path.length;
point(4.42, 19.32);
point(2.35, 21.85);
point(0, centralReach);
point(-2.35, 21.85);
const chessStart = path.length;
point(-4.5, 19.25);
point(-9.3, 19.1);
point(-11.8, 17.55);
point(-12.74, 15.2);
point(-11.45, 13.55);
point(-9.36, 11.95);
const chessEnd = path.length;
point(-7.5, 10.76);
point(-6.35, 7.5);
island("desk");
point(-8, 0);
island("plaza");
point(-4.2, -8.7);
point(-4.5, -17.8);
point(-3.6, -21);
point(-2.2, -22.15);
export const lookoutTip = path.length;
point(0, -centralReach);
point(2.2, -22.15);
point(3.6, -21);
point(4.5, -17.8);
point(4.7, -12.1);
point(6.35, -10.3);
point(6.48, -7.1);
island("sky");

export const stageRims = [
  [recitalStart, recitalEnd],
  [chessStart, chessEnd],
] as const;

function edgesOf(points: Position[]) {
  return points.map((a, i) => {
    const b = points[(i + 1) % points.length],
      dx = b.x - a.x,
      dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    return {
      a,
      b,
      dx,
      dz,
      nx: dz / length,
      nz: -dx / length,
      inverse: 1 / (length * length),
      minX: Math.min(a.x, b.x),
      minZ: Math.min(a.z, b.z),
      maxX: Math.max(a.x, b.x),
      maxZ: Math.max(a.z, b.z),
    };
  });
}
const edges = edgesOf(path);
// Offset adjacent lines together so deck, trim and rail remain watertight.
export function coastPoint(i: number, offset: number) {
  const { a, nx, nz } = edges[i];
  const prev = edges[(i + edges.length - 1) % edges.length];
  const t = offset / (1 + nx * prev.nx + nz * prev.nz);
  return { x: a.x + (nx + prev.nx) * t, z: a.z + (nz + prev.nz) * t };
}
export function coastline(offset = 0) {
  return edges.map((_, i) => coastPoint(i, offset));
}
export const shore = coastline(0.43);
export const islandPath =
  "M" + shore.map((p) => p.x.toFixed(3) + "," + p.z.toFixed(3)).join(" ") + "Z";

// Reflex vertices are the only coast corners a shortest route can turn at.
// Leave room for the walker's curved turns as it passes a waypoint.
export const junctions = coastline(-0.46).filter((_, i) => {
  const a = edges[(i + edges.length - 1) % edges.length],
    b = edges[i];
  return a.dx * b.dz - a.dz * b.dx < 0;
});
const extent = Math.ceil(perimeter) + 1;
const bands = Array.from({ length: 2 * extent }, (_, i) =>
  edges.filter((e) => e.minZ <= i + 1 - extent && e.maxZ >= i - extent),
);
export function onLand(x: number, z: number) {
  if (!Number.isFinite(x + z) || Math.abs(z) > perimeter + 1e-7) return false;
  let inside = false;
  for (const { a, b, dx, dz, minX, maxX, minZ, maxZ } of bands[
    Math.floor(z) + extent
  ]) {
    if (z < minZ - 1e-8 || z > maxZ + 1e-8 || x > maxX + 1e-8) continue;
    const side = (x - a.x) * dz - (z - a.z) * dx;
    if (x >= minX - 1e-8 && Math.abs(side) < 1e-8) return true;
    // Count vertices on just one of their two edges.
    const crosses = z >= minZ && z < maxZ;
    const right = side * dz < 0;
    if (crosses && right) inside = !inside;
  }
  return inside;
}
// A dash covers at most 27/120 m per substep. Keep all edges within a
// quarter metre of each strip in coast order, including the next strip's
// corners. Also handle longer corrections (e.g. an old save in the clouds).
export const sweepMargin = 0.25;
const banks = bands.map((_, i) =>
  edges.filter(
    (e) =>
      e.minZ <= i + 1 - extent + sweepMargin &&
      e.maxZ >= i - extent - sweepMargin,
  ),
);
function nearestBank(p: Position, candidates: typeof edges, reach: number) {
  let best = Infinity,
    x = 0,
    z = 0;
  for (const e of candidates) {
    if (p.x < e.minX - reach || p.x > e.maxX + reach) continue;
    const t = Math.min(
      1,
      Math.max(0, ((p.x - e.a.x) * e.dx + (p.z - e.a.z) * e.dz) * e.inverse),
    );
    const px = e.a.x + e.dx * t,
      pz = e.a.z + e.dz * t,
      d = (px - p.x) ** 2 + (pz - p.z) ** 2;
    if (d < best) {
      best = d;
      x = px;
      z = pz;
    }
  }
  if (best > reach * reach) return false;
  p.x = x;
  p.z = z;
  return true;
}
export function dock(p: Position) {
  if (onLand(p.x, p.z)) return;
  const bank = banks[Math.floor(p.z) + extent];
  if (bank && nearestBank(p, bank, sweepMargin)) return;
  nearestBank(p, edges, Infinity);
}
// A segment between two points in the central disc cannot reach an
// island's rim. Keep the bridge rails and every corner of the plaza.
const innerLimit = Math.min(...bridges.map((b) => b.start + b.length)) ** 2;
const centralEdges = edges.filter(
  (_, i) =>
    !bridges.some(({ rim }) => i >= rim.first && i < rim.first + rim.count),
);

// Intersect the whole leg, including departures from a boundary. A route
// grazing a corner is safe only when both neighbouring spans stay on land.
export function dryLeg(a: Position, b: Position) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const minX = Math.min(a.x, b.x),
    maxX = Math.max(a.x, b.x),
    minZ = Math.min(a.z, b.z),
    maxZ = Math.max(a.z, b.z);
  const candidates =
    a.x * a.x + a.z * a.z < innerLimit && b.x * b.x + b.z * b.z < innerLimit
      ? centralEdges
      : edges;
  for (const e of candidates) {
    if (e.minX > maxX || e.maxX < minX || e.minZ > maxZ || e.maxZ < minZ)
      continue;
    const den = dx * e.dz - dz * e.dx;
    if (Math.abs(den) < 1e-10) continue;
    const q = e.a.x - a.x,
      r = e.a.z - a.z;
    const u = (q * dz - r * dx) / den;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    const t = (q * e.dz - r * e.dx) / den;
    if (t > 1e-8 && t < 1 - 1e-8) return false;
    if (t >= -1e-8 && t <= 1 + 1e-8 && (t < 0.5 ? den > 0 : den < 0)) {
      const f = t < 0.5 ? 1e-5 : 1 - 1e-5;
      if (!onLand(a.x + dx * f, a.z + dz * f)) return false;
    }
  }
  return true;
}
