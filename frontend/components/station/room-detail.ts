import * as T from "three";
import type { Interior } from "./room-art-sheets";

export type Panel = {
  tile: "board" | "code" | "graph" | "notes";
  face: number;
  transform: T.Matrix4;
};

// Planes remain indexed in the room's existing print batch. Use the same
// pose for picking, framing and reading, even on the inclined laptop lid.
export function roomDetail(
  interior: T.Group,
  id: Interior,
  eye: T.PerspectiveCamera,
  sharpen?: (tile: Panel["tile"]) => T.Texture,
) {
  const print = interior.getObjectByName("print") as T.Mesh<
    T.BufferGeometry,
    T.MeshBasicMaterial | T.MeshBasicMaterial[]
  >;
  const paper = print.material as T.MeshBasicMaterial;
  let insert: T.MeshBasicMaterial | undefined;
  // Keep the same two faces in the print batch. Only the selected rectangle
  // receives a denser texture while the lens is close to the work surface.
  function magnify(panel: Panel) {
    if (!sharpen) return;
    const g = print.geometry;
    const start = panel.face * 3,
      remaining = g.index!.count - start - 6;
    insert = new T.MeshBasicMaterial({ map: sharpen(panel.tile) });
    print.material = [paper, insert];
    if (start) g.addGroup(0, start, 0);
    g.addGroup(start, 6, 1);
    if (remaining) g.addGroup(start + 6, remaining, 0);
  }
  function release() {
    if (!insert) return;
    print.material = paper;
    print.geometry.clearGroups();
    insert.map?.dispose();
    insert.dispose();
    insert = undefined;
  }
  const panels = print.userData.panels as Panel[];
  const pointer = new T.Raycaster(),
    hits: T.Intersection[] = [];
  const view = eye.clone(),
    from = eye.clone();
  const center = new T.Vector3(),
    normal = new T.Vector3(),
    end = new T.Vector3(),
    span = new T.Vector3();
  const rotation = new T.Quaternion();
  const local = new T.Vector3();
  let progress = 0,
    direction = 0;
  function pick(point: T.Vector2) {
    if (direction) return;
    pointer.setFromCamera(point, eye);
    hits.length = 0;
    // Discard nearer physical obstructions (plants, bookshelf, desk lip).
    pointer.intersectObject(interior, true, hits);
    const hit = hits[0];
    if (!hit) return;
    if (hit.object === print) {
      const face = hit.faceIndex!;
      const panel = panels.find((p) => p.face === face || p.face + 1 === face);
      if (panel) return panel;
    }
    interior.worldToLocal(local.copy(hit.point));
    if (
      id === "sky" &&
      local.z < -0.35 &&
      local.z > -2.3 &&
      local.y > 0.47 &&
      local.y < 2.27 &&
      local.x < 0.96 &&
      local.x > -2.36
    )
      return "instrument";
    if (
      Math.abs(local.x) < 1.24 &&
      local.y > 0.76 &&
      local.y < 1.49 &&
      local.z > -1.65 &&
      local.z < -0.74
    )
      return "instrument";
  }
  function open(panel: Panel) {
    if (direction) return;
    magnify(panel);
    from.copy(eye, false);
    const matrix = new T.Matrix4().multiplyMatrices(
      interior.matrixWorld,
      panel.transform,
    );
    matrix.decompose(center, rotation, span);
    normal.set(0, 0, 1).applyQuaternion(rotation);
    direction = 1;
    progress = 0;
  }
  function render(dt: number, aspect: number, reduced: boolean) {
    progress = reduced
      ? Number(direction > 0)
      : T.MathUtils.clamp(
          progress + (direction * dt) / (direction > 0 ? 0.86 : 0.6),
          0,
          1,
        );
    const t = T.MathUtils.smootherstep(progress, 0, 1);
    // A fixed physical stand-off keeps the camera clear of the desk and ceiling.
    // Fit the print within the safe rectangle by changing focal length only.
    const distance = Math.max(0.49, span.x * 0.82, span.y * 1.25);
    const half = Math.max(span.x / (1.72 * aspect), span.y / 1.16);
    const fov = (2 * Math.atan(half / distance) * 180) / Math.PI;
    end.copy(center).addScaledVector(normal, distance);
    view.position.lerpVectors(from.position, end, t);
    view.position.y += 0.12 * Math.sin(t * Math.PI);
    view.quaternion.slerpQuaternions(from.quaternion, rotation, t);
    view.aspect = aspect;
    view.fov = T.MathUtils.lerp(from.fov, fov, t);
    view.clearViewOffset();
    view.updateMatrixWorld();
    if (progress === 0 && direction < 0) {
      direction = 0;
      release();
    }
    return view;
  }
  return {
    pick,
    open,
    render,
    close() {
      if (direction > 0) direction = -1;
    },
    get active() {
      return direction !== 0;
    },
    get moving() {
      return direction < 0 || (direction > 0 && progress < 1);
    },
  };
}
