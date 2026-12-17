import * as T from "three";
import { part } from "./parts";

// A repeatable patch of ridged bark. Long fibres follow the branch UVs,
// while the small cross-grain cracks break up continuous bands. One map
// supplies both albedo and relief for the whole grove.
export function barkMaterial() {
  const size = 256;
  const field = new Float32Array(size * size);
  let seed = 7931;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const lattice = new Float32Array(256 * 256);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand() - 0.5;
  function noise(u: number, v: number, w: number, h: number) {
    const x = u * w,
      y = v * h,
      ix = Math.floor(x),
      iy = Math.floor(y);
    const a = ix & (w - 1),
      b = (ix + 1) & (w - 1),
      l = (iy & (h - 1)) * 256,
      k = ((iy + 1) & (h - 1)) * 256;
    const dx = x - ix,
      dy = y - iy;
    const t = dx * dx * (3 - 2 * dx),
      s = dy * dy * (3 - 2 * dy);
    const low = lattice[l + a] + t * (lattice[l + b] - lattice[l + a]);
    const high = lattice[k + a] + t * (lattice[k + b] - lattice[k + a]);
    return low + (high - low) * s;
  }
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = i / size,
        y = j / size;
      const u =
        x +
        0.072 * noise(x, y, 4, 4) +
        0.017 * noise(x, y, 16, 16) +
        0.008 * noise(x, y, 64, 64);
      const v = y + 0.062 * noise(x, y, 8, 4);
      const ridge =
        noise(u, v, 16, 4) +
        0.42 * noise(u, v, 32, 8) +
        0.21 * noise(u, v, 64, 32);
      const split = Math.max(0, 1 - Math.abs(ridge) * 13);
      const chip = noise(u, v, 64, 16) + 0.53 * noise(u, v, 128, 64);
      const grain = 0.36 * ridge + 0.46 * chip + 0.16 * noise(x, y, 128, 128);
      field[i + j * size] = grain - 0.39 * split;
    }
  const data = new Uint8ClampedArray(size * size * 4);
  for (let n = 0; n < field.length; n++) {
    const tone = field[n] * 116 + (rand() - 0.5) * 34;
    const lichen = Math.max(
      0,
      noise((n % size) / size, Math.floor(n / size) / size, 8, 16) +
        tone * 0.002 -
        0.235,
    );
    data[4 * n] = 119 + tone + lichen * 45;
    data[4 * n + 1] = 85 + tone + lichen * 88;
    data[4 * n + 2] = 65 + tone * 0.89 + lichen * 69;
    data[4 * n + 3] = 255;
  }
  const map = new T.DataTexture(new Uint8Array(data.buffer), size, size);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.repeat.set(16, 16);
  map.anisotropy = 2;
  map.needsUpdate = true;
  return new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.022,
    vertexColors: true,
    roughness: 0.9,
  });
}
export type Limb = [x: number, y: number, z: number, r: number];
// Parallel transport keeps the bark running along the grain even around
// elbows. Duplicate only the seam vertices so interpolation never crosses
// through the trunk, then share their normals for continuous highlights.
export function grow(tree: T.Group, bark: T.Material, rand: () => number) {
  const paint = new T.Color(),
    shade = new T.Color(0x594c44),
    ridge = new T.Color(0xfff7e6);
  return (knots: Limb[], sides = 7, density = 2) => {
    const path = new T.CatmullRomCurve3(
      knots.map(([x, y, z]) => new T.Vector3(x, y, z)),
    );
    const steps = (knots.length - 1) * density;
    const tangent = path.getTangent(0),
      normal = new T.Vector3()
        .crossVectors(
          tangent,
          Math.abs(tangent.x) < 0.9
            ? new T.Vector3(1, 0, 0)
            : new T.Vector3(0, 0, 1),
        )
        .normalize();
    const binormal = new T.Vector3(),
      rotation = new T.Quaternion(),
      point = new T.Vector3(),
      last = path.getPoint(0);
    const flutes = Array.from({ length: sides }, () => rand());
    const stride = sides + 1,
      count = (steps + 1) * stride;
    const pos = new T.BufferAttribute(new Float32Array(count * 3), 3);
    const color = new T.BufferAttribute(new Uint8Array(count * 3), 3, true);
    const uv = new T.BufferAttribute(new Uint16Array(count * 2), 2, true);
    const index: number[] = [];
    // Whole turns around the circumference make the two edge texels match.
    const wraps = Math.max(1, Math.round(knots[0][3] * 4));
    let length = flutes[0];
    for (let i = 0; i <= steps; i++) {
      const center = path.getPoint(i / steps),
        next = path.getTangent(i / steps);
      length += center.distanceTo(last) * 0.68;
      last.copy(center);
      normal.applyQuaternion(rotation.setFromUnitVectors(tangent, next));
      tangent.copy(next);
      binormal.crossVectors(tangent, normal);
      const k = Math.min(knots.length - 2, Math.floor(i / density));
      const width = T.MathUtils.lerp(
        knots[k][3],
        knots[k + 1][3],
        i / density - k,
      );
      for (let j = 0; j < sides; j++) {
        const angle = (Math.PI * 2 * j) / sides + (0.68 * i) / steps;
        const grain = 0.72 * flutes[j] + 0.28 * rand();
        const r = width * (0.85 + 0.29 * grain);
        point
          .copy(center)
          .addScaledVector(normal, r * Math.cos(angle))
          .addScaledVector(binormal, r * Math.sin(angle));
        const a = i * stride + j;
        pos.setXYZ(a, point.x, point.y, point.z);
        paint.copy(shade).lerp(ridge, 0.33 + 0.56 * grain + (0.1 * i) / steps);
        const occlusion = 0.5 + 0.5 * T.MathUtils.smoothstep(point.y, 0, 0.81);
        color.setXYZ(
          a,
          occlusion * paint.r,
          occlusion * paint.g,
          occlusion * paint.b,
        );
        uv.setXY(a, (wraps * j) / sides / 16, length / 16);
        if (i)
          index.push(a - stride, a + 1 - stride, a + 1, a - stride, a + 1, a);
      }
      const start = i * stride;
      pos.copyAt(start + sides, pos, start);
      color.copyAt(start + sides, color, start);
      uv.setXY(start + sides, wraps / 16, length / 16);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", pos);
    geo.setAttribute("uv", uv);
    geo.setAttribute("color", color);
    geo.setIndex(index);
    geo.computeVertexNormals();
    const n = geo.getAttribute("normal");
    for (let i = 0; i < count; i += stride) {
      normal
        .fromBufferAttribute(n, i)
        .add(point.fromBufferAttribute(n, i + sides))
        .normalize();
      n.setXYZ(i, normal.x, normal.y, normal.z);
      n.setXYZ(i + sides, normal.x, normal.y, normal.z);
    }
    return part(tree, geo, bark, 0, 0, 0);
  };
}
