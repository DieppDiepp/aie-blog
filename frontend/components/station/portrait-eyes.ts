import * as T from "three";

// Centres in design pixels. The bottom 256 rows hold blink phases,
// a smiling lid, both mouths and the left/right irises.
export const portraitTiles = {
  blink: [64, 568],
  closed: [72, 696],
  wink: [216, 660],
  smile: [216, 732],
  irisLeft: [344, 696],
  irisRight: [456, 696],
} as const;

// x and y are the signed gaze, z is the eyelid key (0..4). The layers
// use the same UVs and depth as the face, including at grazing angles.
export function installEyes(
  material: T.MeshBasicMaterial,
  gaze: T.Vector3,
  mood: T.Vector4,
  portraitPose: T.Uniform<number>,
) {
  // In head space the same sun also works in the fitting room and on
  // the cloned portrait. No camera-dependent uniforms or shadow texture.
  const light = new T.Vector2();
  material.customProgramCacheKey = () => "Sapphire portrait";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.eyes = { value: gaze };
    shader.uniforms.mood = { value: mood };
    shader.uniforms.portraitPose = portraitPose;
    shader.uniforms.faceLight = { value: light };
    const normal = "varying vec3 faceNormal; flat varying vec3 headSun;\n";
    shader.vertexShader =
      normal +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
          faceNormal = normalMatrix * normal;
          vec3 ray = mat3(viewMatrix)*normalize(vec3(-16.,24.,-9.));
          headSun = vec3(dot(normalize(normalMatrix[0]),ray),
                         dot(normalize(normalMatrix[1]),ray),
                         dot(normalize(normalMatrix[2]),ray));`,
      );
    shader.fragmentShader =
      normal +
      "uniform vec2 faceLight;uniform vec3 eyes;uniform vec4 mood;uniform float portraitPose;\n" +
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
  vec2 px=dFdx(paper),py=dFdy(paper);
  float footprint=length(abs(px)+abs(py));
  // Match lash, lid and iris filtering. Return to the ordinary mip
  // footprint when the head is small or viewed almost edge-on.
  float pen=mix(.74,1.,smoothstep(3.,12.,footprint));
  vec2 dx=px*pixel*pen, dy=py*pixel*pen;
  vec4 skin=textureGrad(map,vec2(0.,1.)+min(paper,vec2(512.,496.))*pixel,dx,dy);
  float nearEye=1.-smoothstep(50.,62.,max(abs(cell.x)-15.,abs(cell.y)));
  float side=sign(paper.x-256.);
  bool closed=false;
  if(portraitPose>.5){
    bool smile=portraitPose>1.5;
    closed=smile||side>0.;
    // Fade inside the padding; sample with the face derivatives so a
    // tile boundary never selects the mip of a neighbouring expression.
    vec2 lid=cell+vec2(0.,30.);
    float cover=1.-smoothstep(59.,69.,max(abs(lid.x),abs(lid.y)));
    if(closed && cover>0.){
      vec2 point=vec2(${portraitTiles.closed})+lid;
      skin=mix(skin,textureGrad(map,vec2(0.,1.)+point*pixel,dx,dy),cover);
    }
    vec2 offset=lip-vec2(0.,5.);
    float stamp=(1.-smoothstep(46.,63.,abs(offset.x)))*(1.-smoothstep(24.,33.,abs(offset.y)));
    if(stamp>0.){
      vec2 point=(smile?vec2(${portraitTiles.smile}):vec2(${portraitTiles.wink}))+offset;
      skin=mix(skin,textureGrad(map,vec2(0.,1.)+point*pixel,dx,dy),stamp);
    }
  }
  if(nearEye>0. && !closed){
    if(eyes.z>.5){
      vec2 lid=vec2(${portraitTiles.blink})+vec2(128.*(eyes.z-1.),0.);
      vec2 pad=vec2(63.,55.)-abs(cell);
      float blend=smoothstep(0.,7.,min(pad.x,pad.y));
      vec4 blink=textureGrad(map,vec2(0.,1.)+(lid+cell)*pixel,dx,dy);
      skin=mix(skin,blink,blend);
    }
    // Sclera alpha clips the iris and highlights to the opening.
    vec2 centre=side<0.?vec2(${portraitTiles.irisLeft}):vec2(${portraitTiles.irisRight});
    vec2 offset=cell-vec2(11.*side*eyes.x,-7.*eyes.y);
    vec2 iris=centre+clamp(offset,vec2(-46.,-60.),vec2(46.,60.));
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
  // Shadow shapes stay on the skin as the painted lids and lips move.
  // Offset the parting and the bridge in the direction away from the sun.
  vec2 sheet=vec2(512.*vMapUv.x-256.,512.*(1.-vMapUv.y));
  float dusk=faceLight.x,night=faceLight.y;
  float sideLight=headSun.x*(1.+.42*dusk);
  float back=1.-smoothstep(-.6,.35,headSun.z);
  float widthPx=clamp(footprint,.8,14.);
  float fine=1.-smoothstep(6.,22.,footprint);
  float parting=sheet.x+26.*sideLight;
  float fringe=220.+clamp(.38*abs(parting+46.),0.,44.)
                +16.*back-18.*headSun.y;
  float shade=1.-smoothstep(fringe-6.-widthPx,fringe+4.+widthPx,sheet.y);
  float arch=sheet.x+14.*sideLight-.35*(sheet.y-248.)+28.;
  float lockShadow=1.-smoothstep(12.,24.+widthPx,abs(arch));
  shade=max(shade,lockShadow*(1.-smoothstep(244.,291.,sheet.y)));
  vec2 nose=sheet-vec2(-8.*sideLight,346.);
  float bridge=(1.-smoothstep(3.,6.+widthPx,abs(nose.x-.34*sideLight*nose.y)))*
               (1.-smoothstep(3.,10.+widthPx,abs(nose.y)));
  float cheek=1.-smoothstep(-.43,-.12,sideLight*sheet.x*.0046+.26*headSun.z);
  float band=max(.62*cheek,.29*back);
  band=max(band,max(.9*shade,.86*bridge*abs(sideLight))*fine);
  vec3 shadowTone=mix(vec3(.95,.755,.79),vec3(.91,.61,.63),dusk);
  shadowTone=mix(shadowTone,vec3(.69,.71,.93),night);
  skin.rgb*=mix(vec3(1.),shadowTone,band);
  // A narrow cel-shaded contour at the jaw, feathered at small sizes.
  float facing=max(0.,normalize(faceNormal).z);
  float line=(1.-smoothstep(.07,.35,facing))*(1.-smoothstep(3.,18.,footprint));
  float halfTone=(1.-smoothstep(.3,.59,facing));
  skin.rgb*=mix(vec3(1.),vec3(.94,.80,.83),halfTone);
  float rim=smoothstep(.15,.61,sideLight*sheet.x*.005+.22*back)
            *(1.-smoothstep(.36,.62,facing))*fine;
  skin.rgb+=mix(vec3(.26,.177,.11),vec3(.11,.21,.39),night)*rim;
  diffuseColor.rgb*=mix(skin.rgb,vec3(.23,.083,.112),line*.82);
#endif
`,
      );
  };
  return light;
}
