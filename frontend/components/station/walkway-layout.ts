import type { bridges } from "./archipelago";

type Bridge = (typeof bridges)[number];

// The painter covers the full island in a 2048² deck atlas. At 10 cm
// per texel it carries the colour of each slab, not its edges or inlay.
export function walkwayLayout({ site, half, radius }: Bridge) {
  const length = radius - site.radius + 0.16;
  const rows = site.id === "desk" ? 82 : 27;
  return { length, rows, pitch: length / rows, stripe: half - 0.22 };
}
