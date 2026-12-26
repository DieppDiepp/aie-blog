import * as T from "three";

// Keep the avatar in joint-local metres. All walking pieces fit inside
// [-1, 1], so normalized shorts decode directly to shader coordinates.
// Fill the final arrays once, without boxed indices or per-piece defaults.
function tailoredGeometry(pieces: T.Mesh[]) {
  let size = 0,
    elements = 0,
    bowIndices = 0;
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
    bowIndices += g.userData.bowIndices ?? 0;
    size += position.count;
    elements += g.index.count;
  }
  const points = new Int16Array(3 * size);
  const normals = new Int16Array(3 * size);
  const colors = new Uint8Array(3 * size);
  const flags = new Int8Array(4 * size);
  const joints = new Uint8Array(size);
  const indices =
    size <= 65535 ? new Uint16Array(elements) : new Uint32Array(elements);
  let offset = 0,
    front = 0,
    cursor = bowIndices;
  for (let i = 0; i < pieces.length; i++) {
    const g = pieces[i].geometry;
    const { position, normal, color, tailoring } = g.attributes;
    const source = position.array;
    for (let k = 0; k < source.length; k++) {
      const v = source[k];
      // Fall back to the original meshes for oversized new accessories.
      if (Math.abs(v) > 1) return;
      points[3 * offset + k] = Math.round(v * 32767);
      // Store sqrt(linear) so a byte can still distinguish adjacent
      // dark blues. 255² / 65535 = 255 / 257. Decode before interpolation.
      colors[3 * offset + k] = Math.round(
        Math.sqrt(color.array[k] * (255 / 257)),
      );
    }
    normals.set(normal.array, offset * 3);
    if (tailoring) flags.set(tailoring.array, offset * 4);
    joints.fill(i, offset, offset + position.count);
    const index = g.index!.array;
    // Only the opaque bow moves to the start. Preserve joint numbers
    // and the trailing rigid range used by the fitting room.
    const lead = g.userData.bowIndices ?? 0;
    for (let j = 0; j < lead; j++) indices[front++] = offset + index[j];
    for (let j = lead; j < index.length; j++)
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

// In the fitting room a tight portrait can leave the boots, legs and
// sleeves entirely outside the lens. Trim only a contiguous run of rigid
// joints from the end, never the wind-deformed cloth or hair. Keep bounds
// alone after baking, and allow for rounding to normalized shorts.
function previewRange(pieces: T.Mesh[]) {
  const tail: { i: number; bounds: T.Box3; count: number }[] = [];
  for (let i = pieces.length - 1; i >= 0; i--) {
    const g = pieces[i].geometry;
    if (g.attributes.tailoring) break;
    const bounds = new T.Box3().setFromBufferAttribute(
      g.attributes.position as T.BufferAttribute,
    );
    bounds.expandByScalar(1 / 32767);
    tail.push({ i, bounds, count: g.index!.count });
  }
  const lens = new T.Frustum(),
    box = new T.Box3();
  return (camera: T.Camera, views: T.Matrix4[], geometry: T.BufferGeometry) => {
    lens.setFromProjectionMatrix(camera.projectionMatrix);
    let count = geometry.index!.count;
    for (const part of tail) {
      box.copy(part.bounds).applyMatrix4(views[part.i]);
      if (lens.intersectsBox(box)) break;
      count -= part.count;
    }
    geometry.setDrawRange(0, count);
  };
}

// The traveller's pieces are rigid between pivots. Keep their authored local
// coordinates (the hem, braid and embroidery use them) and gather only the
// matrices at draw time. The painted face stays independent.
export function batchOutfit(
  root: T.Object3D,
  body: T.Group,
  fabric: T.ShaderMaterial,
  mode: "walk" | "stand" = "walk",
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
  const crop = mode === "stand" ? previewRange(pieces) : undefined;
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
  const radius = 2.35;
  const bounds = new T.Sphere(new T.Vector3(0, 1, 0), radius);
  geometry.boundingSphere = bounds;
  // The drone and body are siblings. Only extend the wardrobe bound
  // while the guide is beyond the usual shoulder orbit. Body yaw leaves
  // the centre unchanged and its largest scale is one.
  function fitGuide(at: T.Vector3) {
    const dx = at.x - body.position.x,
      dy = at.y - body.position.y - body.scale.y,
      dz = at.z - body.position.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    bounds.radius = d2 > (radius - 0.32) ** 2 ? Math.sqrt(d2) + 0.32 : radius;
  }
  function bind(target: T.Mesh, joints: (T.Object3D | undefined)[]) {
    target.onBeforeRender = (_renderer, _scene, camera) => {
      for (let i = 0; i < joints.length; i++) {
        const joint = joints[i];
        if (joint)
          views[i].multiplyMatrices(
            camera.matrixWorldInverse,
            joint.matrixWorld,
          );
        // The guide shares the walking batch but is outside the cloned
        // body hierarchy. Keep it behind the portrait lens.
        else views[i].makeTranslation(0, 0, 10);
        normals[i].getNormalMatrix(views[i]);
      }
      crop?.(camera, views, target.geometry);
    };
  }
  bind(mesh, pivots);
  // Object3D.clone shares geometry but drops onBeforeRender. Pair the
  // copied hierarchy once, before the portrait can be rotated or zoomed.
  function fitPortrait(sitter: T.Group) {
    const copies = new Map<T.Object3D, T.Object3D>();
    function pair(original: T.Object3D, copy: T.Object3D) {
      copies.set(original, copy);
      original.children.forEach((child, i) => pair(child, copy.children[i]));
    }
    pair(body, sitter);
    const portrait = copies.get(mesh);
    if (portrait instanceof T.Mesh)
      bind(
        portrait,
        pivots.map((j) => copies.get(j)),
      );
  }
  for (const o of pieces) {
    o.removeFromParent();
    o.geometry.dispose();
  }
  body.add(mesh);
  return Object.assign(mesh, { fitPortrait, fitGuide });
}
