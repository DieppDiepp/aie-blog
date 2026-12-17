import { deckRadius, gardenRadius, elderRadius } from "./deck-bounds";
import * as T from "three";
import { deckLight } from "./deck-light";
import { part } from "./parts";
import { zones } from "./zones";

// Stable scatter when the user re-enters the scene.
export function scatter(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function surface(
  size: number,
  paint: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Paint in deck coordinates so every approach and contact shadow lines up
// with the navigation circles. No dynamic shadow-map pass on mobile.
export function deck(parent: T.Group) {
  const rand = scatter(11);
  const map = surface(2048, (c) => {
    c.translate(1024, 1024);
    const scale = 1024 / deckRadius;
    c.scale(scale, scale);
    c.fillStyle = "#8a827f";
    c.fillRect(-deckRadius, -deckRadius, 2 * deckRadius, 2 * deckRadius);
    for (let i = -18; i < 18; i++)
      for (let j = -18; j < 18; j++) {
        const x = i * 1.5,
          z = j * 1.5;
        c.fillStyle = "#fff9eb";
        c.fillRect(x + 0.017, z + 0.017, 1.475, 1.475);
        c.fillStyle = ["#ddd7ce", "#d2c9c0", "#dae0dd", "#dcccc0", "#dad5ce"][
          Math.floor(rand() * 5)
        ];
        c.fillRect(x + 0.04, z + 0.035, 1.445, 1.44);
        if (rand() < 0.28) {
          c.fillStyle = "#847b74";
          for (const a of [0.1, 1.4])
            for (const b of [0.1, 1.4]) c.fillRect(x + a, z + b, 0.03, 0.03);
        }
      }
    const orbit = (r: number, w: number, col: string) => {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.strokeStyle = col;
      c.lineWidth = w;
      c.stroke();
    };
    const shade = (x: number, z: number, r: number, a: number) => {
      const g = c.createRadialGradient(x, z, 0, x, z, r);
      g.addColorStop(0, `rgba(19,27,49,${a})`);
      g.addColorStop(0.63, `rgba(27,36,64,${a * 0.8})`);
      g.addColorStop(1, "rgba(27,36,64,0)");
      c.fillStyle = g;
      c.fillRect(x - r, z - r, 2 * r, 2 * r);
    };
    for (const r of [9.45, 18.6, 22.1]) {
      orbit(r, 0.32, "#817773");
      orbit(r, 0.24, "#c9aa81");
      orbit(r, 0.12, "#514e50");
      c.setLineDash([0.05, 0.09]);
      orbit(r, 0.12, "#d8d5c5");
      c.setLineDash([]);
    }
    for (const { x, z, radius: r } of zones) {
      c.save();
      c.translate(x, z);
      orbit(r, 0.38, "#55525a");
      orbit(r, 0.29, "#bd8e59");
      orbit(r, 0.12, "#ffedb4");
      orbit(r + 0.38, 0.028, "#686472");
      for (let i = 0; i < 48; i++) {
        c.rotate(Math.PI / 24);
        c.fillStyle = i % 6 ? "#82756c" : "#524e4a";
        c.fillRect(-0.025, r + 0.2, 0.05, i % 6 ? 0.16 : 0.34);
        if (i % 6 === 0) {
          c.transform(1, 0, -0.32, 1, 0, 0);
          c.fillStyle = "#ee5c13";
          for (let j = 0; j < 3; j++)
            c.fillRect(
              (r + 0.91) * 0.32 + j * 0.21 - 0.27,
              r + 0.78,
              0.145,
              0.65,
            );
          c.transform(1, 0, 0.32, 1, 0, 0);
        }
      }
      shade(0, 0, r + 1.17, 0.72);
      shade(2.45, 1.35, r + 1, 0.42);
      c.save();
      c.rotate(0.5124);
      c.fillStyle = "rgba(28,44,76,.21)";
      c.beginPath();
      c.arc(0, 0, r - 0.23, Math.PI / 2, Math.PI * 1.5);
      c.arc(r * 0.74, 0, r - 0.64, -Math.PI / 2, Math.PI / 2);
      c.closePath();
      c.fill();
      c.restore();
      c.restore();
    }
    // Dappled canopy shadows cast inward from the edge of the station.
    for (let i = 0; i < 24; i++) {
      const t = (i * Math.PI) / 12,
        x = gardenRadius * Math.sin(t) + 3,
        z = gardenRadius * Math.cos(t) + 1.65;
      shade(x, z, 3.2, 0.36);
      for (let j = 0; j < 112; j++) {
        const a = rand() * 6.28,
          d = Math.sqrt(rand()) * 2.84;
        shade(
          x + d * Math.cos(a),
          z + d * Math.sin(a),
          0.05 + rand() * 0.49,
          0.24,
        );
      }
    }
    for (let j = 0; j < 440; j++) {
      const a = rand() * 6.28,
        d = 14 + rand() * 8;
      c.fillStyle = j % 3 ? "#cd5830" : "#de9e38";
      c.beginPath();
      c.ellipse(
        Math.sin(a) * d,
        Math.cos(a) * d,
        0.071,
        0.033,
        a + j,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
    shade(0, -elderRadius, 4.4, 0.6);
    shade(3, -elderRadius + 3.8, 6.8, 0.37);
    for (let j = 0; j < 340; j++) {
      const a = rand() * Math.PI * 2,
        d = Math.sqrt(rand()) * 7;
      shade(
        3 + d * Math.cos(a),
        -elderRadius + 3.8 + d * 0.79 * Math.sin(a),
        0.08 + rand() * 0.61,
        0.28,
      );
    }
    deckLight(c, rand);
  });
  const material = new T.MeshStandardMaterial({
    map,
    metalness: 0.16,
    roughness: 0.37,
  });
  part(
    parent,
    new T.CircleGeometry(deckRadius, 128),
    material,
    0,
    -0.078,
    0,
  ).rotation.x = -Math.PI / 2;
  return material;
}
