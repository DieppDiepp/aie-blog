import * as T from "three";
import { plantedLeg } from "./gait";
import { bridges } from "./archipelago";
import { cove, tarn, shoreRadius, waterline } from "./terrain";
import {
  bankReflection,
  pavilionReflection,
  springStands,
} from "./spring-reflection";
import { sampleSky, type skyLighting } from "./glazing";
import { waveField } from "./pool-waves";
import { onIsland } from "./woodland";
import { reflectedVisitor, springMirror } from "./spring-mirror";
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
  // Keep room for shoreline filtering outside the largest cove.
  const rim = waterline * (cove.round + cove.lobe + cove.inlet) + 0.1;
  const mirror = springMirror(
    pools.map(({ bridge, pool }) => ({
      ...onIsland(bridge, pool.x, pool.z),
      across: { x: -bridge.z * pool.rx * rim, z: bridge.x * pool.rx * rim },
      along: { x: bridge.x * pool.rz * rim, z: bridge.z * pool.rz * rim },
    })),
    () => strike.w + previous.w,
  );
  const uniforms = {
    ...mirror.uniforms,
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
    mirror.reset();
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
    // On a motion preference change keep the current reflection and
    // step number. Only the dynamic ripple impulses need to disappear.
    if (reduce) strike.w = previous.w = 0;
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
    mirror,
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
  ${reflectedVisitor}
  uniform float journey;
  uniform vec2 crosswind;
  // Approximate the area of a refracted patch on the pool floor.
  // Two perpendicular components squash it along their own axes.
  // Two diagonal trains shear it. Fade out before the folds alias.
  float springFocus(vec4 bend,float spread){
    float bias=.5*(bend.z+bend.w);
    float shear=.5*(bend.z-bend.w);
    vec2 scale=1.-bend.xy-bias;
    float area=scale.x*scale.y-shear*shear;
    float width=.143+spread*15.;
    float image=width*width/(width*width+area*area*3.);
    return image*(.143/width)*(1.-smoothstep(.026,.086,spread));
  }

  // A rounded triangle in turns. The cubic has zero derivative on
  // both folds, so highlights follow the crest without snapping.
  vec2 springPulse(vec2 turn){
    vec2 t=4.*abs(fract(turn)-.5)-1.;
    return t*(1.5-.5*t*t);
  }

  vec2 springSwell(vec2 p,float phase,float spread){
    if(spread>=.32)return vec2(0.);
    // Two slow crosscurrents bend the crests before the fine ripples
    // fade out. In one voyage the currents turn 8 and -12 times.
    float turns=phase*.159154943;
    vec2 curl=springPulse(mat2(.424,.343,-.237,.491)*p+turns*vec2(1./3.,-.5));
    vec2 crest=mat2(.8292,-.6971,.624,1.15545)*p+vec2(turns,-turns);
    vec2 roll=springPulse(crest+.25+.256*curl+.107*curl.yx);
    return (.58*roll+.39*curl.yx)*(1.-smoothstep(.075,.32,spread));
  }

  // sin(a+b) and cos(a+b) share the two axial phases. Keep the
  // opposite diagonal independent to avoid a grid of bright cells.
  vec2 springDiagonal(vec2 s,vec2 c){
    return vec2(s.x*c.y+c.x*s.y,c.x*c.y-s.x*s.y);
  }

  vec3 springSlope(vec2 p,vec2 roll,vec2 wind,vec2 impulse,float phase,float spread){
    // The travelling fronts distort both the sky and the light below.
    // Frequencies must close after 48*pi, when the voyage clock wraps.
    vec2 tilt=mat2(.87,.49,-.53,.85)*roll*.033+.092*impulse;
    float light=0.;
    if(spread<.125){
      const mat2 axes=mat2(.96,-.28,.28,.96);
      vec2 q=axes*(p+tilt*2.13+.126*roll.yx);
      vec3 wave=vec3(q.x*11.2,q.y*9.5,(q.x-q.y)*8.12)
               +phase*vec3(-1.75,1.25,1.75)+roll.yxx*vec3(.57,-.75,-1.7);
      vec3 s=sin(wave),c=cos(wave);
      vec2 diagonal=springDiagonal(s.xy,c.xy);
      vec2 slope=transpose(axes)*(s.xy+.41*vec2(s.z+diagonal.x,diagonal.x-s.z));
      vec2 pressure=vec2(.56)+.58*abs(wind);
      tilt+=(1.-smoothstep(.032,.125,spread))*.022*slope*pressure;
      if(spread<.086)light=springFocus(vec4(c.xy,diagonal.y,c.z)*vec4(.84,.75,.78,.82),spread);
    }
    return vec3(tilt,light);
  }

  ${pavilionReflection}
  vec3 springLight(vec3 bed,vec2 p,vec3 eye,float spread,float bank,float grit,int island,
                   vec2 wall,vec2 axis){
    // Wind changes pressure without rotating crests around the world origin.
    float phase=journey*3.14159265;
    vec2 roll=springSwell(p,phase,spread);
    float chop=1.-smoothstep(.032,.125,spread);
    vec4 foot=disturbance(p);
    vec3 wave=springSlope(p,roll,crosswind,foot.xy,phase,spread);
    vec2 tilt=wave.xy;
    vec3 n=normalize(vec3(tilt.x,1.,tilt.y));
    vec3 reflected=reflect(-eye,n);
    vec4 hall=springHall(wall,axis,reflected,island,spread,skyWeights);
    vec3 skyLight=hall.rgb;
    if(hall.a<1.){
      // Above 30 degrees the atlas has a solid cap at every longitude.
      vec2 coord=reflected.y>=.5 ? vec2(.5,1.) : skyProjection(reflected);
      skyLight=mix(springSky(skyColor(coord),skyWeights,spread),hall.rgb,hall.a);
    }
    float grove=bankReflection(p,reflected,island,spread);
    float grazing=clamp(1.-dot(eye,n),0.,1.);
    float fresnel=grazing*grazing;
    fresnel*=fresnel;
    float net=wave.z*smoothstep(.025,.75,-bank);
    float gleam=pow(max(0.,dot(reflected,normalize(vec3(-16.,24.,-9.)))),185.);
    float day=skyWeights.x+.58*skyWeights.y;
    // The submerged shelf shows through the branches. Ripple normals
    // displace the trunks and the canopy together with the reflected sky.
    vec3 surface=mix(bed*vec3(.41,.845,.96),skyLight,.134+.71*fresnel);
    surface*=1.-grove*vec3(.67,.535,.48);
    surface+=vec3(1.,.83,.52)*gleam*day*(1.-grove)*(1.-hall.a);
    surface+=mix(vec3(.34,.82,.77),vec3(.94,.63,.31),skyWeights.y)*(.025+day)*(.54*net+.29*max(0.,foot.z));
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
    return mirrorVisitor(surface,p,eye,tilt,spread,grazing,day);
  }
`;
