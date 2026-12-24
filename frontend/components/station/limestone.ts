import * as T from "three";

import { stonePixels, stoneSize } from "./stone-paint";
export function limestone(data: Uint8Array | null = stonePixels()) {
  const map = new T.DataTexture(data, stoneSize, stoneSize);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 2;
  map.needsUpdate = true;
  return map;
}

// Measure in world units so the weathering crosses batch and UV seams.
// Keep one program for all walls under the same light rig. The finish
// is constant across a draw, so switching it never splits a pixel quad.
export function patina(
  mat: T.MeshStandardMaterial,
  stone: T.DataTexture,
  metal: boolean,
) {
  mat.customProgramCacheKey = () => "station-patina";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.strata = { value: stone };
    shader.uniforms.brushedMetal = { value: metal };
    shader.vertexShader =
      "varying vec3 sitePoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nsitePoint=(modelMatrix*vec4(position,1.)).xyz;",
      );
    shader.fragmentShader =
      "uniform sampler2D strata; uniform bool brushedMetal; varying vec3 sitePoint;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
    vec2 wall=sitePoint.xz+sitePoint.y*vec2(.41,.87);
    vec4 chip=texture2D(strata,wall*.69);
    float aggregate=chip.a-.54;
    float variation=chip.r-.5;
    // Fade detail before a stratum drops below a pixel. Compute the
    // gradients before branching so grazing surfaces keep their mip.
    float detail=1.-smoothstep(9.,26.,vViewPosition.z);
    vec2 fineUV=brushedMetal
      ? vec2(wall.x*.14,sitePoint.y*2.8+wall.y*.036)
      : wall*vec2(.21,.79)+variation*.05;
    vec2 dx=dFdx(fineUV),dy=dFdy(fineUV);
    float fine=0.;
    if(detail>0.){
      vec4 grain=textureGrad(strata,fineUV,dx,dy);
      fine=(brushedMetal ? grain.a-.54 : grain.r-.5)*detail;
    }
    if(brushedMetal){
      diffuseColor.rgb*=.91+fine*.32+variation*.28;
    }else{
      diffuseColor.rgb*=.96+fine*.27+aggregate*.25+variation*.21;
      diffuseColor.rgb*=.68+.32*smoothstep(.0,.54,sitePoint.y);
    }`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
    // The existing G/B channels encode the two tile derivatives. Map
    // the gradient back into the world projection, then onto the tangent
    // plane. No tangent stream or additional normal map is required.
    if(detail>0.){
      vec2 slope=(chip.gb-vec2(128./255.))*(brushedMetal ? vec2(.031,.072) : vec2(.148));
      vec3 relief=mat3(viewMatrix)*vec3(slope.x,dot(slope,vec2(.41,.87)),slope.y);
      normal=normalize(normal-detail*(relief-normal*dot(relief,normal)));
    }`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
     roughnessFactor=clamp(roughnessFactor+variation*.22+aggregate*.12,.19,.86);`,
        );
  };
}
