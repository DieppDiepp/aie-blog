import * as T from "three";
import { bridges, coastPoint, shore } from "./archipelago";
import { surfaceNormals } from "./float-xyz";

// Continue the amber curb down to the bridge spars and the upper engine
// collar. The bridge carries trunk lines in place of the promenade glass.
// Each course starts at the previous setback, measured from the same
// mitres as the walking surface. Heights and setbacks are in metres.
const profile = [
  // setback, height, terrace / causeway finishes, approximate bay pitch
  [0.427, -0.302, 6, 6, 2.1],
  [0.397, -0.532, 2, 2, 2.1],
  [0.305, -0.601, 4, 11, 3.9],
  [0.272, -1.452, 3, 3, 2.1],
  [0.268, -1.551, 6, 1, 2.1],
  [0.147, -2.163, 2, 2, 2.1],
  [0.105, -2.236, 11, 0, 2.8],
  [-0.294, -3.274, 0, 0, 2.8],
  [-0.475, -4.191, 0, 0, 2.8],
] as const;

const units = 1024;
export function promenadeHull(scene: T.Scene, paint: T.ShaderMaterial) {
  const xyz: number[] = [], uv: number[] = [], faces: number[] = [];
  const sectors: {
    nx: number;
    nz: number;
    plane: number;
    box: T.Box3;
    indices: Uint16Array;
  }[] = [];
  const p = new T.Vector3();
  for (let i = 0; i < shore.length; i++) {
    // Leave the outer cliffs entirely to the four lathed hulls.
    if (bridges.some(({ rim }) => i >= rim.first && i < rim.first + rim.count))
      continue;
    const span = bridges.some(({ rim }) =>
      i === rim.first - 1 || i === rim.first + rim.count);
    const j = (i + 1) % shore.length;
    const a = coastPoint(i, 0), b = coastPoint(j, 0);
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const nx = (b.z - a.z) / length, nz = (a.x - b.x) / length;
    const box = new T.Box3();
    const start = faces.length;
    for (let k = 0; k + 1 < profile.length; k++) {
      const [, , deck, conduit, pitch] = profile[k];
      const finish = span ? conduit : deck;
      const bays = Math.max(1, Math.round(length / pitch));
      const base = xyz.length / 3;
      for (const corner of [i, j]) {
        for (let h = 0; h <= 1; h++) {
          const [inset, y] = profile[k + h];
          const { x, z } = coastPoint(corner, inset);
          xyz.push(x, y, z);
          uv.push(corner === i ? 0 : 6 * bays, 2 * finish + h);
          box.expandByPoint(p.set(x, y, z));
        }
      }
      faces.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
    box.expandByScalar(0.001);
    sectors.push({
      nx, nz, plane: nx * a.x + nz * a.z, box,
      indices: new Uint16Array(faces.slice(start)),
    });
  }

  // Flat normals at the creases and hard mitres keep the glass aligned
  // with its own mullions. One fixed-point step is less than a millimetre.
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute("uv", new T.Uint8BufferAttribute(uv, 2));
  const index = new T.Uint16BufferAttribute(faces, 1).setUsage(T.DynamicDrawUsage);
  geo.setIndex(index);
  surfaceNormals(geo, 8);
  const packed = Int16Array.from(xyz, (n) => {
    const v = Math.round(n * units);
    if (v < -32768 || v > 32767) throw new RangeError("Promenade outside ±32 m");
    return v;
  });
  geo.setAttribute("position", new T.BufferAttribute(packed, 3));
  const mesh = new T.InstancedMesh(geo, paint, 1);
  const scale = 1 / units;
  mesh.setMatrixAt(0, new T.Matrix4().makeScale(scale, scale, scale));
  mesh.name = "Promenade hull";
  mesh.renderOrder = 95;
  mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  scene.add(mesh);

  // A descending section never widens. From above, an eye inboard of
  // its deepest seam sees only back faces. A view through the hub sees
  // several disconnected strips. Keep just those in one indexed draw,
  // reusing the last prefix and the hidden tail on the next turn.
  return (lens: T.Frustum, eye: T.Vector3) => {
    let count = 0, changed = false;
    for (const s of sectors) {
      if (eye.y >= 0 && eye.x * s.nx + eye.z * s.nz < s.plane - 0.5)
        continue;
      if (!lens.intersectsBox(s.box)) continue;
      // Each section starts on its own vertex and has the same length.
      if (index.array[count] !== s.indices[0]) {
        index.array.set(s.indices, count);
        changed = true;
      }
      count += s.indices.length;
    }
    mesh.visible = count > 0;
    if (changed) index.needsUpdate = true;
    geo.setDrawRange(0, count);
  };
}
