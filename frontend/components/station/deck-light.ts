import { lampRadius } from "./deck-bounds";
import { zones } from "./zones";

const tau = Math.PI * 2;
// Project along the directional light at (-16, 24, -9) onto y = -0.078.
const sunX = 16 / 24;
const sunZ = 9 / 24;
const shadeColor = "#1d3054";

function structures(c: CanvasRenderingContext2D) {
  // Sample a small disk in deck coordinates. The roof edges are softer
  // than the feet. Reuse each silhouette, with no full-texture blur.
  function cast(path: Path2D, opacity: number, spread: number) {
    c.save();
    c.fillStyle = shadeColor;
    c.globalAlpha = 1 - (1 - opacity) ** (1 / 9);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = spread * Math.sqrt(i / 8);
      c.save();
      c.translate(r * Math.cos(a), r * Math.sin(a));
      c.fill(path);
      c.restore();
    }
    c.restore();
  }

  function disk(path: Path2D, height: number, radius: number) {
    const x = sunX * (height + 0.078);
    const z = sunZ * (height + 0.078);
    path.moveTo(x + radius, z);
    path.arc(x, z, radius, 0, tau);
  }

  for (const { x, z, id } of zones) {
    c.save();
    c.translate(x, z);
    const foot = new Path2D();
    const roof = new Path2D();
    if (id === "core") {
      // The open motor admits sunlight between plinth and cap. Only the
      // high sail on the right casts beyond the footprint or the cap.
      disk(foot, 0.68, 4.85);
      disk(roof, 6.49, 2.92);
      roof.moveTo(3, -1.8);
      roof.bezierCurveTo(6.3, -0.56, 9.4, 1.47, 11.84, 2.19);
      roof.bezierCurveTo(9.33, 2.62, 6.91, 1.06, 3, 0.12);
      roof.closePath();

      // The guard rail admits most of the sun between the posts.
      c.save();
      c.strokeStyle = shadeColor;
      c.globalAlpha = 0.28;
      c.lineWidth = 0.086;
      c.beginPath();
      c.arc(1.54 * sunX, 1.54 * sunZ, 4.74, 0, tau);
      for (let i = 0; i < 24; i++) {
        const a = (i * tau) / 24;
        const u = 4.74 * Math.sin(a);
        const v = 4.74 * Math.cos(a);
        c.moveTo(u + 0.76 * sunX, v + 0.76 * sunZ);
        c.lineTo(u + 1.54 * sunX, v + 1.54 * sunZ);
      }
      c.stroke();
      c.restore();
    } else {
      disk(foot, 0.41, 3.56);
      if (id === "sky") {
        // Oblique projection of the glass hemisphere.
        const r = 3.48;
        roof.ellipse(
          sunX * 0.5,
          sunZ * 0.5,
          r * Math.hypot(1, sunX, sunZ),
          r,
          Math.atan2(sunZ, sunX),
          0,
          tau,
        );
      } else {
        disk(roof, 3.89, 3.53);
      }
    }
    cast(foot, 0.28, 0.048);
    cast(roof, id === "sky" ? 0.17 : 0.35, 0.18);
    c.restore();
  }

  // Lamp shadows in the planted strip. Keep the shafts in a single stroke.
  c.save();
  c.strokeStyle = shadeColor;
  c.globalAlpha = 0.32;
  c.lineWidth = 0.115;
  c.lineCap = "round";
  const lanterns = new Path2D();
  c.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24;
    const x = lampRadius * Math.sin(a) + 2.82 * Math.cos(a);
    const z = lampRadius * Math.cos(a) - 2.82 * Math.sin(a);
    c.moveTo(x, z);
    const u = x + 3.5 * sunX;
    const v = z + 3.5 * sunZ;
    c.lineTo(u, v);
    lanterns.moveTo(u + 0.19, v);
    lanterns.arc(u, v, 0.19, 0, tau);
  }
  c.stroke();
  c.fillStyle = shadeColor;
  c.fill(lanterns);
  c.restore();
}

function reflectedLight(c: CanvasRenderingContext2D) {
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
export function deckLight(c: CanvasRenderingContext2D, rand: () => number) {
  c.save();
  const sun = c.createRadialGradient(-1, 9, 0, -1, 9, 8);
  sun.addColorStop(0, "rgba(255,224,169,0.22)");
  sun.addColorStop(1, "rgba(255,224,169,0)");
  c.fillStyle = sun;
  c.fillRect(-9, 1, 16, 16);
  structures(c);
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
