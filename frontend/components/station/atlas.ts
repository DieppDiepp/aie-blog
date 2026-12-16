import { zones } from "./zones";
import type { Pose, Position } from "./movement";
import { route } from "./path";

export type Landmark = (typeof zones)[number];
export type Journey = "walk" | "jump";
export type Trip = { mode: Journey; zone: Landmark };
export type Site = Landmark["id"];
export type MapView = { zoom: number; x: number; y: number };
export const origin: MapView = { zoom: 1, x: 0, y: 0 };
export const toAtlas = (v: number) => 500 + 17 * v;

// Each landing pad sits between a landmark and the promenade. The camera
// faces the building and the player can interact without taking a step.
export function landing(site: Landmark): Pose {
  const yaw = site.id === "core" ? 0 : Math.atan2(-site.x, -site.z);
  const d = site.radius + 1.46;
  return {
    x: site.x + Math.sin(yaw) * d,
    z: site.z + Math.cos(yaw) * d,
    yaw,
    heading: yaw + Math.PI,
  };
}
export function itinerary(position: Position, site: Landmark) {
  const end = landing(site);
  const points = [position, ...route(position, end)];
  const length = points.reduce(
    (sum, p, i) =>
      i ? sum + Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) : 0,
    0,
  );
  return { points, length, end };
}
export function constrain(view: MapView, size: number): MapView {
  const bound = (size * (view.zoom - 0.65)) / 2;
  const clamp = (v: number) => Math.min(bound, Math.max(-bound, v));
  return { ...view, x: clamp(view.x), y: clamp(view.y) };
}
// Anchor zoom to the pointer or the centre between two fingers.
export function magnify(
  view: MapView,
  factor: number,
  x: number,
  y: number,
  size: number,
) {
  const zoom = Math.min(3.4, Math.max(1, view.zoom * factor));
  if (zoom === 1) return origin;
  return constrain(
    {
      zoom,
      x: x - ((x - view.x) * zoom) / view.zoom,
      y: y - ((y - view.y) * zoom) / view.zoom,
    },
    size,
  );
}
