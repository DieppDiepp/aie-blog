import * as T from "three";

// x and y are the signed gaze, z is the eyelid key (0..4). The layers
// use the same UVs and depth as the face, including at grazing angles.
export function installEyes(material: T.MeshBasicMaterial, gaze: T.Vector3) {
  material.customProgramCacheKey = () => "Sapphire portrait";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.eyes = { value: gaze };
    const normal = "varying vec3 faceNormal;\n";
    shader.vertexShader =
      normal +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nfaceNormal = normalMatrix * normal;",
      );
    shader.fragmentShader =
      normal +
      "uniform vec3 eyes;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
#ifdef USE_MAP
  // Convert from mesh coordinates to design pixels on the painted sheet.
  vec2 paper=vec2(512.*vMapUv.x,512.*(1.-vMapUv.y));
  vec2 cell=vec2(abs(paper.x-256.)-73.,paper.y-281.);
  vec2 pixel=vec2(1./512.,-1./768.);
  vec2 dx=dFdx(paper)*pixel, dy=dFdy(paper)*pixel;
  vec4 skin=texture2D(map,vec2(0.,1.)+min(paper,vec2(512.,496.))*pixel);
  float footprint=length(fwidth(paper));
  float nearEye=1.-smoothstep(50.,62.,max(abs(cell.x)-15.,abs(cell.y)));
  if(nearEye>0.){
    float side=sign(paper.x-256.);
    if(eyes.z>.5){
      float frame=eyes.z+1.;
      vec2 lid=vec2(80.+160.*mod(frame,3.),576.+128.*floor(frame/3.));
      vec4 blink=textureGrad(map,vec2(0.,1.)+(lid+cell)*pixel,dx,dy);
      skin=mix(skin,blink,nearEye);
    }
    // Sclera alpha clips the iris and highlights to the opening.
    vec2 iris=vec2(160.+80.*side,576.)+cell-vec2(11.*side*eyes.x,-7.*eyes.y);
    vec4 blue=textureGrad(map,vec2(0.,1.)+iris*pixel,dx,dy);
    float mask=clamp((1.-skin.a)/.75,0.,1.)*nearEye;
    skin.rgb=mix(skin.rgb,blue.rgb,mask*blue.a);
  }
  // A narrow cel-shaded contour at the jaw, feathered at small sizes.
  float facing=max(0.,normalize(faceNormal).z);
  float line=(1.-smoothstep(.07,.35,facing))*(1.-smoothstep(3.,18.,footprint));
  float halfTone=(1.-smoothstep(.3,.59,facing));
  skin.rgb*=mix(vec3(1.),vec3(.94,.80,.83),halfTone);
  diffuseColor.rgb*=mix(skin.rgb,vec3(.23,.083,.112),line*.82);
#endif
`,
      );
  };
}
