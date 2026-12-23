import { piano } from "./piano-place";
import { table } from "./chess-place";
import type { Brush } from "./paint-paper";

// The unoccupied space below the drain in the upper left of the ground
// atlas holds two radial strips. Include 16 texels of padding on all sides.
export const brassBands = {
  recital: { y: 136, radius: 1.95, width: 0.31 },
  chess: { y: 216, radius: 2.56, width: 0.32 },
  height: 48,
  width: 224,
  sectors: 8,
} as const;

// Break the old circular course just under each band, so the brass
// border joins the light track instead of cutting through the stage.
export const lightTrack = 18.6;
export const lightPanels = 132;

function crossing(site: { x: number; z: number }, radius: number) {
  const d = Math.hypot(site.x, site.z);
  const angle = Math.atan2(site.z, site.x);
  const dt = Math.acos(
    (d * d + lightTrack ** 2 - radius ** 2) / (2 * d * lightTrack),
  );
  return [angle - dt, angle + dt];
}
const east = crossing(piano, brassBands.recital.radius);
const west = crossing(table, brassBands.chess.radius);

export function traceCourse(c: Brush, r: number) {
  if (r !== lightTrack) {
    c.arc(0, 0, r, 0, Math.PI * 2);
    return;
  }
  c.arc(0, 0, r, east[1], west[0]);
  c.moveTo(r * Math.cos(west[1]), r * Math.sin(west[1]));
  c.arc(0, 0, r, west[1], east[0] + Math.PI * 2);
}

export function stageInlay(c: Brush) {
  function block(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function diamond(x: number, y: number, w: number, h: number, color: string) {
    c.beginPath();
    c.moveTo(x - w, y);
    c.lineTo(x, y - h);
    c.lineTo(x + w, y);
    c.lineTo(x, y + h);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  for (const band of [brassBands.recital, brassBands.chess]) {
    c.save();
    c.translate(128, band.y);
    // Two rolled lips bracket a slim enamel trough. Continue the dark
    // end plates into the gutters so angular wrapping leaves no seam.
    block(-128, -40, 256, 80, "#201d22");
    block(-128, -20, 256, 40, "#b57438");
    block(-128, -19, 256, 37, "#ffdc8e");
    block(-128, -16, 256, 32, "#44312b");
    block(-128, -14, 256, 28, "#102438");
    if (band === brassBands.recital) {
      // A single octave, with the C/D and F/G/A groups in obsidian.
      for (let i = 0; i < 7; i++) {
        const x = 22 * i - 77;
        block(x, -12, 20, 24, "#a38862");
        block(x, -12, 20, 21, "#fff1cc");
        block(x, -12, 20, 3, "#e4bc7a");
      }
      for (const key of [1, 2, 4, 5, 6]) {
        const x = 22 * key - 77;
        block(x - 7, -13, 12, 16, "#392831");
        block(x - 6, -12, 10, 13, "#0d1726");
        block(x - 6, 1, 10, 2, "#45607f");
      }
    } else {
      // Two ranks of eight enamel squares. The far and near edges of the
      // dark squares catch different colours from the rim.
      for (let i = 0; i < 8; i++) {
        const x = 18 * i - 72;
        const y = i % 2 ? -12 : 0;
        block(x, -12, 18, 24, "#1c494e");
        block(x, -12, 18, 2, "#518a86");
        block(x, y, 18, 12, "#f5dcab");
        block(x, y + 9, 18, 3, "#bc8149");
      }
    }
    for (const side of [-1, 1]) {
      const x = 91 * side;
      diamond(x, 0, 11, 13, "#c57b3a");
      diamond(x, -1, 10, 11, "#ffe49f");
      diamond(x, 0, 7, 8, "#813e24");
      diamond(x, 0, 5, 6, "#fff6db");
      c.save();
      c.globalCompositeOperation = "destination-out";
      diamond(x, 0, 10, 11, "#00000048");
      diamond(x, 0, 5, 6, "#000000b0");
      c.restore();
    }
    c.restore();
  }
}
