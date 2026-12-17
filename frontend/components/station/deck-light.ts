// Baked into the deck once. All positions and penumbra widths are in metres.
export function deckLight(c: CanvasRenderingContext2D, rand: () => number) {
  c.save();
  const tau = Math.PI * 2;
  const sun = c.createRadialGradient(-1, 9, 0, -1, 9, 8);
  sun.addColorStop(0, "rgba(255,224,169,0.22)");
  sun.addColorStop(1, "rgba(255,224,169,0)");
  c.fillStyle = sun;
  c.fillRect(-9, 1, 16, 16);
  c.fillStyle = "#1d2c52";

  // Match the plinth's shadow direction. A handful of offset impressions
  // soften the edges without filtering the entire texture.
  const engine = new Path2D();
  engine.arc(5.8, 3.2, 2.94, 0, tau);
  for (const side of [-1, 1]) {
    const x = side * 3.03 + 0.63;
    const length = side < 0 ? 8.45 : 10.2;
    const tip = x + length;
    const z = length * 0.55 - 2.75;
    engine.moveTo(x, -2.5);
    engine.bezierCurveTo(x + 2, -1.7, tip - 3, z - 0.3, tip, z);
    engine.lineTo(tip + 0.74, z + 0.05);
    engine.bezierCurveTo(tip - 2, z + 1.3, x + 3, -0.5, x, 0.35);
    engine.closePath();
  }
  c.globalAlpha = 0.032;
  for (let i = -3; i <= 3; i++) {
    c.save();
    c.translate(i * 0.035, ((i * 3) % 4) * 0.04);
    c.fill(engine);
    c.restore();
  }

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
    [-4.3, -17.3, 2.6],
    [-1.9, -19.8, 3.3],
    [2.4, -18.1, 2.9],
    [4.6, -16.4, 2.5],
    [0.72, -16, 2.1],
    [-2.3, -14.8, 1.78],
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
