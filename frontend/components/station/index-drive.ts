import * as T from "three";
import { assembly } from "./assembly";
import { alloy, cap, shell, type Metals } from "./metalwork";
import { group, part, rigidTools } from "./parts";
import type { poseAt } from "./extraction";

// The right spindle drives the vertical shaft through a right-angle gearbox.
// Radii are measured at the pitch circles, in carriage coordinates (metres).
const tau = 2 * Math.PI;
const crownTeeth = 40,
  motorTeeth = 12,
  pairTeeth = 16;
const crownRadius = 0.36,
  motorRadius = (crownRadius * motorTeeth) / crownTeeth;
const frontRadius = 0.09,
  spindleZ = Math.sqrt((crownRadius + motorRadius) ** 2 - frontRadius ** 2);
const contact = Math.atan2(frontRadius, spindleZ);
const shaftY = -0.754,
  faceY = -0.858;

function wheel(g: T.Group, m: Metals, r: number, n: number) {
  const { box } = rigidTools();
  const pitch = (tau * r) / n;
  const height = pitch * 0.46;
  // A narrow tip clears the opposing root. Widen the flank near its
  // own hub so the extrusion stays anchored even on a 12-tooth wheel.
  const tooth = new T.BoxGeometry(pitch * 0.44, height * 1.15, 0.026);
  const points = tooth.attributes.position;
  for (let i = 0; i < points.count; i++) {
    if (points.getY(i) > 0) points.setX(i, points.getX(i) * 0.62);
  }
  tooth.computeVertexNormals();
  cap(g, m.carbon, 0, 0, 0, r - height * 0.55, 0.034, n * 2);
  cap(g, m.iron, 0, 0, 0.017, r - height * 0.72, 0.004, n * 2);
  cap(g, m.void, 0, 0, 0.02, r * 0.68, 0.003, n);
  for (let i = 0; i < n; i++) {
    const s = group(g);
    s.rotation.z = (i * tau) / n;
    part(s, tooth, m.copper, 0, r - 0.11 * height, 0);
    if (i % 4 === 0) {
      box(s, m.iron, 0, r * 0.47, 0.022, r * 0.12, r * 0.5, 0.004);
      box(s, i ? m.chrome : m.red, 0, r * 0.75, 0.02, r * 0.1, r * 0.11, 0.003);
    }
  }
}

// Each half first rises out of a recess, then follows the cross-slide.
// Both halves use one set of vertex buffers and a mirrored transform.
function panel(m: Metals) {
  const { box } = rigidTools();
  const door = new T.Group();
  shell(door, m.carbon, 0.242, 0, 0, 0.453, 0.204, 0.036, 0.025);
  shell(door, m.white, 0.242, 0, 0.017, 0.443, 0.192, 0.023, 0.029);
  box(door, m.iron, 0.232, -0.059, 0.029, 0.33, 0.003, 0.002);
  box(door, m.iron, 0.232, 0.06, 0.029, 0.33, 0.003, 0.002);
  for (let i = 0; i < 3; i++)
    box(
      door,
      m.red,
      0.075 + 0.038 * i,
      0,
      0.03,
      0.022,
      0.084,
      0.003,
    ).rotation.z = -0.46;
  for (let i = 0; i < 5; i++)
    box(
      door,
      m.void,
      0.253 + 0.023 * i,
      -0.024,
      0.03,
      0.012,
      0.041,
      0.004,
    ).rotation.z = -0.46;
  for (const y of [-0.051, 0.051]) {
    cap(door, m.carbon, 0.42, y, 0.03, 0.014, 0.004, 10);
    cap(door, m.chrome, 0.42, y, 0.033, 0.009, 0.002, 6);
    cap(door, m.void, 0.42, y, 0.035, 0.005, 0.001, 6);
  }
  for (const y of [-0.078, 0.078]) {
    cap(door, m.chrome, 0.23, y, -0.073, 0.016, 0.129, 10);
    cap(door, m.carbon, 0.23, y, -0.033, 0.024, 0.037, 10);
  }
  return door;
}

export function indexDrive(carriage: T.Group) {
  return assembly(assembleDrive(carriage)).finish();
}

