import type { bridges } from "./archipelago";
import { scatter } from "./scatter";
import { tarn, trailheads, shoreRadius, waterline } from "./terrain";
import type { Brush } from "./paint-paper";

type Bridge = (typeof bridges)[number];

// Freeze the original hillside layout at the end of each landmark's
// scatter sequence. A change to a tower can no longer move its meadow.
// The painter needs just the footprints, never Three or the hill meshes.
const hillsideSeeds = {
  lab: 4071713629,
  desk: 2634748135,
  plaza: 2854916698,
  sky: 3368923194,
};
export function* wildPatches(bridge: Bridge) {
  const rand = scatter(hillsideSeeds[bridge.site.id]);
  const pool = tarn(bridge),
    anchors = trailheads(bridge);
  for (let i = 0; i < 168; i++) {
    const a = Math.PI * 2 * i * 0.381966,
      d = Math.sqrt(114 + rand() * 654);
    let u = d * Math.cos(a),
      v = d * Math.sin(a);
    if (v > 0 && Math.abs(u) < 4.28) continue;
    if (anchors.some((p) => Math.hypot(u - p.x, v - p.z) < p.radius + 0.51))
      continue;
    // Pull any blades from inside the spring onto its irregular shore.
    const x = (u - pool.x) / pool.rx,
      z = (v - pool.z) / pool.rz;
    const reed = x * x + z * z < 1.34 ** 2;
    if (reed) {
      const angle = Math.atan2(z, x);
      const r = shoreRadius(angle) * waterline + 0.154;
      u = pool.x + Math.cos(angle) * pool.rx * r;
      if (Math.abs(u) < 4.28) u = 2 * pool.x - u;
      v = pool.z + Math.sin(angle) * pool.rz * r;
    }
    const stone = i % 6 === 0,
      flowers = i % 4 === 1;
    yield { u, v, i, a, reed, stone, flowers, seed: rand.snapshot() };
    // Advance to the next historical site independently of any future
    // detail changes to its stone, leaf fans or flower stems.
    const samples = stone ? 15 : flowers ? 44 : 41;
    for (let j = 0; j < samples; j++) rand();
  }
}

export function paintPatches(c: Brush, bridge: Bridge, moss: string) {
  // Two compound fills keep a soft footprint after the blades stream
  // out. The narrow reed patches stay above the spring's alpha mask.
  const patches = Array.from(wildPatches(bridge));
  for (const contact of [false, true]) {
    c.beginPath();
    for (const { u, v, a, stone, reed } of patches) {
      const r = (stone ? 0.37 : reed ? 0.39 : 0.59) * (contact ? 0.58 : 1);
      c.moveTo(u + r * Math.cos(a), v + r * Math.sin(a));
      c.ellipse(u, v, r, r * 0.84, a, 0, 2 * Math.PI);
    }
    c.fillStyle = contact ? "#17303977" : moss + "66";
    c.fill();
  }
}
