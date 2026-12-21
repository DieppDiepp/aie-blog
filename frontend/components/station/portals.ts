import * as T from "three";
import { atlasOptions } from "./paint-paper";
import { instanceUpdates } from "./instance-updates";
import { scatter } from "./plaza-deck";
import { box, part } from "./parts";
import { symbols } from "./landmarks";
import type { Room } from "./zones";

const entrances = ["plaza", "desk", "lab"] as const;
type Entrance = (typeof entrances)[number];
type Trim = Record<
  "ink" | "brass" | "ivory" | "orange" | "white" | "grey",
  T.Material
>;

// Only the enamel signs and the sliding frames are painted. The clear
// centre looks straight through to the room, including while closed.
function prints() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext("2d", atlasOptions)!;
  c.fillStyle = "#0e2430";
  c.fillRect(0, 0, 1024, 512);
  for (const [i, id] of entrances.entries()) {
    // This inset tile is reused on each physical lintel.
    c.save();
    c.translate(i * 280 + 4, 420);
    c.fillStyle = "#112432";
    c.fillRect(0, 0, 272, 80);
    c.fillStyle = "#ffd896";
    for (const x of [0, 190]) {
      c.fillRect(x, 36, 82, 2);
      c.fillRect(x, 42, 82, 2);
    }
    c.translate(136, 40);
    c.rotate(Math.PI / 4);
    c.strokeStyle = "#ff8a32";
    c.lineWidth = 2;
    c.strokeRect(-27, -27, 54, 54);
    c.rotate(-Math.PI / 4);
    c.translate(-22, -22);
    c.scale(44 / 24, 44 / 24);
    c.strokeStyle = "#fff2ce";
    c.lineWidth = 1.8;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.stroke(new Path2D(symbols[id]));
    c.restore();
  }

  // The brass reveals follow the bends in slidingLeaf. Cut through the
  // centre so the real illuminated recess remains visible when closed.
  c.save();
  c.translate(850, 6);
  type Paint = string | CanvasGradient;
  function rect(fill: Paint, x: number, y: number, w: number, h: number) {
    c.fillStyle = fill;
    c.fillRect(x, y, w, h);
  }
  function inset(
    x: number,
    y: number,
    w: number,
    h: number,
    d: number,
    fill: Paint,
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
    c.fillStyle = fill;
    c.fill();
  }
  function bevel(from: number, to: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, from, 0, to);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  }
  const bronze = bevel(
    0,
    494,
    "#553a2c",
    "#ad7548",
    "#fee39d",
    "#97572d",
    "#e2a865",
    "#83522d",
    "#503322",
  );
  rect("#101c20", 0, 0, 160, 494);
  rect(bronze, 7, 0, 146, 494);
  rect("#463020", 13, 0, 134, 494);
  rect(
    bevel(0, 494, "#141f27", "#49727a", "#315663", "#102332", "#202c33"),
    16,
    0,
    128,
    494,
  );
  const rand = scatter(501);
  for (let i = 0; i < 1120; i++) {
    rect(
      i % 2 ? "#fff2c715" : "#1a1b2133",
      8 + rand() * 98,
      rand() * 494,
      8 + rand() * 38,
      0.72,
    );
  }
  for (const x of [8, 148]) {
    rect("#ffe4ad", x, 0, 1.4, 494);
    rect("#0b191d", x + 3, 0, 1.5, 494);
  }
  for (const y of [12, 320, 424]) {
    for (const x of [25, 135]) {
      for (const [r, color] of [
        [5, "#152026"],
        [3.5, "#d6a05f"],
        [1.8, "#423431"],
      ] as const) {
        c.fillStyle = color;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  inset(11, 23, 138, 281, 17, "#c9975e");
  inset(14, 26, 132, 275, 16, "#0b151d");
  inset(18, 30, 124, 267, 12, bronze);
  c.save();
  inset(21, 34, 118, 259, 10, "#182129");
  c.clip();
  c.clearRect(18, 30, 126, 270);
  rect("#372821", 18, 251, 126, 5);
  rect("#ffd286", 18, 251, 126, 1.5);
  c.restore();
  inset(32, 313, 96, 92, 11, bronze);
  inset(35, 315, 90, 88, 10, "#17232a");
  inset(40, 320, 80, 78, 9, bevel(320, 398, "#15262e", "#345560", "#12232d"));
  rect("#100f0e", 49, 340, 62, 24);
  rect(bronze, 52, 342, 56, 20);
  rect("#ffebba", 54, 345, 52, 2);
  rect("#11232b", 58, 350, 44, 10);
  rect("#b4fbff", 65, 380, 30, 3);
  rect("#19171a", 17, 438, 127, 52);
  for (let i = 0; i < 5; i++) {
    const y = 441 + i * 10;
    rect(bronze, 23, y, 114, 6);
    rect("#ebba76", 23, y, 114, 1);
  }
  c.restore();
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map, alphaTest: 0.42 });
}

