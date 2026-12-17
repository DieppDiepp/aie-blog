import { cameraEdge } from "./deck-bounds";
import { zones } from "./zones";
import type { Pose, Position, Walker } from "./movement";

// For a wall at distance d and radius r, a camera ray intersects at
// a - sqrt(a² - g²), where a is the axial projection, g² = d² - r².
// Right at a tangent the derivative is infinite. Join the curve a little
// earlier, then smoothly unfold the arm over a finite angular interval.
const join = 1.1;
const root = Math.sqrt(join * join - 1);
const slope = join / root - 1;
export function boomLimit(
  { x, z }: Position,
  ux: number,
  uz: number,
  reach: number,
) {
  const dot = x * ux + z * uz;
  let limit = Math.min(
    reach,
    -dot + Math.sqrt(Math.max(0, dot * dot + cameraEdge ** 2 - x * x - z * z)),
  );
  for (const zone of zones) {
    const dx = zone.x - x,
      dz = zone.z - z;
    const a = dx * ux + dz * uz;
    const radius = zone.radius - 0.12;
    const g2 = dx * dx + dz * dz - radius * radius;
    if (a < -2.6 || g2 > reach * reach + 2 * radius * reach) continue;
    const g = Math.sqrt(Math.max(0, g2));
    const delta = join * g - a;
    if (delta <= 0) {
      limit = Math.min(limit, a - Math.sqrt(Math.max(0, a * a - g2)));
      continue;
    }
    const start = g * (join - root);
    if (start >= limit) continue;
    const range = reach - start;
    const span = Math.min(2.6, (1.8 * range) / slope);
    if (delta >= span) continue;
    const t = delta / span;
    const soft =
      start + range * t * t * (3 - 2 * t) + slope * delta * (1 - t) * (1 - t);
    limit = Math.min(limit, soft);
  }
  return Math.max(0.08, limit);
}
// Swing overhead when a wall shortens the boom. A linear lift let the
// camera pass within two metres of the runner halfway through a turn.
// Flatten both ends so neither contact nor recovery introduces a bump.
export function boomHeight(distance: number, reach: number, natural: number) {
  const radius = Math.min(reach, 6.45);
  const t = Math.max(0, 1 - (distance / radius) ** 2);
  return natural + Math.max(0, radius - natural) * t * t;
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

const shortest = (delta: number) =>
  Math.atan2(Math.sin(delta), Math.cos(delta));

// The last segment can run parallel to a facade, or even away from it.
// Ease from looking down the path to facing the actual door. Retain
// control briefly while the avatar plants its feet, never after input.
export class RouteCamera {
  private following = false;
  private door?: Pose;
  begin(door?: Pose) {
    this.following = true;
    this.door = door;
  }
  release() {
    const owned = this.following;
    this.following = false;
    this.door = undefined;
    return owned;
  }
  step(w: Walker, yaw: number, dt: number, reduced: boolean) {
    if (!this.following) return yaw;
    const pose = w.pose,
      door = this.door;
    const arrived = !w.goal;
    if (
      w.keys.size ||
      w.stick.x ||
      w.stick.z ||
      w.dashing ||
      (arrived &&
        (!door || Math.hypot(door.x - pose.x, door.z - pose.z) > 0.24))
    ) {
      this.release();
      return yaw;
    }
    if (arrived && door) {
      pose.heading +=
        shortest(door.heading - pose.heading) * (1 - Math.exp(-dt * 15));
      if (
        Math.abs(shortest(door.heading - pose.heading)) < 0.001 &&
        (reduced || Math.abs(shortest(door.yaw - yaw)) < 0.001)
      )
        this.release();
    }
    if (reduced) return yaw;
    const bearing = routeYaw(pose, w.waypoints, yaw);
    let target = bearing;
    if (door) {
      const t = Math.max(0, Math.min(1, (4.3 - w.remaining) / 3.6));
      target += shortest(door.yaw - bearing) * t * t * (3 - 2 * t);
    }
    return (
      yaw + shortest(target - yaw) * (1 - Math.exp(-dt * (arrived ? 8 : 5.5)))
    );
  }
}
