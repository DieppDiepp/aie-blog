import { pavilionHeight } from "./pavilion-size";
import { interactionDistance, pavilionScale } from "./zones";
import { onLand } from "./archipelago";
import { perimeter } from "./deck-bounds";
import { obstacles as zones, chessSeat } from "./chess-place";
import type { Waypoint } from "./atlas";
import type { Position } from "./movement";

// Thumb jitter shouldn't propel the traveller. Rescale the remaining travel
// so full tilt still means full speed, including along diagonals.
export function stickAxis(x: number, z: number, out: Position) {
  const radius = Math.hypot(x, z);
  const gain = radius <= 5 ? 0 : Math.min(1, (radius - 5) / 26) / radius;
  out.x = x * gain;
  out.z = z * gain;
}

type Vector = Position & { y: number };
const heights = {
  chess: 1.63,
  core: 6.95,
  lab: pavilionHeight(4.1),
  sky: pavilionHeight(3.8),
  plaza: pavilionHeight(5.9),
  desk: pavilionHeight(4.9),
};

// A tap is a ray, not a point on an infinite plane. Bound the cast to the
// deck and the five solids. Stand on the approach side of a facade instead
// of sending the visitor around to the invisible floor behind the building.
export function pickWalk(
  origin: Vector,
  dir: Vector,
  from: Position,
): Waypoint | null {
  const { x, y, z } = origin;
  const flat = dir.x * dir.x + dir.z * dir.z;
  let first = dir.y < 0 ? -y / dir.y : Infinity;
  let hit: (typeof zones)[number] | undefined;
  for (const zone of zones) {
    const dx = zone.x - x,
      dz = zone.z - z;
    const radius =
      zone.radius -
      0.22 * (zone.id === "chess" || zone.id === "core" ? 1 : pavilionScale);
    const h = heights[zone.id];
    const along = dx * dir.x + dz * dir.z;
    const outside = dx * dx + dz * dz - radius * radius;
    const disc = along * along - flat * outside;
    if (disc < 0 || (y > h && dir.y >= 0)) continue;
    let enter = 0;
    if (flat > 1e-10) {
      const half = Math.sqrt(disc);
      const roof = y > h ? (h - y) / dir.y : 0;
      enter = Math.max(0, roof, (along - half) / flat);
      if (enter > (along + half) / flat) continue;
    } else {
      if (outside > 0) continue;
      if (y > h) enter = (h - y) / dir.y;
    }
    if (enter > first || y + enter * dir.y > h + 1e-6) continue;
    first = enter;
    hit = zone;
  }
  if (hit?.id === "chess") return chessSeat;
  if (hit) {
    const dx = from.x - hit.x,
      dz = from.z - hit.z;
    const length = Math.hypot(dx, dz);
    if (length < hit.radius + interactionDistance) return null;
    const k = (hit.radius + 1.25) / length;
    return { id: "pin", site: hit.id, x: hit.x + k * dx, z: hit.z + k * dz };
  }
  if (!Number.isFinite(first) || first < 0) return null;
  const px = x + dir.x * first,
    pz = z + dir.z * first;
  if (
    Math.hypot(px, pz) > perimeter ||
    !onLand(px, pz) ||
    Math.hypot(px - from.x, pz - from.z) < 0.18
  )
    return null;
  return { id: "pin", x: px, z: pz };
}
