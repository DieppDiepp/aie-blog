import * as T from "three";

// Keep the avatar in joint-local metres. All walking pieces fit inside
// [-1, 1], so normalized shorts decode directly to shader coordinates.
// Fill the final arrays once, without boxed indices or per-piece defaults.
function tailoredGeometry(pieces: T.Mesh[]) {
  let size = 0,
    elements = 0;
  for (const { geometry: g } of pieces) {
    const { position, normal, color, tailoring } = g.attributes;
    if (
      !g.index ||
      !(position?.array instanceof Float32Array) ||
      position.itemSize !== 3 ||
      !(normal?.array instanceof Int16Array) ||
      !normal.normalized ||
      normal.itemSize !== 3 ||
      !(color?.array instanceof Uint16Array) ||
      !color.normalized ||
      color.itemSize !== 3 ||
      (tailoring &&
        (tailoring.itemSize !== 4 || !(tailoring.array instanceof Int8Array)))
    )
      return;
    size += position.count;
    elements += g.index.count;
  }
  const points = new Int16Array(3 * size);
  const normals = new Int16Array(3 * size);
  const colors = new Uint16Array(3 * size);
  const flags = new Int8Array(4 * size);
  const joints = new Uint8Array(size);
  const indices =
    size <= 65535 ? new Uint16Array(elements) : new Uint32Array(elements);
  let offset = 0,
    cursor = 0;
  for (let i = 0; i < pieces.length; i++) {
    const g = pieces[i].geometry;
    const { position, normal, color, tailoring } = g.attributes;
    const source = position.array;
    for (let k = 0; k < source.length; k++) {
      const v = source[k];
      // Fall back to the original meshes for oversized new accessories.
      if (Math.abs(v) > 1) return;
      points[3 * offset + k] = Math.round(v * 32767);
    }
    normals.set(normal.array, offset * 3);
    colors.set(color.array, offset * 3);
    if (tailoring) flags.set(tailoring.array, offset * 4);
    joints.fill(i, offset, offset + position.count);
    const index = g.index!.array;
    for (let j = 0; j < index.length; j++)
      indices[cursor++] = offset + index[j];
    offset += position.count;
  }
  const g = new T.BufferGeometry();
  g.setIndex(new T.BufferAttribute(indices, 1));
  g.setAttribute("position", new T.BufferAttribute(points, 3, true));
  g.setAttribute("normal", new T.BufferAttribute(normals, 3, true));
  g.setAttribute("color", new T.BufferAttribute(colors, 3, true));
  g.setAttribute("tailoring", new T.BufferAttribute(flags, 4));
  g.setAttribute("stitch", new T.BufferAttribute(joints, 1));
  return g;
}

// The traveller's pieces are rigid between pivots. Keep their authored local
// coordinates (the hem, braid and embroidery use them) and gather only the
// matrices at draw time. The face, sword, eyes and trail are independent.
export function batchOutfit(
  root: T.Object3D,
  body: T.Group,
  fabric: T.ShaderMaterial,
) {
  const pieces: T.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof T.Mesh && o.material === fabric) pieces.push(o);
  });
  // Seven vertex uniform vectors per pivot. Leave headroom for the camera,
  // sun and animation on a minimum WebGL2 implementation (256 vectors).
  if (pieces.length < 2 || pieces.length > 28) return;
  const geometry = tailoredGeometry(pieces);
  if (!geometry) return;
  const pivots = pieces.map((o) => o.parent!);
  // Each source is the identity mesh produced by bake() at its joint.
  const views = pivots.map(() => new T.Matrix4());
  const normals = pivots.map(() => new T.Matrix3());
  fabric.defines.OUTFIT_PARTS = pivots.length;
  fabric.uniforms.outfitView = { value: views };
  fabric.uniforms.outfitNormal = { value: normals };
  const mesh = new T.Mesh(geometry, fabric);
  mesh.name = "Traveller tailoring";
  // The stride, airborne pose, ponytail and hovering guide all follow the
  // body. The untransformed geometry has no meaningful object-space bounds.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 2.35);
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    for (let i = 0; i < pivots.length; i++) {
      views[i].multiplyMatrices(
        camera.matrixWorldInverse,
        pivots[i].matrixWorld,
      );
      normals[i].getNormalMatrix(views[i]);
    }
  };
  for (const o of pieces) {
    o.removeFromParent();
    o.geometry.dispose();
  }
  body.add(mesh);
  return mesh;
}
