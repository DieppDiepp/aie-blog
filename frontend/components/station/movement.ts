import { landing } from "./atlas";
import { DriveKeys } from "./drive-keys";
import { perimeter as edge, route } from "./path";
import { zones, type Room } from "./zones";

export type Position = { x: number; z: number };
export type Pose = Position & { yaw: number; heading: number };
export const spawn: Pose = { x: 0, z: 11, yaw: 0, heading: Math.PI };
export { edge };
const dist = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);
export const RUN = 7.4;
export const SPRINT = 10.6;
export const DASH_SECONDS = 0.22;
const COOLDOWN = 0.65;
export const FLIGHT_TIME = 0.64;
const PEAK = 1.08;
const RECOVERY = 0.18;
// A wider exit radius prevents the interaction panel flickering at the boundary.
export const withinReach = (p: Position, current?: Room) =>
  zones.find((z) => dist(p, z) < z.radius + (current === z.id ? 3 : 2.55))?.id;

// Walk on the deck plane. Character radius is included in the collision circles.
// Project penetration onto the boundary, preserving tangential movement.
export function resolve(p: Position) {
  const radius = Math.hypot(p.x, p.z);
  if (radius > edge) {
    p.x *= edge / radius;
    p.z *= edge / radius;
  }
  for (const zone of zones) {
    const d = dist(p, zone);
    if (d >= zone.radius) continue;
    p.x = zone.x + (d ? (p.x - zone.x) / d : 0) * zone.radius;
    p.z = zone.z + (d ? (p.z - zone.z) / d : 1) * zone.radius;
    if (p.x * p.x + p.z * p.z <= edge * edge) return;
    // Behind a pavilion both constraints can be active. Clamping back to
    // the rim would put the walker inside the building and strand routing.
    // The station footprints are disjoint, so one circle intersection suffices.
    const length = Math.hypot(zone.x, zone.z);
    const along =
      (edge * edge + length * length - zone.radius * zone.radius) /
      (2 * length);
    const side =
      (zone.x * p.z - zone.z * p.x < 0 ? -1 : 1) *
      Math.sqrt(Math.max(0, edge * edge - along * along));
    p.x = (along * zone.x - side * zone.z) / length;
    p.z = (along * zone.z + side * zone.x) / length;
    return;
  }
}

