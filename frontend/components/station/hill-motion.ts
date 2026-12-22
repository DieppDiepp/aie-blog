import type * as T from "three";

// Packed colour alpha. [0,192] is stiffness, [193,216] maps eight bend
// weights to calyx and signed petal corners. [217,232]
// identifies four grass patterns with four corners each. The remaining
// values are reserved for landmarks, including 255 for fixed structures.
export const hillPart = {
  flower: 193,
  blade: 217,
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
  varying vec2 vTuft;
  uniform vec3 hillOrigin;
  uniform vec2 hillFace;
  uniform vec2 millTurn;
  uniform vec3 meadowStep;
  vec3 hillRotate(vec3 v,vec3 axis,vec2 spin){
    return v*spin.x+cross(axis,v)*spin.y+axis*(dot(v,axis)*(1.-spin.x));
  }
`;

// The mesh uses one uniform scale and no rotation. Rotate the normal in
// the same basis as the vertex, before Three applies its normal matrix.
export const hillPose = /* glsl */ `
  vec3 hillOffset=vec3(0.);
  vTuft=vec2(0.);
  #ifdef USE_COLOR_ALPHA
    if(vColor.a<1.){
      float part=floor(vColor.a*255.+.5);
      vec3 world=(modelMatrix*vec4(position,1.)).xyz;
      float t=groveWind;
      vColor.a=1.;
      if(part<=${k.grass}.){
        float flex=1.-part/${k.flower - 1}.;
        if(part>=${k.blade}.){
          float code=part-${k.blade}.;
          float style=floor(code*.25);
          vTuft=vec2(mod(code,2.),step(2.,mod(code,4.)));
          // The foot of every fan stays pinned. Only tips move, within
          // the same swept bounds as the flowers and reed beds.
          flex=vTuft.y*(.46+.13*style);
          vColor.a=-3.-style;
          objectNormal=normalize(vec3(objectNormal.x*.53,1.,objectNormal.z*.53));
        }else if(part>=${k.flower}.){
          float code=part-${k.flower}.;
          float height=floor(code/3.);
          float corner=code-height*3.;
          // A petal spans the calyx at (0,0) and consecutive signed
          // rim points. Stalk triangles keep zero on all three corners.
          if(corner>0.)vTuft=vec2(2.*corner-3.,-1.);
          flex=height*.125;
          objectNormal=normalize(vec3(objectNormal.x*.6,1.,objectNormal.z*.6));
        }
        if(flex>0.){
          float swell=sin(dot(world.xz,vec2(.27,.19))+.91*t);
          float ripple=sin(dot(world.xz,vec2(1.21,.76))+1.85*t);
          float wave=.72*swell+.28*ripple;
          float gust=MEADOW_REACH*flex*wave;
          vec2 lean=vec2(.86,.48)*(.48*gust)+crosswind*(.51*MEADOW_REACH*flex);
          float lift=-.07*gust;
          if(part>=${k.blade}.){
            // Tips part around the traveller. Blend with wind rather
            // than adding a displacement outside the culled bed.
            if(meadowStep.z>0.){
              vec2 delta=world.xz-meadowStep.xy;
              float d2=dot(delta,delta);
              if(d2<.56){
                float press=meadowStep.z*(1.-smoothstep(.025,.56,d2));
                vec2 away=delta*inversesqrt(.007+d2);
                lean=mix(lean,MEADOW_REACH*away,press);
                lift=mix(lift,-.039,press);
                vColor.rgb*=1.-.21*press;
              }
            }
            // Catch the moving band of sunlight on the bent leaves.
            objectNormal.xz+=3.8*lean;
            vColor.rgb*=1.+.14*wave;
          }
          hillOffset=vec3(lean.x,lift,lean.y);
        }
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
    if(AIE_GRASS_FAN){
      // Bend the outer blades in opposite directions. The curve is
      // bounded by the width removed at the tip so neighbouring strands
      // never shear apart when the view passes through the fan.
      float style=-3.-vColor.a;
      float t=vTuft.y;
      float side=vTuft.x-.5;
      float count=style>2.5 ? 6. : 8.+style;
      float sweep=(1.37-style)*.88*t*t;
      float strand=side*(count-1.2*t*t)+.5*count+sweep;
      float pixel=clamp(fwidth(strand),.001,1.);
      float fine=1.-smoothstep(.23,.94,pixel);
      float seed=fract(floor(strand)*.61803+style*.29);
      float lengthRatio=t/(.59+.41*seed);
      float curve=(seed-.5)*.66*t*t;
      float mid=fract(strand)-.5+curve;
      float width=(.397+.078*seed)*(1.-lengthRatio*lengthRatio);
      width-=.46*side*side*t;
      // Replace subpixel gaps with the mean tone of a clump.
      width+=.165*(1.-fine)*(1.-t);
      if(abs(mid)>width || lengthRatio>1.)discard;
      float vein=1.-smoothstep(.018,.101+pixel*.18,abs(mid));
      float tip=smoothstep(.61,1.,lengthRatio);
      diffuseColor.rgb*=.76+seed*.33+.19*t+fine*(.42*vein+.64*mid);
      diffuseColor.rgb*=1.+vec3(.39,.31,.14)*tip*fine;
    }else if(vTuft.y<0.){
      // The pollen and folds follow the turning flower rather than the
      // screen. Fade the ridges when a head spans only a few pixels.
      float t=-vTuft.y;
      float x=abs(vTuft.x);
      float shoulder=max(0.,t-.54);
      float edge=2.55*x*x+5.*shoulder*shoulder;
      float fine=1.-smoothstep(.1,.55,fwidth(t)+.38*fwidth(x));
      if(edge>1.)discard;
      float rib=1.-smoothstep(.012,.09,x);
      vec3 ink=diffuseColor.rgb;
      float sun=max(ink.r,max(ink.g,ink.b));
      vec3 pollen=sun*mix(vec3(1.,.25,.025),vec3(1.2,.86,.25),smoothstep(.03,.19,t));
      ink*=mix(vec3(.85,.45,.6),vec3(1.16,1.13,1.1),smoothstep(.12,.71,t));
      ink*=1.+fine*(.22*rib+.18*edge-.56*x);
      diffuseColor.rgb=mix(pollen,ink,smoothstep(.17,.26,t-.21*x));
    }else if(vColor.a<-1.5){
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
