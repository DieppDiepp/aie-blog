import * as T from "three";
import { RigidShaderMaterial } from "./parts";
import { floatXYZ, positionBox } from "./float-xyz";
import type { roomShells } from "./room-shell";
import { deckRadius, deckOpening, deckY } from "./deck-bounds";

// Below the archive opening, the opaque deck blocks an entire range of
// depths from a low viewpoint. The most distant edge of the shaft is the
// last to disappear. For an eye h above the floor and R from the axis,
// the ray to depth d crosses the floor at radius >= (R*d - shaft*h)/(h+d).
// A conservative hole and outer rim allow for packed vertices and chords.
const hole = deckOpening + 0.04,
  shaft = 3.25;
const levels = [-4.4, -2.9, -1.4, -0.7];
function hiddenBelow(camera: T.Camera, view: T.Frustum, hasPool: boolean) {
  if (!(camera instanceof T.PerspectiveCamera)) return -Infinity;
  const m = camera.matrixWorld.elements;
  const r = Math.hypot(m[12], m[14]);
  if (r <= hole || r > deckRadius - 0.1) return -Infinity;
  // Only count on the opaque lily bed over the unbroken central deck
  // and its north/south promenade. From a bridge the eye can be over air.
  const lined =
    hasPool &&
    (r < 7.7 || (Math.abs(m[12]) < 3.5 && Math.abs(m[14]) < 20));
  const h = m[13] - deckY + 0.004;
  // Even the corners of an off-centre near plane must clear the floor.
  const p = camera.projectionMatrix.elements;
  if (
    h <=
    (lined ? 0.15 : 0.01) +
      camera.near *
        (1 + (1 + Math.abs(p[8])) / p[0] + (1 + Math.abs(p[9])) / p[5])
  )
    return -Infinity;
  if (lined) {
    // Every ray to a gallery must pass through the opening in the
    // liner. Reject the entire stack when even the padded disc just
    // above the bronze lip misses a plane. No per-material tests.
    for (let i = 0; i < 6; i++) {
      const { normal: n, constant } = view.planes[i];
      const d = constant + 0.05 * n.y;
      if (d < 0 && d * d > shaft * shaft * (n.x * n.x + n.z * n.z))
        return 0;
    }
  }
  const opening = lined ? shaft : hole;
  return deckY - 0.004 - (h * (shaft + opening)) / (r - opening);
}
function band(a: T.Vector3, b: T.Vector3, c: T.Vector3) {
  const y = Math.max(a.y, b.y, c.y);
  if (
    y <= levels[levels.length - 1] &&
    a.x * a.x + a.z * a.z <= 10 &&
    b.x * b.x + b.z * b.z <= 10 &&
    c.x * c.x + c.z * c.z <= 10
  )
    for (let i = 0; i < levels.length; i++) if (y <= levels[i]) return i;
  return levels.length + cell((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3);
}

// The static deck is already baked into one mesh per finish. Keep those
// buffers, but order the opaque triangles in concentric strips. A view
// across the plaza normally sees contiguous parts of each strip.
function cell(x: number, z: number) {
  const r2 = x * x + z * z;
  const angle = Math.atan2(z, -x) / (Math.PI * 2);
  if (r2 < 13 ** 2) {
    // Reverse the inner arcs so a view of the well and the adjacent
    // paving can usually share a single range.
    const a = angle < 0 ? Math.min(1 - Number.EPSILON, 1 + angle) : angle;
    if (r2 < 6 ** 2)
      return 3 * Math.floor(a * 12) + (r2 < 4 ? 0 : r2 < 16 ? 1 : 2);
    return 36 + (59 - Math.floor(a * 60));
  }
  // Keep the last span of the bridges and the elder tree together.
  // Interleaving them with the islands at the same bearing forced
  // entire off-screen pavilions into the three available draw ranges.
  // Start this sweep on the east seam, away from the opening sight line.
  // The wider glass fronts span many bearings at the edge of a wide lens.
  // Double angular detail on the islands without splitting the bridge cells.
  const bearing = Math.min(511, Math.floor((angle + 0.5) * 512));
  if (r2 < 30 ** 2) return 96 + (bearing >> 2);
  // Only the two strips containing building facades benefit from
  // half-width sectors. Keep broader cells over the hills and railway.
  const half = bearing & 1;
  const start = 224 + 11 * (bearing >> 1);
  if (r2 < 45 ** 2) return start;
  if (r2 < 58 ** 2) return start + 1;
  if (r2 < 65 ** 2) return start + 2 + half;
  if (r2 < 73 ** 2) return start + 4 + half;
  if (r2 < 86 ** 2) return start + 6;
  if (r2 < 100 ** 2) return start + 7;
  if (r2 < 108 ** 2) return start + 8;
  if (r2 < 116 ** 2) return start + 9;
  return start + 10;
}
type Span = { start: number; count: number; materialIndex: number };
type Patch = { ceiling: number; box: T.Box3; start: number; end: number };
const newSpan = (): Span => ({ start: 0, count: 0, materialIndex: 0 });

// Classify the baked faces before the draw buffers are quantized. Most
// inputs have contiguous float positions. Preserve component decoding for
// the interleaved or normalized geometries used by individual props.
function sectors(
  geo: T.BufferGeometry,
  tags: Uint16Array,
  classify: typeof band,
  ceilings: readonly number[],
) {
  const pos = geo.getAttribute("position"),
    src = geo.index?.array;
  const xyz = floatXYZ(pos);
  const patches: Patch[] = [];
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  for (let face = 0, i = 0; face < tags.length; face++, i += 3) {
    const ia = src ? src[i] : i,
      ib = src ? src[i + 1] : i + 1,
      ic = src ? src[i + 2] : i + 2;
    if (xyz) {
      a.fromArray(xyz, 3 * ia);
      b.fromArray(xyz, 3 * ib);
      c.fromArray(xyz, 3 * ic);
    } else {
      a.fromBufferAttribute(pos, ia);
      b.fromBufferAttribute(pos, ib);
      c.fromBufferAttribute(pos, ic);
    }
    const key = tags[face] || 2 * classify(a, b, c);
    tags[face] = key;
    const patch = (patches[key] ??= {
      ceiling: ceilings[key >> 1] ?? Infinity,
      box: new T.Box3(),
      start: 0,
      end: 0,
    });
    patch.end += 3;
    // A large face crossing cell boundaries still belongs to the full box.
    patch.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  }
  return patches;
}

function sortFaces(geo: T.BufferGeometry, tags: Uint16Array, patches: Patch[]) {
  const src = geo.index?.array;
  const Count =
    geo.getAttribute("position").count <= 65535 ? Uint16Array : Uint32Array;
  const dst = new Count(tags.length * 3);
  for (let face = 0, i = 0; face < tags.length; face++, i += 3) {
    const patch = patches[tags[face]];
    const j = patch.end;
    dst[j] = src ? src[i] : i;
    dst[j + 1] = src ? src[i + 1] : i + 1;
    dst[j + 2] = src ? src[i + 2] : i + 2;
    patch.end = j + 3;
  }
  geo.setIndex(new T.BufferAttribute(dst, 1));
}

// The material array activates Three's draw groups. Skip the two largest
// interior gaps instead of issuing a separate call for every visible tile.
// All ranges reference the same immutable index buffer.
export function partition(
  geo: T.BufferGeometry,
  margin = 0.004,
  shells?: ReturnType<typeof roomShells>,
) {
  const count = geo.index?.count ?? geo.getAttribute("position").count;
  const tags = new Uint16Array(count / 3);
  // Even keys are static. Leave one odd key beside each site for
  // the part that is swapped out when its interior is fitted.
  const record = shells?.sectors(
    geo,
    tags,
    (x, z) => 2 * (levels.length + cell(x, z)) + 1,
  );
  // Keep short runs of railing in one draw as the lifted camera
  // brings several separated sections into the same view.
  return partitionBy(geo, band, {
    tags,
    margin,
    ceilings: levels,
    record,
    gapTriangles: 440,
  });
}

// Classify each rigid triangle once. Both the rotating camera in the
// archive and the outdoor lens then select immutable index spans.
export function partitionBy(
  geo: T.BufferGeometry,
  classify: typeof band,
  {
    tags = new Uint16Array(
      (geo.index?.count ?? geo.attributes.position.count) / 3,
    ),
    ceilings = [],
    margin = 0.004,
    gapTriangles = 400,
    record,
  }: {
    tags?: Uint16Array;
    ceilings?: readonly number[];
    margin?: number;
    gapTriangles?: number;
    record?: (patches: Patch[]) => void;
  } = {},
) {
  const patches = sectors(geo, tags, classify, ceilings);
  const cells = patches.filter(Boolean);
  if (cells.length < 3) return null;
  let offset = 0;
  for (const patch of cells) {
    patch.box.expandByScalar(margin);
    patch.start = offset;
    offset += patch.end;
    patch.end = patch.start;
  }
  sortFaces(geo, tags, patches);
  geo.clearGroups();
  record?.(patches);
  return clipRanges(geo, cells, gapTriangles);
}

// A mesh already generated in spatial order can share the clipper
// without running through the plaza's triangle sort a second time.
export function clipRanges(
  geo: Pick<T.BufferGeometry, "groups">,
  cells: readonly Patch[],
  gapTriangles = 400,
) {
  // Keep only the two corners and index range per occupied box on the
  // hot path. Doubles preserve the exact padded bounds, including wind.
  const stride = 9;
  const bounds = new Float64Array(cells.length * stride);
  cells.forEach(({ box, start, end, ceiling }, i) => {
    const k = i * stride;
    box.min.toArray(bounds, k);
    box.max.toArray(bounds, k + 3);
    bounds[k + 6] = start;
    bounds[k + 7] = end;
    bounds[k + 8] = ceiling;
  });
  // The two-ended scan below lets a wider block straddle the lens
  // without checking every small patch between its visible ends.
  const blockSize = 20;
  const hulls = new Float64Array(6 * Math.ceil(cells.length / blockSize));
  const hull = new T.Box3();
  for (let i = 0, k = 0; i < cells.length; i += blockSize, k += 6) {
    hull.makeEmpty();
    for (let j = i; j < Math.min(i + blockSize, cells.length); j++)
      hull.union(cells[j].box);
    hull.min.toArray(hulls, k);
    hull.max.toArray(hulls, k + 3);
  }
  const spans = [newSpan(), newSpan(), newSpan()];
  // Splitting small gaps costs an extra draw. Reserve the two cuts
  // for runs large enough to matter while turning on a bridge.
  const gapFloor = 3 * gapTriangles;
  return (frustum: T.Frustum, hidden = -Infinity) => {
    let first = -1,
      last = -1;
    let biggest = gapFloor,
      other = gapFloor,
      left = -1,
      right = -1,
      al = -1,
      ar = -1;
    const planes = frustum.planes;
    // Adjacent sectors usually sit on the same side of a frustum plane.
    // Reject a whole run outside one plane, or accept the run at once if
    // all its sectors clear every plane and the basement depth cutoff.
    block: for (
      let u = 0, base = 0;
      u < hulls.length;
      u += 6, base += stride * blockSize
    ) {
      let mask = 0;
      for (let i = 0; i < 6; i++) {
        const p = planes[i],
          n = p.normal;
        const dx = n.x > 0 ? 3 : 0,
          dy = n.y > 0 ? 4 : 1,
          dz = n.z > 0 ? 5 : 2;
        if (
          n.x * hulls[u + dx] +
            n.y * hulls[u + dy] +
            n.z * hulls[u + dz] +
            p.constant <
          0
        )
          continue block;
        // Opposite corner: only straddling planes need a finer test.
        if (
          n.x * hulls[u + 3 - dx] +
            n.y * hulls[u + 5 - dy] +
            n.z * hulls[u + 7 - dz] +
            p.constant <
          0
        )
          mask |= 1 << i;
      }
      const end = Math.min(base + stride * blockSize, bounds.length);
      // Gallery cells precede the deck and are sorted by ceiling.
      let step = !mask && bounds[base + 8] >= hidden ? end - base : stride;
      next: for (let k = base, stop = end; k !== stop; k += step) {
        if (bounds[k + 8] < hidden) continue;
        // Visit just the set bits, lowest plane number first.
        for (let bits = mask; bits; bits &= bits - 1) {
          const p = planes[31 - Math.clz32(bits & -bits)],
            n = p.normal;
          if (
            n.x * bounds[k + (n.x > 0 ? 3 : 0)] +
              n.y * bounds[k + (n.y > 0 ? 4 : 1)] +
              n.z * bounds[k + (n.z > 0 ? 5 : 2)] +
              p.constant <
            0
          )
            continue next;
        }
        if (step < 0) {
          // The first hit from the right is the last visible patch.
          last = bounds[k + 7];
          break;
        }
        const start = bounds[k + 6];
        if (first < 0) first = start;
        else {
          const gap = start - last;
          if (gap > biggest) {
            other = biggest;
            al = left;
            ar = right;
            biggest = gap;
            left = last;
            right = start;
          } else if (gap > other) {
            other = gap;
            al = last;
            ar = start;
          }
        }
        last = bounds[k + step - 2];
        // Even a gap extending to the start of the final patch cannot
        // displace either chosen cut. Ties keep the earlier gap. Scan
        // backwards for the right edge, stopping before this known hit.
        if (
          step === stride &&
          end - k > 2 * stride &&
          bounds[end - stride + 6] - last <= other
        ) {
          stop = k;
          k = end;
          step = -stride;
        }
      }
    }
    const groups = geo.groups;
    if (first < 0) {
      if (groups.length) groups.length = 0;
      return;
    }
    let draws = 0;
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
      groups[draws++] = spans[0];
      cursor = right;
    }
    if (al >= 0) {
      spans[1].start = cursor;
      spans[1].count = al - cursor;
      groups[draws++] = spans[1];
      cursor = ar;
    }
    spans[2].start = cursor;
    spans[2].count = last - cursor;
    groups[draws++] = spans[2];
    if (groups.length > draws) groups.length = draws;
  };
}

