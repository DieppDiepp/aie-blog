import * as T from "three";
import { surfaceNormals } from "./float-xyz";
import { bridges } from "./archipelago";
import { deckY } from "./deck-bounds";
import type { Crosswind } from "./crosswind";
import { scatter } from "./scatter";

const tau = Math.PI * 2;
type Section = [height: number, radius: number, tint: number];
type XYZ = [number, number, number];

// The large silhouettes read across a bridge. Smaller leaf clusters
// follow the curb. Keep the aisle open and all supporting stems outboard.
export function islandGardens(land: T.Group, leaf: T.Texture, air: Crosswind) {
  // Reserve u=0 for solid fixtures. Cutout sprays use the inner 90% of
  // the existing fern sheet. All triangles stay on one side of this seam.
  // On solid vertices v controls agave flex and sheen, ice or lamp light.
  const coords: number[] = [];
  const positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  const pigments = new Map<number, T.Color>();
  const rand = scatter(1729);
  const lanternGlass = 0xffefb3;
  const bronze = 0xa05e37,
    brass = 0xf9bf61,
    slate = 0x374256,
    basalt = 0x283446;
  let ox = 0,
    oz = 0,
    dx = 0,
    dz = 0;
  // Each outcrop has its own tangent X, height Y and outward normal Z.
  function site(bridge: (typeof bridges)[number], angle: number, offset = 0.5) {
    const a = Math.atan2(-bridge.x, -bridge.z) + angle;
    dx = Math.sin(a);
    dz = Math.cos(a);
    const r = bridge.radius + offset;
    ox = bridge.site.x + r * dx;
    oz = bridge.site.z + r * dz;
  }
  function point(
    x: number,
    y: number,
    z: number,
    color: number,
    shade = 1,
    u = 0,
    v = 0,
  ) {
    coords.push(u, v);
    const i = positions.length / 3;
    positions.push(ox + x * dz + z * dx, y, oz - x * dx + z * dz);
    let c = pigments.get(color);
    if (!c) {
      c = new T.Color(color);
      pigments.set(color, c);
    }
    const intensity = shade * 255;
    colors.push(
      Math.min(255, Math.round(c.r * intensity)),
      Math.min(255, Math.round(c.g * intensity)),
      Math.min(255, Math.round(c.b * intensity)),
    );
    return i;
  }
  function loop(
    n: number,
    vertex: (sn: number, cs: number, i: number) => number,
    phase = 0,
  ) {
    const ring: number[] = [];
    for (let j = 0; j < n; j++) {
      const a = phase + (tau * j) / n;
      ring.push(vertex(Math.sin(a), Math.cos(a), j));
    }
    return ring;
  }
  function join(a: number[], b: number[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      indices.push(a[i], a[j], b[i], a[j], b[j], b[i]);
    }
  }
  function fan(a: number[], center: number, down = false) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      indices.push(a[down ? j : i], a[down ? i : j], center);
    }
  }
  function lathe(profile: Section[], n = 8, scale = 1) {
    let last: number[] | undefined;
    for (const [y, r, c] of profile) {
      const next = loop(
        n,
        (s, t, i) =>
          point(
            s * r,
            y,
            t * r * scale,
            c,
            i % 2 ? 1 : 0.84,
            0,
            c === lanternGlass ? 255 : 0,
          ),
        Math.PI / n,
      );
      if (last) join(last, next);
      else fan(next, point(0, y, 0, c, 0.58), true);
      last = next;
    }
    const [height, , color] = profile[profile.length - 1];
    fan(last!, point(0, height, 0, color));
  }
  // Suspended pockets slot over the brass rim. The dark lower taper
  // reaches into the gallery, leaving no floating trees over the clouds.
  function socket(width: number, stone: number, edge: number) {
    lathe(
      [
        [-0.93, width * 0.44, basalt],
        [-0.36, width * 0.86, stone],
        [0.09, width, stone],
        [0.155, width, edge],
        [0.18, width * 0.91, 0x433430],
      ],
      6,
      0.42 / width,
    );
  }
  function bough(
    start: XYZ,
    end: XYZ,
    base: number,
    tip: number,
    color: number,
  ) {
    const axis = new T.Vector3(...end).sub(new T.Vector3(...start)).normalize();
    const side = new T.Vector3(axis.y, -axis.x, 0).normalize();
    const front = new T.Vector3().crossVectors(side, axis);
    function section([x, y, z]: XYZ, w: number) {
      return loop(5, (s, c) =>
        point(
          x + w * (s * side.x + c * front.x),
          y + w * (s * side.y + c * front.y),
          z + w * (s * side.z + c * front.z),
          color,
          0.85 + 0.26 * s,
        ),
      );
    }
    join(section(start, base), section(end, tip));
  }
  // Pitch each spray around an actual branch. The diagonal also tilts
  // sideways, breaking the outline from both the path and aerial lenses.
  function spray(
    center: XYZ,
    angle: number,
    w: number,
    h: number,
    lean: number,
    base: number,
    tip: number,
  ) {
    const [x, y, z] = center,
      sn = Math.sin(angle),
      cs = Math.cos(angle);
    const skew = Math.sin(3 * angle) * h * 0.17;
    const first = positions.length / 3;
    for (const t of [-1, 1])
      for (const s of [-1, 1]) {
        const across = s * w * (0.5 - 0.08 * t);
        const up = y + 0.5 * t * h + skew * s;
        const depth = z + 0.5 * t * lean * cs - across * sn;
        point(
          x + across * cs + 0.5 * t * lean * sn,
          up,
          up < 2.32 ? Math.max(-0.39, depth) : depth,
          t > 0 ? tip : base,
          t > 0 ? 1 : 0.84,
          s > 0 ? 243 : 12,
          t > 0 ? 243 : 12,
        );
      }
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
  }
  function blossom(x: number, y: number, z: number, w: number, light: number) {
    const phase = rand() * tau;
    for (let j = 0; j < 3; j++) {
      const a = phase + j * 2.4;
      spray(
        [
          x + 0.22 * w * Math.sin(a),
          y + (0.16 * j - 0.24) * w,
          z + 0.21 * w * Math.cos(a),
        ],
        a,
        w * 1.69,
        w * (j === 2 ? 0.93 : 1.27),
        w * (0.82 * j - 0.63),
        j === 0 ? 0x7b2252 : j === 1 ? 0xc33770 : 0xf57290,
        j === 2 ? 0xffe7d5 : light,
      );
    }
  }
  function cherry(h: number, hand: number) {
    socket(0.89, 0x84585c, 0xf0a86a);
    const bend: XYZ = [hand * 0.22, h * 0.38, 0.03],
      fork: XYZ = [-hand * 0.12, h * 0.59, -0.04];
    bough([0, 0.1, 0], bend, 0.245, 0.16, 0x5e3935);
    bough(bend, fork, 0.18, 0.144, 0x653238);
    const seed = rand();
    for (let i = 0; i < 5; i++) {
      const a = seed + i * 2.4;
      const x = Math.sin(a) * h * 0.39,
        z = Math.cos(a) * 0.93 - 0.19;
      const elbow: XYZ = [x * 0.69, h * (0.64 + i * 0.046), z * 0.5];
      // Even the lowest canopy reaches over the walk above head height.
      const high = h * (0.845 + i * 0.048);
      bough(fork, elbow, 0.123, 0.066, 0x6e3842);
      bough(elbow, [x, high, z], 0.069, 0.014, 0x80464d);
      blossom(x, high, z, 0.85 + rand() * 0.48, i % 2 ? 0xffc7c0 : 0xff9db1);
      if (i % 2 === 0) blossom(x * 0.72, high - 0.31, z + 0.38, 0.63, 0xffb4ae);
    }
    blossom(fork[0], h + 0.45, 0, 1.26, 0xffd7ca);
  }
  function lantern() {
    lathe(
      [
        [-0.52, 0.36, basalt],
        [0.17, 0.39, slate],
        [0.24, 0.19, 0x897a70],
        [0.94, 0.13, 0xc4ab8e],
        [1.02, 0.39, slate],
        [1.1, 0.25, brass],
        [1.13, 0.23, lanternGlass],
        [1.51, 0.23, lanternGlass],
        [1.54, 0.24, brass],
        [1.56, 0.59, basalt],
        [1.84, 0.14, slate],
        [2.04, 0.045, brass],
      ],
      4,
    );
    for (const sign of [-1, 1]) {
      const x = sign * 0.17;
      bough([x, 1.04, -0.17], [x, 1.55, -0.17], 0.023, 0.029, basalt);
    }
  }
  function cypress(h: number) {
    socket(0.63, 0x9e765b, brass);
    bough([0, 0.17, 0], [h * 0.034, h * 0.74, 0], 0.101, 0.016, 0x563624);
    for (let j = 0; j < 9; j++) {
      const f = j / 8,
        a = j * 2.4;
      const width = h * (0.23 + 0.16 * Math.sin(0.35 + f * 3));
      spray(
        [
          0.09 * Math.sin(a) + f * h * 0.042,
          h * (0.31 + 0.59 * f),
          0.08 * Math.cos(a),
        ],
        a,
        width,
        h * (0.42 - 0.12 * f),
        h * 0.1,
        f < 0.45 ? 0x8d391c : 0xe98115,
        f < 0.45 ? 0xf7941e : 0xffda4b,
      );
    }
  }
  function cloister(
    bridge: (typeof bridges)[number],
    center: number,
    count: number,
  ) {
    const span = 0.32,
      r = bridge.radius + 0.54;
    const sandstone = 0xeabf82,
      limestone = 0xffe4b3;
    for (let j = 0; j <= count; j++) {
      const angle = center + span * (j - count / 2);
      site(bridge, angle, 0.54);
      lathe(
        [
          [-0.5, 0.43, bronze],
          [0.28, 0.42, limestone],
          [0.44, 0.26, bronze],
          [2.55, 0.21, sandstone],
          [2.69, 0.36, limestone],
          [2.78, 0.35, brass],
        ],
        6,
      );
      if (j === count) break;
      site(bridge, angle + span / 2, r * Math.cos(span / 2) - bridge.radius);
      const half = r * Math.sin(span / 2);
      let last: number[] | undefined;
      // Chord between neighbouring column centres. A dark soffit and
      // gold key make each opening recognizable from the approach.
      for (let k = 0; k <= 12; k++) {
        const a = (Math.PI * k) / 12;
        const edge = (w: number, z: number, c: number) =>
          point(
            -Math.cos(a) * (half + w),
            2.72 + Math.sin(a) * (half + w),
            z,
            c,
          );
        const slice = [
          edge(-0.17, -0.14, bronze),
          edge(0.17, -0.14, k === 6 ? brass : limestone),
          edge(0.17, 0.14, sandstone),
          edge(-0.17, 0.14, bronze),
        ];
        if (last) join(last, slice);
        last = slice;
      }
      lathe(
        [
          [half + 2.41, 0.105, bronze],
          [half + 2.98, 0.25, brass],
          [half + 3.08, 0.08, limestone],
        ],
        4,
      );
    }
  }

  function agave(size: number) {
    // A rolled lip above recessed soil, with the taper sunk into the hull.
    lathe(
      [
        [-0.93, 0.28, basalt],
        [-0.27, 0.54, 0x7f432f],
        [0.095, 0.66, 0xd77c42],
        [0.149, 0.69, 0xf1af65],
        [0.188, 0.64, 0xffd398],
        [0.148, 0.52, 0x412930],
      ],
      6,
      0.62,
    );
    // Successive leaves unfurl from the upright centre. The two folded
    // sections keep a cool channel between the warm edges of each blade.
    const phase = 17 * size;
    for (let i = 0; i < 11; i++) {
      const a = phase + i * 2.4;
      const u = i / 10;
      const turn = Math.sin(3 * a + phase);
      const width = size * (0.154 - 0.068 * u);
      const reach = size * (1.05 - 0.83 * u + 0.08 * turn);
      const high = size * (0.36 + 0.89 * u + 0.066 * Math.cos(2 * a));
      function section(t: number, y: number, w: number, flex: number) {
        const angle = a + 0.28 * t * turn;
        const s = Math.sin(angle),
          c = Math.cos(angle);
        const r = reach * t;
        const blade = (side: number, color: number, shade: number) =>
          point(
            r * s + side * w * c,
            0.136 + high * y + w * (0.24 * Math.abs(side) + 0.16 * turn * side),
            (r * c - side * w * s) * 0.36,
            color,
            shade,
            0,
            flex,
          );
        return [
          blade(-1, t < 0.5 ? 0x4b9984 : 0xaed595, 0.94),
          blade(0, t < 0.5 ? 0x144745 : 0x338376, 0.88),
          blade(1, t < 0.5 ? 0x7fba83 : 0xe0e497, 0.92),
        ];
      }
      const root = point(0, 0.136, 0, 0x102b30, 0.72, 0, 1);
      const [l, m, r] = section(0.32, 0.54 - 0.2 * u, width, 9);
      const [p, q, s] = section(0.72, 0.85 - 0.135 * u, 0.64 * width, 39);
      const tip = point(
        Math.sin(a + 0.38 * turn) * reach,
        0.136 + high * (0.67 + 0.33 * u + 0.094 * turn),
        Math.cos(a + 0.38 * turn) * reach * 0.36,
        i < 4 ? 0xed9951 : 0xffda79,
        1,
        0,
        72,
      );
      indices.push(
        root, l, m, root, m, r,
        l, p, m, m, p, q, m, q, r, r, q, s,
        p, tip, q, q, tip, s,
      );
    }
  }
  function scoop(h: number, hand: number) {
    lathe(
      [
        [-0.65, 0.49, slate],
        [0.19, 0.5, 0xd15023],
        [0.27, 0.26, brass],
        [0.48, 0.24, slate],
        [h - 0.45, 0.24, bronze],
        [h - 0.4, 0.3, brass],
        [h - 0.29, 0.3, 0xcc5127],
        [h, 0.26, bronze],
      ],
      8,
    );
    // Sweep a bell from the vertical socket into the prevailing wind,
    // then return down the inside to a dark recessed throat.
    const neck = (a: number, x: number, r: number, color: number) =>
      loop(10, (s, c, i) => {
        const across = r * c;
        const along = r * s * Math.cos(a) + x;
        return point(
          hand * along * 0.8 + across * 0.6,
          h + Math.sin(a) * (0.61 - r * s),
          -0.6 * along + across * 0.8 * hand,
          color,
          i % 2 ? 0.79 : 1,
        );
      });
    let previous = neck(0, 0, 0.257, bronze);
    for (const [a, d, r, color] of [
      [0.55, 0.082, 0.28, 0xd27734],
      [1.07, 0.29, 0.36, bronze],
      [Math.PI / 2, 0.61, 0.55, 0xe2772a],
      [Math.PI / 2, 0.89, 0.71, brass],
      [Math.PI / 2, 0.9, 0.59, 0xffd28b],
      [Math.PI / 2, 0.67, 0.47, 0x1a202d],
    ]) {
      const ring = neck(a, d, r, color);
      join(previous, ring);
      previous = ring;
    }
    fan(previous, point(hand * 0.38, h + 0.61, -0.285, 0x090d13));
  }
  function fir(h: number) {
    socket(0.86, 0x4e6682, 0x8fd3d9);
    bough([0, 0.11, 0], [0, h * 0.875, 0], 0.144, 0.024, 0x66453a);
    for (let j = 0; j < 5; j++) {
      const span = (0.24 - j * 0.033) * h;
      const count = j > 2 ? 4 : 5;
      for (let i = 0; i < count; i++) {
        const a = (i * tau) / count + j * 2.42;
        const curl = Math.sin(17 * h + 4.17 * i + j);
        spray(
          [
            Math.sin(a) * span * (0.27 + curl * 0.06),
            h * (0.32 + j * 0.15 + curl * 0.016),
            Math.cos(a) * span * 0.22,
          ],
          a,
          span * 1.33 + 0.22,
          h * (0.337 + 0.018 * curl),
          -span * (1.12 + 0.16 * curl),
          j < 3 ? 0x133355 : 0x23577b,
          j === 4 ? 0xf2feff : 0xa6e3f1,
        );
      }
    }
  }
  function geode(scale: number) {
    socket(0.8, slate, 0x75aecf);
    for (const side of [-1, 0, 1]) {
      const h = scale * (side === 0 ? 1 : side === 1 ? 0.64 : 0.43);
      const w = side === 0 ? 0.26 : 0.18;
      const tint = side === 0 ? 0x138ae8 : 0x5361c4;
      const cap = side === 0 ? 0x8af5ff : 0x94cbff;
      const ridge = h * 0.77;
      // Duplicate the edges here only. Each prism face has its own
      // normal and the adjacent facets catch different sky reflections.
      for (let i = 0; i < 5; i++) {
        const edge = (k: number, top: boolean) => {
          const a = (tau * k) / 5;
          return point(
            side * (top ? 0.74 : 0.32) + w * Math.sin(a),
            top ? ridge : 0.14,
            w * Math.cos(a),
            top ? cap : tint,
            i % 2 ? 0.61 : 1,
            0,
            top ? 170 : 100,
          );
        };
        const a = edge(i, false),
          b = edge(i + 1, false),
          c = edge(i, true),
          d = edge(i + 1, true);
        const peak = point(side * 0.84, h, 0, 0xe4ffff, 1, 0, 185);
        indices.push(a, b, c, b, d, c, c, d, peak);
      }
    }
  }
  // Three overlapping fans per tuft. Root the lower edge below the
  // walking plane, then turn the two shorter fans out across the soil.
  function margin(bridge: (typeof bridges)[number], base: number, tip: number) {
    for (let i = 0; i < 36; i++) {
      const a = 0.31 + ((tau - 0.62) * (i + rand())) / 36;
      site(bridge, a, -0.13 - rand() * 0.68);
      const skew = rand() - 0.5;
      // Ten samples per fan preserve the layout of the next island.
      for (let j = -1; j <= 1; j++) {
        const x = j * 0.127 + 0.064 * rand();
        const z = 0.17 * rand() - 0.14;
        const angle = j * 0.93 + 0.72 * (rand() - 0.5) + skew;
        const u = Math.cos(angle),
          v = Math.sin(angle);
        const height = (j ? 0.065 : 0.105) + 0.07 * rand();
        const width = (j ? 0.136 : 0.202) + 0.09 * rand();
        const lean = 0.044 + 0.13 * rand();
        const spread = 0.051 + 0.096 * rand();
        const curl = (rand() - 0.5) * 0.064;
        const tone = 0.8 + 0.39 * rand();
        const low = deckY - 0.147 - 0.06 * rand();
        const first = positions.length / 3;
        for (let up = 0; up <= 1; up++)
          for (let side = -1; side <= 1; side += 2) {
            const span = side * width * (up ? 1 : 0.42);
            point(
              x + span * u + up * (j * spread + skew * 0.11),
              up ? height + side * curl : low,
              z - span * v - up * lean,
              up ? tip : base,
              up ? tone : 0.3,
              side > 0 ? 243 : 12,
              up ? 243 : 0,
            );
          }
        indices.push(
          first, first + 1, first + 2,
          first + 2, first + 1, first + 3,
        );
      }
    }
  }
  for (const bridge of bridges) {
    switch (bridge.site.id) {
      case "desk":
        for (const a of [-2.68, -1.72, -0.86, 0.57, 1.5, 2.45]) {
          site(bridge, a, 0.52);
          cherry(3.77 + rand() * 1.49, Math.sign(a));
        }
        for (const a of [-2.16, -0.37, 0.89, 1.96]) {
          site(bridge, a);
          lantern();
        }
        margin(bridge, 0x4e5434, 0xffa8ae);
        break;
      case "plaza":
        cloister(bridge, -1.06, 3);
        cloister(bridge, 1.22, 3);
        cloister(bridge, Math.PI, 2);
        for (const a of [-2.48, -2.2, -1.84, -0.34, 0.42, 0.58, 2.05, 2.42]) {
          site(bridge, a, 0.58);
          cypress(3.52 + rand() * 2.46);
        }
        margin(bridge, 0x664332, 0xffb43b);
        break;
      case "lab":
        for (const a of [-2.42, -0.92, -0.58, 0.74, 2.14]) {
          site(bridge, a, 0.54);
          scoop(2.57 + rand() * 2.02, Math.sign(a));
        }
        for (const a of [
          -2.78, -2.1, -1.75, -1.27, -0.32, 0.36, 1.12, 1.48, 1.81, 2.56, 3.04,
        ]) {
          site(bridge, a, 0.58);
          agave(0.74 + rand() * 0.56);
        }
        margin(bridge, 0x224d4d, 0x91cab0);
        break;
      case "sky":
        for (const a of [
          -2.98, -2.66, -1.82, -1.13, -0.84, 0.37, 1.07, 1.84, 2.13, 2.55,
        ]) {
          site(bridge, a, 0.57);
          fir(3.63 + rand() * 2.9);
        }
        for (const a of [-2.23, -1.49, -0.39, 0.72, 1.49, 2.93]) {
          site(bridge, a);
          geode(1.43 + rand() * 1.75);
        }
        margin(bridge, 0x29304e, 0x84d9fc);
        break;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Uint8BufferAttribute(colors, 3, true));
  geo.setAttribute("uv", new T.Uint8BufferAttribute(coords, 2, true));
  geo.setIndex(indices);
  surfaceNormals(geo, 8);
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    map: leaf,
    alphaTest: 0.36,
  });
  material.name = "Island gardens";
  const mesh = new T.Mesh(geo, material);
  land.add(mesh);
  const sight = gardenSight(material);
  terraceLight(material, air);
  return Object.assign(sight, { mesh });
}
function terraceLight(material: T.MeshLambertMaterial, air: Crosswind) {
  const sight = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    sight.call(this, shader, renderer);
    shader.uniforms.gardenTime = air.clock;
    shader.uniforms.crosswind = air.force;
    // All planters are outside the well lamp's range. Evaluate the sky
    // and both directional lights once per vertex, including the cool
    // light transmitted by the petals when seen against the sun.
    shader.vertexShader =
      "uniform float gardenTime; uniform vec2 crosswind; varying float terraceEdge;\n" +
      shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\n#include <lights_pars_begin>",
        )
        .replace(
          "#include <project_vertex>",
          `
      vec4 terraceWorld=modelMatrix*vec4(transformed,1.);
      bool spray=uv.x>0.;
      // Agave ridges share the same breeze. Their shorter packed
      // weights leave the socket fixed and the waxy blades stiffer.
      bool blade=!spray && uv.y>0. && uv.y<.32;
      if(spray || blade){
        vec3 w=terraceWorld.xyz;
        float rustle=sin(dot(w,vec3(1.21,.63,.76))+1.85*gardenTime);
        float flex=.053*uv.y;
        terraceWorld.xz+=flex*(.68*crosswind+.32*vec2(.86,.48)*rustle);
        terraceWorld.y+=.24*flex*rustle;
      }
      vec4 mvPosition=viewMatrix*terraceWorld;
      vec3 eye=normalize(-mvPosition.xyz);
      float facing=dot(vNormal,eye);
      terraceEdge=spray?smoothstep(.072,.38,abs(facing)):1.;
      vec3 n=vNormal;
      vec3 light=ambientLightColor;
      #if NUM_HEMI_LIGHTS > 0
        light+=getHemisphereLightIrradiance(hemisphereLights[0],n);
      #endif
      #if NUM_DIR_LIGHTS > 0
        vec3 sun=directionalLights[0].direction;
        float rim=max(0.,-dot(eye,sun));
        float lit=spray ? .39+.34*uv.y+.22*abs(dot(n,sun))+.55*rim*rim : max(0.,dot(n,sun));
        if(blade)lit=.29+.64*abs(dot(n,sun))+.32*rim*rim;
        light+=lit*directionalLights[0].color;
      #endif
      #if NUM_DIR_LIGHTS > 1
        light+=max(0.,dot(n,directionalLights[1].direction))*directionalLights[1].color;
      #endif
      vColor.rgb*=light*RECIPROCAL_PI;
      if(!spray && uv.y>0.){
        float edge=max(0.,1.-abs(facing));
        if(uv.y>.9) vColor.rgb+=vec3(1.3,.64,.14);
        else if(uv.y>.32){
          vec3 reflection=reflect(-eye,n);
          float sky=dot(reflection,viewMatrix[1].xyz);
          float facet=smoothstep(.16,.6,sky)*smoothstep(.15,.63,uv.y);
          vColor.rgb+=vec3(.19,.54,.86)*(.12+edge*edge)+vec3(.38,.54,.63)*facet;
        }else vColor.rgb+=vec3(.55,.83,.55)*uv.y*(.25+edge*edge);
      }
      gl_Position=projectionMatrix*mvPosition;
    `,
        );
    shader.fragmentShader =
      "#define AIE_RIM_PLANTER\nvarying float terraceEdge;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      if(vMapUv.x>0.){
        vec4 fern=texture2D(map,vMapUv);
        diffuseColor.a*=fern.a*smoothstep(.012,.069,fern.g)*terraceEdge;
        diffuseColor.rgb*=.43+min(1.31,fern.g*3.7);
      }
    `,
        )
        .replace(
          "#include <lights_fragment_begin>",
          "reflectedLight.directDiffuse=diffuseColor.rgb;",
        )
        .replace("#include <lights_fragment_maps>", "")
        .replace("#include <lights_fragment_end>", "");
  };
}

export function gardenSight(
  material: T.MeshStandardMaterial | T.MeshLambertMaterial | T.ShaderMaterial,
) {
  // Pull back just the foliage between the lens and the traveller.
  // A stippled edge keeps depth writes and all four islands in one batch.
  // Clipping the camera arm against every branch would change its pitch
  // even when looking through a gap between trees.
  const focus = new T.Vector3();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.gardenFocus = { value: focus };
    shader.fragmentShader =
      /* glsl */ `
