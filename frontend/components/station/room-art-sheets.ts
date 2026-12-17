import { labChart, labComparison } from "./lab-chart";
import { paintAttention, surfaces, type Surface } from "./attention-desk";
import * as T from "three";
import type { Room } from "./zones";
export type Interior = Exclude<Room, "home" | "core">;

// A single mipmapped sheet for this visit. All dimensions are pixels,
// with a gutter around each insert to protect lettering at the doorway.
export const tiles = {
  floor: [0, 0, 512, 512],
  board: [512, 0, 512, 280],
  code: [512, 288, 256, 152],
  graph: [768, 288, 256, 152],
  name: [512, 448, 250, 60],
  wood: [0, 520, 1024, 300],
  notes: [0, 828, 256, 184],
  rack: [264, 828, 512, 184],
} as const;

// Update the same canvases and GPU textures on a word change. The atlas
// and the close-up must agree when the lens pulls back from the screen.
export function writeStudy(texture: T.Texture, row: number, detail?: Surface) {
  const c = (texture.image as HTMLCanvasElement)?.getContext?.("2d");
  if (!c) return;
  for (const tile of surfaces) {
    if (detail && tile !== detail) continue;
    c.save();
    if (detail) {
      const width = tiles[tile][2];
      c.setTransform(1024 / width, 0, 0, 1024 / width, 0, 0);
    } else c.setTransform(1, 0, 0, 1, tiles[tile][0], tiles[tile][1]);
    paintAttention(c, tile, row);
    c.restore();
  }
  texture.needsUpdate = true;
}
export function roomSheet(id: Interior, detail?: Surface, row = 0) {
  const canvas = document.createElement("canvas");
  const [left, top, width, height] = detail
    ? tiles[detail]
    : [0, 0, 1024, 1024];
  const scale = 1024 / width;
  canvas.width = 1024;
  canvas.height = height * scale;
  const c = canvas.getContext("2d")!;
  c.scale(scale, scale);
  c.translate(-left, -top);
  let seed = 391;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const lab = id === "lab",
    sky = id === "sky",
    desk = id === "desk";
  function print(tile: keyof typeof tiles, tint: string, paint: () => void) {
    if (detail && tile !== detail) return;
    const [x, y, w, h] = tiles[tile];
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    c.fillStyle = tint;
    c.fillRect(0, 0, w, h);
    paint();
    c.restore();
  }
  function dot(x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  function path(points: number[], color: string, width = 1) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let j = 2; j < points.length; j += 2)
      c.lineTo(points[j], points[j + 1]);
    c.stroke();
  }
  function spill(x: number, y: number, rx: number, ry: number, fill: string) {
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    const g = c.createRadialGradient(0, 0, 0.2, 0, 0, 1);
    g.addColorStop(0, fill);
    g.addColorStop(1, "transparent");
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  const labInk = "#b7d9df",
    orange = "#f39032",
    dark = "#243746",
    ink = lab || sky ? labInk : dark;
  print("floor", desk ? "#685044" : sky ? "#223044" : "#464c50", () => {
    for (let j = 0; j < 512; j += desk ? 16 : 48) {
      for (
        let k = -Math.floor(rand() * 3) * (desk ? 35 : 0);
        k < 512;
        k += desk ? 122 : 48
      ) {
        const w = desk ? 122 : 48,
          h = desk ? 16 : 48;
        c.fillStyle = rand() > 0.5 ? "#ffffff08" : "#100f1814";
        c.fillRect(k, j, w, h);
        path([k, j + h, k, j, k + w, j], "#090e1d83", 1);
        path([k, j + h - 1, k + w - 1, j + h - 1], "#e2d3b620", 1);
      }
    }
    for (let j = 0; j < 1600; j++) {
      c.fillStyle = rand() > 0.4 ? "#391e1722" : "#e5c0840e";
      c.fillRect(rand() * 512, rand() * 512, rand() * 36, 0.7);
    }
    // Inlaid brass and the broad contact shadows under the bench and cabinets.
    for (const r of [183, 186, 221, 223]) {
      c.strokeStyle = "#c09c66";
      c.lineWidth = r === 183 ? 1.5 : 0.7;
      c.beginPath();
      c.arc(256, 256, r, 0, Math.PI * 2);
      c.stroke();
    }
    for (let j = 0; j < 16; j++) {
      c.save();
      c.translate(256, 256);
      c.rotate((Math.PI * j) / 8);
      c.fillStyle = "#d5b676";
      c.fillRect(-1, 184, 2, 9);
      c.restore();
    }
    spill(256, 144, 188, 83, "#100d17dd");
    for (const x of [170, 342]) spill(x, 151, 44, 56, "#0c0e1ac9");
    spill(245, 273, 210, 132, "#ffda9d2b");
    const edge = c.createRadialGradient(256, 256, 166, 256, 256, 258);
    edge.addColorStop(0, "#0d121700");
    edge.addColorStop(1, "#11151ae2");
    c.fillStyle = edge;
    c.fillRect(0, 0, 512, 512);
  });
  print("wood", lab ? "#868c92" : "#ae7044", () => {
    for (let i = 0; i < 4700; i++) {
      const x = rand() * 1080 - 100,
        y = rand() * 300;
      c.fillStyle = rand() < 0.35 ? "#2c1c1930" : "#f9da971f";
      c.fillRect(x, y, 20 + rand() * 145, 0.4 + rand());
    }
    for (const y of [75, 150, 225]) path([0, y, 1024, y], "#380f0e5b", 1);
    spill(767, 169, 355, 215, "#ffca836d");
    if (desk) {
      spill(311, 85, 166, 78, "#391f1bd6");
      spill(515, 202, 204, 87, "#492821b8");
      spill(837, 97, 99, 73, "#1e1c1cd2");
    }
  });
  function graph(offsetX: number, offsetY: number, scale: number) {
    c.save();
    c.translate(offsetX, offsetY);
    c.scale(scale, scale);
    for (const x of [0, 1, 2])
      for (const y of [0, 1, 2]) {
        path(
          [18, 22 + 40 * x, 103, 18 + 43 * y, 189, 43 + 35 * x],
          "#638ba1",
          1.5,
        );
      }
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++) {
        if (j === 2 && k === 2) continue;
        const x = [18, 103, 189][j],
          y = [22 + 40 * k, 18 + 43 * k, 43 + 35 * k][j];
        dot(x, y, 10, "#253747");
        dot(x, y, 7, j === 1 ? orange : "#97c8cc");
      }
    c.restore();
  }
  if (lab) {
    print("board", "#132636", () => labChart(c));
    print("graph", "#132636", () => labComparison(c));
  } else if (id === "plaza") {
    // Brass and indigo ex-libris above the file. Keep the lower part
    // pictorial, since it also sits behind the open carousel on phones.
    print("code", "#122e39", () => {
      c.strokeStyle = "#c58e53";
      c.strokeRect(4, 4, 248, 144);
      c.strokeRect(7, 7, 242, 138);
      const brass = "#e9b974";
      c.textAlign = "center";
      c.fillStyle = brass;
      c.font = "bold 9px monospace";
      c.fillText("A  I  E     /     0 4", 128, 27);
      c.fillStyle = "#ffebbf";
      c.font = 'bold 31px "Newsreader Variable", Georgia, serif';
      c.fillText("Thư viện", 128, 59);
      c.strokeStyle = brass;
      for (let i = 0; i < 12; i++) {
        const t = i / 11;
        c.beginPath();
        c.moveTo(20, 89 + t * 44);
        c.bezierCurveTo(52, 135 - 50 * t, 92, 60 + 44 * t, 128, 90 + 30 * t);
        c.bezierCurveTo(164, 60 + 44 * t, 204, 135 - 50 * t, 236, 89 + t * 44);
        c.lineWidth = 0.75;
        c.stroke();
      }
      for (const x of [19, 237]) {
        path([x, 24, x, 73], brass);
        dot(x, 76, 2, brass);
      }
      path([63, 132, 193, 132], brass);
    });
    print("board", "#163444", () => {
      // Section through the library drive. The teeth and detents match
      // the working brass parts in front of this drawing.
      for (let x = 0; x < 512; x += 16) path([x, 0, x, 280], "#56809342");
      for (let y = 0; y < 280; y += 16) path([0, y, 512, y], "#56809342");
      c.fillStyle = "#f2e4bd";
      c.font = "bold 20px monospace";
      c.fillText("04   /   THƯ VIỆN", 25, 37);
      c.fillStyle = "#ffb166";
      c.fillText("AIE", 449, 37);
      path([24, 52, 488, 52], "#b6d7d3");
      for (const [x, r, teeth] of [
        [135, 80, 64],
        [235, 20, 16],
      ]) {
        c.save();
        c.translate(x, 161);
        for (let i = 0; i < teeth; i++) {
          c.rotate((2 * Math.PI) / teeth);
          c.fillStyle = i % 8 ? "#d9cfad" : "#ff9c54";
          c.fillRect(-1.6, r - 4, 3.2, 6);
          if (i % 8 === 0) path([0, 9, 0, r - 7], "#98c6c7", 2);
        }
        for (const radius of [6, r - 4, r - 10]) {
          c.beginPath();
          c.arc(0, 0, radius, 0, Math.PI * 2);
          c.strokeStyle = "#fee4ba";
          c.lineWidth = 1.5;
          c.stroke();
        }
        c.restore();
      }
      path([168, 125, 212, 81, 281, 81], "#f1b46e", 1.5);
      dot(168, 125, 3, "#f1b46e");
      path([235, 161, 258, 190, 281, 190], "#f1b46e", 1.5);
      dot(235, 161, 3, "#f1b46e");
      c.font = "bold 21px sans-serif";
      c.fillStyle = "#ffe6bb";
      c.fillText("Mâm 64 răng", 292, 89);
      c.fillText("Bánh dẫn 16 răng", 292, 198, 188);
      c.font = "17px sans-serif";
      c.fillStyle = "#b5d6df";
      c.fillText("Mỗi nấc xoay 45°", 293, 116);
      c.fillText("Xoay nửa vòng", 293, 225);
      spill(256, 0, 260, 91, "#ffbf702b");
    });
  } else if (sky)
    print("board", "#132636", () => {
      c.fillStyle = ink;
      c.font = "bold 18px monospace";
      c.fillText("03    ORBITS", 25, 38);
      for (let j = 0; j < 3; j++)
        path([440 + j * 14, 38, 451 + j * 14, 19], "#e66c21", 7);
      path([22, 52, 490, 52], ink);
      graph(24, 68, 1.06);
      path([280, 69, 280, 193, 475, 193], ink, 2);
      const curve: number[] = [];
      for (let j = 0; j <= 38; j++) {
        const t = j / 38;
        const x = 280 + 190 * t,
          y = 193 - 104 * Math.exp(-20 * (t - 0.5) ** 2);
        curve.push(x, y);
        if (j % 4 === 0) dot(x, y, 3, ink);
      }
      path(curve, "#cd622c", 3);
      c.fillStyle = ink;
      c.font = "19px monospace";
      c.fillText("T² = 4π²a³ / GM", 27, 238);
      spill(246, 0, 260, 100, "#ffbf7044");
    });
  print("name", "#dbae70", () => {
    c.strokeStyle = "#7f5437";
    c.strokeRect(9, 8, 232, 44);
    c.font = "bold 27px serif";
    c.textAlign = "center";
    c.fillStyle = "#3d2514";
    c.fillText(
      { desk: "NGUYÊN", plaza: "THƯ VIỆN", lab: "PHYSICS", sky: "ORBITAL" }[id],
      125,
      40,
    );
  });
  if (!desk)
    print("notes", "#fff2d8", () => {
      for (let j = 0; j < 24; j++) path([0, j * 9, 256, j * 9], "#7996aa56");
      for (let j = 0; j < 29; j++) path([j * 9, 0, j * 9, 184], "#7996aa56");
      path([128, 0, 128, 184], "#be9b77", 3);
      graph(16, 14, 0.49);
      c.fillStyle = dark;
      c.font = "bold 9px monospace";
      c.fillText("INDEX", 16, 88);
      c.fillText("AIE / 01", 141, 24);
      c.font = "8px monospace";
      const leftPage = ["01   Hạ tầng", "02   Dữ liệu", "03   Mô hình"];
      const rightPage = [
        "DNS / TLS",
        "Cloudflare Tunnel",
        "Docker",
        "GitHub Actions",
        "MinIO / R2",
      ];
      leftPage.forEach((line, i) => c.fillText(line, 16, 107 + i * 18));
      rightPage.forEach((line, i) => c.fillText(line, 141, 43 + i * 18));
      path([141, 29, 223, 29], "#be6737", 1);
    });
  print("rack", "#151d21", () => {
    for (let j = 0; j < 4; j++) {
      const y = 45 * j;
      c.fillStyle = "#38424b";
      c.fillRect(0, y + 2, 512, 39);
      for (let i = 0; i < 36; i++) {
        c.fillStyle = "#12161c";
        c.fillRect(i * 8 + 44, y + 10, 5, 24);
      }
      for (let i = 0; i < 12; i++) {
        c.fillStyle = rand() < 0.8 ? "#cffe72" : "#52745c";
        c.fillRect(i * 12 + 347, y + 16, 7, 7);
      }
      dot(18, y + 20, 5, orange);
    }
  });
  const texture = new T.CanvasTexture(canvas);
  if (desk) writeStudy(texture, row, detail);
  // Remap the existing atlas UVs to this single higher-resolution insert.
  texture.repeat.set(1024 / width, 1024 / height);
  texture.offset.set(-left / width, (top + height - 1024) / height);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
