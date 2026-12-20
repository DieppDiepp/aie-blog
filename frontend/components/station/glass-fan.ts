import * as T from "three";
import { assembly } from "./assembly";
import type { poseAt } from "./extraction";
import { alloy, cap, shell, type Metals } from "./metalwork";
import { box, group, part, rigidTools } from "./parts";

// The two sheets share the fixed spindle on the bottom left of the spine.
// Coordinates in the sheet are relative to that spindle. The driver pin
// rides through a real slot in the nearer sheet before it takes the load.
const x = -0.459,
  y = -0.561;
const radius = 1.4,
  start = 0.85,
  stroke = 0.23;
const pin = 0.009,
  channel = 0.012;
const end = start + stroke;
const rise = 0.274;
const px = radius * Math.cos(start),
  py = radius * Math.sin(start);

function track(width: number) {
  // The centre of the pin reaches each end when its side meets the stop.
  const clearance = 2 * Math.asin((channel - pin) / (2 * radius));
  const a = start + clearance,
    b = end - clearance;
  const path = new T.Shape();
  path.absarc(0, 0, radius + width, a, b, false);
  path.absarc(
    radius * Math.cos(b),
    radius * Math.sin(b),
    width,
    b,
    b + Math.PI,
    false,
  );
  path.absarc(0, 0, radius - width, b, a, true);
  path.absarc(
    radius * Math.cos(a),
    radius * Math.sin(a),
    width,
    a + Math.PI,
    a + 2 * Math.PI,
    false,
  );
  path.closePath();
  return path;
}

function windowShape() {
  const left = -0.512 - x,
    right = 0.512 - x,
    top = 0.706 - y,
    bottom = -0.607 - y;
  const cut = 0.038;
  return [
    new T.Vector2(left + cut, bottom),
    new T.Vector2(right - cut, bottom),
    new T.Vector2(right, bottom + cut),
    new T.Vector2(right, top - cut),
    new T.Vector2(right - cut, top),
    new T.Vector2(left + cut, top),
    new T.Vector2(left, top - cut),
    new T.Vector2(left, bottom + cut),
  ];
}

function pane(follower: boolean) {
  const shape = new T.Shape(windowShape());
  const bore = new T.Path();
  bore.absarc(0, 0, 0.023, 0, 2 * Math.PI, true);
  shape.holes.push(bore);
  if (follower) shape.holes.push(track(channel));
  return new T.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: false,
    curveSegments: 8,
  }).translate(0, 0, -0.009);
}

function graduations(frame: T.Group, m: Metals) {
  const { box } = rigidTools();
  const trim = track(0.024);
  trim.holes.push(track(channel));
  part(
    frame,
    new T.ExtrudeGeometry(trim, {
      depth: 0.007,
      bevelEnabled: false,
      curveSegments: 8,
    }),
    m.copper,
    0,
    0,
    0.009,
  );
  for (let i = 0; i <= 16; i++) {
    const a = start + (i * stroke) / 16;
    const tick = group(frame);
    tick.rotation.z = a;
    const major = i % 4 === 0;
    box(
      tick,
      major ? m.lamp : m.iron,
      radius - 0.019,
      0,
      0.017,
      major ? 0.011 : 0.006,
      0.003,
      0.002,
    );
  }
  for (const a of [start, end]) {
    const stop = group(frame);
    stop.rotation.z = a;
    box(stop, m.carbon, radius - 0.045, 0, 0.012, 0.04, 0.019, 0.006);
    cap(stop, m.chrome, radius - 0.053, 0, 0.016, 0.006, 0.002, 6);
  }
}

function rim(frame: T.Group, m: Metals) {
  const { box } = rigidTools();
  const corners = windowShape();
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    box(
      frame,
      m.fire,
      (a.x + b.x) / 2,
      (a.y + b.y) / 2,
      0,
      a.distanceTo(b),
      0.01,
      0.021,
    ).rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
  });
  // Ruling on the exposed edge, terminated in two copper eyelets.
  const trace = -0.482 - x;
  box(frame, m.fire, trace, 0.68, 0.01, 0.004, 1.03, 0.002);
  for (const h of [0.165, 1.195]) {
    cap(frame, m.copper, trace, h, 0.012, 0.015, 0.004, 10);
    cap(frame, m.lamp, trace, h, 0.015, 0.008, 0.002, 10);
  }
  for (let i = 0; i < 12; i++) {
    const long = i % 4 === 0;
    box(
      frame,
      long ? m.lamp : m.fire,
      trace + (long ? 0.022 : 0.014),
      0.82 + i * 0.024,
      0.011,
      long ? 0.041 : 0.022,
      0.004,
      0.002,
    );
  }
  for (let i = 0; i < 3; i++)
    box(
      frame,
      m.lamp,
      0.062 + i * 0.024,
      1.196,
      0.011,
      0.012,
      0.052,
      0.002,
    ).rotation.z = -0.41;
  // A split bronze bushing bears on the central shaft.
  for (const z of [-0.016, 0.01]) {
    const ring = new T.Shape();
    ring.absarc(0, 0, 0.038, 0, Math.PI * 2, false);
    const hole = new T.Path();
    hole.absarc(0, 0, 0.021, 0, Math.PI * 2, true);
    ring.holes.push(hole);
    part(
      frame,
      new T.ExtrudeGeometry(ring, {
        depth: 0.006,
        bevelEnabled: false,
        curveSegments: 8,
      }),
      m.copper,
      0,
      0,
      z,
    );
  }
}

