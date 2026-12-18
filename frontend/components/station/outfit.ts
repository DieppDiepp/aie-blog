import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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
  const sources = pieces.map(({ geometry: g }, i) => {
    const count = g.attributes.position.count;
    if (!g.hasAttribute("tailoring"))
      g.setAttribute(
        "tailoring",
        new T.BufferAttribute(new Int8Array(4 * count), 4),
      );
    g.setAttribute(
      "stitch",
      new T.BufferAttribute(new Uint8Array(count).fill(i), 1),
    );
    return g;
  });
  const geometry = mergeGeometries(sources);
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
