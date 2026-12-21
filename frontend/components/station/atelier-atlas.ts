import * as T from "three";
import { atlasOptions } from "./paint-paper";
import { scatter } from "./plaza-deck";

// Six paired wall and furnishing tiles. A clear strip above the furniture
// leaves the rear shelves visible as the camera moves around the window.
// The last row contains room surfaces and distant illuminated windows.
export function atelierAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 1024;
  const c = canvas.getContext("2d", atlasOptions)!;
  const rand = scatter(928);
  type Paint = string | CanvasGradient;
  const rect = (v: Paint, x: number, y: number, w: number, h: number) => {
    c.fillStyle = v;
    c.fillRect(x, y, w, h);
  };
  function ellipse(
    v: Paint,
    x: number,
    y: number,
    w: number,
    h: number,
    a = 0,
  ) {
    c.fillStyle = v;
    c.beginPath();
    c.ellipse(x, y, w, h, a, 0, Math.PI * 2);
    c.fill();
  }
  function line(v: string, w: number, ...points: number[]) {
    c.beginPath();
    c.strokeStyle = v;
    c.lineWidth = w;
    for (let i = 0; i < points.length; i += 2)
      c.lineTo(points[i], points[i + 1]);
    c.stroke();
  }
  function fade(y: number, h: number, ...stops: string[]) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    stops.forEach((s, j) => g.addColorStop(j / (stops.length - 1), s));
    return g;
  }
  function glow(x: number, y: number, r: number, color: string) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + "00");
    rect(g, x - r, y - r, r * 2, r * 2);
  }
  function tile(col: number, row: number, f: () => void) {
    c.save();
    c.translate(col * 256, row * 384);
    c.beginPath();
    c.rect(0, 0, 256, row < 2 ? 384 : 256);
    c.clip();
    f();
    c.restore();
  }
  const books = [
    "#853c24",
    "#d67b31",
    "#364651",
    "#1d5254",
    "#eee1b4",
    "#b99866",
    "#ae3325",
    "#80534a",
    "#5a1d20",
    "#99a696",
  ];
  function pot(x: number, y: number, size: number) {
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    for (let j = 0; j < 27; j++) {
      const a = rand() * 2.5 - 1.25,
        l = 22 + rand() * 49;
      line("#232a1d", 1.6, 0, -18, l * Math.sin(a), -18 - l * Math.cos(a));
      const green = ["#172a20", "#294430", "#556621", "#89842d", "#b7b947"][
        Math.floor(rand() * 4.99)
      ];
      ellipse(
        green,
        0.74 * l * Math.sin(a),
        -18 - 0.74 * l * Math.cos(a),
        3 + rand() * 4,
        l * 0.36,
        a,
      );
    }
    rect(fade(-24, 24, "#523325", "#a3562a", "#49301c"), -14, -24, 28, 24);
    rect("#e89952", -16, -24, 32, 3);
    rect("#51260f", -14, -20, 28, 2);
    c.restore();
  }
  function shelf(x: number, y: number, w: number, h: number, kind: number) {
    const lab = kind === 1;
    rect(
      fade(
        y,
        h,
        "#080f16",
        lab ? "#1a5463" : "#905430",
        lab ? "#102836" : "#3c1a0b",
      ),
      x,
      y,
      w,
      h,
    );
    if (kind === 0) {
      for (let i = x + 3; i < x + w - 10; ) {
        const height = h * (0.5 + rand() * 0.37),
          width = 4 + rand() * 9;
        rect(
          books[Math.floor(rand() * books.length)],
          i,
          y + h - height,
          width - 1,
          height,
        );
        rect("#fff3c448", i, y + h - height, 1, height);
        for (const dy of [3, 7, height - 7])
          rect("#ffcc7b99", i + 1, y + h - height + dy, width - 3, 1.6);
        i += width;
      }
    } else if (lab) {
      if (rand() < 0.44) {
        rect("#2e343c", x + 6, y + 8, w - 12, h - 8);
        for (let j = 0; j < 6; j++) {
          const py = y + 11 + (j * (h - 13)) / 6;
          rect("#071721", x + 9, py, w - 18, 4);
          for (let n = 0; n < 6; n++)
            rect(
              rand() > 0.31 ? "#68ffe7" : "#e89433",
              x + 11 + n * 4,
              py,
              2,
              2,
            );
        }
      } else {
        rect("#0a121a", x + 5, y + 5, w - 10, h - 10);
        for (let j = 0; j < 6; j++)
          rect("#3c8382", x + 10, y + 10 + j * 6, w - 20, 0.6);
        for (let j = 0; j < 18; j++)
          rect(
            "#46e8ff",
            x + 12 + (j * (w - 24)) / 18,
            y + h * 0.44 + 7 * Math.sin(j * 0.79) + rand() * 5,
            3,
            2.5,
          );
        rect("#edaa38", x + 9, y + h - 10, 21, 2);
      }
    } else {
      if (rand() < 0.37) pot(x + w / 2, y + h, 0.57);
      else
        for (let i = x + 9; i < x + w - 6; i += 11 + rand() * 7) {
          const height = 14 + rand() * 17;
          const color = ["#412c19", "#b57432", "#cfb58e", "#6b652d"][
            Math.floor(rand() * 4)
          ];
          rect(color, i - 2, y + h - height - 8, 4, 10);
          rect(color, i - 5, y + h - height, 10, height);
          rect("#fbe6c2", i - 5, y + h - height * 0.8, 9, height * 0.47);
          rect("#ffeecc99", i - 4, y + h - height, 1.5, height);
        }
    }
    rect("#11161a70", x, y + h - 6, w, 6);
    rect(lab ? "#233441" : "#522813", x - 2, y + h, w + 4, 6);
    rect(lab ? "#56bac9" : "#f6b762", x - 1, y + h, w + 2, 1.7);
    rect(lab ? "#6bfff9" : "#ffdfa6", x + 1, y + 1, w - 2, 1.5);
    rect(
      fade(y, 16, lab ? "#62eeff66" : "#ffcb6955", "#00000000"),
      x,
      y,
      w,
      16,
    );
  }
  for (let k = 0; k < 6; k++) {
    const kind = k % 3,
      lab = kind === 1,
      alt = k >= 3;
    const tint = lab ? "#7cffff" : "#ffe59c",
      warm = lab ? "#78dfff70" : "#ffa3318a";
    tile(k, 0, () => {
      rect(
        fade(0, 384, "#201d22", lab ? "#457489" : "#c08251", "#241619"),
        0,
        0,
        256,
        384,
      );
      const bays = alt ? 2 : 3;
      for (let q = 0; q < bays; q++) {
        const w = 244 / bays;
        for (let j = 0; j < 5; j++)
          shelf(10 + q * w, j * 54 + 41, w - 8, 48, kind);
        rect("#141011", 6 + q * w, 31, 4, 288);
        rect("#ffbb76", 7 + q * w, 35, 1, 282);
        rect("#100c0d66", 10 + q * w, 41, 6, 270);
        rect("#241c16", 8 + q * w, 315, w - 4, 64);
        rect(lab ? "#24546a" : "#75402b", 11 + q * w, 319, w - 10, 54);
        rect("#eeab61", 19 + q * w, 324, 18, 3);
      }
      rect("#090e13", 0, 6, 256, 24);
      rect(tint, 12, 23, 232, 5);
      for (const x of [43, 134, 209]) glow(x, 31, 94, warm);
      glow(alt ? 166 : 69, alt ? 114 : 94, 88, warm);
      const shade = c.createLinearGradient(0, 0, 256, 0);
      shade.addColorStop(0, "#090911ce");
      shade.addColorStop(0.28, "#10060000");
      shade.addColorStop(0.78, "#10060000");
      shade.addColorStop(1, "#090911ce");
      rect(shade, 0, 0, 256, 384);
      rect(fade(265, 119, "#13122500", "#090b17bc"), 0, 265, 256, 119);
    });
    tile(k, 1, () => {
      if (kind === 2 && alt) {
        pot(104, 382, 2.6);
        pot(195, 381, 1.31);
        return;
      }
      const left = alt ? 27 : 13;
      for (const x of [left + 6, left + 198]) {
        rect("#100e12", x, 280, 9, 104);
        rect("#77504b", x, 281, 2, 103);
      }
      rect("#341c14", left + 6, 276, 207, 22);
      rect("#151418", left + 7, 277, 204, 6);
      rect(fade(266, 13, "#fff2c3", "#a66637", "#462512"), left, 266, 220, 13);
      if (kind === 0) {
        for (let i = 0; i < 5; i++) {
          const x = (alt ? 55 : 138) + rand() * 9;
          rect(books[Math.floor(rand() * 6)], x, 259 - i * 7, 41, 7);
          rect("#dfb57a", x + 3, 260 - i * 7, 34, 4);
        }
        pot(alt ? 197 : 51, 266, 0.88);
        line("#211820", 4, 114, 266, 128, 228, 104, 201);
        ellipse("#181822", 106, 206, 16, 10, -0.51);
        ellipse("#fff7b6", 107, 210, 14, 2, -0.51);
        glow(107, 216, 29, warm);
      } else if (lab) {
        rect("#111822", 95, 198, 106, 52);
        rect("#55757f", 144, 249, 7, 18);
        rect("#184250", 99, 203, 98, 42);
        for (let n = 0; n < 27; n++)
          rect(tint, 104 + 3 * n, 238, 2, -(4 + 28 * rand()));
        for (let n = 0; n < 4; n++) {
          const x = left + 13 + n * 13;
          rect("#ebe4d8", x, 231, 7, 35);
          rect("#40b8be", x + 1, 244, 5, 19);
        }
      } else {
        pot(66, 266, 0.75);
        for (let i = 0; i < 4; i++) {
          const x = 134 + i * 19;
          rect("#d4bb92", x, 249, 14, 17);
          ellipse("#fff1c8", x + 7, 249, 7, 2);
          ellipse("#492914", x + 7, 249, 5, 1.4);
        }
      }
      if (!lab) {
        const x = alt ? 129 : 73;
        for (const dx of [-23, 23])
          line("#2f231a", 4, x + dx, 384, x + dx * 0.78, 314);
        rect("#643524", x - 27, 310, 54, 8);
        rect(fade(278, 28, "#bf733d", "#4b2115"), x - 26, 279, 52, 27);
        for (const dx of [-20, 20]) rect("#372316", x + dx, 304, 3, 8);
      }
    });
    tile(k, 2, () => {
      if (k >= 4) {
        const cool = k === 5;
        rect(
          fade(0, 256, "#191922", cool ? "#326170" : "#754327", "#151217"),
          0,
          0,
          256,
          256,
        );
        for (let i = 0; i < 23; i++) {
          rect("#160c1766", i * 12, 0, 3, 256);
          rect("#ffe2a83a", i * 12 + 3, 0, 2, 256);
        }
        rect("#201719", 0, 171, 256, 85);
        rect("#ca8a55", 0, 170, 256, 2);
        for (const x of [15, 133]) {
          rect("#b47b4d", x, 48, 106, 91);
          rect("#161828", x + 4, 50, 98, 87);
          for (let j = 0; j < 15; j++) {
            const y = 69 + j * 3;
            rect(cool ? "#57cdea" : "#d29557", x + 12, y, 24 + rand() * 61, 1);
          }
        }
        rect(tint, 119, 14, 18, 40);
        glow(128, 27, 112, warm);
        return;
      }
      const wood = k === 0 || k === 1;
      rect(
        fade(0, 256, "#181a21", wood ? "#b27c4f" : "#516375", "#171319"),
        0,
        0,
        256,
        256,
      );
      for (let i = 0; i < 18; i++) {
        rect("#171619", i * 16, 0, 1, 256);
        rect("#fff7bd44", i * 16 + 1, 0, 1, 256);
        rect("#1f273069", i * 16 + 2, rand() * 256, 14, 1);
      }
      if (k % 2 === 0) {
        ellipse("#121223aa", 128, 149, 96, 53);
        glow(130, 32, 145, warm);
      } else {
        for (const x of [46, 209]) {
          rect(tint, x - 2, 14, 5, 219);
          for (let y = 23; y < 244; y += 60) glow(x, y, 48, warm);
        }
      }
    });
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 2;
  return map;
}
