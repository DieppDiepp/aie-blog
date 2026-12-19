import * as T from "three";
import { sampleSky, skyLighting } from "./glazing";
import { localSheet, type LoadSheet } from "./scenery";

// Only ±30° of latitude contain painted detail. Keep exactly the old
// horizon tessellation there, then fan the clamped strips to the poles.
export function skyShell() {
  const sides = 72,
    radius = 145;
  const geometry = new T.SphereGeometry(radius, sides, 12);
  const { position, uv } = geometry.attributes;
  for (let row = 1; row <= 11; row++) {
    const v = (row + 9) / 30;
    const r = radius * Math.sin(Math.PI * v);
    const y = radius * Math.cos(Math.PI * v);
    for (let col = 0; col <= sides; col++) {
      const i = row * (sides + 1) + col;
      const a = (2 * Math.PI * col) / sides;
      position.setXYZ(i, -r * Math.cos(a), y, r * Math.sin(a));
      uv.setY(i, 1 - v);
    }
  }
  // Unlit sky, sampled only by UV.
  geometry.deleteAttribute("normal");
  return geometry;
}

export function addSky(scene: T.Scene, load: LoadSheet = localSheet) {
  const map = load("sky");
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  // No minification across the adjacent strips, even on low-DPR displays.
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const weights = new T.Vector3(1, 0, 0);
  const uniforms = skyLighting(map, weights);
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec2 skyUV;
      void main(){
        skyUV=vec2(uv.x,3.0*uv.y-1.0);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        // Keep the painted sky behind the opposite shore from every island.
        gl_Position.z=gl_Position.w;
      }
    `,
    fragmentShader: `
      varying vec2 skyUV;
      ${sampleSky}
      void main(){
        // Looking down from the aircraft exposes the edge of the painted
        // panorama. Blend into the cloud deck before a single row of
        // texels can stretch into vertical streaks across the lower sky.
        vec3 sky=skyColor(skyUV);
        float depth=1.-smoothstep(-.01,.16,skyUV.y);
        vec3 haze=vec3(.451,.672,.847)*skyWeights.x+
                  vec3(.258,.089,.195)*skyWeights.y+
                  vec3(.0075,.0203,.0666)*skyWeights.z;
        float shade=smoothstep(.0,.85,-skyUV.y);
        vec3 abyss=haze*mix(vec3(1.),vec3(.28,.45,.65),shade);
        gl_FragColor=vec4(mix(sky,abyss,depth),1.);
        #include <colorspace_fragment>
      }
    `,
  });
  material.addEventListener("dispose", () => map.dispose());
  const dome = new T.Mesh(skyShell(), material);
  // Draw last among opaque objects to shade only uncovered sky pixels.
  dome.renderOrder = 100;
  dome.frustumCulled = false;
  dome.onBeforeRender = (_renderer, _scene, camera) => {
    dome.matrixWorld.copyPosition(camera.matrixWorld);
  };
  scene.add(dome);
  const advance = (dusk: number, night: number) => {
    weights.set(Math.max(0, 1 - dusk - night), dusk, night);
  };
  return Object.assign(advance, { uniforms });
}
