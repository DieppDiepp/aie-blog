import * as T from "three";
import { stoneMean } from "./stone-paint";
import { bridges } from "./archipelago";
import { shipSections } from "./flight-hull";
import type { skyLighting } from "./glazing";
import { group, rigidTools } from "./parts";

const downwind = 3.5;
const gustReach = 0.76;
type Finish = Record<"ink" | "ivory" | "copper" | "amber", T.Material>;

// One trough per outlet, baked into the existing metal and light batches.
// The local origin is the wet lip, where gravity starts bending the stream.
function sluices(land: T.Group, m: Finish) {
  const poses: T.Matrix4[] = [];
  const { box } = rigidTools();
  function mouth(
    x: number,
    z: number,
    bearing: number,
    width: number,
    depth: number,
  ) {
    const gate = group(land, x, -0.57, z);
    gate.rotation.y = bearing;
    box(gate, m.ink, 0, -0.14, -0.61, width + 0.28, 0.2, 1.26);
    box(gate, m.copper, 0, -0.072, -0.021, width + 0.38, 0.08, 0.16);
    box(gate, m.ink, 0, 0.075, -0.64, width + 0.12, 0.23, 0.23);
    for (const side of [-1, 1]) {
      const x = side * (width * 0.5 + 0.032);
      box(gate, m.ivory, x, 0.007, -0.54, 0.155, 0.35, 1.22);
      box(gate, m.amber, x, 0.039, 0.076, 0.055, 0.15, 0.018);
    }
    poses.push(
      new T.Matrix4()
        .makeRotationY(bearing)
        .scale(new T.Vector3(width, depth, 1))
        .setPosition(gate.position),
    );
  }
  for (const { site, x, z } of bridges) {
    const a = Math.atan2(-x, -z) + 0.57 * Math.sign(x * z);
    mouth(
      site.x + 35.84 * Math.sin(a),
      site.z + 35.84 * Math.cos(a),
      a,
      2.1,
      18,
    );
  }
  for (const s of [-1, 1]) mouth(6.85 * s, 20.08, s * 0.035, 1.68, 14);
  return poses;
}

