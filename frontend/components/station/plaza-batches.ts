import * as T from "three";

// The static deck is already baked into one mesh per finish. Keep those
// buffers, but order the opaque triangles in concentric strips. A view
// across the plaza normally sees contiguous parts of each strip.
function cell(x: number, z: number) {
  const r2 = x * x + z * z;
  const angle = Math.atan2(x, z) / (Math.PI * 2);
  const a = angle < 0 ? Math.min(1 - Number.EPSILON, 1 + angle) : angle;
  if (r2 < 49) return Math.floor(a * 8);
  if (r2 < 441) return 8 + Math.floor(a * 16);
  return (r2 < 900 ? 24 : 56) + Math.floor(a * 32);
}
type Span = { start: number; count: number; materialIndex: number };
type Patch = { box: T.Box3; start: number; end: number };
const newSpan = (): Span => ({ start: 0, count: 0, materialIndex: 0 });

// The material array activates Three's draw groups. Skip the two largest
// interior gaps instead of issuing a separate call for every visible tile.
// All ranges reference the same immutable index buffer.
export function partition(geo: T.BufferGeometry) {
  const pos = geo.getAttribute("position");
  const count = geo.index?.count ?? pos.count;
  const src = geo.index?.array;
  const dst =
    pos.count <= 65535 ? new Uint16Array(count) : new Uint32Array(count);
  const tags = new Uint8Array(count / 3);
  const patches: Patch[] = Array.from({ length: 88 }, () => ({
    box: new T.Box3(),
    start: 0,
    end: 0,
  }));
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(pos, src ? src[i] : i);
    b.fromBufferAttribute(pos, src ? src[i + 1] : i + 1);
    c.fromBufferAttribute(pos, src ? src[i + 2] : i + 2);
    const key = cell((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3);
    tags[i / 3] = key;
    const patch = patches[key];
    patch.end += 3;
    // A large face crossing cell boundaries still belongs to the full box.
    patch.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  }
  const cells = patches.filter((p) => p.end);
  if (cells.length < 3) return null;
  let offset = 0;
  for (const patch of cells) {
    patch.box.expandByScalar(0.004);
    patch.start = offset;
    offset += patch.end;
    patch.end = patch.start;
  }
  for (let i = 0; i < count; i += 3) {
    const p = patches[tags[i / 3]];
    dst[p.end++] = src ? src[i] : i;
    dst[p.end++] = src ? src[i + 1] : i + 1;
    dst[p.end++] = src ? src[i + 2] : i + 2;
  }
  geo.setIndex(new T.BufferAttribute(dst, 1));
  geo.clearGroups();
  const spans = [newSpan(), newSpan(), newSpan()];
  const gapFloor = 3 * 450;
  return (frustum: T.Frustum) => {
    let first = -1,
      last = -1;
    let biggest = gapFloor,
      other = gapFloor,
      left = -1,
      right = -1,
      al = -1,
      ar = -1;
    for (const p of cells) {
      if (!frustum.intersectsBox(p.box)) continue;
      if (first < 0) first = p.start;
      else {
        const gap = p.start - last;
        if (gap > biggest) {
          other = biggest;
          al = left;
          ar = right;
          biggest = gap;
          left = last;
          right = p.start;
        } else if (gap > other) {
          other = gap;
          al = last;
          ar = p.start;
        }
      }
      last = p.end;
    }
    geo.groups.length = 0;
    if (first < 0) return;
    if (al >= 0 && al < left) {
      const t = left,
        u = right;
      left = al;
      right = ar;
      al = t;
      ar = u;
    }
    let cursor = first;
    if (left >= 0) {
      spans[0].start = cursor;
      spans[0].count = left - cursor;
      geo.groups.push(spans[0]);
      cursor = right;
    }
    if (al >= 0) {
      spans[1].start = cursor;
      spans[1].count = al - cursor;
      geo.groups.push(spans[1]);
      cursor = ar;
    }
    spans[2].start = cursor;
    spans[2].count = last - cursor;
    geo.groups.push(spans[2]);
  };
}

