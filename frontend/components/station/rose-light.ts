// The blossom, bark and prayer slips all fit the landmark's cloth
// interpolant. Keep one foliage lookup and the same program for the
// four islands, even while a close meadow is streaming.

// Collapse the four corners at the start and end of the flight. Petals
// recycle without a visible jump or a per-frame particle buffer.
export const petalFlight = /* glsl */ `
  vec3 petalFall(vec2 corner,float seed,float height,float t,vec2 wind){
    float phase=seed*2.39996;
    float age=fract(seed*.618034+t*(.098+.061*fract(seed*.431)));
    float spread=smoothstep(0.,.085,age)*(1.-smoothstep(.855,1.,age));
    float flutter=age*31.4+phase;
    float turn=age*10.6+phase+.47*sin(flutter);
    vec2 axis=vec2(cos(turn),sin(turn));
    vec2 across=vec2(-axis.y,axis.x);
    float tilt=.68*sin(flutter);
    vec2 slip=axis*.35+age*vec2(.69,-.32)+.36*wind;
    vec2 curl=.74*across*corner.x+axis*(tilt*corner.y);
    float fall=age+.009*sin(age*25.13274);
    return vec3(slip.x,-height*fall,slip.y)+
      spread*vec3(curl.x,(.59+.22*tilt)*corner.y,curl.y);
  }
`;

// Keep the material tag constant over a triangle. The fragment shader
// distinguishes bloom (0), bark (.09), lantern (.15), side spray (.19),
// pendant (.24), prayer slip (.29) and falling petal (.33).
export function rosePose(k: typeof import("./hill-motion").hillPart) {
  return /* glsl */ `
    vTuft=vColor.rg;
    float tint=vColor.b;
    if(part==${k.crown}. && tint==0.){
      vColor.a=.09;
      vColor.rgb=mix(vec3(.118,.045,.042),vec3(.254,.121,.094),vTuft.x);
      vColor.rgb*=.82+.31*vTuft.y;
    }else if(part==${k.drift}.){
      vec2 corner=(vTuft-.5)*vec2(.14,.19);
      float h=world.y-corner.y-hillOrigin.y-.36;
      // Rest quads face the vista. Undo this basis before applying
      // the world-space drift so the four corners share one centre.
      vec3 rest=vec3(hillFace.y*corner.x,corner.y,-hillFace.x*corner.x);
      hillOffset=petalFall(corner,floor(255.*tint+.5),h,t,crosswind)-rest;
      vColor.a=.33;
      vColor.rgb=vec3(1.,.81,.75);
    }else if(part==${k.wish}.){
      float v=vTuft.y;
      float wave=sin(t*1.73-4.95*v+tint*21.);
      hillOffset.xz=v*(.28*crosswind+.14*vec2(.92,.45)*wave);
      hillOffset.y=.054*v*wave*wave;
      vColor.rgb=mod(floor(tint*10.+.5),2.)<.5 ? vec3(.96,.064,.066) : vec3(1.,.85,.55);
      vColor.a=.29;
    }else{
      bool envelope=part==${k.crown}.;
      bool hanging=part==${k.pendant}.;
      float high=envelope?vTuft.y:mix(.94,.29,vTuft.y);
      float warmth=tint;
      vec3 rose=mix(vec3(.48,.035,.19),vec3(1.,.28,.594),warmth);
      vColor.rgb=mix(rose,vec3(1.,.81,.92),high*high);
      if(envelope){
        vColor.a=0.;
      }else{
        float phase=dot(world.xz,vec2(.76,1.13));
        float wind=sin(phase+.92*t+.57*world.y);
        float flex=hanging?.26*vTuft.y:.089;
        hillOffset.xz=flex*(.66*crosswind+.34*vec2(.86,.48)*wind);
        hillOffset.y=.33*flex*sin(1.84*t+phase);
        vColor.a=hanging?.24:.19;
        if(hanging)vColor.rgb=mix(vColor.rgb,vec3(1.,.54,.62),vTuft.y*.61);
      }
    }
 `;
}

