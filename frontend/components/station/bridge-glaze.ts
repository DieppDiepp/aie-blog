import { bridges } from "./archipelago";
import { plateCount, plateY, stripWidth } from "./bridge-plates";
import { gripOffset, gripY, lanternY, postInset, spans } from "./rail-contact";

// Mirrored bridges share a single local frame. The camera-to-tile ray
// has constant vertical extent across each planar strip, so interpolate
// the two slopes instead of tracing through the plaza for every pixel.
const bridge = bridges[0];
const pitch = bridge.length / plateCount(bridge.length);
const bays = spans(bridge.length);
const interval = (bridge.length - 2 * postInset) / bays;

export const bridgeView = /* glsl */ `
  vBridge=vec3(0.);
  if(uv.x<0.){
    vec2 axis=sign(position.xz)*vec2(${Math.abs(bridge.x).toFixed(9)},${Math.abs(bridge.z).toFixed(9)});
    vec2 side=vec2(axis.y,-axis.x);
    vec2 ray=(position.xz-cameraPosition.xz)/max(cameraPosition.y-position.y,.06);
    vBridge=vec3(dot(position.xz,side),dot(ray,side),dot(ray,axis));
  }
`;

export function bridgeGlaze(width: number) {
  return /* glsl */ `
  varying vec3 vBridge;
  uniform sampler2D bridgeStone;

  // Filter a stripe by its actual overlap with the pixel. The integrated
  // width stays constant when the grout is thinner than a screen pixel.
  float bridgeStripe(float d,float r,float w){
    return clamp((r+.5*w-d)/w,0.,1.)-clamp((.5*w-r-d)/w,0.,1.);
  }

  vec4 bridgeFinish(sampler2D sheet,vec2 coord){
    // Negative U stores the continuous panel number. Differentiate it
    // before folding so every joint uses the same mip from both sides.
    float row=-1.-coord.x;
    float sweep=mod(row,2.)-1.;
    float t=1.-abs(sweep);
    const float scale=96./${width}.;
    vec2 uv=vec2(${width - stripWidth + 16}./${width}.+scale*t,coord.y);
    vec2 dx=dFdx(coord),dy=dFdy(coord);
    vec2 slope=vec2(sweep<0.?-scale:scale,1.);
    vec4 tile=textureGrad(sheet,uv,dx*slope,dy*slope);

    const float pitch=${pitch.toFixed(9)};
    const float rail=${(bridge.half + gripOffset).toFixed(7)};
    const float spacing=${interval.toFixed(9)};
    vec2 p=vec2(vBridge.x,row*pitch);
    vec2 sx=dFdx(p),sy=dFdy(p);
    float footprint=max(.001,abs(sx.y)+abs(sy.y));
    float nearFade=1.-smoothstep(.085,.24,footprint);
    if(nearFade<=0.)return tile;

    // Reuse the plaza stone instead of repeating the same veins on
    // every step. Let the grating and the inlaid lights retain their ink.
    vec2 band=vec2(.56,.34);
    vec4 grain=textureGrad(bridgeStone,p*band,sx*band,sy*band);
    float ceramic=1.-smoothstep(1.06,1.1,abs(p.x));
    float edge=min(t,1.-t)*pitch;
    float cut=bridgeStripe(edge,.005,footprint);
    float rim=bridgeStripe(edge,.015,footprint)-cut;
    float seed=fract(floor(row)*.618034)-.5;
    float variation=(grain.r-.568)*.39+(grain.a-.534)*.12+seed*.088;
    vec3 color=tile.rgb*(1.+ceramic*(variation-.09));

    // Project the real handrail and its end lamps into the polished
    // glaze. The finite span and the clamped bay prevent a phantom
    // light beyond the last post, including when looking back at port.
    vec2 ray=vBridge.yz;
    float blur=min(.21,.048+.018*dot(ray,ray)+footprint*.6);
    vec2 grip=p+ray*${(gripY - plateY).toFixed(7)};
    float along=clamp(grip.y-${postInset},0.,spacing*${bays}.);
    float miss=grip.y-${postInset}-along;
    float line=abs(grip.x)-rail+(grain.g-.5)*.091;
    float shadow=1.-smoothstep(.021,blur+.15,length(vec2(line,miss)));
    vec2 light=p+ray*${(lanternY - plateY).toFixed(7)};
    float bay=clamp(floor((light.y-${postInset})/spacing+.5),0.,${bays}.);
    vec2 delta=vec2(abs(light.x)-rail,light.y-${postInset}-bay*spacing);
    vec2 lens=delta/(vec2(.138+blur)+.105*abs(ray));
    float halo=1./(1.+dot(lens,lens));
    vec3 sky=vec3(.74,.87,1.)*skyWeights.x+vec3(1.,.51,.22)*skyWeights.y+
             vec3(.12,.27,.62)*skyWeights.z;
    // At night only the apron around each lamp picks up amber light.
    // The deck between them stays cool like the adjoining island path.
    if(skyWeights.z>0.){
      float station=fract((p.y-${postInset})/spacing+.5)-.5;
      vec2 gap=vec2(abs(p.x)-rail,station*spacing);
      float pool=1./(1.+1.7*dot(gap,gap));
      color*=mix(vec3(1.),vec3(.22,.55,1.43),skyWeights.z);
      color+=vec3(.84,.46,.14)*pool*skyWeights.z;
    }
    float glaze=(.05+.14*blur)*ceramic;
    color=mix(color,sky,glaze);
    color*=1.-.24*shadow;
    color+=vec3(1.,.56,.19)*(.15*shadow*shadow+halo*(.15+.84*halo));
    color+=ceramic*(vec3(.115,.105,.082)*rim-color*.72*cut);
    return vec4(mix(tile.rgb,color,nearFade),tile.a);
  }
`;
}
