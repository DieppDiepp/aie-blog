import * as T from "three";
import { roomFloor } from "./pavilion-size";
import { pavilionScale } from "./zones";
import { entranceYaw, type Landmark } from "./atlas";
import { boomLimit } from "./boom";
import { Lens } from "./lens";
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
const indoorFov = 68;
const halfSpan = Math.tan(T.MathUtils.degToRad(indoorFov / 2));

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
  // Keep the aisle behind the instruments open. Only the wall fittings
  // grow with the shell. The human-height desks have a fixed footprint.
  const radius = 1.94 * pavilionScale;
  const { left, right, front, back } =
    site.id === "sky"
      ? { left: -2.78, right: 1.3, back: -2.58, front: -0.02 }
      : { left: -1.69, right: 1.69, back: -2.07, front: -0.36 };
  function confine(p: Position) {
    const a = local(p);
    const d = Math.hypot(a.x, a.z);
    if (d > radius) {
      a.x *= radius / d;
      a.z *= radius / d;
    }
    if (a.x > left && a.x < right && a.z > back && a.z < front) {
      const nearest = Math.min(
        a.x - left,
        right - a.x,
        front - a.z,
        a.z - back,
      );
      if (nearest === front - a.z) a.z = front;
      else if (nearest === a.z - back) a.z = back;
      else a.x = nearest === a.x - left ? left : right;
    }
    place(p, a.x, a.z);
  }
  // From each desk face, +1 is right as seen by someone facing it.
  // Keep a centred approach parked at the work surface. Within one
  // short step of a corner, a continued run can clear the nearer end.
  function cornerSide(p: Position) {
    const a = local(p);
    const x = a.x - left,
      z = a.z - back;
    const end = (t: number, length: number) =>
      t < 0.55 ? -1 : length - t < 0.55 ? 1 : 0;
    if (Math.abs(a.z - front) < 1e-6) return end(x, right - left);
    if (Math.abs(a.z - back) < 1e-6) return -end(x, right - left);
    if (Math.abs(a.x - right) < 1e-6) return -end(z, front - back);
    if (Math.abs(a.x - left) < 1e-6) return end(z, front - back);
    return 0;
  }
  const span = (u: Position, v: Position) => Math.hypot(u.x - v.x, u.z - v.z);
  function clear(u: Position, v: Position) {
    const epsilon = 1e-6;
    if (
      Math.max(u.x, v.x) <= left + epsilon ||
      Math.min(u.x, v.x) >= right - epsilon ||
      Math.max(u.z, v.z) <= back + epsilon ||
      Math.min(u.z, v.z) >= front - epsilon
    )
      return true;
    // The line normal is the last separating axis after X and Z.
    const nx = v.z - u.z,
      nz = u.x - v.x;
    const offset =
      nx * (u.x - (left + right) / 2) + nz * (u.z - (back + front) / 2);
    return (
      2 * Math.abs(offset) >=
      Math.abs(nx) * (right - left) + Math.abs(nz) * (front - back)
    );
  }
  // A convex floor with one rectangular workstation needs at most two
  // adjacent corners. Plan only on a floor tap or when leaving the room.
  function detour(a: Position, b: Position, leaving = false) {
    if (clear(a, b)) return [];
    const gap = 0.09;
    // Keep the first leg level if we're already against the back edge.
    const rear = leaving ? clamp(a.z, back - gap, back) : back - gap;
    const corners = [
      { x: left - gap, z: front + gap },
      { x: right + gap, z: front + gap },
      { x: right + gap, z: rear },
      { x: left - gap, z: rear },
    ];
    let best = Infinity,
      via: Position[] = [];
    for (const c of corners) {
      if (!clear(a, c)) continue;
      for (const d of corners) {
        if ((c.x !== d.x && c.z !== d.z) || !clear(d, b)) continue;
        const length = span(a, c) + span(c, d) + span(d, b);
        if (length < best) {
          best = length;
          via = c === d ? [c] : [c, d];
        }
      }
    }
    return via;
  }
  function route(from: Position, to: Position) {
    const end = { x: to.x, z: to.z };
    confine(end);
    const a = local(from),
      b = local(end);
    if (span(a, b) < 0.18) return [];
    return [...detour(a, b).map((p) => place(p, p.x, p.z)), end];
  }
  function aisle(p: Position) {
    const origin = local(p);
    // Join the doorway track at our current depth if we already passed
    // the landing. Returning to the desk first would reverse the walk.
    const joinZ = Math.max(landingZ, origin.z);
    const end = { x: 0, z: joinZ };
    const path = [origin, ...detour(origin, end, true), end];
    const points = [origin];
    const segments = 10;
    for (let i = 1; i < path.length - 1; i++) {
      const a = path[i - 1],
        c = path[i],
        b = path[i + 1];
      const before = span(a, c),
        after = span(c, b);
      // Round each turn once, before playback. Shorten the tangents if
      // any chord of the sampled Bézier would cut into the furniture.
      const start = points.length;
      let trim = Math.min(1, before * 0.49, after * 0.49);
      while (trim > 0.02) {
        const u = trim / before,
          v = trim / after;
        for (let j = 0; j <= segments; j++) {
          const t = j / segments,
            l = u * (1 - t) ** 2,
            r = v * t ** 2;
          const q = {
            x: c.x + l * (a.x - c.x) + r * (b.x - c.x),
            z: c.z + l * (a.z - c.z) + r * (b.z - c.z),
          };
          if (!clear(points[points.length - 1], q)) break;
          points.push(q);
        }
        if (points.length === start + segments + 1) break;
        points.length = start;
        trim *= 0.7;
      }
      if (points.length === start) points.push(c);
    }
    points.push(end);
    let distance = 0;
    const lengths = points.map((q, i) => {
      if (i) distance += span(q, points[i - 1]);
      return distance;
    });
    function sample(t: number, out: Position) {
      const along = distance * t;
      let j = 1;
      while (j < points.length - 1 && lengths[j] < along) j++;
      const a = points[j - 1],
        b = points[j];
      const k = (along - lengths[j - 1]) / (lengths[j] - lengths[j - 1] || 1);
      place(out, lerp(a.x, b.x, k), lerp(a.z, b.z, k));
    }
    return { distance, sample, joinZ };
  }
  return { yaw, place, local, confine, cornerSide, route, aisle };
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

