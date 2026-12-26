import { bridges } from "./archipelago";
import { tarn, shoreRadius, waterline } from "./terrain";
import { scatter } from "./scatter";

// The far painting and the streamed pads use one local layout. Keep a
// clear centre for walking and an inset for the leaves in the short lobes.
export function* springBlooms(bridge: (typeof bridges)[number]) {
  const pool = tarn(bridge);
  const rand = scatter(83073 * bridge.site.id.charCodeAt(0));
  // Two neighbours share a sheltered cove. The opposite pads sit
  // farther apart, leaving an uninterrupted reflection across the pool.
  const starts = {
    desk: [-1.34, -0.34, 0.47, 2.77],
    lab: [-2.72, -0.61, 0.17, 1.42],
    sky: [0.42, 1.76, 2.62, 4.67],
    plaza: [-0.62, 2.6, 3.39, 4.91],
  }[bridge.site.id];
  for (const start of starts) {
    const a = start + (rand() - 0.5) * 0.29;
    const r = shoreRadius(a) * waterline * (0.54 + 0.21 * rand());
    const x = pool.x + Math.cos(a) * pool.rx * r,
      z = pool.z + Math.sin(a) * pool.rz * r;
    const angle = Math.atan2(pool.rz * Math.cos(a), -pool.rx * Math.sin(a));
    const size = 0.77 + 0.34 * rand();
    const pads = [0, 1, -1].map((side) => {
      const direction = angle + side * (0.15 + rand() * 0.48);
      return {
        u: x + side * 0.64 * size * Math.cos(direction),
        v: z + side * 0.64 * size * Math.sin(direction),
        radius: size * (side === 0 ? 0.39 : side > 0 ? 0.29 : 0.235),
        turn: rand() * Math.PI * 2,
      };
    });
    yield { pads, size };
  }
}

// Replay the same little coves in worker-painted contact shadows and in
// the streamed mesh. Coordinates are local to the pavilion, in metres.
export function* reedBeds(bridge: (typeof bridges)[number]) {
  const pool = tarn(bridge);
  const rand = scatter(93373 * bridge.site.id.charCodeAt(0));
  const sign = Math.sign(pool.x);
  for (const start of [-1.89, -0.47, 1.34]) {
    const phase = start + 0.31 * (rand() - 0.5);
    for (let i = 0; i < 8; i++) {
      const rock = i < 3;
      // Carry a few tufts and pebbles onto the two near spits, clear of
      // the walker's approach. Keep all original seed advances.
      let a =
        phase +
        (rock ? [0, -0.158, 0.126][i] : (i - 5) * 0.18 + 0.1 * (rand() - 0.5));
      if (Math.abs(start) > 1 && (i === 2 || i === 3 || i === 7)) {
        a =
          Math.sign(start) * (i === 2 ? 2.22 : i === 3 ? 2.12 : 2.32) +
          (phase - start) * 0.34;
      }
      const size = rock
        ? (i === 0 ? 0.46 : 0.21) + 0.139 * rand()
        : 0.32 + 0.42 * rand();
      const radius =
        shoreRadius(a) * waterline +
        (rock ? 0.064 + 0.079 * size : 0.113 + 0.083 * rand());
      yield {
        u: pool.x + sign * Math.cos(a) * radius * pool.rx,
        v: pool.z + Math.sin(a) * radius * pool.rz,
        heading: Math.atan2(
          pool.rz * Math.cos(a),
          -sign * pool.rx * Math.sin(a),
        ),
        size,
        rock,
      };
    }
  }
}

// A smooth tread over each five-sided pebble keeps the foot from
// switching normals at every triangle seam. Use the same seed, axes and
// crown height as the rendered shore, independent of streaming order.
type Bridge = (typeof bridges)[number];
function bankStones(b: Bridge) {
  const stones: { x: number; z: number; ux: number; uz: number; height: number }[] = [];
  for (const { u, v, size, heading, rock } of reedBeds(b)) {
    if (!rock) continue;
    const c = Math.cos(heading), s = Math.sin(heading);
    const ux = -b.z * c - b.x * s, uz = b.x * c - b.z * s;
    stones.push({
      x: b.site.x - b.z * u - b.x * v + 0.08 * size * ux,
      z: b.site.z + b.x * u - b.z * v + 0.08 * size * uz,
      ux: ux / size, uz: uz / size,
      height: 0.382 * size,
    });
  }
  return (x: number, z: number) => {
    let top = 0;
    for (let i = 0; i < stones.length; i++) {
      const p = stones[i], dx = x - p.x, dz = z - p.z;
      if (dx * dx + dz * dz > 0.36) continue;
      const a = dx * p.ux + dz * p.uz;
      const across = dz * p.ux - dx * p.uz;
      const r2 = a * a + 2.4 * across * across;
      if (r2 < 1) top = Math.max(top, p.height * (1 - r2) * (1 - 0.3 * r2));
    }
    return top;
  };
}
type Bank = ReturnType<typeof bankStones>;
const banks = bridges.map((bridge) => {
  const site = tarn(bridge);
  return {
    bridge,
    x: bridge.site.x - bridge.z * site.x - bridge.x * site.z,
    z: bridge.site.z + bridge.x * site.x - bridge.z * site.z,
    probe: undefined as Bank | undefined,
  };
});

// Check the shore once per pose, outside the ankle and shadow probes.
export function bankAt(x: number, z: number) {
  for (const bank of banks) {
    const dx = x - bank.x, dz = z - bank.z;
    if (dx * dx + dz * dz <= 10 * 10)
      return (bank.probe ??= bankStones(bank.bridge));
  }
}
