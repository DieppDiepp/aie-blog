import { dock, onLand } from "./archipelago";
import { obstacles } from "./chess-place";
import { DanceSequence } from "./dance-sequence";
import { nearbyObstacles } from "./island-paths";
import { landing } from "./atlas";
import { DriveKeys } from "./drive-keys";
import { cycleLength } from "./gait";
import { perimeter as edge, route } from "./path";
import { interactionDistance, zones, type Room } from "./zones";

export type Position = { x: number; z: number };
export type Pose = Position & { yaw: number; heading: number };
export const spawn: Pose = { x: 0, z: 11, yaw: 0, heading: Math.PI };
export { edge };
const dist = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);
export const HEADING_RESPONSE = 23;
export const RUN = 7.4;
export const SPRINT = 10.6;
export const DASH_SECONDS = 0.22;
const COOLDOWN = 0.65;
const indoorHoldSine = Math.sin(Math.PI / 180);
// Ground drag increases with speed, so a short tap is still perceptible
// while a sprint stops within 19 cm. Integrate dv/dt = -a*v - b*v²
// exactly to keep the stopping point independent of the display rate.
function brake(p: Position, v: Position, airborne: boolean, dt: number) {
  if (!v.x && !v.z) return;
  const speed = Math.hypot(v.x, v.z);
  const a = airborne ? 18 : 32;
  const drag = airborne ? 0 : 6 * speed;
  let decay = Math.exp(-a * dt);
  // Fold the sub-millimetre tail into the last step before wall resolution.
  if (speed * decay < 0.015) decay = 0;
  const elapsed = (1 - decay) / a;
  const distancePerSpeed = drag ? Math.log1p(drag * elapsed) / drag : elapsed;
  p.x += v.x * distancePerSpeed;
  p.z += v.z * distancePerSpeed;
  const keep = decay / (1 + drag * elapsed);
  v.x = keep ? v.x * keep : 0;
  v.z = keep ? v.z * keep : 0;
}
export const FLIGHT_TIME = 0.64;
const PEAK = 1.08;
const RECOVERY = 0.18;
// A wider exit radius prevents the interaction panel flickering at the boundary.
export const withinReach = (p: Position, current?: Room) =>
  zones.find(
    (z) => dist(p, z) < z.radius + (current === z.id ? 3 : interactionDistance),
  )?.id;

// Walk on the deck plane. Character radius is included in the collision circles.
// Project penetration onto the boundary, preserving tangential movement.
export function resolve(p: Position) {
  dock(p);
  for (const zone of nearbyObstacles(p)) {
    if (
      Math.abs(p.x - zone.x) >= zone.radius ||
      Math.abs(p.z - zone.z) >= zone.radius
    )
      continue;
    const d = dist(p, zone);
    if (d >= zone.radius) continue;
    p.x = zone.x + (d ? (p.x - zone.x) / d : 0) * zone.radius;
    p.z = zone.z + (d ? (p.z - zone.z) / d : 1) * zone.radius;
    return zone;
  }
}

// A burst can cross both ends of a short chord between physics ticks.
// Sweep against each expanded pavilion, then slide the remaining distance
// on the tangent at first contact. A true tangent must not cancel the dash.
function sweepDash(p: Position, x: number, z: number, ux: number, uz: number) {
  const distance = (p.x - x) * ux + (p.z - z) * uz;
  for (const zone of nearbyObstacles(p)) {
    const dx = zone.x - x,
      dz = zone.z - z;
    const along = dx * ux + dz * uz;
    if (along <= 0 || along > distance + zone.radius) continue;
    const side = dx * uz - dz * ux;
    const chord2 = zone.radius * zone.radius - side * side;
    if (chord2 <= 1e-10) continue;
    const half = Math.sqrt(chord2);
    const contact = Math.max(0, along - half);
    if (contact >= distance) continue;
    const correction =
      ((distance - contact) * half) / (zone.radius * zone.radius);
    p.x += (contact * ux - dx) * correction;
    p.z += (contact * uz - dz) * correction;
    // Projection can land exactly on the circle. Keep that contact even
    // when resolve() no longer sees penetration at the endpoint.
    return zone;
  }
}

