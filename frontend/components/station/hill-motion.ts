import type * as T from "three";
import { codex, tiltCos, tiltSin } from "./arcade-finish";

// The colour alpha byte carries stiffness, then eight sets of three
// petal tags and four sets of four grass corners. The next four tags
// select masonry, ivy, paper and silk at the arcade. The mill reuses this
// channel for six frond stations, two bay edges and eight ribs of three
// points each. The fixed tag remains 255, also on unpainted geometry.
export const hillPart = {
  flower: 157,
  blade: 181,
  grass: 196,
  vault: 197,
  ivy: 198,
  sheet: 199,
  silk: 200,
  palm: 201,
  tower: 207,
  sail: 209,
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
  float folioLift(float t){
    return .115*sin(.94*t+2.09*${k.folio - k.books}.);
  }
  float bookLift(float t,float index){
    return .19*sin(.94*t+2.09*index);
  }
  float pageTurn(float t){
    return smoothstep(-.63,.63,-cos(t*${codex.turnSpeed}));
  }
  // Single-axis rotations preserve radius even on the curled upper tip.
  // All corners arrive together. The skew vanishes at both end stops.
  vec2 leafSpin(vec2 p,vec2 uv,float progress){
    float turn=progress*(1.+(1.-progress)*(.31*uv.y-.51*uv.x));
    float angle=turn*(3.14159265-2.*atan(p.y,max(.0001,p.x)));
    return vec2(cos(angle),sin(angle));
  }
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
      }else if(part<=${k.silk}.){
        vTuft=vColor.rg;
        float panel=vColor.b;
        if(part==${k.vault}.){
          bool shaft=panel>.8;
          if(shaft)vTuft.x+=2.;
          vColor.rgb=mix(vec3(.53,.293,.121),vec3(1.,.84,.49),panel);
          vColor.a=-.1;
        }else if(part==${k.ivy}.){
          // Secondary vines hug their stone columns in the sun map.
          if(panel<.95){
            float flutter=sin(t*1.71+dot(world.xz,vec2(2.4,1.6))+world.y);
            hillOffset.xz=vTuft.y*(.068*crosswind+.027*vec2(.82,.48)*flutter);
            hillOffset.y=.025*vTuft.y*flutter;
          }else panel=.46;
          vColor.rgb=mix(vec3(.013,.088,.034),vec3(.29,.56,.072),panel);
          vColor.a=-.2;
        }else{
          hillOffset.y=folioLift(t);
          if(part==${k.sheet}.){
            float page=floor(panel*255.+.5);
            bool turning=page==2.;
            // 0,1 are the bed pages and 2 is the loose sheet.
            // Subsequent pairs belong to the three smaller volumes.
            float edition=0.;
            if(page>=3.){
              edition=floor((page-3.)*.5)+1.;
              hillOffset.y=bookLift(t,edition-1.);
              page=mod(page-3.,2.);
            }
            vColor.a=turning ? -.4 : -.3-.01*edition;
            vColor.rgb=mix(vec3(.95,.68,.33),vec3(1.,.96,.73),vTuft.y);
            if(turning){
              // Twist each strip about the spine. The tip lags the root
              // and the upper corner catches the breeze first. Preserve
              // radius so that the sheet cannot grow during the turn.
              vec3 up=vec3(hillFace.x*${tiltSin},${tiltCos},hillFace.y*${tiltSin});
              vec3 arm=world-hillOrigin-vec3(0.,${codex.height},0.);
              float x=dot(arm.xz,vec2(hillFace.y,-hillFace.x));
              float z=dot(arm.xz,hillFace)*${tiltCos}-arm.y*${tiltSin};
              vec2 spin=leafSpin(vec2(x,z),vTuft,pageTurn(t));
              if(vTuft.x>0.)hillOffset+=hillRotate(arm,-up,spin)-arm;
              objectNormal=hillRotate(objectNormal,-up,spin);
            }else{
              if(page==0.)vTuft.x*=-1.;
              // At either stop the overlying leaf fills this side. Park
              // the hidden copy at the spine until its ink can be seen.
              if(edition==0. && page+pageTurn(t)==1.)
                hillOffset+=hillOrigin+vec3(0.,${codex.height},0.)-world;
            }
          }else{
            float drop=vTuft.y*vTuft.y;
            hillOffset.xz+=drop*(.14*crosswind+hillFace*.088*sin(t*1.55-4.*vTuft.y+panel));
            vColor.rgb=mix(vec3(.016,.19,.29),vec3(.72,.052,.024),panel);
            vColor.a=-.5;
          }
        }
      }else if(part<${k.tower}.){
        // Across the two shoulders, let the tips follow the same wind
        // as the grove. Keep the stem and the root of every frond pinned.
        float code=part-${k.palm}.;
        float tLeaf=floor((code+1.)*.5)/3.;
        float span=4.*tLeaf*(1.-tLeaf);
        float wing=span*(1.-2.*mod(code,2.));
        vTuft=vec2(tLeaf,(128.+127.*wing)/255.);
        vColor.a=.69+.21*span;
        float ripple=sin(dot(world.xz,vec2(1.21,.76))+1.85*t+.63*world.y);
        hillOffset.xz=tLeaf*(.12*crosswind+.04*vec2(.86,.48)*ripple);
        hillOffset.y=tLeaf*.028*ripple;
      }else if(part<${k.sail}.){
        vTuft=vec2(part-${k.tower}.,world.y-hillOrigin.y);
        vColor.a=.4;
      }else if(part>=${k.stars}. || part<${k.cascade}.){
        vec3 pivot=hillOrigin;
        vec3 axis=vec3(0.,1.,0.);
        vec2 spin;
        if(part==${k.rotor}. || part<${k.cascade}.){
          axis=vec3(hillFace.x,0.,hillFace.y);
          pivot+=axis*${millHub.depth}+vec3(0.,${millHub.height},0.);
          spin=millTurn;
          if(part<${k.cascade}.){
            float station=part-${k.sail}.;
            float row=floor(station/3.);
            vTuft=vec2((station-3.*row)*.5,row);
            vColor.a=.5;
          }else{
            vec3 p=world-pivot;
            vTuft=vec2(dot(p.xz,vec2(hillFace.y,-hillFace.x)),p.y);
            vColor.a=.6;
          }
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
        hillOffset.y=part==${k.folio}. ? folioLift(t) : bookLift(t,part-${k.books}.);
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
    if(vColor.a<-.24 && vColor.a>-.45)transmitted=.82;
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
    }else if(vColor.a>.35 && vColor.a<.95){
      if(vColor.a<.45){
        if(!gl_FrontFacing)discard;
        millTower(vTuft,diffuseColor.rgb,totalEmissiveRadiance);
      }else if(vColor.a<.55){
        millCloth(vTuft,diffuseColor.rgb,totalEmissiveRadiance);
      }else if(vColor.a<.65){
        float r=length(vTuft);
        float lens=1.-smoothstep(.23,.34,r);
        float rim=1.-smoothstep(.014,.034+fwidth(r),abs(r-.48));
        totalEmissiveRadiance+=vec3(.13,1.26,1.7)*(lens*1.6+.39*rim);
      }else{
        vec2 fan=palmLeaflet(vTuft,(vColor.a-.69)/.21);
        if(fan.x<0.)discard;
        diffuseColor.rgb*=fan.y*mix(vec3(.71,.89,.95),vec3(1.32,1.23,.92),vTuft.x);
      }
    }else if(vColor.a<0. && vColor.a>-.61){
      if(vColor.a>-.15){
        arcadeStone(vTuft,diffuseColor.rgb,totalEmissiveRadiance);
      }else if(vColor.a>-.25){
        arcadeIvy(vTuft,diffuseColor.rgb);
      }else if(vColor.a>-.45){
        vec2 uv=vTuft;
        if(vColor.a<-.35 && !gl_FrontFacing)uv.x=-uv.x;
        float edition=vColor.a<-.35 ? 0. : (-vColor.a-.3)*100.;
        atlasInk(uv,edition,diffuseColor.rgb,totalEmissiveRadiance);
        totalEmissiveRadiance+=.24*diffuseColor.rgb+vec3(.083,.049,.023)*(1.-abs(uv.x-.5));
      }else{
        float edge=abs(vTuft.x-.5);
        float piping=millEdge(edge-.39,.049,max(.004,fwidth(vTuft.x)));
        float badge=millEdge(edge+.62*abs(7.*(vTuft.y-.81)),.32,.04);
        diffuseColor.rgb*=.69+.72*edge;
        totalEmissiveRadiance+=vec3(.98,.49,.081)*(piping+.81*badge);
      }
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
      float side=abs(stream);
      float z=dot(flow.xz,hillFace);
      float fall=max(0.,(stream>0.?5.74:8.91)-flow.y);
      float band=sqrt(fall+.015);
      float height=band*17.-groveWind*12.;
      float foam=sin(height+stream*24.);
      float vein=sin(side*78.+foam*1.63);
      float fade=1.-smoothstep(.74,3.2,fwidth(band)*17.+fwidth(stream)*28.);
      vec2 pool=vec2(side-3.11,z-.76);
      float r=length(pool);
      float ripple=sin(28.*r-groveWind*6.);
      float shore=1.-smoothstep(1.03,1.16,flow.y);
      float spray=(1.-smoothstep(.11,.56,r))*(1.-smoothstep(1.,1.42,flow.y));
      float white=max(0.,foam*.53+vein*.47);
      diffuseColor.rgb*=.58+.28*fade*vein;
      totalEmissiveRadiance+=vec3(.09,.41,.58)*(.49+.18*foam*fade);
      totalEmissiveRadiance+=vec3(.48,.85,1.)*
        (.51*white*white*fade+.55*spray+shore*(.19+.14*ripple));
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
