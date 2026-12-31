import * as T from "three";
import type { Entry } from "./zones";

const navy = "#101f36",
  cream = "#fff2d6",
  orange = "#ff742d",
  gold = "#ebb86b";

function mark(c: CanvasRenderingContext2D, x: number, y: number, size: number) {
  c.save();
  c.translate(x, y);
  c.transform(size, 0, -0.55 * size, size, 0, 0);
  c.fillStyle = orange;
  for (let i = 0; i < 3; i++) c.fillRect(i * 22, 0, 15, 40);
  c.restore();
}

// The first use of each font size can be expensive. Yield between sizes
// so the walk can paint a line at a time without a worker or a second atlas.
function* printCover(c: CanvasRenderingContext2D) {
  // A single cloth wrapper, creased at the spine. Keep the large
  // masthead above the thumb, where it survives a distant mip level.
  const cloth = c.createLinearGradient(0, 0, 0, 384);
  cloth.addColorStop(0, "#234661");
  cloth.addColorStop(0.44, navy);
  cloth.addColorStop(0.74, "#0a1a32");
  cloth.addColorStop(1, "#25435b");
  c.fillStyle = cloth;
  c.fillRect(0, 0, 512, 384);
  c.textAlign = "center";
  for (const x of [0, 256]) {
    c.strokeStyle = gold;
    c.lineWidth = 3;
    c.strokeRect(x + 12, 13, 232, 358);
    c.lineWidth = 1;
    c.strokeRect(x + 17, 18, 222, 348);
    c.fillStyle = cream;
    for (const side of [12, 244]) {
      for (const y of [13, 371]) {
        c.save();
        c.translate(x + side, y);
        c.rotate(Math.PI / 4);
        c.fillRect(-4, -4, 8, 8);
        c.restore();
      }
    }
    c.fillStyle = gold;
    c.font = "bold 13px sans-serif";
    c.fillText("AIENGINEERBLOG.COM", x + 128, 350);
  }
  yield;
  c.fillStyle = "#925331";
  c.fillRect(249, 0, 14, 384);
  c.fillStyle = gold;
  c.fillRect(253, 0, 6, 384);
  for (const y of [33, 48, 333, 348]) c.fillRect(247, y, 18, 5);
  // The reverse carries the observatory seal and its hour divisions.
  c.save();
  c.translate(128, 177);
  for (let i = 0; i < 36; i++) {
    c.fillRect(-1, -100, 2, i % 3 ? 4 : 12);
    c.rotate(Math.PI / 18);
  }
  c.restore();
  c.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.ellipse(128, 177, 83, 39, (i * Math.PI) / 3, 0, 2 * Math.PI);
    c.stroke();
  }
  // The three sails and the inverted keel echo the station cover.
  for (const x of [128, 384]) {
    c.fillStyle = gold;
    c.fillRect(x - 86, 299, 172, 1);
    c.beginPath();
    c.moveTo(x - 55, 295);
    c.quadraticCurveTo(x, 282, x + 55, 295);
    c.lineTo(x + 17, 307);
    c.lineTo(x, 323);
    c.lineTo(x - 17, 307);
    c.closePath();
    c.fill();
    c.fillStyle = navy;
    c.fillRect(x - 38, 295, 76, 3);
    c.fillStyle = cream;
    for (let i = 0; i < 3; i++) {
      const base = x - 26 + i * 18;
      c.beginPath();
      c.moveTo(base, 286);
      c.quadraticCurveTo(base + 11, 281, base + 17, 263 - i * 10);
      c.lineTo(base + 13, 286);
      c.fill();
    }
  }
  mark(c, 109, 155, 1.1);
  mark(c, 367, 28, 1.04);
  c.fillStyle = cream;
  c.font = "900 75px sans-serif";
  c.fillText("AI", 384, 135);
  yield;
  c.font = "900 43px sans-serif";
  c.fillText("ENGINEER", 384, 181, 210);
  yield;
  c.fillStyle = orange;
  c.font = "900 58px sans-serif";
  c.fillText("BLOG", 384, 232, 206);
  yield;
}

