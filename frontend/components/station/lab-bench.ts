import * as T from "three";
import { assembleTable } from "./lab-table";
import { etchGlass } from "./lab-glass";
import { assembly } from "./assembly";
import { alloy } from "./metalwork";
import { box, drum, group, lit, part, ring } from "./parts";
import { point, type Flight, type Layout } from "./physics";

const altitude = 0.175;
const amber = 0xffaa23;
const mint = 0x4de7d5;
// A parabola lives in one plane, so the in-plane normal and Z axis
// form an exact moving frame. Keep the index and vertex buffers alive
// across slider changes, comparisons and the return to the preview.
const segments = 80,
  sides = 6;
function tube() {
  const geometry = new T.PlaneGeometry(1, 1, segments, sides);
  (geometry.attributes.position as T.BufferAttribute).setUsage(
    T.DynamicDrawUsage,
  );
  // All trajectories use the same physical bounds in table coordinates.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 2.5, 0), 6.5);
  return geometry;
}
function shape(
  geometry: T.BufferGeometry,
  left: number,
  width: number,
  height: number,
  radius: number,
) {
  const pos = geometry.attributes.position;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments,
      dx = width,
      dy = 4 * height * (1 - 2 * t);
    const inv = 1 / Math.hypot(dx, dy);
    const x = left + width * t,
      y = altitude + 4 * height * t * (1 - t);
    for (let j = 0; j <= sides; j++) {
      const a = (j * 2 * Math.PI) / sides;
      const r = Math.cos(a) * radius * inv;
      pos.setXYZ(
        i + j * (segments + 1),
        x - dy * r,
        y + dx * r,
        Math.sin(a) * radius,
      );
    }
  }
  pos.needsUpdate = true;
}

function trace(scene: T.Object3D, color: number, primary: boolean) {
  const holder = group(scene);
  const bright = lit(color);
  const curve = part(holder, tube(), bright, 0, 0, 0);
  const edge = part(
    holder,
    tube(),
    new T.MeshBasicMaterial({
      transparent: true,
      color,
      opacity: 0.16,
      depthWrite: false,
    }),
    0,
    0,
    0,
  );
  const dotCount = 17;
  const beads = new T.InstancedMesh(
    new T.SphereGeometry(primary ? 0.064 : 0.046, 10, 8),
    lit(primary ? 0xfff8b6 : 0xa2fff7),
    dotCount,
  );
  holder.add(beads);
  const mark = group(holder);
  ring(mark, bright, 0.31, 0.034, 0.026);
  ring(mark, bright, 0.44, 0.025, 0.009);
  const stamp = new T.Matrix4();
  return {
    update(f: Flight | undefined, fit: Layout) {
      holder.visible = !!f;
      if (!f) return;
      const end = fit.left + f.distance * fit.scale,
        top = f.height * fit.scale;
      const width = f.distance * fit.scale;
      shape(curve.geometry, fit.left, width, top, primary ? 0.023 : 0.014);
      shape(edge.geometry, fit.left, width, top, primary ? 0.078 : 0.045);
      for (let n = 0; n < dotCount; n++) {
        const u = n / (dotCount - 1);
        beads.setMatrixAt(
          n,
          stamp.makeTranslation(
            fit.left + u * width,
            altitude + 4 * top * u * (1 - u),
            0,
          ),
        );
      }
      beads.instanceMatrix.needsUpdate = true;
      beads.computeBoundingSphere();
      mark.position.x = end;
    },
  };
}

