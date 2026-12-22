import * as T from "three";

export const vergeReach = 0.066;

// The low three bits of the stiffness byte select a corner. The two
// halves of a petal share vertices with their neighbours. Alternate
// signs around an even ring to fold every sector onto the same domain.
export const corner = {
  heart: 0,
  petalL: 1,
  petalR: 2,
  leafL: 3,
  leafR: 4,
  ridge: 5,
  tip: 6,
  plain: 7,
} as const;

const part = corner;
const bend = /* glsl */ `
  vSprig=vec2(0.);
  #ifdef USE_COLOR_ALPHA
    if(vColor.a<1.){
      float packedBud=floor(255.*vColor.a+.5);
      float bend=1.-floor(packedBud*.125)/31.;
      float kind=mod(packedBud,8.);
      float scale=modelMatrix[0].x;
      vec2 anchor=position.xz*scale+modelMatrix[3].xz;
      float pulse=sin(dot(anchor,vec2(1.31,.72))+1.82*vergeTime);
      transformed.xz+=vergeForce*((.72+.28*pulse)*bend*${vergeReach}/scale);
      vColor.a=1.;
      if(kind==${part.petalL}.||kind==${part.petalR}.){
        vSprig=vec2(kind==${part.petalL}. ? -1. : 1.,1.);
      }else if(kind>=${part.leafL}.&&kind<${part.plain}.){
        vec2 uv=kind==${part.leafL}. ? vec2(-1.,.34) :
                kind==${part.leafR}. ? vec2(1.,.48) :
                kind==${part.ridge}. ? vec2(-.84,.76) : vec2(0.,1.);
        vSprig=vec2(uv.x,-uv.y);
      }
    }
  #endif
`;

// Match the streamed hillside lighting. The little houses and baskets
// stay opaque. Thin leaves admit the second side of the key light.
const daylight = /* glsl */ `
  vec3 n=vNormal;
  vec3 sky=ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    sky+=getHemisphereLightIrradiance(hemisphereLights[0],n);
  #endif
  #if NUM_DIR_LIGHTS > 0
    float key=dot(n,directionalLights[0].direction);
    float through=vSprig.y==0. ? .16 : .52;
    sky+=directionalLights[0].color*max(key,-through*key);
  #endif
  #if NUM_DIR_LIGHTS > 1
    sky+=directionalLights[1].color*max(0.,dot(n,directionalLights[1].direction));
  #endif
  vColor.rgb*=sky*RECIPROCAL_PI;
`;

// X crosses the vein. Y is positive for petals, negative for leaves.
// Shared roots and flower centres carry zero so adjacent stems stay solid.
// The silhouette survives at a distance. Let the veins and folds
// dissolve before their spacing shrinks below one screen pixel.
const blossom = /* glsl */ `
  float across=abs(vSprig.x);
  float along=abs(vSprig.y);
  float detail=1.-smoothstep(.08,.45,fwidth(along)+.4*fwidth(vSprig.x));
  if(vSprig.y>0.){
    float arc=max(0.,along-.51);
    float rim=2.62*across*across+4.3*arc*arc;
    if(rim>1.)discard;
    float vein=1.-smoothstep(.014,.08,across);
    float cup=smoothstep(.14,.74,along);
    vec3 tint=diffuseColor.rgb;
    float light=max(tint.r,max(tint.g,tint.b));
    vec3 pollen=light*mix(vec3(.94,.31,.025),vec3(1.18,.82,.21),
      smoothstep(.04,.19,along+across*.22));
    float pistil=1.-smoothstep(.16,.25,along-.24*across);
    tint*=mix(vec3(.73,.38,.51),vec3(1.11,1.08,1.08),cup);
    tint*=1.+detail*(.2*vein-.32*across+.15*rim);
    diffuseColor.rgb=mix(tint,pollen,pistil)*(gl_FrontFacing?1.:.78);
  }else if(vSprig.y<0.){
    float rib=along*8.-across*1.38;
    float notch=abs(fract(rib)-.5);
    float edge=4.65*along*(1.-along);
    if(across>edge*(.96-detail*.54*notch))discard;
    float vein=1.-smoothstep(.019,.105,across);
    diffuseColor.rgb*=1.15-.47*across+detail*(.41*vein+.15-.54*notch);
  }
`;

export function vergeMaterial(
  wind: T.Uniform<number>,
  force: T.Uniform<T.Vector2>,
) {
  const paint = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.vergeTime = wind;
    shader.uniforms.vergeForce = force;
    shader.vertexShader =
      `uniform float vergeTime;
       uniform vec2 vergeForce;
       varying vec2 vSprig;
      ` +
      shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\n#include <lights_pars_begin>",
        )
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + bend)
        .replace(
          "#include <project_vertex>",
          "#include <project_vertex>\n" + daylight,
        );
    shader.fragmentShader =
      "varying vec2 vSprig;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          "#include <color_fragment>\n" + blossom,
        )
        .replace(
          "#include <lights_fragment_begin>",
          "reflectedLight.directDiffuse=diffuseColor.rgb;",
        )
        .replace("#include <lights_fragment_maps>", "")
        .replace("#include <lights_fragment_end>", "");
  };
  return paint;
}
