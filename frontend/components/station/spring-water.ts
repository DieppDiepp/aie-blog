import * as T from "three";
import { plantedLeg } from "./gait";
import { bridges } from "./archipelago";
import { tarn, shoreRadius, waterline } from "./terrain";
import { sampleSky, type skyLighting } from "./glazing";
import { waveField } from "./pool-waves";
import type { Walker } from "./movement";

const pools = bridges.map((bridge) => ({ bridge, pool: tarn(bridge) }));
export function inSpring(x: number, z: number) {
  for (const { bridge, pool } of pools) {
    const dx = x - bridge.site.x,
      dz = z - bridge.site.z;
    const u = (dz * bridge.x - dx * bridge.z - pool.x) / pool.rx;
    if (Math.abs(u) > 1.1) continue;
    const v = (-dx * bridge.x - dz * bridge.z - pool.z) / pool.rz;
    const r2 = u * u + v * v;
    if (r2 < 1.22 && r2 <= (waterline * shoreRadius(Math.atan2(v, u))) ** 2)
      return true;
  }
  return false;
}

type Step = Pick<
  Walker,
  "stride" | "landed" | "airborne" | "speed" | "pose" | "dashing"
>;
// Reuse two travelling wave fronts. Expire the old footprints when
// boarding a tour or teleporting, without a timer or a render loop.
export function springWater(
  sky: ReturnType<typeof skyLighting>,
  journey: { value: number },
) {
  const strike = new T.Vector4(0, 0, 0, 0),
    previous = new T.Vector4(0, 0, 0, 0);
  const foot = new T.Vector3();
  const uniforms = {
    ...sky,
    journey,
    strike: { value: strike },
    previous: { value: previous },
  };
  let last = 0,
    wet = false;
  function reset(stride: number) {
    strike.set(0, 0, 0, 0);
    previous.copy(strike);
    last = Math.floor(stride / Math.PI);
    wet = false;
  }
  function advance(
    dt: number,
    reduce: boolean,
    walker: Step,
    limbs: readonly { s: number; boot: T.Object3D }[],
  ) {
    const step = Math.floor(walker.stride / Math.PI),
      contact = step !== last;
    last = step;
    wet = false;
    if (reduce && (strike.w || previous.w)) reset(walker.stride);
    if (!(dt > 0)) return;
    if (strike.w && (strike.z += dt) >= 1.2) strike.w = 0;
    if (previous.w && (previous.z += dt) >= 1.2) previous.w = 0;
    if (
      walker.airborne ||
      (!walker.landed && (!contact || walker.speed <= 0.8 || walker.dashing))
    )
      return;
    let { x, z } = walker.pose;
    if (!walker.landed) {
      // Read the planted boot after posing so turns and slopes also line up.
      plantedLeg(limbs, step).boot.getWorldPosition(foot);
      x = foot.x;
      z = foot.z;
    }
    if (!inSpring(x, z)) return;
    // Sound and ripples use the same heel and shoreline. Reducing visual
    // motion suppresses the shader impulse without changing the sound.
    wet = true;
    if (reduce) return;
    previous.copy(strike);
    strike.set(x, z, 0, walker.landed ? 1 : 0.58);
  }
  return {
    uniforms,
    advance,
    reset,
    get wet() {
      return wet;
    },
  };
}

// Read the wetness painted in the deck's existing alpha channel. Only the
// interior of an island can contain water. Keep the half-alpha cliff edges
// and their mip transitions out of this band.
export const shoals = /* glsl */ `
  ${sampleSky}
  ${waveField}
  uniform float journey;
  float springMask(float radius2, float coverage){
    return step(radius2,841.)*step(.95,coverage)*smoothstep(.005,.035,1.-coverage);
  }
  vec3 springLight(vec3 bed,vec2 p,vec3 eye,float detail){
    float phase=journey*3.14159265;
    vec2 roll=sin(vec2(dot(p,vec2(3.8,2.1)),dot(p,vec2(-2.9,4.7)))+vec2(phase,-phase));
    vec2 ripple=sin(p*vec2(16.,9.)+.86*roll+p.yx*4.-phase*2.);
    vec4 foot=disturbance(p);
    vec2 tilt=.026*roll+.015*ripple*detail+.092*foot.xy;
    vec3 n=normalize(vec3(tilt.x,1.,tilt.y));
    vec3 reflected=reflect(-normalize(eye),n);
    vec2 coord=vec2(atan(reflected.z,-reflected.x+.000001)*.15915494,
      .5+.95492966*asin(clamp(reflected.y,-1.,1.)));
    vec3 skyLight=skyColor(coord);
    float fresnel=pow(clamp(1.-dot(normalize(eye),n),0.,1.),4.);
    vec2 lens=p*.73+tilt*1.3;
    float caustic=sin(lens.x*16.+phase)+sin(lens.y*19.-2.*phase)+.72*sin(dot(lens,vec2(14.,13.))+phase);
    float net=1.-smoothstep(.01,.23,abs(caustic));
    float gleam=pow(max(0.,dot(reflected,normalize(vec3(-16.,24.,-9.)))),185.);
    float day=skyWeights.x+.58*skyWeights.y;
    vec3 surface=mix(bed*vec3(.73,.9,.94),skyLight,.12+.61*fresnel);
    surface+=vec3(1.,.83,.52)*gleam*day;
    surface+=vec3(.25,.73,.71)*(.06+day)*(.14*net*detail+.29*max(0.,foot.z));
    return surface;
  }
`;
