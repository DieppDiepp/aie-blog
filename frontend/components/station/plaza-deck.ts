import { shoals, type springWater } from "./spring-water";
import { stoneMean, stoneSize } from "./stone-paint";
import { islandDeck } from "./island-deck";
import { railBounce } from "./well-rail";
import { solarImage, solarProjection } from "./archive-sun";
import { innerDrain, outerDrain } from "./court-paint";
import { courtFinish } from "./court-finish";
import { turfFinish, turfTexels } from "./turf-finish";
import { walkwayFinish } from "./walkway";
import { deckRadius, deckY, islandRadius } from "./deck-bounds";
import { localSheet, type LoadSheet } from "./scenery";
import * as T from "three";
import { part } from "./parts";
import { zones, pavilionScale } from "./zones";

export { scatter } from "./scatter";

export function surface(
  size: number,
  paint: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// The stone resolves only the broad bands of the nearest facade. Trace
// the reflection to its cylindrical plinth and let the local slope of
// each slab break up vertical highlights. No mirror camera is needed.
// The four island courts mirror one another across both axes.
// Folding the plane by quadrant avoids four distance tests per pixel.
const corner = zones.find((z) => z.id === "lab")!;
const meadowEdge = islandRadius + 0.6;
const galleryReachSq = 110 * pavilionScale ** 2;
const polishedStone = `
vec3 galleryBounce(vec3 nearestWall,vec3 ray,vec2 noise,float night,vec3 light){
   // Match the enlarged shell in the same local metres as the trim.
   nearestWall.xy /= ${pavilionScale};
   vec2 dir=ray.xz*inversesqrt(max(.001,dot(ray.xz,ray.xz)));
   vec2 delta=nearestWall.xy;
   float along=dot(delta,dir);
   float across=dot(delta,vec2(dir.y,-dir.x))+noise.x*.21;
   if(along<-.07||abs(across)>=3.59)return vec3(0.);
   float dist=along-sqrt(max(.0,11.83-across*across));
   float y=dist*ray.y/max(.05,length(ray.xz))+.17*noise.y;
   float wall=(1.-smoothstep(2.77,3.59,abs(across)))*smoothstep(-.07,.25,dist)
             *(1.-smoothstep(2.58,3.77,y))*(1.-smoothstep(4.38,6.35,dist));
   float arch=1.-smoothstep(.13,.98,abs(y-2.63));
   float bars=smoothstep(.13,.9,cos(across*5.1+.24*noise.y));
   float trim=1.-smoothstep(.02,.28,abs(y-.45));
   vec3 tint=mix(vec3(.39,.75,1.),vec3(1.,.52,.19),nearestWall.z);
   return wall*((.19+.45*night)*tint*(arch*(.45+bars)+trim*.62)-light*(.31+.11*bars));
}`;

// Paint in deck coordinates so every approach and contact shadow lines up
// with the navigation circles. No dynamic shadow-map pass on mobile.
export function deck(
  parent: T.Group,
  stone: T.DataTexture,
  water: ReturnType<typeof springWater>,
  load: LoadSheet = localSheet,
  disc = solarImage().disc,
) {
  const map = load("deck");
  const material = new T.MeshStandardMaterial({
    map,
    metalness: 0.055,
    roughness: 0.422,
  });
  // Broad, view-dependent reflections in the polished ceramic. Derive the
  // contact point in metres from the original UVs even after batch packing.
  // The emissive map already carries the same dusk/night interpolation.
  material.onBeforeCompile = function (shader) {
    const court = this.userData.courtOnly;
    shader.uniforms.strata = { value: stone };
    shader.uniforms.solarDisc = disc;
    if (!court) Object.assign(shader.uniforms, water.uniforms);
    shader.fragmentShader =
      "uniform sampler2D strata;\n" +
      (court ? "#define STATION_COURT\n" : shoals) +
      solarProjection +
      railBounce +
      (court ? "" : polishedStone + walkwayFinish + turfFinish) +
      courtFinish +
      "\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      #include <color_fragment>
      vec2 slab=(vMapUv-.5)*vec2(${deckRadius * 2},-${deckRadius * 2});
      #ifdef STATION_COURT
        const float meadow=0.,spring=0.,wetSand=0.;
      #else
      vec2 eastSouth=step(vec2(0.),slab);
      vec3 nearestWall=vec3((eastSouth*2.-1.)*vec2(${corner.x.toFixed(1)},${corner.z.toFixed(1)})-slab,1.-eastSouth.x);
      float radius2=dot(nearestWall.xy,nearestWall.xy);
      // Break up the tile grid beyond the court using the same stone.
      float meadow=smoothstep(52.,72.,radius2)*(1.-smoothstep(${((islandRadius + 0.4) ** 2).toFixed(2)},${(meadowEdge ** 2).toFixed(2)},radius2));
      float spring=meadow*springMask(radius2,diffuseColor.a);
      #endif
      vec2 uv=slab/1.5;
      float radius=length(slab);
      float turn=0.;
      bool roundCourt=radius<${outerDrain};
      // Share the same turns between the drains and porcelain courses.
      if(radius<${outerDrain + 0.3})
        turn=atan(slab.x,slab.y==0.?.000001:slab.y)/6.283185307;
      if(roundCourt)uv=apronUV(radius,turn);
      vec2 panelId=floor(uv);
      vec2 seam=fract(uv)-.5;
      vec2 edge=abs(seam);
      float joint=max(edge.x,edge.y);
      // The per-tile offset jumps at grout lines. Keep the continuous
      // slope for mip selection so the stone stays sharp on both edges.
      vec2 slopeX=dFdx(slab);
      vec2 slopeY=dFdy(slab);
      float spread=sqrt(max(dot(slopeX,slopeX),dot(slopeY,slopeY)));
      float detail=1.-smoothstep(.025,.11,spread);
      #ifdef STATION_COURT
        const bool earth=false;
      #else
      vec2 shoreAxis=walkwayAxis(eastSouth);
      vec2 islandUV=toIsland(nearestWall.xy,shoreAxis);
      float bank=2.,wetSand=0.,blend=0.;
      if(radius2<841. && radius2>196. && spread<.21){
        bank=coveDepth(islandUV,2.*eastSouth.y-1.);
        if(abs(bank)<.61){
          blend=1.-smoothstep(.075,.21,spread);
          float edge=.007+.51*spread;
          float lip=1.-smoothstep(-edge,edge,bank);
          spring=mix(spring,lip,blend*(1.-smoothstep(.16,.36,abs(bank))));
        }
      }
      bool earth=spring<=.001 && onTurf(meadow,radius2,bank,islandUV);
      bool paved=meadow>0. && spring<.5 && onWalkway(islandUV);
      #endif
      vec4 sampleStone;
      // Stone layers on the square and circular tiles share one
      // footprint. Neither the jump between panel IDs nor the offset
      // from the first sample may widen it at a grout line.
      float stoneMip=log2(max(1.,spread*${(stoneSize * 0.47 * 0.8).toFixed(2)}));
      if(meadow==0.)sampleStone=textureLod(strata,slab*.47+panelId*.374,stoneMip);
      else if(earth || spring==1.)sampleStone=textureLod(strata,slab*.47,stoneMip);
      else sampleStone=textureGrad(strata,slab*.47+panelId*.374*(1.-step(.5,meadow)),slopeX*.47,slopeY*.47);
      vec2 grainUV=mat2(.72,.68,-.68,.72)*slab*vec2(.18,.53)+sampleStone.r*.063;
      vec2 dx=dFdx(grainUV),dy=dFdy(grainUV);
      vec2 bladeLean=vec2(0.);
      #ifndef STATION_COURT
      if(abs(bank)<.61)wetSand=washCove(bank,sampleStone,blend,diffuseColor.rgb);
      #endif
      float closeUp=(1.-smoothstep(.095,.25,spread))*(1.-spring);
      vec4 sediment=vec4(${stoneMean.join(",")});
      if(closeUp>.001){
        if(meadow==0.)sediment=mix(sediment,textureLod(strata,grainUV,stoneMip),closeUp);
        else
        #ifndef STATION_COURT
        // The turf reuses the fine stone sample budget. Measure the
        // footprint before wrapping. At 51 texels/m even the last
        // visible mip fits inside the 16 px gutter.
        if(earth){
          if(spread<.08){
            float mip=log2(max(1.,spread*${turfTexels.toFixed(3)}));
            vec3 leaf=textureLod(map,turfUV(slab),mip).rgb;
            // Read the painted soil before dusk or moonlight can change
            // its vegetation mask. Preserve the shoreline correction.
            vec3 soil=sampledDiffuseColor.rgb;
            vec4 carpet=turfColor(soil,leaf,eastSouth,bank,spread,sampleStone.r);
            diffuseColor.rgb+=diffuse*(carpet.rgb-soil);
            bladeLean=turfLean(slab,carpet.a,crosswind,journey);
          }
        }else if(paved && spring==0.){
          // No second stone lookup below the wood grain and inlays.
          sediment=mix(sediment,sampleStone,.48*closeUp);
        }else
        #endif
        sediment=mix(sediment,textureGrad(strata,grainUV,dx,dy),closeUp);
      }
      float chalk=sampleStone.r-.5;
      float flecks=sampleStone.a-.54;
      float wear=smoothstep(.435,.499,joint)*(1.-meadow);
      // Keep small cracks from sparkling in a low-angle camera pan.
      // Widen the profile at a distance and preserve the integrated shade.
      float vein=.04+.08*smoothstep(.008,.072,spread);
      float fissure=closeUp*(.04/vein)*(1.-smoothstep(0.,vein,abs(sediment.r-.394)));
      vec2 pixel=abs(slopeX)+abs(slopeY);
      float clarity=1.-smoothstep(.0135,.0855,max(pixel.x,pixel.y));
      float tooth=.29*chalk+.28*flecks+.29*(sediment.r-.5);
      diffuseColor.rgb*=.98+tooth*(1.+.85*meadow-.94*spring);
      float seamShade=.23*wear*clarity;
      if(!roundCourt && radius<16.){
        float line=tileJoint((.5-edge)*1.5,pixel);
        float local=(1.-smoothstep(14.,16.,radius))*closeUp;
        seamShade=mix(seamShade,.075*wear*clarity+.56*line,local);
      }
      diffuseColor.rgb*=1.-.088*fissure-seamShade;
      if(roundCourt){
        // The baked swatches carry the light, these narrow joints catch
        // the sun without colouring the whole edge of each curved tile.
        float foot=max(.001,spread*.36);
        float grout=1.-smoothstep(.005-foot,.005+foot,.5-joint);
        diffuseColor.rgb*=1.-.55*grout*min(1.,.01/foot)*closeUp;
      }
      diffuseColor.rgb+=vec3(.025,.014,.002)*max(0.,chalk);
    `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `
        // Dusk and night both light the deck. At noon the entire draw
        // can skip the emission atlas without changing shader programs.
        if (emissive.r>0.) {
          #include <emissivemap_fragment>
          #ifndef STATION_COURT
          // Add after the atlas multiplies the material emission. The
          // inset strips have their own mask even on dark atlas texels.
          vec3 tint=mix(vec3(1.,.48,.16),vec3(.2,.89,1.),eastSouth.x*(1.-eastSouth.y));
          totalEmissiveRadiance+=tint*pathLight*emissive.r;
          #endif
        }
      `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
     #include <roughnessmap_fragment>
     roughnessFactor=mix(clamp(.43+.13*chalk+.19*flecks+.19*wear+.39*meadow-.37*wetSand,.31,.92),.19,spring);
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
     #include <normal_fragment_maps>
     vec2 bevel=sign(seam)*smoothstep(vec2(.467),vec2(.494),edge)*(1.-meadow);
     if(roundCourt){
       vec2 n=slab/max(.01,radius);
       bevel=mat2(n.y,-n.x,n.x,n.y)*bevel;
     }
     vec2 ripple=(sampleStone.gb-.5)*.18+(sediment.gb-.5)*.083;
     vec2 incline=(bevel*.27+ripple)*clarity+bladeLean;
     float guide=0.;
     if(spread<.15 && (onApron(slab,radius) || onLightTrack(radius)))
       guide=courtFinish(map,slab,radius,turn,slopeX,slopeY,spread,diffuseColor.rgb,roughnessFactor,incline);
     #ifndef STATION_COURT
     float pathLight=0.;
     if(paved && closeUp>.001)
       incline+=walkwayFinish(islandUV,shoreAxis,eastSouth,slopeX,slopeY,chalk,closeUp,diffuseColor.rgb,roughnessFactor,pathLight);
     #endif
     normal=normalize(normal+mat3(viewMatrix)*vec3(incline.x,0.,incline.y));
    `,
        )
        .replace(
          "#include <lights_fragment_begin>",
          /* glsl */ `
      // Both dry earth and submerged soil are matte and out of reach
      // of the well and room lamps. Share one diffuse sky lookup below.
      // Keep derivatives above the branch and the full ceramic response
      // under partial water coverage, lilies, plinths and paving.
      if(spring<1. && !earth){
        #include <lights_fragment_begin>
      `,
        )
        .replace(
          "#include <aomap_fragment>",
          /* glsl */ `
        #include <aomap_fragment>
      }
      `,
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
      vec2 deckPoint=slab;
      vec3 eye=normalize(cameraPosition-vec3(deckPoint.x,${deckY},deckPoint.y));
      // Unpolished garden beds and water have no ceramic tile seams,
      // reflected clerestory or gold highlights from the central well.
      if(meadow<1.){
        vec3 ray=eye*vec3(-1.,1.,-1.);
        float gloss=(1.-smoothstep(.455,.492,joint))*(1.-meadow);
        float grain=fract(dot(panelId,vec2(.314,.711)));
        float pore=chalk+flecks;
        float slope=(grain-.5)*.063+detail*pore*.023;
        float toward=-dot(deckPoint,ray.xz);
        float grazing=1.-clamp(ray.y+slope,0.,1.);
        float sky=grazing*grazing*grazing;
        float power=gloss*(.5+.4*grain+.22*detail*pore);
        #ifndef STATION_COURT
        if(radius2<=${galleryReachSq.toFixed(4)}){
          vec2 scatterLight=vec2(.55*chalk+1.14*flecks,sediment.a-.5+chalk);
          outgoingLight+=galleryBounce(nearestWall,ray,scatterLight,emissive.r,outgoingLight)*gloss;
        }
        #endif
        // A ray pointing away from the well cannot hit the guard or
        // its light. Keep the whole calculation off the bridges.
        if(radius<11.2 && spread<.15 && toward>0.){
          float channel=abs(radius-(radius<7.?${innerDrain}:${outerDrain}));
          float polish=mix(.24,1.,smoothstep(.145,.22,channel));
          polish*=1.-smoothstep(.48,.74,roughnessFactor);
          float polished=power*polish;
          outgoingLight+=railBounce(deckPoint,ray,toward,spread,slope,emissive.r,outgoingLight)*polished;
          // Share the rail's polish and roughness. The offset runs
          // across the eye ray, leaving the projection along it intact.
          vec2 chip=deckPoint+vec2(ray.z,-ray.x)*(slope*6.);
          float h=solarDisc.x+${(-deckY).toFixed(3)}+slope*4.;
          float miss=solarMiss(dot(chip,chip),toward,ray.y,h);
          float size2=solarDisc.y*solarDisc.y;
          float hot=1.-smoothstep(.12*size2,2.28*size2+.45*roughnessFactor,miss);
          float reach=(1.-smoothstep(8.,11.2,radius))*(1.-smoothstep(.08,.15,spread));
          vec3 tint=vec3(1.,.35,.049)/(1.+.67*miss)+vec3(1.,.71,.23)*hot;
          outgoingLight+=tint*(reach*(.41+.46*emissive.r)*polished);
        }
        outgoingLight+=vec3(1.,.41,.09)*guide*(.33+1.65*emissive.r);
        // Light from the west clerestory grazes the polished floor.
        float windowRay=dot(ray,normalize(vec3(-.79,.315,-.51)));
        float shine=smoothstep(.895,1.,windowRay+.021*pore);
        outgoingLight+=vec3(.54,.39,.22)*shine*shine*power*(1.-emissive.r);
        outgoingLight+=vec3(.13,.22,.33)*sky*power*(1.-emissive.r);
      }
      #ifndef STATION_COURT
      if(earth || spring>.001){
        vec3 light=ambientLightColor;
        #if NUM_HEMI_LIGHTS > 0
          light+=getHemisphereLightIrradiance(hemisphereLights[0],normal);
        #endif
        #if NUM_DIR_LIGHTS > 0
          light+=directionalLights[0].color*max(0.,dot(normal,directionalLights[0].direction));
        #endif
        #if NUM_DIR_LIGHTS > 1
          light+=directionalLights[1].color*max(0.,dot(normal,directionalLights[1].direction));
        #endif
        #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
          light+=getIBLIrradiance(normal);
        #endif
        vec3 bed=diffuseColor.rgb*(RECIPROCAL_PI*light)+totalEmissiveRadiance;
        if(earth){
          outgoingLight=bed;
        }else{
          int island=int(eastSouth.x+2.*eastSouth.y);
          vec3 water=springLight(bed,slab,eye,spread,bank,flecks,island,nearestWall.xy,shoreAxis);
          outgoingLight=mix(outgoingLight,water,spring);
        }
      }
      #endif
      #include <opaque_fragment>
      `,
        );
  };
  for (const panel of islandDeck())
    part(parent, panel, material, 0, deckY, 0).rotation.x = -Math.PI / 2;
  return material;
}

// Install after baking, sector sorting and the sun and room light hooks.
// The first sectors cover the court. Use the shader's actual UV coordinates,
// not a triangle centre: even one bridge vertex can reach into the grass.
export function courtSurface(land: T.Group, floor: T.MeshStandardMaterial) {
  const mesh = land.children.find(
    (child): child is T.Mesh<T.BufferGeometry, T.Material[]> =>
      child instanceof T.Mesh &&
      Array.isArray(child.material) &&
      child.material[0] === floor,
  );
  if (!mesh?.geometry.index) return;
  const {
    index,
    attributes: { uv },
    groups,
  } = mesh.geometry;
  // A disc is convex. The margin covers UV rounding at the shore.
  const reach = Math.max(meadowEdge, Math.sqrt(galleryReachSq));
  const radius = Math.hypot(corner.x, corner.z) - reach - 0.05;
  if (radius <= 0) return;
  const limit = (radius / (2 * deckRadius)) ** 2;
  let end = 0;
  for (; end < index.count; end++) {
    const vertex = index.getX(end);
    const x = uv.getX(vertex) - 0.5,
      z = uv.getY(vertex) - 0.5;
    if (x * x + z * z >= limit) break;
  }
  end -= end % 3;
  if (!end) return;

  const court = floor.clone();
  court.userData.courtOnly = true;
  const key = floor.customProgramCacheKey() + "/court";
  court.customProgramCacheKey = () => key;
  court.onBeforeCompile = floor.onBeforeCompile;
  court.color = floor.color;
  court.onBeforeRender = () => {
    court.emissiveIntensity = floor.emissiveIntensity;
  };
  mesh.material.push(court);

  // Clipping rewrites the original spans in place on every lens change.
  // At most one straddles the boundary. Preserve the order and any gaps.
  const tail = { start: end, count: 0, materialIndex: 0 };
  return () => {
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      group.materialIndex = group.start < end ? 1 : 0;
      const stop = group.start + group.count;
      if (group.start < end && stop > end) {
        group.count = end - group.start;
        tail.count = stop - end;
        for (let j = groups.length; j > i + 1; j--) groups[j] = groups[j - 1];
        groups[++i] = tail;
      }
    }
  };
}