// The third-person target moves down from shoulder height when the player
// zooms in. Bound both frames with one capsule that shrinks in perspective.
// Keep a 6 cm margin at the lens when the camera enters a hanging branch.
float gardenVisibility(vec2 d,float t){
  d.y=max(0.,abs(d.y-.32*t)-.86*t);
  float radius=.06+.94*t;
  float outer=radius*radius;
  float r2=dot(d,d);
  if(r2>=outer)return 1.;
  return smoothstep(.52*outer,outer,r2);
}
// Ground cover needs a boot-sized opening at the far end of the
// camera arm. Lift the bottom of the cut above the waterline, retaining
// the full capsule at the lens and for foliage at shoulder height.
float meadowVisibility(vec2 d,float t,float h){
  if(abs(d.x)>=.06+.94*t)return 1.;
  float low=smoothstep(.38,.78,t)*(1.-smoothstep(.58,.93,h));
  d.x*=1.+1.65*low;
  d.y=max(d.y,2.26*t*low*(1.-smoothstep(.235,.44,h)));
  return gardenVisibility(d,t);
}
// Clear the whole lens inside a planter. Farther down the camera arm,
// keep the central corridor clear from soil to crown so hanging branches
// do not reappear in a ring as the player backs towards the rim.
float terraceVisibility(float depth,float t,float side){
  float z=max(t,depth/6.8);
  float wing=smoothstep(1.48,2.45,abs(side));
  return smoothstep(.32,.49,z)*max(wing,smoothstep(.79,.98,z));
}
uniform vec3 gardenFocus;
` +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
      float gardenAlpha=1.;
      #ifdef AIE_TREE_FADE
        gardenAlpha=1.-vTrunkCover;
      #endif
      if (vViewPosition.z < gardenFocus.z && gardenFocus.z > 0.1 && gardenFocus.z < 12.) {
        float t = vViewPosition.z / gardenFocus.z;
        vec2 d = vViewPosition.xy - gardenFocus.xy * t;
        #ifdef AIE_GRASS_FAN
          if (AIE_GRASS_FAN) d.x*=1.12;
          float h=cameraPosition.y-dot(vViewPosition,viewMatrix[1].xyz)-meadowStep.w;
          gardenAlpha=meadowVisibility(d,t,h);
        #else
          gardenAlpha=min(gardenAlpha,gardenVisibility(d,t));
        #endif
        #ifdef AIE_RIM_PLANTER
          gardenAlpha=min(gardenAlpha,terraceVisibility(vViewPosition.z,t,d.x));
        #endif
      }
      if (gardenAlpha < 1.) {
        float noise = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        if (gardenAlpha <= noise) discard;
      }`,
      );
  };
  return (camera: T.Camera, target: T.Vector3, visible = true) => {
    if (visible) focus.copy(target).applyMatrix4(camera.matrixWorldInverse).negate();
    else focus.set(0, 0, 0);
  };
}
