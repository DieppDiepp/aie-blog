import type { bridges } from "./archipelago";
import { scatter } from "./scatter";
import { tarn } from "./terrain";
import type { Brush } from "./paint-paper";

type Bridge = (typeof bridges)[number];

// Keep the taller props on the outer shoulder of the approach, away from
// the low camera looking uphill at a map landing. These are bridge-local
// metres, shared by the walking grid, streamed geometry and deck painter.
export function vergeLayout(bridge: Bridge) {
  const dry = -Math.sign(tarn(bridge).x);
  return {
    corner: { u: dry * 6.6, v: 29.8 },
    clusters: [
      { u: -dry * 3.7, v: 29.44 },
      { u: dry * 6.19, v: 18.78 },
    ],
  };
}

export const toadstools = [
  [0, 0, 0.72],
  [0.38, 0.18, 0.4],
  [-0.23, 0.4, 0.3],
] as const;

// Shared between the deck painter and one streamed verge. A bed's
// footprint is independent of the random stream used to shape its leaves.
export function* vergeBeds(bridge: Bridge) {
  const rand = scatter(1511 * bridge.site.id.charCodeAt(0));
  const pond = tarn(bridge);
  // A second stream shapes the banks without changing the number, size
  // or frost profile of the flowers when a patch brushes the shore.
  const spread = scatter(bridge.site.id.charCodeAt(0) * 7187);
  const dry = (u: number, v: number) =>
    ((u - pond.x) / pond.rx) ** 2 + ((v - pond.z) / pond.rz) ** 2 >= 1.22 ** 2;
  function bed(x: number, z: number, tall: boolean) {
    const turn = rand() * 2 * Math.PI;
    const plants = [];
    const side = Math.sign(x);
    const drift = tall ? 0 : 2.12 * spread() - 0.51;
    const curl = tall ? 0 : 1.48 * (spread() - 0.5);
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4 + turn;
      const r = Math.sqrt(i) / 3;
      const u = x + Math.sin(a) * r * 0.46;
      const v = z + Math.cos(a) * r * 0.88;
      const flower = i % 2 === 0;
      const size =
        (tall ? 0.31 : 0.168) * (1 + rand() * 0.57) * (flower ? 1 : 1.13);
      if (!dry(u, v)) continue;
      // Stagger long sweeps of colour, with a few low tufts spilling
      // towards the path. Keep the old planting point at tight banks.
      const grass = !flower && i >= 5;
      const across = Math.max(
        1.98,
        Math.abs(u) + drift + (spread() - 0.5) * 0.49,
      );
      const along = Math.max(9, v + curl + (spread() - 0.5) * 0.6);
      const safe = dry(side * across, along);
      const px = safe ? side * across : u;
      const pz = safe ? along : v;
      if (grass) {
        const h = size * (tall ? 0.64 : 0.86);
        plants.push({ u: px, v: pz, size: h, flower, grass });
        const trail =
          side * Math.max(1.74, Math.abs(px) - 0.51 - 0.76 * spread());
        const end = pz + (spread() - 0.5) * 1.47;
        if (end >= 9 && dry(trail, end))
          plants.push({ u: trail, v: end, size: h * 0.84, flower, grass });
      } else {
        plants.push({ u: px, v: pz, size, flower, grass });
      }
    }
    return { plants, depth: z + curl };
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++)
      yield bed(
        side * (2.37 + 1.63 * rand()),
        9.4 + 1.94 * i + 0.62 * rand(),
        false,
      );
    for (const [u, v] of [
      [5.13, 29.17],
      [6.35, 11.73],
      [6.38, 15.61],
      [6.35, 23.51],
    ])
      yield bed(side * u, v, true);
  }
}

// At a distance these mossy patches carry the outline of the beds.
// Two compound fills keep leaf contact soft without per-plant gradients.
export function paintVerge(c: Brush, bridge: Bridge, moss: string) {
  const beds = Array.from(vergeBeds(bridge));
  for (const contact of [false, true]) {
    c.beginPath();
    for (const { plants } of beds)
      for (const { u, v, size, flower, grass } of plants) {
        // Only broad fern leaves cast a second, wider stain. The grass
        // tips can blow clear of their contact shadow.
        if (!contact && (flower || grass)) continue;
        const r = size * (contact ? (flower ? 0.46 : grass ? 0.8 : 0.64) : 1.49);
        c.moveTo(u + r, v);
        c.ellipse(u, v, r, r * (contact ? 0.81 : 1.16), 0, 0, 2 * Math.PI);
      }
    c.fillStyle = contact ? "#13273076" : moss + "80";
    c.fill();
  }
}
