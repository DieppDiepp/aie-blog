import * as T from "three";
import { surfaceNormals } from "./float-xyz";
import { bridges } from "./archipelago";
import { islandRelief } from "./terrain";
import { finishes } from "./island-paving";
import { deckY } from "./deck-bounds";
import { scatter } from "./scatter";

const colors = {
  desk: [0x96b761, 0x49753b, 0xb88674, 0x5b4141],
  lab: [0xe3aa5b, 0xa06434, 0xd88c53, 0x75392c],
  plaza: [0xb4b64a, 0x707e37, 0xc69862, 0x60473e],
  sky: [0x80b4a6, 0x386771, 0xc9deea, 0x556684],
};

// The two middle rows roll back from the path into the planted shoulder.
// The last row sinks just through the ivory ledge. The shell and its drive
// close the underside, with no long rock triangles cutting across the vents.
export function floatingCrags(land: T.Group, stone: T.DataTexture) {
  const random = scatter(11729);
  const xyz: number[] = [],
    tints: number[] = [],
    indices: number[] = [];
  const layers = 4;
  for (const bridge of bridges) {
    const { site } = bridge;
    const palette = colors[site.id].map((t) => new T.Color(t));
    // Start in the same soil as the painted edge. The pale mineral
    // colours only appear as the ridge rises above the path.
    const { moss, bed } = finishes[site.id];
    const soil = new T.Color(moss).lerp(new T.Color(bed), 0.1);
    const columns = islandRelief(bridge).profile;
    const first = xyz.length / 3;
    const phase = random() * 6;
    for (let i = 0; i < columns.length; i++) {
      const p = columns[i].at(-1)!;
      const dx = p.x - site.x,
        dz = p.z - site.z;
      const d = Math.hypot(dx, dz);
      const a = (i * 2 * Math.PI) / (columns.length - 1);
      const strength = Math.min(1, i * 0.4, (columns.length - 1 - i) * 0.4);
      const ridge =
        0.49 +
        0.24 * Math.sin(a * 6 + phase) +
        0.18 * Math.cos(a * 13 + phase) +
        0.18 * (random() - 0.5);
      const width = strength * (1.2 + 0.75 * ridge);
      const rise = strength * (0.24 + 0.94 * ridge * ridge);
      const brightness = 0.71 + random() * 0.33;
      function layer(y: number, w: number, tint: T.Color, light = 1) {
        const intensity = 255 * brightness * light;
        tints.push(
          Math.min(255, tint.r * intensity),
          Math.min(255, tint.g * intensity),
          Math.min(255, tint.b * intensity),
        );
        xyz.push(p.x + dx * (w / d), y, p.z + dz * (w / d));
      }
      layer(deckY, 0, soil, 1.24);
      layer(deckY - 0.05 + rise, width * (0.34 + 0.31 * random()), palette[0]);
      layer(deckY - 0.21 + rise * 0.83, width, palette[ridge < 0.56 ? 1 : 2]);
      layer(-0.81, width * (0.79 + 0.2 * random()), palette[3], 0.62);
      const left = first + i * layers,
        right = first + ((i + 1) % columns.length) * layers;
      for (let k = 0; k < layers - 1; k++) {
        const l = left + k,
          r = right + k;
        indices.push(l, r, l + 1, l + 1, r, r + 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new T.Uint8BufferAttribute(tints, 3, true));
  geometry.setIndex(indices);
  surfaceNormals(geometry);
  // Meet the flat walking ring with the same lighting normal.
  const normals = geometry.getAttribute("normal");
  for (let i = 0; i < normals.count; i += layers) normals.setXYZ(i, 0, 1, 0);
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.89,
  });
  material.name = "Floating crags";
  // The narrow opening lens sees the court but not the distant cliff faces.
  material.userData.deferUntilVisible = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.strata = { value: stone };
    shader.vertexShader =
      "varying vec3 bank;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nbank=(modelMatrix*vec4(position,1.)).xyz;",
      );
    shader.fragmentShader =
      "uniform sampler2D strata; varying vec3 bank;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          // A shallow projection keeps the aggregate visible on slopes
          // where a larger vertical offset cancels the radial UV change.
          vec2 rockUV=bank.xz*.35+bank.y*vec2(.037,.081);
          vec4 rock=texture2D(strata,rockUV);
          float h=bank.y+.16*rock.r+dot(bank.xz,vec2(.047,-.019));
          float f=1.-smoothstep(.04,.23,fwidth(h));
          float strataLine=smoothstep(.63,.96,sin(24.*h))*f;
          float fleck=smoothstep(.57,.89,rock.r+.22*(rock.a-.53));
          diffuseColor.rgb*=.67+.59*fleck+.33*(rock.r-.52)-.17*strataLine;
          `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          vec2 slope=(rock.gb-vec2(128./255.))*.48;
          vec3 chip=mat3(viewMatrix)*vec3(slope.x,dot(slope,vec2(.69,2.)),slope.y);
          normal=normalize(normal-(chip-normal*dot(chip,normal)));
          `,
        );
  };
  land.add(new T.Mesh(geometry, material));
}
