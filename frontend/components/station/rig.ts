import * as T from "three";
import { bake } from "./parts";

// Each rigid batch shares one prototype. Pivots are local to the parent.
// Place moving instances first to upload only that prefix when possible.
export function rigidCopies(
  scene: T.Object3D,
  count: number,
  build: (model: T.Group) => void,
  batch: (model: T.Group) => void = (g) => bake(g, "compact"),
) {
  const model = new T.Group();
  build(model);
  batch(model);
  const pivots = Array.from({ length: count }, () => new T.Object3D());
  const meshes: T.InstancedMesh[] = [];
  for (const item of model.children) {
    if (!(item instanceof T.Mesh)) continue;
    const mesh = new T.InstancedMesh(item.geometry, item.material, count);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // The arm has a small, known range of motion and is always in the
    // chamber. Never use the stale bounding sphere of its initial pose.
    mesh.frustumCulled = false;
    scene.add(mesh);
    meshes.push(mesh);
  }
  function update(moving = count) {
    for (let j = 0; j < moving; j++) {
      pivots[j].updateMatrix();
      for (const mesh of meshes) mesh.setMatrixAt(j, pivots[j].matrix);
    }
    for (const mesh of meshes) {
      mesh.instanceMatrix.clearUpdateRanges();
      if (moving < count) {
        mesh.instanceMatrix.addUpdateRange(0, moving * 16);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return { pivots, meshes, update };
}