// The taller displays sit inside the desk collider. Limit the boom
// against their silhouettes even when walking behind the worktop.
// Each profile is [center x, center z, half width, half depth, slope].
// Lower equipment allows a longer boom along the lifted sight line.
const displays = {
  lab: [0, -1.59, 0.83, 0.16, 0.95],
  plaza: [0, -1.42, 0.65, 0.19, 1.22],
  desk: [0.47, -1.35, 0.8, 0.13, 2.38],
  sky: [-1.65, -1.36, 0.81, 0.37, 1.4],
} as const;

function displayLimit(
  site: Landmark,
  x: number,
  z: number,
  dx: number,
  dz: number,
) {
  if (site.id === "core") return 1;
  const [cx, cz, width, depth, slope] = displays[site.id];
  let range = 1;
  // Probe along the uncompressed boom. A soft border wider than the
  // spacing between probes avoids a snap at the edge of a thin screen.
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    if (t * slope >= range) break;
    const u = Math.max(0, Math.abs(x + dx * t - cx) - width);
    const v = Math.max(0, Math.abs(z + dz * t - cz) - depth);
    const clear = smoothstep(Math.sqrt(u * u + v * v), 0.13, 0.72);
    range = Math.min(range, lerp(t * slope, 1, clear));
  }
  // Keep half a metre of horizontal separation even at the back rail.
  return Math.max(0.19, range);
}

