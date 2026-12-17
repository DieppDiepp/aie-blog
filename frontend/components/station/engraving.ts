import * as T from "three";
import { spines, type Entry } from "./zones";

// Repaint the glass only on selection. Coordinates use a 512 × 680 design grid.
export function engraving() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1360;
  const c = canvas.getContext("2d", { alpha: false })!;
  c.scale(2, 2);
  c.lineJoin = c.lineCap = "round";
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const white = "#fffbe9",
    gold = "#ffdc94",
    dark = "#542503";
  const tau = Math.PI * 2;

  function line(...xy: number[]) {
    c.beginPath();
    c.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
    c.stroke();
  }

  function oval(x: number, y: number, rx: number, ry = rx, fill?: string) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, tau);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    c.stroke();
  }

  function panel(x: number, y: number, w: number, h: number, radius: number) {
    c.beginPath();
    c.roundRect(x, y, w, h, radius);
    c.fillStyle = dark;
    c.fill();
    c.stroke();
  }

  function stripes(x: number, y: number) {
    c.save();
    c.lineWidth = 7;
    c.lineCap = "butt";
    for (let i = 0; i < 3; i++) line(x + i * 13, y, x + 13 + i * 13, y - 26);
    c.restore();
  }

  // Draw the roof, long wall and double doors in their own projected planes.
  function container(x: number, y: number) {
    c.save();
    c.translate(x, y);
    c.save();
    c.transform(1, 0.4, 1, -0.4, 0, 0);
    c.fillStyle = "#864410";
    c.fillRect(0, 0, 86, 168);
    c.strokeRect(0, 0, 86, 168);
    c.lineWidth = 1.6;
    for (let i = 8; i < 168; i += 10) line(6, i, 80, i);
    c.restore();
    c.save();
    c.transform(1, -0.4, 0, 1, 86, 86 * 0.4);
    c.fillStyle = "#612904";
    c.fillRect(0, 0, 168, 100);
    c.strokeRect(0, 0, 168, 100);
    c.lineWidth = 1.6;
    c.strokeStyle = gold;
    c.strokeRect(4, 6, 160, 88);
    for (let i = 10; i < 164; i += 10) line(i, 7, i, 93);
    c.strokeStyle = white;
    stripes(94, 60);
    c.restore();
    c.transform(1, 0.4, 0, 1, 0, 0);
    c.fillStyle = dark;
    c.fillRect(0, 0, 86, 100);
    c.strokeRect(0, 0, 86, 100);
    c.lineWidth = 1.6;
    for (const u of [4, 44]) {
      c.strokeRect(u, 6, 38, 88);
      for (const v of [24, 48, 72]) line(u, v, u + 38, v);
      c.fillStyle = white;
      c.fillRect(u + 13, 30, 12, 6);
    }
    c.lineWidth = 3;
    for (const u of [11, 34, 52, 75]) {
      line(u, 4, u, 96);
      line(u - 4, 68, u + 4, 68);
    }
    for (const u of [0, 86])
      for (const v of [0, 100]) panel(u - 5, v - 5, 10, 10, 2);
    c.restore();
  }

  function docker() {
    c.lineWidth = 2;
    c.save();
    c.strokeStyle = gold;
    for (const s of [-1, 1]) {
      line(s * 221, 20, s * 194, 20, s * 171, -3, s * 112, -3);
      line(s * 218, 142, s * 151, 168, s * 151, 190, s * 115, 204);
      line(s * 211, 86, s * 187, 76, s * 175, 76);
      oval(s * 221, 20, 4, 4, white);
      oval(s * 115, 204, 3, 3, white);
      for (let k = 0; k < 7; k++) {
        const x = s * (132 + k * 11),
          y = 155 - k * 4.4;
        line(x, y, x + 5 * s, y + 2);
      }
    }
    c.restore();
    line(-211, 110, -5, 28, 211, 114, 5, 196, -211, 110);
    c.lineWidth = 4;
    container(-186, -6);
    container(-66, 42);
    container(-126, -86);
  }

  function storage() {
    for (const y of [68, -6, -80]) {
      c.fillStyle = dark;
      c.fillRect(-136, y, 272, 57);
      oval(0, y + 57, 136, 39, dark);
      c.fillRect(-134, y, 268, 57);
      for (const x of [-136, 136]) line(x, y, x, y + 57);
      oval(0, y, 136, 39, "#854310");
      c.save();
      c.lineWidth = 2;
      oval(0, y, 120, 30);
      for (let i = -90; i < -30; i += 8)
        line(i, 54 + y - (i * i) / 900, i, 78 + y - (i * i) / 900);
      for (const x of [49, 73, 97])
        oval(x, y + 67 - (x * x) / 800, 5, 5, x === 97 ? white : dark);
      c.restore();
    }
    // A single object above the storage tiers.
    line(-40, -139, 0, -158, 40, -139, 40, -94, 0, -75, -40, -94, -40, -139);
    c.fillStyle = dark;
    c.fill();
    line(-40, -139, 0, -120, 40, -139);
    line(0, -120, 0, -75);
  }

  function pipeline() {
    // Source, parallel checks, merge and deployment target.
    for (const s of [-1, 1]) {
      line(0, -114, s * 103, -67, s * 103, 5, 0, 52);
      line(s * 103 - 11, -57, s * 103, -45, s * 103 + 11, -57);
      oval(s * 103, -4, 35, 35, dark);
      line(s * 103 - 16, -4, s * 103 - 4, 8, s * 103 + 17, -16);
    }
    oval(0, -114, 41, 41, dark);
    line(-13, -127, -27, -114, -13, -101);
    line(13, -127, 27, -114, 13, -101);
    line(5, -132, -5, -96);
    line(0, 52, 0, 96);
    oval(0, 52, 10, 10, white);
    line(-12, 76, 0, 88, 12, 76);
    for (const y of [97, 142]) {
      panel(-119, y, 238, 38, 8);
      for (let i = -98; i < 24; i += 10) line(i, y + 12, i, y + 26);
      for (const x of [53, 75, 97]) oval(x, y + 19, 4, 4, white);
    }
  }

  function tunnel() {
    c.save();
    c.rotate(-0.47);
    c.lineWidth = 2;
    c.strokeStyle = gold;
    for (const y of [-110, -83, 83, 110]) line(-125, y, 125, y);
    for (let i = -5; i <= 5; i++) {
      c.lineWidth = Math.abs(i) === 5 ? 5 : 2;
      oval(i * 25, 0, 55, 110);
    }
    c.strokeStyle = white;
    for (const x of [-125, 125]) {
      oval(x, 0, 63, 119);
      for (const y of [-110, 110]) oval(x, y, 5, 5, white);
    }
    c.lineWidth = 5;
    line(-197, 0, 197, 0);
    line(177, -16, 197, 0, 177, 16);
    for (const x of [-103, -12, 79]) {
      panel(x - 26, -20, 52, 40, 5);
      line(x - 12, -8, x - 3, 0, x - 12, 8);
      line(x + 3, -8, x + 12, 0, x + 3, 8);
    }
    c.restore();
  }

  function domain() {
    oval(-16, 4, 149);
    c.save();
    c.lineWidth = 2.5;
    for (const w of [57, 108]) oval(-16, 4, w, 149);
    oval(-16, 4, 149, 34);
    for (const y of [-80, 88]) oval(-16, y, 123, 23);
    c.restore();
    line(-139, 88, -73, 4, -16, -145, 92, 4);
    for (const [x, y] of [
      [-139, 88],
      [-73, 4],
      [-16, -145],
      [92, 4],
    ])
      oval(x, y, 10, 10, white);
    c.lineWidth = 9;
    panel(44, 14, 90, 110, 45);
    c.lineWidth = 5;
    panel(13, 72, 152, 106, 14);
    oval(89, 115, 13, 13, white);
    c.lineWidth = 10;
    line(89, 115, 89, 145);
  }

  // An open folio and the contributor's mark, kept separate from the
  // technical diagrams assigned to the original MDX archive.
  function folio(author: string) {
    c.lineWidth = 6;
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      line(0, -58, 42, -92, 143, -92, 143, 82, 42, 82, 0, 108);
      line(158, -68, 174, -68, 174, 104, 45, 104, 0, 126);
      for (let i = 0; i < 5; i++) {
        const y = -49 + 22 * i;
        line(29, y + 13, 53, y, i === 4 ? 83 : 113, y);
      }
      c.restore();
    }
    line(0, -58, 0, 104);
    c.font = "bold 30px monospace";
    c.textAlign = "center";
    c.fillText("@" + author, 0, 192, 390);
  }

  function write(entry: Entry, index: number) {
    const title = entry.storyId
      ? "BÀI #" + entry.storyId
      : spines[entry.slug] || "AIE";
    c.save();
    const fill = c.createLinearGradient(0, 0, 0, 680);
    fill.addColorStop(0, "#f89e17");
    fill.addColorStop(0.1, "#8f4006");
    fill.addColorStop(0.55, "#683004");
    fill.addColorStop(0.87, "#a84a04");
    fill.addColorStop(1, "#ffae18");
    c.fillStyle = fill;
    c.fillRect(0, 0, 512, 680);
    const edge = c.createLinearGradient(0, 0, 512, 0);
    for (const s of [0, 1]) {
      edge.addColorStop(s, "#ffba28");
      edge.addColorStop(s ? 0.97 : 0.03, "#ff94004d");
      edge.addColorStop(s ? 0.83 : 0.17, "#ff940000");
    }
    c.fillStyle = edge;
    c.fillRect(0, 0, 512, 680);
    c.save();
    c.transform(1, -0.28, -0.22, 1, 0, 0);
    c.fillStyle = "#ffdb8020";
    c.fillRect(0, 112, 760, 56);
    c.fillRect(0, 181, 760, 7);
    c.fillRect(492, 0, 67, 920);
    c.fillRect(571, 0, 6, 920);
    c.restore();

    c.lineWidth = 3;
    c.strokeStyle = "#ffe997";
    c.shadowBlur = 20;
    c.shadowColor = "#ff9100";
    line(
      13,
      45,
      45,
      13,
      467,
      13,
      499,
      45,
      499,
      635,
      467,
      667,
      45,
      667,
      13,
      635,
      13,
      45,
    );
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(22, 22, 468, 636, 31);
    c.stroke();
    for (const x of [39, 473]) for (const y of [39, 641]) oval(x, y, 6);

    c.shadowBlur = 0;
    c.strokeStyle = white;
    c.fillStyle = white;
    c.font = "bold 31px Arial, sans-serif";
    c.fillText("AIE / " + String(index + 1).padStart(2, "0"), 56, 79);
    stripes(414, 78);
    c.lineWidth = 2;
    line(55, 95, 457, 95);
    c.font = "bold 78px Arial, sans-serif";
    c.fillText(title, 51, 178, 409);

    c.translate(256, 405);
    c.strokeStyle = gold;
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      c.beginPath();
      c.moveTo(-231, -63);
      c.arcTo(-211, -63, -211, -129, 10);
      c.arcTo(-211, -129, -154, -129, 15);
      c.lineTo(-154, -129);
      c.stroke();
      oval(-231, -63, 4, 4, white);
      oval(-154, -129, 5, 5, dark);
      c.restore();
    }
    c.strokeStyle = white;
    c.lineWidth = 4;
    if (entry.author) folio(entry.author);
    else if (title === "DOCKER") docker();
    else if (title === "STORAGE") storage();
    else if (title === "CI / CD") pipeline();
    else if (title === "TUNNEL") tunnel();
    else domain();
    c.restore();
    texture.needsUpdate = true;
  }
  return { texture, write };
}