// Static meshes have no animation or deformation. Uniform decoding by
// modelMatrix preserves the direction of each normal and the material's UVs.
export function packPosition(mesh: T.Mesh, stampedBounds?: T.Box3 | null) {
  const geo = mesh.geometry;
  const p = geo.getAttribute("position");
  if (p.normalized || p.itemSize !== 3 || p.count < 256) return;
  // A freshly stamped room already knows its exact Float32 extrema.
  // Other callers may have reshaped a mesh since its last bounds check.
  if (stampedBounds) geo.boundingBox = stampedBounds;
  else positionBox(geo);
  const box = geo.boundingBox!;
  const center = box.getCenter(new T.Vector3());
  const size = box.getSize(new T.Vector3());
  const scale = Math.max(size.x, size.y, size.z) / 2;
  // Half a quantization step stays below 3 mm even at the outer
  // railway stations, inside the 4 mm sector bounds.
  if (!(scale > 0) || scale > 190) return;
  const data = new Int16Array(3 * p.count);
  const k = 32767 / scale;
  // Three otherwise has to decode every signed component twice on the
  // first frame. Quantization is monotone, so the rounded extrema give
  // the exact packed box. Keep the sphere in the same local coordinates.
  box.min.sub(center).multiplyScalar(k).round();
  box.max.sub(center).multiplyScalar(k).round();
  const origin = box.getCenter(new T.Vector3());
  let radiusSq = 0;
  const raw = floatXYZ(p);
  for (let i = 0; i < p.count; i++) {
    const j = 3 * i;
    const x = Math.round(((raw ? raw[j] : p.getX(i)) - center.x) * k),
      y = Math.round(((raw ? raw[j + 1] : p.getY(i)) - center.y) * k),
      z = Math.round(((raw ? raw[j + 2] : p.getZ(i)) - center.z) * k);
    data[j] = x;
    data[j + 1] = y;
    data[j + 2] = z;
    const dx = x - origin.x,
      dy = y - origin.y,
      dz = z - origin.z;
    radiusSq = Math.max(radiusSq, dx * dx + dy * dy + dz * dz);
  }
  geo.setAttribute("position", new T.BufferAttribute(data, 3, true));
  box.min.divideScalar(32767);
  box.max.divideScalar(32767);
  // Vector3 multiplies by a reciprocal, while BufferAttribute divides.
  box.expandByScalar(Number.EPSILON);
  geo.boundingSphere = new T.Sphere(
    origin.divideScalar(32767),
    Math.sqrt(radiusSq) / 32767 + 4 * Number.EPSILON,
  );
  mesh.position.copy(center);
  mesh.scale.setScalar(scale);
  mesh.updateMatrix();
}

