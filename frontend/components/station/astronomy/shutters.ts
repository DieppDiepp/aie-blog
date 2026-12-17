import * as T from "three";
import { alloy, type Metals } from "../metalwork";
import { box, drum, group, part, radial } from "../parts";
import { rigidCopies } from "../rig";
import { roomFloor } from "../room-walk";
import { arc, halfGap, horizontal, mullion, type DomePaint } from "./shell";

const radius = 3.604;
const top = 2.871,
  foot = 0.49;
const pitch = Math.PI / 80,
  teeth = 12,
  last = 10;
const spindle = (last - 0.5) * pitch;
const slide = 9 * pitch;
const rackY = top + 0.031;
const rackR = horizontal(radius, top);
const wheelR = (rackR * pitch * teeth) / (2 * Math.PI);
const axleY = rackY + wheelR;
// The latch plane is tangent to the glass above eye height. From behind
// the visitor both links stay in view as the lens clears her shoulder.
const latitude = 0.503;
const latchR = radius + 0.072;
const latchX = 0.181;
const sin = Math.sin(latitude),
  cos = Math.cos(latitude);
const { smootherstep } = T.MathUtils;

export function shutterPose(time: number) {
  const lift = smootherstep(time, 0, 0.085) - smootherstep(time, 0.3, 0.41);
  const release = smootherstep(time, 0.1, 0.3);
  const angle = slide * smootherstep(time, 0.3, 1);
  return { lift, release, angle, spin: (angle * rackR) / wheelR };
}

function station(p: T.Group, angle: number) {
  const post = group(p);
  post.rotation.y = angle;
  return post;
}
function leaf(p: T.Group, m: Metals, side: number) {
  const start = side < 0 ? -halfGap : 0,
    end = side < 0 ? 0 : halfGap;
  for (const [height, thickness] of [
    [foot, 0.037],
    [0.754, 0.019],
    [1.38, 0.027],
    [2.56, 0.019],
    [top, 0.036],
  ]) {
    const r = horizontal(radius, height);
    arc(p, m.iron, r, height, thickness, start, end);
    if (height === 1.38 || height === 0.754)
      arc(p, m.copper, r + 0.016, height + 0.029, 0.01, start, end);
  }
  for (const [offset, t] of [
    [0.012, 0.041],
    [0.188, 0.015],
    [0.379, 0.032],
  ]) {
    mullion(p, m.carbon, radius, side * offset, foot, top, t);
    mullion(p, m.copper, radius + t * 0.81, side * offset, foot, top, 0.009);
  }
  mullion(p, m.lamp, radius + 0.042, side * 0.016, 1.64, 2.508, 0.008);
  // Weather sill with a raised seam, foot guard and countersunk rivets.
  part(
    p,
    new T.CylinderGeometry(
      horizontal(radius, 0.746),
      horizontal(radius, foot),
      0.256,
      12,
      1,
      true,
      start,
      end - start,
    ),
    m.carbon,
    0,
    (0.746 + foot) / 2,
    0,
  );
  for (let j = 0; j < 8; j++) {
    const shoe = station(p, (side * (j + 0.5) * halfGap) / 8);
    box(shoe, m.white, 0, 0.619, 3.605, 0.154, 0.188, 0.035);
    box(shoe, j % 4 ? m.iron : m.fire, 0, 0.626, 3.626, 0.113, 0.02, 0.012);
    drum(shoe, m.copper, 0, 0.558, 3.625, 0.013, 0.016, 6).rotation.x =
      Math.PI / 2;
  }
  // An arc rack rolls under a pinion whose axle is normal to the dome.
  for (let j = 0; j < last; j++) {
    const t = station(p, side * (j + 0.5) * pitch);
    box(t, m.copper, 0, rackY, rackR, 0.043, 0.048, 0.079);
  }
  const mount = group(p, side * latchX, roomFloor + latchR * sin, latchR * cos);
  mount.rotation.x = -latitude;
  box(mount, m.carbon, 0, 0, -0.068, 0.162, 0.416, 0.071);
  for (const direction of [-1, 1]) {
    const y = direction * 0.112;
    drum(mount, m.iron, 0, y, -0.042, 0.087, 0.056, 12).rotation.x =
      Math.PI / 2;
    drum(mount, m.copper, 0, y, -0.012, 0.069, 0.039, 12).rotation.x =
      Math.PI / 2;
    if (direction !== side)
      drum(mount, m.lamp, 0, y, 0.013, 0.028, 0.039, 8).rotation.x =
        Math.PI / 2;
  }
  for (const height of [0.912, 2.672]) {
    const frame = station(p, side * (height > 2 ? 0.149 : 0.097));
    const r = horizontal(radius, height);
    box(frame, m.carbon, 0, height, r, 0.377, 0.096, 0.05);
    for (let i = -1; i <= 1; i++)
      box(
        frame,
        m.fire,
        i * 0.054,
        height,
        r + 0.026,
        0.028,
        0.071,
        0.016,
      ).rotation.z = -0.42;
  }
}

