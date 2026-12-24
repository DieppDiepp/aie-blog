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
    "#8d152b",
    "#cb2217",
    "#f53b0a",
    "#ff6410",
    "#ff9c24",
    "#ffe97a",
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
  if (bloom) {
    // Start each flowering branch inside the crown. Its bowed fronds
    // hang below a spray of petals, leaving sky between the upper forks.
    const tips = [
      [111, 281, 0.77], [216, 362, 0.99], [368, 310, 0.83],
      [108, 202, 0.74], [414, 224, 0.6], [283, 272, 1.07],
      [140, 163, 0.87], [386, 142, 0.74], [258, 174, 1.08],
      [202, 123, 0.83], [303, 108, 0.84], [206, 242, 0.86],
    ];
    for (const [x, y, scale] of tips) {
      const side = x < 256 ? -1 : 1;
      const jointX = (x + 256) * 0.5 - side * 27;
      const jointY = (y + 291) * 0.5 + 14;
      c.strokeStyle = "#473021";
      twig(256, 291, jointX, jointY, 4.3);
      twig(jointX, jointY, x, y, 2.9);
      for (let j = -4; j <= 4; j++) {
        const start = j * 0.47 + rand() * 0.28;
        const length = (62 + 44 * rand()) * scale;
        const shade = Math.floor(rand() * 3);
        let u = x, v = y;
        c.strokeStyle = greens[shade + 1];
        for (let n = 0; n < 7; n++) {
          const t = n / 6;
          const theta = start * (1 - 0.36 * t);
          const a = Math.PI / 2 + theta;
          const xx = u + Math.cos(a) * length / 7;
          const yy = v + Math.sin(a) * length / 7;
          twig(u, v, xx, yy, 2.2 - t);
          for (const s of [-1, 1]) {
            const h = (16 + 10 * rand() - 6 * t) * scale;
            const angle = a + s * (1.24 - 0.52 * t + rand() * 0.19);
            const tone = shade + Math.round(rand() * 2 + t);
            blade(xx, yy, h, h * 0.45, angle, greens[tone]);
            if (s < 0)
              blade(xx, yy, h * 0.91, h * 0.14, angle - 0.095, greens[tone + 1]);
          }
          u = xx;
          v = yy;
        }
      }
      for (let j = -4; j <= 4; j++) {
        const a = j * 0.34 + rand() * 0.22;
        const reach = (19 + rand() * 47) * scale;
        const u = x + reach * Math.sin(a);
        const v = y - reach * Math.cos(a) * 0.79;
        c.strokeStyle = "#85401c";
        twig(x, y, u, v, 2);
        for (let b = 0; b < 3; b++) {
          const px = u + (rand() - 0.5) * 35 * scale;
          const py = v + (rand() - 0.5) * 26 * scale;
          const phase = rand() * 6;
          const radius = (8 + rand() * 13) * scale;
          for (let m = 0; m < 5; m++) {
            const angle = phase + (m * Math.PI * 2) / 5;
            const light = Math.sin(angle) + Math.cos(angle) * 0.47;
            const value = 0.61 + 1.48 * rand() + 0.46 * b - 0.81 * light;
            const tone = Math.max(0, Math.min(4, Math.round(value)));
            blade(px, py, radius, radius * 0.86, angle, scarlet[tone]);
            if (light < 0)
              blade(px, py, radius * 0.96, radius * 0.32, angle + 0.2, scarlet[tone + 1]);
          }
          blade(px, py, radius * 0.47, 3.2, -1.9, scarlet[5]);
        }
      }
    }
    return;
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
    const radius = Math.sqrt(rand());
    const r =
      radius *
      (156 + 32 * Math.sin(5 * bearing) + 18 * Math.cos(7 * bearing));
    const x = 256 + r * Math.cos(bearing),
      y = 258 + r * 0.94 * Math.sin(bearing);
    const sun = (1 - y / 512) * 1.63 + 0.74 * (1 - x / 512) + rand() * 1.41;
    const level = Math.max(0, Math.floor(sun + k / 142) - 1);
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

// A whorl seen from the end of a branch. The same pointed silhouette
// reads as a whole tier at the bridge and a hanging shoot up close.
// Green stores needle light, red the ridges that catch a dusting of snow.
// Leave a 13 px gutter on the 256 px sheet for the cropped, packed UVs.
export function evergreen(c: Brush) {
  const rand = scatter(811);
  function tuft(
    x: number,
    y: number,
    dx: number,
    dy: number,
    width: number,
    color: string,
  ) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(
      x + dx * 0.74 - width,
      y + dy * 0.41,
      x + dx,
      y + dy,
    );
    c.quadraticCurveTo(x + dx * 0.6 + width, y + dy * 0.28, x, y);
    c.fill();
  }

  // Stagger the boughs, building up from the darker skirts. Each
  // limb arcs outward with a lifted tip and trailing sprays underneath.
  for (let k = 0; k < 5; k++) {
    const x = 128 + Math.sin(k * 3.7) * 5;
    const y = 129 - k * 27;
    for (const side of [-1, 1]) {
      const span = (91 - k * 16 + 5 * Math.sin(k * 3.7) + rand() * 9) * side;
      const drop = 34 + rand() * 29;
      const dip = 11 + rand() * 15;
      tuft(x, y, span * 0.75, drop + 34, 26, "#125164");
      tuft(x, y, span * 0.18, drop + 41, 33, "#1c6572");
      for (let j = 8; j >= 0; j--) {
        const t = j / 9;
        const u = x + t * span;
        const v = y + drop * t + dip * Math.sin(Math.PI * t + k * 0.27);
        const flake = (j * 3 + k) % 4;
        if (flake > 1 && j > 3)
          tuft(u, v + 5, side * (23 - 2 * k), 3 - 4 * flake, 6, "#a9cad9");
        const length = (1 - t * 0.69) * (55 + 26 * rand());
        const lean = side * (0.16 + 0.4 * rand());
        tuft(u, v, length * lean, length, 14, "#124965");
        for (let i = -2; i <= 2; i++) {
          const reach = length * (0.69 - 0.08 * Math.abs(i) + 0.46 * rand());
          const dx = reach * (lean + side * i * 0.33) * (1 - k * 0.13);
          const ink = i === 2 ? "#abced0" : i >= 0 ? "#488ca2" : "#246877";
          tuft(u, v, dx, reach, 4 + 3 * rand(), ink);
          const snow = i > 0 ? "#e3d9dd" : "#92b6bf";
          tuft(u, v, dx * 0.72, reach * (0.3 + rand() * 0.46), 5, snow);
        }
      }
    }
    tuft(x, y, 5, 103, 23, "#307a8f");
    for (let j = -3; j <= 3; j++) {
      const h = 74 - 12 * Math.abs(j) + 24 * rand();
      tuft(x, y, j * (10 - k), h, 8, "#5491b2");
      tuft(x, y, j * (8 - k), h * 0.58, 7, "#ffece7");
    }
  }
}
