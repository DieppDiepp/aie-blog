import * as T from "three";
import { bridges } from "./archipelago";
import { scatter } from "./scatter";
import { Crosswind } from "./crosswind";
import type { foliageCanopy } from "./foliage";
import { part } from "./parts";
import { localSheet, type LoadSheet } from "./scenery";

// Hanging blooms and the borders by the archive share one mesh.
// Keep the atlas edges accurate to 1/100 px on the 576 px sheet.
export function vineAttributes(
  g: T.BufferGeometry,
  uv: ArrayLike<number>,
  colors: ArrayLike<number>,
) {
  g.setAttribute(
    "uv",
    new T.BufferAttribute(
      Uint16Array.from(uv, (v) => Math.round(v * 65535)),
      2,
      true,
    ),
  );
  g.setAttribute(
    "color",
    new T.BufferAttribute(
      Uint8Array.from(colors, (v) => Math.min(255, Math.round(v * 255))),
      4,
      true,
    ),
  );
}

// Five samples along the lower outline of each atlas row. Drop is
// measured from the top inset, so the painted tips and the geometry
// taper together. Mirror the samples as a pair at the opposite rail.
export const vineHem = [
  [[0.015, 0.54], [0.235, 0.86], [0.41, 0.61], [0.685, 1], [0.985, 0.54]],
  [[0.015, 0.62], [0.236, 0.96], [0.55, 0.75], [0.876, 1], [0.985, 0.62]],
] as const;

export function vineV(row: number, drop: number) {
  return 1 - (row + 0.022 + 0.956 * drop) / 2;
}

