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
// The copper picks up fine horizontal brushing and a darker underside.
export function patina(
  mat: T.MeshStandardMaterial,
  stone: T.DataTexture,
  metal: boolean,
) {
  mat.customProgramCacheKey = () => (metal ? "brushed" : "travertine");
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.strata = { value: stone };
    shader.vertexShader =
      "varying vec3 sitePoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nsitePoint=(modelMatrix*vec4(position,1.)).xyz;",
      );
    shader.fragmentShader =
      "uniform sampler2D strata; varying vec3 sitePoint;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
    vec2 wall=sitePoint.xz+sitePoint.y*vec2(.41,.87);
    vec4 chip=texture2D(strata,wall*.69);
    float aggregate=chip.a-.54;
    float variation=chip.r-.5;
    ${
      metal
        ? `
    float turning=texture2D(strata,vec2(wall.x*.14,sitePoint.y*2.8+wall.y*.036)).a-.54;
    diffuseColor.rgb*=.91+turning*.32+variation*.28;
    `
        : `
    float strataLine=texture2D(strata,wall*vec2(.21,.79)+variation*.05).r-.5;
    diffuseColor.rgb*=.96+strataLine*.27+aggregate*.25+variation*.21;
    diffuseColor.rgb*=.68+.32*smoothstep(.0,.54,sitePoint.y);
    `
    }`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
     roughnessFactor=clamp(roughnessFactor+variation*.22+aggregate*.12,.19,.86);`,
        );
  };
}