// The same packed sample can occur at every wedge of a cylinder cap or
// on both sides of a seam. Look up one recent candidate by position, then
// compare every channel. A collision costs only a missed reuse. Keep the
// index object and triangle order for the door switches and sector spans.
export function sharePackedVertices(geo: T.BufferGeometry) {
  const { position, normal, color } = geo.attributes;
  const index = geo.index;
  if (
    !index ||
    !position ||
    position.itemSize !== 3 ||
    !(position.array instanceof Int16Array) ||
    (normal &&
      (normal.itemSize !== 3 || !(normal.array instanceof Int16Array))) ||
    (color && color.itemSize !== 3) ||
    Object.keys(geo.morphAttributes).length ||
    Object.keys(geo.attributes).some(
      (name) => name !== "position" && name !== "normal" && name !== "color",
    )
  )
    return;
  const p = position.array,
    n = normal?.array,
    t = color?.array;
  const remap =
    position.count <= 65535
      ? new Uint16Array(position.count)
      : new Uint32Array(position.count);
  const recent = new Int32Array(4096).fill(-1);
  let count = 0;
  for (let i = 0; i < position.count; i++) {
    const k = i * 3;
    const slot = (p[k] * 137 + p[k + 1] * 239 + p[k + 2] * 317) & 4095;
    const sample = recent[slot];
    const j = sample * 3;
    if (
      sample >= 0 &&
      p[k] === p[j] &&
      p[k + 1] === p[j + 1] &&
      p[k + 2] === p[j + 2] &&
      (!n ||
        (n[k] === n[j] && n[k + 1] === n[j + 1] && n[k + 2] === n[j + 2])) &&
      (!t || (t[k] === t[j] && t[k + 1] === t[j + 1] && t[k + 2] === t[j + 2]))
    ) {
      remap[i] = sample;
      continue;
    }
    if (count !== i) {
      const l = count * 3;
      for (let a = 0; a < 3; a++) {
        p[l + a] = p[k + a];
        if (n) n[l + a] = n[k + a];
        if (t) t[l + a] = t[k + a];
      }
    }
    remap[i] = recent[slot] = count++;
  }
  if (count === position.count) return;
  for (let j = 0; j < index.count; j++) index.array[j] = remap[index.array[j]];
  for (const [name, a] of Object.entries(geo.attributes)) {
    geo.setAttribute(
      name,
      new T.BufferAttribute(a.array.subarray(0, count * 3), 3, a.normalized),
    );
  }
  return remap;
}

