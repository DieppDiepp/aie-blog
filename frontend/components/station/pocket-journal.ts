import * as T from "three";
import type { Entry } from "./zones";

const navy = "#101f36",
  cream = "#fff2d6",
  orange = "#ff742d",
  gold = "#ebb86b";

// Two covers across the top, open spread below. Reuse one texture for
// the whole walk, reprinting only if the author's selected entry changes.
export function printIssue(c: CanvasRenderingContext2D, entry?: Entry) {
  function mark(x: number, y: number, size: number) {
    c.save();
    c.translate(x, y);
    c.transform(size, 0, -0.55 * size, size, 0, 0);
    c.fillStyle = orange;
    for (let i = 0; i < 3; i++) c.fillRect(i * 22, 0, 15, 40);
    c.restore();
  }
  c.fillStyle = navy;
  c.fillRect(0, 0, 512, 384);
  c.textAlign = "center";
  for (const x of [0, 256]) {
    c.strokeStyle = gold;
    c.lineWidth = 3;
    c.strokeRect(x + 12, 13, 232, 358);
    c.fillStyle = gold;
    c.font = "bold 13px sans-serif";
    c.fillText("AIENGINEERBLOG.COM", x + 128, 350);
  }
  c.fillStyle = gold;
  c.fillRect(249, 0, 14, 384);
  // Orbital seal on the rear board.
  c.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.ellipse(128, 177, 94, 44, (i * Math.PI) / 3, 0, 2 * Math.PI);
    c.stroke();
  }
  mark(109, 155, 1.1);
  mark(367, 28, 1.04);
  c.fillStyle = cream;
  c.font = "900 75px sans-serif";
  c.fillText("AI", 384, 135);
  c.font = "900 43px sans-serif";
  c.fillText("ENGINEER", 384, 181, 210);
  c.fillStyle = orange;
  c.font = "900 58px sans-serif";
  c.fillText("BLOG", 376, 232, 206);
  c.fillStyle = cream;
  c.fillRect(0, 384, 512, 384);
  c.textAlign = "left";
  for (const x of [0, 256]) {
    mark(x + 30, 408, 0.36);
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
  c.font = "bold 24px serif";
  column(entry?.title || "Trạm tri thức", 23, 29, 7);
  c.fillStyle = "#ad4717";
  c.font = "bold 16px sans-serif";
  c.fillText(
    entry?.minutes ? entry.minutes + " phút đọc" : "AI Engineer Blog",
    23,
    695,
  );
  c.fillStyle = navy;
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
    uv: number[] = [];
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
      for (const k of [0, 1, 2, 2, 1, 3]) {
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
      for (const k of [0, 1, 2, 2, 1, 3]) {
        const u = edge ? (k % 2) * 0.149 : 0.149;
        pos.push(
          s * u,
          0.002 + 0.01 * (k >> 1) + slope * u,
          edge ? edge * 0.11 : ((k % 2) - 0.5) * 0.22,
        );
        rgb.push(1, 0.76, 0.42);
        uv.push(0.1, 0.01);
      }
    }
    strip(0.006, -0.134, 0.012, 0.066, 0.013, 0xd34716);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const canvas =
    typeof document !== "undefined"
      ? document.createElement("canvas")
      : undefined;
  const ctx = canvas?.getContext("2d");
  const map = ctx ? new T.CanvasTexture(ctx.canvas) : null;
  if (ctx && map) {
    ctx.canvas.width = 512;
    ctx.canvas.height = 768;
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
  return Object.assign(book, {
    open(entry?: Entry) {
      if (!ctx || !map || (printed && entry === previous)) return;
      printIssue(ctx, entry);
      map.needsUpdate = true;
      previous = entry;
      printed = true;
    },
  });
}
