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
  bool onWalkway(vec2 at){
    return abs(at.x)<${reference.half} && at.y>${(reference.site.radius + 0.25).toFixed(4)} && at.y<${(reference.site.radius + stone.length).toFixed(4)};
  }

  // Signed distances in the local frame of the visitor walking uphill.
  float waymark(vec2 p,vec2 q){
    vec2 a=abs(p);
    if(q.y>.5){
      if(q.x>.5){
        // Orange exhaust stripes of the engineering dock.
        float d=abs(p.x+.61*p.y);
        return max(a.y-.14,min(d,abs(d-.137))-.039);
      }
      // The nib of a fountain pen.
      vec2 pen=vec2(.8*p.x+.6*p.y,.8*p.y-.6*p.x);
      float nib=max(abs(pen.x)-.114+.45*abs(pen.y-.014),abs(pen.y+.012)-.205);
      float slit=min(length(pen+vec2(0.,.023))-.028,max(abs(pen.x)-.009,pen.y+.026));
      float band=max(abs(pen.y-.179)-.023,abs(pen.x)-.094);
      return min(max(nib,-slit),band);
    }
    if(q.x>.5){
      // Four long points and four short ones.
      vec2 s=vec2(max(a.x,a.y),min(a.x,a.y));
      return min(s.x+3.21*s.y-.247,1.24*s.x-.53*s.y-.091);
    }
    // The page edges rise either side of the spine.
    float leaf=p.y+.29*a.x-.024;
    float pages=min(abs(leaf+.029)-.101,abs(leaf-.121)-.013);
    return max(pages,max(a.x-.197,.014-a.x));
  }
  vec2 walkwayFinish(vec2 nearPath,vec2 along,vec2 quadrant,vec2 dx,vec2 dy,float grain,float proximity,
                     inout vec3 albedo,inout float roughness,out float light){
    vec2 across=vec2(-along.y,along.x);
    float u=-nearPath.x;
    float v=nearPath.y-${reference.site.radius.toFixed(4)};
    float bank=abs(u);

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
    float endFade=1.-smoothstep(.05,.23,dv/pitch);
    float groove=(1.-smoothstep(gap-.55*dv,gap+.55*dv,line))*endFade;
    float rim=(1.-smoothstep(.006,.028+dv,abs(line-gap-.012)))*endFade;
    float variation=fract(floor(row)*.61803)-.5;

    // Warm cut limestone, glazed porcelain, oiled planks and graphite.
    // Micro-bevels meet the same sun and canopy shadows as the ground.
    float polish=mix(.60,.38,quadrant.x)-.11*wood;
    float trim=0.,metal=0.;
    vec2 relief=vec2(0.);
    light=0.;
    vec3 plate=albedo*(1.+variation*.18*endFade);
    if(wood>.5){
      // Contours of the same cut through each cedar board. Lose
      // the narrow pores before the wider grain at a grazing angle.
      float cut=y*86.+grain*8.+variation*21.+u*u*1.8;
      float fibre=sin(cut)*(1.-smoothstep(.016,.045,dv));
      float pore=sin(cut*2.67+.81*u)*(1.-smoothstep(.005,.017,dv));
      plate*=1.+.14*fibre+.084*pore;
      polish+=.068*fibre;
    }
    vec3 inlay=mix(vec3(.024,.108,.109),vec3(.047,.068,.102),quadrant.x);
    vec3 copper=mix(vec3(.88,.53,.19),vec3(.98,.29,.046),quadrant.x*quadrant.y);
    inlay=mix(inlay,vec3(.127,.021,.049),wood);

    // Three brass seals are set into each approach. At a low angle,
    // keep the broad lacquer face longer than the narrow joints.
    float spacing=${(stone.length / 3).toFixed(5)};
    float mark=mod(v,spacing)-.5*spacing;
    float footprint=max(du,dv);
    if(abs(mark)<.68 && bank<1. && footprint<.14){
      vec2 p=vec2(-u,mark);
      float r=length(p);
      float aa=.57*footprint;
      float clarity=1.-smoothstep(.042,.14,footprint);
      float face=1.-smoothstep(.396-aa,.396+aa,r);
      float ring=abs(r-.452);
      float fillet=min(abs(ring-.055)-.014,abs(r-.456)-.006);
      float bead=abs(bank-.543)+abs(mark)*.58-.079;
      float pin=max(abs(mark)-.014,max(.587-bank,bank-.935));
      float carving=min(min(fillet,bead),pin);
      float seat=1.-smoothstep(-aa,.021+aa,carving);
      float brass=1.-smoothstep(-aa,aa,carving);
      float icon=1.-smoothstep(-aa,aa,waymark(p*.793,quadrant));
      float mask=max(brass,icon);
      vec3 badge=mix(plate,inlay,clamp(seat+face,0.,1.));
      plate=mix(plate,mix(badge,copper,mask),clarity);
      metal=max(mask,face)*clarity;
      float cover=max(seat,face)*clarity;
      groove*=1.-cover;
      rim*=1.-cover;
      relief=(across*u+along*mark)*sign(r-.397)*.72*face*brass*clarity;
      float bloom=max(0.,1.-1.67*r);
      light=(.83*icon+.26*brass+.094*bloom*bloom)*clarity;
    }

    // A recessed strip between the studs lights with the existing
    // dusk signal. Preserve its coverage even below one pixel.
    if(abs(edge)<.22){
      float rail=1.-smoothstep(.081-du,.081+du,abs(edge));
      trim=1.-smoothstep(.012-du*.6,.012+du*.6,abs(abs(edge)-.073));
      float wire=1.-smoothstep(.008-.65*du,.008+.65*du,abs(edge+.141));
      metal=max(metal,max(rail,wire));
      plate=mix(plate,inlay,.81*rail);
      float station=abs(edge)+abs(y-.12+.039*wood);
      if(quadrant.x*quadrant.y>.5){
        float tick=abs(y-.19-.41*edge);
        station=max(abs(edge),min(tick,abs(tick-.086))*2.);
      }
      float stud=(1.-smoothstep(.039-dv*.55,.054+dv*.55,station))*endFade*rail;
      plate=mix(plate,copper,clamp(.86*trim+.74*wire+stud,0.,1.));
      float glass=(1.-smoothstep(.011-.56*du,.011+.56*du,abs(edge)))*min(1.,.024/du);
      float bar=glass*mix(.55,smoothstep(.14,.29,line/pitch),endFade);
      float halo=max(0.,1.-4.6*abs(edge));
      float socket=max(0.,1.-2.9*abs(mark));
      light+=1.49*bar+.54*stud+(.128+.39*socket*socket)*halo*halo;
      plate=mix(plate,copper*.64,.34*bar);
    }
    light*=fade;
    albedo=mix(albedo,plate*(1.-.62*groove+.15*rim),fade);
    roughness=mix(roughness,mix(polish,.29,metal),fade);
    return (relief+along*(sign(y)*.31*rim)+across*(sign(u)*sign(edge)*.29*trim))*fade;
  }
`;