// Glazing must keep the authored back-to-front index order. Trim whole
// off-screen runs from either end without touching indices or splitting
// one translucent material into several sorting groups.
function glassRange(geo: T.BufferGeometry) {
  const p = geo.attributes.position;
  const index = geo.index?.array;
  const count = index?.length ?? p.count;
  const blockSize = 3 * 12,
    runSize = 16 * blockSize;
  type Block = { box: T.Box3; start: number };
  const blocks: Block[] = [];
  const runs: { box: T.Box3; first: number; end: number }[] = [];
  const point = new T.Vector3(),
    last = new T.Vector3();
  // A block straddling the gap between islands would appear in almost
  // every narrow view. Split at long jumps without reordering indices.
  let run: (typeof runs)[number] | undefined, block: Block | undefined;
  for (let i = 0; i < count; i += 3) {
    point.fromBufferAttribute(p, index ? index[i] : i);
    if (!run || i % runSize === 0 || point.distanceToSquared(last) > 16 * 16) {
      run = { box: new T.Box3(), first: blocks.length, end: blocks.length };
      runs.push(run);
      block = undefined;
    }
    if (!block || i - block.start >= blockSize) {
      block = { box: new T.Box3(), start: i };
      blocks.push(block);
      run.end++;
    }
    block.box.expandByPoint(point);
    block.box.expandByPoint(
      point.fromBufferAttribute(p, index ? index[i + 1] : i + 1),
    );
    block.box.expandByPoint(
      last.fromBufferAttribute(p, index ? index[i + 2] : i + 2),
    );
  }
  for (const { box, first, end } of runs)
    for (let j = first; j < end; j++)
      box.union(blocks[j].box.expandByScalar(0.004));

  // Only visit the outermost visible blocks at each end. All intervening
  // glass must stay in the single transparent draw anyway.
  function edge(view: T.Frustum, dir: 1 | -1) {
    for (
      let i = dir === 1 ? 0 : runs.length - 1;
      i >= 0 && i < runs.length;
      i += dir
    ) {
      const run = runs[i];
      if (!view.intersectsBox(run.box)) continue;
      for (
        let j = dir === 1 ? run.first : run.end - 1;
        j >= run.first && j < run.end;
        j += dir
      )
        if (view.intersectsBox(blocks[j].box)) return j;
    }
    return -1;
  }
  return (view: T.Frustum) => {
    const left = edge(view, 1);
    if (left < 0) return geo.setDrawRange(0, 0);
    const start = blocks[left].start,
      end = blocks[edge(view, -1) + 1]?.start ?? count;
    geo.setDrawRange(start, end - start);
  };
}

