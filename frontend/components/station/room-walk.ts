import * as T from "three";
import { roomFloor } from "./pavilion-size";
import { pavilionScale } from "./zones";
import { entranceYaw, type Landmark } from "./atlas";
import { boomLimit } from "./boom";
import { cycleLength } from "./gait";
import {
  resolve,
  SPRINT,
  type Pose,
  type Position,
  type Walker,
} from "./movement";

const { clamp, lerp, smoothstep } = T.MathUtils;
const wrap = (value: number) => Math.atan2(Math.sin(value), Math.cos(value));
const insideEye = roomFloor + 1.655;
const shoulderHeight = 1.66;
const followDistance = 2.28;
const landingZ = 1.54;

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
    const z = clamp(
      a.z,
      site.id === "sky" ? -0.08 : -0.39,
      2.22 * pavilionScale,
    );
    const w = Math.min(
      1.68 * pavilionScale,
      Math.sqrt(Math.max(0.36, (2.12 * pavilionScale) ** 2 - z * z)),
    );
    place(p, clamp(a.x, -w, w), z);
  }
  return { yaw, place, local, confine };
}

// Sample the outdoor part once, with the same clearance rules as walking.
// Use arc length for both the runner and the eye. A retracting boom can
// move several metres along a tangent while the runner takes a single step.
function approachCurve(
  space: ReturnType<typeof roomSpace>,
  outside: Pose,
  camera: T.PerspectiveCamera,
  focus: number,
  boom: number,
) {
  const { yaw, local, place } = space;
  const start = local(outside);
  const angle = Math.atan2(start.x, start.z);
  const radius = Math.hypot(start.x, start.z);
  const origin = new T.Euler().setFromQuaternion(camera.quaternion, "YXZ");
  // Measure yaw relative to the walker. Angles on either side of the
  // +/- pi seam can be just a few degrees apart behind a building.
  const relative = wrap(origin.y - yaw - angle);
  const approach =
    Math.abs(angle) > 2.58 && Math.abs(angle + relative) > Math.PI
      ? angle - Math.sign(angle) * 2 * Math.PI
      : angle;
  const sweep = approach + relative;
  const staging = lerp(
    Math.min(4.82 * pavilionScale, radius),
    4.82 * pavilionScale,
    smoothstep(Math.abs(angle), 0, 1.2),
  );
  const eye = camera.position;
  const rise = eye.y - focus;
  // Preserve the actual boom length when a bridge tilted the lens or
  // the eaves moved it sideways. Standalone views can infer the length.
  const distance = Number.isFinite(boom)
    ? boom
    : origin.x < -0.6
      ? -rise / Math.tan(origin.x)
      : Math.hypot(eye.x - outside.x, eye.z - outside.z);
  const shiftX = eye.x - outside.x - Math.sin(origin.y) * distance;
  const shiftZ = eye.z - outside.z - Math.cos(origin.y) * distance;
  const tiltCorrection = origin.x + Math.atan2(rise, distance);
  function point(t: number) {
    const swing = approach * (1 - t);
    const r = lerp(radius, staging, t);
    const pos = place({ x: 0, z: 0 }, Math.sin(swing) * r, Math.cos(swing) * r);
    resolve(pos);
    const bearing = yaw + sweep * (1 - t);
    const ux = Math.sin(bearing),
      uz = Math.cos(bearing);
    const arm = lerp(distance, followDistance, t);
    // Ask for full clearance first. boomLimit softens the tangent as a
    // function of reach, so reapplying it to a shortened arm causes a jump.
    const length = t === 0 ? arm : Math.min(arm, boomLimit(pos, ux, uz, 11));
    const height =
      lerp(rise, insideEye - shoulderHeight, t) + (arm - length) * 0.62;
    const lens = new T.Vector3(
      pos.x + ux * length + shiftX * (1 - t),
      lerp(focus, shoulderHeight, t) + height,
      pos.z + uz * length + shiftZ * (1 - t),
    );
    const tilt = -Math.atan2(height, length) + tiltCorrection * (1 - t);
    return { pos, lens, bearing, tilt, t, seconds: 0 };
  }
  const steps = 80;
  const samples = [point(0)];
  for (let i = 1; i <= steps; i++) {
    const a = samples[i - 1],
      b = point(i / steps);
    const run = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
    const pan = Math.hypot(b.bearing - a.bearing, b.tilt - a.tilt);
    // smoothstep's maximum slope is 1.5.
    b.seconds =
      a.seconds +
      1.5 *
        Math.max(
          run / SPRINT,
          a.lens.distanceTo(b.lens) / 18,
          pan / 4,
          0.2 / steps,
        );
    samples.push(b);
  }
  const total = samples[steps].seconds;
  const duration = Math.max(0.76, total);
  function sample(time: number, p: Pose, view: T.PerspectiveCamera) {
    const s = smoothstep(time, -duration, 0) * total;
    let low = 0,
      high = steps;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (samples[middle].seconds < s) low = middle;
      else high = middle;
    }
    const a = samples[low],
      b = samples[high];
    const k = (s - a.seconds) / (b.seconds - a.seconds);
    p.x = lerp(a.pos.x, b.pos.x, k);
    p.z = lerp(a.pos.z, b.pos.z, k);
    p.yaw = lerp(a.bearing, b.bearing, k);
    view.position.lerpVectors(a.lens, b.lens, k);
    view.rotation.set(lerp(a.tilt, b.tilt, k), p.yaw, 0, "YXZ");
    return lerp(a.t, b.t, k);
  }
  return { duration, staging, sample };
}

