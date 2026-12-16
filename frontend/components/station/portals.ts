import * as T from "three";
import { paintAlcove } from "./alcoves";
import { box, part } from "./parts";
import { symbols } from "./landmarks";
import type { Room } from "./zones";

const entrances = ["plaza", "desk", "lab"] as const;
type Entrance = (typeof entrances)[number];
type Trim = Record<
  "ink" | "brass" | "ivory" | "orange" | "white" | "grey",
  T.Material
>;

// One atlas for the three backlit rooms, their enamel signs, and all twelve
// sliding leaves. Keep a gutter at each edge for mipmaps at long distances.
function prints() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#0e2430";
  c.fillRect(0, 0, 1024, 512);
  for (const [i, id] of entrances.entries()) {
    c.save();
    c.translate(i * 280 + 4, 4);
    c.beginPath();
    c.rect(0, 0, 272, 408);
    c.clip();
    c.scale(0.85, 0.85);
    paintAlcove(c, id);
    c.restore();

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

  // Fluted blue enamel with polished edges, a luminous grip and tread.
  c.translate(850, 6);
  const enamel = c.createLinearGradient(0, 0, 0, 494);
  enamel.addColorStop(0, "#1a4350");
  enamel.addColorStop(0.22, "#4f91a0");
  enamel.addColorStop(0.47, "#214d60");
  enamel.addColorStop(1, "#0e2533");
  c.fillStyle = enamel;
  c.fillRect(0, 0, 160, 494);
  c.fillStyle = "#beeef921";
  for (const y of [72, 146]) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(160, y - 51);
    c.lineTo(160, y - 34);
    c.lineTo(0, y + 17);
    c.fill();
  }
  for (const x of [4, 145]) {
    c.fillStyle = "#0c1723";
    c.fillRect(x - 2, 0, 14, 494);
    c.fillStyle = "#ecad63";
    c.fillRect(x + 1, 0, 5, 494);
  }
  c.fillStyle = "#102332";
  c.fillRect(62, 144, 36, 210);
  c.fillStyle = "#92f9ff";
  c.fillRect(74, 154, 12, 190);
  c.fillStyle = "#cf8745";
  for (let i = 0; i < 5; i++) c.fillRect(27, 440 + i * 9, 106, 4);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map });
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
  const slides = new T.InstancedMesh(
    tile(0.505, 2.52, 850, 6, 160, 494),
    art,
    entrances.length * 4,
  );
  slides.name = "Pavilion doors";
  slides.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(slides);
  const frames: { id: Entrance; base: T.Matrix4; travel: number }[] = [];
  const transform = new T.Matrix4();
  function position(i: number) {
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
    }
  }
  function mount(p: T.Group, id: Entrance) {
    const x = entrances.indexOf(id) * 280 + 4;
    p.updateWorldMatrix(true, false);
    frames.push({ id, base: p.matrixWorld.clone(), travel: 0 });
    position(frames.length - 1);

    part(p, tile(2.04, 2.56, x, 4, 272, 408), art, 0, 1.67, 2.84);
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
    let dirty = false;
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      const next = gateTravel(frame.travel, current === frame.id, dt, reduce);
      if (next === frame.travel) continue;
      frame.travel = next;
      position(i);
      dirty = true;
    }
    if (dirty) slides.instanceMatrix.needsUpdate = true;
  }
  return { mount, update };
}
