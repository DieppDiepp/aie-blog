import * as T from "three";
import { bake, box, group, lit, metal, part, radial, ring } from "./parts";

// A distant gallery, gantries and shafts from the high clerestory.
// All lighting here is unlit geometry or vertex shading. No postprocess pass.
export function vault(scene: T.Scene) {
  const gallery = group(scene);
  const steel = metal(0x242932, 0.7, 0.39),
    sill = metal(0x605755, 0.57, 0.35),
    copper = metal(0xbc743d, 0.7, 0.34),
    dark = metal(0x0e131e, 0.36, 0.55),
    cold = lit(0x9ebada),
    warm = lit(0xffac46),
    light = lit(0xffffe2);
  radial(gallery, 24, (g, bay) => {
    box(g, steel, 0, 0, 28, 7.42, 36, 0.65);
    box(g, sill, 3.4, 0, 26.52, 0.51, 34, 1.26);
    box(g, copper, 3.2, 0, 25.87, 0.06, 34, 0.05);
    for (let deck = -3; deck <= 3; deck++) {
      const y = deck * 4.6;
      box(g, dark, 0, y, 27.53, 6.4, 3.32, 0.32);
      box(g, steel, 0, y - 1.24, 26.4, 7.08, 0.22, 2.33);
      box(g, warm, 0, y - 1.24, 25.19, 4.42, 0.034, 0.05);
      box(g, copper, 0, y - 0.51, 25.35, 6.7, 0.058, 0.05);
      for (let j = 0; j < 8; j++) {
        const x = (j - 3.5) * 0.84;
        const id = Math.abs(bay * 91 + deck * 43 + j * 19);
        box(g, steel, x, y - 0.84, 25.35, 0.039, 0.71, 0.048);
        if (id % 6 !== 0)
          box(
            g,
            id % 4 ? warm : cold,
            x,
            y + 0.96,
            27.25,
            id % 2 ? 0.23 : 0.43,
            0.09,
            0.11,
          );
        if (id % 3 === 0) box(g, light, x, y - 0.49, 25.31, 0.06, 0.055, 0.12);
      }
    }
  });
  for (let i = -3; i <= 3; i++) {
    ring(gallery, steel, 25.31, i * 4.6 - 1.64, 0.34);
    ring(gallery, copper, 25.04, i * 4.6 - 1.57, 0.09);
  }
  for (const side of [-1, 1]) {
    const girder = group(gallery, side * 8.8, 0, 1);
    girder.rotation.z = side * 0.16;
    for (let k = -4; k <= 4; k++) {
      box(girder, sill, 0, k * 3, 0, 0.86, 2.98, 1.14);
      box(girder, steel, 0, k * 3, 0.58, 0.52, 2.66, 0.08);
      box(girder, k % 2 ? light : warm, 0, k * 3, 0.632, 0.064, 1.27, 0.04);
      box(girder, copper, 0, k * 3 - 1.4, 0, 0.97, 0.086, 1.25);
    }
  }
  bake(gallery);
  // Transparency is depth tested against the mechanism. Noise-free falloff
  // avoids texture downloads and full-screen blur on mobile.
  const rays = group(scene);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader:
      "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec2 v; void main(){
      float x=abs(v.x-.5)*2.;
      float a=pow(1.-smoothstep(.0,1.,x),1.6)*smoothstep(.0,.84,v.y);
      gl_FragColor=vec4(.68,.82,1.,.23*a);
    }`,
  });
  for (const [x, z, w] of [
    [-6, 2, 4.5],
    [-7, 2, 0.9],
    [-9, 2, 1.5],
    [7, -2, 5.5],
    [9, -4, 1.4],
    [12, -4, 3.5],
  ]) {
    const ray = part(rays, new T.PlaneGeometry(w, 24), material, x, 3, z);
    ray.rotation.z = -0.34;
  }
  bake(rays);
}
