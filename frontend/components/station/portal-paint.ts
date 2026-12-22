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
  function stroke(d: string, color: string, width: number) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke(new Path2D(d));
  }
  function panel(w: number, h: number) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, ink);
    g.addColorStop(0.43, tint);
    g.addColorStop(1, ink);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = brass;
    c.lineWidth = 2;
    c.strokeRect(4, 4, w - 8, h - 8);
  }
  c.save();
  c.translate(lintel[0], lintel[1]);
  panel(lintel[2], lintel[3]);
  c.lineCap = "round";
  c.lineJoin = "round";
  stroke("M9 28H85L97 40L85 52H9 M263 28H187L175 40L187 52H263", brass, 2);
  stroke("M20 40H84 M252 40H188", "#ffecba", 3);
  c.translate(136, 40);
  c.fillStyle = ink;
  const jewel = new Path2D("M-32 0L0-32L32 0L0 32Z");
  c.fill(jewel);
  c.strokeStyle = brass;
  c.stroke(jewel);
  c.translate(-20, -20);
  c.scale(40 / 24, 40 / 24);
  stroke(symbols[id], "#fff6d9", 1.75);
  c.restore();

  c.save();
  c.translate(jamb[0], jamb[1]);
  panel(jamb[2], jamb[3]);
  c.lineJoin = "round";
  c.lineCap = "round";
  if (id === "plaza") {
    // Spines under nested arches, fanning into an open book.
    stroke(
      "M12 426V90Q12 53 41 26Q70 53 70 90V426 M22 416V104Q22 80 41 58Q60 80 60 104V416",
      brass,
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
    stroke("M41 448C-49 350 126 237 41 156Q-3 104 43 32", brass, 4);
    for (const [y, side] of [
      [109, 1],
      [215, -1],
      [318, 1],
      [411, 1],
    ]) {
      c.save();
      c.translate(side > 0 ? 28 : 55, y);
      c.scale(side, 1);
      c.fillStyle = "#ffe1c4";
      c.fill(new Path2D("M0 12Q0 -23 37 -43Q37 -2 0 12"));
      c.restore();
    }
  } else {
    stroke(
      "M18 17V138L60 183V293L18 338V459 M41 56V123L67 149 M41 420V353L67 327",
      brass,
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
