import * as T from "three";
import type { Pose } from "./movement";
import { cycleLength } from "./gait";
import { piano } from "./piano-place";
import { seatZ } from "./grand-piano";

const { clamp } = T.MathUtils;
const ramp = 0.39;
const standing = seatZ + 0.24;
// Integral of a smoothstep acceleration, then a steady cruise. A longer
// route around the tail should take longer, not make the visitor sprint.
function distance(t: number) {
  if (t >= ramp) return t - 0.5 * ramp;
  const u = t / ramp;
  return ramp * u * u * u * (1 - 0.5 * u);
}

export class BenchWalk {
  readonly pose: Pose = { x: 0, z: 0, yaw: 0, heading: 0 };
  speed = 0;
  stride = 0;
  duration = 0;
  private home = 0;
  private path = new T.CatmullRomCurve3();
  private point = new T.Vector3();
  private ahead = new T.Vector3();
  private behind = new T.Vector3();

  get striding() {
    return this.speed > 0.14;
  }

  begin(start: Pose, stride: number) {
    const { x, z } = piano;
    const side = start.x < x ? -1 : 1;
    const across = Math.abs(start.x - x),
      along = start.z - z;
    const points = [new T.Vector3(start.x, 0, start.z)];
    function via(dx: number, dz: number) {
      points.push(new T.Vector3(x + side * dx, 0, z + dz));
    }
    // Walk around the case, then step sideways into the gap between
    // cushion and keyboard. Lower the hips onto the bench only after stopping.
    if (along > 1.48 && across < 1.36) {
      if (across < 0.8) via(1.19, 1.91);
      via(1.4, 0.86);
    }
    if (along > -0.81) {
      if (along > 1.48) via(1.33, -0.64);
      else via(1.32, -0.8);
    } else if (across < 1.16) via(0.73, -1.54);
    else if (along < -1.41 && across > 1.65) via(1.18, -1.16);
    via(0.64, -0.85);
    via(0, standing);
    this.path = new T.CatmullRomCurve3(points);
    this.duration = Math.max(1.08, ramp + this.path.getLength() / 3.7);
    Object.assign(this.pose, start);
    this.home = start.heading;
    this.stride = stride;
    this.speed = 0;
  }

  step(elapsed: number, dt: number, closing: boolean, reduce: boolean) {
    const { duration, pose, path } = this;
    if (elapsed >= duration) {
      pose.x = piano.x;
      pose.z = piano.z + standing;
      pose.heading = this.speed = 0;
      return;
    }
    const remaining = closing ? elapsed : duration - elapsed;
    const u =
      distance(Math.min(elapsed, duration - elapsed)) / (duration - ramp);
    const t = elapsed <= duration / 2 ? u : 1 - u;
    path.getPointAt(t, this.point);
    const delta = Math.hypot(this.point.x - pose.x, this.point.z - pose.z);
    pose.x = this.point.x;
    pose.z = this.point.z;
    this.speed = reduce || !dt ? 0 : delta / dt;
    if (this.striding)
      this.stride += (delta * 2 * Math.PI) / cycleLength(this.speed);

    // Look slightly ahead through curves. Limit yaw change even if the
    // visitor backs out halfway through the approach.
    let target = closing ? this.home : 0;
    if (remaining > 0.42) {
      const span = 0.26 / path.getLength();
      path.getPointAt(Math.max(0, t - span), this.behind);
      path.getPointAt(Math.min(1, t + span), this.ahead);
      this.ahead.sub(this.behind);
      target = Math.atan2(this.ahead.x, this.ahead.z) + (closing ? Math.PI : 0);
    }
    const turn = target - pose.heading;
    const arc = Math.atan2(Math.sin(turn), Math.cos(turn));
    const limit = 8.4 * dt;
    if (reduce || remaining === 0) {
      pose.heading = target;
      return;
    }
    const ease =
      remaining <= 0.42
        ? Math.max(1 - Math.exp(-9 * dt), dt / (remaining + dt))
        : 1 - Math.exp(-13 * dt);
    pose.heading += clamp(arc * ease, -limit, limit);
  }
}
