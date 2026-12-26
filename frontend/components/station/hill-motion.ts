import type * as T from "three";
import { rosePaint, rosePose, petalFlight } from "./rose-light";
import {
  armillaryPose,
  frostPose,
  polarPose,
  skyHeight,
  winterPaint,
} from "./winter-light";
import { codex, tiltCos, tiltSin } from "./arcade-finish";

// The alpha byte carries reed corners, water lilies, eight sets of three
// petal tags and four sets of four grass corners. The next four tags
// select masonry, ivy, paper and silk at the arcade. The mill reuses this
// channel for six frond stations, two bay edges and eight ribs of three
// points each. The fixed tag remains 255, also on unpainted geometry.
export const hillPart = {
  rush: 0,
  pad: 130,
  lily: 144,
  pollen: 148,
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
  pendant: 236,
  wish: 237,
  drift: 238,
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
export { skyHeight };
const k = hillPart;
export const hillUniforms = /* glsl */ `
  varying vec2 vTuft;
  uniform vec3 hillOrigin;
  uniform vec2 hillFace;
  uniform vec2 millTurn;
  uniform vec4 meadowStep;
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
  // xy = sector and radius (petals use signed width and height),
  // z = wind weight, w = material in the gap between falls and grass.
  vec4 lilyCorner(float part){
    if(part>=${k.lily}. && part<${k.pollen}.){
      float code=part-${k.lily}.;
      vec2 uv=code==0. ? vec2(0.) : code==3. ? vec2(0.,1.) : vec2(2.*code-3.,.5);
      return vec4(uv,.03+.22*uv.y,-2.3);
    }
    bool core=part>=${k.pollen}.;
    float code=part-(core ? ${k.pollen}. : ${k.pad}.);
    vec2 uv=code>0. ? vec2(code-1.,1.) : vec2(0.);
    float flex=core ? .063+.084*uv.y : .018+.031*uv.y;
    return vec4(uv,flex,core ? -2.4 : -2.2);
  }
  // Four successive alpha codes for each height. The shared buried
  // root is fixed at (0,0). Positive Y distinguishes reeds from petals.
  vec3 rushCorner(float part){
    float level=floor((part-${k.rush}.)*.25);
    float corner=part-${k.rush}.-4.*level;
    vec2 uv=corner==0. ? vec2(-1.,.39) : corner==1. ? vec2(1.,.55) :
            corner==2. ? vec2(0.,1.) : vec2(-.64,.76);
    return vec3(uv,level*.12*uv.y);
  }
  // Keep the fixed roots and fold only the portion above the sole.
  // This contact depends on geometry, even when wind is paused.
  float rushLift(float h,float d2,float lift){
    float press=1.-smoothstep(.026,.16,d2);
    return mix(lift,min(lift,-.93*h),press);
  }
  float lilyHeave(float wave,float ripple){
    return .004*wave+.003*ripple;
  }
  ${petalFlight}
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
        float flex;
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
        }else if(part>=${k.pad}.){
          vec4 lily=lilyCorner(part);
          vTuft=lily.xy;
          flex=lily.z;
          vColor.a=lily.w;
          if(part>=${k.lily}. && part<${k.pollen}.)
            objectNormal=normalize(vec3(objectNormal.x*.76,1.,objectNormal.z*.76));
        }else{
          vec3 rush=rushCorner(part);
          vTuft=rush.xy;
          flex=rush.z;
          objectNormal=normalize(vec3(objectNormal.x*.61,1.,objectNormal.z*.61));
        }
        if(flex>0.){
          float swell=sin(dot(world.xz,vec2(.27,.19))+.91*t);
          float ripple=sin(dot(world.xz,vec2(1.21,.76))+1.85*t);
          float wave=.72*swell+.28*ripple;
          float gust=MEADOW_REACH*flex*wave;
          vec2 lean=vec2(.86,.48)*(.48*gust)+crosswind*(.51*MEADOW_REACH*flex);
          float lift=-.07*gust;
          if(part>=${k.blade}. || part<${k.pad}.){
            // Tips part around the traveller. Blend with wind rather
            // than adding a displacement outside the culled bed.
            vec2 delta=world.xz-meadowStep.xy;
            float d2=dot(delta,delta);
            if(d2<.56){
              if(meadowStep.z>0.){
                float press=meadowStep.z*(1.-smoothstep(.025,.56,d2));
                vec2 away=delta*inversesqrt(.007+d2);
                lean=mix(lean,MEADOW_REACH*away,press);
                lift=mix(lift,-.039,press);
                vColor.rgb*=1.-.21*press;
              }
              if(part<${k.pad}.)lift=rushLift(world.y-meadowStep.w,d2,lift);
            }
            // Catch the moving band of sunlight on the bent leaves.
            objectNormal.xz+=3.8*lean;
            vColor.rgb*=1.+.14*wave;
          }else if(part>=${k.pad}. && part<${k.flower}.){
            // Stay above the wet mask at the trough. The same swell lifts
            // the centre and tips so the flower stays seated on the pad.
            lift+=lilyHeave(wave,ripple);
            objectNormal.xz+=.058*vec2(ripple,swell);
          }
          hillOffset=vec3(lean.x,lift,lean.y);
        }
      }else if(part<=${k.silk}.){
        vTuft=vColor.rg;
        float panel=vColor.b;
        // The first three masonry codes are uncut stone. Red holds
        // exposure, green the soil-to-cap profile along each spoke.
        if(part==${k.vault}. && panel<.01){
          // Project along the slope at each vertex, unfolding the
          // steep sides without another varying or a triplanar fetch.
          // Three 1/8 bands between the aurora and the waterfalls.
          float bed=floor(panel*255.+.5);
          vColor=vec4(vec3(.24+.13*vTuft.x),-1.55-.125*bed-.1*vTuft.y);
          vTuft=world.xz*.55+.58*(1.-vTuft.y)*objectNormal.xz;
        }else if(part==${k.vault}.){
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
          ${armillaryPose(k)}
        }
        vec3 arm=world-pivot;
        hillOffset=hillRotate(arm,axis,spin)-arm;
        objectNormal=hillRotate(objectNormal,axis,spin);
      }else if(part==${k.aurora}.){
        ${polarPose}
      }else if(part>=${k.books}.){
        hillOffset.y=part==${k.folio}. ? folioLift(t) : bookLift(t,part-${k.books}.);
        vColor.a+=.17;
      }else if(part>=${k.lantern}. && part<${k.crown}.){
        float phase=part*2.17;
        hillOffset.xz=.13*crosswind+.11*vec2(sin(1.46*t+phase),.65*sin(1.09*t+phase));
        hillOffset.y=.17*dot(hillOffset.xz,hillOffset.xz);
        if(vColor.b==1.){
          vTuft=vColor.rg;
          vColor=vec4(1.,1.,1.,.15);
        }else vColor.a+=1.48*vColor.g;
      }else if(part==${k.globe}.){
        ${frostPose}
      }else if(part==${k.cascade}.){
        vColor.a=-2.;
      }else{
        ${rosePose(k)}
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
    if(vColor.a<-.65 && vColor.a>-1.5)transmitted=.82;
    float direct=max(ndl,-transmitted*ndl);
    if(vColor.a>=0. && vColor.a<.35){
      bool wood=vColor.a>.06 && vColor.a<.13;
      if(wood)direct=.26+.74*max(0.,ndl);
      else{
        vec3 eye=normalize(-mvPosition.xyz);
        float through=max(0.,-dot(eye,daylight));
        direct=.58+.34*abs(ndl)+.51*through*through;
      }
    }
    hillSky+=direct*directionalLights[0].color;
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

// Signed distance to the nearest of three blades, and signed distance
// to its midrib. The shorter leaves curl out of the fold at different
// heights. Keep both tips inside the narrowing upper triangle.
export const rushLeaf = /* glsl */ `
  vec2 rushBlade(vec2 uv){
    float t=uv.y;
    float x=uv.x+.43*t*(1.-t)*(1.-2.*t);
    float spread=t*(1.36-1.03*t);
    float flank=abs(x)-spread;
    float wing=abs(flank)-.282*(1.-t*t*(x<0.?2.32:1.8));
    float centre=abs(x)-.277*(1.-t*t*t);
    return centre<wing ? vec2(centre,x) : vec2(wing,x<0.?-flank:flank);
  }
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
    }else if(vColor.a<-2.1){
      float t=vTuft.y;
      float width=max(.001,fwidth(t));
      if(vColor.a>-2.25){
        // Convert the fan coordinate to a radial distance. Compensate
        // for the chord between adjacent rim points before cutting it.
        float sector=vTuft.x/max(t,.001);
        float arc=fract(sector);
        float r=t*(1.-.124*arc*(1.-arc));
        float fold=fract(sector*1.67);
        float edge=.955-.061*fold*(1.-fold);
        float cell=sector+.14*r*r+.088*abs(fract(.25*sector+.65*r)-.5);
        float spoke=abs(fract(cell+.5)-.5);
        float pixel=fwidth(sector);
        float fine=1.-smoothstep(.14,.7,pixel);
        float vein=1.-smoothstep(.004,.024+.34*pixel,spoke);
        float twig=abs(fract(7.4*r-2.2*spoke+floor(cell+.5)*.37)-.5);
        float fork=(1.-smoothstep(.02,.119,twig))*(1.-smoothstep(.09,.44,spoke));
        if(r>edge)discard;
        float roll=smoothstep(.86,.95,r);
        float scale=smoothstep(.05,.49,r)*fine;
        float rib=scale*(.61*vein+.23*fork-.45*spoke);
        diffuseColor.rgb*=.73+.28*r+rib;
        diffuseColor.rgb+=diffuseColor.rgb*vec3(1.22,.81,.41)*roll;
      }else if(vColor.a>-2.35){
        // Trim the two folded triangles to a tapered, off-axis petal.
        float side=vTuft.x;
        float mid=abs(side);
        float curve=t*(.955-t)*(2.54+.52*side);
        float fine=1.-smoothstep(.14,.63,width+fwidth(side));
        if(mid>curve)discard;
        float fold=mid/max(.01,curve);
        float line=1.-smoothstep(.008,.055,mid);
        float grain=.15*abs(fract(4.1*side-.49*t)-.5)-.035;
        diffuseColor.rgb*=.77+.48*t+fine*(.22*line+.42*fold*fold+grain-.35*side);
      }else{
        float sector=vTuft.x/max(t,.001);
        float fine=1.-smoothstep(.1,.44,width+.42*fwidth(sector));
        // A pair of stamens on each face of the pollen cup.
        float ray=4.*abs(fract(2.*sector)-.5)-1.;
        if(t>.84+.15*ray*fine)discard;
        diffuseColor.rgb*=1.6+1.04*ray*t*fine;
      }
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
    }else if(vColor.a< -1.5 && vColor.a> -1.95){
      vec3 here=cameraPosition-vViewPosition*mat3(viewMatrix);
      outcropStone(vTuft,vColor.a,here.y,diffuseColor.rgb);
      // A crown can be smaller than one cell of the ground shadow.
      // Shade it in place so the edge cannot project across an ankle.
      vec2 gap=here.xz-meadowStep.xy;
      float shade=1.-smoothstep(.012,.123,dot(gap,gap));
      diffuseColor.rgb*=1.-.42*shade*smoothstep(-.28,-.03,here.y-meadowStep.w);
    }else if(vColor.a>.95 && vTuft.y>0.){
      vec2 cut=rushBlade(vTuft);
      float pixel=fwidth(vTuft.x)+fwidth(vTuft.y);
      float fine=1.-smoothstep(.085,.61,pixel);
      // Merge tiny slits in the distance without extending the tips.
      if(cut.x>.061*(1.-fine)*(1.-vTuft.y))discard;
      float line=1.-smoothstep(.01,.058,abs(cut.y));
      float rim=smoothstep(-.065,0.,cut.x);
      diffuseColor.rgb*=.91+fine*(1.3*cut.y+.52*line+.28*rim);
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
      ${winterPaint}
    }else if(vColor.a<.5){
      ${rosePaint}
    }
    diffuseColor.a=opacity;
  #endif
`;
