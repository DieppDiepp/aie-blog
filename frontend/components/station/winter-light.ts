// These four materials share the globe's static shadow tag. The blue
// byte selects the substrate while red and green carry the local panel.
export const frost = {
  ice: 0.52,
  brass: 0.66,
  spruce: 0.82,
  ocean: 1,
} as const;
export const skyHeight = 10.9;
export const globeRadius = 2.04;
export const orbitSteps = 36;
export const rimDepth = 0.137;
export const bands = [
  { r: 4.51, tilt: 0.15, spin: -0.09, speed: 0.17 },
  { r: 3.71, tilt: 1.21, spin: 0.51, speed: -0.26 },
  { r: 2.93, tilt: -0.79, spin: -0.92, speed: 0.36 },
] as const;

// Reuse the meadow UV varying for the facets and the globe rotation.
// Its y coordinate must stay nonnegative (negative selects wildflowers).
export const frostPose = /* glsl */ `
  vTuft=vColor.rg;
  float finish=vColor.b;
  if(finish<.59){
    float h=vTuft.y;
    float layer=clamp(finish*1.91,0.,1.);
    vec3 ice=mix(vec3(.027,.137,.37),vec3(.073,.63,.76),layer);
    vColor.rgb=mix(ice*(.47+.75*h),vec3(.89,1.,1.),smoothstep(.54,1.,h));
    vColor.a=-.7;
  }else if(finish<.74){
    vTuft.y=world.y-hillOrigin.y+.32;
    vColor=vec4(.87,.57,.24,-.8);
  }else if(finish<.92){
    float h=vTuft.y;
    vColor=vec4(mix(vec3(.05,.31,.42),vec3(.62,.95,1.),h),-.9);
  }else{
    // The coordinate system turns under the surface illumination.
    float phase=t*.157;
    vTuft=vec2(cos(phase),1.+sin(phase));
    vColor=vec4(.017,.16,.32,-1.);
  }
`;

export function armillaryPose(k: typeof import("./hill-motion").hillPart) {
  return /* glsl */ `
    float speed=part==${k.equator}. ? ${bands[0].speed} : part==${k.ecliptic}. ? ${bands[1].speed} :
                part==${k.meridian}. ? ${bands[2].speed} : -.11;
    float angle=t*speed;
    spin=vec2(cos(angle),sin(angle));
    vTuft=vec2(floor(vColor.r*255.+.5),vColor.g);
    bool blue=part==${k.ecliptic}. || part==${k.stars}.;
    vec3 alloy=blue?vec3(.053,.61,.78):vec3(1.,.51,.082);
    if(vColor.b>.75){
      vColor=vec4(mix(alloy,vec3(.48,1.,1.),vTuft.y),-1.26);
    }else{
      vColor=vec4(alloy,vColor.b>.25?-1.18:-1.1);
    }
  `;
}

export const polarPose = /* glsl */ `
    vTuft=vColor.rg;
    float layer=vColor.b;
    float u=vTuft.x;
    float ripple=sin(t*.73+11.*u+layer*2.);
    float lift=sin(3.14159265*u);
    hillOffset.y=.238*ripple*lift;
    hillOffset.xz=.14*vTuft.y*lift*crosswind;
    vec3 hue=mix(vec3(.04,.86,.75),vec3(.46,.17,1.),layer);
    vColor=vec4(hue,-1.36);
`;

