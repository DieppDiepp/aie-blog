import * as T from "three";
import { floatXYZ } from "./float-xyz";
import { closedCylinder } from "./closed-cylinder";
import { mergeAttributes } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Cache a rigid node's local transform. Parent motion and explicit
// updateMatrix() calls still propagate through Three's normal world pass.
export function fixLocal(node: T.Object3D) {
  if (!node.matrixAutoUpdate) return;
  node.updateMatrix();
  node.matrixAutoUpdate = false;
}

// Opt in only for surfaces that use modelMatrix to decode a uniformly
// scaled position, accept normalized Int16 normals and keep authored UVs.
export class RigidShaderMaterial extends T.ShaderMaterial {}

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
) => part(p, closedCylinder(r, r, h, n), m, x, y, z);
function tube(r: number, t: number, sides: number) {
  // Keep the chord error under 5 mm for rails up to 6 m. Smaller lamp
  // tubes don't need as many segments as the outer rim of the gallery.
  const arc = Math.min(80, Math.max(24, Math.ceil(8 * Math.sqrt(r)) * 4));
  return new T.TorusGeometry(r, t, sides, arc);
}
function sides(m: Paint, t: number) {
  return t > 0.1 ? 8 : m instanceof T.MeshBasicMaterial ? 4 : 6;
}
export const ring = (
  p: T.Object3D,
  m: Paint,
  r: number,
  y: number,
  t: number,
) => {
  const o = part(p, tube(r, t, sides(m, t)), m, 0, y, 0);
  o.rotation.x = Math.PI / 2;
  return o;
};
// Scope these read-only templates to one rigid build. Each placement
// keeps its own material and transform. Use the ordinary constructors
// for room ownership tags or other edits to the source vertex data.
export function rigidTools() {
  const templates = new Map<string, T.BufferGeometry>();
  function reuse(key: string, create: () => T.BufferGeometry) {
    let g = templates.get(key);
    if (!g) {
      g = create();
      templates.set(key, g);
    }
    return g;
  }
  const block: typeof box = (p, m, x, y, z, w, h, d) =>
    part(
      p,
      reuse(`b/${w}/${h}/${d}`, () => new T.BoxGeometry(w, h, d)),
      m,
      x,
      y,
      z,
    );
  const cylinder: typeof drum = (p, m, x, y, z, r, h, n = 48) =>
    part(
      p,
      reuse(`d/${r}/${h}/${n}`, () => closedCylinder(r, r, h, n)),
      m,
      x,
      y,
      z,
    );
  const hoop: typeof ring = (p, m, r, y, t) => {
    const n = sides(m, t);
    const g = reuse(`r/${r}/${t}/${n}`, () => tube(r, t, n));
    const o = part(p, g, m, 0, y, 0);
    o.rotation.x = Math.PI / 2;
    return o;
  };
  return { box: block, drum: cylinder, ring: hoop };
}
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
type Layout = "full" | "compact" | "painted";

function packDirection(
  out: Int16Array,
  i: number,
  x: number,
  y: number,
  z: number,
) {
  // Match the Float32 rounding of a transformed, uncompressed tool.
  out[i] = Math.round(Math.fround(x) * 32767);
  out[i + 1] = Math.round(Math.fround(y) * 32767);
  out[i + 2] = Math.round(Math.fround(z) * 32767);
}

