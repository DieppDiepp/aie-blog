import * as T from "three";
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
) {
  const sight = paint.onBeforeCompile;
  paint.onBeforeCompile = function (shader, renderer) {
    sight.call(this, shader, renderer);
    shader.uniforms.groveWind = air.clock;
    shader.uniforms.crosswind = air.force;
    shader.uniforms.millTurn = air.millTurn;
    shader.uniforms.hillOrigin = { value: frame.origin };
    shader.uniforms.hillFace = { value: frame.face };
    shader.uniforms.hillLeaf = { value: leaf };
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
      "uniform sampler2D hillLeaf; uniform vec3 hillOrigin; uniform vec2 hillFace; uniform float groveWind;\n" +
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
  leaf: T.Texture;
  crosswind?: T.Uniform<T.Vector2>;
};

// The detailed prototypes use the plaza's existing foliage and bark atlases.
// Each distant crown projects that same sheet over its low polygon hull.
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
    shader.uniforms.groveWind = wind;
    shader.uniforms.crosswind = crosswind;
    shader.vertexShader =
      `
      attribute vec3 twig;
      uniform float groveWind;
      uniform vec2 crosswind;
      varying vec3 vTwig;
      varying vec3 vLocal;
    ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      vTwig=vec3(twig.xy/255.,twig.z);
      vLocal=position;
      // Bend the whole stem first. The same height law holds at every fork.
      vec3 sw=(instanceMatrix*vec4(position,1.)).xyz;
      float sway=sin(dot(instanceMatrix[3].xz,vec2(.27,.19))+groveWind*.91);
      float flex=smoothstep(.65,10.,position.y);
      float reed=twig.z>2.5 ? (twig.z>3.5?vTwig.x:vTwig.y):0.;
      float rustle=sin(dot(sw.xz,vec2(1.21,.76))+groveWind*1.85+.63*sw.y);
      // Offset neighbouring trees within a cultivar, stable across LOD.
      float seed=fract(dot(instanceMatrix[3].xz,vec2(.5147,.7781)));
      vColor.rgb*=mix(vec3(.89,1.,1.06),vec3(1.1,.97,.84),seed);
      // Preserve the same top light across canopy LODs. Trunks and
      // shaded lower boughs receive cooler light from the cloud deck.
      float crown=smoothstep(.8,8.4,position.y);
      vColor.rgb*=mix(vec3(.68,.76,.86),vec3(1.16,1.09,.94),crown);
      vec2 shift=vec2(.86,.48)*(flex*.032*sway+reed*.057*rustle)+crosswind*(flex*.038);
      transformed+=vec3(shift.x,reed*.029*rustle,shift.y)*mat3(instanceMatrix)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);
    `,
      );
    shader.fragmentShader =
      `
      varying vec3 vTwig;
      varying vec3 vLocal;
      uniform sampler2D groveBark,groveLeaf;
    ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      #include <color_fragment>
      // No pigment lookup for stones, fruit and buds. One fibre sample
      // for trunks, one leaf sample for either dense or open foliage.
      if(vTwig.z>.5 && vTwig.z<1.5){
        vec3 bark=texture2D(groveBark,vTwig.xy*vec2(2.,8.)).rgb;
        diffuseColor.rgb*=min(vec3(1.95),vec3(.19)+bark*vec3(4.35,8.1,13.));
      }else if(vTwig.z>1.5 && vTwig.z<2.5){
        vec2 patchUV=vLocal.xz*.31+vLocal.y*vec2(.27,.34);
        // Address the folded tile with the continuous gradients. A 2x2
        // pixel quad straddling a fold must not select an unrelated mip.
        vec4 leaves=textureGrad(groveLeaf,.16+.68*abs(fract(patchUV)*2.-1.),1.36*dFdx(patchUV),1.36*dFdy(patchUV));
        if(leaves.a<.29)discard;
        diffuseColor.rgb*=.56+leaves.g*1.68;
      }else if(vTwig.z>2.5 && vTwig.z<3.5){
        vec4 leaves=texture2D(groveLeaf,vTwig.xy);
        // Thin edge-on sprays leave space for the limbs behind them.
        float angle=abs(dot(normalize(vNormal),normalize(vViewPosition)));
        float coverage=leaves.a*smoothstep(.01,.065,leaves.g)*smoothstep(.012,.19,angle);
        // Mips average small gaps into the distant sprays. Retain those
        // edges from the aerial lens instead of clipping entire branches.
        if(coverage < mix(.54,.32,smoothstep(24.,96.,vViewPosition.z)))discard;
        float light=clamp(leaves.g*3.87,.0,1.38);
        diffuseColor.rgb*=.51+light;
      }else if(vTwig.z>3.5){
        // Pairs of pinnae leave light between the leaflets of a palm.
        float reach=abs(vTwig.y*2.-1.)/max(.11,min(1.,3.8*min(vTwig.x,1.-vTwig.x)));
        float rib=vTwig.x*19.-reach*1.44;
        float width=clamp(fwidth(rib),.001,.52);
        float edge=abs(fract(rib)-.5);
        float split=smoothstep(.03,.77,reach)*(.19+.082*sin(floor(rib)*4.65));
        if(width<.49 && edge<split) discard;
        diffuseColor.rgb*=1.-reach*.35+(.29-.72*edge)*(1.-smoothstep(.04,.47,width));
      }
    `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
      // Thin leaf edges pick up skylight from behind, without emissive
      // colour at night. The key light is the same one lighting the deck.
      #if NUM_DIR_LIGHTS > 0
      if(vTwig.z>1.5){
        float facing=clamp(dot(normalize(vViewPosition),-directionalLights[0].direction),0.,1.);
        outgoingLight+=diffuseColor.rgb*directionalLights[0].color*(vec3(.068,.075,.087)+vec3(.21,.205,.11)*facing*facing);
      }
      #endif
      #include <opaque_fragment>
    `,
        );
  };
}
