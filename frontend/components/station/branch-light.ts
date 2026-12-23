import { arcadeFinish } from "./arcade-finish";
import { millFinish } from "./mill-finish";
import * as T from "three";
import { palmLeaflet, palmSpan } from "./palm-leaf";
import type { Crosswind } from "./crosswind";
import {
  hillUniforms,
  hillLight,
  hillPigment,
  hillPose,
  type HillFrame,
} from "./hill-motion";

// The streamed meadow and permanent landmarks share one program.
export const meadowReach = 0.065;
export function meadowWind(
  paint: T.MeshLambertMaterial,
  air: Crosswind,
  frame: HillFrame,
  leaf: T.Texture,
  stone: T.Texture,
  step: T.Uniform<T.Vector3>,
) {
  const sight = paint.onBeforeCompile;
  paint.onBeforeCompile = function (shader, renderer) {
    sight.call(this, shader, renderer);
    shader.uniforms.groveWind = air.clock;
    shader.uniforms.crosswind = air.force;
    shader.uniforms.millTurn = air.millTurn;
    shader.uniforms.meadowStep = step;
    shader.uniforms.hillOrigin = { value: frame.origin };
    shader.uniforms.hillFace = { value: frame.face };
    shader.uniforms.hillLeaf = { value: leaf };
    shader.uniforms.strata = { value: stone };
    shader.vertexShader =
      `uniform float groveWind;
       uniform vec2 crosswind;
       #define MEADOW_REACH ${meadowReach}
       ${hillUniforms}
      ` +
      shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\n#include <lights_pars_begin>",
        )
        .replace(
          "#include <project_vertex>",
          "#include <project_vertex>\n" + hillLight,
        )
        .replace(
          "#include <beginnormal_vertex>",
          "#include <beginnormal_vertex>\n" + hillPose,
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n transformed+=hillOffset/modelMatrix[0].x;",
        );
    shader.fragmentShader =
      `varying vec2 vTuft;
       ${palmLeaflet}
       ${millFinish}
       uniform sampler2D strata;
       ${arcadeFinish}
       uniform sampler2D hillLeaf;
       uniform vec3 hillOrigin;
       uniform vec2 hillFace;
       uniform float groveWind;
       #ifdef USE_COLOR_ALPHA
         #define AIE_GRASS_FAN (vColor.a < -2.5)
       #endif
      ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          "#include <color_fragment>\n" + hillPigment,
        )
        .replace(
          "#include <lights_fragment_begin>",
          "reflectedLight.directDiffuse=diffuseColor.rgb;",
        )
        .replace("#include <lights_fragment_maps>", "")
        .replace("#include <lights_fragment_end>", "");
  };
}

export type GroveMaps = {
  bark: T.Texture;
  needles: T.Texture;
  leaf: T.Texture;
  crosswind?: T.Uniform<T.Vector2>;
};

// Spruce and cypress share one needle cutout at all distances. Trunks,
// ferns and broadleaf crowns reuse the plaza's bark and foliage atlases.
export function branchLight(
  paint: T.MeshLambertMaterial,
  maps: GroveMaps,
  wind: T.Uniform<number>,
) {
  const crosswind = maps.crosswind ?? new T.Uniform(new T.Vector2());
  const sight = paint.onBeforeCompile;
  paint.onBeforeCompile = function (shader, renderer) {
    sight.call(this, shader, renderer);
    shader.uniforms.groveBark = { value: maps.bark };
    shader.uniforms.groveLeaf = { value: maps.leaf };
    shader.uniforms.groveNeedles = { value: maps.needles };
    shader.uniforms.groveWind = wind;
    shader.uniforms.crosswind = crosswind;
    shader.vertexShader =
      `
      uniform vec3 gardenFocus;
      varying float vTrunkCover;
// A trunk crossing the centre of the frame would be split in two by
// the per-pixel opening. Fade that instance together from root to tip.
// Distances are horizontal, so changing the pitch cannot flip the result.
float trunkCoverage(vec3 eyeFromTree,vec3 eyeFromPlayer,float scale){
  float span2=dot(eyeFromPlayer.xz,eyeFromPlayer.xz);
  if(span2<.04 || span2>144.)return 0.;
  float t=dot(eyeFromTree.xz,eyeFromPlayer.xz)/span2;
  if(t>=1.)return 0.;
  vec3 offset=eyeFromTree-max(0.,t)*eyeFromPlayer;
  float d2=dot(offset.xz,offset.xz);
  if(d2>1. || offset.y<0.)return 0.;
  float r=.21+.28*scale;
  float around=1.-smoothstep(r*r,(r+.19)*(r+.19),d2);
  float above=1.-smoothstep(6.1*scale,8.3*scale,offset.y);
  return around*above*(1.-smoothstep(.92,1.,t));
}
      attribute vec3 twig;
      uniform float groveWind;
      uniform vec2 crosswind;
      ${palmSpan}
      varying vec3 vTwig;
      varying float vBlade;
    ` +
      shader.vertexShader
        .replace(
          "#include <begin_vertex>",
          `
      #include <begin_vertex>
      // Both barks share a single lookup. Reserve the fractional part
      // of the bark code for ringed trunks in the fragment stage.
      vTwig=vec3(twig.xy/255.,twig.z==10.?1.25:twig.z);
      // Bend the whole stem first. The same height law holds at every fork.
      vec3 sw=(instanceMatrix*vec4(position,1.)).xyz;
      float sway=sin(dot(instanceMatrix[3].xz,vec2(.27,.19))+groveWind*.91);
      float flex=smoothstep(.65,10.,position.y);
      // Evergreen tags alternate between the fixed core and free spray.
      // Keep the fork pinned. Flexible evergreen tips hang below the stem.
      float reed=vTwig.z>5.5 ? mod(vTwig.z,2.)*(1.-vTwig.y) :
        (vTwig.z>2.5 ? (vTwig.z>3.5?vTwig.x:vTwig.y):0.);
      // Roll out to the free tips. Delay their response relative to
      // the crown centre without translating the attachment point.
      float palm=twig.z==4.?reed:0.;
      float fern=twig.z==5.?reed:0.;
      float rustle=sin(dot(sw.xz,vec2(1.21,.76))+groveWind*1.85+.63*sw.y-1.28*palm-.93*fern);
      // Offset neighbouring trees within a cultivar, stable across LOD.
      float seed=fract(dot(instanceMatrix[3].xz,vec2(.5147,.7781)));
      vColor.rgb*=mix(vec3(.89,1.,1.06),vec3(1.1,.97,.84),seed);
      // Preserve the same top light across canopy LODs. Trunks and
      // shaded lower boughs receive cooler light from the cloud deck.
      float crown=smoothstep(.8,8.4,position.y);
      vColor.rgb*=mix(vec3(.66,.79,.98),vec3(1.14,1.1,1.),crown);
      vec2 shift=vec2(.86,.48)*(flex*.032*sway+reed*.057*rustle)+crosswind*(flex*.038);
      // Sway is already in the parent frame. Project this point directly
      // instead of undoing the instance transform and applying it again.
      if(twig.z==4.){
        float wing=(twig.y-128.)/127.;
        float roll=wing*rustle;
        shift+=palm*(.008*crosswind-.013*(1.-palm)*rustle*vec2(.86,.48));
        // The two wings twist in opposite directions about the rib.
        sw.y+=.008*roll;
        vec3 gust=normalMatrix*vec3(crosswind.x,0.,crosswind.y);
        vNormal+=gust*(.19*roll+.08*palm*rustle);
      }
      // A stiffer base, with wind pressure along the actual gust
      // direction. A pinned fern has zero response at the root.
      shift+=fern*(.034*crosswind-.028*(1.-fern)*rustle*vec2(.86,.48));
      sw+=vec3(shift.x,(reed*.029+.002*palm)*rustle,shift.y);
    `,
        )
        .replace(
          "#include <project_vertex>",
          `vec4 mvPosition=modelViewMatrix*vec4(sw,1.);
      gl_Position=projectionMatrix*mvPosition;
      vTrunkCover=0.;
      if(gardenFocus.z>.1 && gardenFocus.z<12.){
        vec3 ray=gardenFocus*mat3(viewMatrix);
        vTrunkCover=trunkCoverage(cameraPosition-instanceMatrix[3].xyz,ray,instanceMatrix[1].y);
      }
      // Reuse the canopy interpolant to locate the base of a tree
      // in its own frame. World height would misplace moss on hills.
      vBlade=twig.z==4. ? palmSpan(vTwig.x) : position.y;
      if(twig.z==5.){
        vTwig.y=(twig.y-128.)/127.;
        vBlade=abs(vTwig.y);
        // Raise the shaded greens, cool the exposed ends of each pinna.
        vColor.rgb*=mix(vec3(1.38,1.17,.99),vec3(.73,.91,.83),vTwig.x);
      }else if((vTwig.z>1.5 && vTwig.z<3.5) || vTwig.z>5.5){
        // Keep the geometric grazing angle for cutouts. Light overlapping
        // sprays as one rounded canopy, even on back faces.
        vBlade=dot(vNormal,normalize(mvPosition.xyz));
        vec3 radial=sw-instanceMatrix[3].xyz;
        // Even the lowest evergreen tiers catch skylight on their tips.
        if(twig.z>5.5) radial.y=instanceMatrix[1].y*(.18*(position.y-6.4)+1.28*vTwig.y);
        else if(position.y<1.3) radial.y=.9;
        else {
          // Tip colour follows the same ripple as the free leaves.
          // Use height for skylight on both upright and hanging sprays.
          radial.y=instanceMatrix[1].y*(1.06+.94*(position.y-6.4));
          vColor.rgb*=1.+reed*(.13*rustle+.29*seed-.17);
        }
        vNormal=normalMatrix*radial;
      }`,
        );
    shader.fragmentShader =
      `
      varying vec3 vTwig;
      varying float vBlade;
      #define AIE_TREE_FADE
      varying float vTrunkCover;
      uniform sampler2D groveBark,groveLeaf,groveNeedles;
      ${palmLeaflet}
    ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      #include <color_fragment>
      // No pigment lookup for stones, fruit and buds. One fibre sample
      // for trunks, one leaf sample for either dense or open foliage.
      if(vTwig.z>.5 && vTwig.z<1.5){
        vec4 bark=texture2D(groveBark,vTwig.xy*vec2(2.,8.));
        diffuseColor.rgb*=min(vec3(1.95),vec3(.23)+bark.rgb*vec3(4.35,8.1,13.));
        // The bark sheet carries seamless lichen potential in alpha.
        if(vTwig.z>1.125){
          // Scars where old fronds detached follow the trunk even on
          // slopes. Filter the raised lip away at grazing incidence.
          float band=4.1*vBlade+.39*(bark.r-.19)+.11*(bark.a-.48);
          float weight=1.-smoothstep(.17,.84,fwidth(band));
          float phase=fract(band);
          float relief=smoothstep(.04,.34,phase)-smoothstep(.76,.98,phase);
          float lip=1.-smoothstep(.01,.15,abs(phase-.69));
          diffuseColor.rgb*=vec3(1.11,1.22,1.08)*
            (1.+weight*(.38*relief+.44*lip-.29));
        }
        float damp=(1.-smoothstep(.12,2.1,vBlade))*smoothstep(.34,.71,bark.a);
        vec3 lichen=vec3(.02,.046,.013)+bark.r*vec3(.46,.79,.19);
        float contact=smoothstep(-.32,.57,vBlade);
        diffuseColor.rgb=mix(diffuseColor.rgb,lichen,damp*.79)*(.48+.52*contact);
      }else if(vTwig.z>1.5 && vTwig.z<3.5){
        // Sample one mip of the 512px sheet, with a small bias to keep
        // leaf clusters separate while the camera approaches the canopy.
        vec2 dx=dFdx(vTwig.xy),dy=dFdy(vTwig.xy);
        float level=.5*log2(max(1.,(dot(dx,dx)+dot(dy,dy))*(512.*512.*.21)));
        vec4 leaves=textureLod(groveLeaf,vTwig.xy,level);
        // Thin edge-on sprays leave space for the limbs behind them.
        float angle=abs(vBlade);
        // Feather the corners before the cutout to round the silhouette.
        vec2 q=vTwig.xy-.5;
        leaves.a*=1.-smoothstep(.11,.245,dot(q,q))*.63;
        if(vTwig.z<2.5){
          if(leaves.a*smoothstep(.07,.54,angle)<.35) discard;
          diffuseColor.rgb*=.34+leaves.g*4.;
        }else{
          float coverage=leaves.a*smoothstep(.01,.065,leaves.g)*smoothstep(.034,.41,angle);
          // Mips average small gaps into distant sprays. Retain their edges.
          if(coverage < mix(.54,.32,smoothstep(24.,96.,vViewPosition.z)))discard;
          diffuseColor.rgb*=.29+min(leaves.g*5.7,1.94);
        }
      }else if(vTwig.z>5.5){
        vec4 fir=texture2D(groveNeedles,vTwig.xy);
        float coverage=fir.a*smoothstep(.012,.16,abs(vBlade));
        if(coverage<mix(.46,.26,smoothstep(19.,80.,vViewPosition.z)))discard;
        // The same needles grow on the library's green cypresses. Only
        // the blue spruce carries snow on the exposed ridges.
        diffuseColor.rgb*=.35+fir.g*1.66;
        if(vTwig.z>7.5){
          vec3 ice=mix(vec3(.19,.48,.69),vec3(.93,.97,1.),fir.r);
          diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.52,.83,1.09),ice,fir.r*.92);
        }
      }else if(vTwig.z>4.5){
        // A continuous midrib with alternating pairs of rounded pinnae.
        // Sweep each leaflet forward from its own side of the stem.
        float d=abs(vTwig.y);
        float across=d/max(.004,vBlade);
        float rib=vTwig.x*10.5-d*(1.88-.56*d)+.5*step(0.,vTwig.y);
        float pixel=fwidth(rib);
        float fine=1.-smoothstep(.21,.87,pixel);
        float seed=fract(floor(rib)*.38197);
        float fold=abs(fract(rib)-.5);
        float tip=max(0.,across-.48+.16*seed);
        // Stagger the lobes and taper the lower leaflets. As individual
        // pinnae become subpixel, retain a curved outline and the fold on
        // either side of the midrib instead of a solid angular fan.
        float curl=4.*vTwig.x*(1.-vTwig.x);
        float lobe=6.1*fold*fold+3.64*tip*tip;
        float slit=smoothstep(.035,.19,d);
        float edge=.55+.29*curl+fine*(.16-.18*seed);
        if(lobe*slit*fine>1. || across>edge)discard;
        float spine=1.-smoothstep(.012,.062,d);
        float vein=1.-smoothstep(.0,.14,fold);
        float detail=.35*vein-.69*fold+.14*seed;
        float pleat=1.-smoothstep(.0,.32,across);
        diffuseColor.rgb*=.77+fine*detail+.71*spine-.29*pleat+.38*across;
      }else if(vTwig.z>3.5){
        vec2 fan=palmLeaflet(vTwig.xy,vBlade);
        if(fan.x<0.)discard;
        diffuseColor.rgb*=fan.y*mix(vec3(.63,.83,.91),vec3(1.97,1.42,.85),vTwig.x);
      }
    `,
        )
        .replace(
          "#include <lights_fragment_begin>",
          `
      // Only the sun, fill and skylight reach the outer islands.
      // Crown sprays and fern fronds receive light through both sides.
      // Keep the upper surface's normal as an arched leaf curls over.
      #ifdef DOUBLE_SIDED
        if((vTwig.z>1.5 && vTwig.z<3.5) || vTwig.z>4.5) normal*=faceDirection;
      #endif
      vec3 daylight=ambientLightColor;
      #if NUM_HEMI_LIGHTS > 0
        daylight+=getHemisphereLightIrradiance(hemisphereLights[0],normal);
      #endif
      #if NUM_DIR_LIGHTS > 0
        vec3 sun=directionalLights[0].direction;
        float nl=dot(normal,sun);
        daylight+=max(0.,nl)*directionalLights[0].color;
      #endif
      #if NUM_DIR_LIGHTS > 1
        daylight+=max(0.,dot(normal,directionalLights[1].direction))*directionalLights[1].color;
      #endif
      vec3 light=daylight*RECIPROCAL_PI;
      #if NUM_DIR_LIGHTS > 0
      if(vTwig.z>1.5){
        float facing=max(0.,dot(normalize(vViewPosition),-sun));
        light+=directionalLights[0].color*(vec3(.055,.072,.096)+vec3(.21,.205,.11)*facing*facing+vec3(.041,.031,.016)*max(0.,-nl));
      }
      #endif
      reflectedLight.directDiffuse=diffuseColor.rgb*light;
      `,
        )
        .replace("#include <lights_fragment_maps>", "")
        .replace("#include <lights_fragment_end>", "");
  };
}