// A runner can plant a foot and push back immediately. Remove only
// momentum opposing the requested direction. On a facade, compare with
// the direction the wall actually permits, so reversing a diagonal slide
// doesn't first push the traveller farther along the original tangent.
function pivot(
  p: Position,
  velocity: Position,
  x: number,
  z: number,
  launching: boolean,
) {
  if (velocity.x * x + velocity.z * z >= -1e-9) return;
  // Against a rail the previous slide has only one free axis. An
  // opposing diagonal that still points out of bounds reverses it
  // completely, including at the corner between two rail segments.
  if (!onLand(p.x + x * 0.001, p.z + z * 0.001)) {
    velocity.x = velocity.z = 0;
    return;
  }
  let contact = false;
  for (const zone of nearbyObstacles(p)) {
    const nx = p.x - zone.x,
      nz = p.z - zone.z;
    const d2 = nx * nx + nz * nz;
    if (d2 > zone.radius * zone.radius + 1e-6) continue;
    contact = true;
    const into = Math.min(0, (nx * x + nz * z) / d2);
    x -= into * nx;
    z -= into * nz;
    break;
  }
  // Preserve free jump momentum. At a wall the player can still push
  // away on takeoff instead of carrying an assisted slide into the air.
  if (launching && !contact) return;
  const length2 = x * x + z * z;
  if (length2 < 1e-12) return;
  const against = Math.min(0, (velocity.x * x + velocity.z * z) / length2);
  velocity.x -= against * x;
  velocity.z -= against * z;
}

