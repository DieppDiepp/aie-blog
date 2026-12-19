import * as T from "three";
import type { Position } from "./movement";

export const figure = 1,
  shadow = 2;

// A guide stepping out of the frame can still cast a shadow into it.
// Project the upright cylinder and the floor footprint onto each lens
// plane separately. The projected radii are common to all seven walkers.
export function crewLens(slope: T.Vector2) {
  const frustum = new T.Frustum(),
    projection = new T.Matrix4();
  const previous = new T.Matrix4().multiplyScalar(0);
  const bodyLimit = new Float64Array(6),
    shadowLimit = new Float64Array(6);
  function update(camera: T.Camera) {
    projection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    if (projection.equals(previous)) return;
    previous.copy(projection);
    frustum.setFromProjectionMatrix(projection);
    for (let i = 0; i < 6; i++) {
      const { normal: n, constant } = frustum.planes[i];
      const horizontal = Math.sqrt(n.x * n.x + n.z * n.z);
      // Largest shoe sweep is 0.60 m. Include the hat, hair and sole.
      bodyLimit[i] =
        -constant - n.y * (n.y > 0 ? 2.06 : -0.08) - horizontal * 0.66;
      // At ground level the cast is a capsule from the shoes to the
      // projected crown. Include the toe offset and soft penumbra.
      const cast = n.x * slope.x + n.z * slope.y;
      shadowLimit[i] =
        -constant + 0.064 * n.y - Math.max(0, cast * 2.1) - horizontal * 0.81;
    }
  }
  function layers(actor: Position) {
    let mask = figure | shadow;
    for (let i = 0; i < 6 && mask; i++) {
      const n = frustum.planes[i].normal;
      const base = n.x * actor.x + n.z * actor.z;
      if (base < bodyLimit[i]) mask &= ~figure;
      if (base < shadowLimit[i]) mask &= ~shadow;
    }
    return mask;
  }
  return { update, layers };
}

// Test the corridor from the lens to the player's silhouette, not the
// screen centre. This also works with an off-axis camera and a short boom.
export function crewVisibility(
  lens: T.Vector3,
  actor: Position,
  player?: T.Vector3,
) {
  const ax = actor.x - lens.x,
    az = actor.z - lens.z;
  const near = T.MathUtils.smoothstep(
    Math.hypot(ax, az, Math.max(0, lens.y - 1.98)),
    0.83,
    1.36,
  );
  if (!player || !near) return near;
  const x = player.x - lens.x,
    z = player.z - lens.z;
  const length = x * x + z * z;
  if (length < 0.12) return near;
  const t = (ax * x + az * z) / length;
  if (t <= 0 || t >= 1) return near;
  // A person below a high camera, or below the feet in mid jump,
  // shouldn't disappear. Allow for shoulders and carried books.
  const low = lens.y + (player.y + 0.28 - lens.y) * t;
  const clearance = Math.hypot(ax - t * x, az - t * z, Math.max(0, low - 1.92));
  const radius = 0.34 + 0.29 * t;
  const side = T.MathUtils.smoothstep(clearance, radius, radius + 0.38);
  const behind = T.MathUtils.smoothstep((1 - t) * Math.sqrt(length), 0, 0.52);
  return near * (1 - (1 - side) * behind);
}

// Screen-door coverage is shared by all parts of an actor. Keeping their
// opaque depth writes avoids sorting independently instanced head and clothing.
export function fadeCrew(m: T.Material, shadow: boolean) {
  const compile = m.onBeforeCompile;
  const key = m.customProgramCacheKey() + "/crowd-fade";
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.vertexShader =
      "attribute float crewAlpha; varying float coverage;\n" +
      shader.vertexShader.replace(
        /void main\s*\(\s*\)\s*\{/,
        "void main(){coverage=crewAlpha;",
      );
    shader.fragmentShader =
      "varying float coverage;\n" +
      (shadow
        ? shader.fragmentShader.replace(
            "#include <colorspace_fragment>",
            "gl_FragColor.a*=coverage;\n#include <colorspace_fragment>",
          )
        : shader.fragmentShader.replace(
            "#include <clipping_planes_fragment>",
            `
       #include <clipping_planes_fragment>
       if(coverage<1.){
         float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
         if(threshold>=coverage)discard;
       }`,
          ));
  };
}
