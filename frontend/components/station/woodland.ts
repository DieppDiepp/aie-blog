import { bridges } from "./archipelago";
import { vergeLayout } from "./verge";
import { scatter } from "./scatter";
import { tarn, trailRows, trailheads } from "./terrain";
import type { Position } from "./movement";

type Bridge = (typeof bridges)[number];
export function onIsland({ site, x, z }: Bridge, u: number, v: number) {
  return { x: site.x - u * z - v * x, z: site.z + u * x - v * z };
}

type Tree = Position & {
  id: "tree";
  radius: number;
  scale: number;
  angle: number;
  variant: number;
};
function plant(bridge: Bridge, i: number) {
  const rand = scatter(79201 + 311 * i),
    marks = trailheads(bridge),
    trail = trailRows(marks).flat(),
    pool = tarn(bridge);
  const trees: Tree[] = [],
    local: Position[] = [];
  const hero = marks[0],
    dx = -hero.x,
    dz = bridge.radius - hero.z;
  for (let k = 0; k < 1600 && trees.length < 78; k++) {
    const a = rand() * Math.PI * 2,
      r = 10 + rand() * 20.6;
    let x = r * Math.sin(a),
      z = r * Math.cos(a);
    // Small stands of uneven ages, with a few lone trees in between.
    if (local.length && k % 3 !== 0) {
      const parent = local[Math.floor(rand() * local.length)],
        d = 3.25 + rand() * 1.9;
      x = parent.x + Math.sin(a) * d;
      z = parent.z + Math.cos(a) * d;
    }
    const dist = x * x + z * z;
    if (dist < 10.7 ** 2 || dist > 30.6 ** 2 || (z > 0 && Math.abs(x) < 6.5))
      continue;
    if (
      ((x - pool.x) / (pool.rx + 1.1)) ** 2 +
        ((z - pool.z) / (pool.rz + 1.1)) ** 2 <
      1
    )
      continue;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((x - hero.x) * dx + (z - hero.z) * dz) / (dx * dx + dz * dz),
      ),
    );
    if ((x - hero.x - dx * t) ** 2 + (z - hero.z - dz * t) ** 2 < 5.5 ** 2)
      continue;
    if (
      marks.some((m) => (m.x - x) ** 2 + (m.z - z) ** 2 < (m.radius + 2.2) ** 2)
    )
      continue;
    if (local.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 3.23 ** 2))
      continue;
    if (trail.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 1.57 ** 2))
      continue;
    const scale = 0.8 + rand() * 0.76;
    local.push({ x, z });
    trees.push({
      ...onIsland(bridge, x, z),
      id: "tree",
      radius: 0.31 + 0.245 * scale,
      scale,
      angle: rand() * Math.PI * 2,
      variant: trees.length % 3,
    });
  }
  const { corner } = vergeLayout(bridge);
  const prop = {
    ...onIsland(bridge, corner.u, corner.v),
    radius: 0.93,
    id: "prop" as const,
  };
  return { bridge, trees, corner, prop, solids: [...trees, prop] };
}
export const woods = bridges.map(plant);
