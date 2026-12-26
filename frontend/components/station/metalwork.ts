import * as T from "three";
import { bake, drum, part } from "./parts";

const toolGrain = /* glsl */ `
      vec3 cell = fract(floor(mill * vec3(185., 950., 430.)) * .1031);
      cell += dot(cell,cell.yzx + 33.33);
      float grain = fract((cell.x+cell.y)*cell.z) - .5;
      // Suppress subpixel grain as the camera pulls away.
      grain /= 1. + 280. * length(fwidth(mill));
      diffuseColor.rgb *= 1. + grain * .105;
      roughnessFactor = max(.16,surface.y + grain * .095);`;
const stripLights = /* glsl */ `
      vec3 refl = reflect(-normalize(vViewPosition),normal);
      float bevel = smoothstep(.04,.55,abs(normal.x)+abs(normal.y));
      vec2 stripe = abs(vec2(refl.x + .43 + refl.y*.28,refl.y-.35+refl.x*.22));
      vec2 band = 1. - smoothstep(vec2(.014),vec2(.04+surface.y*.4),stripe);
      vec3 stripLight = vec3(1.,.54,.23)*band.x + vec3(.78,.89,1.)*band.y;
      outgoingLight += stripLight * mix(vec3(.085),diffuseColor.rgb,surface.x) * (1.6+bevel);
      outgoingLight += diffuseColor.rgb * (.09 + .15*max(normal.y,0.));`;

// The desk, distant book and working lift enter the same window in
// succession. Specialise by uniform so approaching the binding doesn't
// demand two more PBR programs. Only welded parts carry a finish stream.
// Ordinary paint ignores that attribute in the fragment shader.
export function studioSurface(
  material: T.MeshStandardMaterial,
  lift = new T.Uniform(-1),
) {
  material.vertexColors = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lecternLift = lift;
    shader.vertexShader =
      "attribute vec3 finish; varying vec3 surface; varying vec3 mill;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nsurface = finish; mill = position;",
      );
    shader.fragmentShader =
      "uniform float lecternLift; varying vec3 surface; varying vec3 mill;\n" +
      shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          if (lecternLift >= 0.) {${toolGrain}
          }`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
          if (lecternLift >= 0.) metalnessFactor = surface.x;`,
        )
        .replace(
          "#include <opaque_fragment>",
          `if (lecternLift >= 0.) {${stripLights}
            // Only the stationary plate receives the book's shadow.
            // The ink pen and the front inlay sit outside its footprint.
            if (surface.z > 0.) {
              vec2 d = abs(mill.xz) - vec2(.176, .103);
              float penumbra = smoothstep(.0, .056, length(max(d, 0.)));
              outgoingLight *= mix(.57, 1., max(lecternLift, penumbra));
            }
          }
          #include <opaque_fragment>`,
        );
  };
}

