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
  // Keep the chord error under 5 mm for rails up to 6 m. Smaller lamp
  // tubes don't need as many segments as the outer rim of the gallery.
  const arc = Math.min(80, Math.max(24, Math.ceil(8 * Math.sqrt(r)) * 4));
  const sides = t > 0.1 ? 8 : m instanceof T.MeshBasicMaterial ? 4 : 6;
  const o = part(p, new T.TorusGeometry(r, t, sides, arc), m, 0, y, 0);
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
// Join attributes once, keeping the source vertex sharing of tubes, curved
// surfaces and boxes. Non-indexed triangles (e.g. extrusions) use a straight
// run in the same index. The temporary geometries belong to this batch.
function joinRigid(items: T.BufferGeometry[]) {
  if (items.length === 1) return items[0];
  let vertices = 0,
    count = 0,
    indexed = false;
  for (const geo of items) {
    vertices += geo.attributes.position.count;
    count += geo.index?.count ?? geo.attributes.position.count;
    if (geo.index) indexed = true;
  }
  if (!indexed) return mergeGeometries(items);
  // 0xffff is reserved for primitive restart in WebGL2.
  const indices =
    vertices <= 65535 ? new Uint16Array(count) : new Uint32Array(count);
  let offset = 0,
    cursor = 0;
  for (const geo of items) {
    const index = geo.index;
    const length = geo.attributes.position.count;
    if (index) {
      for (let i = 0; i < index.count; i++)
        indices[cursor++] = index.getX(i) + offset;
      geo.setIndex(null);
    } else {
      for (let i = 0; i < length; i++) indices[cursor++] = i + offset;
    }
    offset += length;
  }
  const joined = mergeGeometries(items);
  joined.setIndex(new T.BufferAttribute(indices, 1));
  return joined;
}

// Only use this on finished rigid batches whose material maps are fixed.
// Texture coordinates may carry values outside [0,1], so preserve them
// verbatim when sampled. Custom shaders retain their vertex layout unless
// the caller explicitly opts into the painted (colour + normal) layout.
function compact(geo: T.BufferGeometry, material: Paint) {
  const basic = material instanceof T.MeshBasicMaterial;
  if (!basic && !(material instanceof T.MeshStandardMaterial)) return;
  if (!Object.values(material).some((v) => v instanceof T.Texture))
    geo.deleteAttribute("uv");
  if (basic && !material.envMap) {
    geo.deleteAttribute("normal");
    return;
  }
  packNormals(geo);
}
function packNormals(geo: T.BufferGeometry) {
  const normal = geo.getAttribute("normal");
  if (!normal || normal.itemSize !== 3 || normal.normalized) return;
  const packed = new Int16Array(normal.count * 3);
  for (let i = 0; i < packed.length; i++)
    packed[i] = Math.round(Math.max(-1, Math.min(1, normal.array[i])) * 32767);
  geo.setAttribute("normal", new T.BufferAttribute(packed, 3, true));
}

// Bake all rigid parts sharing a material in local space into one draw call.
export function bake(
  parent: T.Group,
  layout: "full" | "compact" | "painted" = "full",
  merged?: (mesh: T.BufferGeometry, parts: T.BufferGeometry[]) => void,
) {
  parent.updateWorldMatrix(true, true);
  const inverse = parent.matrixWorld.clone().invert();
  const local = new T.Matrix4();
  const batches = new Map<Paint, T.BufferGeometry[]>();
  parent.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const geo = o.geometry as T.BufferGeometry;
    const out = new T.BufferGeometry().copy(geo);
    out.applyMatrix4(local.multiplyMatrices(inverse, o.matrixWorld));
    // The renderer flips front faces for a mirrored object. Once the
    // transform is baked the object no longer carries that reflection.
    if (local.determinant() < 0) {
      if (!out.index)
        out.setIndex(
          Array.from({ length: out.attributes.position.count }, (_, i) => i),
        );
      const index = out.index!;
      for (let i = 0; i < index.count; i += 3) {
        const first = index.getX(i);
        index.setX(i, index.getX(i + 1));
        index.setX(i + 1, first);
      }
    }
    if (!batches.has(o.material)) batches.set(o.material, []);
    batches.get(o.material)!.push(out);
    geo.dispose();
  });
  parent.clear();
  for (const [mat, items] of batches) {
    const mesh = joinRigid(items);
    merged?.(mesh, items);
    if (layout === "compact") compact(mesh, mat);
    if (layout === "painted") {
      mesh.deleteAttribute("uv");
      packNormals(mesh);
    }
    part(parent, mesh, mat, 0, 0, 0);
    if (items.length > 1) items.forEach((g) => g.dispose());
  }
}
// Three's raycaster tests children of hidden groups, including closed
// shutters and folded sheets. Ignore these without losing occlusion by props.
export function visibleHit(hit: T.Intersection) {
  for (let item: T.Object3D | null = hit.object; item; item = item.parent) {
    if (!item.visible) return false;
  }
  return true;
}

export function disposeScene(scene: T.Object3D) {
  const mats = new Set<T.Material>();
  scene.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Sprite) {
      if (o instanceof T.InstancedMesh) o.dispose();
      o.geometry.dispose();
      if (Array.isArray(o.material)) for (const m of o.material) mats.add(m);
      else mats.add(o.material);
    }
  });
  mats.forEach((mat) => {
    if ("map" in mat && mat.map instanceof T.Texture) mat.map.dispose();
    if (mat instanceof T.MeshStandardMaterial) mat.emissiveMap?.dispose();
    mat.dispose();
  });
}
