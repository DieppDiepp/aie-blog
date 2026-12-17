import * as T from "three";

// Local, short-range occlusion for the permanent metalwork. A quarter-metre
// cell is enough to pick up the underside of a deck and the gaps under
// eaves. No lightmaps are uploaded and moving objects never enter this grid.
const row = 256,
  slice = row * row;
export function shadeStructure(
  land: T.Group,
  exclude: T.Material[],
  finish?: (mat: T.MeshStandardMaterial, source: T.Material) => void,
) {
  const field = new Uint8Array(slice * 64);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  function stamp(x: number, y: number, z: number) {
    const u = Math.floor(x * 4) + 128,
      v = Math.floor(z * 4) + 128,
      h = Math.floor(y * 4) + 4;
    if (u >= 0 && u < 256 && v >= 0 && v < 256 && h >= 0 && h < 64)
      field[u + v * row + h * slice] = 1;
  }
  function face() {
    const abx = b.x - a.x,
      aby = b.y - a.y,
      abz = b.z - a.z;
    const acx = c.x - a.x,
      acy = c.y - a.y,
      acz = c.z - a.z;
    const length = Math.max(
      Math.abs(abx),
      Math.abs(aby),
      Math.abs(abz),
      Math.abs(acx),
      Math.abs(acy),
      Math.abs(acz),
    );
    if (length < 0.23) return;
    const n = Math.min(22, Math.ceil(length * 5));
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        stamp(
          a.x + (abx * i + acx * j) / n,
          a.y + (aby * i + acy * j) / n,
          a.z + (abz * i + acz * j) / n,
        );
      }
  }
  const opaque = land.children.filter(
    (o): o is T.Mesh<T.BufferGeometry, T.MeshStandardMaterial> =>
      o instanceof T.Mesh &&
      o.material instanceof T.MeshStandardMaterial &&
      !o.material.transparent &&
      !o.material.map,
  );
  for (const mesh of opaque) {
    const { attributes, index } = mesh.geometry;
    const p = attributes.position;
    for (let i = 0; i < p.count; i++) stamp(p.getX(i), p.getY(i), p.getZ(i));
    for (let i = 0; i < (index?.count ?? p.count); i += 3) {
      a.fromBufferAttribute(p, index ? index.getX(i) : i);
      b.fromBufferAttribute(p, index ? index.getX(i + 1) : i + 1);
      c.fromBufferAttribute(p, index ? index.getX(i + 2) : i + 2);
      face();
    }
  }
  function density(x: number, y: number, z: number) {
    const u = Math.floor(x * 4) + 128,
      v = Math.floor(z * 4) + 128,
      h = Math.floor(y * 4) + 4;
    if (u < 1 || u >= 255 || v < 1 || v >= 255 || h < 1 || h >= 63) return 0;
    const k = u + v * row + h * slice;
    return (
      (field[k] * 2 +
        field[k - 1] +
        field[k + 1] +
        field[k - row] +
        field[k + row] +
        field[k - slice] +
        field[k + slice]) *
      0.125
    );
  }
  for (const mesh of opaque) {
    const geo = mesh.geometry;
    if (
      exclude.includes(mesh.material) ||
      geo.attributes.color ||
      !geo.attributes.normal
    )
      continue;
    const p = geo.attributes.position,
      n = geo.attributes.normal;
    const tint = new Uint8Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const nx = n.getX(i),
        ny = n.getY(i),
        nz = n.getZ(i);
      const near = density(x + 0.39 * nx, y + 0.39 * ny, z + 0.39 * nz);
      const far = density(x + 0.83 * nx, y + 0.83 * ny, z + 0.83 * nz);
      const cover = density(x + 0.32 * nx, y + 0.64 + 0.32 * ny, z + 0.32 * nz);
      const occlusion = Math.min(
        0.65,
        0.47 * near +
          0.28 * far +
          0.25 * cover +
          0.24 * Math.max(0, 1 - y * 2.2) +
          0.14 * Math.max(0, -ny),
      );
      tint[3 * i] = Math.round(255 * (1 - occlusion));
      tint[3 * i + 1] = Math.round(255 * (1 - 0.91 * occlusion));
      tint[3 * i + 2] = Math.round(255 * (1 - 0.72 * occlusion));
    }
    // The moving train also uses the palette, with no per-vertex tint.
    const original = mesh.material;
    mesh.material = original.clone();
    finish?.(mesh.material, original);
    mesh.material.vertexColors = true;
    geo.setAttribute("color", new T.BufferAttribute(tint, 3, true));
  }
}
