import type { Brush } from "./paint-paper";
// Each word is a token in this deliberately small, single-head example.
// Q = K. All four desk surfaces use the same row and the same values.
export const words = ["Mây", "qua", "cầu"] as const;
const keys = [
  [2, 0],
  [1, 1],
  [0, 2],
];
const values = [
  [1, 0],
  [0, 1],
  [1, 1],
];
export const surfaces = ["board", "code", "graph", "notes"] as const;
export type Surface = (typeof surfaces)[number];
export const panelNames: Record<Surface, string> = {
  board: "Bảng ghi chú",
  code: "Laptop",
  graph: "Sơ đồ mô hình",
  notes: "Sổ tay",
};
export function attention(index: number) {
  const query = keys[index];
  const scores = keys.map(
    ([x, y]) => (x * query[0] + y * query[1]) / Math.sqrt(query.length),
  );
  const peak = Math.max(...scores);
  const exp = scores.map((x) => Math.exp(x - peak));
  const total = exp.reduce((a, b) => a + b);
  const weights = exp.map((x) => x / total);
  const terms = values.map((row, i) => row.map((x) => x * weights[i]));
  const result = values[0].map((_, j) => terms.reduce((a, b) => a + b[j], 0));
  return { query, scores, weights, terms, result };
}
const fixed = (v: number) => v.toFixed(2);
const pair = (a: number[]) => "[" + a.map(fixed).join(", ") + "]";
const percent = (v: number) => (100 * v).toFixed(1) + "%";
const teal = "#7ae4cd",
  amber = "#ffb768",
  ink = "#293443",
  rust = "#b14a21",
  ivory = "#f9e6c2";

// Texture coordinates in the same design grid as the four drawings.
export function wordAt(tile: Surface, x: number, y: number, row: number) {
  if (tile === "code")
    return x >= 6 && x <= 250 && y >= 64 && y <= 78
      ? (row + 1) % words.length
      : undefined;
  const [left, right, first, spacing, half] =
    tile === "graph"
      ? [144, 245, 43, 40, 17]
      : tile === "board"
        ? [24, 488, 113, 39, 18]
        : [8, 214, 51, 24, 11];
  if (x < left || x > right) return;
  const i = Math.round((y - first) / spacing);
  if (i >= 0 && i < words.length && Math.abs(y - first - i * spacing) <= half)
    return i === 0 ? 0 : i;
}
export function paintAttention(c: Brush, tile: Surface, index: number) {
  const { query, scores, weights, terms, result } = attention(index);
  const word = words[index];
  const fill = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  function write(
    line: string,
    x: number,
    y: number,
    size: number,
    color: string,
    face = "monospace",
  ) {
    c.fillStyle = color;
    c.font = "600 " + size + "px " + face;
    c.fillText(line, x, y);
  }
  function disk(x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  c.textAlign = "left";
  if (tile === "board") {
    fill("#f5e3c7", 0, 0, 512, 280);
    for (let i = 0; i < 24; i++)
      for (let j = 0; j < 13; j++)
        disk(16 + i * 21, 14 + j * 21, 0.85, "#b391653f");
    write("Attention", 26, 44, 31, ink, "Georgia, serif");
    write("Q = [" + query.join(", ") + "]", 340, 44, 19, rust);
    fill(ink, 24, 59, 464, 1.5);
    write("K", 139, 88, 16, ink);
    write("QKᵀ / √2", 216, 88, 16, ink);
    write("softmax", 361, 88, 16, ink);
    words.forEach((w, i) => {
      const y = 119 + i * 39;
      if (i === index) fill("#e8bb8066", 24, y - 23, 464, 33);
      write(w, 34, y, 21, i === index ? rust : ink, "Georgia, serif");
      write("[" + keys[i].join(", ") + "]", 112, y, 19, ink);
      write(fixed(scores[i]), 236, y, 19, ink);
      fill("#d6c3a6", 322, y - 13, 77, 12);
      fill(rust, 322, y - 13, 77 * weights[i], 12);
      write(percent(weights[i]), 414, y, 18, rust);
    });
    fill(ink, 24, 217, 464, 1.5);
    write("A = softmax(QKᵀ / √d) V", 27, 253, 21, ink);
    write("d = 2", 408, 253, 18, rust);
  } else if (tile === "code") {
    fill("#172230", 0, 0, 256, 152);
    fill("#283749", 0, 0, 256, 21);
    for (let i = 0; i < 3; i++)
      disk(12 + i * 8, 11, 2.2, [amber, "#c9ac90", teal][i]);
    write("attention.py", 42, 14, 10, ivory);
    const tensor = (rows: number[][]) =>
      "[" + rows.map((a) => "[" + a.join(",") + "]").join(",") + "]";
    const lines = [
      "import torch",
      "K = torch.Tensor(" + tensor(keys) + ")",
      "V = torch.Tensor(" + tensor(values) + ")",
      "q = K[" + index + "]  # " + word,
      "s = (q @ K.T) / 2**0.5",
      "p = s.softmax(dim=-1)",
      "print(p @ V)",
    ];
    lines.forEach((line, i) => {
      const y = 35 + i * 13.2;
      if (i === 3) fill("#294858", 6, y - 10, 244, 13);
      write(String(i + 1), 10, y, 9, "#97aec2");
      write(line, 24, y, 10, i === 3 ? teal : i === 0 ? amber : "#dfebf4");
    });
    fill("#091621", 0, 124, 256, 28);
    write("≈ " + pair(result), 24, 142, 11, teal);
  } else if (tile === "graph") {
    fill("#152130", 0, 0, 256, 152);
    for (let x = 10; x < 256; x += 10)
      for (let y = 10; y < 152; y += 10) disk(x, y, 0.55, "#63819966");
    write("Trọng số chú ý", 12, 19, 12, ivory, "sans-serif");
    write("Q → K", 205, 19, 10, teal);
    weights.forEach((w, i) => {
      const y = 43 + i * 40;
      const color = i === index ? amber : teal;
      c.beginPath();
      c.moveTo(64, 83);
      c.bezierCurveTo(105, 83, 99, y, 147, y);
      c.strokeStyle = color;
      c.lineWidth = 1 + 8 * w;
      c.stroke();
      fill("#273c50", 145, y - 14, 100, 28);
      disk(146, y, 3.3, color);
      write(words[i], 156, y + 4, 11, "#ffeed2", "sans-serif");
      write(percent(w), 200, y + 4, 10.5, color);
    });
    fill("#26505a", 11, 68, 54, 30);
    disk(65, 83, 3, ivory);
    write(word, 22, 87, 12, ivory, "sans-serif");
  } else {
    fill("#ffefd2", 0, 0, 256, 184);
    for (let i = 0; i < 18; i++) fill("#7795a036", 0, 10 * i, 256, 0.6);
    for (let i = 0; i < 26; i++) fill("#7795a036", 10 * i, 0, 0.6, 184);
    fill("#be9b77", 127, 0, 2, 184);
    write("Giá trị V", 13, 27, 15, ink, "Georgia, serif");
    write("p × V", 139, 27, 14, rust);
    words.forEach((w, i) => {
      const y = 55 + i * 24;
      write(w, 13, y, 11, i === index ? rust : ink, "sans-serif");
      write("[" + values[i].join(", ") + "]", 56, y, 11, ink);
      write(pair(terms[i]), 139, y, 10, ink);
    });
    fill(rust, 139, 115, 79, 1);
    write("Cộng từng cột", 13, 137, 11, ink, "sans-serif");
    write("Kết quả", 13, 159, 13, rust, "Georgia, serif");
    write(pair(result), 139, 158, 10, rust);
  }
}
