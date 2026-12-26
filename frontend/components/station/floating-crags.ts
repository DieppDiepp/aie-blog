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
    sheet: number[] = [],
    tints: number[] = [],
    indices: number[] = [];
  const layers = 4;
  const units = 768;
  for (const bridge of bridges) {
    const { site } = bridge;
    const palette = colors[site.id].map((t) => new T.Color(t));
    // Start in the same soil as the painted edge. The pale mineral
    // colours only appear as the ridge rises above the path.
    const { moss, bed } = finishes[site.id];
    const soil = new T.Color(moss).lerp(new T.Color(bed), 0.1);
    const mineral = new T.Color();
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
      // Unfold the actual cross-section along each spoke, including the
      // vertical return at the bridge. Mapping XZ alone folds back there.
      // Island-local metres at 768 units/m keep the error under 1 mm
      // without splitting any triangles at the closing azimuth.
      let previousY = deckY,
        previousW = 0,
        distance = 0;
      function layer(y: number, w: number, tint: T.Color, light = 1) {
        const run = w - previousW,
          rise = y - previousY;
        distance += Math.sqrt(run * run + rise * rise);
        previousY = y;
        previousW = w;
        const scale = units * (1 + distance / d);
        sheet.push(Math.round(dx * scale), Math.round(dz * scale));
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
      mineral.lerpColors(palette[1], palette[2], 0.52 + 0.46 * ridge);
      layer(deckY - 0.21 + rise * 0.83, width, mineral);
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
  geometry.setAttribute("bankSheet", new T.Int16BufferAttribute(sheet, 2));
  surfaceNormals(geometry, 16);
  // Meet the flat walking ring with the same lighting normal.
  const normals = geometry.getAttribute("normal");
  for (let i = 0; i < normals.count; i += layers) normals.setXYZ(i, 0, 1, 0);
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
  });
  material.name = "Floating crags";
  // The narrow opening lens sees the court but not the distant cliff faces.
  material.userData.deferUntilVisible = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.strata = { value: stone };
    shader.vertexShader =
      "attribute vec2 bankSheet; varying vec4 bank;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float height=(modelMatrix*vec4(position,1.)).y;
        bank=vec4(bankSheet/${units * 2}.,height-(${deckY}),normal.y);`,
      );
    shader.fragmentShader =
      "uniform sampler2D strata; varying vec4 bank;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          // One two-metre sample carries the broad mineral veins, the
          // local slopes and the pores. Let the soil hang over the rock
          // in patches rather than painting a stripe along a mesh row.
          vec4 rock=texture2D(strata,bank.xy);
          float vein=rock.r-.568;
          float grit=rock.a-.534;
          float soil=bank.z+.28*(bank.w-.56)+.94*vein+.049*grit;
          float cut=1.-smoothstep(-.12,.03,soil);
          float undercut=1.-smoothstep(.0,.095,abs(soil+.08));
          float bed=3.26*(bank.z+.18*vein+dot(bank.xy,vec2(.052,-.034)));
          float coverage=1.-smoothstep(.12,.52,fwidth(bed));
          // Intermittent fissures end at each softer bed. Offset their
          // phase there so no vertical seam spans the full height.
          float along=dot(bank.xy,vec2(2.46,.18))+.29*bank.z-.27*vein;
          float end=abs(fract(along+.37*floor(bed+.5))-.5);
          float seam=min(abs(fract(bed)-.5),2.6*end+max(0.,.055-.49*vein));
          float ledge=.23*smoothstep(.01,.14,seam)
                     -.18*smoothstep(.13,.36,seam)
                     -.43*(1.-smoothstep(.008,.082,seam));
          float pores=1.-smoothstep(.07,.21,rock.a);
          float light=1.+1.04*vein+.38*grit-.24*pores;
          light+=coverage*(cut*(ledge-.045)-.31*undercut);
          diffuseColor.rgb*=max(.21,light);
          `,
        )
        .replace(
          "#include <lights_fragment_maps>",
          `// The fully rough stone samples the same filtered direction
          // and level (-2) for diffuse and specular environment light.
          #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
            iblIrradiance=getIBLIrradiance(geometryNormal);
            radiance+=iblIrradiance*RECIPROCAL_PI;
          #endif`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          // Rotate the two horizontal gradient axes onto the folded
          // face. Simply projecting them would lose a slope at the lip.
          vec3 up=viewMatrix[1].xyz;
          vec3 tilt=normal+up;
          vec2 slope=(rock.gb-vec2(128./255.))*(.22+.32*cut);
          vec3 chip=viewMatrix[0].xyz*slope.x+viewMatrix[2].xyz*slope.y;
          chip-=tilt*(dot(chip,normal)/max(.12,dot(tilt,up)));
          normal=normalize(normal-chip);
          `,
        );
  };
  const mesh = new T.Mesh(geometry, material);
  land.add(mesh);
  return mesh;
}
