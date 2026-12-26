import * as T from "three";
import { atlasOptions } from "./paint-paper";
import { scatter } from "./scatter";
import { symbols } from "./landmarks";

export const entrances = ["plaza", "desk", "lab"] as const;
export type Entrance = (typeof entrances)[number];

// Three upright jambs, three lintels and one common moving panel. Leave
// gutters for mip filtering, including on the narrowest copper reveals.
export const doorAtlas = { width: 768, height: 512, leafX: 598, leafY: 8 };
export function enamelTiles(id: Entrance) {
  const i = entrances.indexOf(id);
  return {
    jamb: [8 + i * 96, 16, 82, 476] as const,
    lintel: [304, 8 + i * 112, 272, 80] as const,
  };
}

const finishes = {
  plaza: ["#13383e", "#347d74", "#ffd48b"],
  desk: ["#47223e", "#a44653", "#ffccaa"],
  lab: ["#182939", "#394452", "#ff893e"],
} as const;

// The emblems are confined to the enamel in the stationary pockets.
// The moving leaves have actual openings onto the furnished room.
function emblem(c: CanvasRenderingContext2D, id: Entrance) {
  const [ink, tint, brass] = finishes[id];
  const { jamb, lintel } = enamelTiles(id);
  function stroke(d: string, color: string | CanvasGradient, width: number) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke(new Path2D(d));
  }
  function panel(w: number, h: number) {
    // Recess the enamel into a folded metal casing. Keep the broad
    // highlights legible when the jamb is only a few pixels wide.
    const trim = c.createLinearGradient(0, 0, w * 0.55, h);
    trim.addColorStop(0, "#673728");
    trim.addColorStop(0.14, brass);
    trim.addColorStop(0.29, "#fff3c2");
    trim.addColorStop(0.5, "#b26d39");
    trim.addColorStop(0.79, brass);
    trim.addColorStop(1, "#613729");
    c.fillStyle = "#161d2a";
    c.fillRect(0, 0, w, h);
    c.fillStyle = trim;
    c.fillRect(2, 2, w - 4, h - 4);
    const field = c.createLinearGradient(0, h * 0.25, w, h * 0.32);
    field.addColorStop(0, ink);
    field.addColorStop(0.32, tint);
    field.addColorStop(0.6, ink);
    field.addColorStop(1, "#151e2b");
    c.fillStyle = field;
    c.fillRect(7, 7, w - 14, h - 14);
    c.strokeStyle = "#160f21b0";
    c.lineWidth = 3;
    c.strokeRect(8, 8, w - 16, h - 16);
    c.strokeStyle = trim;
    c.lineWidth = 1.5;
    c.strokeRect(11, 11, w - 22, h - 22);
    for (const x of [15, w - 15]) {
      for (const y of [15, h - 15]) {
        c.fillStyle = "#171825";
        c.fillRect(x - 2, y, 5, 4);
        c.fillStyle = brass;
        c.fillRect(x - 2, y - 2, 4, 4);
      }
    }
    return trim;
  }
  c.save();
  c.translate(lintel[0], lintel[1]);
  const rail = panel(lintel[2], lintel[3]);
  c.lineCap = "round";
  c.lineJoin = "round";
  stroke("M13 28H85L97 40L85 52H13 M259 28H187L175 40L187 52H259", rail, 3);
  stroke("M20 40H84 M252 40H188", "#ffecba", 3);
  c.translate(136, 40);
  const jewel = new Path2D("M-35 0L0-35L35 0L0 35Z");
  c.fillStyle = "#101923";
  c.fill(jewel);
  c.strokeStyle = "#fff1bd";
  c.stroke(jewel);
  stroke("M-27 3L0 30L27 3", "#b37144", 3);
  stroke("M-27 -3L0 -30L27 -3", brass, 2);
  c.translate(-20, -20);
  c.scale(40 / 24, 40 / 24);
  stroke(symbols[id], "#fff6d9", 1.75);
  c.restore();

  c.save();
  c.translate(jamb[0], jamb[1]);
  const inlay = panel(jamb[2], jamb[3]);
  c.lineJoin = "round";
  c.lineCap = "round";
  if (id === "plaza") {
    // Spines under nested arches, fanning into an open book.
    stroke(
      "M17 426V90Q17 53 41 26Q65 53 65 90V426 M25 416V104Q25 80 41 58Q57 80 57 104V416",
      inlay,
      3,
    );
    stroke(
      "M41 96V262 M41 331V440 M12 274Q41 281 41 303Q41 281 70 274 M12 298Q41 306 41 331Q41 306 70 298",
      brass,
      4,
    );
    stroke("M41 162L52 187L41 212L30 187Z", "#ffeabd", 4);
  } else if (id === "desk") {
    // A climbing copper vine and pairs of porcelain leaves.
    stroke("M41 448C-37 350 115 237 41 156Q-3 104 43 32", inlay, 5);
    for (const [y, side] of [
      [109, 1],
      [215, -1],
      [318, 1],
      [411, 1],
    ]) {
      c.save();
      c.translate(side > 0 ? 28 : 55, y);
      c.scale(side, 1);
      c.fillStyle = "#fff0cc";
      c.fill(new Path2D("M0 12Q0 -23 37 -43Q37 -2 0 12"));
      c.fillStyle = "#cb8152";
      c.fill(new Path2D("M0 12Q13 -14 37 -43Q37 -2 0 12"));
      c.restore();
    }
  } else {
    stroke(
      "M18 17V138L60 183V293L18 338V459 M41 56V123L67 149 M41 420V353L67 327",
      inlay,
      5,
    );
    stroke("M16 224L42 198 M16 257L42 231 M16 290L42 264", brass, 12);
    stroke("M60 26V85 M60 391V450", "#bafaff", 6);
  }
  c.restore();
}

