import * as T from "three";

// x and y are the signed gaze, z is the eyelid key (0..4). The layers
// use the same UVs and depth as the face, including at grazing angles.
export function installEyes(
  material: T.MeshBasicMaterial,
  gaze: T.Vector3,
  mood: T.Vector4,
) {
  material.customProgramCacheKey = () => "Sapphire portrait";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.eyes = { value: gaze };
    shader.uniforms.mood = { value: mood };
    const normal = "varying vec3 faceNormal;\n";
    shader.vertexShader =
      normal +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nfaceNormal = normalMatrix * normal;",
      );
    shader.fragmentShader =
      normal +
      "uniform vec3 eyes;uniform vec4 mood;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
#ifdef USE_MAP
  // Convert from mesh coordinates to design pixels on the painted sheet.
  vec2 paper=vec2(512.*vMapUv.x,512.*(1.-vMapUv.y));
  vec2 cell=vec2(abs(paper.x-256.)-73.,paper.y-281.);
  // Work in the painted face's UV space. Keep the irises independent
  // from the expressive lids, and leave the four blink tiles untouched.
  float lipX=paper.x-256.;
  vec2 lip=vec2(lipX,paper.y-400.);
  float brow=1.-smoothstep(9.,33.,abs(paper.y-200.));
  float socket=1.-smoothstep(35.,56.,abs(cell.y));
  float inner=clamp(.5-cell.x/83.,0.,1.);
  paper.y+=brow*(mood.z*13.+mood.x*5.-mood.y*(29.*inner-7.));
  paper.y+=socket*(min(0.,cell.y-3.)*(mood.y*.44-mood.z*.21)
          -inner*7.*mood.y+mood.x*(4.+cell.y*.16));
  float mouth=(1.-smoothstep(17.,33.,abs(lip.y)))*(1.-smoothstep(36.,58.,abs(lipX)));
  float corner=clamp(abs(lipX)/32.,0.,1.);
  paper.x+=lipX*mouth*(.17*mood.y-.21*mood.x+.33*mood.z);
  paper.y+=mouth*(corner*corner*(9.*mood.x-6.*mood.y)-mood.w*3.);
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
  if(mouth>0. && mood.w>.01){
    float u=lip.x/(16.+19.*mood.x);
    float curved=lip.y+u*u*(2.+7.*mood.x);
    float shape=clamp(1.-u*u,0.,1.);
    float gap=shape*15.*mood.w;
    float edge=max(-curved-2.,curved-gap);
    float aa=clamp(footprint*.42,.65,3.);
    float mask=(1.-smoothstep(-aa,aa,edge))*smoothstep(0.,.18,shape)*smoothstep(.01,.17,mood.w);
    vec3 rose=mix(vec3(.24,.055,.095),vec3(.87,.29,.32),smoothstep(.39,.72,curved/max(1.,gap)));
    skin.rgb=mix(skin.rgb,rose,mask);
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