// Static meshes have no animation or deformation. Uniform decoding by
// modelMatrix preserves the direction of each normal and the material's UVs.
export function packPosition(mesh: T.Mesh) {
  const geo = mesh.geometry;
  const p = geo.getAttribute("position");
  if (p.normalized || p.itemSize !== 3 || p.count < 256) return;
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const center = box.getCenter(new T.Vector3());
  const size = box.getSize(new T.Vector3());
  const scale = Math.max(size.x, size.y, size.z) / 2;
  // The outer islands reach a span of 133 m. Keep half a quantization
  // step below 1.1 mm per axis, within the 4 mm culling margin.
  if (!(scale > 0) || scale > 72) return;
  const data = new Int16Array(3 * p.count);
  const k = 32767 / scale;
  for (let i = 0; i < p.count; i++) {
    data[3 * i] = Math.round((p.getX(i) - center.x) * k);
    data[3 * i + 1] = Math.round((p.getY(i) - center.y) * k);
    data[3 * i + 2] = Math.round((p.getZ(i) - center.z) * k);
  }
  geo.setAttribute("position", new T.BufferAttribute(data, 3, true));
  geo.boundingBox = null;
  geo.boundingSphere = null;
  mesh.position.copy(center);
  mesh.scale.setScalar(scale);
  mesh.updateMatrix();
}

// Three emits one coincident centre vertex for every wedge of a capped
// cylinder. On unmapped static finishes these runs are identical after
// lighting and packing. Reuse the first vertex without changing the index
// order, facing, flat edges or the ranges selected by partition().
export function shareCapCentres(geo: T.BufferGeometry) {
  const { position, normal, color } = geo.attributes;
  const index = geo.index;
  if (
    !index ||
    !position ||
    !normal ||
    position.itemSize !== 3 ||
    normal.itemSize !== 3 ||
    !(position.array instanceof Int16Array) ||
    !(normal.array instanceof Int16Array) ||
    (color && color.itemSize !== 3) ||
    Object.keys(geo.attributes).length !== (color ? 3 : 2)
  )
    return;
  const p = position.array,
    n = normal.array,
    t = color?.array;
  const remap = new Uint32Array(position.count);
  let count = 0;
  for (let i = 0; i < position.count; i++) {
    const k = i * 3,
      j = (count - 1) * 3;
    if (
      count === 0 ||
      p[k] !== p[j] ||
      p[k + 1] !== p[j + 1] ||
      p[k + 2] !== p[j + 2] ||
      n[k] !== n[j] ||
      n[k + 1] !== n[j + 1] ||
      n[k + 2] !== n[j + 2] ||
      (t && (t[k] !== t[j] || t[k + 1] !== t[j + 1] || t[k + 2] !== t[j + 2]))
    ) {
      if (count !== i) {
        const l = count * 3;
        for (let a = 0; a < 3; a++) {
          p[l + a] = p[k + a];
          n[l + a] = n[k + a];
          if (t) t[l + a] = t[k + a];
        }
      }
      count++;
    }
    remap[i] = count - 1;
  }
  if (count === position.count) return;
  for (let j = 0; j < index.count; j++) index.array[j] = remap[index.array[j]];
  for (const [name, a] of Object.entries(geo.attributes)) {
    geo.setAttribute(
      name,
      new T.BufferAttribute(a.array.subarray(0, count * 3), 3, a.normalized),
    );
  }
}

export function plazaBatches(
  land: T.Group,
  sorted?: (g: T.BufferGeometry) => void,
) {
  const cull: Array<(view: T.Frustum) => void> = [];
  for (const mesh of land.children) {
    if (!(mesh instanceof T.Mesh)) continue;
    const mat = mesh.material as T.Material;
    const geo = mesh.geometry as T.BufferGeometry;
    if (
      !mat.transparent &&
      (geo.index?.count ?? geo.attributes.position.count) >= 3 * 1400
    ) {
      const clip = partition(geo);
      if (clip) {
        mesh.material = [mat];
        cull.push(clip);
      }
    }
    sorted?.(geo);
    if (
      mat instanceof T.MeshBasicMaterial ||
      mat instanceof T.MeshStandardMaterial
    )
      packPosition(mesh);
    if (
      mat instanceof T.MeshStandardMaterial &&
      !mat.transparent &&
      geo.attributes.position.count >= 256
    )
      shareCapCentres(geo);
  }
  const frustum = new T.Frustum(),
    current = new T.Matrix4(),
    previous = new T.Matrix4().multiplyScalar(0);
  // The renderer updates camera matrices immediately before this hook.
  // Include the gallery, photo, tour and conversation lenses.
  return (camera: T.Camera) => {
    current.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    if (current.equals(previous)) return;
    previous.copy(current);
    frustum.setFromProjectionMatrix(current);
    for (const update of cull) update(frustum);
  };
}
