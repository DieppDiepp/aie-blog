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
  // Neither the panorama nor the projected layers need vertex normals.
  geometry.deleteAttribute("normal");
  return geometry;
}

export function addSky(
  scene: T.Scene,
  stone: T.DataTexture,
  load: LoadSheet = localSheet,
) {
  const map = load("sky");
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  // No minification across the adjacent strips, even on low-DPR displays.
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const weights = new T.Vector3(1, 0, 0);
  const uniforms = { ...skyLighting(map, weights), journey: { value: 0 } };
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    // The walking deck owns the seamless noise tile. Share it without
    // adding it to the sky sampler used by lenses and cabin windows.
    uniforms: { ...uniforms, strata: { value: stone } },
    vertexShader: /* glsl */ `
      varying vec2 skyUV;
      varying vec3 bearing;
      varying vec3 ray,depthHaze,shadowCloud,rimCloud;
      uniform vec3 skyWeights;
      uniform float journey;
      void main(){
        bearing=position;
        skyUV=vec2(uv.x,3.0*uv.y-1.0);
        // Intersect the world ray with a layer 80 m below the plaza.
        // Leave the division to textureProj. One 48-unit journey moves
        // exactly one 144 m tile, behind the faster passing banks.
        float height=max(.2,(cameraPosition.y+80.)/144.);
        vec2 base=(cameraPosition.xz-vec2(0.,journey*3.))/144.;
        ray=vec3(position.xz*height-position.y*base,-position.y);
        depthHaze=vec3(.451,.672,.847)*skyWeights.x+
                  vec3(.258,.089,.195)*skyWeights.y+
                  vec3(.0075,.0203,.0666)*skyWeights.z;
        shadowCloud=vec3(.14,.266,.446)*skyWeights.x+
                    vec3(.115,.045,.157)*skyWeights.y+
                    vec3(.004,.009,.028)*skyWeights.z;
        rimCloud=vec3(.96,.92,.86)*skyWeights.x+
                 vec3(.895,.455,.274)*skyWeights.y+
                 vec3(.098,.165,.307)*skyWeights.z;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        // Keep the dome behind the opposite shore on every island.
        gl_Position.z=gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 skyUV;
      ${sampleSky}
      uniform sampler2D strata;
      varying vec3 bearing;
      varying vec3 ray,depthHaze,shadowCloud,rimCloud;
      void main(){
        float depth=1.-smoothstep(-.04,.12,skyUV.y);
        vec3 sky=depthHaze;
        if(depth<1.)sky=skyColor(skyUV);
        // Crossfade only at the lower lip of the painted horizon. The
        // ocean fills steep views without also sampling the panorama.
        if(depth>0.){
          float shade=smoothstep(.1,.96,-skyUV.y);
          vec4 back=textureProj(strata,ray);
          float light=smoothstep(.27,.86,back.r+dot(back.gb-.5,vec2(.20,.11)));
          vec3 abyss=mix(shadowCloud,rimCloud,.06+.86*light);
          sky=mix(sky,mix(depthHaze,abyss,.46+.4*shade),depth);
        }
        // Stereographic projection keeps the stars round at the pole.
        // Pinholes in the fourth channel are fixed to sky directions.
        if(skyUV.y>.86 && skyWeights.z>0.){
          vec3 up=normalize(bearing);
          vec2 pole=up.xz*(1.82/(1.+up.y));
          vec4 stars=texture2D(strata,pole);
          float dust=pole.y+.31*pole.x-.12+(stars.r-.5)*.24;
          float belt=1.-smoothstep(.0,.34,abs(dust));
          float cluster=smoothstep(.39,.84,stars.r)*belt;
          float star=1.-smoothstep(.05,.34,stars.a);
          float rise=smoothstep(.86,1.16,skyUV.y)*skyWeights.z;
          sky+=rise*(vec3(.011,.024,.066)*cluster+vec3(.36,.54,.78)*star*star*(.3+.8*stars.r));
        }
        gl_FragColor=vec4(sky,1.);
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