export class Walker {
  indoorBounds?: {
    confine(p: Position): void;
    cornerSide?(p: Position): number;
    route(from: Position, to: Position): Position[];
  };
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
    this.endBurst();
    if (this.indoorBounds) {
      this.cancelRoute();
      this.path = this.indoorBounds.route(this.pose, point);
      return;
    }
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
    this.dance.cancel();
    this.settling = 0;
    this.flight = FLIGHT_TIME;
    return true;
  }
  readonly dance = new DanceSequence();
  private get canDance() {
    return !(
      this.airborne ||
      this.dashing ||
      this.goal ||
      this.keys.right ||
      this.keys.back ||
      this.stick.x ||
      this.stick.z
    );
  }
  danceStep() {
    return this.canDance && this.dance.press();
  }
  private burst = 0;
  private reserve = 2;
  private queuedDash = false;
  private nextX = 0;
  private nextZ = 0;
  bursts = 0;
  get dashCharges() {
    return this.reserve;
  }
  private endBurst() {
    this.burst = 0;
    if (this.queuedDash) {
      this.queuedDash = false;
      this.reserve = 1;
    }
  }
  private beginBurst(x: number, z: number) {
    this.dashX = x;
    this.dashZ = z;
    this.burst = DASH_SECONDS;
    this.cooldown = COOLDOWN;
    this.bursts++;
    this.dance.cancel();
  }
  private dashX = 0;
  private dashZ = 0;
  cooldown = 0;
  get dashRemaining() {
    return this.reserve ? 0 : this.queuedDash ? 1 : this.cooldown / COOLDOWN;
  }
  get sprinting() {
    return this.keys.has("rmb") || this.keys.has("touchSprint");
  }
  get dashing() {
    return this.burst > 0;
  }
  // Mouse and touch share the same impulse. Latch direction at click time.
  dash() {
    if (!this.reserve) return false;
    this.readAxes();
    const length = Math.hypot(this.axisX, this.axisZ);
    const dx = length > 0.1 ? this.axisX / length : -Math.sin(this.pose.yaw);
    const dz = length > 0.1 ? this.axisZ / length : -Math.cos(this.pose.yaw);
    this.path.length = 0;
    this.reserve--;
    // A fast double click must not truncate the first 220 ms of travel.
    // Sample direction at the press, launch at the exact simulation boundary.
    if (this.dashing) {
      this.queuedDash = true;
      this.nextX = dx;
      this.nextZ = dz;
    } else this.beginBurst(dx, dz);
    return true;
  }
  // The render rig needs to distinguish a driven step from braking.
  get striding() {
    return (
      this.speed > 0.04 &&
      !!(this.goal || this.axisX || this.axisZ || this.dashing)
    );
  }
  stride = 0;
  speed = 0;
  active: Room | undefined;
  constructor(initial: Pose) {
    this.pose = { ...initial };
    resolve(this.pose);
    this.active = withinReach(this.pose);
  }
  relocate(pose: Pose) {
    this.stop();
    this.pose = { ...pose };
    resolve(this.pose);
    // Teleports have no previous interaction radius. A reduced-motion
    // view may park immediately after this first, zero-time paint.
    this.active = withinReach(this.pose);
  }
  // Overlays may resume a planned trip, but must never replay a manual
  // dash, held key or coasting velocity when the user closes the panel.
  suspendControls() {
    if (this.indoorBounds) this.cancelRoute();
    this.blockedYaw = undefined;
    this.railSide = 0;
    this.keys.clear();
    this.stick.x = this.stick.z = 0;
    this.endBurst();
    this.dance.cancel();
    if (!this.goal) this.speed = this.velocity.x = this.velocity.z = 0;
  }
  stop() {
    this.cancelRoute();
    this.suspendControls();
    this.cooldown = 0;
    this.reserve = 2;
    this.dance.reset();
    this.flight = this.settling = 0;
    this.landed = false;
  }
  private axisX = 0;
  private axisZ = 0;
  private right = 0;
  private back = 0;
  private blockedYaw?: number;
  private forward = false;
  private railSide = 0;
  private railYaw = 0;
  private railRetreat = 0;
  private checkedBounds?: Walker["indoorBounds"];
  private checkedX = NaN;
  private checkedZ = NaN;

  // Sprint alone and opposing directions cannot move a stationary body.
  // Once a wall absorbs the whole input, allow the scene to idle until
  // steering or camera yaw changes. Never suppress a slide or a tap.
  get locomotionActive() {
    if (
      this.goal ||
      this.dashing ||
      this.speed > 1e-6 ||
      this.keys.pending ||
      Math.abs(this.velocity.x) + Math.abs(this.velocity.z) > 1e-6
    )
      return true;
    if (!this.keys.size && !this.stick.x && !this.stick.z) return false;
    const right = this.keys.right + this.stick.x,
      back = this.keys.back + this.stick.z;
    return (
      !!(right || back) &&
      (this.blockedYaw !== this.pose.yaw ||
        this.right !== right ||
        this.back !== back)
    );
  }
  // Follow a rim through a shallow join, but never send a forward run
  // back around an island. Reconsider the side when the player turns.
  private slideRail(
    oldX: number,
    oldZ: number,
    tx: number,
    tz: number,
    pace: number,
  ) {
    const p = this.pose;
    const v = this.velocity;
    const turn = tx * this.axisX + tz * this.axisZ;
    const sliding = tx * v.x + tz * v.z;
    if (!this.railSide) {
      this.railYaw = p.yaw;
      this.railSide = turn < -1e-6 ? -1 : 1;
      this.railRetreat = 0;
    }
    const progress =
      (p.x - oldX) * this.axisX + (p.z - oldZ) * this.axisZ;
    this.railRetreat = Math.max(0, this.railRetreat - progress);
    if (
      this.railRetreat > 0.42 ||
      (progress < -1e-8 && turn * this.railSide < -0.3)
    ) {
      // A real dead end. A new heading or a sidestep can leave immediately.
      // Hold the same decision through the remaining physics substeps.
      // Otherwise the second half of a 60 Hz frame can pick the other side.
      this.railRetreat = Infinity;
      this.railYaw = p.yaw;
      p.x = oldX;
      p.z = oldZ;
      v.x = v.z = 0;
      return;
    }
    const extra = Math.max(0, 0.38 * pace - this.railSide * sliding);
    v.x += tx * this.railSide * extra;
    v.z += tz * this.railSide * extra;
  }
  private readAxes() {
    const p = this.pose;
    this.blockedYaw = undefined;
    this.right = this.keys.right + this.stick.x;
    this.back = this.keys.back + this.stick.z;
    // A buffered tap may outlive keyup. Only assist a physical hold.
    this.forward =
      this.back === -1 && !this.right && this.keys.directions === "w";
    if (
      !this.forward ||
      Math.abs(this.railYaw - p.yaw) > 0.08 ||
      (this.railRetreat === Infinity && this.railYaw !== p.yaw)
    )
      this.railSide = 0;
    const sin = Math.sin(p.yaw),
      cos = Math.cos(p.yaw);
    this.axisX = this.right * cos + this.back * sin;
    this.axisZ = this.back * cos - this.right * sin;
  }
  step(dt: number) {
    this.landed = false;
    if (!(dt > 0)) return;
    // Bound work after a stalled frame, but consume the entire normal frame.
    // Split exactly at dash end, including at non-integer frame rates.
    let left = Math.min(0.1, dt);
    if (this.dance.busy) {
      if (this.canDance) this.dance.advance(left);
      else this.dance.cancel();
    }
    // A camera pan needs no collision step at a resolved position.
    // A different room or the outdoor deck always needs a fresh contact.
    // Recheck a held push on any steering change, including camera yaw.
    if (
      this.pose.x === this.checkedX &&
      this.pose.z === this.checkedZ &&
      this.indoorBounds === this.checkedBounds &&
      !this.flight &&
      !this.settling &&
      !this.cooldown &&
      !this.locomotionActive
    )
      return;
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
    this.checkedBounds = this.indoorBounds;
    this.checkedX = this.pose.x;
    this.checkedZ = this.pose.z;
    this.active = withinReach(this.pose, this.active);
  }
  private advance(dt: number) {
    const p = this.pose;
    let x = this.axisX,
      z = this.axisZ;
    let pace = this.indoorBounds ? 2.15 : this.sprinting ? SPRINT : RUN;
    if (x || z) this.path.length = 0;
    // Coast through intermediate points instead of braking at every
    // segment. The velocity response rounds off each bend.
    const turnRadius = this.indoorBounds ? 0.09 : 0.34;
    while (this.path.length > 1 && dist(p, this.path[0]) < turnRadius)
      this.path.shift();
    if (this.goal) {
      x = this.goal.x - p.x;
      z = this.goal.z - p.z;
      const distance = Math.hypot(x, z);
      if (distance < 0.12 && this.path.length === 1) {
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
    let blend = 0;
    if (this.cooldown > 0) {
      this.cooldown -= dt;
      if (this.cooldown < 1e-9) {
        this.cooldown = 0;
        this.reserve = 2;
      }
    }
    if (bursting) {
      // Integral of a 27 -> 9 m/s burst. Reuse the collision solver below.
      const rate = 9 + (18 * (this.burst - dt * 0.5)) / DASH_SECONDS;
      p.x += this.dashX * rate * dt;
      p.z += this.dashZ * rate * dt;
      this.burst -= dt;
      if (this.burst < 1e-9) this.burst = 0;
      this.velocity.x = this.dashX * RUN;
      this.velocity.z = this.dashZ * RUN;
    } else if (!x && !z) {
      brake(p, this.velocity, this.airborne, dt);
    } else {
      // A head-on run has no tangent left after collision. Lean into the
      // nearer side over the last fraction of a stride, before projection
      // can park a held direction. A centred approach passes on the right.
      // Smaller solids and rails are handled on contact below.
      if (
        !this.indoorBounds &&
        !this.airborne &&
        this.speed > 1 &&
        this.forward
      ) {
        const lead = pace * 0.13;
        for (const site of obstacles) {
          const dx = p.x - site.x,
            dz = p.z - site.z;
          const reach = site.radius + lead;
          if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
          if (dx * x + dz * z >= 0) continue;
          const d = Math.hypot(dx, dz);
          if (d >= reach || !d) continue;
          const tangent = (dz * x - dx * z) / d;
          // Only add the missing sideways component on a direct approach.
          const boost = 0.56 - Math.abs(tangent);
          if (boost > 0) {
            const t = Math.min(1, (reach - d) / lead);
            const side = tangent < -1e-8 ? -1 : 1;
            const steer = (side * boost * t * t * (3 - 2 * t)) / d;
            x += dz * steer;
            z -= dx * steer;
          }
          break;
        }
      }
      const m = pace / Math.max(1, Math.hypot(x, z));
      // In free flight the walker carries momentum but can still steer.
      // A rail can bend away from W without the player reversing input.
      // Assisted routes keep their braking model to avoid overshooting.
      if (
        !this.goal &&
        (!this.airborne || this.flight === FLIGHT_TIME) &&
        !this.railSide
      )
        pivot(p, this.velocity, x, z, this.airborne);
      const response = this.airborne && !this.goal ? 9 : 23;
      blend = 1 - Math.exp(-dt * response);
      const ax = x * m - this.velocity.x,
        az = z * m - this.velocity.z;
      p.x += x * m * dt - (ax * blend) / response;
      p.z += z * m * dt - (az * blend) / response;
      this.velocity.x += ax * blend;
      this.velocity.z += az * blend;
    }
    const bx = p.x,
      bz = p.z;
    const swept = bursting && !this.indoorBounds
      ? sweepDash(p, oldX, oldZ, this.dashX, this.dashZ)
      : undefined;
    const wall = this.indoorBounds ? undefined : resolve(p) ?? swept;
    this.indoorBounds?.confine(p);
    // Project out only the velocity blocked by a wall. Retain tangential
    // motion so reversing or peeling off works on the very next step.
    const rx = p.x - bx,
      rz = p.z - bz,
      r2 = rx * rx + rz * rz;
    if (this.indoorBounds || wall || r2 <= 1e-16) this.railSide = 0;
    if (r2 > 1e-16) {
      const v = this.velocity;
      const k = Math.min(0, (rx * v.x + rz * v.z) / r2);
      v.x -= rx * k;
      v.z -= rz * k;
      // Do not reapply the latched dash heading into the wall for the
      // rest of its 220 ms. Keep the projected velocity and cooldown, but
      // let even a one-frame reverse or side step take over immediately.
      if (bursting) this.burst = 0;
      const input = Math.hypot(this.axisX, this.axisZ);
      if (
        input &&
        (this.forward || (!bursting && (this.indoorBounds || wall))) &&
        this.axisX * rx + this.axisZ * rz < 0
      ) {
        const r = Math.sqrt(r2);
        const turn = (rz * this.axisX - rx * this.axisZ) / (r * input);
        const separation = (p.x - oldX) * rx + (p.z - oldZ) * rz;
        // Work from the contact itself, not just the pre-contact speed.
        // A dash, a jump, or even the first step just short of a trunk
        // can consume all normal velocity in one physics tick.
        const sliding = (v.x * rz - v.z * rx) / r;
        const running =
          this.forward &&
          (this.railSide !== 0 ||
            separation < -1e-7 * r ||
            this.speed > 0.04 ||
            Math.abs(sliding) > 0.08);
        const corner = running && this.indoorBounds
          ? this.indoorBounds.cornerSide?.(p)
          : 0;
        if (running && !this.indoorBounds && !wall) {
          this.slideRail(oldX, oldZ, rz / r, -rx / r, pace);
        } else if (corner && corner * turn > -0.035 && Math.abs(turn) < 0.38) {
          const extra = Math.max(0, 0.38 * pace - corner * sliding) * corner / r;
          v.x += rz * extra;
          v.z -= rx * extra;
        } else if (!bursting && this.indoorBounds) {
          // A near-normal push can slide along a desk forever, or creep
          // around the circular wall long after the last visible step.
          // Only park once we're on the surface and within one degree
          // of its normal. A slow, deliberate sidestep still gets through.
          if (
            Math.abs(turn) <= indoorHoldSine &&
            v.x * v.x + v.z * v.z < 0.04 ** 2 &&
            Math.abs(separation) <= 1e-7 * r
          ) {
            p.x = oldX;
            p.z = oldZ;
            v.x = v.z = 0;
          }
        } else if (wall && (!bursting || running)) {
          // Assist shallow steering along outdoor facades.
          // A tiny change of camera yaw used to switch instantly from
          // almost stationary to 35% speed. Ramp up over the first 2°.
          const side = Math.abs(turn);
          const centre = 0.008;
          const gain = running ? 1 : Math.min(1, Math.max(0, (side - centre) / 0.027));
          const assist = 0.35 * gain * gain * (3 - 2 * gain) - side;
          if (
            !running &&
            side <= centre &&
            v.x * v.x + v.z * v.z < 0.12 ** 2 &&
            Math.hypot(oldX - wall.x, oldZ - wall.z) <= wall.radius + 1e-7
          ) {
            // A pixel of mouse jitter should not steer a resting player
            // around a curved wall. Keep an existing slide free to coast.
            p.x = oldX;
            p.z = oldZ;
            v.x = v.z = 0;
          } else if (assist > 0) {
            const direction = side > 1e-6 ? Math.sign(turn) : sliding < -0.01 ? -1 : 1;
            const slide =
              (direction * assist * Math.min(1, input) * pace * (bursting ? 1 : blend)) /
              r;
            v.x += rz * slide;
            v.z -= rx * slide;
          }
        }
      }
    }
    const dx = p.x - oldX,
      dz = p.z - oldZ,
      distance = Math.hypot(dx, dz);
    this.speed = dt ? distance / dt : 0;
    this.blockedYaw =
      r2 > 1e-16 && !bursting && !this.airborne && this.speed <= 1e-6
        ? p.yaw
        : undefined;
    if (this.speed > 0.04) {
      const turn = Math.atan2(dx, dz) - p.heading;
      p.heading +=
        Math.atan2(Math.sin(turn), Math.cos(turn)) *
        (1 - Math.exp(-dt * (bursting ? 45 : HEADING_RESPONSE)));
      if (!this.airborne)
        this.stride +=
          ((distance * 2 * Math.PI) / cycleLength(this.speed)) *
          (bursting ? 0.3 : 1);
    }
    if (this.queuedDash && !this.dashing) {
      this.queuedDash = false;
      this.beginBurst(this.nextX, this.nextZ);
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
