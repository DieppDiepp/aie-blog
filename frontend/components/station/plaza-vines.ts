import * as T from "three";
import { Crosswind } from "./crosswind";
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
    const geo = new T.PlaneGeometry(1, 1, 7, 3);
    const { position, uv } = geo.attributes;
    const colors = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i),
        v = 1 - uv.getY(i);
      const a = angle + ((u - 0.5) * width) / radius;
      const lip = v === 0 ? -0.18 : 0.06 + 0.068 * Math.sin(v * 4);
      const r = radius + lip;
      position.setXYZ(i, r * Math.sin(a), y + h * (0.32 - v), r * Math.cos(a));
      uv.setXY(i, angle < 0 ? 1 - u : u, 1 - (row + 0.022 + 0.956 * v) / 2);
      const light = 0.83 + 0.15 * Math.cos(a + 0.25) - 0.3 * v;
      colors.set([light, light + 0.01, light + 0.05, v * v], 4 * i);
    }
    vineAttributes(geo, uv.array, colors);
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
