import * as T from "three";
import { surfaceNormals } from "./float-xyz";
import type { bridges } from "./archipelago";
import { packPosition } from "./plaza-batches";
import { fixLocal } from "./parts";
import { deckY } from "./deck-bounds";
import { woods } from "./woodland";
import { scatter } from "./scatter";
import { terrainProbe, tarn } from "./terrain";
import { vergeBeds } from "./verge";
import { corner as tag, vergeMaterial, vergeReach } from "./verge-light";

export { vergeReach };

const colors = {
  desk: [0x497545, 0xc1d866, 0xff6f9f, 0xffebcf, 0xf74a54],
  sky: [0x266060, 0x84d2ba, 0xa290ff, 0xe4fcff, 0x487ccb],
  lab: [0x557640, 0xd0ce59, 0xffae2f, 0xff593a, 0xb44732],
  plaza: [0x676832, 0xc4c246, 0xffbd55, 0xffe0ab, 0x8e3022],
};
const tau = 2 * Math.PI,
  cream = 0xffedc9,
  honey = 0xffbe45,
  oak = 0x965639,
  bark = 0x522f2b;
type Ring = [y: number, radius: number, color: number];

// Local +Z looks back at the bridge. Seat each plant separately on the
// triangulated ground, while keeping the parts of a prop level together.
export function* woodlandDecor(
  bridge: (typeof bridges)[number],
  wind = new T.Uniform(0),
  force = new T.Uniform(new T.Vector2()),
) {
  const id = bridge.site.id,
    pond = tarn(bridge);
  const [leaf, tip, bloom, light, accent] = colors[id];
  const random = scatter(id.charCodeAt(0) * 1511);
  const positions: number[] = [],
    pigments: number[] = [],
    indices: number[] = [];
  // The path runs from the pavilion to the bridge. Group the islands'
  // props along that axis so one indexed draw can omit both unseen ends.
  const beds: Bed[] = [];
  let start = 0,
    pointStart = 0;
  const vertex = new T.Vector3();
  function finishBed(depth: number, flexible = false) {
    if (start === indices.length) return;
    const box = new T.Box3();
    for (; pointStart < positions.length; pointStart += 3)
      box.expandByPoint(vertex.fromArray(positions, pointStart));
    // The entire patch is less than 32 m wide. One millimetre covers
    // the Float32 conversion and the half-step of its packed position.
    beds.push({
      box: box.expandByScalar(0.001 + (flexible ? vergeReach : 0)),
      depth,
      start,
      end: indices.length,
    });
    start = indices.length;
  }
  const palette = new Map<number, T.Color>();
  let ox = 0,
    oy = 0,
    oz = 0;
  const ground = terrainProbe();
  function anchor(x: number, z: number) {
    ox = bridge.site.x - x * bridge.z - z * bridge.x;
    oz = bridge.site.z + x * bridge.x - z * bridge.z;
    oy = deckY + ground(ox, oz);
  }
  function point(
    x: number,
    y: number,
    z: number,
    c: number,
    shade = 1,
    bend = 0,
    kind: number = tag.plain,
  ) {
    const index = positions.length / 3;
    positions.push(
      ox - x * bridge.z - z * bridge.x,
      oy + y,
      oz + x * bridge.x - z * bridge.z,
    );
    let paint = palette.get(c);
    if (!paint) {
      paint = new T.Color(c);
      palette.set(c, paint);
    }
    const k = 255 * shade;
    pigments.push(
      Math.min(255, Math.round(paint.r * k)),
      Math.min(255, Math.round(paint.g * k)),
      Math.min(255, Math.round(paint.b * k)),
      Math.round(31 * (1 - Math.min(1, bend))) * 8 + kind,
    );
    return index;
  }

  // Rings are also used horizontally for little round doors and windows.
  function form(x: number, z: number, n: number, rings: Ring[], front = false) {
    let last = -1;
    for (const [y, r, c] of rings) {
      const start = positions.length / 3;
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n,
          u = r * Math.sin(a),
          v = r * Math.cos(a);
        if (front) point(x + u, z - v, y, c);
        else point(x + u, y, z + v, c, i % 2 ? 1 : 0.84);
        const j = (i + 1) % n;
        if (last >= 0)
          indices.push(
            last + i,
            last + j,
            start + i,
            start + i,
            last + j,
            start + j,
          );
      }
      last = start;
    }
    for (let i = 1; i < n - 1; i++) {
      indices.push(last, last + i, last + i + 1);
      if (rings[0][0] > 0) {
        const bottom = last - n * (rings.length - 1);
        indices.push(bottom, bottom + i + 1, bottom + i);
      }
    }
  }
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
  ) {
    // Duplicate hard corners so planed boards keep crisp edges while
    // sharing the smooth material already used by the island landmarks.
    for (const face of [
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
      [4, 5, 6, 7],
      [0, 3, 2, 1],
    ]) {
      const i = positions.length / 3;
      for (const corner of face) {
        const level = corner >= 4;
        const s = corner % 4;
        point(
          x + (s === 1 || s === 2 ? 0.5 : -0.5) * w,
          y + (level ? h : 0),
          z + (s < 2 ? 0.5 : -0.5) * d,
          c,
          level ? 1 : 0.68,
        );
      }
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
  }
  function mushroom(x: number, z: number, h: number) {
    form(x, z, 7, [
      [-0.06, 0.17 * h, oak],
      [0.14 * h, 0.18 * h, cream],
      [0.56 * h, 0.105 * h, cream],
      [0.58 * h, 0.42 * h, light],
      [0.68 * h, 0.44 * h, accent],
      [0.93 * h, 0.23 * h, accent],
      [h, 0.08 * h, bloom],
    ]);
  }

  // A tiny inhabited corner visible at the end of each crossing.
  const dry = -Math.sign(pond.x);
  const { corner } = woods.find((h) => h.bridge.site.id === id)!;
  anchor(corner.u, corner.v);
  if (id === "desk") {
    // A strawberry cap with cream scales and a recessed, brass-knobbed door.
    form(0, 0, 14, [
      [-0.12, 0.49, oak],
      [0.1, 0.46, cream],
      [0.66, 0.38, cream],
      [0.69, 0.76, honey],
      [0.79, 0.79, accent],
      [1.23, 0.48, accent],
      [1.36, 0.22, bloom],
    ]);
    for (let i = 0; i < 9; i++) {
      const a = (i * tau) / 9;
      form(0.58 * Math.sin(a), 0.58 * Math.cos(a), 6, [
        [0.97, 0.1, cream],
        [1.13, 0.063, cream],
      ]);
    }
    form(
      0,
      0.31,
      12,
      [
        [0.31, 0.26, oak],
        [0.475, 0.245, oak],
        [0.48, 0.19, bark],
      ],
      true,
    );
    block(0, 0.012, 0.437, 0.38, 0.3, 0.097, bark);
    form(
      0.112,
      0.228,
      6,
      [
        [0.48, 0.033, honey],
        [0.524, 0.028, honey],
      ],
      true,
    );
    for (const s of [-1, 1]) mushroom(0.67 * s, 0.23, s > 0 ? 0.43 : 0.29);
  } else if (id === "sky") {
    // A snow-capped nesting tower with a tiny perch and brass finial.
    form(0, 0, 7, [
      [-0.16, 0.22, bark],
      [0.15, 0.18, oak],
      [0.23, 0.08, honey],
      [0.97, 0.075, oak],
      [1.16, 0.32, bark],
    ]);
    block(0, 1.16, 0, 0.86, 0.063, 0.8, cream);
    block(0, 1.22, 0, 0.55, 0.47, 0.53, accent);
    form(
      0,
      1.47,
      10,
      [
        [0.263, 0.129, honey],
        [0.277, 0.117, honey],
        [0.28, 0.09, 0x162138],
      ],
      true,
    );
    block(0, 1.305, 0.355, 0.05, 0.045, 0.24, honey);
    form(0, 0, 8, [
      [1.67, 0.49, oak],
      [1.74, 0.49, light],
      [2.06, 0.068, light],
      [2.11, 0.075, honey],
      [2.175, 0.024, honey],
    ]);
  } else if (id === "lab") {
    // Slatted produce crate with striped pumpkins spilling onto the grass.
    for (const s of [-1, 1]) {
      for (const t of [-1, 1])
        block(s * 0.51, -0.075, t * 0.31, 0.08, 0.6, 0.08, bark);
      for (let i = 0; i < 3; i++) {
        block(0, 0.02 + 0.16 * i, s * 0.376, 1.12, 0.135, 0.049, oak);
        block(s * 0.576, 0.02 + 0.16 * i, 0, 0.049, 0.135, 0.72, oak);
      }
    }
    block(0, 0.19, 0, 1.03, 0.1, 0.64, bark);
    for (const [x, y, z, r, c] of [
      [-0.219, 0.28, 0, 0.298, 0xd55c19],
      [0.266, 0.29, 0.065, 0.218, honey],
      [0.62, -0.04, 0.665, 0.314, bloom],
      [-0.24, -0.03, 0.63, 0.218, accent],
    ]) {
      form(x, z, 12, [
        [y, 0.49 * r, c],
        [y + 0.51 * r, r, c],
        [y + 1.17 * r, 0.95 * r, c],
        [y + 1.54 * r, 0.54 * r, c],
        [y + 1.47 * r, 0.15 * r, oak],
        [y + 1.97 * r, 0.107 * r, leaf],
      ]);
    }
  } else {
    // A reading stump with ribbon bookmarks, a saucer, and a cup of tea.
    form(0, 0, 12, [
      [-0.12, 0.72, bark],
      [0.23, 0.6, oak],
      [0.51, 0.58, bark],
      [0.535, 0.53, 0xd89b56],
    ]);
    for (let j = 0; j < 3; j++) {
      const x = -0.195 + 0.038 * (j % 2),
        y = 0.535 + j * 0.108,
        c = [accent, 0x296255, 0x32416a][j];
      block(x, y, 0, 0.46, 0.018, 0.55, c);
      block(x, y + 0.018, 0, 0.422, 0.072, 0.515, cream);
      block(x, y + 0.09, 0, 0.46, 0.018, 0.55, c);
      block(x - 0.222, y, -0.003, 0.034, 0.105, 0.54, c);
      block(x + 0.07 * j, y + 0.044, 0.28, 0.043, 0.01, 0.081, honey);
    }
    form(0.299, 0.093, 12, [
      [0.535, 0.129, light],
      [0.568, 0.181, cream],
      [0.58, 0.075, cream],
      [0.72, 0.118, cream],
      [0.739, 0.124, honey],
      [0.741, 0.109, bark],
    ]);
    // Hollow loop handle.
    let last = 0;
    for (let i = 0; i <= 10; i++) {
      const a = (i - 5) * 0.41;
      const start = positions.length / 3;
      for (let j = 0; j < 5; j++) {
        const b = (j * tau) / 5,
          r = 0.049 + 0.012 * Math.sin(b);
        point(
          0.419 + r * Math.cos(a),
          0.654 + r * Math.sin(a),
          0.093 + 0.012 * Math.cos(b),
          cream,
        );
        if (i) {
          const k = (j + 1) % 5;
          indices.push(
            last + j,
            start + j,
            last + k,
            last + k,
            start + j,
            start + k,
          );
        }
      }
      last = start;
    }
  }

  finishBed(corner.v);
  yield;
  function fern(scale: number) {
    const phase = random() * tau;
    const base = point(0, -0.018, 0, leaf, 0.42);
    // A pinched root, two staggered shoulders and a rolled lip.
    // The sheltered, taller plants carry one extra frond.
    const count = scale < 0.34 ? 3 : 4;
    for (let i = 0; i < count; i++) {
      const a = phase + (i * tau) / count + 0.13 * (i % 2);
      const r = scale * (0.83 + 0.45 * random());
      const dx = Math.sin(a) * r,
        dz = Math.cos(a) * r;
      const curl = i % 2 ? 0.22 : -0.19;
      const x = dx + curl * dz,
        z = dz - curl * dx;
      // An uphill blade must clear the slope even at full crosswind.
      // Sample once during assembly, in the same triangle as the player.
      const rise =
        deckY +
        ground(
          ox - x * bridge.z - z * bridge.x,
          oz + x * bridge.x - z * bridge.z,
        ) -
        oy;
      const arch = Math.max(r * (0.54 + 0.38 * random()), rise + 0.22 * r);
      const l = point(
        0.32 * dx - 0.21 * dz,
        0.73 * arch,
        0.32 * dz + 0.21 * dx,
        leaf,
        0.85,
        scale * 0.24,
        tag.leafL,
      );
      const b = point(
        0.51 * dx + 0.27 * dz,
        0.91 * arch,
        0.51 * dz - 0.27 * dx,
        leaf,
        1.42,
        scale * 0.51,
        tag.leafR,
      );
      const ridge = point(
        0.72 * dx - 0.17 * dz,
        arch,
        0.72 * dz + 0.17 * dx,
        tip,
        0.65,
        scale * 0.9,
        tag.ridge,
      );
      const t = point(
        x,
        Math.max(0.55 * arch, rise + 0.13 * r),
        z,
        tip,
        1,
        scale * 1.39,
        tag.tip,
      );
      indices.push(base, l, b, l, ridge, b, b, ridge, t);
    }
  }
  function wildflower(h: number, c: number, side: number) {
    const r = h * (0.54 + random() * 0.14);
    const tilt = random() - 0.5;
    const phase = random() * tau;
    const dx = Math.sin(phase),
      dz = Math.cos(phase);
    const x = h * (tilt * 0.45 + dx * 0.09),
      z = h * (0.08 + dz * 0.15);
    const flex = h * 1.58;
    // A folded stem still reads edge-on. The apex doubles as the throat
    // of the flower so a gust can never separate it from the stalk.
    const a = point(-0.011 * dx, -0.018, -0.011 * dz, leaf, 0.53);
    const b = point(0.011 * dx, -0.018, 0.011 * dz, leaf, 0.61);
    const knee = point(
      x * 0.38 + 0.012 * dz,
      h * 0.38,
      z * 0.38 - 0.012 * dx,
      leaf,
      0.83,
      flex * 0.38,
    );
    const center = point(x, h, z, c, 0.73, flex, tag.heart);
    indices.push(a, b, center, a, center, knee);

    // Vary the open angle and point some of the cups toward the walk.
    // Large ice flowers have eight narrow rays, the others six broad ones.
    const count = id === "sky" && h >= 0.235 ? 8 : 6;
    const opening =
      (id === "desk" ? 0.41 : id === "lab" ? 0.24 : 0.32) + tilt * 0.17;
    for (let j = 0; j < count; j++) {
      const angle = phase + (tau * j) / count;
      const u = r * Math.sin(angle),
        v = r * Math.cos(angle);
      const fold = j % 2 ? 0.102 : -0.085;
      point(
        x + u,
        h +
          r * (opening + fold) +
          (0.3 * side + tilt * 0.58) * u -
          (0.35 + dx * 0.21) * v,
        z + v,
        c,
        j % 2 ? 1.16 : 0.91,
        flex,
        j % 2 ? tag.petalR : tag.petalL,
      );
      indices.push(center, center + j + 1, center + ((j + 1) % count) + 1);
    }

    // A single lanceolate leaf opens below each bloom, at right angles
    // to the stem fold. It shares the root with the stalk.
    const d = h * 0.61;
    const l = point(
      d * (0.39 * dx - 0.25 * dz),
      0.37 * h,
      d * (0.39 * dz + 0.25 * dx),
      leaf,
      1.18,
      0.46 * h,
      tag.leafL,
    );
    const right = point(
      d * (0.51 * dx + 0.33 * dz),
      0.43 * h,
      d * (0.51 * dz - 0.33 * dx),
      leaf,
      1.51,
      0.58 * h,
      tag.leafR,
    );
    const end = point(d * dx, h * 0.54, d * dz, tip, 1.16, h, tag.tip);
    indices.push(a, l, right, l, end, right);
  }
  let step = 0;
  for (const { plants, depth } of vergeBeds(bridge)) {
    const tone = random() < 0.5 ? bloom : light;
    for (const { u, v, size, flower } of plants) {
      anchor(u, v);
      if (flower) wildflower(size, random() < 0.28 ? light : tone, Math.sign(u));
      else fern(size);
    }
    finishBed(depth, true);
    if (++step % 7 === 0) yield;
  }
  for (const [x, z] of [
    [-dry * 3.7, 29.44],
    [dry * 6.19, 18.78],
  ]) {
    for (const [u, v, h] of [
      [0, 0, 0.72],
      [0.38, 0.18, 0.4],
      [-0.23, 0.4, 0.3],
    ]) {
      anchor(x + u, z + v);
      mushroom(0, 0, h);
    }
    finishBed(z);
  }
  const sorted = new Uint16Array(indices.length);
  let cursor = 0;
  beds.sort((a, b) => a.depth - b.depth);
  for (const bed of beds) {
    const head = cursor;
    for (let i = bed.start; i < bed.end; i++) sorted[cursor++] = indices[i];
    bed.start = head;
    bed.end = cursor;
  }
  yield;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Uint8BufferAttribute(pigments, 4, true));
  geometry.setIndex(new T.BufferAttribute(sorted, 1));
  surfaceNormals(geometry, 8);
  yield;
  const mesh = new T.Mesh(geometry, vergeMaterial(wind, force));
  mesh.name = "woodland-decor-" + id;
  packPosition(mesh);
  mesh.geometry.boundingSphere!.radius += vergeReach / mesh.scale.x;
  fixLocal(mesh);
  return scenery(mesh, beds);
}

type Bed = { box: T.Box3; depth: number; start: number; end: number };
function scenery(mesh: T.Mesh, beds: Bed[]) {
  return {
    mesh,
    view(frustum: T.Frustum) {
      let left = 0,
        right = beds.length - 1;
      while (left <= right && !frustum.intersectsBox(beds[left].box)) left++;
      mesh.visible = left <= right;
      if (!mesh.visible) return;
      while (right > left && !frustum.intersectsBox(beds[right].box)) right--;
      const first = beds[left].start;
      mesh.geometry.setDrawRange(first, beds[right].end - first);
    },
  };
}
export type WoodlandDecor = ReturnType<typeof scenery>;
