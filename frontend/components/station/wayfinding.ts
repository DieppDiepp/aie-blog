import * as T from "three";
import type { Pose, Position, Walker } from "./movement";

// The arrow points along the next clear leg, not through the building
// between the player and the destination. CSS rotates clockwise from up.
export function routeBearing(pose: Pose, next: Position) {
  const a = pose.yaw + Math.atan2(next.x - pose.x, pose.z - next.z);
  return ((Math.round((a * 180) / Math.PI) % 360) + 360) % 360;
}

// Draw a single set of inlaid chevrons for the remaining route. Place them
// from the destination back so they stay fixed on the floor as we advance.
export function guide(scene: T.Object3D) {
  const geometry = new T.BufferGeometry();
  const positions: number[] = [],
    colors: number[] = [];
  function chevron(size: number, height: number, hex: number) {
    const color = new T.Color(hex);
    for (const side of [-1, 1]) {
      for (const [x, z] of [
        [0, 0.21],
        [0.25, -0.05],
        [0.25, -0.22],
        [0, 0.21],
        [0.25, -0.22],
        [0, 0.02],
      ]) {
        positions.push(side * x * size, height, z * size);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  chevron(1.32, 0, 0x273a42);
  chevron(1, 0.006, 0xffbc4e);
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const marks = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true }),
    64,
  );
  marks.visible = false;
  marks.frustumCulled = false;
  marks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(marks);
  const transform = new T.Matrix4();
  return (walker: Walker) => {
    const points = walker.waypoints;
    marks.visible = !!points.length;
    if (!marks.visible) return;
    let offset = 0.72,
      count = 0;
    for (let i = points.length - 1; i >= 0 && count < 64; i--) {
      const a = points[i],
        b = i ? points[i - 1] : walker.pose;
      const dx = a.x - b.x,
        dz = a.z - b.z,
        length = Math.hypot(dx, dz);
      if (length < 0.0001) continue;
      transform.makeRotationY(Math.atan2(dx, dz));
      while (offset < length && count < 64) {
        if (i || length - offset > 0.54) {
          transform.setPosition(
            a.x - (dx * offset) / length,
            -0.051,
            a.z - (dz * offset) / length,
          );
          marks.setMatrixAt(count++, transform);
        }
        offset += 1.08;
      }
      offset -= length;
    }
    marks.count = count;
    // The remainder of this fixed capacity buffer is unused.
    marks.instanceMatrix.clearUpdateRanges();
    if (count) {
      marks.instanceMatrix.addUpdateRange(0, count * 16);
      marks.instanceMatrix.needsUpdate = true;
    }
  };
}
