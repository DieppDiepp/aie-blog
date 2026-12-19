import * as T from "three";
import type { Walker } from "./movement";
import { tip } from "./sword";

// Sample the two ends of the moving blade, not a fixed disc at the feet.
// A tiny ribbon is updated only during the cutting stroke. No new geometry,
// textures, timers or post-processing passes per swing.
export function swordTrail(scene: T.Object3D, blade: T.Group) {
  const rows = 18,
    width = 4;
  const pos = new T.BufferAttribute(
    new Float32Array(rows * width * 3),
    3,
  ).setUsage(T.DynamicDrawUsage);
  const rgba = new T.BufferAttribute(
    new Float32Array(rows * width * 4),
    4,
  ).setUsage(T.DynamicDrawUsage);
  const age = new Float32Array(rows);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", pos);
  geometry.setAttribute("color", rgba);
  const indices: number[] = [];
  for (let i = width; i < rows * width; i++) {
    if (i % width)
      indices.push(i - width - 1, i - width, i, i - width - 1, i, i - 1);
  }
  geometry.setIndex(indices);
  const paint = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
    forceSinglePass: true,
  });
  const mesh = new T.Mesh(geometry, paint);
  mesh.name = "Sword light";
  mesh.frustumCulled = mesh.visible = false;
  scene.add(mesh);
  const point = new T.Vector3();
  const stop = [0.19, 0.78, 0.937, 1.018];
  const intensity = [0, 0.32, 0.97, 0];
  // Keep a cool penumbra on the broad side of each arc. Only the
  // fifth figure catches the gold of the guard along the outer edge.
  const ice = [
    [0.14, 0.31, 1],
    [0.17, 0.52, 1],
    [0.46, 1, 1],
    [0.93, 1, 1],
  ];
  const gold = [
    [0.12, 0.41, 0.86],
    [0.31, 0.62, 0.84],
    [1, 0.67, 0.21],
    [1, 0.92, 0.62],
  ];
  let count = 0,
    previous = 0;
  return (walker: Walker, dt: number, reduce: boolean) => {
    const { move, phase } = walker.sword;
    if (!move || move !== previous || reduce || dt > 0.12) {
      count = 0;
      mesh.visible = false;
    }
    previous = move;
    if (reduce || !move || dt <= 0) return;
    for (let i = 0; i < count; i++) age[i] += dt;
    const lifetime = move === 4 ? 0.172 : move === 5 ? 0.146 : 0.108;
    while (count && age[count - 1] > lifetime) count--;
    if (phase >= 0.19 && phase <= 0.79) {
      // Store points in the actor's parent space. In the fitting room
      // the entire platform can rotate independently of the swing.
      blade.updateMatrix();
      blade.parent!.updateMatrix();
      count = Math.min(rows, count + 1);
      pos.array.copyWithin(width * 3, 0, (count - 1) * width * 3);
      age.copyWithin(1, 0, count - 1);
      age[0] = 0;
      for (let i = 0; i < width; i++) {
        point
          .set(0, 0, stop[i] * tip)
          .applyMatrix4(blade.matrix)
          .applyMatrix4(blade.parent!.matrix);
        pos.setXYZ(i, point.x, point.y, point.z);
      }
      pos.needsUpdate = true;
    }
    mesh.visible = count >= 2;
    if (!mesh.visible) return;
    const palette = move >= 4 ? gold : ice;
    for (let i = 0; i < count; i++) {
      const fade = (1 - age[i] / lifetime) ** 2;
      for (let j = 0; j < width; j++) {
        const alpha = fade * intensity[j];
        const color = palette[j];
        rgba.setXYZW(i * width + j, color[0], color[1], color[2], alpha);
      }
    }
    rgba.needsUpdate = true;
    geometry.setDrawRange(0, (count - 1) * (width - 1) * 6);
  };
}