export const winterPaint = /* glsl */ `
  if(vColor.a>-.76){
    // Dark sapphire under the white edge, with a second, displaced
    // internal reflection. Both ridges disappear at subpixel scale.
    if(!gl_FrontFacing)discard;
    vec2 aa=clamp(.58*fwidth(vTuft),vec2(.002),vec2(.5));
    float h=vTuft.y;
    float x=abs(vTuft.x-.5);
    float bevel=max(.0,h-.722)*1.79;
    float edge=x+bevel-.5;
    float rim=millEdge(edge,.014,aa.x+aa.y);
    float cut=millEdge(h-.722,.009,aa.y);
    float vein=millEdge(x+.58*h-.521,.028,aa.x+.58*aa.y);
    float internal=clamp(3.4*(x+.97*h-.54),0.,1.);
    vec3 ice=diffuseColor.rgb;
    // An oblique fracture splits the reflected light under the bevel.
    float side=vTuft.x;
    float fracture=side*.42+h-.53;
    float glint=millEdge(fracture,.009,aa.x*.42+aa.y);
    float shade=smoothstep(-.014,.014,fracture);
    float sheen=millEdge(side+h*.29-.47,.067,aa.x+.29*aa.y);
    diffuseColor.rgb=ice*(.49+.45*internal+.38*vein+.37*shade+.31*sheen);
    totalEmissiveRadiance+=vec3(.13,.35,.59)*glint;
    totalEmissiveRadiance+=vec3(.039,.36,.51)*(.28*h+.28*internal+rim+.48*cut);
    totalEmissiveRadiance+=ice*.32+vec3(.32,.61,.73)*bevel;
  }else if(vColor.a>-.85){
    if(!gl_FrontFacing)discard;
    float h=vTuft.y;
    float x=abs(vTuft.x-.5);
    vec2 aa=max(vec2(.002),.5*fwidth(vTuft));
    float trim=millEdge(x-.44,.037,aa.x);
    float rail=millEdge(abs(h-4.97)-.36,.065,aa.y);
    float lamp=millEdge(h-4.97,.088,aa.y);
    float slat=millEdge(fract(vTuft.x*4.)-.5,.28,4.*aa.x);
    float railEdge=millEdge(abs(h-4.97)-.281,.017,aa.y);
    float etch=millEdge(abs(h-2.98)-1.24,.044,aa.y);
    float rim=millEdge(h-5.63,.042,aa.y);
    float column=millEdge(x,.188,aa.x)*millEdge(h-3.,1.22,aa.y);
    vec3 metal=diffuseColor.rgb;
    vec3 dark=vec3(.016,.041,.087)+metal*.052;
    vec3 porcelain=vec3(.4,.61,.74)*(.18+.87*metal.r);
    vec3 shade=mix(porcelain,dark,max(column,millEdge(h-4.97,.47,aa.y)));
    float spec=1.-smoothstep(.0,.13,x);
    vec3 highlight=metal+vec3(.31,.24,.12)*spec;
    shade*=.82+.40*spec;
    diffuseColor.rgb=mix(shade,highlight,max(max(trim,rail),max(rim,etch)));
    totalEmissiveRadiance+=vec3(.94,.48,.16)*railEdge;
    totalEmissiveRadiance+=vec3(1.51,.54,.085)*(lamp*slat+.31*rail);
    totalEmissiveRadiance+=vec3(.079,.82,1.)*(rim+.65*column*millEdge(x,.052,aa.x));
  }else if(vColor.a>-.95){
    float ridge=abs(vTuft.x*2.-1.);
    vec2 uv=vec2(.15+.7*vTuft.x,.083+.83*vTuft.y);
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    float mip=.5*log2(max(1.,225280.*max(dot(dx,dx),dot(dy,dy))));
    vec4 shoot=textureLod(hillLeaf,uv,mip);
    float bough=shoot.g+.37*vTuft.y-.12*ridge;
    float frost=smoothstep(.27,.45,bough);
    if(shoot.a<.54 && ridge>.14)discard;
    diffuseColor.rgb*=.43+frost*.96+shoot.g*1.69;
    totalEmissiveRadiance+=vec3(.42,.53,.68)*frost+vec3(.012,.061,.083);
  }else if(vColor.a>-1.05){
    if(!gl_FrontFacing)discard;
    vec3 local=cameraPosition-vViewPosition*mat3(viewMatrix)-hillOrigin-vec3(0.,${skyHeight},0.);
    vec3 p=normalize(local);
    float facing=clamp(dot(p,normalize(vViewPosition*mat3(viewMatrix))),.0,1.);
    vec2 spin=vTuft-vec2(0.,1.);
    p.xz=vec2(dot(p.xz,vec2(spin.x,-spin.y)),dot(p.xz,spin.yx));
    // Continuous across the date line, including the two polar caps.
    float longitude=atan(p.z,p.x+.00001);
    vec2 lines=sin(vec2(longitude*9.,p.y*17.));
    vec2 w=clamp(.54*fwidth(lines),vec2(.016),vec2(1.));
    float grid=max(millEdge(lines.x,.056,w.x)*(1.-smoothstep(.83,1.,abs(p.y))),
                   millEdge(lines.y,.049,w.y));
    vec3 q=sin(p*vec3(8.,9.,7.)+p.yzx*3.1);
    vec3 f=sin(18.*p.zxy+2.*q);
    float field=dot(q,vec3(.39,.38,.46))+.25*dot(f,vec3(.82,.44,.7));
    field+=.078*sin(57.*p.y+36.*p.x-3.*f.x)*sin(51.*p.z+f.z);
    float aa=clamp(fwidth(field)*.52,.012,.68);
    float land=smoothstep(.21-aa,.21+aa,field);
    float coast=millEdge(field-.21,.069,aa);
    float equator=millEdge(p.y,.011,max(.001,.62*fwidth(p.y)));
    vec3 sea=vec3(.007,.065,.163)+diffuseColor.rgb*.61;
    vec3 shelf=vec3(.027,.31,.38)+diffuseColor.rgb*.91;
    diffuseColor.rgb=mix(sea,shelf,land);
    float rim=1.-facing;
    float cap=smoothstep(.86,.98,abs(p.y)+.047*f.y);
    totalEmissiveRadiance+=vec3(.088,.87,1.24)*(.37*grid+.19*land+.54*coast+1.91*rim*rim);
    totalEmissiveRadiance+=vec3(.57,.74,.81)*cap;
    totalEmissiveRadiance+=vec3(1.25,.66,.11)*equator;
  }else if(vColor.a>-1.22){
    float y=abs(vTuft.y-.5);
    vec2 aa=max(vec2(.001),fwidth(vTuft)*.54);
    float trim=millEdge(y-.418,.079,aa.y);
    float tick=millEdge(fract(vTuft.x*2.+.5)-.5,.10,2.*aa.x);
    float tally=millEdge(fract(vTuft.x/3.+.5)-.5,.046,aa.x/3.);
    float shortMark=millEdge(vTuft.y-.712,.168,aa.y);
    float inset=vColor.a<-1.14 ? .96 : max(trim,max(tick*shortMark,tally));
    float gleam=sin(vTuft.x*1.04719755+groveWind*1.6);
    gleam=max(0.,gleam);
    gleam*=gleam;
    vec3 brass=diffuseColor.rgb+vec3(.31,.22,.075)*gleam;
    diffuseColor.rgb=mix(vec3(.015,.034,.095),brass,inset);
    totalEmissiveRadiance+=brass*(.69*trim+.51*tally)+vec3(.24,.108,.037)*inset;
  }else if(vColor.a>-1.32){
    float light=vTuft.y;
    totalEmissiveRadiance+=diffuseColor.rgb*.74+
      vec3(.38,1.56,1.87)*light*light;
  }else{
    // Layered curtains with a narrow rolling edge and finer vertical
    // rays fading out as each pixel spans more of the folds.
    float u=vTuft.x,h=vTuft.y;
    float t=groveWind;
    float wave=sin(22.*u-1.53*t);
    float rib=sin(189.*u+wave*2.+.9*t);
    float fine=1.-smoothstep(.002,.018,fwidth(u));
    float peak=.81+.17*wave;
    float r=h/peak;
    if(r>1. || (r>.113 && r<.197))discard;
    float veil=(1.-r)*(.7+.2*wave+.35*fine*rib);
    diffuseColor.rgb*=.39+.31*veil;
    totalEmissiveRadiance+=diffuseColor.rgb*(.55+1.62*veil)+
      vec3(.29,.85,1.)*(1.-smoothstep(.0,.20,r));
  }
`;