// The graduated quadrant shares the launch point with the trajectory.
// Its pointer follows the tangent at time zero, including comparisons
// where the fit changes and the launch point moves along the glass.
function quadrant(parent: T.Object3D) {
  const { m, weld } = alloy();
  const stand = group(parent, 0, altitude, -0.68);
  const plate = group(stand);
  box(plate, m.carbon, 0.304, -0.133, 0, 1.054, 0.084, 0.367);
  for (const x of [-0.132, 0.744])
    for (const z of [-0.12, 0.12])
      drum(plate, m.copper, x, -0.084, z, 0.04, 0.022, 8);
  box(plate, m.iron, 0, 0.31, 0, 0.075, 0.799, 0.062);
  box(plate, m.iron, 0.36, 0, 0, 0.776, 0.062, 0.063);
  part(
    plate,
    new T.RingGeometry(0.556, 0.768, 42, 1, 0, Math.PI / 2),
    m.carbon,
    0,
    0,
    0.034,
  );
  for (const r of [0.552, 0.77])
    part(
      plate,
      new T.TorusGeometry(r, 0.021, 6, 42, Math.PI / 2),
      m.copper,
      0,
      0,
      0.034,
    );
  for (let i = 0; i <= 18; i++) {
    const g = group(plate);
    g.rotation.z = (i * Math.PI) / 36;
    const width = i % 3 ? 0.063 : 0.139;
    box(
      g,
      i % 3 ? m.chrome : m.lamp,
      0.729 - width * 0.5,
      0,
      0.038,
      width,
      0.019,
      0.01,
    );
  }
  weld(plate);
  const pointer = group(stand, 0, 0, 0.084);
  pointer.name = "Launch angle";
  box(pointer, m.copper, 0.35, 0, 0, 0.72, 0.066, 0.047);
  box(pointer, m.fire, 0.42, 0, 0.026, 0.53, 0.015, 0.01);
  box(pointer, m.red, 0.715, 0, 0, 0.086, 0.089, 0.05).rotation.z = Math.PI / 4;
  for (const [r, z, material] of [
    [0.131, -0.044, m.void],
    [0.1, 0.018, m.copper],
    [0.058, 0.067, m.chrome],
  ] as const)
    drum(pointer, material, 0, 0, z, r, 0.075, 16).rotation.x = Math.PI / 2;
  weld(pointer);
  return (angle: number, left: number) => {
    stand.position.x = left;
    pointer.rotation.z = T.MathUtils.degToRad(angle);
  };
}

// One rig for the miniature and the solver. The caller owns the parent and
// releases it with disposeScene. Scrubbing never rebuilds the trajectory.
export function labBench(scene: T.Object3D, table?: T.Group) {
  return assembly(assembleBench(scene, table)).finish();
}
export function* assembleBench(scene: T.Object3D, table?: T.Group) {
  // Direct links and instant map jumps have no idle slots to share. Paint
  // once here and leave banded work to the bridge approach.
  scene.add(
    table ?? assembly(assembleTable(new T.Group(), etchGlass())).finish(),
  );
  const calibrate = quadrant(scene);
  yield;
  const main = trace(scene, amber, true),
    reference = trace(scene, mint, false);
  const ball = group(scene);
  ball.name = "Flight marker";
  part(
    ball,
    new T.SphereGeometry(altitude, 32, 20),
    new T.MeshStandardMaterial({
      color: 0xf04411,
      roughness: 0.24,
      metalness: 0.12,
      emissive: 0x481000,
    }),
    0,
    0,
    0,
  );
  const seam = ring(ball, lit(0xffdb71), altitude, 0, 0.012);
  seam.rotation.x = 0.4;
  const marker = group(scene);
  const shadow = drum(
    marker,
    new T.MeshBasicMaterial({
      color: 0x17111b,
      transparent: true,
      opacity: 0.35,
    }),
    0,
    0.02,
    0,
    0.195,
    0.012,
    24,
  );
  const plumb = drum(marker, lit(0xffe392), 0, 0, 0, 0.009, 1, 8);
  ring(marker, lit(0xffbc53), 0.25, 0.035, 0.014);
  const origin = group(scene);
  ring(origin, lit(0xffae53), 0.31, 0.035, 0.024);
  ring(origin, lit(0xffe395), 0.39, 0.035, 0.009);
  let previous: Flight | undefined, comparison: Flight | undefined;
  return (f: Flight, other: Flight | undefined, fit: Layout, time: number) => {
    if (f !== previous || other !== comparison) {
      previous = f;
      comparison = other;
      main.update(f, fit);
      reference.update(other, fit);
      origin.position.x = fit.left;
      calibrate(f.angle, fit.left);
    }
    const { x, y } = point(f, fit, time);
    marker.position.x = x;
    plumb.position.y = y / 2;
    plumb.scale.y = Math.max(0.001, y);
    shadow.scale.setScalar(1 + y * 0.18);
    ball.position.set(x, y + altitude, 0);
    ball.rotation.z = -time * 4.7;
  };
}