// A single indexed ribbon for all six gates. Give the submerged edges
// more drag, then let the sheet fan into separate windblown filaments.
function curtain() {
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  // Concentrate rows at the curved crest; the tail is almost straight.
  const samples = [
    -0.145, 0, 0.046, 0.11, 0.19, 0.284, 0.393, 0.52, 0.66, 0.82, 1,
  ];
  // Gravity narrows the stream before the breeze fans it out.
  // Keep the nearly transparent tail within the width of the lip.
  for (const t of samples) {
    const fall = Math.max(0, t);
    const flow = t < 0 ? -0.57 : 3.9 * t - 0.56 * t * t;
    for (let j = 0; j < 5; j++) {
      const edge = j * 0.25 - 0.5;
      const a = xyz.length / 3;
      xyz.push(
        edge * (1 - 0.42 * fall + 0.36 * fall * fall),
        -fall * fall,
        flow - edge * edge * fall * 2.4,
      );
      uv.push(edge, t);
      if (t >= 0 && j) indices.push(a - 6, a - 1, a, a - 6, a, a - 5);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeBoundingBox();
  // Reserve lateral and outward travel from the two gusts in the shader.
  g.boundingBox!.expandByVector(new T.Vector3(0.081, 0.00001, 0.16));
  return g;
}

export function spillways(
  scene: T.Scene,
  sky: ReturnType<typeof skyLighting>,
  journey: { value: number },
  stone: T.DataTexture,
  land: T.Group,
  finish: Finish,
  crosswind = new T.Uniform(new T.Vector2()),
) {
  const poses = sluices(land, finish);
  const paint = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: {
      journey,
      crosswind,
      skyWeights: sky.skyWeights,
      strata: { value: stone },
    },
    vertexShader: /* glsl */ `
   uniform float journey;
   uniform vec2 crosswind;
   uniform vec3 skyWeights;
   varying vec4 cord;
   varying vec3 light;
   void main(){
     float t=max(0.,uv.y);
     float depth=instanceMatrix[1].y;
     vec3 origin=instanceMatrix[3].xyz;
     float seed=origin.x*.18+origin.z*.46;
     // Age in seconds, from y = -g t^2 / 2. The shared ship clock
     // wraps every 96 seconds, a whole number of every wave below.
     float age=uv.y*sqrt(depth*(2./9.81));
     float phase=age-2.*journey;
     float wave=6.2831853*phase;
     vec3 p=position;
     p.x+=.079*t*t*sin(.75*wave+seed);
     p.z+=.15*t*sin(1.5*wave+seed+uv.x*8.);
     vec3 world=(instanceMatrix*vec4(p,1.)).xyz;
     // The ship trails the falls aft. The wind catches the light tail,
     // leaving both the outlet position and its tangent undisturbed.
     vec2 drift=vec2(0.,${downwind.toFixed(1)})+crosswind*${gustReach};
     world.xz+=drift*t*t*t;
     vec3 forward=instanceMatrix[2].xyz;
     float run=3.9-1.12*t-2.4*uv.x*uv.x+3.*t*t*dot(drift,forward.xz);
     vec3 n=normalize(forward*(2.*depth*t)+vec3(0.,run,0.));
     vec3 eye=normalize(cameraPosition-world);
     float rim=1.-min(1.,abs(dot(eye,n)));
     float sun=max(0.,dot(n,normalize(vec3(-16.,24.,-9.))));
     vec3 tint=skyWeights.x*vec3(.83,.95,1.)+skyWeights.y*vec3(1.,.69,.51)+skyWeights.z*vec3(.17,.39,.71);
     light=tint*(.74+.29*sun+.32*rim*rim);
     cord=vec4(uv,phase,seed);
     gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
   }`,
    fragmentShader: /* glsl */ `
   uniform sampler2D strata;
   varying vec4 cord;
   varying vec3 light;
   void main(){
     // Stretch the deck's seamless, mip-filtered noise along the current.
     // Both layers return to the same texel after 96 s (48 and 90
     // repeats). Use a slower, coarser field for the main stream.
     float t=max(0.,cord.y);
     float phase=cord.z;
     vec4 current=texture2D(strata,vec2(cord.x*.69,phase*.5)+cord.w);
     float mist=smoothstep(.14,.95,t);
     // Do not pull visible foam beyond the two open sides.
     float x=cord.x+(.021+.195*mist)*(current.r-.55)*(1.-4.*cord.x*cord.x);
     // Keep gradients outside the branch. The wider ribbons still
     // carry individual surges when the fine foam is subpixel.
     vec2 uv2=vec2(x*3.62+cord.w,phase*.9375);
     vec2 dx=dFdx(uv2),dy=dFdy(uv2);
     float span=fwidth(cord.x);
     float fine=1.-smoothstep(.043,.14,span);
     vec2 spray=vec4(${stoneMean.join(",")}).rg;
     if(fine>0.)spray=mix(spray,textureGrad(strata,uv2,dx,dy).rg,fine);
     float suds=smoothstep(.33,.79,.58*spray.r+.42*current.r);
     float width=.49-mist*(.124-.115*spray.r);
     float feather=.022+.078*mist;
     float blur=max(feather,min(.22,span*.55));
     float strand=smoothstep(0.,2.*blur,width-abs(x));
     // Split into distinct ropes with a soft veil of spray between
     // them. The more aerated streams travel farther before dissolving.
     float ribs=1.-smoothstep(.082,.30,span);
     float ridge=.5+.5*sin(21.*x+cord.w+2.85*current.r+1.32*spray.r+2.04*t);
     float split=smoothstep(.06,.54,t)*ribs;
     float veil=mix(1.,.35+1.02*smoothstep(.055,.94,ridge),split);
     float tail=1.-smoothstep(.37+.2*suds,1.,t);
     float alpha=strand*tail*mix(.64+.32*suds,.24+.69*suds,mist)*veil;
     float crest=smoothstep(.005,.12,t)*(1.-smoothstep(.13,.36,t));
     float foam=1.03*suds+.46*crest+.27*mist+.31*(ridge-.5)*ribs;
     vec3 c=mix(vec3(.066,.41,.56),vec3(1.),clamp(foam,0.,1.));
     c+=.49*smoothstep(.63,.93,spray.g)*suds;
     gl_FragColor=vec4(light*c,min(1.,alpha));
     #include <colorspace_fragment>
   }`,
  });
  return shipSections(
    scene,
    curtain(),
    paint,
    poses,
    "Skyship falls",
    (geometry, pose) => {
      const box = geometry.boundingBox!.clone().applyMatrix4(pose);
      // The forward component is always positive, even in a headwind.
      box.min.x -= gustReach;
      box.max.x += gustReach;
      box.max.z += downwind + gustReach;
      return [box];
    },
  );
}