export function indoorWalk(
  site: Landmark,
  walker: Walker,
  exterior: T.PerspectiveCamera,
  focus = shoulderHeight,
  boom = Infinity,
) {
  const space = roomSpace(site);
  const { yaw, place, local, confine } = space;
  const outside = { ...walker.pose };
  const view = exterior.clone();
  const curve = approachCurve(space, outside, exterior, focus, boom);
  const { duration: alignTime, staging } = curve;
  const crossing = 1.28;
  const target: Pose = place(
    { x: 0, z: 0, yaw, heading: yaw + Math.PI },
    0,
    landingZ,
  );
  let pitch = 0.14,
    desired = yaw;
  let time = -alignTime,
    direction = 1,
    returnRate = 1;
  let closingHeading: number | undefined;
  let closingTime = 0;
  let skipNext = false,
    waiting = false;
  const doorStart = -0.46;
  // Reserve several frames to assemble the first room after a slow
  // download. The shortest approach still begins moving immediately.
  const holdAt = doorStart - 0.16;
  const blend = T.MathUtils.damp;
  function exit() {
    if (direction < 0) return;
    if (time === crossing) {
      Object.assign(target, walker.pose);
      pitch = -view.rotation.x;
      // Allow the lens to turn back to the doorway before it emerges.
      returnRate = lerp(1.32, 1.08, Math.abs(wrap(target.yaw - yaw)) / Math.PI);
    }
    closingTime = Math.min(0.4, time + alignTime);
    direction = -1;
    walker.stop();
  }
  function rotate(dx: number, dy: number) {
    if (time !== crossing || direction < 0) return;
    desired -= dx;
    pitch = clamp(pitch + dy, -0.84, 1.08);
  }
  function tick(dt: number, reduce: boolean, loaded = true) {
    const p = walker.pose;
    const moving = time < crossing || direction < 0;
    const beforeX = p.x,
      beforeZ = p.z;
    view.aspect = exterior.aspect;
    if (moving) {
      const rate = time <= 0 ? 1 : returnRate;
      const next =
        reduce || skipNext
          ? direction > 0
            ? crossing
            : -alignTime
          : clamp(
              time + dt * (direction > 0 ? 1 : -rate),
              -alignTime,
              crossing,
            );
      // Keep the continuous exterior shot up to the first opening.
      // Space and reduced motion remember an instant entry, without
      // flashing an intermediate camera or an unfurnished interior.
      waiting = direction > 0 && !loaded && next >= holdAt;
      if (waiting) {
        if (!reduce && !skipNext) time = holdAt;
      } else {
        time = next;
        skipNext = false;
      }
      let align = 1;
      if (time < 0) {
        align = curve.sample(time, p, view);
      } else {
        // Rise over the traveller and pass her before lowering the eye
        // under the lintel. The guide and sword leave the frustum together.
        const u = time / crossing;
        const pass = 1 - (1 - u) ** 3 * (1 + 3 * u);
        const walk = smoothstep(u, 0.34, 0.92);
        const lift = smoothstep(u, 0, 0.28) * (1 - smoothstep(u, 0.34, 0.73));
        const settle = smoothstep(u, 0.6, 1);
        const dest = local(target);
        const dz = (dest.z - landingZ) * settle;
        place(p, dest.x * settle, lerp(staging, landingZ, walk) + dz);
        place(
          view.position,
          dest.x * settle,
          lerp(staging + followDistance, landingZ, pass) + dz,
        );
        view.position.y = insideEye + 0.65 * lift;
        const turn = smoothstep(u, 0.42, 1);
        p.yaw = yaw + wrap(target.yaw - yaw) * turn;
        view.rotation.set(
          lerp(
            -Math.atan2(insideEye - shoulderHeight, followDistance) -
              0.06 * lift,
            -pitch,
            turn,
          ),
          p.yaw,
          0,
          "YXZ",
        );
      }
      const dx = p.x - beforeX,
        dz = p.z - beforeZ;
      const travel = Math.hypot(dx, dz);
      walker.speed =
        dt > 0 && time > -alignTime && time < crossing ? travel / dt : 0;
      if (walker.speed > 0.04)
        walker.stride += (travel * 2 * Math.PI) / cycleLength(walker.speed);
      const remaining = time + alignTime;
      if (direction < 0 && remaining <= closingTime) {
        closingHeading ??= p.heading;
        p.heading =
          outside.heading +
          wrap(closingHeading - outside.heading) *
            smoothstep(remaining, 0, closingTime);
      } else if (walker.speed > 0.05) {
        p.heading +=
          wrap(Math.atan2(dx, dz) - p.heading) * (1 - Math.exp(-16 * dt));
      }

      view.fov = lerp(exterior.fov, 68, smoothstep(time, -0.26, crossing));
      const frame = exterior.view;
      if (frame?.enabled && align < 1) {
        view.setViewOffset(
          frame.fullWidth,
          frame.fullHeight,
          frame.offsetX * (1 - align),
          frame.offsetY * (1 - align),
          frame.width,
          frame.height,
        );
      } else if (view.view?.enabled) view.clearViewOffset();
      if (time === -alignTime) {
        view.copy(exterior, false);
        Object.assign(p, outside);
      }
      if (time === crossing) {
        Object.assign(p, target);
        walker.indoorBounds = confine;
      }
    } else {
      p.yaw = reduce ? desired : blend(p.yaw, desired, 38, dt);
      walker.step(dt);
      view.position.set(
        p.x,
        insideEye +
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
    get waiting() {
      return waiting;
    },
    get approaching() {
      return direction > 0;
    },
    get inside() {
      return time === crossing && direction > 0;
    },
    get moving() {
      return Boolean(
        time !== crossing ||
          direction < 0 ||
          walker.locomotionActive ||
          Math.abs(desired - walker.pose.yaw) > 0.0001 ||
          Math.abs(view.rotation.x + pitch) > 0.0001,
      );
    },
    // The centre of the walk is the threshold. Drive both directions
    // from the same clock, including an interrupted approach or a skip.
    get aperture() {
      return clamp((time - doorStart) / 0.9, 0, 1);
    },
    get visible() {
      return time < crossing * 0.48;
    },
    get floor() {
      return time < 0
        ? 0
        : roomFloor *
            (1 -
              smoothstep(
                local(walker.pose).z,
                3.49 * pavilionScale,
                Math.min(staging, 4.16 * pavilionScale),
              ));
    },
    get finished() {
      return time === -alignTime && direction < 0;
    },
    get nearDoor() {
      return local(walker.pose).z > 1.86 * pavilionScale;
    },
    get facingDesk() {
      return Math.cos(walker.pose.yaw - yaw) > 0.3;
    },
    skip() {
      skipNext = true;
    },
    dispose() {
      walker.indoorBounds = undefined;
      walker.stop();
      walker.pose = { ...outside };
    },
  };
}
