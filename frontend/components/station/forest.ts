import * as T from "three";
import { deckY } from "./deck-bounds";
import { woods } from "./woodland";
import { forestTree } from "./forest-art";
import { gardenSight } from "./island-gardens";
import { terrainHeight } from "./terrain";
import { disposeScene } from "./parts";
import type { Position } from "./movement";

type Habitat = (typeof woods)[number];
type Wildlife = typeof import("./wildlife");

function canopy(
  scene: T.Scene,
  { bridge, trees }: Habitat,
  variant: number,
  paint: T.MeshStandardMaterial,
) {
  const stand = trees
    .filter((t) => t.variant === variant)
    .map(({ x, z, angle, scale }) => {
      const y = deckY + terrainHeight(x, z);
      return {
        x,
        z,
        matrix: new T.Matrix4()
          .makeRotationY(angle)
          .scale(new T.Vector3(scale, scale, scale))
          .setPosition(x, y, z),
        bounds: new T.Sphere(
          new T.Vector3(x, y + 5.1 * scale, z),
          6.95 * scale,
        ),
        close: false,
      };
    });
  function batch(close: boolean) {
    const mesh = new T.InstancedMesh(
      forestTree(bridge.site.id, variant, close),
      paint,
      stand.length,
    );
    mesh.name = (close ? "Canopy " : "Treeline ") + bridge.site.id;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 10;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  }
  const far = batch(false);
  let near: T.InstancedMesh | undefined;
  let distant = 0,
    detailed = 0;
  // At most 26 trees share a prototype. Update the instance buffer only
  // when membership changes, never simply because the camera is moving.
  function submit(mesh: T.InstancedMesh, bits: number) {
    mesh.visible = !!bits;
    mesh.count = 0;
    for (let i = 0; bits; i++, bits >>>= 1)
      if (bits & 1) mesh.setMatrixAt(mesh.count++, stand[i].matrix);
    if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
  }
  return (frustum: T.Frustum, at: Position, local: boolean) => {
    let lo = 0,
      hi = 0;
    for (let i = 0; i < stand.length; i++) {
      const tree = stand[i];
      tree.close =
        local &&
        (tree.x - at.x) ** 2 + (tree.z - at.z) ** 2 <
          (tree.close ? 22 : 17) ** 2;
      if (!frustum.intersectsSphere(tree.bounds)) continue;
      if (tree.close) hi |= 1 << i;
      else lo |= 1 << i;
    }
    if (lo !== distant) submit(far, (distant = lo));
    if (hi !== detailed) submit((near ??= batch(true)), (detailed = hi));
    if (!local && near) {
      near.removeFromParent();
      near.geometry.dispose();
      near.dispose();
      near = undefined;
    }
  };
}

export function forest(scene: T.Scene, wake: () => void) {
  const paint = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 1,
  });
  const sight = gardenSight(paint);
  const groups = woods.map((h) =>
    [0, 1, 2].map((v) => canopy(scene, h, v, paint)),
  );
  const matrix = new T.Matrix4(),
    frustum = new T.Frustum();
  let current = -1,
    kit: Wildlife | undefined,
    pending = false,
    retryAfter = 0;
  let inhabitants: ReturnType<Wildlife["inhabitants"]> | undefined;
  let decor: T.Mesh | undefined;
  return {
    view(camera: T.Camera, at: T.Vector3) {
      sight(camera, at);
      frustum.setFromProjectionMatrix(
        matrix.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
      for (let i = 0; i < groups.length; i++)
        for (const update of groups[i]) update(frustum, at, current === i);
    },
    advance(at: Position, dt: number, reduce: boolean) {
      const index = woods.findIndex(
        ({ bridge: { site, radius } }, i) =>
          (site.x - at.x) ** 2 + (site.z - at.z) ** 2 <
          (radius + (current === i ? 18 : 13)) ** 2,
      );
      if (current !== index) {
        if (decor) {
          decor.removeFromParent();
          disposeScene(decor);
          decor = undefined;
        }
        if (inhabitants) {
          inhabitants.root.removeFromParent();
          disposeScene(inhabitants.root);
          inhabitants = undefined;
        }
        current = index;
      }
      if (index < 0) return;
      // Never attach from a promise callback. Crossing back over a bridge
      // (or disposing the city) while the chunk loads must remain safe.
      if (!kit) {
        if (!pending && Date.now() >= retryAfter) {
          pending = true;
          import("./wildlife")
            .then(
              (module) => {
                kit = module;
                if (current !== -1) wake();
              },
              () => {
                retryAfter = Date.now() + 10000;
              },
            )
            .finally(() => {
              pending = false;
            });
        }
        return;
      }
      const { bridge } = woods[index];
      if (!decor) {
        decor = kit.woodlandDecor(bridge);
        scene.add(decor);
        wake();
        return;
      }
      if (!inhabitants) {
        inhabitants = kit.inhabitants(bridge, index);
        scene.add(inhabitants.root);
      }
      inhabitants.advance(at, dt, reduce);
    },
  };
}
