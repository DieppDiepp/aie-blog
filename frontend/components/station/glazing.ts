import * as T from "three";

// The sky sheet already follows the camera. Reuse its linear-light samples
// instead of drawing a cube map from six separate cameras on every frame.
export const sampleSky = /* glsl */ `
  uniform sampler2D skyAtlas;
  uniform vec3 skyWeights;
  vec3 skyColor(vec2 p) {
    float h=clamp(p.y,0.002,0.998);
    vec3 color=vec3(0.);
    if(skyWeights.x>0.) color+=skyWeights.x*texture2D(skyAtlas,vec2(p.x,0.6+0.4*h)).rgb;
    if(skyWeights.y>0.) color+=skyWeights.y*texture2D(skyAtlas,vec2(p.x,0.4+0.2*h)).rgb;
    if(skyWeights.z>0.) color+=skyWeights.z*texture2D(skyAtlas,vec2(p.x,0.4*h)).rgb;
    return color;
  }
`;

export function skyLighting(map: T.Texture, weights: T.Vector3) {
  return { skyAtlas: { value: map }, skyWeights: { value: weights } };
}

export function glazing(uniforms: ReturnType<typeof skyLighting>) {
  const mat = new T.MeshStandardMaterial({
    color: 0x88bdc9,
    roughness: 0.17,
    metalness: 0.16,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader =
      sampleSky +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        /* glsl */ `
    // Keep some of the flat facet normal. Reflections stay on an
    // individual pane, with a small step as the eye passes a mullion.
    vec3 faceNormal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
    vec3 n=normalize(mix(normal,faceNormal,.54));
    vec3 eye=normalize(vViewPosition);
    vec3 ray=inverseTransformDirection(reflect(-eye,n),viewMatrix);
    vec2 skyCoord=vec2(atan(ray.z,-ray.x+.000001)*.15915494,.5+.95492966*asin(clamp(ray.y,-1.,1.)));
    vec3 sheen=skyColor(skyCoord);
    float horizon=smoothstep(-.23,.13,ray.y);
    float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),4.);
    vec3 bounce=vec3(.31,.245,.177)*skyWeights.x+vec3(.25,.104,.043)*skyWeights.y+vec3(.012,.025,.067)*skyWeights.z;
    vec3 reflection=mix(bounce,sheen,.19+.81*horizon);
    vec3 sunWard=normalize(vec3(-16.,24.,-9.));
    float sun=pow(max(0.,dot(ray,sunWard)),270.);
    outgoingLight=mix(outgoingLight,reflection,.52+.41*fresnel);
    outgoingLight+=vec3(1.,.79,.49)*sun*2.3*(1.-skyWeights.z);
    diffuseColor.a=clamp(opacity*(.39+.39*horizon)+.52*fresnel+.34*sun,.065,.87);

    // Extra glazing bars lie on the hemispheres only, not the shopfront
    // or the cylindrical guard around the archive. Fade subpixel bars.
    vec3 globe=inverseTransformDirection(normal,viewMatrix);
    vec2 grid=vec2(atan(globe.z,globe.x+.00001)*5.092958,asin(clamp(globe.y,-1.,1.))*5.092958);
    vec2 width=clamp(fwidth(grid),vec2(.003),vec2(1.));
    vec2 dist=abs(fract(grid+.5)-.5);
    vec2 bar=(1.-smoothstep(vec2(.003),vec2(.011)+.71*width,dist))*min(vec2(1.),.034/width);
    float lead=max(bar.x,bar.y)*smoothstep(.006,.06,globe.y)*(1.-smoothstep(.96,1.,globe.y));
    outgoingLight=mix(outgoingLight,vec3(.074,.046,.032)+.095*reflection,lead);
    diffuseColor.a=mix(diffuseColor.a,.92,lead);
    #include <opaque_fragment>
   `,
      );
  };
  return mat;
}

// Convex crown glass over a deep aperture. The sky glint follows the
// lens normal while the iris sits behind the glass in optical coordinates.
export function objective(uniforms: ReturnType<typeof skyLighting>) {
  const g = new T.SphereGeometry(0.47, 32, 6, 0, 2 * Math.PI, 0, Math.PI / 2);
  g.scale(1, 0.142, 1);
  // The plaza bake rewrites position into world coordinates, not UVs.
  const { uv, position } = g.attributes;
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, position.getX(i) / 0.47, position.getZ(i) / 0.47);
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
   varying vec3 incident,axis;
   varying vec2 aperture;
   void main(){
     vec3 p=(modelMatrix*vec4(position,1.)).xyz;
     incident=p-cameraPosition;
     axis=mat3(modelMatrix)*normal;
     aperture=uv;
     gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
    fragmentShader:
      sampleSky +
      /* glsl */ `
   varying vec3 incident,axis;
   varying vec2 aperture;
   void main(){
     vec3 ray=reflect(normalize(incident),normalize(axis));
     vec2 p=vec2(atan(ray.z,-ray.x+.00001)*.15915494,.5+.95492966*asin(clamp(ray.y,-1.,1.)));
     float r=length(aperture);
     float rim=smoothstep(.39,.94,r);
     vec3 coat=mix(vec3(.028,.071,.174),vec3(.018,.492,.57),rim);
     vec3 color=vec3(.006,.01,.019)+skyColor(p)*coat*(.21+rim);
     float ripple=.5+.5*cos(124.*r);
     float grooves=ripple*(1.-smoothstep(.015,.061,fwidth(r)));
     color+=vec3(.105,.073,.048)*smoothstep(.68,.96,r)*(.34+grooves);
     float glint=pow(max(0.,dot(ray,normalize(vec3(-16.,24.,-9.)))),116.);
     color+=vec3(1.,.86,.61)*glint*(1.-skyWeights.z);
     color+=vec3(.035,.135,.166)*smoothstep(.29,.32,r)*(1.-smoothstep(.32,.36,r));
     gl_FragColor=vec4(color,1.);
     #include <colorspace_fragment>
   }`,
  });
  return new T.Mesh(g, material);
}
