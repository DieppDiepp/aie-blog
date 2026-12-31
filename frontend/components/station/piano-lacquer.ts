import type * as T from "three";
import { deckY } from "./deck-bounds";
import { piano } from "./piano-place";
import { legs, seatZ } from "./piano-case";
import { sampleSky, type skyLighting } from "./glazing";

// Keep contact with the wheels and bench and the enamel reflection
// identical across the single-draw case and the playable instrument.
export const recitalEnamel = /* glsl */ `
  float brassLine(float offset,float width,float pixel){
    float edge=width+.5*pixel;
    return clamp((edge-abs(offset))/pixel,0.,min(1.,2.*width/pixel));
  }
  vec3 pianoEnamel(vec2 p,float r,vec3 view){
    float rim=1.-clamp(view.y,0.,1.);
    vec3 tint=vec3(.047,.092,.181)*skyWeights.x+vec3(.115,.047,.067)*skyWeights.y+
              vec3(.008,.024,.067)*skyWeights.z;
    // Soft pools under the casters and the bench remain when the sun sets.
    vec2 wheel=vec2(abs(p.x),p.y)-vec2(${legs[0][0]},${legs[0][1]});
    vec2 tail=p-vec2(${legs[2][0]},${legs[2][1]});
    vec2 foot=abs(vec2(p.x,p.y-(${seatZ})))-vec2(.265,.118);
    float gap=min(dot(foot,foot),min(dot(wheel,wheel),dot(tail,tail)));
    float uncovered=smoothstep(.38,1.56,r);
    float sheen=max(0.,dot(view,vec3(.77,.36,-.52)));
    sheen*=sheen;
    sheen*=sheen;
    vec3 enamel=tint*(.37+.7*uncovered+.84*rim*rim)+
                vec3(.26,.32,.42)*sheen*sheen*uncovered*(1.-.8*skyWeights.z);
    enamel*=.24+.76*smoothstep(0.,.038,gap);
    return enamel;
  }
`;

// A folded brass scale. Filter the two rings in metres, before the
// station's tone map. The near material adds the individual note lamps.
const distantTrim = /* glsl */ `
      vec3 localPiano=site-vec3(${piano.x},${deckY},${piano.z});
      float radius=length(localPiano.xz);
      float pixel=max(.001,fwidth(radius));
      float vertical=max(.001,fwidth(localPiano.y));
      vec3 brass=mix(vec3(.86,.49,.17),vec3(.45,.22,.061),night);
      if(localPiano.y<.012){
        vec3 enamel=pianoEnamel(localPiano.xz,radius,eye*mat3(viewMatrix));
        float ring=brassLine(radius-1.715,.012,pixel)+brassLine(radius-1.465,.007,pixel);
        if(radius>1.35){
          float turn=atan(localPiano.z,localPiano.x==0.?.00001:localPiano.x)*1.909859317;
          float arc=.82*abs(turn-floor(turn+.5));
          ring+=brassLine(radius-1.55,.06,pixel)*(1.-smoothstep(.0,.084,arc));
        }
        outgoingLight=mix(enamel,brass,clamp(ring,0.,1.));
      }else if(black>0. && localPiano.y<.85){
        float band=brassLine(localPiano.y-.704,.009,vertical);
        if(localPiano.z<-.88)band+=brassLine(localPiano.y-.43,.007,vertical);
        outgoingLight=mix(outgoingLight,brass,.77*min(1.,band));
      }
`;

// The black lid sees the moving sky above the ship. Use the same horizon
// as the glass roofs, fading down to diffuse bounce below the guard rail.
// Keep the shared BRDF for the strings, gold cast plate and brass feet.
export function pianoLacquer(
  material: T.MeshStandardMaterial,
  sky: ReturnType<typeof skyLighting>,
) {
  material.customProgramCacheKey = () => "Recital lacquer";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.skyAtlas = sky.skyAtlas;
    shader.uniforms.skyWeights = sky.skyWeights;
    const trim = material.flatShading;
    const lighting = sampleSky + (trim ? recitalEnamel : "");
    shader.fragmentShader = lighting + shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      /* glsl */ `
      vec3 eye=normalize(vViewPosition);
      float edge=1.-clamp(dot(normal,eye),0.,1.);
      float rim=edge*edge;
      vec3 ray=reflect(-eye,normal)*mat3(viewMatrix);
      float black=1.-smoothstep(.027,.143,diffuseColor.r);
      float night=skyWeights.z;
      if(black>0.){
        vec3 afterglow=vec3(.065,.039,.022)*skyWeights.x
                      +vec3(.15,.054,.02)*skyWeights.y+vec3(.025,.045,.097)*night;
        vec3 horizon=afterglow;
        if(ray.y>-.18){
          float skyFade=smoothstep(-.18,.09,ray.y);
          horizon=mix(afterglow,skyColor(skyProjection(ray)),skyFade);
        }
        float band=1.-smoothstep(.025,.13,abs(ray.y+.07));
        float lights=band*smoothstep(.54,.92,cos(36.*ray.x+19.*ray.z));
        vec3 sheen=horizon*(.062+.17*rim)+afterglow*(.13+.21*rim);
        sheen+=vec3(.31,.14,.037)*lights*(.08+.32*night);
        outgoingLight+=black*sheen;
      }
      // A soft amber source above the strings. The lift decays at the
      // bench and feet. Catch the evening light across the rounded brass.
      vec3 site=cameraPosition-vViewPosition*mat3(viewMatrix);
      if(skyWeights.x<1.){
        vec3 lamp=vec3(${piano.x},${(deckY+1.38).toFixed(3)},${(piano.z+.22).toFixed(3)})-site;
        float fall=1./(.55+dot(lamp,lamp));
        float gold=max(0.,dot(ray,vec3(-.68,.47,.56)));
        gold*=gold;
        gold*=gold;
        float warm=(.032*skyWeights.y+.21*night)*(.47+.57*fall+.87*gold+rim*.26);
        outgoingLight+=diffuseColor.rgb*vec3(1.,.85,.64)*warm*(1.-black);
        outgoingLight+=vec3(.017,.011,.013)*fall*black*night*(.37+rim);
      }
      ${trim ? distantTrim : ""}
      #include <opaque_fragment>
    `,
    );
  };
}