export const rosePaint = /* glsl */ `
    if(vColor.a>.31){
      vec2 b=abs(vTuft-.5);
      // The cleft catches a pale edge at the tip of each loose petal.
      if(3.83*b.x*b.x+3.63*b.y*b.y>1. || vTuft.y>.84+1.2*b.x)discard;
      totalEmissiveRadiance+=vec3(.46,.12,.24)+.32*diffuseColor.rgb;
    }else if(vColor.a>.27){
      float x=abs(vTuft.x-.5);
      float v=vTuft.y;
      float knot=abs(x*.13+abs(v-.86)-.054);
      float gilt=millEdge(x-.373,.036,max(.001,.5*fwidth(x)));
      gilt=max(gilt,millEdge(knot,.007,max(.001,.4*fwidth(v))));
      totalEmissiveRadiance+=vec3(1.,.54,.097)*gilt;
    }else if(vColor.a>.13 && vColor.a<.17){
      vec2 aa=max(vec2(.001),fwidth(vTuft)*.5);
      float y=abs(vTuft.y-.5);
      float ribs=millEdge(fract(10.*vTuft.y)-.5,.064,10.*aa.y);
      float wire=millEdge(abs(vTuft.x-.5)-.492,.029,aa.x);
      float band=millEdge(y-.36,.019,aa.y);
      float paper=1.-smoothstep(.35,.39,y);
      float light=paper*(1.-.82*wire)*(1.-.46*ribs);
      diffuseColor.rgb*=vec3(.27,.076,.068)+vec3(.92,.11,.008)*paper;
      totalEmissiveRadiance+=vec3(1.53,.64,.057)*band+
        vec3(1.29,.10,.011)*light+vec3(.83,.82,.23)*light*(1.-smoothstep(.025,.28,y));
    }else if(vColor.a>.06 && vColor.a<.13){
      if(!gl_FrontFacing)discard;
      // The wood grain follows each bent branch, fading before aliasing.
      float x=vTuft.x;
      float t=vTuft.y;
      // Stretch the same mottled pigment along the ridges of the trunk.
      vec2 grain=vec2(.19+.61*x,.22+.57*abs(fract(3.1*t)*2.-1.));
      float fleck=textureLod(hillLeaf,grain,clamp(2.+17.*fwidth(x),2.,5.)).g;
      diffuseColor.rgb*=.51+2.46*fleck;
      float split=abs(fract(x*4.+.32*sin(38.*t+4.*x)+.38*fleck)-.5);
      float detail=1.-smoothstep(.04,.22,fwidth(x));
      diffuseColor.rgb*=.79+.37*x+.86*detail*(split-.33);
      float lichen=(1.-smoothstep(.02,.14,t))*min(1.,fleck*2.5);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.097,.155,.045),lichen);
    }else{
      bool pendant=vColor.a>.21;
      vec2 uv=vTuft;
      if(pendant){
        uv.y=.23+.54*abs(fract(1.57*uv.y+.25)*2.-1.);
        uv.x=.5+(uv.x-.5)*(.89+.31*vTuft.y);
      }
      vec2 d=abs(uv-.5);
      float radius=dot(d,d);
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      if(radius>.19)discard;
      float area=max(dot(dx,dx),dot(dy,dy));
      float facing=abs(dx.x*dy.y-dx.y*dy.x)/max(1.e-10,area);
      if(facing<.11 && !pendant)discard;
      float pixel=.5*log2(max(1.,196608.*area));
      vec4 petals=textureLod(hillLeaf,uv,pixel);
      float coverage=mix(.51,.27,smoothstep(24.,86.,vViewPosition.z));
      float edge=smoothstep(.087,.232,radius);
      float fade=smoothstep(.089,.41,facing);
      if(pendant){
        float fringe=smoothstep(.044,.21,petals.g+.24*(.33-d.x));
        fade=fringe*(1.-smoothstep(.91,1.,vTuft.y));
      }
      if(petals.a*(1.-edge)*fade<coverage)discard;
      float blossom=min(1.,petals.g*2.51);
      vec3 hue=mix(vec3(.44,.37,.57),vec3(1.68,2.15,1.48),blossom);
      diffuseColor.rgb*=hue;
      totalEmissiveRadiance+=.19*diffuseColor.rgb;
    }
`;
