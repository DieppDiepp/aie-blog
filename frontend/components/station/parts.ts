import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Paint = T.Material;
export const metal = (color: number, metalness = 0.45, roughness = 0.42) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
export const lit = (color: number) => new T.MeshBasicMaterial({ color });
export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
export function part(
  parent: T.Object3D,
  geometry: T.BufferGeometry,
  material: Paint,
  x: number,
  y: number,
  z: number,
) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
export const box = (
  p: T.Object3D,
  m: Paint,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) => part(p, new T.BoxGeometry(w, h, d), m, x, y, z);
export const drum = (
  p: T.Object3D,
  m: Paint,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  n = 48,
) => part(p, new T.CylinderGeometry(r, r, h, n), m, x, y, z);
export const ring = (
  p: T.Object3D,
  m: Paint,
  r: number,
  y: number,
  t: number,
) => {
  const o = part(p, new T.TorusGeometry(r, t, 8, 80), m, 0, y, 0);
  o.rotation.x = Math.PI / 2;
  return o;
};
export function radial(
  p: T.Object3D,
  n: number,
  build: (g: T.Group, i: number) => void,
) {
  for (let i = 0; i < n; i++) {
    const g = group(p);
    g.rotation.y = (i * Math.PI * 2) / n;
    build(g, i);
  }
}
// Bake all rigid parts sharing a material in local space into one draw call.
export function bake(parent: T.Group) {
  parent.updateWorldMatrix(true, true);
  const inverse = parent.matrixWorld.clone().invert();
  const batches = new Map<Paint, T.BufferGeometry[]>();
  parent.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const geo = o.geometry as T.BufferGeometry;
    const out = geo.index ? geo.toNonIndexed() : geo.clone();
    out.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
    if (!batches.has(o.material)) batches.set(o.material, []);
    batches.get(o.material)!.push(out);
    geo.dispose();
  });
  parent.clear();
  for (const [mat, items] of batches) {
    part(parent, mergeGeometries(items), mat, 0, 0, 0);
    items.forEach((g) => g.dispose());
  }
}
export function disposeScene(scene: T.Scene) {
  const mats = new Set<T.Material>();
  scene.traverse((o) => {
    if (o instanceof T.Mesh) {
      if (o instanceof T.InstancedMesh) o.dispose();
      o.geometry.dispose();
      mats.add(o.material);
    }
  });
  mats.forEach((mat) => {
    if ("map" in mat && mat.map instanceof T.Texture) mat.map.dispose();
    mat.dispose();
  });
}
