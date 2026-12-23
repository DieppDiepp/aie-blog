import * as T from "three";
import { palmLeaflet, palmSpan } from "./palm-leaf";
import { stationProbe } from "./probe-sampling";
import { deckRadius, deckY } from "./deck-bounds";

// Oblique orthographic projection. A point on the deck and any point
// along its sun ray share the same texel. Leave a margin around the rim.
export const span = deckRadius * 2 + 3;
export const planeY = deckY;
const top = 19,
  depth = 21;
export function sunSlope(light: T.Vector3) {
  return new T.Vector2(-light.x / light.y, -light.z / light.y);
}

const project = `
uniform vec2 shadowSlope;
vec3 projectPlaza(vec3 point){
  vec2 ground=point.xz+(point.y+${(-planeY).toFixed(3)})*shadowSlope;
  return vec3(ground/${span.toFixed(1)}+.5,(${top.toFixed(1)}-point.y)/${depth.toFixed(1)});
}`;

export { project as sunProjection };

// Render every static batch once, before the walking camera clips the
// draw ranges. A single material ignores Three's groups and reuses the
// packed vertex and index buffers. No copies of geometry, no readback.
type ForestShade = {
  leaf: T.Texture;
  needles: T.Texture;
  cast: (material: T.ShaderMaterial) => T.InstancedMesh[];
};
export function sunPass(
  land: T.Group,
  floor: T.Material,
  slope: T.Vector2,
  trees?: ForestShade,
  fixtures: readonly T.Mesh[] = [],
) {
  const scene = new T.Scene();
  const restore: Array<() => void> = [];
  const passes = new Map<T.Texture | null, T.ShaderMaterial>();
  for (const mesh of [...land.children, ...fixtures]) {
    if (!(mesh instanceof T.Mesh)) continue;
    const paint = Array.isArray(mesh.material)
      ? mesh.material[0]
      : mesh.material;
    const cut =
      paint.alphaTest > 0 && paint.map ? (paint.map as T.Texture) : null;
    if (
      paint === floor ||
      paint.transparent ||
      (!cut &&
        !(paint instanceof T.MeshStandardMaterial) &&
        mesh.geometry.userData.shadowStart === undefined)
    )
      continue;
    let pass = passes.get(cut);
    if (!pass) {
      pass = new T.ShaderMaterial({
        uniforms: { shadowSlope: { value: slope }, leaf: { value: cut } },
        side: T.DoubleSide,
        colorWrite: false,
        vertexShader:
          project +
          `
       varying vec2 maskUv;
       void main(){
         maskUv=uv;
         vec3 p=(modelMatrix*vec4(position,1.)).xyz;
         gl_Position=vec4(2.*projectPlaza(p)-1.,1.);
       }`,
        fragmentShader: `
       varying vec2 maskUv;
       uniform sampler2D leaf;
       void main(){
         // The terrace batch shares this fern sheet with the grove.
         // Its sockets, arches and boughs use u=0 to cast solid shadows.
         ${cut ? "if(maskUv.x>0. && texture2D(leaf,maskUv).a<.60)discard;" : ""}
         gl_FragColor=vec4(0.);
       }`,
      });
      passes.set(cut, pass);
    }
    // Context restoration can rebuild the shadow map with the camera
    // looking away. Cast the full tree, then restore the walking view.
    const geometry = mesh.geometry;
    if (geometry.userData.shadowCount) {
      const { start, count } = geometry.drawRange;
      restore.push(() => geometry.setDrawRange(start, count));
      geometry.setDrawRange(
        geometry.userData.shadowStart ?? 0,
        geometry.userData.shadowCount,
      );
    }
    const proxy = new T.Mesh(mesh.geometry, pass);
    proxy.matrixAutoUpdate = false;
    // A free-standing fixture can be under a rotated group. The first
    // bake runs before the scene update, and a restored context may
    // find the proxy hidden behind its close-up version.
    if (mesh.parent === land) proxy.matrix.copy(mesh.matrix);
    else {
      mesh.updateWorldMatrix(true, false);
      proxy.matrix.copy(mesh.matrixWorld);
    }
    proxy.frustumCulled = false;
    scene.add(proxy);
  }
  // The same once-per-station pass also projects the 312 island trees.
  // Crowns and sprays cast the same leaf cutouts they show the lens.
  // Both palm whorls carry actual leaflet coordinates at shadow LOD.
  const canopy =
    trees &&
    new T.ShaderMaterial({
      uniforms: {
        shadowSlope: { value: slope },
        leaf: { value: trees.leaf },
        needles: { value: trees.needles },
      },
      side: T.DoubleSide,
      colorWrite: false,
      vertexShader:
        project +
        `
      attribute vec3 twig;
      ${palmSpan}
      varying vec4 sprig;
      void main(){
        vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
        vec3 at=projectPlaza(p);
        vec2 uv=twig.xy/255.;
        sprig=vec4(uv,twig.z==10.?1.:twig.z,palmSpan(uv.x));
        gl_Position=vec4(2.*at-1.,1.);
      }`,
      fragmentShader: `
      uniform sampler2D leaf, needles;
      ${palmLeaflet}
      varying vec4 sprig;
      void main(){
        if(sprig.z>5.5){
          if(texture2D(needles,sprig.xy).a<.31)discard;
        }else if(sprig.z>3.5){
          if(palmLeaflet(sprig.xy,sprig.w).x<0.)discard;
        }else if(sprig.z>1.5){
          if(texture2D(leaf,sprig.xy).a<.31)discard;
        }
        gl_FragColor=vec4(0.);
      }`,
    });
  const proxies = canopy ? trees!.cast(canopy) : [];
  for (const item of proxies) scene.add(item);
  return {
    scene,
    release() {
      for (const reset of restore) reset();
      for (const item of proxies) item.dispose();
      canopy?.dispose();
      for (const m of passes.values()) m.dispose();
      scene.clear();
    },
  };
}