function gear(wheel: T.Group, m: Metals) {
  // Local Z is the shaft, the brass teeth meet the rack at the bottom.
  const shaft = (z: number, r: number, w: number, mat: T.Material) =>
    (drum(wheel, mat, 0, 0, z, r, w, 24).rotation.x = Math.PI / 2);
  shaft(0, wheelR - 0.022, 0.074, m.carbon);
  shaft(0.041, wheelR - 0.033, 0.016, m.copper);
  shaft(0.053, wheelR - 0.053, 0.012, m.void);
  shaft(0.058, wheelR - 0.073, 0.008, m.red);
  radial(wheel, teeth, (g, i) => {
    g.rotation.set(0, 0, (i * 2 * Math.PI) / teeth);
    box(g, m.copper, 0, -wheelR + 0.004, 0, 0.042, 0.052, 0.067);
    if (!(i % 2)) {
      box(g, m.chrome, 0, -wheelR * 0.44, 0.066, 0.024, wheelR * 0.56, 0.016);
      drum(g, m.lamp, 0, -wheelR * 0.695, 0.072, 0.009, 0.014, 6).rotation.x =
        Math.PI / 2;
    }
  });
  shaft(0.073, 0.068, 0.05, m.iron);
  shaft(0.105, 0.047, 0.028, m.copper);
  shaft(0.123, 0.023, 0.018, m.lamp);
  box(wheel, m.red, 0, -wheelR * 0.48, 0.077, 0.021, 0.076, 0.018);
}

function latch(lever: T.Group, m: Metals) {
  const length = 2 * latchX;
  // Open jaw seats around the pin on the opposite panel.
  box(lever, m.carbon, -length * 0.385, 0, 0, length * 0.83, 0.089, 0.043);
  box(lever, m.fire, -length * 0.388, 0, 0.026, length * 0.688, 0.053, 0.017);
  for (const side of [-1, 1])
    box(lever, m.copper, -length * 0.94, side * 0.055, 0, 0.17, 0.033, 0.048);
  drum(lever, m.chrome, 0, 0, -0.061, 0.034, 0.125, 12).rotation.x =
    Math.PI / 2;
  drum(lever, m.iron, 0, 0, 0.012, 0.064, 0.089, 12).rotation.x = Math.PI / 2;
  drum(lever, m.copper, 0, 0, 0.064, 0.045, 0.019, 12).rotation.x = Math.PI / 2;
  box(lever, m.lamp, 0, 0, 0.078, 0.047, 0.013, 0.01);
}

