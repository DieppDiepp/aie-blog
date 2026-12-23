import type * as T from "three";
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
      vec3 ray=reflect(-eye,normal)*mat3(viewMatrix);
      float black=1.-smoothstep(.027,.143,diffuseColor.r);
      float night=skyWeights.z;
      float rim=edge*edge;
      vec3 afterglow=vec3(.065,.039,.022)*skyWeights.x
                     +vec3(.15,.054,.02)*skyWeights.y+vec3(.025,.045,.097)*night;
      vec3 clouds=skyColor(skyProjection(ray));
      if(black>0.){
        float skyFade=smoothstep(-.18,.09,ray.y);
        vec3 horizon=mix(afterglow,clouds,skyFade);
        float band=1.-smoothstep(.025,.13,abs(ray.y+.07));
        float lights=band*smoothstep(.54,.92,cos(36.*ray.x+19.*ray.z));
        vec3 sheen=horizon*(.062+.17*rim)+afterglow*(.13+.21*rim);
        sheen+=vec3(.31,.14,.037)*lights*(.08+.32*night);
        outgoingLight+=black*sheen;
      }
      // Warm spill from the dial on the gilded hardware remains visible
      // when the night probe falls below a tenth of its day intensity.
      outgoingLight+=diffuseColor.rgb*vec3(1.,.81,.59)*
                     (.025*skyWeights.y+.22*night)*(1.-black);
      #include <opaque_fragment>
    `,
    );
  };
}
