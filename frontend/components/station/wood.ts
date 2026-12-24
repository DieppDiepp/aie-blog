import * as T from "three";
import { surfaceNormals } from "./float-xyz";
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
  const bark = new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.49,
    vertexColors: true,
    roughness: 0.9,
  });
  // Read one mip-filtered texel for pigment, relief and lichen. Derive
  // the slope from neighbouring fragments instead of looking up the
  // same colour three more times through Three's forward bump filter.
  bark.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `
      vec4 rind = texture2D(map, vMapUv);
      vec3 up = viewMatrix[1].xyz;
      float altitude = cameraPosition.y-dot(vViewPosition,up);
      // Root flares and upward facing forks retain more moisture.
      float damp = 1.-smoothstep(.26,3.86,altitude);
      float shelf = max(0.,dot(vNormal,up));
      float bed = rind.a+.33*damp+.22*shelf+.22*(.52-vColor.r);
      float moss = smoothstep(.677,.913,bed);
      float fleck = smoothstep(.15,.41,rind.r+.16*(bed-.8));
      vec3 growth = vec3(.29,.58,.156)*rind.r + vec3(.012,.023,.013)
                   + fleck*vec3(.28,.39,.07);
      // Keep the pigment contrast when mip filtering smooths the grooves.
      vec3 fibre = rind.rgb*(.65+2.44*rind.r);
      diffuseColor.rgb *= mix(fibre,growth,moss*.93);
      `,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `
      vec2 grain=vec2(dFdx(rind.r),dFdy(rind.r));
      normal=perturbNormalArb(-vViewPosition,normal,grain*bumpScale,faceDirection);
      `,
      );
  };
  return bark;
}
export type Limb = [x: number, y: number, z: number, r: number];
// Parallel transport keeps the bark running along the grain even around
// elbows. Duplicate only the seam vertices so interpolation never crosses
// through the trunk, then share their normals for continuous highlights.
export function grow(
  tree: T.Group,
  bark: T.Material,
  rand: () => number,
  distant?: number[],
  ends?: number[],
) {
  const paint = new T.Color(),
    shade = new T.Color(0x594c44),
    ridge = new T.Color(0xfff7e6);
  // Every limb of a tree has the same material and local transform.
  // Append them before computing the normals so the grove does not
  // allocate a Mesh, a geometry and five typed buffers per branch.
  const geo = new T.BufferGeometry();
  const trunk = part(tree, geo, bark, 0, 0, 0);
  const positions: number[] = [],
    colors: number[] = [],
    texels: number[] = [],
    index: number[] = [],
    seams: number[] = [];
  const normal = new T.Vector3(),
    binormal = new T.Vector3(),
    rotation = new T.Quaternion(),
    point = new T.Vector3(),
    last = new T.Vector3(),
    center = new T.Vector3(),
    next = new T.Vector3(),
    tangent = new T.Vector3();
  function limb(knots: Limb[], sides = 7, density = 2) {
    const path = new T.CatmullRomCurve3(
      knots.map(([x, y, z]) => new T.Vector3(x, y, z)),
    );
    const steps = (knots.length - 1) * density;
    path.getPoint(0, last);
    // Same centred samples as Curve.getTangent without two fresh
    // Vector3 allocations per ring. Reuse the sweep's scratch point.
    path.getPoint(0.0001, tangent).sub(last).normalize();
    point.set(
      Math.abs(tangent.x) < 0.9 ? 1 : 0,
      0,
      Math.abs(tangent.x) < 0.9 ? 0 : 1,
    );
    normal.crossVectors(tangent, point).normalize();
    const flutes = Array.from({ length: sides }, () => rand());
    const stride = sides + 1;
    // Aim for 72 triangles per culling box. Never split the rings
    // between two knots, even on the wide, fluted central trunk.
    const stripSteps =
      density * Math.max(1, Math.floor(36 / (sides * density)));
    // Whole turns around the circumference make the two edge texels match.
    const wraps = Math.max(1, Math.round(knots[0][3] * 4));
    // Stretch the grain along old, thick limbs. Keep the full number
    // of wraps around each ring so the duplicated seam texels line up.
    const rate = 0.74 - 0.39 * Math.min(1, knots[0][3]);
    let length = flutes[0];
    for (let i = 0; i <= steps; i++) {
      if (i) {
        const t = i / steps;
        path.getPoint(t, center);
        path.getPoint(t - 0.0001, point);
        path
          .getPoint(Math.min(1, t + 0.0001), next)
          .sub(point)
          .normalize();
      } else {
        center.copy(last);
        next.copy(tangent);
      }
      const start = positions.length / 3;
      length += center.distanceTo(last) * rate;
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
      // Seat a branch in its parent with a short ambient shadow.
      const joint =
        knots[0][1] > 0 && i < density ? 0.57 + (0.43 * i) / density : 1;
      for (let j = 0; j < sides; j++) {
        const angle = (Math.PI * 2 * j) / sides + (0.68 * i) / steps;
        const grain = 0.72 * flutes[j] + 0.28 * rand();
        const r = width * (0.85 + 0.29 * grain);
        point
          .copy(center)
          .addScaledVector(normal, r * Math.cos(angle))
          .addScaledVector(binormal, r * Math.sin(angle));
        const a = start + j;
        positions.push(point.x, point.y, point.z);
        paint
          .copy(shade)
          .lerp(ridge, Math.min(1, 0.09 + 1.14 * grain + (0.12 * i) / steps));
        const ground = 0.5 + 0.5 * T.MathUtils.smoothstep(point.y, 0, 0.81);
        const occlusion = ground * joint;
        colors.push(
          Math.round(occlusion * paint.r * 255),
          Math.round(occlusion * paint.g * 255),
          Math.round(occlusion * paint.b * 255),
        );
        texels.push(
          Math.round(((wraps * j) / sides / 16) * 65535),
          Math.round((length / 16) * 65535),
        );
        if (i)
          index.push(a - stride, a + 1 - stride, a + 1, a - stride, a + 1, a);
      }
      // The distant silhouette follows each branch knot and every
      // fluted trunk ring, with the same normals, bark grain and seam.
      if (distant && i && (density !== 2 || i % 2 === 0)) {
        const previous = start - stride * (density === 2 ? 2 : 1);
        for (let j = 0; j < sides; j++) {
          const a = previous + j,
            b = start + j;
          distant.push(a, a + 1, b + 1, a, b + 1, b);
        }
      }
      const off = start * 3;
      positions.push(positions[off], positions[off + 1], positions[off + 2]);
      colors.push(colors[off], colors[off + 1], colors[off + 2]);
      texels.push(
        Math.round((wraps / 16) * 65535),
        Math.round((length / 16) * 65535),
      );
      seams.push(start, start + sides);
      if (ends && i && (i === steps || i % stripSteps === 0))
        ends.push(index.length);
    }
  }
  function finish() {
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new T.Uint16BufferAttribute(texels, 2, true));
    geo.setAttribute("color", new T.Uint8BufferAttribute(colors, 3, true));
    geo.setIndex(index);
    surfaceNormals(geo);
    const n = geo.getAttribute("normal");
    for (let j = 0; j < seams.length; j += 2) {
      const i = seams[j],
        other = seams[j + 1];
      normal
        .fromBufferAttribute(n, i)
        .add(point.fromBufferAttribute(n, other))
        .normalize();
      n.setXYZ(i, normal.x, normal.y, normal.z);
      n.setXYZ(other, normal.x, normal.y, normal.z);
    }
    return trunk;
  }
  return { limb, finish };
}
