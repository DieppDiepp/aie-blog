import * as T from "three";
import { instanceUpdates } from "./instance-updates";
import { box, part } from "./parts";
import {
  doorAtlas,
  enamelTiles,
  entrancePaint,
  entrances,
  type Entrance,
} from "./portal-paint";
import type { Room } from "./zones";

type Trim = Record<
  "ink" | "brass" | "ivory" | "orange" | "white" | "grey",
  T.Material
>;

// Stepped edges and recessed bronze threshold on a single instanced
// surface. Keep both tracks clear even when two leaves fully overlap.
export function slidingLeaf() {
  // Preserve the thin brass crossbar. The lower aperture exposes the
  // bench and the floor at human eye level through the scaled shell.
  const xs = [0, 5, 15, 145, 155, 160],
    ys = [0, 42, 246, 260, 416, 438, 494];
  const edge = [0, 0.009, 0.005, 0.005, 0.009, 0],
    ridge = [0, -0.008, -0.008, -0.008, -0.008, 0.009, 0.009];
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
    uv.setXY(
      i,
      (doorAtlas.leafX + xs[u]) / doorAtlas.width,
      1 - (doorAtlas.leafY + ys[v]) / doorAtlas.height,
    );
  }
  // Compact both window cells out of the index. During a slide the
  // hidden leaf cannot write depth across the visible one's aperture.
  const indices = g.index!.array;
  const cols = xs.length - 1;
  let used = 0;
  for (let i = 0; i < indices.length; i += 6) {
    const cell = i / 6;
    if (cell === cols + 2 || cell === 3 * cols + 2) continue;
    indices.copyWithin(used, i, i + 6);
    used += 6;
  }
  g.setIndex(new T.BufferAttribute(indices.subarray(0, used), 1));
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
      (x + dx * uv.getX(i)) / doorAtlas.width,
      1 - (y + dy * (1 - uv.getY(i))) / doorAtlas.height,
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
  const art = entrancePaint();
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
    const { jamb, lintel } = enamelTiles(id);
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
      box(
        p,
        id === "lab" ? trim.orange : trim.brass,
        side * 1.095,
        1.68,
        3.31,
        0.086,
        2.64,
        0.06,
      );
      part(p, tile(0.33, 2.48, ...jamb), art, side * 1.315, 1.68, 3.303);
      box(p, trim.white, side * 1.505, 1.72, 3.31, 0.034, 1.86, 0.033);
    }
    box(p, trim.ink, 0, 3.15, 3.06, 3.06, 0.49, 0.48);
    box(p, trim.ivory, 0, 3.225, 3.278, 2.98, 0.36, 0.1);
    box(p, trim.brass, 0, 3.14, 3.35, 2.48, 0.47, 0.07);
    box(p, trim.ink, 0, 3.14, 3.4, 2.39, 0.42, 0.045);
    part(p, tile(1.47, 0.38, ...lintel), art, 0, 3.14, 3.43);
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
  return { mount, update, seek, clip, slides };
}
