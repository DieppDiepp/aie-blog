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

// Two rows of the same 576 px sheet. The hanging shoots overlap in depth,
// with cool back leaves, a sunlit fold, then clusters of flowers.
export function trailingFlowers(c: Brush) {
  const rand = scatter(8877);
  c.save();
  c.scale(1.5, 1.5);
  for (let row = 0; row < 2; row++) {
    if (row) c.translate(0, 192);
    const leaves = row
      ? ["#18392f", "#275038", "#4d7034", "#77963b", "#a4bc57", "#e4db8c"]
      : ["#123c37", "#1c5345", "#356f4b", "#608f48", "#98b957", "#d6da88"];
    const petals = row
      ? ["#b95122", "#ef852b", "#ffb439", "#ffe587", "#fff7cf"]
      : ["#942453", "#d52e60", "#ff5682", "#ffabb0", "#fff0ba"];
    // Broad, forked banks of rose flowers and longer trails of gold.
    const drops = row
      ? [91, 63, 148, 76, 119, 60, 81, 153, 97]
      : [59, 127, 85, 66, 100, 154, 74, 127, 49];
    const blooms: [number, number, number][] = [];
    function leaf(x: number, y: number, u: number, v: number, light: number) {
      const a = x + u * 0.42,
        b = y + v * 0.42;
      const w = 0.33 + rand() * 0.34;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(a + v * w, b - u * w, x + u, y + v);
      c.quadraticCurveTo(a - v * w, b + u * w, x, y);
      c.fillStyle = leaves[light];
      c.fill();
      if (light < 2) return;
      // One plane of the folded leaf catches the sky.
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(a + v * w, b - u * w, x + u, y + v);
      c.fillStyle = leaves[light + 1];
      c.fill();
    }
    const lanes = [0, -1, 1, -0.5, 0.5];
    for (let i = 0; i < drops.length; i++) {
      const start = 32 + i * 40 + (rand() - 0.5) * 9;
      const angle = (rand() - 0.5) * 0.48;
      for (let k = 0; k < lanes.length; k++) {
        const lane = lanes[k];
        const top = 22 + rand() * 10;
        const span = drops[i] * (k ? 0.43 + 0.49 * rand() : 1);
        const steps = Math.ceil(span / 7);
        const arch = lane * (9 + rand() * 13) + (rand() - 0.5) * 15;
        let lastX = 0, lastY = 0;
        for (let j = steps; j >= 0; j--) {
          const t = j / steps;
          const bend = arch * Math.sin(3.2 * t) + angle * t * span;
          const x = Math.max(29, Math.min(355, start + bend + 11 * lane));
          const y = top + t * (span - 17);
          if (j !== steps) {
            c.beginPath();
            c.moveTo(lastX, lastY);
            c.lineTo(x, y);
            c.strokeStyle = leaves[1];
            c.lineWidth = 2.2 - t;
            c.stroke();
          }
          lastX = x;
          lastY = y;
          const size = (1 - 0.56 * t) * (0.82 + 0.32 * rand());
          for (const sign of [-1, 1]) {
            const dx = sign * (8 + 11 * rand()) * size;
            const dy = (rand() * 18 + 12 * t - 5) * size;
            const light = Math.floor(0.28 + (1 - t) + 0.46 * k + rand() * 1.87);
            leaf(x, y, dx, dy, Math.min(4, light));
          }
          // Leave gaps near the rim between the yellow racemes.
          const fertile = k >= 2 || (row && k === 0 && t > 0.45);
          if (fertile && rand() < (row && t < 0.45 ? 0.09 : 0.16))
            blooms.push([x, y, 0.54 + 0.52 * size]);
        }
      }
    }

    const lobes = row ? 3 : 5;
    const n = row ? 8 : 5;
    for (const [x, y, scale] of blooms) {
      const sun = rand() * 0.63 + Math.max(0, 1 - y / 115) * 0.37;
      for (let j = n - 1; j >= 0; j--) {
        const a = j * 2.4 + x;
        const spread = row ? 8 - j * 0.64 : Math.sqrt(j) * 5;
        const px = x + spread * Math.cos(a) * scale;
        const fall = row ? 3.6 * j - 4 : 4 * Math.sin(a) * Math.sqrt(j);
        const py = y + fall * scale;
        const r = (5.4 + 3 * rand() - j * 0.46) * scale;
        // Folded bracts around a pinpoint of warm pollen.
        for (let p = 0; p < lobes; p++) {
          const b = (2 * Math.PI * p) / lobes + 0.45 * rand() + a * 0.37;
          const u = r * Math.cos(b),
            v = r * Math.sin(b);
          c.beginPath();
          c.moveTo(px, py);
          c.quadraticCurveTo(px + u + v, py + v - u, px + u, py + v);
          c.quadraticCurveTo(px + u - v, py + v + u, px, py);
          const lit = sun + 0.51 * rand() - (0.47 * v) / r - 0.05 * j;
          c.fillStyle = petals[Math.min(3, Math.max(0, Math.floor(2.37 * lit)))];
          c.fill();
        }
        c.beginPath();
        c.arc(px, py, r * 0.21, 0, 2 * Math.PI);
        c.fillStyle = petals[j >= 3 ? 3 : 4];
        c.fill();
      }
    }
  }
  c.restore();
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
