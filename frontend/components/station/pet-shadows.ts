import * as T from "three";
import { terrainProbe } from "./terrain";
import { deckY } from "./deck-bounds";
import type { PetRig } from "./pet-models";
import type { plazaSun } from "./sun-pass";

export type MeadowSun = Pick<
  ReturnType<typeof plazaSun>,
  "strength" | "slope" | "shadeMap"
>;

// Anchors follow the patrol even outside the lens. Only the animals in
// the draw window need their head, tail and foot positions resolved.
// Signed short coordinates stay in unscaled animal space (±1 metre).
export function petShadows(count: number, sun?: MeadowSun) {
  const shape = new T.PlaneGeometry(2, 2);
  const rows = new T.InstancedInterleavedBuffer(
    new Int16Array(16 * count),
    16,
  ).setUsage(T.DynamicDrawUsage);
  for (const [i, key] of ["crown", "plume", "stride", "pressure"].entries()) {
    shape.setAttribute(
      key,
      new T.InterleavedBufferAttribute(rows, 4, i * 4, true),
    );
  }
  const visible = new T.Uniform(0);
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      slope: { value: sun?.slope ?? new T.Vector2(16 / 24, 9 / 24) },
      sunStrength: sun?.strength ?? new T.Uniform(1),
      familyMask: visible,
    },
    vertexShader: `
      uniform vec2 slope;
      uniform int familyMask;
      attribute vec4 crown,plume,stride,pressure;
      varying vec2 local;
      flat out vec4 upper,lower,pads,contact;
      flat out float mammal;
      void main(){
        if((familyMask & (1<<gl_InstanceID))==0){
          gl_Position=vec4(0.,0.,2.,1.);
          return;
        }
        vec2 side=normalize(instanceMatrix[0].xz);
        vec2 sun=vec2(dot(slope,side),dot(slope,vec2(-side.y,side.x)));
        vec2 body=sun*crown.w;
        vec2 head=crown.xy+sun*crown.z;
        vec2 tail=plume.xy+sun*plume.z;
        mammal=plume.w;
        vec2 hip=body-vec2(0.,.15*mammal);
        upper=vec4(body,head);
        lower=vec4(hip,tail);
        pads=stride;
        contact=pressure;
        // Fit an envelope around the projected capsules and all paws.
        vec2 lo=min(vec2(-.205,-.35),min(min(head,hip)-.24,tail-.122));
        vec2 hi=max(vec2(.205,.35),max(max(head,body)+.24,tail+.122));
        local=mix(lo,hi,.5+vec2(.5,-.5)*position.xy);
        vec4 world=instanceMatrix*vec4(local.x,-local.y,0.,1.);
        gl_Position=projectionMatrix*modelViewMatrix*world;
      }
    `,
    fragmentShader: `
      uniform float sunStrength;
      varying vec2 local;
      flat in vec4 upper,lower,pads,contact;
      flat in float mammal;
      float line2(vec2 a,vec2 b){
        vec2 v=b-a;
        float t=clamp(dot(local-a,v)/max(dot(v,v),.000001),0.,1.);
        vec2 d=local-a-v*t;
        return dot(d,d);
      }
      void main(){
        // An oval of diffuse shade stays beneath the belly after dark.
        vec2 belly=local*vec2(5.25,3.);
        float ambient=.25*(1.-smoothstep(.02,1.,dot(belly,belly)));
        float back=line2(lower.xy,upper.xy);
        float neck=line2(upper.xy,upper.zw);
        float shade=1.-smoothstep(.004,.055,min(back,neck));
        float tail=1.-smoothstep(.0006,.014,line2(lower.xy,lower.zw));
        float projected=max(shade,.8*tail)*(.056+.274*sunStrength);
        // The two unused bird lanes have zero pressure. The point under
        // a planted toe stays dark even when it falls outside the cast.
        vec4 dx=local.x+mix(vec4(.061,-.061,0.,0.),vec4(.068,.068,-.068,-.068),mammal);
        vec4 dz=local.y-pads;
        vec4 stepShade=(1.-smoothstep(vec4(.0003),vec4(.0053),dx*dx+dz*dz*.73))*contact;
        vec2 pair=max(stepShade.xy,stepShade.zw);
        float cover=max(ambient,.49*max(pair.x,pair.y));
        gl_FragColor=vec4(.016,.026,.052,projected+cover*(1.-projected));
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.InstancedMesh(shape, mat, count);
  mesh.name = "Meadow shadows";
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // The flock straddles triangle edges on the pond bank. Fit the
  // receiver to both sides of each visible bird, keeping the toes
  // grounded and the long shadow above the next face. The companions
  // walk on the flat path and need no additional terrain samples.
  const bank = Array.from({ length: count }, () =>
    Array.from({ length: 4 }, () => terrainProbe()),
  );
  function fit(i: number, root: T.Group, scale: number) {
    const a = mesh.instanceMatrix.array,
      k = i * 16;
    const { x, y, z } = root.position;
    const span = 0.58 * scale,
      sensors = bank[i];
    const east = sensors[0](x + span, z),
      west = sensors[1](x - span, z);
    const north = sensors[2](x, z + span),
      south = sensors[3](x, z - span);
    const u = (east - west) * (0.5 / span),
      v = (north - south) * (0.5 / span);
    a[k + 1] = a[k] * u + a[k + 2] * v;
    a[k + 5] = a[k + 4] * u + a[k + 6] * v;
    const seam = deckY + 0.5 * Math.max(east + west, north + south) - y;
    a[k + 13] = y + Math.min(0.024, 0.005 + 0.006 * scale + Math.max(0, seam));
  }
  const p = new T.Vector3();
  function solve(i: number, rig: PetRig) {
    const { root, body, head, tip, feet } = rig;
    if (!tip) fit(i, root, body.scale.x);
    const basis = root.matrixWorld.elements;
    const inv = 1 / body.scale.x;
    const c = basis[0] * inv,
      s = basis[8] * inv;
    const data = rows.array;
    const start = i * 16;
    function center(
      at: number,
      node: T.Mesh,
      y: number,
      z: number,
      extra: number,
    ) {
      p.set(0, y, z).applyMatrix4(node.matrixWorld).sub(root.position);
      data[at] = Math.round(32767 * (p.x * c - p.z * s));
      data[at + 1] = Math.round(32767 * (p.x * s + p.z * c));
      data[at + 2] = Math.round(32767 * p.y * inv);
      data[at + 3] = Math.round(32767 * extra);
    }
    center(start, head, 0, 0.035, body.position.y * inv);
    if (tip) center(start + 4, tip, 0.17, 0, 1);
    else center(start + 4, body, 0.075, -0.184, 0);
    for (let j = 0; j < feet.length; j++) {
      p.set(0, tip ? -0.15 : 0.018, tip ? 0.006 : 0.029)
        .applyMatrix4(feet[j].matrixWorld)
        .sub(root.position);
      const lift = p.y * inv - (tip ? 0.045 : 0.018);
      data[start + 8 + j] = Math.round(32767 * (p.x * s + p.z * c));
      data[start + 12 + j] = Math.round(
        32767 * (1 - T.MathUtils.smoothstep(lift, 0.004, 0.058)),
      );
    }
  }
  function submit(mask: number, dirty: boolean) {
    visible.value = mask;
    if (dirty) {
      rows.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return { mesh, solve, submit };
}
