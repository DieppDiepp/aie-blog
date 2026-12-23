import type { bridges } from "./archipelago";
import {
  shoreRadius,
  waterline,
  trailheads,
  traceTrails,
  tarn,
} from "./terrain";

// Engrave both charts in metres, in the same local axes as the deck.
// On the walking chart an entire island spans just 23–31 CSS pixels.
// Keep the curve controls but thin the rim and pond by a factor of two.
export function gardenPlan(
  bridge: (typeof bridges)[number],
  scale: "radar" | "atlas",
) {
  const compact = scale === "radar";
  const digits = compact ? 0 : 2;
  const steps = compact ? 18 : 36;
  const { x, z } = bridge;
  const pool = tarn(bridge),
    marks = trailheads(bridge);
  let trail = "";
  const pen =
    (command: string) =>
    (...p: number[]) => {
      trail += command + p.map((n) => n.toFixed(digits)).join(" ");
    };
  traceTrails(
    {
      moveTo: pen("M"),
      lineTo: pen("L"),
      closePath: pen("Z"),
      bezierCurveTo: pen("C"),
      quadraticCurveTo: pen("Q"),
    },
    marks,
    compact ? 44 : 88,
  );
  const start = (Math.atan2(-z, -x) * 180) / Math.PI;
  const shore = Array.from({ length: steps }, (_, i) => {
    const angle = (i * Math.PI) / (steps / 2);
    const r = shoreRadius(angle) * waterline;
    return [
      (pool.x + pool.rx * r * Math.cos(angle)).toFixed(digits),
      (pool.z + pool.rz * r * Math.sin(angle)).toFixed(digits),
    ].join(",");
  }).join(" ");
  return { bridge, start, trail, shore, marks };
}
