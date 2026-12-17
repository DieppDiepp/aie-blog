import * as T from "three";
import { entranceYaw, type Landmark } from "./atlas";
import type { Pose, Position, Walker } from "./movement";

const { clamp, lerp, smoothstep } = T.MathUtils;
const wrap = (value: number) => Math.atan2(Math.sin(value), Math.cos(value));
export const roomFloor = 0.42;

// Local +Z always points out of the door. Neither the outdoor collision
// circles nor a saved deck pose should ever see interior coordinates.
export function roomSpace(site: Landmark) {
  const yaw = entranceYaw(site),
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  function place<P extends Position>(out: P, x: number, z: number) {
    out.x = site.x + c * x + s * z;
    out.z = site.z - s * x + c * z;
    return out;
  }
  function local(p: Position) {
    const x = p.x - site.x,
      z = p.z - site.z;
    return { x: c * x - s * z, z: s * x + c * z };
  }
  function confine(p: Position) {
    const a = local(p);
    const z = clamp(a.z, site.id === "sky" ? -0.08 : -0.39, 2.22);
    const w = Math.min(1.68, Math.sqrt(Math.max(0.36, 2.12 ** 2 - z * z)));
    place(p, clamp(a.x, -w, w), z);
  }
  return { yaw, place, local, confine };
}

export function indoorWalk(
  site: Landmark,
  walker: Walker,
  exterior: T.PerspectiveCamera,
) {
  const { yaw, place, local, confine } = roomSpace(site);
  const outside = { ...walker.pose };
  const start = local(outside),
    eye = local(exterior.position);
  const origin = exterior.clone(),
    view = exterior.clone();
  const doorway = place(new T.Vector3(), 0, 2.72);
  doorway.y = 1.72;
  const approach = Math.atan2(start.x, start.z),
    radius = Math.hypot(start.x, start.z);
  const angle = Math.atan2(eye.x, eye.z),
    distance = Math.hypot(eye.x, eye.z);
  const target: Pose = place(
    { x: 0, z: 0, yaw, heading: yaw + Math.PI },
    0,
    1.54,
  );
  const from = view.position.clone();
  let pitch = 0.14,
    desired = yaw;
  let t = 0,
    direction = 1;
  const blend = T.MathUtils.damp;
  function exit() {
    if (direction < 0) return;
    if (t === 1) {
      Object.assign(target, walker.pose);
      desired = target.yaw;
    }
    direction = -1;
    walker.stop();
  }
  function rotate(dx: number, dy: number) {
    if (t !== 1 || direction < 0) return;
    desired -= dx;
    pitch = clamp(pitch + dy, -0.84, 1.08);
  }
  function tick(dt: number, reduce: boolean) {
    const p = walker.pose;
    const moving = t < 1 || direction < 0;
    const beforeX = p.x,
      beforeZ = p.z;
    view.aspect = exterior.aspect;
    view.clearViewOffset();
    if (moving) {
      t = reduce
        ? Number(direction > 0)
        : clamp(t + (dt * direction) / (direction > 0 ? 2.12 : 1.62), 0, 1);
      const align = smoothstep(t, 0, 0.47);
      const pass = smoothstep(t, 0.32, 1);
      const swing = approach * (1 - align);
      const r = lerp(lerp(radius, 4.82, align), 1.54, pass);
      const dest = local(target);
      const settle = smoothstep(t, 0.81, 1);
      place(
        p,
        Math.sin(swing) * r + dest.x * settle,
        Math.cos(swing) * r + (dest.z - 1.54) * settle,
      );
      p.yaw =
        outside.yaw +
        wrap(yaw - outside.yaw) * align +
        wrap(target.yaw - yaw) * settle;
      const dx = p.x - beforeX,
        dz = p.z - beforeZ;
      walker.speed = dt > 0 && t > 0 && t < 1 ? Math.hypot(dx, dz) / dt : 0;
      walker.stride += Math.hypot(dx, dz) * 3.2;
      if (walker.speed > 0.05)
        p.heading +=
          wrap(Math.atan2(dx, dz) - p.heading) * Math.min(1, 16 * dt);
      p.heading += wrap(target.heading - p.heading) * settle;
      const bearing = angle * (1 - align);
      const boom = lerp(
        lerp(distance, 7.1, align),
        1.54,
        smoothstep(t, 0.47, 1),
      );
      place(
        view.position,
        Math.sin(bearing) * boom + dest.x * settle,
        Math.cos(bearing) * boom + (dest.z - 1.54) * settle,
      );
      view.position.y = lerp(from.y, 2.075, align);
      view.lookAt(doorway);
      view.quaternion.slerp(origin.quaternion, 1 - smoothstep(t, 0, 0.31));
      view.quaternion.slerp(
        new T.Quaternion().setFromEuler(
          new T.Euler(-pitch, target.yaw, 0, "YXZ"),
        ),
        smoothstep(t, 0.53, 0.79),
      );
      view.fov = lerp(origin.fov, 68, smoothstep(t, 0.28, 0.96));
      if (t === 0) {
        view.copy(origin, false);
        Object.assign(p, outside);
      }
      if (t === 1) {
        Object.assign(p, target);
        walker.indoorBounds = confine;
      }
    } else {
      p.yaw = reduce ? desired : blend(p.yaw, desired, 38, dt);
      walker.step(dt);
      view.position.set(
        p.x,
        2.075 +
          (reduce
            ? 0
            : Math.sin(walker.stride * 2) * 0.009 * Math.min(1, walker.speed)),
        p.z,
      );
      view.rotation.set(-pitch, p.yaw, 0, "YXZ");
      view.fov = 68;
    }
    view.updateProjectionMatrix();
    view.updateMatrixWorld();
    return view;
  }
  return {
    site,
    outside,
    view,
    rotate,
    exit,
    tick,
    get inside() {
      return t === 1 && direction > 0;
    },
    get moving() {
      return Boolean(
        t !== 1 ||
          direction < 0 ||
          walker.keys.size ||
          walker.stick.x ||
          walker.stick.z ||
          walker.speed > 0.005 ||
          Math.abs(desired - walker.pose.yaw) > 0.0001 ||
          Math.abs(view.rotation.x + pitch) > 0.0001,
      );
    },
    get visible() {
      return t < 0.73;
    },
    get floor() {
      return roomFloor * (1 - smoothstep(local(walker.pose).z, 3.49, 4.16));
    },
    get finished() {
      return t === 0 && direction < 0;
    },
    get nearDoor() {
      return local(walker.pose).z > 1.86;
    },
    get facingDesk() {
      return Math.cos(walker.pose.yaw - yaw) > 0.3;
    },
    skip() {
      t = direction > 0 ? 0.99999 : 0.00001;
    },
    dispose() {
      walker.indoorBounds = undefined;
      walker.stop();
      walker.pose = { ...outside };
    },
  };
}