// MeshStandardMaterial normalizes directions before interpolation. Scale
// the largest component to the edge of the signed byte cube, so only two
// components incur rounding error (at most 0.32 degrees). Keep the full
// precision source for occlusion, seam matching and sharper highlights.
function packRoughNormals(geometry: T.BufferGeometry) {
  const { normal, position, color } = geometry.attributes;
  if (
    !color ||
    Object.keys(geometry.attributes).length !== 3 ||
    !(position.array instanceof Int16Array) ||
    !(normal instanceof T.BufferAttribute) ||
    !normal.normalized ||
    normal.itemSize !== 3 ||
    !(normal.array instanceof Int16Array) ||
    Object.keys(geometry.morphAttributes).length
  )
    return;
  const source = normal.array;
  const data = new Int8Array(source.length);
  for (let i = 0; i < source.length; i += 3) {
    const x = source[i],
      y = source[i + 1],
      z = source[i + 2];
    const k = 127 / Math.max(1, Math.abs(x), Math.abs(y), Math.abs(z));
    data[i] = Math.round(x * k);
    data[i + 1] = Math.round(y * k);
    data[i + 2] = Math.round(z * k);
  }
  geometry.setAttribute("normal", new T.BufferAttribute(data, 3, true));
}

export function plazaBatches(
  land: T.Group,
  shells?: ReturnType<typeof roomShells>,
  whenShaded: (done: () => void) => void = (done) => done(),
  hasPool = false,
) {
  const cull: Array<(view: T.Frustum, hidden: number) => void> = [];
  const compact: { geometry: T.BufferGeometry; rough: boolean }[] = [];
  for (const mesh of land.children) {
    if (!(mesh instanceof T.Mesh)) continue;
    const mat = mesh.material as T.Material;
    const geo = mesh.geometry as T.BufferGeometry;
    const triangles = (geo.index?.count ?? geo.attributes.position.count) / 3;
    if (
      mat.transparent &&
      triangles >= 620 &&
      !geo.groups.length &&
      geo.drawRange.start === 0 &&
      geo.drawRange.count === Infinity
    ) {
      cull.push(glassRange(geo));
    }
    if (!mat.transparent && triangles >= 620) {
      // The wind shader can lift the tips of the folded leaves by 57 mm.
      const clip = partition(geo, mat.alphaTest > 0 ? 0.064 : 0.004, shells);
      if (clip) {
        mesh.material = [mat];
        cull.push(clip);
      }
    }
    shells?.sorted(geo);
    if (
      mat instanceof T.MeshBasicMaterial ||
      mat instanceof T.MeshStandardMaterial ||
      mat instanceof T.MeshLambertMaterial ||
      mat instanceof RigidShaderMaterial
    )
      packPosition(mesh);
    if (
      (mat instanceof T.MeshStandardMaterial ||
        mat instanceof T.MeshBasicMaterial) &&
      !mat.transparent &&
      geo.attributes.position.count >= 256
    )
      compact.push({
        geometry: geo,
        rough:
          mat instanceof T.MeshStandardMaterial &&
          mat.roughness >= 0.4 &&
          mat.vertexColors &&
          !mat.normalMap &&
          !mat.displacementMap,
      });
  }
  whenShaded(() => {
    for (const { geometry, rough } of compact) {
      const vertices = sharePackedVertices(geometry);
      if (vertices) shells?.remap(geometry.index!, vertices);
      if (rough) packRoughNormals(geometry);
    }
  });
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
    if (current.equals(previous)) return false;
    previous.copy(current);
    frustum.setFromProjectionMatrix(current);
    const hidden = hiddenBelow(camera, frustum, hasPool);
    for (const update of cull) update(frustum, hidden);
    return true;
  };
}