// Stepped edges and recessed bronze threshold on a single instanced
// surface. Keep both tracks clear even when two leaves fully overlap.
export function slidingLeaf() {
  // Bring the inner bevel to the clear inset. Leave three texels of
  // padding by the jamb and five above the waist rail for filtering.
  const xs = [0, 7, 24, 136, 153, 160],
    ys = [0, 30, 45, 246, 300, 423, 438, 494];
  const edge = [0, 0.009, 0.005, 0.005, 0.009, 0],
    ridge = [0, 0, -0.009, -0.009, 0, 0, 0.009, 0.009];
  const g = new T.PlaneGeometry(1, 1, xs.length - 1, ys.length - 1);
  const { position, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = i % xs.length,
      v = Math.floor(i / xs.length);
    position.setXYZ(
      i,
      0.505 * (xs[u] / 160 - 0.5),
      2.52 * (0.5 - ys[v] / 494),
      edge[u] + ridge[v],
    );
    uv.setXY(i, (850 + xs[u]) / 1024, 1 - (6 + ys[v]) / 512);
  }
  // Leave a real opening instead of shading and discarding the clear
  // centre of every leaf. Both brass rails remain in the alpha-tested rim.
  const indices = g.index!.array;
  const windowCell = 6 * (2 * (xs.length - 1) + 2);
  indices.copyWithin(windowCell, windowCell + 6);
  g.setIndex(new T.BufferAttribute(indices.subarray(0, indices.length - 6), 1));
  g.deleteAttribute("normal");
  return g;
}

function tile(
  w: number,
  h: number,
  x: number,
  y: number,
  dx: number,
  dy: number,
) {
  const geometry = new T.PlaneGeometry(w, h);
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      (x + dx * uv.getX(i)) / 1024,
      1 - (y + dy * (1 - uv.getY(i))) / 512,
    );
  return geometry;
}

// Two tracks on each side telescope into the jamb without extending
// outside the building's collision footprint.
export function gateTravel(
  position: number,
  open: boolean,
  dt: number,
  reduce: boolean,
) {
  const end = Number(open);
  if (reduce) return end;
  return open
    ? Math.min(1, position + dt / 0.46)
    : Math.max(0, position - dt / 0.38);
}