// All pieces of a rigid link share a single draw. Keep the finish on the
// vertices so the bare steel, painted shell and lamps can share geometry.
const finishes = {
  void: [0x111621, 0.14, 0.65],
  carbon: [0x394251, 0.81, 0.37],
  iron: [0x88919a, 0.89, 0.29],
  chrome: [0xe1ebf4, 0.94, 0.18],
  copper: [0xe09a55, 0.88, 0.23],
  white: [0xecdcc3, 0.38, 0.37],
  red: [0xf15a13, 0.36, 0.27],
  fire: [0xffae45, 0, 0],
  lamp: [0xffe6a5, 0, 0],
};
type Finish = keyof typeof finishes;
export function alloy() {
  const clearance = new T.Vector3(0, 0, 1);
  const hingeShadow = new T.Vector4(),
    fingers = new T.Vector2();
  const stock = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 1,
  });
  // Use the plaza probe and lights. Two narrow reflection strips model
  // the local inspection lamps, which are absent from the outdoor probe.
  stock.onBeforeCompile = (shader) => {
    shader.uniforms.clearance = { value: clearance };
    shader.uniforms.hingeShadow = { value: hingeShadow };
    shader.uniforms.fingers = { value: fingers };
    shader.vertexShader =
      "attribute vec3 finish; varying vec3 surface; varying vec3 mill;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nsurface = finish; mill = position;",
      );
    shader.fragmentShader =
      `varying vec3 surface; varying vec3 mill;
      uniform vec3 clearance;
      uniform vec4 hingeShadow;
      uniform vec2 fingers;
      float linkDistance(vec2 point, vec2 start, vec2 end) {
        vec2 arm=end-start;
        return length(point-start-arm*clamp(dot(point-start,arm)/max(dot(arm,arm),.00001),0.,1.));
      }
      ` +
      shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>${toolGrain}`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          "float metalnessFactor = surface.x;",
        )
        .replace(
          "#include <opaque_fragment>",
          `${stripLights}
      // Project the two capsules onto the sliding panels. Their motion
      // is symmetric, so both sides use the same four joint coordinates.
      if(surface.z > .9){
        vec2 p = mill.xy + vec2(hingeShadow.z,.048);
        float d = min(linkDistance(p,vec2(.723,.003),hingeShadow.xy),linkDistance(p,hingeShadow.xy,fingers));
        float ao = smoothstep(.047,.245,d);
        outgoingLight *= mix(.24,.88,ao);
        outgoingLight += vec3(.18,.065,.009)*exp(-16.*abs(mill.x-.064));
      }
      // Project the pinion into the stationary frame before evaluating
      // the distance to the two translating lips.
      if(surface.z > .2 && surface.z < .8){
        float y = surface.z > .5 ? dot(mill.xy,clearance.yz) : mill.y;
        float gap = clearance.x + .02 - abs(y);
        float side = abs(mill.x);
        float shade = smoothstep(-.01,.09,gap);
        float exposure = smoothstep(.184,.235,side);
        float caseLight = mix(.32,.82,shade);
        outgoingLight *= mix(caseLight, .69, exposure);
      }
      if (surface.y == 0.) outgoingLight = diffuseColor.rgb * 1.65;
      #include <opaque_fragment>`,
        );
  };
  // The temporary swatches are never submitted to WebGL.
  type Swatch = {
    r: number;
    g: number;
    b: number;
    metal: number;
    rough: number;
  };
  const swatches = new Map<T.Material, Swatch>();
  const m = {} as Record<Finish, T.Material>;
  for (const key of Object.keys(finishes) as Finish[]) {
    const paint = (m[key] = new T.MeshBasicMaterial());
    const [hex, metal, rough] = finishes[key];
    const rgb = new T.Color(hex);
    // Match normalized attributes, retaining 16-bit linear dark tones.
    swatches.set(paint, {
      r: Math.round(rgb.r * 65535),
      g: Math.round(rgb.g * 65535),
      b: Math.round(rgb.b * 65535),
      metal: Math.round(metal * 255),
      rough: Math.round(rough * 255),
    });
  }
  const masks = { plain: 0, lectern: 32, housing: 85, pinion: 170, loader: 255 };
  function weld(body: T.Group, shadow: keyof typeof masks = "plain") {
    // All placements now share one material. bake preserves traversal
    // order within a batch, including mirrored copies of the same tool.
    const paints: Swatch[] = [];
    body.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      paints.push(swatches.get(o.material)!);
      o.material = stock;
    });
    bake(body, "painted", (out, sources) => {
      // Write once into the final streams. Never paint the source
      // geometry: the same casting can have several different finishes.
      const size = out.attributes.position.count * 3;
      const color = new Uint16Array(size);
      const finish = new Uint8Array(size);
      const mask = masks[shadow];
      let cursor = 0;
      for (let i = 0; i < sources.length; i++) {
        const { r, g, b, metal, rough } = paints[i];
        const end = cursor + sources[i].attributes.position.count * 3;
        for (; cursor < end; cursor += 3) {
          color[cursor] = r;
          color[cursor + 1] = g;
          color[cursor + 2] = b;
          finish[cursor] = metal;
          finish[cursor + 1] = rough;
          finish[cursor + 2] = mask;
        }
      }
      out.setAttribute("color", new T.BufferAttribute(color, 3, true));
      out.setAttribute("finish", new T.BufferAttribute(finish, 3, true));
    });
  }
  return { m, stock, weld, hingeShadow, fingers, clearance };
}
export type Metals = ReturnType<typeof alloy>["m"];

// A milled octagonal plate with a narrow chamfer to catch light as it turns.
export function shell(
  g: T.Group,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  cut = 0.023,
) {
  const a = w / 2,
    b = h / 2;
  const path = new T.Shape();
  path.moveTo(-a + cut, -b);
  path.lineTo(a - cut, -b);
  path.lineTo(a, -b + cut);
  path.lineTo(a, b - cut);
  path.lineTo(a - cut, b);
  path.lineTo(-a + cut, b);
  path.lineTo(-a, b - cut);
  path.lineTo(-a, -b + cut);
  path.closePath();
  const bevel = Math.min(0.008, d * 0.24);
  const geo = new T.ExtrudeGeometry(path, {
    depth: d - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  return part(g, geo, m, x, y, z - d * 0.5 + bevel);
}
export function cap(
  g: T.Group,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  d: number,
  n = 16,
) {
  if (r <= 0.014) part(g, new T.CircleGeometry(r, n), m, x, y, z + d / 2);
  else drum(g, m, x, y, z, r, d, n).rotation.x = Math.PI / 2;
}
export function hinge(
  g: T.Group,
  m: Metals,
  x: number,
  y: number,
  z: number,
  r: number,
) {
  cap(g, m.void, x, y, z, r, 1.05 * r);
  cap(g, m.chrome, x, y, z + 0.55 * r, r * 0.97, 0.13 * r);
  cap(g, m.red, x, y, z + 0.66 * r, r * 0.84, 0.17 * r);
  cap(g, m.void, x, y, z + 0.77 * r, r * 0.56, 0.08 * r);
  cap(g, m.iron, x, y, z + 0.85 * r, r * 0.47, 0.12 * r);
  cap(g, m.void, x, y, z + 0.94 * r, r * 0.27, 0.08 * r, 6);
  for (let j = 0; j < 6; j++) {
    const a = (j * Math.PI) / 3;
    cap(
      g,
      m.carbon,
      x + 0.711 * r * Math.cos(a),
      y + 0.711 * r * Math.sin(a),
      z + 0.76 * r,
      r * 0.075,
      0.04 * r,
      6,
    );
  }
}

export type Weld = ReturnType<typeof alloy>["weld"];