export function terraces(
  load: LoadSheet = localSheet,
  air = new Crosswind(),
) {
  const material = new T.MeshBasicMaterial({
    map: load("vines"),
    alphaTest: 0.35,
    side: T.DoubleSide,
    vertexColors: true,
  });
  // A fourth byte bends the free ends of the hanging vines and the
  // raised flower heads only. Restore alpha before the cutout test.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = air.clock;
    shader.uniforms.crosswind = air.force;
    shader.vertexShader =
      "uniform float breeze;\nuniform vec2 crosswind;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `
      vec4 stem=modelMatrix*vec4(transformed,1.);
      float flutter=sin(3.1*breeze+1.73*stem.x+.84*stem.z);
      stem.xz+=crosswind*color.a*(.03+.012*flutter);
      stem.y+=crosswind.x*color.a*.008*flutter;
      vColor.a=1.;
      vec4 mvPosition=viewMatrix*stem;
      gl_Position=projectionMatrix*mvPosition;
      `,
      );
    // A hanging strand seen along a ledge should taper away before a
    // collapsed mip stretches its colour into a solid diagonal streak.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      vec2 du=dFdx(vMapUv),dv=dFdy(vMapUv);
      float footprint=max(1.e-12,dot(du,du)+dot(dv,dv));
      float area=abs(du.x*dv.y-du.y*dv.x);
      diffuseColor.a*=smoothstep(.022*footprint,.078*footprint,area);
      `,
    );
  };
  function bed(
    parent: T.Group,
    angle: number,
    radius: number,
    y: number,
    width: number,
    h: number,
    row: number,
  ) {
    const positions: number[] = [],
      uv: number[] = [],
      colors: number[] = [],
      faces: number[] = [];
    // One crease across the ledge. The roots start under the canopy,
    // the leading edge catches the sun and the curtain hangs below it.
    for (const [u, end] of vineHem[row]) {
      const offset = (angle < 0 ? 0.5 - u : u - 0.5) * width;
      const a = angle + offset / radius;
      const sn = Math.sin(a),
        cs = Math.cos(a);
      const sun = 0.85 + 0.14 * Math.cos(a + 0.25);
      const first = positions.length / 3;
      for (const v of [0, 0.32, end]) {
        const r = radius + (v === 0 ? -0.18 : 0.06 + 0.068 * Math.sin(v * 4));
        const p = positions.length / 3;
        positions.push(r * sn, y + h * (0.32 - v), r * cs);
        uv.push(u, vineV(row, v));
        const light = sun * (1 - v * 0.36);
        colors.push(light, light, light + 0.058 * v, v * v);
        if (first && p > first) faces.push(p - 4, p - 3, p, p - 4, p, p - 1);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    vineAttributes(geo, uv, colors);
    geo.setIndex(faces);
    part(parent, geo, material, 0, 0, 0);
  }
  return {
    material,
    plant(p: T.Group, id: string) {
      // The pathway to the front doors remains clear. The suspended gardens
      // stay entirely inside the collision footprint of their architecture.
      if (id === "plaza" || id === "desk") {
        for (const sign of [-1, 1]) {
          for (let i = 0; i < 4; i++) {
            bed(
              p,
              sign * (0.775 + 0.682 * i),
              3.55,
              3.91,
              2.63,
              (i % 2 ? 1.39 : 1.63) * (id === "desk" ? 0.91 : 1),
              (i + (sign < 0 ? 1 : 0)) % 2,
            );
          }
        }
      }
      if (id === "core") {
        // Only the three rear sockets carry planted ledges. Keep the
        // inspection shaft and the moving armature unobstructed.
        for (const sign of [-1, 1]) {
          bed(
            p,
            Math.PI + sign * 0.56,
            3.99,
            0.35,
            1.74,
            0.47,
            sign === 1 ? 0 : 1,
          );
        }
      }
    },
  };
}

// A planted bank wraps from the soil over the lamp rail. Its roots
// remain in the rock, while only the free shoot ends travel in the wind.
// Angular distances are measured from each bridge, leaving a clear bay
// around both possible spillway bearings (±0.57 radians).
export function hangingGardens(
  land: T.Group,
  flowers: T.Material,
  crown: ReturnType<typeof foliageCanopy>["crown"],
) {
  const rand = scatter(7951);
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    faces: number[] = [];
  for (const { x, z, site } of bridges) {
    const heading = Math.atan2(-x, -z);
    const cold = site.id === "sky";
    const bloom = site.id === "lab" || site.id === "plaza" ? 1 : 0;
    for (const side of [-1, 1]) {
      for (const [i, offset] of [0.17, 0.41, 0.775, 1.87].entries()) {
        const bearing = heading + side * (offset + (rand() - 0.5) * 0.07);
        const width = (i < 2 ? 3.85 : 5.26) + 1.68 * rand();
        const h = 1.94 + 1.98 * rand();
        const row = i === 1 && side > 0 ? 1 - bloom : bloom;
        // Fold a second, leafy crown over the soil at the two bridge
        // shoulders. Use the same packed sprays as the plaza shrubs.
        if (i < 2) {
          const b = bearing + 0.038 * side * (i ? 1 : -1);
          crown(
            land,
            site.x + 34.79 * Math.sin(b),
            0.12,
            site.z + 34.79 * Math.cos(b),
            0.96 + 0.48 * rand(),
            i === 1 && !cold ? 2 : 0,
          );
        }
        const flip = (side > 0) !== (i % 2 === 1);
        const hem = vineHem[row];
        for (let j = 0; j < hem.length; j++) {
          const [tex, end] = hem[flip ? j : hem.length - 1 - j];
          const u = flip ? tex : 1 - tex;
          const a = bearing + ((u - 0.5) * width) / 35.6;
          const sn = Math.sin(a),
            cs = Math.cos(a);
          const edge = 4 * (u - 0.5) ** 2;
          const rise = 0.22 + 0.51 * rand() - 0.54 * edge;
          const light = (0.84 - 0.15 * sn - 0.09 * cs) * (1 - 0.26 * edge);
          // The end columns tuck back against the bank. The middle
          // columns droop independently, keeping the strands unequal.
          const length = h * (0.91 + 0.22 * rand() - 0.37 * edge);
          const peak = 35.07 - 0.39 * edge + 0.16 * rand();
          const tip = 35.65 + 0.27 * rand();
          function leaf(r: number, y: number, v: number, k: number) {
            const p = positions.length / 3;
            positions.push(site.x + r * sn, y, site.z + r * cs);
            uv.push(tex, vineV(row, v));
            const tint = light * (1 - v * 0.43);
            colors.push(
              tint * (cold ? 0.31 : 0.95),
              tint * (cold ? 0.96 : 1),
              tint * (cold ? 1.37 : 0.95) + 0.042,
              k === 3 ? 1 : 0,
            );
            if (j && k) faces.push(p - 5, p - 4, p, p - 5, p, p - 1);
          }
          leaf(33.82, -0.45, 0.68, 0);
          leaf(peak, rise, 0.055 + 0.081 * rand(), 1);
          leaf(35.57 + 0.15 * rand(), -0.55, 0.39 + 0.11 * rand(), 2);
          // Never pull a free tip up into the lamp rail.
          leaf(tip, -Math.max(1.02, length * end), end, 3);
        }
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  vineAttributes(g, uv, colors);
  g.setIndex(faces);
  part(land, g, flowers, 0, 0, 0);
}
