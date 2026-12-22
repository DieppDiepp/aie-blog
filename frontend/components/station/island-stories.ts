import * as T from "three";
import { openCodex } from "./arcade-book";
import { surfaceNormals } from "./float-xyz";
import type { bridges } from "./archipelago";
import { wildPatches } from "./meadow-patches";
import { meadowLayout } from "./meadow-layout";
import { reedBeds, springBlooms } from "./reed-beds";
import {
  hillPart as part,
  millHub,
  skyHeight,
  type HillFrame,
} from "./hill-motion";
import { assembly } from "./assembly";
import { deckY } from "./deck-bounds";
import { scatter } from "./scatter";
import { terrainHeight, clearings, terrainProbe } from "./terrain";

type Point = [number, number, number];
type Stop = [height: number, radius: number, color: number];
const tau = Math.PI * 2;
const gold = 0xe9a942,
  light = 0xffec9b,
  bronze = 0x945238,
  bark = 0x573135,
  night = 0x2d334b,
  stone = 0x937461,
  jade = 0x337054;

type Bridge = (typeof bridges)[number];

// Stream the seeded meadow independently of the permanent landmarks.
export function islandStory(bridge: Bridge) {
  const { geometry, hills, frame } = assembly(storyGeometry(bridge)).finish();
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Island story " + bridge.site.id;
  // The animated silhouettes can leave the rest sphere. clip() tests
  // each swept hill before drawing, also for photo and concert lenses.
  mesh.frustumCulled = false;
  let near = false;
  const prefix = geometry.userData.farCount as number;
  // Keep a single submission. The three landmarks are tens of metres
  // apart, so the island's shared sphere often surrounds an empty shot.
  function clip(eye: T.Vector3, frustum: T.Frustum) {
    const x = eye.x - bridge.site.x,
      z = eye.z - bridge.site.z;
    near = x * x + z * z < (bridge.radius + (near ? 16 : 10)) ** 2;
    let start = prefix,
      end = 0;
    for (const hill of hills) {
      if (!frustum.intersectsBox(hill.bounds)) continue;
      start = Math.min(start, hill.first);
      end = Math.max(
        end,
        near && hill.detail ? prefix + hill.detail : hill.last,
      );
    }
    mesh.visible = end > start;
    geometry.setDrawRange(
      mesh.visible ? start : 0,
      mesh.visible ? end - start : 0,
    );
  }
  if (!frame) throw new Error("Missing hill frame");
  return {
    mesh,
    frame,
    meadow: () => storyGeometry(bridge, true),
    clip,
    get near() {
      return near;
    },
  };
}