export function entrancePaint() {
  const canvas = document.createElement("canvas");
  canvas.width = doorAtlas.width;
  canvas.height = doorAtlas.height;
  const c = canvas.getContext("2d", atlasOptions)!;
  c.fillStyle = "#0e2430";
  c.fillRect(0, 0, canvas.width, canvas.height);
  for (const id of entrances) emblem(c, id);
  c.save();
  c.translate(doorAtlas.leafX, doorAtlas.leafY);
  const brass = c.createLinearGradient(0, 0, 0, 494);
  for (const [i, tone] of [
    "#744226",
    "#fff1b5",
    "#c58746",
    "#ffd590",
    "#723820",
  ].entries())
    brass.addColorStop(i / 4, tone);
  function inset(
    x: number,
    y: number,
    w: number,
    h: number,
    d: number,
    color: string | CanvasGradient,
  ) {
    c.beginPath();
    c.moveTo(x + d, y);
    c.lineTo(x + w - d, y);
    c.lineTo(x + w, y + d);
    c.lineTo(x + w, y + h - d);
    c.lineTo(x + w - d, y + h);
    c.lineTo(x + d, y + h);
    c.lineTo(x, y + h - d);
    c.lineTo(x, y + d);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  inset(0, 0, 160, 494, 0, "#122735");
  inset(4, 16, 152, 422, 17, brass);
  inset(8, 20, 144, 414, 14, "#141d2a");
  inset(11, 26, 138, 402, 12, brass);
  c.save();
  inset(13, 29, 134, 396, 11, "#0b151d");
  c.clip();
  c.clearRect(12, 28, 136, 398);
  c.fillStyle = "#473326";
  c.fillRect(11, 251, 138, 5);
  c.fillStyle = "#ffd98e";
  c.fillRect(11, 251, 138, 2);
  c.restore();

  // The latch and its strike plate stay on the solid 15-pixel stiles.
  // Never paint a highlight into the open view of the room.
  for (const x of [1, 146]) {
    inset(x, 230, 13, 47, 4, "#1a171b");
    inset(x + 2, 232, 9, 41, 3, "#ae6d37");
    inset(x + 3, 233, 7, 36, 2, "#ffe6a5");
    inset(x + 3, 242, 7, 21, 2, "#3b4150");
    c.fillStyle = "#99fff2";
    c.fillRect(x + 4, 244, 5, 8);
  }
  // Brushed kickplate and recessed vents below the sightline.
  inset(8, 443, 144, 45, 8, brass);
  inset(11, 446, 138, 39, 6, "#19252e");
  const rand = scatter(501);
  for (let i = 0; i < 100; i++) {
    c.fillStyle = i % 2 ? "#fff6d328" : "#0b142940";
    c.fillRect(14 + rand() * 97, 447 + rand() * 36, 8 + rand() * 29, 0.9);
  }
  for (const x of [19, 96]) {
    for (const y of [454, 464, 474]) {
      c.fillStyle = brass;
      c.fillRect(x, y, 45, 4);
    }
  }
  inset(69, 455, 22, 22, 11, "#ffe9ad");
  inset(74, 460, 12, 12, 6, "#41797c");
  for (const x of [15, 145]) {
    for (const y of [10, 439, 490]) {
      c.fillStyle = brass;
      c.beginPath();
      c.arc(x, y, 3.2, 0, 2 * Math.PI);
      c.fill();
    }
  }
  c.restore();
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map, alphaTest: 0.42 });
}
