import * as T from "three";
import { bake } from "./parts";

// Build and merge just one sector. All copies share the same vertex
// buffers, including the small machining details and curved pipework.
export function repeatAround(
  parent: T.Object3D,
  sectors: number,
  model: T.Group,
  heights: readonly number[] = [0],
  omit?: (sector: number, height: number) => boolean,
) {
  bake(model, "compact");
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
  }
}
