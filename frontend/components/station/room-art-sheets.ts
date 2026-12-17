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

export function roomSheet(id: Interior, detail?: keyof typeof tiles) {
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
  print("board", lab || sky ? "#132636" : "#f3dec0", () => {
    c.fillStyle = ink;
    c.font = "bold 18px monospace";
    c.fillText(
      {
        desk: "01    ATTENTION",
        lab: "02    PHYSICS QA",
        sky: "03    ORBITS",
        plaza: "04    FIELD NOTES",
      }[id],
      25,
      38,
    );
    for (let j = 0; j < 3; j++)
      path([440 + j * 14, 38, 451 + j * 14, 19], "#e66c21", 7);
    path([22, 52, 490, 52], ink);
    graph(24, 68, 1.06);
    path([280, 69, 280, 193, 475, 193], ink, 2);
    const curve: number[] = [];
    for (let j = 0; j <= 38; j++) {
      const t = j / 38;
      const x = 280 + 190 * t,
        y =
          193 - 104 * (lab ? 4 * t * (1 - t) : Math.exp(-20 * (t - 0.5) ** 2));
      curve.push(x, y);
      if (j % 4 === 0) dot(x, y, 3, ink);
    }
    path(curve, lab ? "#ffc773" : "#cd622c", 3);
    c.fillStyle = ink;
    c.font = "19px monospace";
    c.fillText(
      lab
        ? "y = v₀ sin(θ)t − ½gt²"
        : sky
          ? "T² = 4π²a³ / GM"
          : desk
            ? "A = softmax(QKᵀ / √d) V"
            : "f(x) = e⁻ˣ²",
      27,
      238,
    );
    spill(246, 0, 260, 100, "#ffbf7044");
  });
  print("graph", "#1c2231", () => {
    c.fillStyle = "#e9d0ad";
    c.font = "bold 11px monospace";
    c.fillText("MODEL GRAPH", 14, 19);
    graph(20, 24, 1);
  });
  print("code", "#16222e", () => {
    c.fillStyle = "#415064";
    c.fillRect(0, 0, 256, 14);
    c.fillStyle = "#263142";
    c.fillRect(0, 14, 49, 138);
    for (const x of [9, 18, 27]) dot(x, 7, 2.5, x === 9 ? orange : "#d9dbb4");
    c.font = "bold 9px monospace";
    const lines = [
      "import torch",
      "torch.manual_seed(42)",
      "",
      "def attention(q, k, v):",
      "    d = q.size(-1)",
      "    w = q @ k.T / d**0.5",
      "    p = w.softmax(-1)",
      "    return p @ v",
      "",
      "q, k, v = torch.randn(3, 4, 8)",
      "y = attention(q, k, v)",
      "print(y.shape)  # [4, 8]",
    ];
    lines.forEach((line, i) => {
      c.fillStyle = ["#fcbd89", "#ac9fe2", "#7ecccc", "#f4e5b1"][i % 4];
      c.fillText(line, 58, 27 + i * 10.5);
      c.fillStyle = "#90c5d0";
      c.fillRect(9, 23 + i * 10.5, 2, 3);
      c.fillStyle = "#728490";
      c.fillRect(14, 23 + i * 10.5, 8 + ((i * 7) % 20), 2);
    });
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
  print("notes", "#fff2d8", () => {
    for (let j = 0; j < 24; j++) path([0, j * 9, 256, j * 9], "#7996aa56");
    for (let j = 0; j < 29; j++) path([j * 9, 0, j * 9, 184], "#7996aa56");
    path([128, 0, 128, 184], "#be9b77", 3);
    graph(16, 14, 0.49);
    c.fillStyle = dark;
    c.font = "bold 9px monospace";
    c.fillText(desk ? "Q · K · V" : "INDEX", 16, 88);
    c.fillText(desk ? "ATTENTION" : "AIE / 01", 141, 24);
    c.font = "8px monospace";
    const leftPage = desk
      ? ["Q   truy vấn", "K   khóa", "V   giá trị"]
      : ["01   Hạ tầng", "02   Dữ liệu", "03   Mô hình"];
    const rightPage = desk
      ? ["01   Q × Kᵀ", "02   chia cho √d", "03   softmax", "04   nhân với V"]
      : [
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
  // Remap the existing atlas UVs to this single higher-resolution insert.
  texture.repeat.set(1024 / width, 1024 / height);
  texture.offset.set(-left / width, (top + height - 1024) / height);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
