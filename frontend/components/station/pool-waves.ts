import * as T from "three";
import type { Position } from "./movement";

// Two successive landings can coexist. By the next jump the older
// wave has dissipated. xy is the contact point on the metal curb,
// z is age in seconds and w is the strength transmitted by the deck.
export function poolWaves() {
  const strike = { value: new T.Vector4(0, 0, 0, 0) };
  const previous = { value: new T.Vector4(0, 0, 0, 0) };
  function tick(dt: number, foot?: Position) {
    for (const v of fronts) {
      if (!v.w) continue;
      v.z += dt;
      if (v.z >= 1.2) v.set(0, 0, 0, 0);
    }
    if (!foot) return;
    const range = Math.hypot(foot.x, foot.z);
    if (!(range >= 5 && range < 6.6)) return;
    previous.value.copy(strike.value);
    strike.value.set(
      (4.54 * foot.x) / range,
      (4.54 * foot.z) / range,
      0,
      1 - T.MathUtils.smoothstep(range, 5.38, 6.6),
    );
  }
  const fronts = [strike.value, previous.value];
  return { uniforms: { strike, previous }, tick };
}
export type Waves = ReturnType<typeof poolWaves>["uniforms"];

// A narrow leading crest and two trailing ripples. The same clock
// starts the fish's dive as the disturbance passes its shoulders.
export const waveField = /* glsl */ `
  uniform vec4 strike;
  uniform vec4 previous;
  vec4 sampleFront(vec2 p,vec4 hit){
    if(hit.w==0.) return vec4(0.);
    vec2 delta=p-hit.xy;
    float d=length(delta);
    float lag=2.04*hit.z-d;
    float energy=hit.w*(1.-smoothstep(.22,1.2,hit.z))*smoothstep(-.04,.11,lag);
    float shell=energy*(1.-smoothstep(.11,.69,lag));
    float angle=lag*32.;
    return vec4(delta/max(.04,d)*(shell*cos(angle)),shell*sin(angle),
      energy*smoothstep(0.,.34,lag)*(1.-smoothstep(.34,1.04,lag)));
  }
  vec4 disturbance(vec2 p){
    return sampleFront(p,strike)+sampleFront(p,previous);
  }
`;