export function portals(scene: T.Scene, trim: Trim) {
  const art = prints();
  const slides = new T.InstancedMesh(slidingLeaf(), art, entrances.length * 4);
  slides.name = "Pavilion doors";
  slides.instanceMatrix.setUsage(T.DynamicDrawUsage);
  slides.matrixAutoUpdate = false;
  scene.add(slides);
  const frames: {
    id: Entrance;
    base: T.Matrix4;
    travel: number;
    track: T.Box3;
  }[] = [];
  const mark = instanceUpdates(slides.instanceMatrix);
  const transform = new T.Matrix4();
  // The aggregate instance sphere spans three distant islands. Each leaf
  // slides linearly between its two stops, even during a reversal.
  // A cached instance sphere may only enclose the closed position.
  slides.frustumCulled = false;
  slides.geometry.computeBoundingBox();
  const leaf = new T.Box3();
  function position(i: number, track?: T.Box3) {
    const { base, travel } = frames[i];
    const t = travel * travel * (3 - 2 * travel);
    for (let blade = 0; blade < 4; blade++) {
      const side = blade < 2 ? -1 : 1;
      const inner = blade % 2 === 0;
      const x = inner ? 0.25 + t * 0.99 : 0.75 + t * 0.49;
      transform
        .makeTranslation(x * side, 1.66, inner ? 3.145 : 3.115)
        .premultiply(base);
      slides.setMatrixAt(4 * i + blade, transform);
      track?.union(
        leaf.copy(slides.geometry.boundingBox!).applyMatrix4(transform),
      );
    }
  }
  function mount(p: T.Group, id: Entrance) {
    const x = entrances.indexOf(id) * 280 + 4;
    p.updateWorldMatrix(true, false);
    const index = frames.length;
    const track = new T.Box3();
    const frame = { id, base: p.matrixWorld.clone(), travel: 1, track };
    frames.push(frame);
    position(index, track);
    frame.travel = 0;
    position(index, track);
    track.expandByScalar(0.002);

    // Shadowed reveal and side pockets. The lit sill is below the moving panels.
    for (const side of [-1, 1]) {
      box(p, trim.ink, side * 1.02, 1.68, 2.96, 0.07, 2.6, 0.29);
      box(p, trim.brass, side * 0.979, 1.66, 3.035, 0.024, 2.54, 0.045);
      box(p, trim.ink, side * 1.28, 1.68, 3.18, 0.58, 2.64, 0.05);
      box(p, trim.ivory, side * 1.295, 1.68, 3.22, 0.49, 2.64, 0.14);
      box(p, trim.orange, side * 1.095, 1.68, 3.31, 0.086, 2.64, 0.06);
      box(p, trim.grey, side * 1.34, 1.66, 3.299, 0.19, 2.56, 0.04);
      box(p, trim.white, side * 1.34, 1.72, 3.33, 0.04, 1.86, 0.033);
    }
    box(p, trim.ink, 0, 3.15, 3.06, 3.06, 0.49, 0.48);
    box(p, trim.ivory, 0, 3.225, 3.278, 2.98, 0.36, 0.1);
    box(p, trim.brass, 0, 3.14, 3.35, 2.48, 0.47, 0.07);
    box(p, trim.ink, 0, 3.14, 3.4, 2.39, 0.42, 0.045);
    part(p, tile(1.48, 0.41, x, 420, 272, 80), art, 0, 3.14, 3.43);
    box(p, trim.white, 0, 2.915, 3.29, 1.98, 0.043, 0.11);
    box(p, trim.ink, 0, 0.384, 3.11, 2.12, 0.066, 0.6);
    box(p, trim.white, 0, 0.41, 3.403, 1.89, 0.018, 0.023);
  }

  function update(current: Room | undefined, dt: number, reduce: boolean) {
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      const next = gateTravel(frame.travel, current === frame.id, dt, reduce);
      if (next === frame.travel) continue;
      frame.travel = next;
      position(i);
      mark(4 * i, 4 * i + 3);
    }
  }
  // Match the walk clock in both directions. The panels must be in
  // their pockets by the time the traveller crosses the threshold.
  function seek(id: Room, aperture: number) {
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      const next = id === frame.id ? Math.min(1, aperture * 2) : 0;
      if (frame.travel === next) continue;
      frame.travel = next;
      position(i);
      mark(4 * i, 4 * i + 3);
    }
  }
  function clip(lens: T.Frustum) {
    // Keep all four leaves of an entrance together. Swap only when
    // a newly visible track sits behind a hidden one. Position() reads
    // the current aperture, including on a mid-slide camera reversal.
    let visible = 0;
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      if (!lens.intersectsBox(frame.track)) continue;
      if (i !== visible) {
        frames[i] = frames[visible];
        frames[visible] = frame;
        position(visible);
        position(i);
        mark(4 * visible, 4 * i + 3);
      }
      visible++;
    }
    slides.count = 4 * visible;
    slides.visible = visible > 0;
  }
  return { mount, update, seek, clip };
}
