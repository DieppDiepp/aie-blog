import { perimeter as edge, route } from "./path";
import { zones, type Room } from "./zones";

export type Position = { x: number; z: number };
export type Pose = Position & { yaw: number; heading: number };
export const spawn: Pose = { x: 0, z: 11, yaw: 0, heading: Math.PI };
export { edge };
const dist = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);
export const withinReach = (p: Position) =>
  zones.find((z) => dist(p, z) < z.radius + 2.55)?.id;

// Walk on the deck plane. Character radius is included in the collision circles.
// Project penetration onto the boundary, preserving tangential movement.
export function resolve(p: Position) {
  for (const zone of zones) {
    const d = dist(p, zone);
    if (d >= zone.radius) continue;
    p.x = zone.x + (d ? (p.x - zone.x) / d : 0) * zone.radius;
    p.z = zone.z + (d ? (p.z - zone.z) / d : 1) * zone.radius;
  }
  const radius = Math.hypot(p.x, p.z);
  if (radius > edge) {
    p.x *= edge / radius;
    p.z *= edge / radius;
  }
}

export class Walker {
  pose: Pose;
  velocity = { x: 0, z: 0 };
  keys = new Set<string>();
  stick = { x: 0, z: 0 };
  private path: Position[] = [];
  get goal() {
    return this.path[0] ?? null;
  }
  walkTo(point: Position) {
    const end = { x: point.x, z: point.z };
    resolve(end);
    this.path = route(this.pose, end);
  }
  approach(id: Room) {
    const zone = zones.find((o) => o.id === id);
    if (!zone) return;
    const d = dist(zone, this.pose);
    const k = (zone.radius + 0.85) / d;
    this.walkTo({
      x: zone.x + (this.pose.x - zone.x) * k,
      z: zone.z + (this.pose.z - zone.z) * k,
    });
  }
  stride = 0;
  speed = 0;
  active: Room | undefined;
  constructor(initial: Pose) {
    this.pose = { ...initial };
    resolve(this.pose);
  }
  stop() {
    this.keys.clear();
    this.path = [];
    this.stick.x =
      this.stick.z =
      this.velocity.x =
      this.velocity.z =
      this.speed =
        0;
  }
  step(dt: number) {
    dt = Math.min(0.06, Math.max(0, dt));
    const p = this.pose;
    const axis = (a: string, b: string) =>
      Number(this.keys.has(a) || this.keys.has(b));
    const right =
      axis("d", "arrowright") - axis("a", "arrowleft") + this.stick.x;
    const forward =
      axis("s", "arrowdown") - axis("w", "arrowup") + this.stick.z;
    const sin = Math.sin(p.yaw),
      cos = Math.cos(p.yaw);
    let x = right * cos + forward * sin,
      z = forward * cos - right * sin;
    let pace = this.keys.has("shift") ? 8.5 : 4.5;
    if (right || forward) this.path = [];
    if (this.goal) {
      x = this.goal.x - p.x;
      z = this.goal.z - p.z;
      const distance = Math.hypot(x, z);
      if (this.path.length > 1 && distance < 0.27) {
        this.path.shift();
      }
      if (distance < 0.12) {
        if (this.goal && dist(p, this.goal) < 0.12) this.path.shift();
        x = z = 0;
      } else {
        pace = Math.min(pace, distance * 6);
        x /= distance;
        z /= distance;
      }
    }
    const m = pace / Math.max(1, Math.hypot(x, z));
    const blend = 1 - Math.exp(-dt * 17);
    this.velocity.x += (x * m - this.velocity.x) * blend;
    this.velocity.z += (z * m - this.velocity.z) * blend;
    const oldX = p.x,
      oldZ = p.z;
    p.x += this.velocity.x * dt;
    p.z += this.velocity.z * dt;
    resolve(p);
    const dx = p.x - oldX,
      dz = p.z - oldZ,
      distance = Math.hypot(dx, dz);
    this.speed = dt ? distance / dt : 0;
    if (this.speed > 0.04) {
      const turn = Math.atan2(dx, dz) - p.heading;
      p.heading +=
        Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 17));
      this.stride += distance * 3.15;
    }
    this.active = withinReach(p);
  }
}
