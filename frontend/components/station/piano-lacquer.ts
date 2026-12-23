import type * as T from "three";
import { deckY } from "./deck-bounds";
import { piano } from "./piano-place";
import { sampleSky, type skyLighting } from "./glazing";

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
    shader.fragmentShader = sampleSky + shader.fragmentShader.replace(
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
      if(skyWeights.x<1.){
        vec3 site=cameraPosition-vViewPosition*mat3(viewMatrix);
        vec3 lamp=vec3(${piano.x},${(deckY+1.38).toFixed(3)},${(piano.z+.22).toFixed(3)})-site;
        float fall=1./(.55+dot(lamp,lamp));
        float gold=max(0.,dot(ray,vec3(-.68,.47,.56)));
        gold*=gold;
        gold*=gold;
        float warm=(.032*skyWeights.y+.21*night)*(.47+.57*fall+.87*gold+rim*.26);
        outgoingLight+=diffuseColor.rgb*vec3(1.,.85,.64)*warm*(1.-black);
        outgoingLight+=vec3(.017,.011,.013)*fall*black*night*(.37+rim);
      }
      #include <opaque_fragment>
    `,
    );
  };
}
