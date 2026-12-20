import type * as T from "three";

// Shared normalized colour alpha. The meadow uses [0,232] for stiffness,
// static surfaces are 255 and the remaining values name moving assemblies.
export const hillPart = {
  grass: 232,
  cascade: 233,
  globe: 234,
  trail: 235,
  lantern: 239,
  crown: 244,
  books: 245,
  folio: 248,
  aurora: 249,
  stars: 250,
  meridian: 251,
  ecliptic: 252,
  equator: 253,
  rotor: 254,
  fixed: 255,
} as const;
export type HillFrame = { origin: T.Vector3; face: T.Vector2 };

export const millHub = { height: 9.55, depth: 3.17 } as const;
export const skyHeight = 10.9;
const k = hillPart;
export const hillUniforms = /* glsl */ `
  uniform vec3 hillOrigin;
  uniform vec2 hillFace;
  uniform vec2 millTurn;
  vec3 hillRotate(vec3 v,vec3 axis,vec2 spin){
    return v*spin.x+cross(axis,v)*spin.y+axis*(dot(v,axis)*(1.-spin.x));
  }
`;

// The mesh uses one uniform scale and no rotation. Rotate the normal in
// the same basis as the vertex, before Three applies its normal matrix.
export const hillPose = /* glsl */ `
  vec3 hillOffset=vec3(0.);
  #ifdef USE_COLOR_ALPHA
    if(vColor.a<1.){
      float part=floor(vColor.a*255.+.5);
      vec3 world=(modelMatrix*vec4(position,1.)).xyz;
      float t=groveWind;
      vColor.a=1.;
      if(part<=${k.grass}.){
        float flex=1.-part/${k.grass}.;
        float swell=sin(dot(world.xz,vec2(.27,.19))+.91*t);
        float ripple=sin(dot(world.xz,vec2(1.21,.76))+1.85*t);
        float gust=MEADOW_REACH*flex*(.72*swell+.28*ripple);
        vec2 lean=vec2(.86,.48)*(.48*gust)+crosswind*(.51*MEADOW_REACH*flex);
        hillOffset=vec3(lean.x,-.07*gust,lean.y);
      }else if(part>=${k.stars}.){
        vec3 pivot=hillOrigin;
        vec3 axis=vec3(0.,1.,0.);
        vec2 spin;
        if(part==${k.rotor}.){
          axis=vec3(hillFace.x,0.,hillFace.y);
          pivot+=axis*${millHub.depth}+vec3(0.,${millHub.height},0.);
          spin=millTurn;
        }else{
          pivot.y+=${skyHeight};
          float speed=part==${k.equator}. ? .17 : part==${k.ecliptic}. ? -.26 :
                      part==${k.meridian}. ? .36 : -.11;
          float angle=t*speed;
          spin=vec2(cos(angle),sin(angle));
          vColor.a+=part==${k.stars}. ? .92 : .46;
        }
        vec3 arm=world-pivot;
        hillOffset=hillRotate(arm,axis,spin)-arm;
        objectNormal=hillRotate(objectNormal,axis,spin);
      }else if(part==${k.aurora}.){
        float pulse=sin(.82*t+dot(world.xz,vec2(.69,.48)));
        hillOffset.y=.22*pulse;
        vColor.a+=.72+.24*pulse;
      }else if(part>=${k.books}.){
        // Covers, pages, lettering and ribbons share a single lift.
        float lift=sin(.94*t+2.09*(part-${k.books}.));
        hillOffset.y=lift*(part==${k.folio}. ? .115 : .19);
        vColor.a+=.17;
      }else if(part==${k.crown}.){
        vColor.a=0.;
      }else if(part>=${k.lantern}.){
        float phase=part*2.17;
        hillOffset.xz=.13*crosswind+.11*vec2(sin(1.46*t+phase),.65*sin(1.09*t+phase));
        hillOffset.y=.17*dot(hillOffset.xz,hillOffset.xz);
        vColor.a+=1.48*vColor.g;
      }else if(part==${k.globe}.){
        vColor.a=-1.;
      }else if(part==${k.cascade}.){
        vColor.a=-2.;
      }else{
        float flex=(part-${k.trail}.)/3.;
        float w=sin(.87*t+dot(world.xz,vec2(.63,.27)));
        vColor.a=.25;
        hillOffset.xz=flex*(.14*crosswind+.11*w*vec2(.86,.48));
      }
    }
  #endif
`;

