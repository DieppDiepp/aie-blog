import * as T from "three";
import { bridges } from "./archipelago";
import type { skyLighting } from "./glazing";

// Gravity accelerates the spill as the headwind bends its tail aft.
// All outlets use the same descending sheet. The brightest filaments
// travel in flight time, not at a constant speed in texture space.
export function spillways(
  scene: T.Scene,
  sky: ReturnType<typeof skyLighting>,
  journey: { value: number },
) {
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  function curtain(
    x: number,
    z: number,
    bearing: number,
    width: number,
    depth: number,
  ) {
    const sx = Math.sin(bearing),
      sz = Math.cos(bearing);
    const seed = x * 0.18 + z * 0.46;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const start = vertices.length / 3;
      const throwOut = 3.9 * t - 0.56 * t * t;
      for (let j = 0; j <= 3; j++) {
        const edge = j / 3 - 0.5;
        const dx = edge * width * (1 + 0.52 * t * t);
        const flow = throwOut - 0.43 * edge * edge;
        vertices.push(
          x + flow * sx + dx * sz,
          -0.65 - depth * t * t,
          z + flow * sz - dx * sx + 3.5 * t * t * t,
        );
        uv.push(edge, t, seed);
        if (i && j) {
          const a = start + j;
          indices.push(a - 5, a - 1, a, a - 5, a, a - 4);
        }
      }
    }
  }
  for (const { site, x, z } of bridges) {
    // The falls run outside the rims on the side facing the central bay.
    const a = Math.atan2(-x, -z) + 0.57 * Math.sign(x * z);
    curtain(site.x + 35 * Math.sin(a), site.z + 35 * Math.cos(a), a, 2.1, 18);
  }
  for (const s of [-1, 1]) curtain(6.85 * s, 19.3, s * 0.06, 1.18, 14);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("thread", new T.Float32BufferAttribute(uv, 3));
  g.setIndex(indices);
  const paint = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: { journey, skyWeights: sky.skyWeights },
    vertexShader: `
   attribute vec3 thread;
   varying vec3 cord;
   void main(){
    cord=thread;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
    fragmentShader: `
   uniform float journey;
   uniform vec3 skyWeights;
   varying vec3 cord;
   void main(){
     float t=cord.y;
     float wave=6.2831853*(t-journey);
     float x=cord.x+t*.028*sin(2.*wave+cord.z);
     float foam=.5+.5*sin(67.*x+sin(2.*wave+cord.z)+1.3*sin(31.*x+wave));
     float veil=.48+.28*foam+.19*sin(4.*wave+51.*x+cord.z);
     float a=(1.-smoothstep(.24,.5,abs(x)))*(1.-smoothstep(.42,.99,t));
     vec3 c=skyWeights.x*vec3(.8,.95,1.)+skyWeights.y*vec3(1.,.73,.55)+skyWeights.z*vec3(.24,.52,.82);
     gl_FragColor=vec4(c*mix(vec3(.52,.82,.9),vec3(1.),foam),a*veil);
     #include <colorspace_fragment>
   }`,
  });
  const falls = new T.Mesh(g, paint);
  falls.name = "Skyship falls";
  scene.add(falls);
}