export class Walker {
  pose: Pose;
  velocity = { x: 0, z: 0 };
  keys = new DriveKeys();
  stick = { x: 0, z: 0 };
  private path: Position[] = [];
  get goal() {
    return this.path[0] ?? null;
  }
  // Consumers share the remaining route without copying it every frame.
  get waypoints(): readonly Position[] {
    return this.path;
  }
  get remaining() {
    let from: Position = this.pose,
      length = 0;
    for (const to of this.path) {
      length += dist(from, to);
      from = to;
    }
    return length;
  }
  cancelRoute() {
    // X and a tap on the stick are explicit stops, including between
    // renders. Do not let a cancelled route coast into another prompt.
    if (this.goal) this.speed = this.velocity.x = this.velocity.z = 0;
    this.path.length = 0;
  }
  walkTo(point: Position) {
    this.keys.cancelTaps();
    this.burst = 0;
    const end = { x: point.x, z: point.z };
    resolve(end);
    this.path = route(this.pose, end);
  }
  approach(id: Room) {
    const zone = zones.find((o) => o.id === id);
    if (!zone) return;
    const end = landing(zone);
    this.walkTo(end);
    return end;
  }
  // Keep vertical motion separate from the navigable deck and saved pose.
  // The analytical arc lands at the same time on high and low refresh rates.
  private flight = 0;
  private settling = 0;
  landed = false;
  get airborne() {
    return this.flight > 0;
  }
  get altitude() {
    const t = this.flight / FLIGHT_TIME;
    return 4 * PEAK * t * (1 - t);
  }
  get compression() {
    return this.settling ? Math.sin((Math.PI * this.settling) / RECOVERY) : 0;
  }
  jump() {
    if (this.airborne) return false;
    this.settling = 0;
    this.flight = FLIGHT_TIME;
    return true;
  }
  private burst = 0;
  private dashX = 0;
  private dashZ = 0;
  cooldown = 0;
  get dashRemaining() {
    return this.cooldown / COOLDOWN;
  }
  get sprinting() {
    return (
      this.keys.has("shift") ||
      this.keys.has("rmb") ||
      this.keys.has("touchSprint")
    );
  }
  get dashing() {
    return this.burst > 0;
  }
  // Mouse and touch share the same impulse. Latch direction at click time.
  dash() {
    if (this.cooldown > 0) return false;
    this.readAxes();
    const length = Math.hypot(this.axisX, this.axisZ);
    this.dashX = length > 0.1 ? this.axisX / length : -Math.sin(this.pose.yaw);
    this.dashZ = length > 0.1 ? this.axisZ / length : -Math.cos(this.pose.yaw);
    this.path.length = 0;
    this.burst = DASH_SECONDS;
    this.cooldown = COOLDOWN;
    return true;
  }
  stride = 0;
  speed = 0;
  active: Room | undefined;
  constructor(initial: Pose) {
    this.pose = { ...initial };
    resolve(this.pose);
  }
  // Overlays may resume a planned trip, but must never replay a manual
  // dash, held key or coasting velocity when the user closes the panel.
  suspendControls() {
    this.keys.clear();
    this.stick.x = this.stick.z = 0;
    this.burst = 0;
    if (!this.goal) this.speed = this.velocity.x = this.velocity.z = 0;
  }
  stop() {
    this.cancelRoute();
    this.suspendControls();
    this.cooldown = 0;
    this.flight = this.settling = 0;
    this.landed = false;
  }
  private axisX = 0;
  private axisZ = 0;
  private readAxes() {
    const p = this.pose;
    const axis = (a: string, b: string) =>
      Number(this.keys.has(a) || this.keys.has(b));
    const right =
      axis("d", "arrowright") - axis("a", "arrowleft") + this.stick.x;
    const forward =
      axis("s", "arrowdown") - axis("w", "arrowup") + this.stick.z;
    const sin = Math.sin(p.yaw),
      cos = Math.cos(p.yaw);
    this.axisX = right * cos + forward * sin;
    this.axisZ = forward * cos - right * sin;
  }
  step(dt: number) {
    this.landed = false;
    if (!(dt > 0)) return;
    // Bound work after a stalled frame, but consume the entire normal frame.
    // Split exactly at dash end, including at non-integer frame rates.
    let left = Math.min(0.1, dt);
    this.readAxes();
    while (left > 1e-9) {
      const h = Math.min(
        left,
        1 / 120,
        this.keys.nextRelease,
        this.burst || Infinity,
        this.flight || Infinity,
      );
      this.advance(h);
      if (this.keys.consume(h)) this.readAxes();
      left -= h;
    }
    this.active = withinReach(this.pose, this.active);
  }
  private advance(dt: number) {
    const p = this.pose;
    let x = this.axisX,
      z = this.axisZ;
    let pace = this.sprinting ? SPRINT : RUN;
    if (x || z) this.path.length = 0;
    // Coast through intermediate points instead of braking at every
    // segment. The velocity response rounds off each bend.
    while (this.path.length > 1 && dist(p, this.path[0]) < 0.34)
      this.path.shift();
    if (this.goal) {
      x = this.goal.x - p.x;
      z = this.goal.z - p.z;
      const distance = Math.hypot(x, z);
      if (distance < 0.12) {
        this.path.shift();
        x = z = 0;
      } else {
        if (this.path.length === 1) pace = Math.min(pace, distance * 6);
        x /= distance;
        z /= distance;
      }
    }
    const oldX = p.x,
      oldZ = p.z;
    const bursting = this.dashing;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (bursting) {
      // Integral of a 27 -> 9 m/s burst. Reuse the collision solver below.
      const rate = 9 + (18 * (this.burst - dt * 0.5)) / DASH_SECONDS;
      p.x += this.dashX * rate * dt;
      p.z += this.dashZ * rate * dt;
      this.burst = Math.max(0, this.burst - dt);
      this.velocity.x = this.dashX * RUN;
      this.velocity.z = this.dashZ * RUN;
    } else {
      const m = pace / Math.max(1, Math.hypot(x, z));
      // In free flight the walker carries momentum but can still steer.
      // Assisted routes keep their braking model to avoid overshooting.
      const response =
        this.airborne && !this.goal ? (x || z ? 9 : 18) : x || z ? 23 : 32;
      const blend = 1 - Math.exp(-dt * response);
      const ax = x * m - this.velocity.x,
        az = z * m - this.velocity.z;
      p.x += x * m * dt - (ax * blend) / response;
      p.z += z * m * dt - (az * blend) / response;
      this.velocity.x += ax * blend;
      this.velocity.z += az * blend;
      // Integrate the remaining sub-millimetre tail exactly once before
      // wall resolution. A hard cutoff loses a different distance at each
      // refresh rate and continuous decay invalidates the idle camera.
      if (
        !x &&
        !z &&
        this.velocity.x ** 2 + this.velocity.z ** 2 < 0.015 ** 2
      ) {
        p.x += this.velocity.x / response;
        p.z += this.velocity.z / response;
        this.velocity.x = this.velocity.z = 0;
      }
    }
    const bx = p.x,
      bz = p.z;
    resolve(p);
    // Project out only the velocity blocked by a wall. Retain tangential
    // motion so reversing or peeling off works on the very next step.
    const rx = p.x - bx,
      rz = p.z - bz,
      r2 = rx * rx + rz * rz;
    if (r2 > 1e-16) {
      const v = this.velocity;
      const k = Math.min(0, (rx * v.x + rz * v.z) / r2);
      v.x -= rx * k;
      v.z -= rz * k;
      // Assist shallow steering along facades, without picking a side
      // for a straight-on push, an automatic route or a dash.
      const input = Math.hypot(this.axisX, this.axisZ);
      if (
        input &&
        !bursting &&
        Math.hypot(p.x, p.z) < edge - 0.001 &&
        this.axisX * rx + this.axisZ * rz < 0
      ) {
        const r = Math.sqrt(r2);
        const turn = (rz * this.axisX - rx * this.axisZ) / (r * input);
        if (Math.abs(turn) > 0.01 && Math.abs(turn) < 0.35) {
          const slide =
            (Math.sign(turn) *
              (0.35 - Math.abs(turn)) *
              Math.min(1, input) *
              pace *
              (1 - Math.exp(-23 * dt))) /
            r;
          v.x += rz * slide;
          v.z -= rx * slide;
        }
      }
    }
    const dx = p.x - oldX,
      dz = p.z - oldZ,
      distance = Math.hypot(dx, dz);
    this.speed = dt ? distance / dt : 0;
    if (this.speed > 0.04) {
      const turn = Math.atan2(dx, dz) - p.heading;
      p.heading +=
        Math.atan2(Math.sin(turn), Math.cos(turn)) *
        (1 - Math.exp(-dt * (bursting ? 45 : 23)));
      if (!this.airborne)
        this.stride +=
          Math.min(distance * 1.94, dt * 17) * (bursting ? 0.3 : 1);
    }
    this.settling = Math.max(0, this.settling - dt);
    if (this.airborne) {
      this.flight -= dt;
      if (this.flight < 1e-9) {
        this.flight = 0;
        this.landed = true;
        this.settling = RECOVERY;
      }
    }
  }
}
