import type { PerspectiveCamera, Vector3 } from "three";
import { cameraEdge, elderRadius } from "./deck-bounds";
import { walkObstacles as zones } from "./island-paths";
import { planters, superstructure } from "./ship-layout";
import { terrainHeight } from "./terrain";
import { walkFocus } from "./lens";
import type { Pose, Position, Walker } from "./movement";

// For a wall at distance d and radius r, a camera ray intersects at
// a - sqrt(a² - g²), where a is the axial projection, g² = d² - r².
// Right at a tangent the derivative is infinite. Join the curve a little
// earlier, then smoothly unfold the arm over a finite angular interval.
const cameraWalls = [
  ...zones,
  { x: 0, z: -elderRadius, radius: 2.45 },
  ...Object.values(superstructure),
  ...planters,
];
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
  // Widen the turn close to a wall. Base the span on clearance, not
  // requested zoom, so extending the lens can never pull it inward.
  const widest = 4.9;
  for (const zone of cameraWalls) {
    const dx = zone.x - x,
      dz = zone.z - z;
    const a = dx * ux + dz * uz;
    const radius = zone.radius - 0.12;
    const g2 = dx * dx + dz * dz - radius * radius;
    // The soft approach starts before actual contact. Skipping a wall
    // until the arm can touch it causes a jump when scrolling or running.
    if (a < -widest) continue;
    const g = Math.sqrt(Math.max(0, g2));
    const delta = join * g - a;
    if (delta <= 0) {
      limit = Math.min(limit, a - Math.sqrt(Math.max(0, a * a - g2)));
      continue;
    }
    const start = g * (join - root);
    if (start >= limit) continue;
    const range = reach - start;
    const span = Math.min(
      Math.max(2.6, widest - 0.625 * g),
      (1.8 * range) / slope,
    );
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
  // A close full-body shot has little spare room above the hair.
  // Lift earlier to clear the heel at close zoom. The cubic keeps
  // the initial response at contact and flattens the overhead turn.
  const close = Math.max(0, Math.min(1, (4.75 - reach) / 1.8));
  const lift =
    (t * t) / (1 - close + close * (t * t + 0.24 * (1 - t) ** 3));
  return natural + Math.max(0, radius - natural) * lift;
}

// Looking out from the well, the compressed boom can point almost
// straight down and hide the door at the far end of a bridge. Pitch
// forward only for the extra lift caused by the well. Keep the same
// yaw, orbit position and input pitch, and leave room for the boots.
function bridgeLead(
  target: Position,
  ux: number,
  uz: number,
  arm: number,
  rise: number,
  natural: number,
) {
  const lift = rise - natural;
  if (lift <= 0) return 0;
  const towardWell = -(ux * target.x + uz * target.z);
  if (towardWell <= 0) return 0;
  const x = target.x + arm * ux,
    z = target.z + arm * uz;
  const r2 = x * x + z * z;
  if (r2 >= 100) return 0;
  const ease = (v: number) => (v >= 1 ? 1 : v * v * (3 - 2 * v));
  const align = ease(towardWell / (0.9 * Math.hypot(target.x, target.z)));
  // Fade out between 7 and 10 m from the well, before reaching the island.
  return 0.47 * align * ease((100 - r2) / 51) * ease(lift / 4.8);
}

// When the boom is almost vertical, a wall can clear the lens but
// still hide the player's head under its hanging garden. Translate the
// lens after aiming, so movement and the compass keep the exact same yaw.
// Never move the walker, the viewfinder pivot or the collision circles.
export function clearEaves(
  camera: Position,
  player: Position,
  rise: number,
  aspect: number,
  zoom = 1,
) {
  if (rise <= 2.25) return;
  const dx = camera.x - player.x,
    dz = camera.z - player.z;
  const along = Math.min(0.76, 1.94 / rise);
  const blend = (v: number) => v * v * (3 - 2 * v);
  for (const wall of zones) {
    if (wall.id !== "desk" && wall.id !== "plaza") continue;
    const x = player.x + along * dx - wall.x,
      z = player.z + along * dz - wall.z;
    const r = Math.hypot(x, z);
    const gap = r - wall.radius;
    if (gap >= 0.66 || r < 0.001) continue;
    const contact = blend(Math.min(1, (0.66 - gap) / 0.72));
    const overhead = blend(Math.min(1, (rise - 2.25) / 1.5));
    const sideways =
      Math.abs(x * dz - z * dx) / (r * Math.max(0.001, Math.hypot(dx, dz)));
    // Keep the sitter within the short edge, even on a portrait phone.
    const margin = Math.min(
      0.173,
      (0.321 * aspect) / Math.max(0.001, sideways),
    );
    const shift = (contact * overhead * rise * margin) / Math.max(1, zoom);
    camera.x += (shift * x) / r;
    camera.z += (shift * z) / r;
    return;
  }
}