// The top half is the fixed jacket. Only update the bottom half when
// the reader changes articles, even when opening the journal manually.
function* printIssue(
  c: CanvasRenderingContext2D,
  entry: Entry | undefined,
  bound: boolean,
) {
  if (!bound) yield* printCover(c);
  const paper = c.createLinearGradient(0, 0, 512, 0);
  paper.addColorStop(0, "#dfc198");
  paper.addColorStop(0.025, cream);
  paper.addColorStop(0.43, cream);
  paper.addColorStop(0.5, "#c39669");
  paper.addColorStop(0.57, cream);
  paper.addColorStop(0.975, cream);
  paper.addColorStop(1, "#dfc198");
  c.fillStyle = paper;
  c.fillRect(0, 384, 512, 384);
  c.textAlign = "left";
  for (const x of [0, 256]) {
    mark(c, x + 30, 408, 0.36);
    c.font = "bold 14px sans-serif";
    c.fillStyle = navy;
    c.fillText("AI ENGINEER BLOG", x + 57, 421, 173);
    c.fillStyle = gold;
    c.fillRect(x + 22, 434, 212, 2);
    c.fillRect(x + 22, 719, 212, 2);
    c.fillStyle = navy;
    c.fillText(x ? "02" : "01", x + 117, 747);
  }
  function column(copy: string, x: number, step: number, rows: number) {
    const words = copy.trim().split(/\s+/);
    let k = 0;
    for (let i = 0; i < rows && k < words.length; i++) {
      let line = words[k++];
      while (
        k < words.length &&
        c.measureText(line + " " + words[k]).width <= 210
      )
        line += " " + words[k++];
      if (i === rows - 1 && k < words.length) line += "…";
      c.fillText(line, x, 471 + i * step, 210);
    }
  }
  yield;
  c.font = "bold 24px serif";
  column(entry?.title || "Trạm tri thức", 23, 29, 7);
  yield;
  c.fillStyle = "#ad4717";
  c.font = "bold 16px sans-serif";
  c.fillText(
    entry?.minutes ? entry.minutes + " phút đọc" : "AI Engineer Blog",
    23,
    695,
  );
  c.fillStyle = navy;
  yield;
  c.font = "16px serif";
  column(entry?.summary || "aiengineerblog.com", 279, 20, 12);
}

// Metres in the book's local frame, shared with the folded shadow.
export const journalCover = {
  width: 0.156,
  halfHeight: 0.116,
  slope: 0.27,
} as const;

export function journal() {
  const pos: number[] = [],
    rgb: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  function quad() {
    const i = pos.length / 3;
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  const ink = new T.Color();
  const { width, halfHeight: h, slope } = journalCover;
  // z runs from the foot of each page to its head. The reader sees
  // positive x on the left; the camera facing the cover sees it on the right.
  for (const s of [-1, 1]) {
    function strip(
      x: number,
      z: number,
      w: number,
      h: number,
      y: number,
      color: number,
      cover?: boolean,
    ) {
      ink.setHex(color);
      quad();
      for (let k = 0; k < 4; k++) {
        const i = k % 2,
          j = k >> 1,
          u = x + i * w;
        pos.push(s * u, y + slope * u, z + j * h);
        rgb.push(ink.r, ink.g, ink.b);
        if (cover === undefined) uv.push(0.1, 0.01);
        else
          uv.push(
            0.5 + (cover ? s : -s) * (0.003 + 0.494 * i),
            (cover ? 0.5 : 0) + 0.002 + 0.496 * j,
          );
      }
    }
    strip(0, -h, width, 2 * h, 0, 0xffffff, true);
    strip(0, -h, width, 2 * h, 0.002, 0xbe8432);
    strip(0, -0.11, 0.149, 0.22, 0.012, 0xffffff, false);
    // Bind the fore-edge and both ends of the page block.
    for (const edge of [-1, 0, 1]) {
      quad();
      for (let k = 0; k < 4; k++) {
        const u = edge ? (k % 2) * 0.149 : 0.149;
        pos.push(
          s * u,
          0.002 + 0.01 * (k >> 1) + slope * u,
          edge ? edge * 0.11 : ((k % 2) - 0.5) * 0.22,
        );
        if (k < 2) rgb.push(0.55, 0.31, 0.13);
        else rgb.push(1, 0.85, 0.59);
        uv.push(0.1, 0.01);
      }
    }
    strip(0.006, -0.134, 0.012, 0.066, 0.013, 0xd34716);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setIndex(indices);
  g.setAttribute(
    "color",
    new T.Uint8BufferAttribute(rgb.map((v) => Math.round(v * 255)), 3, true),
  );
  g.setAttribute(
    "uv",
    new T.Uint16BufferAttribute(uv.map((v) => Math.round(v * 65535)), 2, true),
  );
  g.computeBoundingSphere();
  const canvas =
    typeof document !== "undefined"
      ? document.createElement("canvas")
      : undefined;
  if (canvas) {
    canvas.width = 512;
    canvas.height = 768;
  }
  const ctx = canvas?.getContext("2d");
  const map = ctx ? new T.CanvasTexture(ctx.canvas) : null;
  if (map) {
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
  }
  const book = new T.Mesh(
    g,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, map }),
  );
  book.name = "Pocket journal";
  let previous: Entry | undefined;
  let printed = false;
  let press: ReturnType<typeof printIssue> | undefined;
  function prepare(entry?: Entry, immediate = false) {
    if (!ctx || !map) return true;
    if (entry !== previous || (!printed && !press)) {
      previous = entry;
      press = printIssue(ctx, entry, printed);
    }
    if (!press) return true;
    // Manual pickup or an overloaded GPU can beat the forecast. Finish
    // the current issue in place, never upload a partially drawn page.
    while (!press.next().done) {
      if (!immediate) return false;
    }
    press = undefined;
    printed = true;
    map.needsUpdate = true;
    return true;
  }
  return Object.assign(book, {
    prepare,
    open(entry?: Entry) {
      prepare(entry, true);
    },
  });
}
