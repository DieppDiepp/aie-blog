import { Box3, type Frustum, Vector3 } from "three";
import type { rigidCopies } from "./rig";
export const armLength = 3.15;
export const shoulderPosition = [3.42, 1.49, 3.46] as const;
// The two rigid sections share a hinge axis. Project the desired elbow
// direction into the plane perpendicular to the shoulder-to-wrist line.
export function armSolver() {
  const axis = new Vector3(),
    normal = new Vector3(),
    bend = new Vector3();
  const pole = new Vector3(1, 0.23, 0.76);
  return (shoulder: Vector3, elbow: Vector3, wrist: Vector3, tray: number) => {
    shoulder.set(...shoulderPosition);
    wrist.set(1.66, -0.82, tray + 0.18);
    axis.subVectors(wrist, shoulder);
    const span = axis.length();
    axis.normalize();
    normal.crossVectors(axis, pole).normalize();
    bend.crossVectors(normal, axis);
    const height = Math.sqrt(Math.max(0, armLength ** 2 - span ** 2 / 4));
    elbow.lerpVectors(shoulder, wrist, 0.5).addScaledVector(bend, height);
    return normal;
  };
}

// The two links and three bearings leave the frame independently during
// close-ups. Keep their full pose separate from the visible GPU prefix so
// camera-only motion (including the reader and photos) can restore it.
export function armVisibility(rig: ReturnType<typeof rigidCopies>) {
  const { pivots, meshes } = rig;
  const local = new Box3();
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox();
    local.union(mesh.geometry.boundingBox!);
  }
  const boxes = pivots.map(() => new Box3());
  let uploaded = -1;
  return {
    pose() {
      for (let i = 0; i < pivots.length; i++) {
        pivots[i].updateMatrix();
        boxes[i].copy(local).applyMatrix4(pivots[i].matrix);
      }
      uploaded = -1;
    },
    clip(frustum: Frustum) {
      let mask = 0;
      for (let i = 0; i < boxes.length; i++)
        if (frustum.intersectsBox(boxes[i])) mask |= 1 << i;
      if (mask === uploaded) return;
      uploaded = mask;
      for (const mesh of meshes) {
        let count = 0;
        for (let i = 0; i < pivots.length; i++)
          if (mask & (1 << i)) mesh.setMatrixAt(count++, pivots[i].matrix);
        mesh.count = count;
        mesh.visible = count > 0;
        if (!count) continue;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, count * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
