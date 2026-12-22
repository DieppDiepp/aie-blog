import { bridges } from "./archipelago";
import { deckY } from "./deck-bounds";
import { scatter } from "./scatter";

// The end of the landing sheet holds one 288 × 96 half-panel, turned
// lengthwise. Mirror it across the centreline of all four causeways.
export const stripWidth = 128;
const halfWidth = 1.49;
export const plateY = deckY + 0.0075;
export const plateCount = (length: number) => Math.ceil(length / 0.5);

function tread(c: CanvasRenderingContext2D) {
  const random = scatter(205);
  const band = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string | CanvasGradient,
  ) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const stone = c.createLinearGradient(0, 0, 216, 28);
  stone.addColorStop(0, "#dcd3c2");
  stone.addColorStop(0.45, "#d1c9bb");
  stone.addColorStop(0.9, "#ccc6bb");
  stone.addColorStop(1, "#afa899");
  // The shader integrates the seam over a pixel. Carry porcelain into
  // both gutters so a grazing mip never picks up a second dark seam.
  band(-8, -16, 304, 128, "#394047");
  band(-8, -16, 220, 128, stone);
  for (let i = 0; i < 96; i++) {
    const bend = random();
    band(
      random() * 175,
      5 + random() * 85,
      4 + random() * 26,
      0.7,
      bend < 0.5 ? "#5634180b" : "#fff9ee33",
    );
  }
  // Slotted drain, rolled edge and seat for the real brass guide strip.
  band(211, 0, 3, 96, "#e7c797");
  band(214, 0, 17, 96, "#66676a");
  band(215, 0, 1, 96, "#c8bab0");
  for (let y = 3; y < 96; y += 8) {
    band(217, y, 12, 5, "#b3a89c");
    band(217, y, 12, 4, "#202831");
  }
  band(232, 0, 2, 96, "#ab7a49");
  band(251, 0, 45, 96, "#242c36");
  band(253, 1, 43, 93, "#71665d");
  band(254, 2, 42, 90, "#4c5259");
  band(255, 3, 2, 88, "#b28a5e");
  band(258, 4, 3, 86, "#272c31");
  // An inset light guide runs alongside the drain. Leave a dark
  // shoulder so a row of lights still reads as individual fixtures.
  band(260, 5, 7, 86, "#162029");
  band(261, 7, 5, 82, "#b3763e");
  band(262, 8, 3, 80, "#ffb456");
  band(263, 9, 1, 78, "#fff2bc");
  for (let j = 0; j < 5; j++) {
    band(273, 30 + 8 * j, 12, 4, "#938c7f");
    band(273, 29 + 8 * j, 12, 4, "#2e333d");
  }
  c.save();
  c.globalCompositeOperation = "destination-out";
  band(255, 6, 18, 84, "#00000013");
  band(259, 7, 9, 82, "#0000002c");
  band(262, 8, 3, 80, "#00000088");
  c.restore();
  // Captive fasteners sit in a dark recess with a sunlit lower lip.
  for (const x of [196, 277])
    for (const y of [15, 81]) {
      const disc = (r: number, dy: number, fill: string) => {
        c.beginPath();
        c.arc(x, y + dy, r, 0, 2 * Math.PI);
        c.fillStyle = fill;
        c.fill();
      };
      disc(5, 1, "#f7e5c8");
      disc(5, 0, "#39373b");
      disc(3.6, 0, "#a5937d");
      disc(1.8, 0, "#413c38");
    }
}

export function bridgePlates(
  c: CanvasRenderingContext2D,
  width: number,
  height: number,
  positions: number[],
  uv: number[],
  indices: number[],
  finishStrip: () => void,
) {
  const offset = width - stripWidth + 16;
  c.save();
  c.translate(offset, height - 8);
  c.rotate(-Math.PI / 2);
  tread(c);
  c.restore();
  // The corner outside the circular well emblem holds a single swatch
  // for the vermilion mark. Its outline comes from the actual geometry.
  c.fillStyle = "#ea5919";
  c.fillRect(8, 8, 24, 24);
  for (const { x, z, start, length } of bridges) {
    const count = plateCount(length);
    // Lay the three strokes on one panel. Use the same orientation when
    // facing each building and leave the landing inlay clear at the far end.
    const pitch = length / count;
    const center = start + (Math.floor(count / 3) + 0.5) * pitch;
    for (const mark of [-0.16, 0, 0.16]) {
      const j = positions.length / 3;
      for (const d of [-1, 1])
        for (const s of [-1, 1]) {
          const across = mark + s * 0.047 - d * 0.065;
          const distance = center + d * pitch * 0.36;
          positions.push(
            distance * x + across * z,
            deckY + 0.011,
            distance * z - across * x,
          );
          uv.push(20 / width, 1 - 20 / height);
        }
      indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
    }
    // Bound the emblem separately and keep diagonal strips under four
    // metres. One box over the whole span would also cover the piano.
    finishStrip();
    // One continuous strip per culling interval. The shader folds
    // its negative U values at whole panel numbers, leaving the
    // positive coordinates of the landing emblems untouched.
    const strips = Math.ceil(count / 8);
    for (let i = 0; i <= strips; i++) {
      const row = Math.min(i * 8, count);
      const base = positions.length / 3 - 3;
      const distance = start + (length * row) / count;
      for (const side of [-1, 0, 1]) {
        positions.push(
          distance * x + side * halfWidth * z,
          plateY,
          distance * z - side * halfWidth * x,
        );
        uv.push(-1 - row, (8 + 288 * Math.abs(side)) / height);
      }
      if (!row) continue;
      for (const j of [base, base + 1])
        indices.push(j, j + 3, j + 1, j + 1, j + 3, j + 4);
      finishStrip();
    }
  }
}

// Restore the atlas coordinate for consumers of Three's ray intersections.
export function bridgeHitU(encoded: number, width: number) {
  const t = 1 - Math.abs(((-1 - encoded) % 2) - 1);
  return (width - stripWidth + 16 + 96 * t) / width;
}