type Receiver = "ground" | "wall" | "person" | "leaf" | "pool" | "coat";
export function plazaSun(
  renderer: T.WebGLRenderer,
  land: T.Group,
  floor: T.Material,
  light: T.Vector3,
  coarse: boolean,
  trees?: ForestShade,
) {
  // Only reuse MSAA when the context actually granted it. The depth-only
  // shadow pass has its own cutout shader and stays single-sampled.
  const coverage = !!renderer.getContextAttributes?.()?.antialias;
  const size = coarse ? 1024 : 2048;
  const slope = sunSlope(light);
  const shadow = new T.DepthTexture(size, size, T.UnsignedShortType);
  shadow.minFilter = shadow.magFilter = T.LinearFilter;
  shadow.compareFunction = T.LessEqualCompare;
  const buffer = new T.WebGLRenderTarget(size, size, {
    format: T.RedFormat,
    depthTexture: shadow,
    stencilBuffer: false,
  });
  // Defer until a visible frame. A strict-mode mount can be disposed
  // without ever drawing and must not upload the full plaza twice.
  const fixtures = new Set<T.Mesh>();
  let ready = false;
  function prepare() {
    if (ready) return;
    const pass = sunPass(land, floor, slope, trees, [...fixtures]);
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(buffer);
      renderer.render(pass.scene, new T.Camera());
      ready = true;
    } finally {
      renderer.setRenderTarget(previous);
      pass.release();
    }
  }
  floor.addEventListener("dispose", () => buffer.dispose());
  const strength = new T.Uniform(1);
  const bound = new WeakSet<T.Material>();
  function receive(
    material: T.Material,
    kind: Receiver,
    mask = kind === "coat" ? "surface.w<3.5" : "",
  ) {
    if (bound.has(material)) return;
    bound.add(material);
    const original = material.onBeforeCompile;
    if (kind === "leaf") material.alphaToCoverage = coverage;
    // Keep the wide four-tap penumbra on the plaza floor. The inlay
    // batch covers the narrow bridge rail shadows and needs the single
    // hardware-filtered comparison to keep the fine line under the sill.
    const soft = kind === "ground" && material === floor && !coarse;
    const cache = material.customProgramCacheKey() + "/sun/" + kind + size + mask;
    material.customProgramCacheKey = () => cache;
    const direct = kind === "pool" || kind === "coat";
    const opacity = {
      ground: 1,
      wall: 0.87,
      leaf: 0.84,
      person: 0.7,
      pool: 0.91,
      coat: 0.7,
    }[kind];
    const bias =
      (kind === "wall" ? 0.134 : kind === "leaf" ? 0.19 : 0.047) *
      (coarse ? 1.6 : 1);
    material.onBeforeCompile = function (shader, renderer) {
      original.call(this, shader, renderer);
      if (material instanceof T.MeshStandardMaterial)
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <envmap_physical_pars_fragment>",
          stationProbe,
        );
      // Centre subpixel coverage on the original cut. Three's one-sided
      // ramp would thin out fine leaves as their mip level changes.
      if (kind === "leaf" && coverage)
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <alphatest_fragment>",
          `
        float leafWidth=clamp(.5*fwidth(diffuseColor.a),.04,.28);
        diffuseColor.a=smoothstep(alphaTest-leafWidth,alphaTest+leafWidth,diffuseColor.a);
        if(diffuseColor.a<=0.)discard;
        `,
        );
      shader.uniforms.shadowSlope = { value: slope };
      shader.uniforms.plazaDepth = { value: shadow };
      shader.uniforms.sunStrength = strength;
      const vert = "varying vec3 plazaCoord;\n" + project + "\n";
      // Reconstruct world coordinates after skin, instance, packing and
      // wind transforms using the view-space position already in scope.
      if (!direct)
        shader.vertexShader =
          vert +
          shader.vertexShader.replace(
            "#include <logdepthbuf_vertex>",
            `
       #include <logdepthbuf_vertex>
       plazaCoord=projectPlaza(cameraPosition + mvPosition.xyz*mat3(viewMatrix));
    `,
          );
      else
        shader.vertexShader =
          vert +
          shader.vertexShader.replace(
            /gl_Position\s*=/,
            "plazaCoord=projectPlaza(" +
              (kind === "pool"
                ? "vWorld"
                : "cameraPosition + v.xyz*mat3(viewMatrix)") +
              ");\ngl_Position=",
          );
      // The guide shares the traveller's draw. Its LED screen and
      // exhaust emit their own light (flat finishes 4 and 5 in coat.ts).
      const receiver = mask ? `if(${mask})` : "";
      const target = direct ? "gl_FragColor.rgb" : "outgoingLight";
      const anchor = direct
        ? "#include <tonemapping_fragment>"
        : "#include <opaque_fragment>";
      shader.fragmentShader =
        `
      uniform highp sampler2DShadow plazaDepth;
      uniform float sunStrength;
      varying vec3 plazaCoord;
      float plazaLight(){
        vec3 at=plazaCoord;
        at.z-=${(bias / depth).toFixed(6)};
        float border=max(abs(at.x-.5),abs(at.y-.5));
        ${kind === "wall" ? "if(border>=.5)return 0.;" : ""}
        // Linear sampling compares four neighbours in hardware. A second
        // level of filtering is reserved for the large desktop ground.
        ${
          soft
            ? `vec2 delta=vec2(.91,.41)/${size.toFixed(1)};
        float fraction=.25*(
           texture(plazaDepth,at+vec3(delta,0.))+
           texture(plazaDepth,at-vec3(delta,0.))+
           texture(plazaDepth,at+vec3(-delta.y,delta.x,0.))+
           texture(plazaDepth,at+vec3(delta.y,-delta.x,0.)));`
            : "float fraction=texture(plazaDepth,at);"
        }
        return (1.-fraction)*(1.-smoothstep(.47,.5,border));
      }
    ` + shader.fragmentShader;
      if (kind === "wall" && material instanceof T.MeshStandardMaterial) {
        // The first directional light is the sun. Its depth map cannot
        // occlude the sky, the fill or the lamp inside the well. Applying
        // it to the final colour printed stair steps across backlit fins.
        // The room lamp may already have expanded the same Three chunk.
        const directional =
          "getDirectionalLightInfo( directionalLight, directLight );";
        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <lights_fragment_begin>",
            T.ShaderChunk.lights_fragment_begin,
          )
          .replace(
            directional,
            `${directional}
          #if UNROLLED_LOOP_INDEX == 0
            if(dot(geometryNormal,directLight.direction)>0.){
              directLight.color*=1.-${opacity.toFixed(2)}*sunStrength*plazaLight();
            }
          #endif
          `,
          );
        return;
      }
      shader.fragmentShader = shader.fragmentShader.replace(
        anchor,
        `
      ${receiver}{
        float blocked=plazaLight()*sunStrength*${opacity.toFixed(2)};
        ${target}*=1.-vec3(.70,.61,.44)*blocked;
      }
      ${anchor}
    `,
      );
    };
  }
  for (const mesh of land.children) {
    if (!(mesh instanceof T.Mesh)) continue;
    const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (m === floor) receive(m, "ground");
    else if (
      !m.transparent &&
      (m instanceof T.MeshStandardMaterial ||
        mesh.geometry.userData.shadowStart !== undefined)
    )
      receive(m, "wall");
    else if (m.alphaTest > 0 && m.map) receive(m, "leaf");
  }
  return {
    receive,
    // Only the fixed casework belongs in the cached depth pass. Moving
    // keys and chessmen have separate lighting, and never invalidate it.
    castStatic(mesh: T.Mesh) {
      if (fixtures.has(mesh)) return;
      fixtures.add(mesh);
      ready = false;
    },
    strength,
    slope,
    shadeMap: shadow,
    prepare,
    invalidate() {
      ready = false;
    },
    illuminate(dusk: number, night: number) {
      strength.value = 1 - 0.11 * dusk - 0.93 * night;
    },
  };
}