function* storyGeometry(bridge: Bridge, buildMeadow = false) {
  const id = bridge.site.id;
  let rand = scatter(1947 + id.charCodeAt(0) * 73);
  const positions: number[] = [],
    colors: number[] = [],
    far: number[] = [],
    near: number[] = [];
  const hills: {
    bounds: T.Box3;
    first: number;
    last: number;
    detail: number;
  }[] = [];
  const palette = new Map<number, T.Color>();
  let indices = far;
  let ox = 0,
    oy = 0,
    oz = 0;
  let outX = -bridge.x,
    outZ = -bridge.z;
  function base(x: number, z: number) {
    ox = x;
    oz = z;
    oy = deckY + terrainHeight(x, z);
  }
  const meadow = buildMeadow ? meadowLayout(bridge, positions, far) : undefined;
  let flexible = false,
    tag: number = part.fixed;
  let frame: HillFrame | undefined;
  // Root a blade or flower once. Sampling terrain at every petal bent
  // flowers into the hillside and produced detached tips on a bank.
  function root(p: Point) {
    oy =
      deckY +
      terrainHeight(
        ox + p[0] * outZ + p[2] * outX,
        oz - p[0] * outX + p[2] * outZ,
      );
  }
  function vertex(p: Point, color: number, k = 1, corner?: number) {
    const j = positions.length / 3;
    const x = ox + p[0] * outZ + p[2] * outX,
      z = oz - p[0] * outX + p[2] * outZ;
    positions.push(x, oy + p[1], z);
    let c = palette.get(color);
    if (!c) {
      c = new T.Color(color);
      palette.set(color, c);
    }
    colors.push(
      Math.min(255, Math.round(c.r * 255 * k)),
      Math.min(255, Math.round(c.g * 255 * k)),
      Math.min(255, Math.round(c.b * 255 * k)),
      corner ??
        (flexible && p[1] > 0
          ? Math.round((part.flower - 1) * Math.max(0, 1 - p[1] / 0.797))
          : tag),
    );
    return j;
  }
  function add(a: Point, b: Point, s = 1): Point {
    return [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
  }
  function radial(a: number, r: number, y: number): Point {
    return [r * Math.cos(a), y, r * Math.sin(a)];
  }
  function face(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    color: number,
    top = color,
    shade = 1,
  ) {
    const i = vertex(a, color, shade);
    vertex(b, color, shade);
    vertex(c, top);
    vertex(d, top);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  function edge(a: number, b: number, c: number, d: number) {
    indices.push(a, b, c, b, d, c);
  }
  // Ring vertices advance from local +Z towards +X.
  function join(a: number, b: number, n: number) {
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      edge(a + j, a + k, b + j, b + k);
    }
  }
  function cap(start: number, n: number, tip: number, down = false) {
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      indices.push(start + (down ? k : j), start + (down ? j : k), tip);
    }
  }
  function turn(
    center: Point,
    stops: Stop[],
    n = 8,
    depth = 1,
    rough = 0,
    random: () => number = rand,
  ) {
    let prev = -1;
    for (const [y, r, c] of stops) {
      const first = positions.length / 3;
      for (let i = 0; i < n; i++) {
        const a = (tau * (i + 0.5)) / n,
          d = r * (1 + rough * (random() - 0.5));
        vertex(
          add(center, [Math.sin(a) * d, y, depth * Math.cos(a) * d]),
          c,
          i % 2 ? 1 : 0.88,
        );
      }
      if (prev >= 0) join(prev, first, n);
      else cap(first, n, vertex(add(center, [0, y, 0]), c, 0.6), true);
      prev = first;
    }
    const [height, , tint] = stops[stops.length - 1];
    cap(prev, n, vertex(add(center, [0, height, 0]), tint));
  }
  function beam(
    a: Point,
    b: Point,
    r: number,
    t: number,
    color: number,
    n = 5,
    tip = color,
  ) {
    const axis = new T.Vector3(...b).sub(new T.Vector3(...a)).normalize();
    const u = new T.Vector3()
      .crossVectors(
        axis,
        Math.abs(axis.y) > 0.93
          ? new T.Vector3(1, 0, 0)
          : new T.Vector3(0, 1, 0),
      )
      .normalize();
    const v = new T.Vector3().crossVectors(axis, u);
    const first = positions.length / 3;
    for (let j = 0; j < n; j++) {
      const angle = (tau * j) / n;
      const d: Point = add(
        [u.x * Math.cos(angle), u.y * Math.cos(angle), u.z * Math.cos(angle)],
        [v.x, v.y, v.z],
        Math.sin(angle),
      );
      vertex(add(a, d, r), color, 0.78);
      vertex(add(b, d, t), tip);
    }
    for (let j = 0; j < n; j++) {
      const i = first + 2 * j,
        k = first + 2 * ((j + 1) % n);
      edge(i, k, i + 1, k + 1);
    }
  }
  function stoneBud(
    p: Point,
    r: number,
    h: number,
    lo: number,
    hi: number,
    n = 6,
    depth = 0.86,
  ) {
    // A tapered stone needs just two outlines and a tip. Vary the
    // shoulders independently in X and Z, consuming the original
    // three samples per side to preserve every meadow seed.
    const first = positions.length / 3;
    for (let i = 0; i < n; i++) {
      const a = (tau * (i + 0.5)) / n,
        w = r * (0.45 + 0.2 * rand());
      vertex(
        add(p, [Math.sin(a) * w, -0.62 * h, depth * Math.cos(a) * w]),
        lo,
        0.69,
      );
    }
    for (let i = 0; i < n; i++) {
      const a = (tau * (i + 0.5)) / n;
      vertex(
        add(p, [
          Math.sin(a) * r * (0.82 + 0.36 * rand()),
          0.1 * h,
          depth * Math.cos(a) * r * (0.82 + 0.36 * rand()),
        ]),
        i % 2 ? lo : hi,
        0.85,
      );
    }
    join(first, first + n, n);
    // Meadow stones sit in soil. Skip their buried undersides and
    // spend the saved faces on the floating flowers in the same mesh.
    if (!meadow)
      cap(first, n, vertex(add(p, [0, -0.67 * h, 0]), lo, 0.5), true);
    cap(first + n, n, vertex(add(p, [0.08 * r, 0.64 * h, 0]), hi));
  }
  function cairn(radius: number, base: number, top: number) {
    turn(
      [0, 0, 0],
      [
        [-1, radius * 0.78, night],
        [0.12, radius * 0.93, base],
        [0.5, radius * 0.72, top],
      ],
      9,
      1,
      0.11,
    );
    for (let j = 0; j < 11; j++) {
      const p = radial((j * tau) / 11, radius * (0.62 + rand() * 0.16), 0.28);
      stoneBud(
        p,
        radius * (0.12 + rand() * 0.11),
        0.36 + rand() * 0.81,
        base,
        top,
        5,
      );
    }
  }
  function pine(p: Point, h: number, crown: number, cap: number) {
    beam(p, add(p, [0, 0.8 * h, 0]), h * 0.043, h * 0.02, bark);
    for (let j = 0; j < 4; j++) {
      const r = h * (0.2 - 0.03 * j);
      turn(
        add(p, [0, h * (0.18 + 0.16 * j), 0]),
        [
          [-0.03 * h, r * 0.7, night],
          [0, r, crown],
          [h * 0.34, 0.045, cap],
        ],
        7,
        0.9,
        0.24,
      );
    }
  }
  function lantern(p: Point, len: number) {
    const end = add(p, [0, -len, 0]);
    const string = positions.length / 3;
    beam(p, end, 0.023, 0.023, bronze, 3);
    // Keep the upper ring attached to the bough.
    for (let j = 0; j < 3; j++) colors[(string + j * 2) * 4 + 3] = part.fixed;
    turn(
      end,
      [
        [-0.4, 0.07, bronze],
        [-0.22, 0.22, 0xe03b25],
        [0, 0.265, 0xffd766],
        [0.24, 0.22, 0xf76b44],
        [0.31, 0.14, gold],
      ],
      6,
    );
    beam(
      add(end, [0, -0.33, 0]),
      add(end, [0, -0.78, 0]),
      0.044,
      0.076,
      0xc73d26,
      4,
    );
  }
  const anchors = clearings(bridge);

  // Asymmetric crowns and trailing clusters. The strings of wishes are
  // suspended from the branches instead of being attached to the canopy.
  function blossom(p: Point, r: number) {
    tag = part.crown;
    turn(
      p,
      [
        [-0.41 * r, 0.48 * r, 0x9e3853],
        [0, r, 0xe86d94],
        [r * 0.31, 0.82 * r, 0xffa8b1],
        [r * 0.55, 0.39 * r, 0xffe6d5],
      ],
      7,
      0.93,
      0.29,
    );
    tag = part.fixed;
  }
  function cherry(big: boolean) {
    const s = big ? 1 : 0.54;
    const pt = (x: number, y: number, z: number): Point => [
      x * s,
      y * s,
      z * s,
    ];
    const elbow = pt(-1, 4, 0.34),
      fork = pt(0.12, 7, -0.25);
    beam(pt(0, -0.5, 0), elbow, 1.29 * s, 0.77 * s, bark, 8);
    beam(elbow, fork, 0.84 * s, 0.61 * s, bark, 8, 0x773946);
    for (let j = 0; j < 8; j++) {
      const a = (j * tau) / 8;
      beam(
        radial(a, 2.85 * s, 0.13),
        pt(-0.33, 1.66, 0.05),
        s * 0.17,
        s * 0.64,
        bark,
      );
    }
    const count = big ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const a = (tau * i) / count + (rand() - 0.5) * 0.28;
      const y = 8.5 + rand() * 2 + (i % 3);
      const mid = radial(a, (2 + rand()) * s, (y - 2.2) * s);
      const tip = radial(a, (3.48 + rand() * 1.29) * s, y * s);
      beam(i % 3 ? fork : elbow, mid, 0.57 * s, 0.39 * s, bark, 6);
      beam(mid, tip, 0.42 * s, 0.16 * s, bark, 5, 0x994750);
      blossom(tip, (1.65 + rand() * 0.84) * s);
      const high = add(mid, pt(0.34, 3.86, -0.31));
      beam(mid, high, s * 0.3, s * 0.084, bark);
      blossom(high, 2.17 * s);
      if (big && i % 2 === 0) {
        tag = part.lantern + i / 2;
        lantern(mid, 1.3 + rand() * 2.3);
        tag = part.fixed;
      }
      indices = near;
      for (let k = 0; k < (big ? 6 : 3); k++) {
        const b = a + (rand() - 0.5) * 2;
        const start = add(tip, radial(b, s * (0.8 + rand() * 0.68), 0.13 * s));
        const size = s * (1.9 + rand() * 3.72);
        const color = rand() < 0.5 ? 0xffb9c4 : 0xe76591;
        const l = radial(b + 1.57, 0.21 * s, 0);
        // Two adjacent segments use the same bent edge. Keep the root
        // still and give each lower pair more freedom to trail in gusts.
        const first = positions.length / 3;
        for (let q = 0; q <= 3; q++) {
          tag = part.trail + q;
          const end = add(
            start,
            radial(b, 0.28 * s * Math.sin(q * 1.2), (-q * size) / 3),
          );
          const w = 1 - q * 0.26,
            tint = q === 0 ? 0xca4168 : q === 3 ? 0xffe6c5 : color;
          const v = vertex(add(end, l, -w), tint, 0.88);
          vertex(add(end, l, w), tint);
          if (v !== first) edge(v - 2, v - 1, v, v + 1);
        }
        tag = part.fixed;
      }
      indices = far;
    }
    blossom(pt(0.2, 12.65, 0), 3 * s);
    turn(
      elbow,
      [
        [-0.42 * s, 0.89 * s, gold],
        [-0.31 * s, 0.92 * s, light],
        [0.31 * s, 0.92 * s, 0xc93a27],
        [0.41 * s, 0.87 * s, gold],
      ],
      9,
    );
  }
  function shrine() {
    for (const d of [-1, 1]) {
      const u = d * 1.5;
      turn(
        [u, 0, 0],
        [
          [-0.38, 0.49, stone],
          [0.32, 0.49, night],
          [0.4, 0.28, gold],
          [4.97, 0.2, 0xc8361b],
          [5.18, 0.33, gold],
        ],
        7,
      );
      lantern([d * 1.01, 3.94, 0], 0.77);
    }
    beam([-2.22, 4.04, 0], [2.22, 4.04, 0], 0.21, 0.21, 0xb93126, 4);
    for (const d of [-1, 1]) {
      beam([0, 4.94, 0], [2.54 * d, 5.29, 0], 0.27, 0.25, 0xd34621, 5);
      beam([0, 5.2, 0], [2.62 * d, 5.6, 0], 0.16, 0.21, 0x284450, 5);
    }
    indices = near;
    for (let j = 0; j < 13; j++) {
      const x = (j - 6) * 0.21,
        y = 3.3 + 0.14 * x * x;
      face(
        [x - 0.04, 4, 0],
        [x + 0.04, 4, 0],
        [x + 0.1, y, 0.09],
        [x, y - 0.04, 0.09],
        j % 3 ? 0xffe1a0 : 0xef442a,
      );
    }
    indices = far;
  }

  // Slanted prism cuts keep the winter silhouette angular and contrast
  // with the circular bands of the hanging armillary sphere.
  function glacier(p: Point, h: number, r: number, slope: number) {
    const ring = (i: number, y: number): Point => {
      const a = (tau * i) / 6;
      return add(p, [r * Math.cos(a) + slope * y, h * y, r * Math.sin(a)]);
    };
    const peak = add(p, [slope + 0.17 * r, h, 0]);
    for (let j = 0; j < 6; j++) {
      const high = (i: number) =>
        ring(i, 0.71 + 0.13 * Math.cos((i * tau) / 6));
      const a = high(j),
        b = high(j + 1);
      face(
        ring(j, -0.05),
        a,
        b,
        ring(j + 1, -0.05),
        j % 2 ? 0x287dee : 0x2560af,
        j % 2 ? 0x3166bc : 0x2e96c2,
      );
      indices.push(
        vertex(a, 0x6ce3ff),
        vertex(peak, 0xf1fdff),
        vertex(b, j % 2 ? 0x90b3fb : 0x77c5fa),
      );
    }
  }
  function orbit(
    center: Point,
    r: number,
    tilt: number,
    spin: number,
    tint: number,
  ) {
    const point = (a: number, d: number): Point => {
      const v = (r + d) * Math.cos(a),
        w = (r + d) * Math.sin(a);
      const y = w * Math.cos(tilt);
      return add(center, [
        v * Math.cos(spin) - y * Math.sin(spin),
        v * Math.sin(spin) + y * Math.cos(spin),
        w * Math.sin(tilt),
      ]);
    };
    const start = positions.length / 3;
    for (let j = 0; j < 48; j++) {
      const a = (tau * j) / 48;
      vertex(point(a, -0.074), tint);
      vertex(point(a, 0.074), j % 2 ? light : tint);
    }
    for (let j = 0; j < 48; j++) {
      const a = (tau * j) / 48,
        u = start + 2 * j,
        v = start + 2 * ((j + 1) % 48);
      edge(u, u + 1, v, v + 1);
      if (j % 12 === 0) stoneBud(point(a, 0), 0.195, 0.36, gold, light, 5);
      indices = near;
      if (j % 12)
        face(
          point(a, 0.04),
          point(a, j % 3 ? 0.16 : 0.23),
          point(a + 0.017, j % 3 ? 0.16 : 0.23),
          point(a + 0.017, 0.04),
          gold,
          light,
        );
      indices = far;
    }
  }
  function heavens() {
    for (let j = 0; j < 9; j++) {
      const a = (tau * j) / 9;
      glacier(
        radial(a, 2.42, 0.08),
        j % 3 === 1 ? 6.47 : 2.72 + rand() * 2.59,
        0.5 + rand() * 0.69,
        Math.cos(a),
      );
    }
    glacier([0, 0.14, 0], 7.92, 1.39, 0.22);
    const center: Point = [0, skyHeight, 0];
    tag = part.globe;
    turn(
      center,
      [
        [-1.85, 0.24, 0x0c459a],
        [-1.67, 0.82, 0x0e57b5],
        [-1.31, 1.33, 0x1983dd],
        [-0.71, 1.72, 0x2aabf1],
        [0, 1.87, 0x43cee6],
        [0.71, 1.72, 0x55e4ec],
        [1.31, 1.33, 0x7fffea],
        [1.67, 0.82, 0xb1fffe],
        [1.85, 0.24, 0xe0ffff],
      ],
      20,
      1,
      0,
      () => 0.5,
    );
    // Preserve the old sequence for the orbit beads and other hills.
    for (let i = 0; i < 80; i++) rand();
    tag = part.equator;
    orbit(center, 4.58, 0, 0, gold);
    tag = part.ecliptic;
    orbit(center, 3.94, 1.21, 0.51, 0x6cfcca);
    tag = part.meridian;
    orbit(center, 3.38, -0.98, -1.1, gold);
    tag = part.aurora;
    // The streamers behind the sphere ripple in opposing waves.
    for (let strip = 0; strip < 2; strip++) {
      const start = positions.length / 3;
      for (let j = 0; j <= 34; j++) {
        const t = j / 34;
        const bottom: Point = [
          (t - 0.5) * 13,
          10.1 + strip * 1.3 + 2 * Math.sin(t * 7 + strip),
          -5.2 + 0.19 * Math.cos(t * 6),
        ];
        const height =
          (1 + Math.sin(t * 11) * 0.69) * Math.sin(Math.PI * t) + 0.12;
        vertex(bottom, strip ? 0x876fff : 0x208dcf);
        vertex(add(bottom, [0, height, 0]), strip ? 0xb9caff : 0x9afff2);
        if (j) {
          const i = start + 2 * j;
          edge(i - 2, i, i - 1, i + 1);
        }
      }
    }
    indices = near;
    tag = part.stars;
    for (let i = 0; i < 28; i++) {
      const p = radial((tau * i) / 28, 2.4 + rand() * 2.5, 5 + rand() * 8);
      // Four independent facets taper to the two luminous poles.
      const first = positions.length / 3;
      for (let j = 0; j < 4; j++) {
        vertex(
          add(
            p,
            radial(
              (tau * j) / 4 + 0.27 * rand(),
              0.082 + 0.05 * rand(),
              0.039 * rand(),
            ),
          ),
          j % 2 ? 0x82cfff : 0x6adaff,
        );
      }
      cap(first, 4, vertex(add(p, [0, -0.21, 0]), 0x4e89ca), true);
      cap(first, 4, vertex(add(p, [0, 0.21, 0]), light));
    }
    indices = far;
  }

  // Wind-eroded sandstone shelves, confined to the lab hill's solid
  // footprint. Adjacent strata share the same fractures. The bottom
  // row is buried rather than drawing a separate base on each boulder.
  function sandstone(radius: number) {
    const n = 20;
    const first = positions.length / 3;
    const rim = Array.from({ length: n }, (_, i) => {
      const a = (tau * (i + 0.4 * rand())) / n;
      const cut = 0.76 + 0.13 * Math.sin(3 * a) + 0.09 * Math.cos(7 * a);
      return {
        dx: Math.sin(a),
        dz: Math.cos(a),
        shade: 0.58 + rand() * 0.48,
        lift: (cut - 0.6) * 0.72,
        reach: radius * (0.79 + 0.19 * cut),
      };
    });
    const belts: Stop[] = [
      [-0.63, 1.0, 0x633543],
      [0.02, 0.907, 0x963d29],
      [0.14, 0.975, 0xe7944a],
      [0.25, 0.935, 0xbd5d35],
      [0.47, 0.69, 0xffda88],
    ];
    for (const [h, scale, tint] of belts) {
      const start = positions.length / 3;
      for (const { dx, dz, lift, reach, shade } of rim) {
        const r = scale * reach;
        const y = h < 0 ? h : h + (h > 0.4 ? 0.28 : 1) * lift;
        vertex([dx * r, y, dz * r], tint, shade);
      }
      if (start !== first) join(start - n, start, n);
    }
    cap(first + (belts.length - 1) * n, n, vertex([0, 0.47, 0], 0xca7a3c));
  }

  function palm(p: Point, h: number) {
    const high = add(p, [0.26, h, 0]);
    beam(p, high, 0.24, 0.112, 0x58312a, 5, 0xc58944);
    // A pair of shoulders gives a real arch even in silhouette. The
    // five gardens share the same cut and wind as the forest palms.
    const root = vertex(high, 0x154035, 1, part.palm);
    for (let i = 0; i < 11; i++) {
      const upper = i >= 7;
      const a = (upper ? (i - 6.82) / 4 : i / 7) * tau + h * 0.58;
      const extent = (upper ? 1.49 : 1.89) + rand() * 0.46;
      const lift = (upper ? 1.42 : 1.12) + rand() * 0.46;
      const curl = rand() - 0.5;
      function sprig(t: number, side: number, code: number, tint: number) {
        const span = 4 * t * (1 - t);
        const bend = lift * Math.sin(2.57 * t) + (upper ? 0.33 : -1.45) * t * t;
        const axis = add(high, radial(a, extent * t, bend));
        const edge = radial(
          a + Math.PI / 2,
          span * (0.42 * side + 0.19 * curl),
          span * (0.27 * curl * side - 0.13),
        );
        return vertex(add(axis, edge), tint, 1, part.palm + code);
      }
      const l = sprig(1 / 3, -1, 1, 0x21624a);
      const r = sprig(1 / 3, 1, 2, 0x367c4f);
      const s = sprig(2 / 3, -1, 3, 0x589446);
      const t = sprig(2 / 3, 1, 4, 0x7ca844);
      const tip = sprig(1, 0, 5, upper ? 0xc2d960 : 0x4f9a4f);
      indices.push(root, r, l, l, r, s, s, r, t, s, t, tip);
    }
  }

  function sailMill() {
    // Mirrored coordinates on each of the twelve bays keep the join
    // closed at the back. The flared eaves shade the clerestory below.
    const tower: Stop[] = [
      [0.06, 2.63, night],
      [0.66, 2.64, bronze],
      [0.86, 2.49, gold],
      [1.12, 2.45, 0xf3d7ae],
      [6.23, 1.69, 0xfff3cf],
      [6.36, 1.98, night],
      [6.74, 2.06, 0xe5ab5e],
      [6.82, 2.06, light],
      [7.03, 1.68, 0xfdedce],
      [7.21, 1.59, 0x184355],
      [9.86, 1.58, 0x2e6173],
      [10.08, 1.98, bronze],
      [10.32, 2.11, 0xffedcc],
      [10.43, 2.13, gold],
      [10.72, 1.86, 0x20979a],
      [11.14, 1.24, 0x195978],
      [11.88, 0.68, 0x226f81],
      [12.35, 0.35, 0x2fa4a1],
      [12.48, 0.34, gold],
    ];
    let last = -1;
    for (const [y, radius, tint] of tower) {
      const start = positions.length / 3;
      for (let j = 0; j < 12; j++) {
        const a = ((j + 0.5) * tau) / 12;
        vertex(
          [radius * Math.sin(a), y, radius * Math.cos(a)],
          tint,
          1,
          part.tower + (j % 2),
        );
      }
      if (last >= 0) join(last, start, 12);
      last = start;
    }
    // The base enters the cairn. Continue the finial from the top rim.
    cap(last, 12, vertex([0, 13.51, 0], light, 1, part.tower));
    for (const side of [-1, 1]) {
      const y = side === 1 ? 5.74 : 8.91;
      // A forked cantilever and a copper supply line tie the upper
      // troughs to the tower. Stay behind the wheel's swept plane.
      beam(
        [side * 1.35, y - 2.82, -0.61],
        [side * 4.43, y - 1.11, -1.24],
        0.28,
        0.19,
        night,
        5,
      );
      beam(
        [side * 1.31, y - 0.74, -0.89],
        [side * 4.43, y - 0.74, -1.24],
        0.21,
        0.15,
        bronze,
        5,
        gold,
      );
      indices = near;
      beam(
        [side * 1.26, y - 1.06, -0.87],
        [side * 3.86, y - 1.06, -1.24],
        0.078,
        0.078,
        gold,
        4,
      );
      indices = far;
    }
    const hub: Point = [0, millHub.height, millHub.depth];
    beam([0, millHub.height, 1], hub, 0.44, 0.56, night, 12);
    tag = part.rotor;
    // A recessed enamel cap and two flared brass collars rotate about
    // the actual shaft, perpendicular to the plane of the sails.
    let rim = -1;
    for (const [depth, r, tint] of [
      [-0.37, 0.6, bronze],
      [-0.21, 0.72, gold],
      [0.17, 0.72, bronze],
      [0.24, 0.64, light],
      [0.24, 0.52, gold],
      [0.19, 0.47, night],
      [0.26, 0.32, 0x126378],
      [0.4, 0.19, 0x55eee5],
    ]) {
      const first = positions.length / 3;
      for (let i = 0; i < 12; i++) {
        const a = (tau * i) / 12;
        vertex(
          add(hub, [r * Math.cos(a), r * Math.sin(a), depth]),
          tint,
          i % 2 ? 0.82 : 1,
        );
      }
      if (rim !== -1) join(rim, first, 12);
      rim = first;
    }
    cap(rim, 12, vertex(add(hub, [0, 0, 0.47]), 0xf3ffff));
    for (let j = 0; j < 4; j++) {
      const a = (tau * j) / 4 + 0.53;
      function sail(d: number, w: number, lift = 0): Point {
        return add(hub, [
          d * Math.cos(a) - w * Math.sin(a),
          d * Math.sin(a) + w * Math.cos(a),
          lift - w * 0.21,
        ]);
      }
      beam(sail(0.27, 0), sail(6.78, 0), 0.156, 0.069, bronze, 5, gold);
      let prev = -1;
      for (let i = 0; i < 8; i++) {
        // Tension is highest at the head and foot. Three vertices span
        // the bowed cloth. Ribs and binding follow the same camber.
        const t = i / 7;
        const d = 1.03 + 5.61 * t;
        const width = 0.46 + 1.06 * Math.sin(Math.PI * (0.93 * t + 0.03));
        const bow = width * 0.205;
        const first = positions.length / 3;
        const rib = [
          sail(d, 0.018),
          sail(d - 0.04, width * 0.45, bow),
          sail(d - 0.36 * t, width),
        ];
        for (let k = 0; k < 3; k++)
          vertex(rib[k], 0xfff8de, k === 1 ? 1.1 : 0.9, part.sail + 3 * i + k);
        if (prev >= 0) {
          edge(prev, first, prev + 1, first + 1);
          edge(prev + 1, first + 1, prev + 2, first + 2);
        }
        prev = first;
        if (i === 0 || i === 7) continue;
        indices = near;
        // A folded, raised strap, with its feet seated in the cloth.
        const band = positions.length / 3;
        for (const p of rib) {
          vertex(p, bronze);
          vertex(
            add(p, [0.038 * Math.cos(a), 0.038 * Math.sin(a), 0.036]),
            gold,
          );
        }
        edge(band, band + 1, band + 2, band + 3);
        edge(band + 2, band + 3, band + 4, band + 5);
        indices = far;
      }
      stoneBud(sail(6.72, 0), 0.149, 0.165, 0xf36516, light, 4);
    }
    tag = part.fixed;
    // Suspended aquifers, each with a small garden and a spillway.
    for (const side of [-1, 1]) {
      const y = side === 1 ? 5.74 : 8.91;
      const p: Point = [side * 4.43, y, -1.24];
      turn(
        p,
        [
          [-1.68, 0.31, 0x24bada],
          [-1.54, 0.46, gold],
          [-0.91, 1.23, night],
          [-0.74, 1.54, 0x284260],
          [-0.59, 1.54, 0x98e9ef],
          [-0.25, 1.63, 0xfff4d8],
          [-0.12, 1.63, gold],
          [0, 1.44, 0x207964],
        ],
        8,
      );
      palm(p, 2.67);
      // A shallow flume bridges the gap from the planted shelf to a
      // brass lip. The falls clear both the wall and its supply pipe.
      const basin: Point = [side * 3.11, 0, 0.76];
      for (const x of [3.27, 4.05])
        beam([side * x, y, -0.78], [side * x, y, 0.41], 0.084, 0.073, gold, 4);
      face(
        [side * 3.27, y - 0.043, -0.67],
        [side * 3.27, y - 0.043, 0.41],
        [side * 4.05, y - 0.043, 0.41],
        [side * 4.05, y - 0.043, -0.67],
        bronze,
      );
      tag = part.cascade;
      for (let i = 0; i < 4; i++) {
        const x = 3.33 + i * 0.168;
        const start = positions.length / 3;
        const shade = i % 2 ? 0x2589bd : 0x50b8bc;
        // Horizontal distance initially increases as the square root
        // of the fall, then the streams turn in towards the pool.
        for (const [left, h, z, width, tint] of [
          [x, y + 0.024, -0.74, 0.161, shade],
          [x, y + 0.018, 0.39, 0.161, 0xd9ffff],
          [x - 0.112, y - 0.24, 0.584, 0.155, shade],
          [x - 0.29, y - 1.45, 0.688, 0.139, 0x83d7ed],
          [2.85 + i * 0.133, 0.924, 0.76, 0.124, 0xc1fafa],
        ]) {
          const j = vertex([side * left, h, z], tint);
          vertex([side * (left + width), h, z], tint, 0.83);
          if (j > start) edge(j - 2, j - 1, j, j + 1);
        }
      }
      tag = part.fixed;
      turn(
        basin,
        [
          [0.09, 0.69, night],
          [0.78, 0.88, 0xfff5d2],
          [0.94, 0.88, gold],
          [1.01, 0.81, 0x5a372a],
        ],
        8,
      );
      // Independent vertices keep the lip dry. Only the water surface
      // shares the moving foam of the stream above it.
      tag = part.cascade;
      const pool = positions.length / 3;
      for (let i = 0; i < 8; i++) {
        const a = (tau * (i + 0.5)) / 8;
        vertex(
          add(basin, [0.74 * Math.sin(a), 1.019, 0.74 * Math.cos(a)]),
          0x217f8b,
        );
      }
      cap(pool, 8, vertex(add(basin, [0, 1.024, 0]), 0x91fff5));
      tag = part.fixed;
    }
  }

  // Store coordinates in the existing pigment bytes. A panel always
  // has the same material at all corners, even on a shared paper grid.
  function print(p: Point, kind: number, u: number, v: number, paint: number) {
    const j = vertex(p, 0xffffff, 1, kind);
    colors[4 * j] = Math.round(255 * u);
    colors[4 * j + 1] = Math.round(255 * v);
    colors[4 * j + 2] = Math.round(255 * paint);
    return j;
  }
  function panel(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    kind: number,
    paint: number,
  ) {
    edge(
      print(a, kind, 0, 0, paint),
      print(b, kind, 1, 0, paint),
      print(c, kind, 0, 1, paint),
      print(d, kind, 1, 1, paint),
    );
  }
  function column(x: number, z: number, h: number) {
    const center: Point = [x, 0, z];
    const n = 8;
    turn(
      center,
      [
        [-0.56, 0.88, night],
        [0.39, 0.89, stone],
        [0.64, 0.66, gold],
        [0.81, 0.53, 0xf6b169],
      ],
      n,
    );
    turn(
      center,
      [
        [h - 0.82, 0.48, 0xffe2a3],
        [h - 0.61, 0.61, bronze],
        [h - 0.13, 0.83, 0xeab764],
        [h, 0.79, 0xffeec4],
      ],
      n,
    );
    // The shaft meets the same two octagons as the foot and capital.
    // Its recessed channels no longer need nine separate brass rods.
    function corner(i: number, top: boolean): Point {
      const a = (tau * (i + 0.5)) / n;
      const r = top ? 0.48 : 0.53;
      return [x + Math.sin(a) * r, top ? h - 0.82 : 0.81, z + Math.cos(a) * r];
    }
    for (let i = 0; i < n; i++)
      panel(
        corner(i, false),
        corner(i + 1, false),
        corner(i, true),
        corner(i + 1, true),
        part.vault,
        1,
      );
  }
  function ivy(p: Point, len: number, pinned = false) {
    // Continuous bent strip with alternating, folded leaves. Wind only
    // raises the free edge of a leaf, keeping the petiole on the strip.
    let prev = -1;
    for (let j = 0; j <= 7; j++) {
      const t = j / 7;
      const q = add(p, [0.21 * Math.sin(5 * t), -len * t, 0.34 * Math.sin(t)]);
      const width = 0.032 - 0.02 * t;
      const stem = vertex(add(q, [-width, 0, 0]), jade);
      vertex(add(q, [width, 0, 0]), 0x8ca442);
      if (prev >= 0) edge(prev + 1, prev, stem + 1, stem);
      prev = stem;
      if (j === 0) continue;
      const d = j % 2 ? 1 : -1;
      const scale = 0.75 + 0.19 * Math.sin(9.4 * t + len * 3) - 0.14 * t;
      const blade = (x: number, y: number, z: number) =>
        add(q, [d * x, y, z], scale);
      const shade = 0.39 + 0.26 * Math.sin(j * 2.4 + len);
      panel(
        blade(-0.16, -0.14, 0.06),
        blade(0.16, 0.14, 0.06),
        blade(0.33, -0.86, 0.23),
        blade(0.78, -0.46, 0.13),
        part.ivy,
        pinned ? 1 : shade,
      );
    }
  }

  function tome(p: Point, s: number, tilt: number) {
    // The orbiting volumes are read at a fraction of the hero's scale.
    // Fold each leaf once, sharing the crest between both halves.
    for (const d of [-1, 1]) {
      function page(x: number, y: number, lift: number): Point {
        const a = d * x;
        return add(p, [
          a * s,
          (y + a * tilt) * s,
          (0.42 * x + 0.26 * y + lift) * s,
        ]);
      }
      const left = page(0, -0.9, 0),
        right = page(1.22, -0.9, 0);
      face(left, right, page(1.22, 0.9, 0), page(0, 0.9, 0), night, 0xa63f29);
      const first = positions.length / 3;
      for (const [x, y, rise] of [
        [0, 0, 0.035],
        [0.46, 0.078, 0.22],
        [1.14, 0, 0.12],
      ]) {
        const a = page(x, y - 0.79, rise),
          b = page(x, y + 0.79, rise);
        if (tag === part.fixed) {
          vertex(a, x ? 0xffd383 : bronze);
          vertex(b, x ? 0xfff7d2 : gold);
        } else {
          const code = (3 + 2 * (tag - part.books) + (d > 0 ? 1 : 0)) / 255;
          print(a, part.sheet, x / 1.14, 0, code);
          print(b, part.sheet, x / 1.14, 1, code);
        }
      }
      for (let j = first; j < first + 4; j += 2) {
        if (d > 0) edge(j, j + 2, j + 1, j + 3);
        else edge(j, j + 1, j + 2, j + 3);
      }
      face(
        left,
        right,
        page(1.14, -0.79, 0.12),
        page(0, -0.79, 0.035),
        bronze,
        light,
      );
    }
  }
  // A continuous brass lip follows the edge of the reading dais.
  // Keep the lower skirt inside the triangulated slope.
  function plinth(radius: number) {
    const count = 16;
    const rings = [
      [-1.24, 0.87, night],
      [-0.04, 0.97, bronze],
      [0.04, 0.97, gold],
      [0.33, 0.947, bronze],
      [0.4, 0.965, gold],
      [0.5, 0.91, 0xb68556],
    ];
    const start = positions.length / 3;
    for (const [y, factor, c] of rings) {
      const row = positions.length / 3;
      for (let i = 0; i < count; i++) {
        const a = ((i + 0.5) * tau) / count;
        vertex(
          [Math.sin(a) * radius * factor, y, Math.cos(a) * radius * factor],
          c,
        );
      }
      if (row !== start) join(row - count, row, count);
    }
    cap(positions.length / 3 - count, count, vertex([0, 0.5, 0], 0xffe1a6));
  }
  function crownIvy(p: Point) {
    // Fan out from a knot nestled inside the stone. A lifted shoulder
    // accentuates the profile while the blades overhang the arch.
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4;
      const tip = i % 3 === 0;
      const spread = tip ? 0.49 : 0.82;
      const blade = (x: number, y: number, r: number) =>
        add(p, [
          x * Math.cos(a) + r * Math.sin(a),
          y,
          r * Math.cos(a) - x * Math.sin(a),
        ]);
      panel(
        blade(-0.22, 0.064, -0.06),
        blade(0.22, 0.064, -0.06),
        blade(-0.44, tip ? 0.74 : -0.28, spread),
        blade(0.44, tip ? 0.63 : -0.49, spread),
        part.ivy,
        0.24 + 0.54 * rand(),
      );
    }
  }
  function arcade() {
    column(-2.82, 0, 7.86);
    column(2.82, 0, 7.86);
    for (let j = 0; j < 13; j++) {
      const begin = (Math.PI * (j + 0.012)) / 13,
        end = (Math.PI * (j + 0.988)) / 13;
      const block = j === 6;
      function arch(t: number, r: number, z: number): Point {
        return [r * Math.cos(t), 7.86 + r * Math.sin(t), z];
      }
      const outer = block ? 4.24 : 3.57,
        inner = block ? 1.93 : 2.27,
        w = block ? 0.86 : 0.62;
      const tint = block ? gold : j % 2 ? 0xe4b775 : 0xffd899;
      for (const d of [-1, 1]) {
        const from = d > 0 ? end : begin,
          to = d > 0 ? begin : end;
        panel(
          arch(from, inner, d * w),
          arch(to, inner, d * w),
          arch(from, outer, d * w),
          arch(to, outer, d * w),
          part.vault,
          block ? 0.12 : j % 2 ? 0.42 : 0.76,
        );
        const t = d > 0 ? end : begin;
        face(
          arch(t, inner, -w),
          arch(t, inner, w),
          arch(t, outer, w),
          arch(t, outer, -w),
          bronze,
          stone,
        );
      }
      for (const r of [inner, outer])
        face(
          arch(begin, r, -w),
          arch(end, r, -w),
          arch(end, r, w),
          arch(begin, r, w),
          r === inner ? stone : tint,
        );
      if (j < 5 || (j >= 9 && j <= 11)) {
        const p = arch(begin, outer, 0.28);
        crownIvy(p);
        indices = near;
        ivy(add(p, [0, 0, 0.48]), 1.23 + rand() * 3.88);
        indices = far;
      }
    }
    tag = part.folio;
    openCodex({
      vertex,
      print,
      edge,
      face,
      beam,
      cap,
      detail: () => {
        indices = near;
      },
    });
    indices = far;
    // Give each floating volume its own bay below the loose ribbons.
    for (let j = 0; j < 3; j++) {
      const d = j - 1;
      tag = part.books + j;
      tome(
        [1.53 * d, d ? 1.79 : 2.27, d ? 0.91 : 1.3],
        d ? 0.425 : 0.51,
        -0.24 * d,
      );
    }
    for (const d of [-1, 1]) {
      tag = part.lantern + (d + 1);
      lantern([d * 1.49, 9.8, 0.5], 1.46);
      indices = near;
      tag = part.fixed;
      ivy([d * 2.78, 7.79, 0.71], 5.31);
      ivy([d * 2.46, 7.8, 0.56], 3.62);
      indices = far;
    }
  }

  // Tall silhouettes occupy the exact three discs reserved by movement.
  const theme = {
    desk: [0x6c4641, 0x778745, 0xf98e98, 0xffecd0],
    plaza: [0x9c6038, 0x75932d, 0xffbf45, 0xf67438],
    lab: [0xad5934, 0xe9a852, 0x5bada0, 0xf29b3c],
    sky: [0x374567, 0x78afc6, 0x7ee8ef, 0xf6f8ff],
  }[id];
  if (!meadow)
    anchors.forEach(({ x, z, radius }, i) => {
      const vertexStart = positions.length,
        first = far.length,
        detailStart = near.length;
      base(x, z);
      // Face the bridge, angled out so the story also reads from the pavilion.
      const a =
        Math.atan2(-bridge.x, -bridge.z) +
        (i === 0
          ? id === "sky" || id === "plaza"
            ? 1.13
            : -1.13
          : i === 1
            ? -0.25
            : 0.34);
      outX = Math.sin(a);
      outZ = Math.cos(a);
      if (id === "lab") sandstone(radius);
      else if (!i && id === "plaza") plinth(radius);
      else cairn(radius, theme[0], theme[1]);
      if (!i) {
        frame = {
          origin: new T.Vector3(ox, oy, oz),
          face: new T.Vector2(outX, outZ),
        };
        if (id === "desk") cherry(true);
        if (id === "plaza") arcade();
        if (id === "sky") heavens();
        if (id === "lab") sailMill();
      } else if (id === "desk") {
        if (i === 1) shrine();
        else cherry(false);
      } else if (id === "sky") {
        if (i === 1) {
          for (let j = 0; j < 5; j++)
            glacier(
              radial((tau * j) / 5, 1.14, 0.19),
              3.65 + rand() * 4.7,
              0.69,
              rand() - 0.5,
            );
        } else {
          pine([-1, 0.26, 0.19], 6.2, 0x144759, 0xd6fcff);
          pine([0.84, 0.14, -0.69], 8.48, 0x255275, 0x95e4f2);
          pine([0.92, 0.1, 1.11], 4, 0x3d7e87, 0xc0f7ff);
        }
      } else if (id === "lab") {
        if (i === 1) {
          for (let j = 0; j < 3; j++)
            palm(radial((tau * j) / 3, 1, 0.15), 4.9 + rand() * 2.62);
        } else {
          for (let j = 0; j < 4; j++) {
            turn(
              radial((tau * j) / 4, 1.19, 0.05),
              [
                [-0.4, 0.82, bronze],
                [1.1, 1, 0xce7844],
                [2.98, 0.61, 0xe5a45a],
                [3.41, 0.89, 0xc77642],
                [4.86 + j * 0.84, 0.72, 0xffd689],
              ],
              6,
              1,
              0.16,
            );
          }
        }
      } else {
        column(-1.26, 0, 4.16);
        column(1.18, -0.16, i === 1 ? 6.34 : 3.21);
        ivy([-1.26, 4.06, 0.58], 2.23, true);
        tome([0.28, 4, 1.02], 0.79, -0.37);
        pine([0.14, 0.14, -1.25], i === 1 ? 4.18 : 7.18, jade, 0xaec847);
      }
      tag = part.fixed;
      // Capture world bounds before position packing, allowing for its
      // quantization error. Both index lists are built in hill order.
      const bounds = new T.Box3(),
        point = new T.Vector3();
      for (let j = vertexStart; j < positions.length; j += 3)
        bounds.expandByPoint(point.fromArray(positions, j));
      // The longest blade reaches 6.93 m, with the bevel inside .8 m
      // along the shaft. Bound the whole disc in the hill's basis.
      if (!i && id === "lab") {
        const hub = new T.Vector3(
          ox + millHub.depth * outX,
          oy + millHub.height,
          oz + millHub.depth * outZ,
        );
        bounds.union(
          new T.Box3().setFromCenterAndSize(
            hub,
            new T.Vector3(
              14.1 * Math.abs(outZ) + 1.6 * Math.abs(outX),
              14.1,
              14.1 * Math.abs(outX) + 1.6 * Math.abs(outZ),
            ),
          ),
        );
      }
      // Rotating jewels span a horizontal radius of at most 5.1 m.
      if (!i && id === "sky")
        bounds.union(
          new T.Box3().setFromCenterAndSize(
            new T.Vector3(ox, oy + skyHeight, oz),
            new T.Vector3(10.6, 9.8, 10.6),
          ),
        );
      if (!i || id === "desk" || id === "plaza" || (id === "lab" && i === 1))
        bounds.expandByScalar(0.27);
      hills.push({
        bounds: bounds.expandByScalar(0.004),
        first,
        last: far.length,
        detail: near.length > detailStart ? near.length : 0,
      });
    });
  // Wind-combed ground cover. Plant every tuft against the same triangle
  // used by the walker. The centre promenade and door apron stay clear.
  if (meadow) {
    const grasses = {
      desk: [0x1c4833, 0x7bb75c, 0xc5df74],
      plaza: [0x454829, 0xb0af44, 0xffda6b],
      lab: [0x573d24, 0xcd812d, 0xffdd77],
      sky: [0x153444, 0x64b1b6, 0xd1fbf5],
    }[id];
    const blooms = {
      lab: [0xffb128, 0xff5b28, 0xffe577],
      desk: [0xff92b4, 0xffdee4, 0xf75890],
      sky: [0xa7cdff, 0xf2fcff, 0xb39dff],
      plaza: [0xff9741, 0xffe487, 0xe95327],
    }[id];
    const reeds = [0x173e32, 0x81bb53, 0xc9df77];
    const sample = terrainProbe();
    let count = 0;
    for (const { u, v, i, a, reed, stone, flowers, seed } of wildPatches(
      bridge,
    )) {
      if (count++ === 10) {
        count = 0;
        yield;
      }
      rand = scatter(seed);
      ox = bridge.site.x + u * outZ + v * outX;
      oz = bridge.site.z - u * outX + v * outZ;
      flexible = !stone;
      if (stone) {
        oy = deckY + terrainHeight(ox, oz);
        stoneBud([0, 0.04, 0], 0.29, 0.25, theme[0], theme[1], 5);
        meadow.record(ox, oz);
        continue;
      }
      const blades = reed ? reeds : grasses;
      // Broad clumps grow lower. Two crossed fans cover the foot and
      // three splay outwards, each with its own rake and lit edge.
      const spread = reed ? 0 : 0.5 + 0.5 * Math.sin(3.72 * i);
      const height =
        (0.255 + 0.14 * rand()) * (reed ? 1.71 : 1.08 - 0.23 * spread);
      for (let j = 0; j < 5; j++) {
        const inner = j < 2;
        const angle =
          a + (inner ? j * 1.56 : j * 2.09 + 0.33) + 0.48 * (rand() - 0.5);
        const dx = Math.cos(angle),
          dz = Math.sin(angle);
        const radius =
          (inner ? 0.067 * rand() : 0.117 + 0.125 * rand()) * (reed ? 0.53 : 1);
        const width =
          (0.128 + 0.09 * rand()) * (reed ? 0.61 : 1 + 0.15 * spread);
        const lean =
          ((inner ? -0.036 : 0.105) + 0.136 * rand()) * (reed ? 0.47 : 1);
        const skew = (rand() - 0.5) * 0.15;
        const rise = height * ((inner ? 1.06 : 0.67) + 0.39 * rand());
        const slant = rand() - 0.5;
        const bright = rand() > 0.57;
        const first = positions.length / 3;
        const variant = reed ? 3 : (i + j) % 3;
        for (let tip = 0; tip < 2; tip++) {
          for (let side = 0; side < 2; side++) {
            const sign = 2 * side - 1;
            const along = radius + tip * (lean + sign * skew);
            const across = sign * width * (1 + tip * (inner ? 0.43 : 0.72));
            const x = dx * along - dz * across + tip * 0.045,
              z = dz * along + dx * across;
            oy =
              deckY +
              sample(ox + x * outZ + z * outX, oz - x * outX + z * outZ);
            const lift = tip ? rise * (1 + sign * slant * 0.48) : -0.041;
            const tone = tip ? blades[bright ? 2 : 1] : blades[0];
            vertex(
              [x, lift, z],
              tone,
              side ? 0.96 : 1.12,
              part.blade + variant * 4 + tip * 2 + side,
            );
          }
        }
        edge(first, first + 1, first + 2, first + 3);
      }
      if (flowers) {
        for (let j = 0; j < 3; j++) {
          const tall = j === 1;
          const radius = reed ? 0.054 : tall ? 0.193 : 0.147;
          const h = (tall ? 0.434 : 0.273) + 0.084 * rand();
          const p = radial(a + 2.4 * j, 0.195, reed ? h + 0.17 : h);
          root(p);
          // The tall stem is visible from every side above the blades.
          // Shorter stems need only a folded strip below the grass tips.
          // Keep a shared calyx and reuse each rim point on two petals.
          const offset = positions.length / 3;
          for (let k = 0; k < 3; k++)
            vertex(
              add([p[0], -0.08, p[2]], radial(a - (k * tau) / 3, 0.023, 0)),
              jade,
              0.71,
            );
          const weight = Math.min(7, Math.round(p[1] * 10));
          const bud = part.flower + weight * 3;
          const center = vertex(p, reed ? gold : light, 1, bud);
          if (tall) cap(offset, 3, center);
          else
            indices.push(
              offset,
              offset + 1,
              center,
              offset + 1,
              offset + 2,
              center,
            );
          const count = tall ? 6 : 4;
          const phase = a + j * 0.76;
          for (let k = 0; k < count; k++) {
            const angle = phase - (k * tau) / count;
            const lift = reed ? 0.153 : 0.071 + 0.046 * Math.sin(angle + a);
            vertex(
              add(p, radial(angle, radius, lift)),
              reed ? 0xffda76 : blooms[j],
              k % 2 ? 1.09 : 0.86,
              bud + 1 + (k % 2),
            );
          }
          cap(center + 1, count, center);
        }
      }
      meadow.record(ox, oz);
    }
    yield;
    // The low leaves turn down towards the spring. Younger shoots grow
    // upright in the middle. Both halves of each folded leaf face the sky.
    const rush = {
      desk: [0x236851, 0x71ba69, 0xd9ee91],
      plaza: [0x566629, 0xbfc54d, 0xffdc76],
      lab: [0x52703c, 0x9bba57, 0xffc65b],
      sky: [0x215664, 0x6fbeb2, 0xc3edec],
    }[id];
    const cobble = {
      desk: [0x504844, 0xb79788, 0x909276],
      plaza: [0x644232, 0xc79565, 0xaa9b6b],
      lab: [0x6b3e30, 0xd5986b, 0xb37653],
      sky: [0x334557, 0x83a2b3, 0xa7c6c3],
    }[id];
    const ripple = scatter(77 + id.charCodeAt(0) * 113);
    for (const { u, v, size, heading, rock } of reedBeds(bridge)) {
      base(
        bridge.site.x + u * outZ + v * outX,
        bridge.site.z - u * outX + v * outZ,
      );
      flexible = !rock;
      if (rock) {
        // Low wet flanks and a tilted, weathered face. The narrow end
        // of the pebble follows the grain painted on the bank.
        const start = positions.length / 3;
        const along = Math.cos(heading),
          side = Math.sin(heading);
        for (const top of [false, true]) {
          for (let j = 0; j < 5; j++) {
            const a = (-tau * j) / 5 + (top ? 0.15 : 0);
            const r = size * (top ? 0.61 : 1.04) * (0.9 + 0.19 * ripple());
            const tangent = r * Math.cos(a),
              across = 0.63 * r * Math.sin(a);
            const h = top
              ? size * (0.31 + 0.136 * ripple()) + tangent * 0.21
              : -0.12;
            vertex(
              [
                tangent * along - across * side,
                h,
                tangent * side + across * along,
              ],
              top ? cobble[j === 2 || j === 3 ? 2 : 1] : cobble[0],
              top ? 0.85 + 0.23 * ripple() : 0.52 + 0.17 * ripple(),
            );
          }
        }
        join(start, start + 5, 5);
        for (let j = 1; j < 4; j++)
          indices.push(start + 5, start + 5 + j, start + 6 + j);
        meadow.record(ox, oz);
        continue;
      }
      const baseIndex = vertex([0, -0.038, 0], 0x233d34);
      for (let j = 0; j < 6; j++) {
        const outer = j >= 3;
        const a = heading + j * 2.4;
        const h = size * ((outer ? 0.5 : 0.83) + 0.36 * ripple());
        const lean = (outer ? 0.246 : 0.116) + 0.103 * ripple();
        const middle = radial(
          a,
          lean * (outer ? 0.47 : 0.29),
          h * (outer ? 0.93 : 0.59),
        );
        const width = (outer ? 0.052 : 0.034) + 0.023 * ripple();
        const edge = radial(a + Math.PI / 2, width, width * 0.27);
        const l = vertex(add(middle, edge, -1), rush[0], 0.83);
        const r = vertex(add(middle, edge), rush[1]);
        const turn = (j % 2 ? 1 : -1) * (outer ? 0.21 : 0.08);
        const tip = vertex(
          radial(a + turn, lean, h * (outer ? 0.74 : 1)),
          rush[2],
          outer ? 0.89 : 1.06,
        );
        indices.push(baseIndex, r, l, l, r, tip);
      }
      meadow.record(ox, oz);
    }
    yield;
    // Floating beds share the meadow draw and its wind. The low curled
    // rims drift only a few millimetres, while the taller petals sway.
    const [heart, blush, tip] = {
      plaza: [0xc55532, 0xffad54, 0xfff6c9],
      desk: [0xa32e61, 0xff799e, 0xfff2fa],
      sky: [0x314eb5, 0x76daff, 0xeaffff],
      lab: [0xa33842, 0xff7853, 0xffdb86],
    }[id];
    const frost = id === "sky";
    flexible = true;
    for (const { pads, size } of springBlooms(bridge)) {
      const main = pads[0];
      base(
        bridge.site.x + main.u * outZ + main.v * outX,
        bridge.site.z - main.u * outX + main.v * outZ,
      );
      // A shallow cup with a narrow slit, yellow-green veins and a
      // turned-up lip. Leave the last segment open towards the stem.
      for (const pad of pads) {
        const center: Point = [pad.u - main.u, 0, pad.v - main.v];
        const n = pad === main ? 7 : 6;
        const hub = vertex(
          add(center, [0, 0.016, 0]),
          frost ? 0x26477c : 0x1b5543,
        );
        for (let j = 0; j <= n; j++) {
          const a = pad.turn - ((tau - 0.42) * j) / n;
          const r = pad.radius * (j % 2 ? 0.96 : 1.03);
          const mid = vertex(
            add(center, radial(a, r * 0.74, 0.024)),
            frost ? 0x47aab9 : 0x598746,
            j % 2 ? 0.78 : 1.08,
          );
          const lip = vertex(
            add(center, radial(a, r, 0.038 + 0.021 * Math.sin(3 * a))),
            frost ? 0xb9edff : 0xb9d65e,
          );
          if (j)
            indices.push(
              hub,
              mid - 2,
              mid,
              mid - 2,
              lip - 2,
              mid,
              mid,
              lip - 2,
              lip,
            );
        }
      }
      // Model the fold instead of relying on alpha cards at grazing angles.
      for (const inner of [false, true]) {
        const count = inner ? 3 : 5;
        const offset = main.turn + (inner ? 0.71 : 0);
        const bottom = vertex([0, inner ? 0.104 : 0.045, 0], heart);
        for (let j = 0; j < count; j++) {
          const a = offset - (tau * j) / count;
          const left = vertex(
            radial(
              a + Math.PI / count,
              size * (inner ? 0.063 : 0.125),
              inner ? 0.142 : 0.085,
            ),
            blush,
          );
          const ridge = vertex(
            radial(a, size * (inner ? 0.078 : 0.135), inner ? 0.165 : 0.116),
            blush,
            1.21,
          );
          const peak = vertex(
            radial(
              a,
              size * (inner ? 0.128 : 0.255),
              0.05 + size * (inner ? 0.195 : 0.144),
            ),
            tip,
          );
          const right = bottom + 1 + 3 * ((j + 1) % count);
          indices.push(
            bottom,
            left,
            ridge,
            bottom,
            ridge,
            right,
            left,
            peak,
            ridge,
            ridge,
            peak,
            right,
          );
        }
      }
      const core = vertex([0, 0.192, 0], frost ? 0xeaffff : 0xfff1a5);
      for (let j = 0; j < 4; j++)
        vertex(
          radial(main.turn - (j * tau) / 4, 0.06 * size, 0.152),
          frost ? 0x87e8ff : 0xf8a134,
        );
      cap(core + 1, 4, core);
      meadow.record(ox, oz, true);
    }
    yield;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Uint8BufferAttribute(colors, 4, true));
  if (meadow) {
    geometry.setIndex(meadow.sortedIndex());
    yield;
  } else {
    // Keep the distant silhouettes ahead of the central mechanism when
    // only the main hill has a detail pass. Its two ranges then touch
    // and a tight view can drop both side hills in the same submission.
    const reverse = hills[0].detail > 0 && !hills[1].detail && !hills[2].detail;
    const index = new Uint16Array(far.length + near.length);
    function moves(i: number) {
      const tag = colors[far[i] * 4 + 3];
      // The tower and the anchored palm canopy cast from their rest
      // pose like the forest. Sails, splashes and spokes stay live.
      if (tag === part.vault) return false;
      if (tag >= part.palm && tag < part.sail) return false;
      return tag !== part.fixed && tag !== part.globe && tag !== part.crown;
    }
    let start = 0,
      end = hills[0].last;
    for (let i = 0; i < hills[0].last; i += 3) {
      const moving = moves(i) || moves(i + 1) || moves(i + 2);
      const pos = moving ? start : (end -= 3);
      const offset = reverse ? far.length - pos - 3 : pos;
      if (moving) start += 3;
      index[offset] = far[i];
      index[offset + 1] = far[i + 1];
      index[offset + 2] = far[i + 2];
    }
    if (reverse) {
      for (const hill of hills) {
        const { first, last } = hill;
        if (first) {
          let j = far.length - last;
          for (let i = first; i < last; i++) index[j++] = far[i];
        }
        hill.first = far.length - last;
        hill.last = far.length - first;
      }
    } else {
      for (let i = hills[0].last; i < far.length; i++) index[i] = far[i];
    }
    index.set(near, far.length);
    geometry.setIndex(new T.BufferAttribute(index, 1));
    geometry.userData.shadowStart = reverse ? 0 : start;
    geometry.userData.shadowCount = far.length - start;
  }
  geometry.userData.farCount = far.length;
  // Signed bytes leave room for the stiffness and articulation channel.
  surfaceNormals(geometry, 8);
  return {
    geometry,
    frame,
    hills,
    beds: meadow?.beds ?? [],
  };
}