export function indoorWalk(
  site: Landmark,
  walker: Walker,
  exterior: T.PerspectiveCamera,
  focus = shoulderHeight,
  boom = Infinity,
) {
  const space = roomSpace(site);
  const { yaw, place, local } = space;
  const outside = { ...walker.pose };
  const view = exterior.clone();
  // A separate optical zoom leaves the boom contact, the door shot and
  // the saved plaza framing alone, even when pressed against a bookcase.
  const lens = new Lens();
  const curve = approachCurve(space, outside, exterior, focus, boom);
  const { duration: alignTime, staging } = curve;
  const crossing = Math.max(1.28, (1.5 * (staging - landingZ)) / 8.4);
  const target: Pose = place(
    { x: 0, z: 0, yaw, heading: yaw + Math.PI },
    0,
    landingZ,
  );
  let pitch = 0,
    desired = yaw;
  let time = -alignTime,
    direction = 1;
  let closingHeading: number | undefined;
  let closingTime = 0;
  let skipNext = false,
    waiting = false;
  const doorStart = -0.56;
  // Reserve several frames to assemble the first room after a slow
  // download. The shortest approach still begins moving immediately.
  const holdAt = doorStart - 0.16;
  const blend = T.MathUtils.damp;
  // The camera rides above the worktop. Pull it in and tilt down
  // as the player backs towards a bookcase, keeping the head in frame.
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const armLength = 2.63;
  function shoulderOffset() {
    return 0.6 * Math.min(1, view.aspect);
  }
  function wallLimit(dx: number, dz: number, vx: number, vz: number) {
    const n = vx * vx + vz * vz;
    const base = dx * vx + dz * vz;
    const limit = 2.22 * pavilionScale;
    const reach =
      (Math.sqrt(
        Math.max(0, base * base + n * (limit ** 2 - dx * dx - dz * dz)),
      ) -
        base) /
      n;
    // Blend into the wall limit before the arm hits a tangent. At the
    // centre and on the landing the full shoulder view stays unchanged.
    const margin = 0.4 * smoothstep(dx * dx + dz * dz, 1.6 ** 2, 3.8 ** 2);
    if (reach >= 1 + margin) return 1;
    if (reach <= 1 - margin) return Math.max(0, reach);
    return 1 - (1 + margin - reach) ** 2 / (4 * margin);
  }
  function cameraHeight(reach: number) {
    return roomFloor + 2.38 + 0.65 * (1 - smoothstep(reach, 0.24, 1));
  }
  function follow(p: Pose, tilt: number, zoom: number) {
    const s = Math.sin(p.yaw),
      c = Math.cos(p.yaw);
    const dx = p.x - site.x,
      dz = p.z - site.z;
    const shoulder = shoulderOffset();
    const vx = s * armLength + c * shoulder,
      vz = c * armLength - s * shoulder;
    const reach = Math.min(
      wallLimit(dx, dz, vx, vz),
      displayLimit(
        site,
        cos * dx - sin * dz,
        sin * dx + cos * dz,
        cos * vx - sin * vz,
        sin * vx + cos * vz,
      ),
    );
    const height = cameraHeight(reach) + 0.46 * Math.max(0, tilt);
    view.position.set(p.x + reach * vx, height, p.z + reach * vz);
    const depth = reach * armLength;
    const aim = Math.atan2(height - roomFloor - 1.24, depth);
    let offset = tilt * lerp(0.09, 0.48, reach);
    if (offset > 0) {
      // Keep the crown below the top edge when looking down at the floor.
      // Ease the last part of the pitch range instead of hitting a hard stop.
      const crown = Math.atan2(height - roomFloor - 1.9, depth);
      const limit = Math.atan((0.9 * halfSpan) / zoom) + crown - aim;
      const ease = limit * 0.3;
      const excess = offset - (limit - ease);
      if (excess > 0) offset = limit - (ease * ease) / (ease + excess);
    }
    view.rotation.set(-aim - offset, p.yaw, 0, "YXZ");
    view.fov =
      zoom === 1
        ? indoorFov
        : T.MathUtils.radToDeg(2 * Math.atan(halfSpan / zoom));
  }
  const turnRate = 11;
  let faceDoor = false;
  let retreat: ReturnType<typeof space.aisle> | undefined;
  let retrace = 0,
    departure = 0,
    departureYaw = 0;
  function exit() {
    if (direction < 0) return;
    if (time === crossing) {
      pitch = appliedPitch;
      retreat = space.aisle(walker.pose);
      departureYaw = wrap(walker.pose.yaw - yaw);
      // From the landing there may be no lateral walk or camera turn.
      // Give the body time to pivot before accelerating through the gate.
      faceDoor = retreat.distance < 0.18;
      departure = Math.max(
        faceDoor
          ? (Math.abs(wrap(walker.pose.heading - yaw)) - 0.5) / turnRate
          : 0,
        retreat.distance / 4.5,
        Math.abs(departureYaw) / 2.45,
        Math.abs(pitch) * 0.5,
        Math.abs(lens.value - 1) * 1.1,
      );
      retrace = departure;
    }
    closingTime = Math.min(0.4, time + alignTime);
    direction = -1;
    walker.stop();
  }
  let appliedPitch = 0;
  function rotate(dx: number, dy: number) {
    if (time !== crossing || direction < 0) return;
    desired -= dx;
    pitch = clamp(pitch + dy, -0.74, 0.84);
  }
  function tick(dt: number, reduce: boolean, loaded = true) {
    const p = walker.pose;
    const moving = time < crossing || direction < 0;
    const beforeX = p.x,
      beforeZ = p.z;
    view.aspect = exterior.aspect;
    if (moving) {
      const returning = retrace > 0;
      if (returning)
        retrace = reduce || skipNext ? 0 : Math.max(0, retrace - dt);
      const rate = time <= 0 ? 1 : 1.14;
      const next =
        reduce || skipNext
          ? direction > 0
            ? crossing
            : -alignTime
          : clamp(
              time + (returning ? 0 : dt) * (direction > 0 ? 1 : -rate),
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
      view.fov = lerp(
        exterior.fov,
        indoorFov,
        smoothstep(time, -0.26, crossing),
      );
      let align = 1;
      if (time < 0) {
        align = curve.sample(time, p, view);
      } else if (retrace > 0) {
        const t = smoothstep(1 - retrace / departure, 0, 1);
        retreat!.sample(t, p);
        p.yaw = yaw + departureYaw * (1 - t);
        follow(p, pitch * (1 - t), lerp(lens.value, 1, t));
      } else {
        // Both actor and camera cross the actual open gate. Settle onto
        // the shoulder only after the camera clears the door jambs.
        const u = smoothstep(time, 0, crossing);
        const joinZ = retreat?.joinZ ?? landingZ;
        const z = lerp(staging, joinZ, u);
        place(p, 0, z);
        p.yaw = yaw;
        // Start with the same wall-limited boom as the last indoor
        // frame. Let it extend through the open gate as we walk out.
        const offset = shoulderOffset();
        const reach =
          joinZ > landingZ ? wallLimit(0, joinZ, offset, armLength) : 1;
        const clearance = 2.45 * pavilionScale - followDistance - landingZ;
        const shoulder = smoothstep(
          z,
          joinZ,
          joinZ + clearance + 2 * (1 - reach),
        );
        const arm = lerp(armLength * reach, followDistance, shoulder);
        const height = lerp(cameraHeight(reach), insideEye, shoulder);
        const side = offset * reach * (1 - shoulder);
        place(view.position, side, z + arm);
        view.position.y = height;
        view.rotation.set(
          -Math.atan2(
            height - lerp(roomFloor + 1.24, shoulderHeight, shoulder),
            arm,
          ),
          yaw,
          0,
          "YXZ",
        );
      }
      const dx = p.x - beforeX,
        dz = p.z - beforeZ;
      const travel = Math.hypot(dx, dz);
      walker.speed =
        dt > 0 && time > -alignTime && (time < crossing || retrace > 0)
          ? travel / dt
          : 0;
      if (walker.speed > 0.04)
        walker.stride += (travel * 2 * Math.PI) / cycleLength(walker.speed);
      const remaining = time + alignTime;
      if (direction < 0 && remaining <= closingTime) {
        closingHeading ??= p.heading;
        p.heading =
          outside.heading +
          wrap(closingHeading - outside.heading) *
            smoothstep(remaining, 0, closingTime);
      } else {
        const liningUp =
          direction > 0 && time > -0.35 && time < 0 && walker.speed < 1.15;
        const bearing =
          returning && faceDoor
            ? yaw
            : liningUp
              ? target.heading
              : walker.speed > 0.05
                ? Math.atan2(dx, dz)
                : p.heading;
        const turn = wrap(bearing - p.heading) * (1 - Math.exp(-16 * dt));
        p.heading += clamp(turn, -turnRate * dt, turnRate * dt);
      }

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
      if (time === crossing && direction > 0) {
        Object.assign(p, target);
        walker.indoorBounds = space;
      }
    } else {
      p.yaw = reduce ? desired : blend(p.yaw, desired, 38, dt);
      walker.step(dt);
      lens.step(dt, reduce);
      follow(p, pitch, lens.value);
      appliedPitch = pitch;
    }
    view.updateProjectionMatrix();
    view.updateMatrixWorld();
    return view;
  }
  return {
    site,
    outside,
    view,
    lens,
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
          lens.moving ||
          walker.locomotionActive ||
          Math.abs(desired - walker.pose.yaw) > 0.0001 ||
          appliedPitch !== pitch,
      );
    },
    // The centre of the walk is the threshold. Drive both directions
    // from the same clock, including an interrupted approach or a skip.
    get aperture() {
      return clamp((time - doorStart) / -doorStart, 0, 1);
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
      return local(walker.pose).z > 1.57 * pavilionScale;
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
