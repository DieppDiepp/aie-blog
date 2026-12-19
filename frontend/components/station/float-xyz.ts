import * as T from "three";

// Only plain, tightly packed xyz streams can bypass Three's component
// accessors. Interleaved, normalized and half-float inputs still use them.
export function floatXYZ(a: T.BufferAttribute | T.InterleavedBufferAttribute) {
  return a instanceof T.BufferAttribute &&
    a.itemSize === 3 &&
    !a.normalized &&
    a.array instanceof Float32Array
    ? a.array
    : undefined;
}

// Area-weighted normals for a freshly built indexed surface. Keep the
// accumulation in Float32 and the same triangle order as Three, including
// tiny triangles, before packing a final unit vector for each vertex.
export function surfaceNormals(geo: T.BufferGeometry, bits: 8 | 16 | 32 = 32) {
  const p = floatXYZ(geo.attributes.position);
  const index = geo.index;
  if (!p || !index || index.normalized || geo.attributes.normal) {
    geo.computeVertexNormals();
    if (bits !== 32) packNormals(geo, bits);
    return;
  }
  const n = new Float32Array(p.length);
  const ids = index.array;
  for (let k = 0; k < ids.length; k += 3) {
    const a = ids[k] * 3,
      b = ids[k + 1] * 3,
      c = ids[k + 2] * 3;
    const ux = p[c] - p[b],
      uy = p[c + 1] - p[b + 1],
      uz = p[c + 2] - p[b + 2];
    const vx = p[a] - p[b],
      vy = p[a + 1] - p[b + 1],
      vz = p[a + 2] - p[b + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    n[a] += x;
    n[a + 1] += y;
    n[a + 2] += z;
    n[b] += x;
    n[b + 1] += y;
    n[b + 2] += z;
    n[c] += x;
    n[c + 1] += y;
    n[c + 2] += z;
  }
  for (let j = 0; j < n.length; j += 3) {
    const x = n[j],
      y = n[j + 1],
      z = n[j + 2];
    const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    n[j] = x * scale;
    n[j + 1] = y * scale;
    n[j + 2] = z * scale;
  }
  geo.setAttribute("normal", new T.BufferAttribute(n, 3));
  if (bits !== 32) packNormals(geo, bits);
}

export function packNormals(geo: T.BufferGeometry, bits: 8 | 16) {
  const attr = geo.attributes.normal;
  const src = floatXYZ(attr);
  const data =
    bits === 8 ? new Int8Array(3 * attr.count) : new Int16Array(3 * attr.count);
  const scale = bits === 8 ? 127 : 32767;
  const packed = new T.BufferAttribute(data, 3, true);
  if (src) {
    for (let i = 0; i < data.length; i++) data[i] = Math.round(src[i] * scale);
  } else {
    for (let i = 0; i < attr.count; i++)
      packed.setXYZ(i, attr.getX(i), attr.getY(i), attr.getZ(i));
  }
  geo.setAttribute("normal", packed);
}
