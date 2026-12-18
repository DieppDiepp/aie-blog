import { scatter } from "./scatter";
import type { Brush } from "./paint-paper";

// Layer branching fronds, then sunlit terminal clusters on the flame
// trees. The ground is visible through gaps between adjacent shoots.
export function spray(c: Brush, seed: number, bloom: boolean) {
  const rand = scatter(seed);
  const greens =
    seed % 2
      ? [
          "#10221e",
          "#233b27",
          "#334b28",
          "#4d642b",
          "#758733",
          "#9eaa4f",
          "#d3ce79",
        ]
      : [
          "#0d2420",
          "#183729",
          "#284a2d",
          "#3f622c",
          "#627d33",
          "#90a449",
          "#c6d27a",
        ];
  const scarlet = [
    "#6c2015",
    "#a82613",
    "#da3c0b",
    "#ea5a16",
    "#ff8a22",
    "#ffc055",
  ];

  function blade(
    x: number,
    y: number,
    length: number,
    width: number,
    a: number,
    paint: string,
  ) {
    const u = Math.cos(a),
      v = Math.sin(a);
    c.fillStyle = paint;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(
      x + 0.48 * length * u - width * v,
      y + 0.48 * length * v + width * u,
      x + length * u,
      y + length * v,
    );
    c.quadraticCurveTo(
      x + 0.54 * length * u + width * v,
      y + 0.54 * length * v - width * u,
      x,
      y,
    );
    c.fill();
  }
  function twig(x: number, y: number, u: number, v: number, weight: number) {
    c.lineWidth = weight;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  c.strokeStyle = "#362b21";
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4,
      d = 112 + rand() * 63;
    const x = 256 + d * Math.cos(a),
      y = 257 + d * Math.sin(a);
    twig(256, 295, x, y, 2.7);
    for (let j = -1; j <= 1; j++)
      twig(
        x,
        y,
        x + Math.cos(a + j * 0.85) * 47,
        y + Math.sin(a + j * 0.85) * 47,
        1.4,
      );
  }
  for (let k = 0; k < 166; k++) {
    const bearing = rand() * Math.PI * 2;
    const r =
      Math.sqrt(rand()) *
      (156 + 32 * Math.sin(5 * bearing) + 18 * Math.cos(7 * bearing));
    const x = 256 + r * Math.cos(bearing),
      y = 258 + r * 0.94 * Math.sin(bearing);
    const sun = (1 - y / 512) * 1.63 + 0.74 * (1 - x / 512) + rand() * 1.41;
    const level = Math.max(0, Math.floor(sun + k / 142) - 1);
    const flowering = bloom && k > 49 && rand() < 0.57;
    const rot = bearing + (rand() - 0.5) * 1.7;
    const length = Math.min(80, 232 - r) * (0.66 + rand() * 0.33);
    const spread = rand() * 0.64 + 0.48;
    for (let j = -1; j <= 1; j++) {
      const a = rot + spread * j;
      const u = length * Math.cos(a),
        v = length * Math.sin(a);
      c.strokeStyle = greens[level];
      twig(x, y, x + u, y + v, 1.48);
      for (let n = 0; n < 5; n++) {
        const t = 0.13 + n * 0.163;
        for (const s of [-1, 1]) {
          const reach = 9 + rand() * 14 - 3 * t;
          const ang = a + s * (1.08 - 0.3 * t + rand() * 0.26);
          const px = x + u * t,
            py = y + v * t;
          const tint = Math.min(
            6,
            level + Math.floor(rand() * 2.15 + t * 1.34),
          );
          blade(px, py, reach, reach * 0.39, ang, greens[tint]);
          if (n > 2 && s === -1)
            blade(
              px,
              py,
              reach * 0.87,
              reach * 0.11,
              ang - 0.074,
              greens[Math.min(tint + 1, 6)],
            );
        }
      }
      blade(
        x + u * 0.84,
        y + v * 0.84,
        14,
        5.5,
        a,
        greens[Math.min(6, level + 2)],
      );
      if (flowering) {
        for (let b = 0; b < 4; b++) {
          const px = x + u * 0.91 + rand() * 26 - 13,
            py = y + v * 0.91 + rand() * 20 - 10;
          for (let m = 0; m < 5; m++) {
            const angle = a + m * 1.257;
            const size = 6 + rand() * 8;
            const red = Math.min(
              5,
              Math.floor(
                0.32 * level +
                  rand() * 2 +
                  (b > 1 ? 1 : 0) +
                  (Math.sin(angle) < 0 ? 1 : 0),
              ),
            );
            blade(px, py, size, size * 0.62, angle, scarlet[red]);
          }
          blade(px, py, 5, 2, -1.1, scarlet[5]);
        }
      }
    }
  }
}

// Two varieties on one cutout sheet. Reuse the same plant across the
// curved eaves, varying the reach of the tendrils and the angle of the lip.
export function trailingFlowers(c: Brush) {
  c.scale(1.5, 1.5);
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
      ? ["#0d261b", "#1f4121", "#51682a", "#819333", "#c4be69"]
      : ["#0b2422", "#1a3828", "#39532d", "#668439", "#aabd66"];
    const flower = row
      ? ["#ad561a", "#e8952a", "#ffdc79"]
      : ["#9c2857", "#e63a62", "#ff8290"];
    const buds = [];
    for (let i = 0; i < 78; i++) {
      const base = 18 + rand() * 348;
      const depth = Math.min(1, (base - 6) * 0.035, (378 - base) * 0.035);
      const y = 19 + rand() * 23;
      const reach = (24 + 50 * rand() + 84 * Math.pow(rand(), 8)) * depth;
      let x = base;
      const count = Math.ceil(reach / 5);
      for (let j = 0; j < count; j++) {
        const v = y + (Math.min(135, reach) * j) / count;
        x = Math.max(17, Math.min(367, x + Math.sin(i + j * 0.7) * 2));
        const s = 1 - (0.52 * j) / count;
        const a = 0.48 + rand() * 0.61;
        for (const side of [-1, 1]) {
          const px = x + side * 4.5 * s;
          const shade = rand() + 0.68 * (1 - j / count) + (0.77 * i) / 78;
          oval(px, v + 2, 8 * s, 3.1 * s, side * a, colors[0]);
          oval(
            px,
            v,
            7.5 * s,
            2.9 * s,
            side * a,
            colors[Math.min(4, Math.floor(shade * 2))],
          );
          if (i > 52 && rand() < 0.115) {
            for (let f = 0; f < 3; f++)
              buds.push([px + rand() * 12 - 6, v + rand() * 10 - 5, s]);
          }
        }
      }
    }
    for (const [x, y, s] of buds) {
      const size = 2.4 * s + 0.69;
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
      oval(x, y, 1.22, 1.02, 0, "#ffefa0");
    }
    c.restore();
  }
}
