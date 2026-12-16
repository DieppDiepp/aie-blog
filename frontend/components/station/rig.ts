import * as T from "three";
import { bake } from "./parts";

// All links share a model, as do all bearing hubs. Their transforms live
// in scene coordinates and only change while the carriage moves.
export function rigidCopies(
  scene: T.Scene,
  count: number,
  build: (model: T.Group) => void,
) {
  const model = new T.Group();
  build(model);
  bake(model, "compact");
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
  function update() {
    for (let j = 0; j < count; j++) {
      pivots[j].updateMatrix();
      for (const mesh of meshes) mesh.setMatrixAt(j, pivots[j].matrix);
    }
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  }
  return { pivots, update };
}
