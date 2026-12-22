import { bridges } from "./archipelago";

type Bridge = (typeof bridges)[number];

// The painter covers the full island in a 2048² deck atlas. At 10 cm
// per texel it carries the colour of each slab, not its edges or inlay.
export function walkwayLayout({ site, half, radius }: Bridge) {
  const length = radius - site.radius + 0.16;
  const rows = site.id === "desk" ? 82 : 27;
  return { length, rows, pitch: length / rows, stripe: half - 0.22 };
}

// The four approaches are reflections of the same axis. Use their actual
// bearings and panel sizes so the details dissolve into the painted rows.
const reference = bridges.find(({ site }) => site.id === "lab")!;
const stone = walkwayLayout(reference);
const cedar = walkwayLayout(bridges.find(({ site }) => site.id === "desk")!);
export const walkwayFinish = /* glsl */ `
  vec2 walkwayAxis(vec2 quadrant){
    return (quadrant*2.-1.)*vec2(${reference.x.toFixed(8)},${reference.z.toFixed(8)});
  }
  vec2 toIsland(vec2 delta,vec2 axis){
    return vec2(dot(delta,vec2(axis.y,-axis.x)),dot(delta,axis));
  }
  vec2 walkwayFinish(vec2 nearPath,vec2 along,vec2 quadrant,vec2 dx,vec2 dy,float grain,float proximity,
                     inout vec3 albedo,inout float roughness){
    vec2 across=vec2(-along.y,along.x);
    float u=-nearPath.x;
    float v=nearPath.y-${reference.site.radius.toFixed(4)};
    float bank=abs(u);
    if(bank>=${reference.half} || v<=.25 || v>=${stone.length.toFixed(4)})return vec2(0.);

    // Project the existing pixel footprint onto each edge separately.
    // Even in a low view the long metal rails can remain very sharp.
    float du=max(.001,abs(dot(dx,across))+abs(dot(dy,across)));
    float dv=max(.001,abs(dot(dx,along))+abs(dot(dy,along)));
    float fade=smoothstep(.25,.86,v)*(1.-smoothstep(${(stone.length - 0.48).toFixed(4)},${stone.length.toFixed(4)},v));
    fade*=proximity*(1.-smoothstep(.033,.11,du));
    float wood=(1.-quadrant.x)*quadrant.y;
    float pitch=mix(${stone.pitch.toFixed(7)},${cedar.pitch.toFixed(7)},wood);
    float row=v/pitch;
    float y=(fract(row+.5)-.5)*pitch;
    float line=abs(y);
    float gap=mix(.012,.007,wood);
    float edge=bank-${stone.stripe.toFixed(3)};
    float endFade=fade*(1.-smoothstep(.05,.23,dv/pitch));
    float groove=(1.-smoothstep(gap-.55*dv,gap+.55*dv,line))*endFade;
    float rim=(1.-smoothstep(.006,.028+dv,abs(line-gap-.012)))*endFade;
    float variation=fract(floor(row)*.61803)-.5;

    // Warm cut limestone, glazed porcelain, oiled planks and graphite.
    // Micro-bevels meet the same sun and canopy shadows as the ground.
    float polish=mix(.60,.38,quadrant.x)-.11*wood;
    float rail=1.-smoothstep(.081-du,.081+du,abs(edge));
    float trim=1.-smoothstep(.012-du*.6,.012+du*.6,abs(abs(edge)-.073));
    float brass=1.-smoothstep(.008-.65*du,.008+.65*du,abs(edge+.141));
    float metal=max(rail,brass);
    vec3 plate=albedo*(1.+variation*.18*endFade);
    if(wood>.5){
      float fibre=sin(96.*y+grain*5.+variation*21.);
      plate*=1.+fibre*.095*(1.-smoothstep(.012,.04,dv));
    }
    vec3 inlay=mix(vec3(.024,.108,.109),vec3(.047,.068,.102),quadrant.x);
    vec3 copper=mix(vec3(.88,.53,.19),vec3(.98,.29,.046),quadrant.x*quadrant.y);
    plate=mix(plate,inlay,.81*rail);
    plate=mix(plate,copper,clamp(.86*trim+.74*brass,0.,1.));

    // Inset studs pick up sunlight. A diamond marks the observatory,
    // while three oblique copper slashes mark each laboratory joint.
    float station=abs(edge)+abs(y-.12);
    if(quadrant.x*quadrant.y>.5){
      float tick=abs(y-.19-.41*edge);
      station=max(abs(edge),min(tick,abs(tick-.086))*2.);
    }
    float stud=1.-smoothstep(.039-dv*.55,.054+dv*.55,station);
    plate=mix(plate,copper,stud*endFade*rail);
    albedo=mix(albedo,plate,fade)*(1.-.62*groove+.15*rim);
    roughness=mix(roughness,mix(polish,.29,metal),fade);
    return along*(sign(y)*.31*rim)+across*(sign(u)*sign(edge)*.29*trim*fade);
  }
`;
