import * as T from "three";
import { part } from "./parts";
import { scatter, surface } from "./plaza-deck";

// Two varieties on one cutout sheet. Reuse the same plant across the
// curved eaves, varying the reach of the tendrils and the angle of the lip.
function trailingFlowers() {
  return surface(384, (c) => {
    const rand = scatter(8877);
    function oval(
      x: number,
      y: number,
      r: number,
      w: number,
      a: number,
      color: string,
    ) {
      c.beginPath();
      c.ellipse(x, y, r, w, a, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
    }
    for (let row = 0; row < 2; row++) {
      c.save();
      c.translate(0, row * 192);
      const colors = row
        ? ["#14413f", "#13655a", "#508944", "#87b641", "#c3dd65"]
        : ["#173331", "#325031", "#448142", "#7caf4e", "#d4d961"];
      const flower = row
        ? ["#ea7827", "#ffb839", "#ffe976"]
        : ["#9c2857", "#e63a62", "#ff8290"];
      const buds = [];
      for (let i = 0; i < 36; i++) {
        const base = 18 + rand() * 348;
        const depth = Math.min(1, (base - 6) * 0.035, (378 - base) * 0.035);
        const y = 19 + rand() * 23;
        const reach = (24 + 50 * rand() + 84 * Math.pow(rand(), 8)) * depth;
        let x = base;
        const count = Math.ceil(reach / 6);
        for (let j = 0; j < count; j++) {
          const v = y + (Math.min(135, reach) * j) / count;
          x = Math.max(17, Math.min(367, x + Math.sin(i + j * 0.7) * 2));
          const s = 1 - (0.52 * j) / count;
          const a = 0.48 + rand() * 0.61;
          for (const side of [-1, 1]) {
            const px = x + side * 6 * s;
            const shade = rand() + 0.68 * (1 - j / count) + (0.76 * i) / 36;
            oval(px, v + 2, 12 * s, 6 * s, side * a, colors[0]);
            oval(
              px,
              v,
              11 * s,
              5 * s,
              side * a,
              colors[Math.min(4, Math.floor(shade * 2))],
            );
            if (i > 21 && rand() < 0.12) buds.push([px, v, s]);
          }
        }
      }
      for (const [x, y, s] of buds) {
        const size = 3.1 * s + 1.75;
        for (let i = 0; i < 5; i++) {
          const a = i * Math.PI * 0.4;
          oval(
            x + size * Math.cos(a),
            y + size * Math.sin(a),
            size * 1.35,
            size * 0.86,
            a,
            flower[i === 4 ? 2 : i > 1 ? 0 : 1],
          );
        }
        oval(x, y, 2, 1.65, 0, "#ffefa0");
      }
      c.restore();
    }
  });
}
export function terraces() {
  const material = new T.MeshBasicMaterial({
    map: trailingFlowers(),
    alphaTest: 0.35,
    side: T.DoubleSide,
    vertexColors: true,
  });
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
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i),
        v = 1 - uv.getY(i);
      const a = angle + ((u - 0.5) * width) / radius;
      const lip = v === 0 ? -0.18 : 0.06 + 0.068 * Math.sin(v * 4);
      const r = radius + lip;
      position.setXYZ(i, r * Math.sin(a), y + h * (0.32 - v), r * Math.cos(a));
      uv.setXY(i, angle < 0 ? 1 - u : u, 1 - (row + 0.022 + 0.956 * v) / 2);
      const light = 0.83 + 0.15 * Math.cos(a + 0.25) - 0.3 * v;
      colors.set([light, light + 0.01, light + 0.05], 3 * i);
    }
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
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
              (i % 2 ? 1.03 : 1.5) * (id === "desk" ? 0.76 : 1),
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
