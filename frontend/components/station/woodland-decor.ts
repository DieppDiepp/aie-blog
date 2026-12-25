import * as T from "three";
import { surfaceNormals } from "./float-xyz";
import type { bridges } from "./archipelago";
import { packPosition } from "./plaza-batches";
import { fixLocal } from "./parts";
import { deckY } from "./deck-bounds";
import { scatter } from "./scatter";
import { terrainProbe } from "./terrain";
import { toadstools, vergeBeds, vergeLayout } from "./verge";
import {
  corner as tag,
  finish,
  vergeMaterial,
  vergeReach,
} from "./verge-light";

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
  const id = bridge.site.id;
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
    // Code 31 is reserved for solid surfaces, including the cap markings.
    const stiffness = bend
      ? Math.min(30, Math.round(31 * (1 - Math.min(1, bend))))
      : 31;
    pigments.push(
      Math.min(255, Math.round(paint.r * k)),
      Math.min(255, Math.round(paint.g * k)),
      Math.min(255, Math.round(paint.b * k)),
      stiffness * 8 + kind,
    );
    return index;
  }

  function band(bottom: number, top: number, n: number) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      indices.push(
        bottom + i,
        bottom + j,
        top + i,
        top + i,
        bottom + j,
        top + j,
      );
    }
  }
  function lid(start: number, n: number, reverse = false) {
    for (let i = 1; i < n - 1; i++) {
      if (reverse) indices.push(start, start + i + 1, start + i);
      else indices.push(start, start + i, start + i + 1);
    }
  }

  // Rings are also used horizontally for little round doors and windows.
  function form(
    x: number,
    z: number,
    n: number,
    rings: Ring[],
    front = false,
    kind: number = tag.plain,
    fluted = false,
  ) {
    const base = positions.length / 3;
    for (const [y, r, c] of rings) {
      const start = positions.length / 3;
      for (let i = 0; i < n; i++) {
        const groove = fluted && y < 0.5 && !(i % 2);
        const a = (tau * i) / n + (fluted ? y * 0.19 : 0);
        const radius = groove ? r * (y < 0.2 ? 0.82 : 0.93) : r;
        const u = radius * Math.sin(a),
          v = radius * Math.cos(a);
        if (front) point(x + u, z - v, y, c, 1, 0, kind);
        else
          point(x + u, y, z + v, c, groove ? 0.32 : i % 2 ? 1 : 0.84, 0, kind);
      }
      if (start > base) band(start - n, start, n);
    }
    lid(positions.length / 3 - n, n);
    // Portals and the mushroom roof start flush against a solid backing.
    if (!front && rings[0][0] > 0 && kind !== finish.roof) lid(base, n, true);
  }
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    kind: number = tag.plain,
  ) {
    function vertexAt(corner: number) {
      const level = corner >= 4;
      const s = corner % 4;
      point(
        x + (s === 1 || s === 2 ? 0.5 : -0.5) * w,
        y + (level ? h : 0),
        z + (s < 2 ? 0.5 : -0.5) * d,
        c,
        level ? 1 : 0.68,
        0,
        kind,
      );
    }
    // Narrow mouldings share eight corners. Keep distinct face
    // normals on broad boards so their grain stays evenly lit.
    if (Math.min(w, h, d) < 0.05 || Math.max(w, d) < 0.1) {
      const start = positions.length / 3;
      for (let i = 0; i < 8; i++) vertexAt(i);
      band(start, start + 4, 4);
      lid(start, 4, true);
      lid(start + 4, 4);
      return;
    }
    for (const face of [
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
      [4, 5, 6, 7],
      [0, 3, 2, 1],
    ]) {
      const i = positions.length / 3;
      for (const corner of face) vertexAt(corner);
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
  }
  // The stem leans toward the path and disappears into the underside of
  // the cap. Separate rims keep the cool gills out of the sunlit dome's
  // normals. A shared apex replaces a ring of tiny triangles at the tip.
  function mushroom(x: number, z: number, h: number) {
    const lean = (h > 0.5 ? -0.1 : h > 0.33 ? 0.16 : -0.19) * h;
    const n = h > 0.5 ? 9 : 7;
    const edge = (angle: number) =>
      0.62 * h -
      lean * Math.sin(angle) * 0.34 +
      0.019 * h * Math.sin(3 * angle);
    const sides = h > 0.5 ? 5 : 4;
    const stem = positions.length / 3;
    for (const [y, r, c] of [
      [-0.06, 0.14, oak],
      [0.18 * h, 0.165, cream],
      [0.62 * h, 0.093, cream],
    ]) {
      const start = positions.length / 3;
      for (let i = 0; i < sides; i++) {
        const a = (tau * i) / sides;
        point(
          x + (1.6 * lean * y) / h + h * r * Math.sin(a),
          y,
          z + h * r * Math.cos(a),
          c,
        );
      }
      if (start > stem) band(start - sides, start, sides);
    }
    const center = point(x + lean, 0.51 * h, z, 0xa26950);
    const rim = center + 1;
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n + h;
      const s = Math.sin(a),
        t = Math.cos(a);
      const y = edge(a);
      point(x + lean + 0.447 * h * s, y, z + 0.437 * h * t, light);
      indices.push(center, rim + ((i + 1) % n), rim + i);
    }
    for (const [r, lift, tone, shade] of [
      [0.447, 0, accent, 0.69],
      [0.385, 0.175, accent, 1.17],
      [0.227, 0.32, bloom, 1],
    ]) {
      const start = positions.length / 3;
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n + h;
        const s = Math.sin(a),
          t = Math.cos(a);
        const y = edge(a);
        point(
          x + (1 + lift) * lean + r * h * s,
          y + lift * h,
          z + r * h * (0.437 / 0.447) * t,
          tone,
          shade,
          0,
          finish.cap,
        );
      }
      if (lift) band(start - n, start, n);
    }
    const top = point(x + 1.38 * lean, h, z, bloom, 1, 0, finish.cap);
    for (let i = 0; i < n; i++)
      indices.push(top, top - n + i, top - n + ((i + 1) % n));
  }

  // A tiny inhabited corner visible at the end of each crossing.
  const { corner, clusters } = vergeLayout(bridge);
  anchor(corner.u, corner.v);
  if (id === "desk") {
    // Mushroom cottage. Roll the eaves out over a warm gill lining and
    // inset a timber door below a little round attic light.
    form(0, 0, 16, [
      [-0.12, 0.5, oak],
      [0.08, 0.46, 0xe9bd84],
      [0.34, 0.396, cream],
      [0.61, 0.37, 0xf2cd95],
      [0.66, 0.65, oak],
      [0.71, 0.774, honey],
    ]);
    form(
      0,
      0,
      16,
      [
        [0.71, 0.774, 0xbd303e],
        [0.803, 0.787, accent],
        [0.96, 0.675, accent],
        [1.18, 0.53, accent],
        [1.31, 0.34, bloom],
        [1.37, 0.155, bloom],
      ],
      false,
      finish.roof,
    );
    form(
      0,
      0.235,
      12,
      [
        [0.288, 0.233, bark],
        [0.449, 0.226, oak],
        [0.471, 0.201, honey],
        [0.475, 0.178, bark],
      ],
      true,
    );
    finishBed(corner.v);
    // Stagger the plank heights to follow the arch.
    for (let i = -2; i <= 2; i++)
      block(
        i * 0.065,
        -0.034,
        0.46,
        0.061,
        0.429 - 0.016 * i * i,
        0.047,
        0xbd7044,
        finish.timber,
      );
    for (const s of [-1, 1])
      block(0, 0.175 + s * 0.093, 0.49, 0.338, 0.026, 0.019, oak);
    form(
      0.103,
      0.183,
      6,
      [
        [0.479, 0.027, oak],
        [0.528, 0.022, honey],
      ],
      true,
    );
    form(
      0,
      0.534,
      8,
      [
        [0.339, 0.085, oak],
        [0.391, 0.082, bark],
        [0.393, 0.066, 0xffcc69],
      ],
      true,
    );
    block(0, 0.465, 0.399, 0.012, 0.14, 0.015, oak);
    block(0, 0.53, 0.399, 0.136, 0.012, 0.015, oak);
    for (const s of [-1, 1]) mushroom(0.622 * s, 0.23, s > 0 ? 0.43 : 0.29);
  } else if (id === "sky") {
    // Snow gathers on the rolled lip of a bell roof above the brass posts.
    form(
      0,
      0,
      8,
      [
        [-0.16, 0.22, bark],
        [0.15, 0.18, oak],
        [0.208, 0.12, honey],
        [0.24, 0.084, oak],
        [0.88, 0.075, oak],
        [0.916, 0.104, honey],
        [0.97, 0.098, bark],
        [1.157, 0.32, oak],
      ],
      false,
      finish.timber,
    );
    block(0, 1.145, 0, 0.826, 0.042, 0.78, oak, finish.timber);
    block(0, 1.185, 0, 0.86, 0.042, 0.8, light);
    block(0, 1.224, 0, 0.55, 0.47, 0.53, accent, finish.timber);
    block(0, 1.226, 0, 0.594, 0.05, 0.565, 0x244678);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1])
        block(s * 0.268, 1.267, t * 0.258, 0.038, 0.415, 0.044, 0xffbf5f);
      block(s * 0.278, 1.375, 0, 0.019, 0.139, 0.141, cream);
      block(s * 0.289, 1.39, 0, 0.013, 0.108, 0.11, 0x152c53);
    }
    form(
      0,
      1.47,
      12,
      [
        [0.255, 0.129, oak],
        [0.293, 0.117, honey],
        [0.295, 0.089, 0x0f1430],
      ],
      true,
    );
    block(0, 1.305, 0.355, 0.05, 0.045, 0.24, honey);
    finishBed(corner.v);
    form(0, 0, 12, [
      [1.653, 0.392, oak],
      [1.699, 0.49, honey],
      [1.717, 0.501, 0x83acda],
      [1.757, 0.494, light],
      [1.82, 0.321, light],
      [2.027, 0.105, light],
      [2.05, 0.083, 0x22598f],
      [2.092, 0.086, honey],
      [2.181, 0.018, honey],
    ]);
  } else if (id === "lab") {
    // Slatted produce crate with striped pumpkins spilling onto the grass.
    for (const s of [-1, 1]) {
      for (const t of [-1, 1])
        block(s * 0.51, -0.075, t * 0.31, 0.08, 0.6, 0.08, bark);
      for (let i = 0; i < 3; i++) {
        block(
          0,
          0.02 + 0.16 * i,
          s * 0.376,
          1.12,
          0.135,
          0.049,
          0xbd7746,
          finish.timber,
        );
        block(
          s * 0.576,
          0.02 + 0.16 * i,
          0,
          0.049,
          0.135,
          0.72,
          oak,
          finish.timber,
        );
      }
    }
    block(0, 0.19, 0, 1.03, 0.1, 0.64, bark);
    for (const [u, y, v, r, c] of [
      [-0.219, 0.28, 0, 0.298, 0xf97718],
      [0.266, 0.29, 0.065, 0.218, honey],
      [0.305, -0.031, 0.601, 0.248, bloom],
      [-0.216, -0.022, 0.58, 0.207, accent],
    ]) {
      // Each loose fruit sits on its own part of the slope. Tight
      // bounds let the low windmill camera skip the fruit independently.
      finishBed(corner.v);
      const loose = y < 0;
      anchor(corner.u + (loose ? u : 0), corner.v + (loose ? v : 0));
      const x = loose ? 0 : u,
        z = loose ? 0 : v;
      // Tuck the stalk inside the ribs. Alternating radii and colours
      // follow each lobe from its shaded foot to the sunlit shoulder.
      const n = r > 0.28 ? 16 : 12;
      const base = positions.length / 3;
      for (const [level, radius, shade] of [
        [0, 0.55, 0.46],
        [0.66, 1, 0.94],
        [1.18, 0.893, 1.18],
        [1.49, 0.52, 1.32],
      ]) {
        const start = positions.length / 3;
        for (let i = 0; i < n; i++) {
          const a = (tau * i) / n + u;
          const rib = i % 2;
          const w = radius * r * (rib ? 1 : 0.865);
          point(
            x + Math.sin(a) * w,
            y + level * (1 + 0.043 * rib) * r,
            z + Math.cos(a) * w,
            c,
            shade * (rib ? 1 : 0.54),
          );
        }
        if (start > base) band(start - n, start, n);
      }
      const dip = point(x, y + 1.29 * r, z, oak, 0.63);
      for (let i = 0; i < n; i++)
        indices.push(dip, dip - n + i, dip - n + ((i + 1) % n));
      // Two changes of direction make the cut stem arch back over the fruit.
      const root = positions.length / 3;
      for (const [level, radius, tilt] of [
        [1.26, 0.175, 0],
        [1.72, 0.108, 0.067],
        [1.9, 0.078, 0.29],
      ]) {
        const start = positions.length / 3;
        for (let i = 0; i < 5; i++) {
          const a = (tau * i) / 5;
          point(
            x + r * (Math.sin(a) * radius + Math.sign(u) * tilt),
            y + level * r,
            z + r * (Math.cos(a) * radius - 0.53 * tilt),
            level > 1.8 ? tip : leaf,
            i % 2 ? 0.7 : 1,
          );
        }
        if (start > root) band(start - 5, start, 5);
      }
      lid(root + 10, 5);
    }
  } else {
    // A reading stump with ribbon bookmarks, a saucer, and a cup of tea.
    form(
      0,
      0,
      20,
      [
        [-0.12, 0.72, bark],
        [0.17, 0.6, 0xa46440],
        [0.448, 0.57, oak],
        [0.495, 0.585, bark],
        [0.532, 0.526, 0xe4ac6b],
        [0.533, 0.492, 0xc08644],
      ],
      false,
      tag.plain,
      true,
    );
    finishBed(corner.v);
    for (let j = 0; j < 3; j++) {
      const x = -0.195 + 0.038 * (j % 2),
        y = 0.535 + j * 0.108,
        c = [accent, 0x296255, 0x32416a][j];
      block(x, y, 0, 0.46, 0.018, 0.55, c);
      block(x, y + 0.018, 0, 0.422, 0.072, 0.515, cream, finish.timber);
      block(x, y + 0.09, 0, 0.46, 0.018, 0.55, c);
      block(x - 0.222, y, -0.003, 0.034, 0.105, 0.54, c);
      // The ribbons bend over the fore edge. Their tips split around a
      // small cutout instead of looking like pegs in the book block.
      const u = x + 0.073 * j;
      const k = positions.length / 3;
      for (const s of [-1, 1]) {
        point(u + s * 0.021, y + 0.055, 0.254, honey);
        point(u + s * 0.021, y + 0.048, 0.296, honey);
        point(u + 0.014 + s * 0.023, y - 0.015, 0.311, 0xe37938);
      }
      const notch = point(u + 0.01, y + 0.002, 0.307, honey);
      indices.push(
        k,
        k + 1,
        k + 3,
        k + 3,
        k + 1,
        k + 4,
        k + 1,
        k + 2,
        notch,
        notch,
        k + 4,
        k + 1,
        notch,
        k + 5,
        k + 4,
      );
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
      const r = scale * (0.77 + 0.45 * random());
      const dx = Math.sin(a) * r,
        dz = Math.cos(a) * r;
      const curl = i % 2 ? 0.21 : -0.17;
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
      const arch = Math.max(r * (0.41 + 0.46 * random()), rise + 0.22 * r);
      // Keep a rolled blade on every fan. The two shorter outer leaves
      // need just one fold and use the same vein coordinates.
      const short = scale < 0.31 && i !== 0;
      const left = short ? 0.43 : 0.32;
      const l = point(
        left * dx - 0.2 * dz,
        (short ? 0.68 : 0.65) * arch,
        left * dz + 0.2 * dx,
        leaf,
        short ? 1.12 : 0.85,
        scale * (short ? 0.4 : 0.24),
        tag.leafL,
      );
      const b = point(
        0.54 * dx + 0.24 * dz,
        (short ? 0.81 : 0.93) * arch,
        0.54 * dz - 0.24 * dx,
        leaf,
        1.44,
        scale * 0.55,
        tag.leafR,
      );
      const t = point(
        x,
        Math.max((short ? 0.8 : 0.57) * arch, rise + 0.13 * r),
        z,
        tip,
        1,
        scale * 1.39,
        tag.tip,
      );
      indices.push(base, l, b);
      if (short) {
        indices.push(l, t, b);
        continue;
      }
      const ridge = point(
        0.69 * dx - 0.17 * dz,
        arch,
        0.69 * dz + 0.17 * dx,
        tip,
        0.65,
        scale * 0.9,
        tag.ridge,
      );
      indices.push(l, ridge, b, b, ridge, t);
    }
  }
  // Two inclined sprays share a buried root. The two tip codes on each
  // fan also carry its handedness, so no UV or extra colour is needed.
  function tuft(h: number) {
    const root = point(0, -0.018, 0, leaf, 0.35);
    const phase = tau * random();
    // Frost and dry seed heads catch a different light from fern tips.
    const highlight = id === "lab" ? 0xf7cb69 : id === "sky" ? 0xabede7 : tip;
    for (let j = 0; j < 2; j++) {
      const a = phase + j * 1.58;
      const x = Math.cos(a) * h,
        z = Math.sin(a) * h;
      const wide = 0.425 + 0.2 * random();
      const lean = 0.19 + 0.31 * random();
      const bend = h < 0.2 ? 13 : 17; // stiffness 18/19 or 14/15
      const top = positions.length / 3;
      for (const sign of [-1, 1]) {
        point(
          sign * x * wide - lean * z,
          h * (0.81 + 0.38 * random()),
          sign * z * wide + lean * x,
          highlight,
          0.66 + 0.57 * random(),
          (sign < 0 ? bend : bend - 1) / 31,
        );
      }
      indices.push(root, top, top + 1);
    }
  }
  function wildflower(h: number, c: number, side: number) {
    const r = h * (0.506 + random() * 0.143);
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
    const center = point(x, h, z, c, 0.87, flex, tag.heart);
    indices.push(a, b, center, a, center, knee);

    // Vary the open angle and point some of the cups toward the walk.
    // Large ice flowers have eight narrow rays, the others six broad ones.
    const count = id === "sky" && h >= 0.235 ? 8 : 6;
    const opening =
      (id === "desk" ? 0.47 : id === "lab" ? 0.28 : 0.36) + tilt * 0.17;
    for (let j = 0; j < count; j++) {
      const angle = phase + (tau * j) / count;
      const u = r * Math.sin(angle),
        v = r * Math.cos(angle);
      const fold = j % 2 ? 0.078 : -0.058;
      point(
        x + u,
        h +
          r * (opening + fold) +
          (0.4 * side + tilt * 0.56) * u -
          (0.46 + dz * 0.2) * v,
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
    const contrast = tone === bloom ? light : bloom;
    for (const { u, v, size, flower, grass } of plants) {
      anchor(u, v);
      if (grass) tuft(size);
      else if (flower)
        wildflower(size, random() < 0.32 ? contrast : tone, Math.sign(u));
      else fern(size);
    }
    finishBed(depth, true);
    if (++step % 7 === 0) yield;
  }
  for (const { u: x, v: z } of clusters) {
    for (const [u, v, h] of toadstools) {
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
  const mesh = new T.Mesh(geometry, vergeMaterial(wind, force, id));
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