// The glass and its frame move on the same meridian. The brake dogs clear
// both pins before either leaf moves, in either direction of the walk.
export function domeShutters(
  root: T.Group,
  land: T.Group,
  paint: DomePaint,
  pane: T.Material,
) {
  root.name = "Meridian shutters";
  const { m, weld } = alloy();
  const panels = [-1, 1].map((side) => {
    const panel = group(root);
    panel.name = "Spherical door";
    const rim = group(panel);
    leaf(rim, m, side);
    weld(rim);
    const start = Math.acos((top - roomFloor) / radius);
    part(
      panel,
      new T.SphereGeometry(
        radius,
        6,
        12,
        Math.PI / 2 + (side < 0 ? -halfGap : 0),
        halfGap,
        start,
        Math.acos((foot - roomFloor) / radius) - start,
      ),
      pane,
      0,
      roomFloor,
      0,
    );
    return panel;
  });
  const gears = rigidCopies(root, 2, (p) => gear(p, m), weld);
  const dogs = rigidCopies(root, 2, (p) => latch(p, m), weld);
  for (const [i, drive] of [gears, dogs].entries())
    for (const mesh of drive.meshes) {
      mesh.name = i ? "Meridian locks" : "Meridian pinions";
      mesh.frustumCulled = true;
      mesh.boundingSphere = new T.Sphere(
        new T.Vector3(0, i ? 2.17 : axleY, i ? 3.15 : 2.47),
        i ? 1.77 : 1.35,
      );
    }
  // Fixed race, upper hood and axle bearings share the plaza's batches.
  arc(land, paint.ink, rackR - 0.112, top + 0.015, 0.107, -0.896, 0.896);
  arc(land, paint.amber, rackR - 0.07, top - 0.086, 0.02, -0.865, 0.865);
  for (const sign of [-1, 1]) {
    const jamb = station(land, sign * halfGap);
    const upright = group(jamb, 0, roomFloor, 0);
    // A crescent-shaped rebate seals the fixed pane against the larger
    // sliding radius without projecting into either moving track.
    const lining = new T.RingGeometry(3.43, 3.56, 16, 1, 0, 0.766);
    lining.rotateY(-Math.PI / 2);
    part(upright, lining, paint.ink, 0, 0, 0);
  }
  arc(land, paint.brass, 3.606, 0.432, 0.026, -0.828, 0.828);
  arc(land, paint.ink, 3.555, 0.428, 0.024, -0.84, 0.84);
  for (const s of [-1, 1]) {
    const fixed = station(land, s * spindle);
    box(fixed, paint.ink, 0, axleY, rackR - 0.264, 0.39, 0.363, 0.35);
    box(fixed, paint.ivory, 0, axleY, rackR - 0.135, 0.413, 0.389, 0.117);
    drum(
      fixed,
      paint.brass,
      0,
      axleY,
      rackR - 0.081,
      0.094,
      0.118,
      16,
    ).rotation.x = Math.PI / 2;
    box(
      fixed,
      paint.orange,
      0,
      axleY + 0.196,
      rackR - 0.114,
      0.19,
      0.041,
      0.135,
    );
  }
  let progress = -1;
  function set(time: number) {
    if (time === progress) return;
    progress = time;
    const { angle, lift, release, spin } = shutterPose(time);
    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1;
      panels[i].rotation.y = side * angle;
      const a = side * spindle;
      const wheel = gears.pivots[i];
      wheel.position.set(Math.sin(a) * rackR, axleY, Math.cos(a) * rackR);
      wheel.rotation.set(0, a, side * spin + Math.PI / teeth, "YXZ");
      const lever = dogs.pivots[i];
      const standoff = latchR + lift * 0.067;
      const y = side * 0.112;
      const z = standoff * cos - y * sin;
      const theta = side * angle;
      lever.position.set(
        side * latchX * Math.cos(theta) + z * Math.sin(theta),
        roomFloor + standoff * sin + y * cos,
        z * Math.cos(theta) - side * latchX * Math.sin(theta),
      );
      lever.rotation.set(
        -latitude,
        theta,
        (i ? 0 : Math.PI) - (release * Math.PI) / 2,
        "YXZ",
      );
    }
    gears.update();
    dogs.update();
  }
  set(0);
  return set;
}
