import * as T from "three";
import { spines, type Entry } from "./zones";

// The title and schematic live on the glass, not in a screen-space overlay.
// Paint only on selection. All coordinates below use a 512 × 680 design grid.
export function engraving() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1360;
  const c = canvas.getContext("2d")!;
  c.scale(2, 2);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const line = (...xy: number[]) => {
    c.beginPath();
    c.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
    c.stroke();
  };
  function container(x: number, y: number, w: number, h: number) {
    c.save();
    c.translate(x, y);
    const b = w * 0.4;
    c.fillStyle = "#783502";
    c.beginPath();
    c.moveTo(-w, 0);
    for (const [u, v] of [
      [0, -b],
      [w, 0],
      [w, h],
      [0, h + b],
      [-w, h],
      [-w, 0],
    ])
      c.lineTo(u, v);
    c.fill();
    c.stroke();
    line(-w, 0, 0, b, w, 0);
    line(0, b, 0, h + b);
    for (let i = 0; i < 16; i++) {
      const u = (i + 0.5) / 16;
      line(-w * u, b * (1 - u) + 6, -w * u, b * (1 - u) + h - 6);
    }
    for (const k of [0.08, 0.17, 0.49, 0.53, 0.85, 0.94])
      line(k * w, b * (1 - k) + 4, k * w, b * (1 - k) + h - 4);
    c.restore();
  }
  function node(x: number, y: number, r: number) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(x, y, 3, 0, Math.PI * 2);
    c.fill();
  }
  function diagram(title: string) {
    c.save();
    c.translate(256, 384);
    c.lineWidth = 1.5;
    c.strokeStyle = "#ffefc8";
    c.fillStyle = "#ffefc8";
    if (title === "DOCKER") {
      container(0, 33, 140, 60);
      container(0, -34, 140, 60);
      container(0, -101, 140, 60);
    } else if (title === "STORAGE") {
      for (let i = 0; i < 3; i++) {
        const y = -102 + i * 86;
        for (const v of [0, 51]) {
          c.beginPath();
          c.ellipse(0, y + v, 126, 34, 0, 0, Math.PI * 2);
          c.stroke();
        }
        for (const x of [-126, 126]) line(x, y, x, y + 51);
        for (let j = 0; j < 6; j++)
          line(-12 + j * 6, y + 43, -12 + j * 6, y + 58);
      }
    } else if (title === "CI / CD") {
      line(-106, -130, -106, 65, 0, 130, 106, 65, 106, -130);
      line(-106, -80, 0, -16, 106, -80);
      line(0, -16, 0, 130);
      for (const [x, y] of [
        [-106, -80],
        [0, -16],
        [106, -80],
        [0, 130],
        [-106, 65],
        [106, 65],
      ])
        node(x, y, 17);
    } else if (title === "TUNNEL") {
      for (let i = -4; i <= 4; i++) {
        c.beginPath();
        c.ellipse(i * 23, -i * 11, 65, 105, -0.42, 0, Math.PI * 2);
        c.stroke();
      }
      line(-180, 86, 180, -86);
    } else {
      node(0, 0, 128);
      line(-128, 0, 128, 0);
      for (const w of [46, 92, 122]) {
        c.beginPath();
        c.ellipse(0, 0, w, 128, 0, 0, Math.PI * 2);
        c.stroke();
      }
      for (const y of [-62, 62]) line(-111, y, 111, y);
      for (let i = 0; i < 5; i++) {
        const a = 1.2566 * i;
        node(128 * Math.sin(a), 128 * Math.cos(a), 13);
      }
    }
    c.restore();
  }
  function write(entry: Entry, index: number) {
    const title = spines[entry.slug] || "AIE";
    const fill = c.createLinearGradient(0, 0, 310, 680);
    ["#ffbb3e", "#a24e06", "#4b2107", "#723103", "#eb8f0c"].forEach((v, i) =>
      fill.addColorStop(i / 4, v),
    );
    c.fillStyle = fill;
    c.fillRect(0, 0, 512, 680);
    c.fillStyle = "#fff09d33";
    for (let x = 21; x < 500; x += 14)
      for (let y = 22; y < 665; y += 14) c.fillRect(x, y, 1.1, 1.1);
    c.save();
    c.lineWidth = 2;
    c.strokeStyle = "#ffc35c";
    c.shadowBlur = 24;
    c.shadowColor = "#ff9500";
    line(
      12,
      43,
      43,
      12,
      470,
      12,
      500,
      42,
      500,
      638,
      470,
      668,
      42,
      668,
      12,
      638,
      12,
      43,
    );
    for (const i of [23, 488])
      for (let j = 0; j < 19; j++) line(i, 185 + j * 16, i + 3, 185 + j * 16);
    c.strokeStyle = "#ffdb87";
    line(44, 181, 463, 181);
    line(44, 567, 463, 567);
    c.fillStyle = "#fff9da";
    c.font = "bold 22px monospace";
    c.fillText("AIE / " + String(index + 1).padStart(2, "0"), 45, 77);
    c.font = "bold 65px Arial,sans-serif";
    c.fillText(title, 42, 150, 420);
    c.font = "bold 18px monospace";
    c.fillText("///   KNOWLEDGE STATION", 45, 621);
    for (let i = 0; i < 24; i++)
      c.fillRect(370 + i * 4, 601, i % 3 ? 1 : 3, 21);
    c.shadowBlur = 8;
    diagram(title);
    c.restore();
    texture.needsUpdate = true;
  }
  return { texture, write };
}