// The compact plaza uses plain Float32 source positions. Transform them
// directly into their final slots instead of copying them through mergeAttributes.
// Keep the same rounding, including normal quantization, as the general path.
function placeRigid(
  input: Float32Array,
  output: Float32Array,
  first: number,
  matrix: T.Matrix4,
  normals: Float32Array | undefined,
  packed: Int16Array | undefined,
  transform: T.Matrix3,
) {
  const m = matrix.elements,
    n = transform.elements;
  for (let i = 0, j = first * 3; i < input.length; i += 3, j += 3) {
    const x = input[i],
      y = input[i + 1],
      z = input[i + 2];
    const w = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
    output[j] = (m[0] * x + m[4] * y + m[8] * z + m[12]) * w;
    output[j + 1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) * w;
    output[j + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * w;
    if (packed && normals) {
      // A flat face often repeats a normal. Reuse it only inside this
      // placement, since the next part can have a different transform.
      const a = normals[i],
        b = normals[i + 1],
        c = normals[i + 2];
      if (
        i > 0 &&
        a === normals[i - 3] &&
        b === normals[i - 2] &&
        c === normals[i - 1]
      ) {
        packed[j] = packed[j - 3];
        packed[j + 1] = packed[j - 2];
        packed[j + 2] = packed[j - 1];
        continue;
      }
      const nx = n[0] * a + n[3] * b + n[6] * c;
      const ny = n[1] * a + n[4] * b + n[7] * c;
      const nz = n[2] * a + n[5] * b + n[8] * c;
      const inverseLength = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      packDirection(
        packed,
        j,
        nx * inverseLength,
        ny * inverseLength,
        nz * inverseLength,
      );
    }
  }
}

// Merge once per finish. The plaza contains thousands of small tools.
// Transform each slice of the final buffers in place so sharing a tool does
// not require a temporary BufferGeometry or a second attribute allocation.
function* joinRigid(
  items: T.Mesh[],
  inverse: T.Matrix4,
  layout: Layout,
  paint: Paint,
  slice: number,
) {
  const sources: T.BufferGeometry[] = items.map((o) => o.geometry);
  const basic = paint instanceof T.MeshBasicMaterial;
  const compact =
    layout === "compact" &&
    (basic ||
      paint instanceof T.MeshStandardMaterial ||
      paint instanceof RigidShaderMaterial);
  const skipUV =
    layout === "painted" ||
    (compact &&
      !(paint instanceof RigidShaderMaterial) &&
      !Object.values(paint).some((v) => v instanceof T.Texture));
  const skipNormal = compact && basic && !paint.envMap;
  const out = new T.BufferGeometry();
  const attrs = sources[0].attributes;
  const direct =
    (compact || layout === "painted") &&
    !attrs.tangent &&
    sources.every(
      ({ attributes: a }) =>
        floatXYZ(a.position) &&
        (skipNormal || !attrs.normal || floatXYZ(a.normal)),
    );
  const vertices = sources.reduce((n, g) => n + g.attributes.position.count, 0);
  const points = direct ? new Float32Array(vertices * 3) : undefined;
  let packed: Int16Array | undefined;
  for (const name of Object.keys(sources[0].attributes)) {
    if ((name === "uv" && skipUV) || (name === "normal" && skipNormal))
      continue;
    if (name === "position" && points) {
      out.setAttribute(name, new T.BufferAttribute(points, 3));
      continue;
    }
    // The transformed normal goes straight from the tool into its
    // final packed slot. Avoid an intermediate float copy of the land.
    if (
      name === "normal" &&
      (layout === "painted" || compact) &&
      sources[0].attributes.normal.itemSize === 3 &&
      !sources[0].attributes.normal.normalized
    ) {
      packed = new Int16Array(3 * vertices);
      out.setAttribute(name, new T.BufferAttribute(packed, 3, true));
      continue;
    }
    const attr = mergeAttributes(
      sources.map((g) => g.attributes[name] as T.BufferAttribute),
    );
    out.setAttribute(name, attr);
  }
  const { position, normal, tangent } = out.attributes;
  // Preserve non-indexed triangle lists unless one of the parts needs a
  // reflected winding or shares vertices. 0xffff is primitive restart.
  const handedness = inverse.determinant();
  const indexed =
    sources.some((g) => g.index) ||
    items.some((o) => o.matrixWorld.determinant() * handedness < 0);
  const count = indexed
    ? sources.reduce(
        (sum, g) => sum + (g.index?.count ?? g.attributes.position.count),
        0,
      )
    : 0;
  const indices =
    position.count <= 65535 ? new Uint16Array(count) : new Uint32Array(count);
  const matrix = new T.Matrix4(),
    transform = new T.Matrix3(),
    v = new T.Vector3();
  let offset = 0,
    cursor = 0,
    next = slice;
  if (Number.isFinite(slice)) yield;
  for (let i = 0; i < items.length; i++) {
    const g = sources[i];
    const end = offset + g.attributes.position.count;
    const input = g.attributes.normal;
    matrix.multiplyMatrices(inverse, items[i].matrixWorld);
    if (normal) transform.getNormalMatrix(matrix);
    if (points) {
      placeRigid(
        g.attributes.position.array as Float32Array,
        points,
        offset,
        matrix,
        input?.array as Float32Array | undefined,
        packed,
        transform,
      );
    } else
      for (let j = offset; j < end; j++) {
        v.fromBufferAttribute(position, j).applyMatrix4(matrix);
        position.setXYZ(j, v.x, v.y, v.z);
        if (normal) {
          v.fromBufferAttribute(input, j - offset).applyNormalMatrix(transform);
          if (packed) packDirection(packed, j * 3, v.x, v.y, v.z);
          else normal.setXYZ(j, v.x, v.y, v.z);
        }
        if (tangent) {
          v.fromBufferAttribute(tangent, j).transformDirection(matrix);
          tangent.setXYZ(j, v.x, v.y, v.z);
        }
      }
    if (indexed) {
      const start = cursor;
      const src = g.index?.array;
      if (src)
        for (let k = 0; k < src.length; k++)
          indices[cursor++] = offset + src[k];
      else for (let k = offset; k < end; k++) indices[cursor++] = k;
      if (matrix.determinant() < 0) {
        for (let k = start; k < cursor; k += 3) {
          const first = indices[k];
          indices[k] = indices[k + 1];
          indices[k + 1] = first;
        }
      }
    }
    offset = end;
    if (end >= next) {
      next = end + slice;
      yield;
    }
  }
  if (indexed) out.setIndex(new T.BufferAttribute(indices, 1));
  return { out, sources };
}

// Bake all rigid parts sharing a material in local space into one draw call.
export function bake(
  parent: T.Group,
  layout: Layout = "full",
  merged?: (
    mesh: T.BufferGeometry,
    parts: T.BufferGeometry[],
    material: Paint,
  ) => void,
) {
  // Immediate builders drain the same pipeline without pausing.
  const work = bakeSteps(parent, layout, merged, Infinity);
  while (!work.next().done) {
    /* synchronous */
  }
}

// For detached props only. Yield between tools, never mid-triangle, so
// the parent can be mounted atomically once all materials are ready.
export function* bakeSteps(
  parent: T.Group,
  layout: Layout,
  merged?: (
    mesh: T.BufferGeometry,
    parts: T.BufferGeometry[],
    material: Paint,
  ) => void,
  slice = 960,
) {
  parent.updateWorldMatrix(true, true);
  const inverse = parent.matrixWorld.clone().invert();
  const batches = new Map<Paint, T.Mesh[]>();
  parent.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const bucket = batches.get(o.material);
    if (bucket) bucket.push(o);
    else batches.set(o.material, [o]);
  });
  parent.clear();
  if (Number.isFinite(slice)) yield;
  for (const [mat, items] of batches) {
    const { out, sources } = yield* joinRigid(
      items,
      inverse,
      layout,
      mat,
      slice,
    );
    merged?.(out, sources, mat);
    part(parent, out, mat, 0, 0, 0);
    for (const g of sources) g.dispose();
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
  // A single atlas can serve several shader variants on the same mesh.
  const maps = new Set<T.Texture>();
  mats.forEach((mat) => {
    if ("map" in mat && mat.map instanceof T.Texture) maps.add(mat.map);
    if (mat instanceof T.MeshStandardMaterial && mat.emissiveMap)
      maps.add(mat.emissiveMap);
    mat.dispose();
  });
  for (const map of maps) map.dispose();
}