// Walking and photography share the same framing. Resolve collision
// distance before this step so the shutter can retain a recovering arm.
export function frameBoom(
  camera: PerspectiveCamera,
  target: Vector3,
  ux: number,
  uz: number,
  distance: number,
  reach: number,
  pitch: number,
) {
  const natural = Math.max(
    0.42 - target.y,
    Math.sin(pitch) * Math.min(reach, 7.2),
  );
  const rise = boomHeight(distance, reach, natural);
  camera.position.set(ux * distance, rise, uz * distance).add(target);
  // A clear ray to the shoulders can still bury the feet behind a ridge.
  // Use the same four probes for the lower ray, closer together near
  // the traveller where a small obstruction subtends a larger angle.
  if (Math.abs(target.x) > 10 && distance > 0.05) {
    const floor = target.y - walkFocus(reach);
    let lift = 0;
    const near = Math.min(0.2, 0.9 / distance);
    for (const t of [near, 0.4, 0.65, 1]) {
      const ground = terrainHeight(
        target.x + ux * distance * t,
        target.z + uz * distance * t,
      );
      if (ground <= 0) continue;
      const ridge = (ground - floor) / t;
      const bank = Math.min(1, Math.max(0, ridge / 2));
      const margin = 0.38 + 0.68 * bank * (1 - t);
      const need = floor + ridge + margin - camera.position.y;
      // Round the handoff between neighbouring probes without dipping
      // below either of them. Flat ground keeps the user's exact pitch.
      const width = 0.48 * bank;
      const overlap = width - Math.abs(need - lift);
      lift = Math.max(lift, need);
      if (overlap > 0) lift += (overlap * overlap) / (4 * width);
    }
    camera.position.y += lift;
  }
  camera.lookAt(target);
  // Ease through the stronger of the bridge and manual tilts. Dropping
  // the manual tilt at the first hint of lift made the lens jump at a tangent.
  const manual = -pitch - 0.13;
  const lead = Math.max(
    bridgeLead(target, ux, uz, distance, rise, natural),
    manual,
  );
  if (lead > 0) {
    // A steep view puts the trailing heel below the planted foot.
    // Project a 64 cm backswing via the cross and dot products with the
    // boom. Leave the key hints clear without reading the rig each frame.
    // Keep the full trailing step until the last 60 cm of lift. Releasing
    // this margin earlier let the view pitch forward twice at the bridge.
    const release = Math.max(0, 1 - (rise - natural) / 0.6);
    const lift = 1 - release * release;
    const swing = 0.64 * lift;
    const y = camera.position.y - target.y;
    const feet = Math.atan2(
      distance * 1.75 + y * swing,
      distance * (distance - swing) + y * (y + 1.75),
    );
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
    const spare = Math.atan((0.82 - 0.1 * lift) * halfHeight) - feet;
    if (spare > 0) {
      // Join the two limits with matching slopes (2/5 on each side of
      // equality). The correction is always below both, and a deliberate
      // upward tilt still gets the full angle allowed by the feet.
      const low = Math.min(spare, lead);
      const ratio = low / Math.max(spare, lead);
      const eased = low * (1 - ratio * ratio / 5);
      camera.rotateX(Math.max(Math.min(manual, spare), eased));
    }
  }
  clearEaves(camera.position, target, rise, camera.aspect, camera.zoom);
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