// The hills and meadows are beyond the range of the room and well
// lamps. Shade the two suns and the sky on their packed vertices.
export const hillLight = /* glsl */ `
  vec3 n=vNormal;
  vec3 hillSky=ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    hillSky+=getHemisphereLightIrradiance(hemisphereLights[0],n);
  #endif
  #if NUM_DIR_LIGHTS > 0
    vec3 daylight=directionalLights[0].direction;
    float ndl=dot(n,daylight);
    float transmitted=(vColor.a<.5||color.a<.92||vColor.a>1.) ? .43 : .16;
    hillSky+=max(ndl,-transmitted*ndl)*directionalLights[0].color;
  #endif
  #if NUM_DIR_LIGHTS > 1
    hillSky+=max(0.,dot(n,directionalLights[1].direction))*directionalLights[1].color;
  #endif
  vec3 enamel=vColor.rgb;
  vColor.rgb*=hillSky*RECIPROCAL_PI+max(0.,vColor.a-1.);
  #if NUM_DIR_LIGHTS > 0
    // Warm brass and the blue edges of the ice pick up the sun.
    if(enamel.r>.48||enamel.b>.38){
      vec3 eye=normalize(-mvPosition.xyz);
      float edge=1.-abs(dot(eye,n));
      float spark=max(0.,dot(eye,reflect(-daylight,n)));
      spark*=spark;
      spark*=spark;
      vColor.rgb+=directionalLights[0].color*(.057*edge*edge+.34*spark*spark*spark)*enamel;
    }
  #endif
`;

// The same interpolant distinguishes the spillways, globe and blossoms.
export const hillPigment = /* glsl */ `
  #ifdef USE_COLOR_ALPHA
    if(vColor.a<-1.5){
      vec3 flow=cameraPosition-vViewPosition*mat3(viewMatrix)-hillOrigin;
      float stream=dot(flow.xz,vec2(hillFace.y,-hillFace.x));
      float drop=sqrt(max(.04,(stream>0.?5.74:8.91)-flow.y));
      float foam=sin(drop*13.-groveWind*12.+stream*18.);
      float fade=1.-smoothstep(.48,2.,fwidth(drop)*13.+fwidth(stream)*18.);
      totalEmissiveRadiance+=vec3(.17,.58,.71)*(.51+.26*foam*fade+.72*(1.-smoothstep(.96,1.31,flow.y)));
    }else if(vColor.a<-.5){
      vec3 local=cameraPosition-vViewPosition*mat3(viewMatrix)-hillOrigin-vec3(0.,${skyHeight},0.);
      vec3 sphere=normalize(local);
      float phase=groveWind*.19;
      float longitude=atan(sphere.z,sphere.x+.00001)+phase;
      float latitude=asin(clamp(sphere.y,-1.,1.));
      vec2 wave=sin(vec2(longitude*8.,latitude*9.));
      vec2 width=clamp(fwidth(wave),.06,.85);
      vec2 arc=(1.-smoothstep(vec2(.0),width,abs(wave)))*(.06/width);
      float rim=1.-abs(dot(sphere,normalize(cameraPosition-hillOrigin-vec3(0.,${skyHeight},0.))));
      float meridian=arc.x*smoothstep(.01,.26,1.-abs(sphere.y));
      totalEmissiveRadiance+=vec3(.065,.56,.89)*(.19+.75*arc.y+.64*meridian+1.67*rim*rim);
    }else if(vColor.a<.5){
      // Closed crowns need only their outer skin. The pendant petals
      // are open strips and keep both faces.
      if(!gl_FrontFacing && vColor.a<.125)discard;
      vec3 tree=cameraPosition-vViewPosition*mat3(viewMatrix);
      vec2 tile=tree.xz*.28+tree.y*vec2(.32,.37);
      vec4 petals=textureGrad(hillLeaf,.13+.74*abs(fract(tile)*2.-1.),1.48*dFdx(tile),1.48*dFdy(tile));
      if(petals.a<.36)discard;
      diffuseColor.rgb*=.54+min(1.3,petals.g*2.9);
      totalEmissiveRadiance+=.19*diffuseColor.rgb;
    }
    diffuseColor.a=opacity;
  #endif
`;