export function* assembleDrive(carriage: T.Group) {
  const { box, drum } = rigidTools();
  const { m, weld } = alloy();
  const fixed = group(carriage);
  box(fixed, m.void, 0, faceY, 0.567, 0.978, 0.17, 0.024);
  for (const s of [-1, 1]) {
    // Upper and lower guide rails stay visible through the open centre.
    box(fixed, m.iron, 0, faceY + s * 0.114, 0.602, 0.986, 0.022, 0.038);
    box(fixed, m.fire, 0, faceY + s * 0.114, 0.622, 0.498, 0.006, 0.003);
    for (let i = 0; i < 6; i++)
      box(
        fixed,
        m.copper,
        s * (0.219 + i * 0.027),
        faceY,
        0.582,
        0.011,
        0.174,
        0.009,
      );
    for (const y of [-0.078, 0.078]) {
      drum(
        fixed,
        m.chrome,
        s * 0.358,
        faceY + y,
        0.608,
        0.011,
        0.29,
        8,
      ).rotation.z = Math.PI / 2;
      box(fixed, m.carbon, s * 0.44, faceY + y, 0.608, 0.059, 0.041, 0.037);
    }
    cap(fixed, m.iron, s * frontRadius, faceY, 0.577, 0.034, 0.026, 12);
  }
  drum(fixed, m.void, 0, -0.782, 0, 0.392, 0.014, 40);
  drum(fixed, m.carbon, frontRadius, -0.785, spindleZ, 0.08, 0.021, 16);
  weld(fixed);
  yield;

  const turntable = group(carriage, 0, shaftY, 0);
  const motor = group(carriage, frontRadius, shaftY, spindleZ);
  // Wheel teeth are built around local Z. Tip each workpiece about X
  // before welding so its zero tooth points along positive carriage Z.
  for (const [body, r, n] of [
    [turntable, crownRadius, crownTeeth],
    [motor, motorRadius, motorTeeth],
  ] as const) {
    const rim = group(body);
    wheel(rim, m, r, n);
    // All caps face up. A half turn keeps the mesh registration unchanged.
    rim.rotation.x = -Math.PI / 2;
    rim.rotation.z = Math.PI;
    if (body === turntable) yield;
  }
  drum(turntable, m.copper, 0, 0.029, 0, 0.314, 0.012, 40);
  // Two tracks seat the book's spine flush with the bearing at y=-.715.
  drum(turntable, m.carbon, 0, 0.034, 0, 0.292, 0.005, 40);
  for (const sign of [-1, 1]) {
    box(turntable, m.iron, 0, 0.038, sign * 0.079, 0.522, 0.002, 0.032);
    box(turntable, m.void, 0, 0.0381, sign * 0.079, 0.427, 0.002, 0.009);
    for (const end of [-1, 1]) {
      drum(
        turntable,
        m.iron,
        sign * 0.153,
        0.037,
        end * 0.179,
        0.025,
        0.002,
        8,
      );
      drum(
        turntable,
        m.void,
        sign * 0.153,
        0.038,
        end * 0.179,
        0.012,
        0.002,
        6,
      );
    }
  }
  for (let i = 0; i < 16; i++) {
    const lug = group(turntable);
    lug.rotation.y = (tau * i) / 16;
    box(lug, i % 4 ? m.iron : m.fire, 0, 0.036, 0.301, 0.019, 0.002, 0.014);
  }
  drum(motor, m.copper, 0, 0, 0, 0.033, 0.045, 8);
  weld(turntable);
  weld(motor);
  yield;

  const wheelBody = new T.Group();
  wheel(wheelBody, m, frontRadius, pairTeeth);
  cap(wheelBody, m.chrome, 0, 0, 0.022, 0.03, 0.009, 12);
  cap(wheelBody, m.red, 0, 0, 0.028, 0.022, 0.005, 10);
  cap(wheelBody, m.void, 0, 0, 0.031, 0.012, 0.004, 6);
  weld(wheelBody);
  const cover = panel(m);
  weld(cover);
  const sides = [-1, 1].map((sign) => {
    const gear = wheelBody.clone(),
      guard = cover.clone();
    gear.position.set(sign * frontRadius, faceY, 0.598);
    guard.scale.x = sign;
    carriage.add(gear, guard);
    return { gear, guard, sign };
  });
  function set(pose: ReturnType<typeof poseAt>, yaw: number) {
    const angle = T.MathUtils.lerp(-Math.PI / 2, -yaw * 0.58, pose.pivot);
    turntable.rotation.y = angle;
    const rotation = ((angle - contact) * crownTeeth) / motorTeeth;
    motor.rotation.y = contact + Math.PI + Math.PI / motorTeeth - rotation;
    for (const { gear, guard, sign } of sides) {
      gear.rotation.z = sign * rotation + (sign < 0 ? Math.PI / pairTeeth : 0);
      guard.position.set(
        sign * 0.234 * pose.split,
        faceY,
        0.665 + 0.071 * pose.lift,
      );
    }
    return angle;
  }
  return { set, sides, turntable, motor };
}
