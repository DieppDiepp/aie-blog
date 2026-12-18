import * as T from "three";
import type { bridges } from "./archipelago";
import { packPosition } from "./plaza-batches";
import { fixLocal } from "./parts";
import { deckY } from "./deck-bounds";
import { woods } from "./woodland";
import { scatter } from "./scatter";
import { terrainHeight, tarn } from "./terrain";

const colors = {
  desk: [0x497545, 0xc1d866, 0xff6f9f, 0xffebcf, 0xf74a54],
  sky: [0x266060, 0x84d2ba, 0xa290ff, 0xe4fcff, 0x487ccb],
  lab: [0x667241, 0xd6c657, 0xffad2f, 0xff7045, 0xb44732],
  plaza: [0x534f36, 0xb6b644, 0xffbd55, 0xffe0ab, 0x8e3022],
};
const tau = 2 * Math.PI,
  cream = 0xffedc9,
  honey = 0xffbe45,
  oak = 0x965639,
  bark = 0x522f2b;
type Ring = [y: number, radius: number, color: number];

// Local +Z looks back at the bridge. Seat each plant separately on the
// triangulated ground, while keeping the parts of a prop level together.
export function* woodlandDecor(bridge: (typeof bridges)[number]) {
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
  function finishBed(depth: number) {
    if (start === indices.length) return;
    const box = new T.Box3();
    for (; pointStart < positions.length; pointStart += 3)
      box.expandByPoint(vertex.fromArray(positions, pointStart));
    // The entire patch is less than 32 m wide. One millimetre covers
    // the Float32 conversion and the half-step of its packed position.
    beds.push({
      box: box.expandByScalar(0.001),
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
  function anchor(x: number, z: number) {
    ox = bridge.site.x - x * bridge.z - z * bridge.x;
    oz = bridge.site.z + x * bridge.x - z * bridge.z;
    oy = deckY + terrainHeight(ox, oz);
  }
  function point(x: number, y: number, z: number, c: number, shade = 1) {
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
      Math.round(paint.r * k),
      Math.round(paint.g * k),
      Math.round(paint.b * k),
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
    const base = point(0, -0.018, 0, leaf, 0.46);
    for (let i = 0; i < 6; i++) {
      const a = phase + (i * tau) / 6;
      const r = scale * (0.62 + 0.4 * random());
      const dx = Math.sin(a) * r,
        dz = Math.cos(a) * r;
      const mid = r * (0.55 + random() * 0.3);
      const l = point(0.5 * dx - 0.14 * dz, mid, 0.5 * dz + 0.14 * dx, leaf);
      const t = point(dx, r * 0.47, dz, tip);
      const b = point(0.5 * dx + 0.14 * dz, mid, 0.5 * dz - 0.14 * dx, leaf);
      indices.push(base, l, t, base, t, b);
    }
  }
  function wildflower(h: number, c: number) {
    const r = h * (0.3 + random() * 0.13),
      tilt = random() - 0.5;
    const stem = point(-0.011, -0.018, 0, leaf, 0.5);
    point(0.011, -0.018, 0, leaf, 0.5);
    point(0.019, h + 0.004, 0, tip);
    point(0.031, h + 0.004, 0, tip);
    indices.push(stem, stem + 1, stem + 2, stem + 1, stem + 3, stem + 2);
    const center = point(0.025, h + 0.004, 0, honey);
    for (let j = 0; j < 10; j++) {
      const a = (tau * j) / 10;
      const s = (j % 2 ? 0.47 : 1) * r;
      const dx = s * Math.sin(a),
        dz = s * Math.cos(a);
      point(0.025 + dx, h + s * 0.29 + tilt * dx - 0.46 * dz, dz, c);
      indices.push(center, center + j + 1, center + ((j + 1) % 10) + 1);
    }
  }
  // Keep plants low by the animal runs and taller in the
  // sheltered space behind them. Leave room around the irregular bank.
  function patch(x: number, z: number, tall: boolean) {
    const tone = random() < 0.5 ? bloom : light;
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4;
      const u = x + Math.sin(a) * 0.16 * Math.sqrt(i);
      const v = z + Math.cos(a) * 0.33 * Math.sqrt(i);
      if (Math.hypot((u - pond.x) / pond.rx, (v - pond.z) / pond.rz) < 1.22)
        continue;
      anchor(u, v);
      if (i % 2 === 0)
        wildflower(
          (tall ? 0.3 : 0.112) * (1 + random() * 0.42),
          i === 6 ? light : tone,
        );
      else fern((tall ? 0.32 : 0.156) * (1 + random() * 0.48));
    }
    finishBed(z);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const x = s * (3.1 + random() * 1.53);
      const z = 8.65 + i * 1.94 + random() * 0.7;
      patch(x, z, false);
      if (i === 5) yield;
    }
    patch(s * 5.13, 29.17, true);
    patch(s * 6.35, 11.73, true);
    patch(s * 6.38, 15.61, true);
    patch(s * 6.35, 23.51, true);
    yield;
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
  geometry.setAttribute("color", new T.Uint8BufferAttribute(pigments, 3, true));
  geometry.setIndex(new T.BufferAttribute(sorted, 1));
  geometry.computeVertexNormals();
  yield;
  const normals = geometry.getAttribute("normal");
  const packed = new T.Int16BufferAttribute(normals.count * 3, 3, true);
  for (let i = 0; i < normals.count; i++)
    packed.setXYZ(i, normals.getX(i), normals.getY(i), normals.getZ(i));
  geometry.setAttribute("normal", packed);
  yield;
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 0.92,
    }),
  );
  mesh.name = "woodland-decor-" + id;
  packPosition(mesh);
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
