import * as T from "three";
import { plantedLeg } from "./gait";
import { bridges } from "./archipelago";
import { cove, tarn, shoreRadius, waterline } from "./terrain";
import { bankReflection, springStands } from "./spring-reflection";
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
  crosswind = new T.Uniform(new T.Vector2()),
) {
  const strike = new T.Vector4(0, 0, 0, 0),
    previous = new T.Vector4(0, 0, 0, 0);
  const foot = new T.Vector3();
  const uniforms = {
    ...sky,
    springStand: { value: springStands() },
    journey,
    crosswind,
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

// The atlas is deliberately coarse. Keep it for distant ponds and for
// the dry lily pads inside each pool. At arm's length reconstruct the
// same shoreline as the heel test and filter it in metres, not texels.
const reference = pools.find(({ bridge }) => bridge.site.id === "lab")!.pool;
export const springEdge = /* glsl */ `
  float springMask(float radius2,float coverage){
    return step(radius2,841.)*step(.95,coverage)*smoothstep(.005,.035,1.-coverage);
  }

  // Local x points across the bridge, y from the building to the
  // landing. Heights on both banks share the same four cove harmonics.
  float coveDepth(vec2 local,float side){
    vec2 center=vec2(${reference.x}*side,${reference.z});
    vec2 q=(local-center)*vec2(${(1 / reference.rx).toFixed(9)},${(1 / reference.rz).toFixed(9)});
    float r2=dot(q,q);
    if(r2>1.63)return 2.;
    if(r2<.36)return -2.;
    float inv=inversesqrt(r2);
    float s=q.y*inv;
    float t=s*s;
    float four=1.-8.*t*(1.-t);
    float three=s*(3.-4.*t);
    float radius=${waterline}*(${cove.round}+${cove.lobe}*four+${cove.inlet}*three);
    // Positive on dry land. Use the mean radius for the shelf width.
    return ${(reference.rx + reference.rz) * 0.5}*(r2*inv-radius);
  }

  // Narrow wet sand, pale submerged gravel and a broken meniscus.
  // Erode and light the edge with the existing strata sample.
  float washCove(float bank,vec4 rock,float blend,inout vec3 bed){
    float s=rock.r-.52;
    float grit=rock.a-.5;
    float wet=1.-smoothstep(.013,.24,abs(bank-.052*s));
    float shallow=1.-smoothstep(.03,.53,abs(bank+.07));
    float glint=smoothstep(.12,.34,s*.77+grit);
    vec3 sand=mix(bed*vec3(.70,.79,.79),vec3(.69,.61,.43),glint*.44);
    vec3 clear=mix(bed,vec3(.18,.63,.49),.22)*(.95+.35*glint+.38*s);
    vec3 shelf=mix(sand,clear,1.-smoothstep(-.038,.065,bank));
    bed=mix(bed,shelf,blend*shallow);
    return wet*blend;
  }
`;

export const shoals = /* glsl */ `
  ${sampleSky}
  ${waveField}
  ${springEdge}
  ${bankReflection}
  uniform float journey;
  uniform vec2 crosswind;
  vec3 springLight(vec3 bed,vec2 p,vec3 eye,float spread,float bank,float grit,int island){
    // One ship clock. Change the pressure on two fixed wave trains instead
    // of rotating the wave field around the world origin on a wind shift.
    float phase=journey*3.14159265;
    vec2 roll=vec2(0.);
    if(spread<.56){
      vec2 crest=vec2(dot(p,vec2(3.8,2.1)),dot(p,vec2(-2.9,4.7)));
      roll=sin(crest+vec2(phase,-phase))*(1.-smoothstep(.16,.56,spread));
    }
    float chop=1.-smoothstep(.032,.125,spread);
    vec2 tilt=.023*roll;
    if(chop>0.){
      vec2 ripple=sin(p*vec2(16.,9.)+.86*roll+p.yx*4.-phase*2.);
      vec2 pressure=vec2(.56)+.58*abs(crosswind);
      tilt+=chop*(.015*ripple*pressure+.006*crosswind*(ripple.x-ripple.y));
    }
    vec4 foot=disturbance(p);
    tilt+=.092*foot.xy;
    vec3 n=normalize(vec3(tilt.x,1.,tilt.y));
    vec3 reflected=reflect(-eye,n);
    vec2 coord=skyProjection(reflected);
    vec3 skyLight=skyColor(coord);
    float grove=bankReflection(p,reflected,island,spread);
    float grazing=clamp(1.-dot(eye,n),0.,1.);
    float fresnel=grazing*grazing;
    fresnel*=fresnel;
    // Broaden subpixel filaments before fading them out. spread was
    // measured on both sides of the shoreline, before the water branch.
    float net=0.;
    if(spread<.105){
      vec2 lens=p*.73+tilt*1.3+.028*roll.yx;
      vec3 cells=sin(vec3(lens.x*16.,lens.y*19.,dot(lens,vec2(14.,13.)))+vec3(phase,-2.*phase,phase));
      float field=dot(cells,vec3(1.,1.,.72));
      float width=.23+spread*6.*smoothstep(.005,.036,spread);
      net=(1.-smoothstep(.01,width,abs(field)))*(.23/width)*(1.-smoothstep(.042,.105,spread));
    }
    float gleam=pow(max(0.,dot(reflected,normalize(vec3(-16.,24.,-9.)))),185.);
    float day=skyWeights.x+.58*skyWeights.y;
    // The submerged shelf shows through the branches. Ripple normals
    // displace the trunks and the canopy together with the reflected sky.
    vec3 surface=mix(bed*vec3(.73,.9,.94),skyLight,.12+.61*fresnel);
    surface*=1.-grove*vec3(.54,.405,.33);
    surface+=vec3(1.,.83,.52)*gleam*day*(1.-grove);
    surface+=vec3(.25,.73,.71)*(.06+day)*(.145*net+.29*max(0.,foot.z));
    if(abs(bank)<.44 && spread<.125){
      // The first line stays on the boot boundary. A broken, fainter
      // second ripple laps up the shelf without displacing that line.
      float width=.018+.53*spread;
      float edge=1.-smoothstep(.002,width,abs(bank+.016));
      float line=bank+.161+.038*roll.x+.039*roll.y+.05*grit;
      float echo=1.-smoothstep(.001,width*.90,abs(line));
      float breakUp=smoothstep(-.11,.52,grit+.48*roll.y+.18*roll.x);
      float foam=(.014/width)*((.44+.69*breakUp)*edge+.69*echo*breakUp);
      surface+=vec3(.75,1.,.94)*foam*(.062+.83*day)*chop;
    }
    return surface;
  }
`;
