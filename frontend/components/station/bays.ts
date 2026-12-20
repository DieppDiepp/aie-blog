import * as T from "three";
import { positionBox } from "./float-xyz";
import { bake } from "./parts";

// Three sorts opaque draws by material id before distance. The room is
// built first, but through most lenses the machine hides much of it.
// Set the order once on baked meshes, leaving the arm and labels at zero
// and preserving the separate sorting of translucent beams and halos.
const depthOrder = { carousel: 1, housing: 2, balcony: 3, wall: 4 };
export function archiveLayer(
  batches: readonly T.Object3D[],
  layer: keyof typeof depthOrder,
) {
  for (const batch of batches) {
    if (!(batch instanceof T.Mesh)) continue;
    const material = batch.material;
    if (material.transparent || !material.depthWrite) continue;
    batch.renderOrder = depthOrder[layer];
  }
}

// Build and merge just one sector. All copies share the same vertex
// buffers, including the small machining details and curved pipework.
export function repeatAround(
  parent: T.Object3D,
  sectors: number,
  model: T.Group,
  heights: readonly number[] = [0],
  omit?: (sector: number, height: number) => boolean,
  batch: (model: T.Group) => void = (g) => bake(g, "compact"),
) {
  batch(model);
  const batches: T.InstancedMesh[] = [];
  const transform = new T.Matrix4();
  for (const mesh of model.children) {
    if (!(mesh instanceof T.Mesh)) continue;
    const copies = new T.InstancedMesh(
      mesh.geometry,
      mesh.material,
      sectors * heights.length,
    );
    let n = 0;
    for (const y of heights)
      for (let i = 0; i < sectors; i++) {
        if (omit?.(i, y)) continue;
        transform
          .makeRotationY((i * Math.PI * 2) / sectors)
          .setPosition(0, y, 0);
        copies.setMatrixAt(n++, transform);
      }
    copies.count = n;
    parent.add(copies);
    batches.push(copies);
  }
  return batches;
}

// Fixed gallery bays have several materials but the same instance matrices.
// Cull a whole bay at once. Keep the source transforms immutable, and upload
// a packed prefix only when a bay enters or leaves the frustum.
export function galleryVisibility(batches: T.InstancedMesh[]) {
  const first = batches[0];
  const count = first.count;
  const local = new T.Box3();
  for (const batch of batches) {
    local.union(positionBox(batch.geometry));
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  const transforms = Array.from({ length: count }, (_, i) => {
    const matrix = new T.Matrix4();
    first.getMatrixAt(i, matrix);
    return matrix;
  });
  const bounds = transforms.map((matrix) => local.clone().applyMatrix4(matrix));
  const included = new Uint8Array(count).fill(1);
  return (view: T.Frustum) => {
    let changed = false;
    for (let i = 0; i < count; i++) {
      const visible = Number(view.intersectsBox(bounds[i]));
      if (included[i] !== visible) {
        included[i] = visible;
        changed = true;
      }
    }
    if (!changed) return;
    let n = 0;
    for (let i = 0; i < count; i++) {
      if (!included[i]) continue;
      for (const mesh of batches) mesh.setMatrixAt(n, transforms[i]);
      n++;
    }
    for (const mesh of batches) {
      mesh.count = n;
      if (!n) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, n * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