// The chevrons sit level once the two leaves reach their stops. Mount
// them above the inscription, outside the path of the pin and its head.
function tab(frame: T.Group, m: Metals, follower: boolean) {
  const sign = follower ? 1 : -1;
  const mark = group(
    frame,
    follower ? 0.88 : 0.732,
    follower ? 1.209 : 1.2,
    0.01,
  );
  mark.rotation.z = -stroke * (follower ? 1 : 2);
  shell(mark, m.copper, 0, 0, 0.003, 0.137, 0.07, 0.006, 0.014);
  shell(mark, m.carbon, 0, 0, 0.008, 0.129, 0.062, 0.005, 0.012);
  box(mark, m.lamp, -sign * 0.006, 0, 0.012, 0.071, 0.01, 0.003);
  for (const s of [-1, 1])
    box(
      mark,
      m.lamp,
      sign * 0.024,
      s * 0.01,
      0.012,
      0.033,
      0.01,
      0.003,
    ).rotation.z = -sign * s * 0.68;
}

export function glassFan(volume: T.Group) {
  return assembly(assembleFan(volume)).finish();
}

export function* assembleFan(volume: T.Group) {
  const { m, weld } = alloy();
  const glass = new T.MeshStandardMaterial({
    color: 0xf6860a,
    metalness: 0.39,
    roughness: 0.17,
    emissive: 0x703505,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  function leaf(follower: boolean) {
    const pivot = group(volume, x, y, follower ? -0.078 : -0.15);
    const sheet = part(pivot, pane(follower), glass, 0, 0, 0);
    const frame = group(pivot);
    rim(frame, m);
    tab(frame, m, follower);
    if (follower) graduations(frame, m);
    else {
      // The sheet drives the spindle. Its front roller rides between
      // two guides on the back of the fixed inscription.
      cap(frame, m.iron, 0, 0, 0.037, 0.02, 0.136);
      cap(frame, m.copper, 0, 0, -0.026, 0.035, 0.017);
      cap(frame, m.iron, 0, 0, -0.038, 0.024, 0.011, 6);
      cap(frame, m.copper, 0, 0, 0.051, 0.034, 0.008);
      cap(frame, m.chrome, 0, 0, 0.103, 0.022, 0.026);
      // The roller reaches through the near pane and carries a luminous
      // witness mark above the copper slot. Its head clears the front plate.
      cap(frame, m.iron, px, py, 0.014, 0.027, 0.01);
      cap(frame, m.chrome, px, py, 0.021, 0.02, 0.006);
      part(
        frame,
        new T.CylinderGeometry(pin, pin, 0.073, 16),
        m.chrome,
        px,
        py,
        0.059,
      ).rotation.x = Math.PI / 2;
      cap(frame, m.carbon, px, py, 0.098, 0.025, 0.008);
      cap(frame, m.copper, px, py, 0.104, 0.021, 0.005);
      cap(frame, m.lamp, px, py, 0.108, 0.011, 0.003, 10);
    }
    weld(frame);
    return { pivot, sheet };
  }
  const near = leaf(true);
  yield;
  const far = leaf(false);
  function set(
    pose: Pick<ReturnType<typeof poseAt>, "hoist" | "takeUp" | "fan">,
  ) {
    // Show the pin traversing the slot above the opaque inscription.
    // Both sheets return to the bearing seat as the second one engages.
    near.pivot.position.y = far.pivot.position.y =
      y + rise * (pose.hoist - pose.fan);
    near.pivot.rotation.z = stroke * pose.fan;
    far.pivot.rotation.z = stroke * (pose.takeUp + pose.fan);
  }
  // Only the exposed strip changes articles. Cast against the actual
  // moving planes, front to back, keeping the engraved face for reading.
  const local = new T.Ray(),
    inverse = new T.Matrix4(),
    point = new T.Vector3();
  const plane = new T.Plane(new T.Vector3(0, 0, 1), -0.009);
  function exposed(ray: T.Ray, pivot: T.Group) {
    local.copy(ray).applyMatrix4(inverse.copy(pivot.matrixWorld).invert());
    if (local.direction.z >= 0 || !local.intersectPlane(plane, point))
      return false;
    const u = point.x + x,
      v = point.y + y;
    if (Math.abs(u) > 0.512 || v > 0.706 || Math.abs(u) + v > 1.18 || v < 0.41)
      return false;
    return point.applyMatrix4(pivot.matrix).y > 0.715;
  }
  function pick(ray: T.Ray) {
    if (exposed(ray, near.pivot)) return 1;
    if (exposed(ray, far.pivot)) return -1;
  }
  return { near, far, set, pick };
}

// Weld the stationary guides into the existing spine batch.
export function fanGuide(
  binding: T.Group,
  steel: T.Material,
  brass: T.Material,
) {
  for (const sign of [-1, 1]) {
    box(
      binding,
      steel,
      x + sign * 0.034,
      y + rise / 2,
      -0.033,
      0.022,
      rise + 0.044,
      0.021,
    );
    box(
      binding,
      brass,
      x + sign * 0.027,
      y + rise / 2,
      -0.045,
      0.008,
      rise + 0.044,
      0.005,
    );
    box(
      binding,
      steel,
      x,
      y + rise / 2 + sign * (rise / 2 + 0.028),
      -0.035,
      0.091,
      0.012,
      0.025,
    );
  }
}
