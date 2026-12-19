import type { bridges } from "./archipelago";
import { tarn, shoreRadius, waterline } from "./terrain";
import { scatter } from "./scatter";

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
      const a =
        phase +
        (rock ? [0, -0.158, 0.126][i] : (i - 5) * 0.18 + 0.1 * (rand() - 0.5));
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
