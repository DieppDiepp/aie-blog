import * as T from "three";
import { createTable } from "./lab-table";
import { drum, group, lit, part, ring } from "./parts";
import { point, type Flight, type Layout } from "./physics";

const altitude = 0.175;
const amber = 0xffaa23;
const mint = 0x4de7d5;
function trace(scene: T.Object3D, color: number, primary: boolean) {
  const holder = group(scene);
  const bright = lit(color);
  const curve = part(holder, new T.BufferGeometry(), bright, 0, 0, 0);
  const edge = part(
    holder,
    new T.BufferGeometry(),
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
      const path = new T.QuadraticBezierCurve3(
        new T.Vector3(fit.left, altitude, 0),
        new T.Vector3((fit.left + end) / 2, altitude + top * 2, 0),
        new T.Vector3(end, altitude, 0),
      );
      curve.geometry.dispose();
      edge.geometry.dispose();
      curve.geometry = new T.TubeGeometry(
        path,
        80,
        primary ? 0.023 : 0.014,
        6,
        false,
      );
      edge.geometry = new T.TubeGeometry(
        path,
        80,
        primary ? 0.078 : 0.045,
        6,
        false,
      );
      for (let n = 0; n < dotCount; n++) {
        const v = path.getPoint(n / (dotCount - 1));
        beads.setMatrixAt(n, stamp.makeTranslation(v.x, v.y, v.z));
      }
      beads.instanceMatrix.needsUpdate = true;
      beads.computeBoundingSphere();
      mark.position.x = end;
    },
  };
}

// One rig for the miniature and the solver. The caller owns the parent and
// releases it with disposeScene. Scrubbing never rebuilds the trajectory.
export function labBench(scene: T.Object3D) {
  scene.add(createTable());
  const main = trace(scene, amber, true),
    reference = trace(scene, mint, false);
  const ball = group(scene);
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
