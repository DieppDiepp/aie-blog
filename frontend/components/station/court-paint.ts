import type { Brush } from "./paint-paper";
import { stageInlay } from "./stage-inlay";
import { scatter } from "./scatter";
import { zones } from "./zones";
import { bridges } from "./archipelago";

export const innerDrain = zones.find((zone) => zone.id === "core")!.radius;
export const outerDrain = bridges[0].start;
export const courses = [24, 32, 40] as const;
export const depth = (outerDrain - innerDrain) / courses.length;

// Keep the centre of each waymark on one slab. The middle course is
// offset by half a bay, like a running bond around the well.
export function apron(c: Brush) {
  const random = scatter(352);
  const finishes = ["#c2b5a5", "#ccc1b2", "#c3bfbb", "#bfb8b0", "#b8b6b1"];
  c.beginPath();
  c.arc(0, 0, outerDrain, 0, Math.PI * 2);
  c.fillStyle = "#bcb4aa";
  c.fill();
  for (const [i, count] of courses.entries()) {
    const r = innerDrain + i * depth;
    const pitch = (2 * Math.PI) / count;
    for (let j = 0; j < count; j++) {
      const a = (j - (i === 1 ? 0 : 0.5)) * pitch;
      c.beginPath();
      c.arc(0, 0, r + depth, a, a + pitch);
      c.arc(0, 0, r, a + pitch, a, true);
      c.closePath();
      c.fillStyle = finishes[Math.floor(random() * finishes.length)];
      c.fill();
    }
  }
}

// The deck is circular. Its corners sit beyond the moat and shadow
// receivers. Keep sixteen pixels around each stamp for anisotropic mips.
export const plate = { x: 128, y: 48, width: 224, height: 64 };
export const drifts = { x: 1920, sparse: 128, dense: 1920, size: 224 };

function grille(c: Brush) {
  const band = (x: number, y: number, w: number, h: number, ink: string) => {
    c.fillStyle = ink;
    c.fillRect(x, y, w, h);
  };
  // Dark rolled edge, twin brass lips and one lit port per stanchion.
  // The slats repeat into both gutters exactly one panel pitch apart.
  band(0, 0, 256, 96, "#30282a");
  for (const side of [-1, 1]) {
    c.save();
    c.translate(plate.x, plate.y);
    c.scale(side, side);
    band(-128, 0, 256, 29, "#756154");
    band(-128, 23, 256, 4, "#de984d");
    band(-128, 25, 256, 2, "#ffe6a5");
    band(-128, 16, 256, 6, "#212631");
    band(-128, 0, 256, 16, "#8e8274");
    band(-128, 14, 256, 2, "#d9c2a4");
    c.restore();
  }
  for (let x = 0; x < 256; x += 8) {
    if (Math.abs(x + 4 - plate.x) < 32) continue;
    band(x + 1, 37, 6, 24, "#e2c29b");
    band(x + 1, 35, 5, 24, "#141f2a");
  }
  band(96, 27, 64, 42, "#d99547");
  band(98, 27, 60, 42, "#34333a");
  band(99, 31, 58, 34, "#101926");
  band(105, 35, 46, 26, "#8a4f2e");
  band(108, 38, 40, 20, "#ff9938");
  band(109, 42, 38, 12, "#fff1bc");
  for (const x of [101, 152])
    for (const y of [33, 60]) band(x, y, 3, 3, "#f7d499");
  // Alpha stores the lamp and its short falloff, like the landing dial.
  c.save();
  c.globalCompositeOperation = "destination-out";
  band(98, 26, 60, 44, "#0000001c");
  band(105, 34, 46, 28, "#00000042");
  band(109, 41, 38, 14, "#000000aa");
  c.restore();
}

function petals(c: Brush, y: number, count: number) {
  const random = scatter(39 + count);
  const ink = ["#e7491f", "#fc6b20", "#bc2d17", "#ffad32"];
  c.save();
  c.translate(drifts.x, y);
  c.clearRect(-128, -128, 256, 256);
  // A small amount of the edge colour under the cutout prevents
  // unassociated-alpha mip filtering from introducing a black fringe.
  c.fillStyle = "#ec592320";
  c.fillRect(-128, -128, 256, 256);
  for (let i = 0; i < count; i++) {
    const tuft = i >= 5;
    const x = tuft ? -28 + (random() - 0.5) * 94 : random() * 184 - 92;
    const z = tuft
      ? 34 + x * 0.42 + (random() - 0.5) * 52
      : random() * 184 - 92;
    const a = random() * Math.PI * 2;
    const w = 5 + random() * 5;
    const h = w * (0.36 + random() * 0.34);
    const leaf = new Path2D();
    leaf.moveTo(-w, 0);
    leaf.quadraticCurveTo(w * 0.21, -h * 1.6, w, -h * 0.27);
    leaf.quadraticCurveTo(w * 0.43, h * 1.9, -w, 0);
    c.save();
    c.translate(x + 1.8, z + 1);
    c.rotate(a);
    c.fillStyle = "#371c2390";
    c.fill(leaf);
    c.restore();
    c.save();
    c.translate(x, z);
    c.rotate(a);
    c.fillStyle = ink[i % ink.length];
    c.fill(leaf);
    c.beginPath();
    c.moveTo(-w, 0);
    c.quadraticCurveTo(w * 0.21, -h * 1.6, w, -h * 0.27);
    c.lineTo(0, -h * 0.24);
    c.fillStyle = "#ffce6dbe";
    c.fill();
    c.restore();
  }
  c.restore();
}

export function paintCourt(c: Brush) {
  c.save();
  grille(c);
  stageInlay(c);
  petals(c, drifts.sparse, 4);
  petals(c, drifts.dense, 18);
  c.restore();
}
