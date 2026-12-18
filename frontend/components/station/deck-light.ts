import type { Brush } from "./paint-paper";
const tau = Math.PI * 2;
const shadeColor = "#1d3054";

function reflectedLight(c: Brush) {
  // Amber bounce from the motor skirt and narrow glints under the inserts.
  // Leave the tile grain and the inlaid brass readable through the light.
  const spill = c.createRadialGradient(0, 0, 4.8, 0, 0, 6.62);
  spill.addColorStop(0, "rgba(255,164,66,0.32)");
  spill.addColorStop(0.33, "rgba(255,184,98,0.16)");
  spill.addColorStop(1, "rgba(255,211,137,0)");
  c.fillStyle = spill;
  c.fillRect(-6.62, -6.62, 13.24, 13.24);
  c.save();
  for (let i = 0; i < 24; i++) {
    c.save();
    c.translate(0, 5.24);
    c.scale(0.35, 1.48);
    const glint = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    glint.addColorStop(0, i % 3 ? "#fff4bfbb" : "#ff983e92");
    glint.addColorStop(0.37, "#ffd58f60");
    glint.addColorStop(1, "#ffc56400");
    c.fillStyle = glint;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
    c.rotate(tau / 24);
  }
  c.restore();
}

// Baked into the deck once. All positions and penumbra widths are in metres.
export function deckLight(c: Brush, rand: () => number) {
  c.save();
  const sun = c.createRadialGradient(-1, 9, 0, -1, 9, 8);
  sun.addColorStop(0, "rgba(255,224,169,0.22)");
  sun.addColorStop(1, "rgba(255,224,169,0)");
  c.fillStyle = sun;
  c.fillRect(-9, 1, 16, 16);
  reflectedLight(c);
  c.fillStyle = shadeColor;

  // Leave a ribbon of sunlight through the approach. Each spray has a
  // shared direction, with smaller, more dispersed leaves near its tip.
  const patches = [
    [-7.4, 7.8, 2.3],
    [-4.1, 9.5, 2.7],
    [-1.8, 11.7, 1.6],
    [-5.7, 13.2, 2.9],
    [4.8, 8.2, 1.9],
    [6.1, 10.4, 2.6],
    [3.2, 12.4, 2.1],
    [1.1, 14.2, 1.6],
  ];
  const colors = ["#cf421c", "#ef7424", "#d89731", "#ad3720"];
  const litter = colors.map(() => new Path2D());
  for (const [x, z, radius] of patches) {
    const shade = new Path2D();
    for (let i = 0; i < radius * 9; i++) {
      const angle = rand() * tau;
      const d = rand() * radius;
      const u = x + Math.cos(angle) * d;
      const v = z + Math.sin(angle) * d * 0.68 + (u - x) * 0.28;
      const heading = 0.45 + (rand() - 0.5) * 3;
      for (let j = 0; j < 12; j++) {
        const t = j * 0.08;
        const a = heading + (j % 2 ? 1 : -1) * (0.4 + rand());
        const r = 0.21 - t * 0.1 + rand() * 0.08;
        const px = u + t * Math.cos(heading) + (rand() - 0.5) * 0.48;
        const pz = v + t * Math.sin(heading) + (rand() - 0.5) * 0.39;
        const dx = Math.cos(a) * r;
        const dz = Math.sin(a) * r;
        shade.moveTo(px + dx, pz + dz);
        shade.quadraticCurveTo(px - dz, pz + dx, px - dx, pz - dz);
        shade.quadraticCurveTo(px + dz, pz - dx, px + dx, pz + dz);
      }
      const leaf = litter[Math.floor(rand() * colors.length)];
      const w = 0.038 + rand() * 0.055;
      leaf.moveTo(u + w * Math.cos(angle), v + w * Math.sin(angle));
      leaf.ellipse(u, v, w, w * 0.46, angle, 0, tau);
    }
    c.globalAlpha = 0.086;
    for (const [dx, dz] of [
      [0, 0],
      [-0.055, 0.02],
      [0.04, -0.05],
      [0.04, 0.06],
    ]) {
      c.save();
      c.translate(dx, dz);
      c.fill(shade);
      c.restore();
    }
  }

  c.save();
  c.translate(0.032, 0.02);
  c.globalAlpha = 0.35;
  for (const path of litter) c.fill(path);
  c.restore();
  c.globalAlpha = 0.95;
  litter.forEach((path, i) => {
    c.fillStyle = colors[i];
    c.fill(path);
  });
  c.restore();
}
