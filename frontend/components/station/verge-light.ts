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

// At stiffness 31 no blade moves. Its unused corner codes can describe
// whole rigid triangles instead. Project them in metres after unpacking,
// then reuse the existing varying for the surface type and coordinates.
export const finish = { cap: 3, roof: 4, timber: 5 } as const;
// Inverse squared petal width, depth of the notch and cool throat tint.
// One shader for all islands, even while two verges are resident.
const petalShape = {
  plaza: new T.Vector3(3.15, 0.068, 0),
  desk: new T.Vector3(3.96, 0.31, 0),
  lab: new T.Vector3(5.93, 0, 0),
  sky: new T.Vector3(7.7, 0, 1),
};

const part = corner;
const bend = /* glsl */ `
  vSprig=vec2(0.);
  #ifdef USE_COLOR_ALPHA
    if(vColor.a>=248./255. && vColor.a<1.){
      float kind=floor(255.*vColor.a+.5)-248.;
      vec3 p=position*modelMatrix[0].x+modelMatrix[3].xyz;
      if(kind==${finish.timber}.){
        vSprig=vec2(dot(p.xz,vec2(3.2,2.3)),p.y*29.);
        vColor.a=-2.;
      }else{
        bool roof=kind==${finish.roof}.;
        vSprig=p.xz*(roof ? 3.85 : 10.2)+normal.xz*(roof ? .98 : .41);
        vColor.a=-.25-.85*smoothstep(.04,.67,normal.y);
      }
    }else if(vColor.a<1.){
      float packedBud=floor(255.*vColor.a+.5);
      float bend=1.-floor(packedBud*.125)/31.;
      float kind=mod(packedBud,8.);
      float scale=modelMatrix[0].x;
      vec2 anchor=position.xz*scale+modelMatrix[3].xz;
      float pulse=sin(dot(anchor,vec2(1.31,.72))+1.82*vergeTime);
      // A gust bends the stem down and sideways. At most .95 sideways
      // and .26 down fit inside the existing spherical reach. Both stop
      // at the pinned base and use the same pulse for reflected light.
      float gust=bend*dot(vergeForce,vergeForce);
      float reach=${vergeReach}/scale;
      transformed.xz+=vergeForce*((.68+.27*pulse)*bend*reach);
      transformed.y+=reach*gust*(.12*pulse-.14);
      vColor.rgb*=1.+.22*gust*pulse;
      vColor.a=1.;
      // The only other moving plain corner is a flower's stem joint
      // (bend < .31). Grass tips use consecutive even/odd stiffnesses.
      if(kind==${part.plain}. && packedBud<160.){
        vSprig=vec2(2.*mod(floor(packedBud*.125),2.)-1.,1.);
        vColor.a=2.;
      }else if(kind==${part.heart}.)vColor.a=0.;
      else if(kind==${part.petalL}.||kind==${part.petalR}.){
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
    float through=vColor.a<0.||vSprig.y==0. ? .16 : .52;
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
  if(diffuseColor.a<0.){
    if(diffuseColor.a< -1.5){
      // Long wavy fibres. Fade the grain before it aliases on a turn.
      float knot=sin(vSprig.x+.31*vSprig.y);
      float growth=fract(vSprig.y+.65*knot+.26*sin(2.4*vSprig.x));
      float line=smoothstep(.24,.48,abs(growth-.5));
      diffuseColor.rgb*=1.+detail*(.1-.26*line+.092*knot);
    }else{
      // Uneven cream flecks follow the dome, without floating discs.
      vec2 cell=floor(vSprig);
      float seed=fract(dot(cell,vec2(.718,.379)));
      vec2 uv=fract(vSprig)-.5+vec2(seed-.5,fract(7.2*seed)-.5)*.39;
      float r=.123+.115*seed;
      float fleck=1.-smoothstep(r-.024,r+.019,length(uv));
      vec3 cream=vec3(1.26,1.08,.79)*max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
      diffuseColor.rgb=mix(diffuseColor.rgb,cream,fleck*detail*smoothstep(.3,.86,-diffuseColor.a));
    }
    diffuseColor.a=1.;
  }else if(diffuseColor.a>1.0001){
    // A fan tapers to one point at the soil. Curve the blades away
    // from their neighbours, with staggered tips and a bright edge.
    // Close the spaces first when the blades become subpixel.
    float x=vSprig.x/max(.05,along);
    float lane=3.5+3.43*(x+.16*(1.-x*x)*(along-.52));
    float seed=fract(.618*floor(lane)+.08);
    float t=along*(1.+.43*seed);
    float edge=fract(lane)-.5;
    float width=.50-.33*t*t;
    if(t>1. || abs(edge)>mix(.50,width,detail))discard;
    diffuseColor.rgb*=mix(vec3(.61,.80,.72),vec3(1.56,1.79,1.19),t)
      *(.89+.29*seed+detail*(.25*edge+.28*max(0.,1.-14.*abs(edge))));
    diffuseColor.a=1.;
  }else if(vSprig.y>0.){
    // Round the lip and indent the middle of each petal. Keep the
    // silhouette when the folds and individual stamens become subpixel.
    float arc=max(0.,along-.53);
    float spine=max(0.,1.-8.9*across);
    float rim=vergePetal.x*across*across+4.64*arc*arc+vergePetal.y*spine;
    if(rim>1.)discard;
    float cup=along*along;
    vec3 tint=diffuseColor.rgb;
    float light=max(tint.r,max(tint.g,tint.b));
    float radial=cup+.29*across*across;
    float fold=abs(fract(5.4*across-1.16*along)-.5);
    float pollenRim=min(1.,radial*27.);
    vec3 pollen=light*mix(vec3(.68,.17,.022),vec3(1.73,1.1,.28),pollenRim);
    // Two staggered anthers per sector surround the granular centre.
    vec2 pin=vec2(.58*across,along)-vec2(.06,.21+.106*vSprig.x);
    float grain=max(0.,1.-836.*dot(pin,pin));
    float pistil=clamp(1.95-29.*radial-3.2*along,0.,1.);
    vec2 cell=fract(vec2(13.*along+5.*across,9.*across-4.*along))-.5;
    float grit=max(0.,1.-7.*dot(cell,cell));
    pollen*=1.+detail*(.77*grit-.1);
    vec3 throat=mix(vec3(.82,.32,.47),vec3(.34,.54,1.12),vergePetal.z);
    tint*=mix(throat,vec3(1.61,1.49,1.45),cup);
    tint+=light*vec3(.22,.166,.17)*cup;
    tint*=1.+detail*(.12-.34*fold-.41*across+.32*rim-.26*spine+.23*vSprig.x);
    tint=mix(tint,pollen,pistil)+detail*grain*light*vec3(1.43,1.12,.42);
    diffuseColor.rgb=tint*(gl_FrontFacing?1.:.86);
    diffuseColor.a=1.;
  }else if(vSprig.y<0.){
    // Evaluate the teeth at the leaf margin. Evaluating at the
    // fragment instead could open holes between the rib and the edge.
    float edge=3.18*along*(1.-along);
    float acrossLeaf=abs(vSprig.x+edge*(.32*along-.13));
    float rib=along*6.22+.39*along*along;
    float tooth=abs(fract(rib-1.19*edge)-.5);
    if(acrossLeaf>edge*(.91+detail*(.136-.53*tooth)))discard;
    float notch=abs(fract(rib-1.19*acrossLeaf)-.5);
    float vein=max(0.,1.-16.*acrossLeaf);
    float lateral=max(0.,1.-11.*notch);
    diffuseColor.rgb*=mix(vec3(.49,.68,.92),vec3(1.14,1.4,.96),along);
    diffuseColor.rgb*=1.26-.58*acrossLeaf+detail*(.46*vein+.28*lateral-.41*notch+.21*vSprig.x);
  }else if(diffuseColor.a<1.){
    // Only the stem has zero Y and interpolates towards the heart.
    // Keep it green right up to the shared flower vertex.
    float light=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
    diffuseColor.rgb=mix(light*vec3(.26,.58,.17),diffuseColor.rgb,diffuseColor.a*diffuseColor.a);
    diffuseColor.a=1.;
  }
`;

export function vergeMaterial(
  wind: T.Uniform<number>,
  force: T.Uniform<T.Vector2>,
  id: keyof typeof petalShape,
) {
  const paint = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.vergeTime = wind;
    shader.uniforms.vergePetal = new T.Uniform(petalShape[id]);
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
      "varying vec2 vSprig;\nuniform vec3 vergePetal;\n" +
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
