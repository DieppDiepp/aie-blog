import * as T from "three";
import { part } from "./parts";
import { barkPixels, barkSize } from "./bark-paint";

export function barkTexture(pixels: Uint8Array | null = barkPixels()) {
  const map = new T.DataTexture(pixels, barkSize, barkSize);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.repeat.set(16, 16);
  map.anisotropy = 2;
  map.needsUpdate = true;
  return map;
}

export function barkMaterial(map = barkTexture()) {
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
