import { zones } from "./zones";
import type { Position } from "./movement";

// A camera arm that glances past a wall must not jump from full length
// to the tangent point. Round the approach in the free space outside the
// actual collision circle, leaving the geometric limit intact inside.
export function boomLimit(
  { x, z }: Position,
  ux: number,
  uz: number,
  reach: number,
) {
  const dot = x * ux + z * uz;
  let limit = Math.min(
    reach,
    -dot + Math.sqrt(Math.max(0, dot * dot + 20.35 ** 2 - x * x - z * z)),
  );
  for (const zone of zones) {
    const dx = zone.x - x,
      dz = zone.z - z;
    const along = dx * ux + dz * uz;
    const cross = Math.abs(dx * uz - dz * ux);
    const radius = zone.radius - 0.12;
    if (along <= 0 || cross >= radius + 1.25 || along - radius > limit)
      continue;
    const clearance = Math.hypot(dx, dz) - radius;
    const margin = Math.min(1.25, Math.max(0, clearance * 0.65));
    // A capsule with a softly rounded end covers the unstable tangent
    // region. Fade this extra clearance near the wall to allow turning away.
    const inside = radius * radius - cross * cross;
    const chord = inside > 0 ? Math.sqrt(inside) : 0;
    const near = along - chord;
    if (cross <= radius) {
      limit = Math.min(limit, near);
    } else if (margin > 0) {
      const k = Math.min(1, (cross - radius) / margin);
      const fade = k * k * (3 - 2 * k);
      limit = Math.min(limit, along + (reach - along) * fade);
    }
  }
  return Math.max(0.08, limit);
}

// Aim through an approaching bend so the camera doesn't chase each tiny
// segment separately. A long straight needs only the next waypoint.
export function routeYaw(
  start: Position,
  points: readonly Position[],
  fallback: number,
) {
  let pending = 1.9;
  for (let i = 0; i < points.length; i++) {
    const a = i ? points[i - 1] : start,
      b = points[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    if (d >= pending || i === points.length - 1) {
      const k = d ? Math.min(1, pending / d) : 0;
      const x = start.x - a.x - dx * k,
        z = start.z - a.z - dz * k;
      return x * x + z * z > 0.09 ? Math.atan2(x, z) : fallback;
    }
    pending -= d;
  }
  return fallback;
}
