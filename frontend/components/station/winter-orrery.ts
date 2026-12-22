import { hillPart as part, skyHeight } from "./hill-motion";
import { scatter } from "./scatter";
import {
  frost,
  bands,
  globeRadius,
  orbitSteps,
  rimDepth,
} from "./winter-light";

type Point = [number, number, number];
type Pen = {
  vertex(p: Point, color: number, k?: number): number;
  print(p: Point, kind: number, u: number, v: number, pigment: number): number;
  join(a: number, b: number, n: number): void;
  cap(start: number, n: number, tip: number, down?: boolean): void;
  edge(a: number, b: number, c: number, d: number): void;
  tri(a: number, b: number, c: number): void;
  detail(): void;
};

const tau = Math.PI * 2;
const eye = -0.401; // azimuth of the arrival path in the hill's frame
function around(p: Point, a: number, r: number, h: number): Point {
  return [p[0] + Math.sin(a) * r, p[1] + h, p[2] + Math.cos(a) * r];
}

export function winterHill(island: number, radius: number, pen: Pen) {
  const { vertex, print, join, edge, cap, tri } = pen;
  const rand = scatter(7258 + island * 71);
  const root: Point = [0, 0, 0];
  // Distinct rims on the basalt shelf and snow cover. The lower rim
  // meets the hill below the surface, so no underside is needed.
  const n = island === 0 ? 14 : 10;
  const rim = Array.from({ length: n }, () => 0.83 + rand() * 0.14);
  let first = -1;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < n; i++) {
      const r = radius * rim[i] * [0.84, 1, 0.83][row];
      const y = [-1.34, 0.17, 0.53][row] + 0.21 * (rand() - 0.5);
      const shade = [0x22385a, 0x669dbc, 0xe3faff][row];
      const k = vertex(
        around(root, (tau * i) / n, r, y),
        shade,
        0.8 + 0.2 * rand(),
      );
      if (!i) {
        if (row) join(first, k, n);
        first = k;
      }
    }
  }
  cap(first, n, vertex([0, 0.58, 0], 0xf1fdff));

  function shard(p: Point, angle: number, h: number, r: number, lean: number) {
    // A common edge for neighbouring facets, with a different optical
    // axis on each face. A sloping shoulder meets the bevel at the tip.
    const sections = 5,
      turn = rand() * tau;
    const peak = around(p, angle + 0.19, lean, h);
    const base: Point[] = [],
      shoulder: Point[] = [];
    for (let j = 0; j < sections; j++) {
      const a = turn + (tau * j) / sections;
      const f = 0.62 + 0.13 * Math.sin(a + angle) + rand() * 0.13;
      base.push(around(p, a, r * (0.93 + 0.13 * rand()), -0.3));
      shoulder.push(
        around(
          around(p, angle, lean * f, h * f),
          a + 0.09,
          r * (0.59 + 0.26 * rand()),
          0,
        ),
      );
    }
    for (let i = 0; i < sections; i++) {
      const j = (i + 1) % sections;
      const code = frost.ice * (0.09 + 0.9 * rand());
      const v = (pt: Point, u: number, h: number) =>
        print(pt, part.globe, u, h, code);
      const a = v(base[i], 0, 0),
        b = v(base[j], 1, 0);
      const c = v(shoulder[i], 0, 0.72),
        d = v(shoulder[j], 1, 0.72);
      edge(a, b, c, d);
      // Separate the normals where the crystal breaks towards the tip.
      tri(v(shoulder[i], 0, 0.72), v(shoulder[j], 1, 0.72), v(peak, 0.5, 1));
    }
  }

  function fir(p: Point, h: number) {
    let trunk = -1;
    for (let i = 0; i < 5; i++) {
      const a = (tau * i) / 5;
      const j = vertex(around(p, a, 0.159, 0.03), 0x513449);
      vertex(around(p, a, 0.071, 0.858 * h), 0x613c42);
      if (!i) trunk = j;
      if (i) edge(j - 2, j, j - 1, j + 1);
      if (i === 4) edge(j, trunk, j + 1, trunk + 1);
    }
    // Whorls of folded evergreen boughs. The snowy ridge is higher than
    // either frayed edge and the upper tiers sweep up to the leader.
    for (let row = 0; row < 6; row++) {
      const y = (0.144 + 0.131 * row) * h;
      const r = (0.239 - 0.034 * row) * h;
      for (let i = 0; i < 5; i++) {
        const a = (tau * i) / 5 + 0.58 * row + 0.18 * rand();
        const reach = r * (0.92 + 0.21 * rand());
        const rise = (0.248 - 0.053 * rand()) * h;
        const tip = around(p, a, reach, y + 0.058 * h * rand());
        const apex = around(p, a, 0.014, y + rise);
        const v = (pt: Point, u: number, t: number) =>
          print(pt, part.globe, u, t, frost.spruce);
        const low = v(tip, 0.5, 0);
        for (let j = 1; j <= 2; j++) {
          const t = j === 1 ? 0.216 : 0.604;
          const span = reach * (j === 1 ? 0.58 : 0.51);
          const q = around(tip, a, -t * reach, t * rise);
          for (let d = -1; d <= 1; d++) {
            const depth = d === 0 ? 0.067 : -0.115;
            v(
              around(q, a + Math.PI / 2, span * d, depth * rise),
              0.5 + d * 0.49,
              t,
            );
          }
        }
        const top = v(apex, 0.5, 1);
        for (let k = 0; k < 2; k++) {
          const q = low + 1 + k;
          tri(low, q + 1, q);
          edge(q, q + 1, q + 3, q + 4);
          tri(q + 3, q + 4, top);
        }
      }
    }
  }

  if (island === 2) {
    fir([-1, 0.26, 0.19], 6.2);
    fir([0.84, 0.14, -0.69], 8.48);
    fir([0.92, 0.1, 1.11], 4);
    return;
  }
  if (island === 1) {
    shard(root, 0.42, 7.47, 0.98, 0.35);
    for (let j = 0; j < 6; j++) {
      const a = (tau * j) / 6;
      shard(
        around(root, a, 1.15, 0),
        a,
        2.9 + rand() * 3.27,
        0.69,
        0.49 + rand() * 0.73,
      );
    }
    return;
  }
  // Keep the axis open to the visitor. The two shoulders rise above
  // the lower crystals, clear of all three rotating rings.
  const heights = [1.35, 2.72, 5.43, 4.19, 3.21, 5.24, 3.96, 5.69, 2.35];
  for (let i = 0; i < heights.length; i++) {
    const a = eye + (tau * i) / heights.length;
    shard(
      around(root, a, 2.1, 0),
      a,
      heights[i],
      0.72 + 0.3 * rand(),
      0.69 + 1.15 * rand(),
    );
    if (i % 3 !== 1) {
      const b = a + 0.41;
      shard(
        around(root, b, 2.7, 0),
        b,
        1.2 + rand() * 1.44,
        0.39 + 0.24 * rand(),
        0.46 + 0.72 * rand(),
      );
    }
  }

  // Bearing, recessed drum and two polished lips below the sphere.
  const stops = [
    [0.21, 1.81],
    [1.89, 1.13],
    [4.12, 1.01],
    [4.76, 1.81],
    [5.19, 1.79],
    [5.39, 1.96],
    [5.67, 1.82],
    [5.84, 1.16],
  ];
  const sockets = 10;
  for (let j = 0; j < stops.length; j++) {
    const [y, r] = stops[j];
    for (let i = 0; i < sockets; i++) {
      const a = eye + (tau * (i + 0.5)) / sockets;
      const v = print(
        around(root, a, r, y - 0.32),
        part.globe,
        i % 2,
        y / 6,
        frost.brass,
      );
      if (i === 0) {
        if (j) join(first, v, sockets);
        first = v;
      }
    }
  }
  cap(first, sockets, print([0, 5.66, 0], part.globe, 0.5, 1, frost.brass));
  orrery(pen);
}

function orrery({ print, cap, edge, tri, detail }: Pen) {
  const center: Point = [0, skyHeight, 0];
  const globe = (p: Point) => print(p, part.globe, 0, 0, frost.ocean);
  // Diminish the number of meridians towards the poles. Stitch in
  // angular order to avoid a doubled seam or a fan of tiny slivers.
  const bottom = globe([0, skyHeight - globeRadius, 0]);
  let last = 0,
    count = 0;
  for (let j = 1; j < 12; j++) {
    const angle = (j * Math.PI) / 12;
    const n = 4 * Math.round(6 * Math.sin(angle));
    let first = -1;
    for (let i = 0; i < n; i++) {
      const v = globe(
        around(
          center,
          (i * tau) / n,
          globeRadius * Math.sin(angle),
          -globeRadius * Math.cos(angle),
        ),
      );
      if (!i) first = v;
    }
    if (j === 1) cap(first, n, bottom, true);
    else {
      let i = 0,
        k = 0;
      while (i < count || k < n) {
        const a = last + (i % count),
          b = first + (k % n);
        if ((i + 1) * n <= (k + 1) * count) tri(a, last + (++i % count), b);
        else tri(a, first + (++k % n), b);
      }
    }
    last = first;
    count = n;
  }
  cap(last, count, globe([0, skyHeight + globeRadius, 0]));

  const rings = bands.map(({ r, tilt, spin }, i) => {
    const tag = [part.equator, part.ecliptic, part.meridian][i];
    // Orthogonal offsets in the ring's own frame. The tangent and
    // normal travel with the band, including during end-on passes.
    function point(a: number, x: number, y: number, z: number): Point {
      const u = (r + x) * Math.cos(a) - y * Math.sin(a);
      const v = (r + x) * Math.sin(a) + y * Math.cos(a);
      const t = v * Math.cos(tilt) - z * Math.sin(tilt);
      return [
        u * Math.cos(spin) - t * Math.sin(spin),
        skyHeight + u * Math.sin(spin) + t * Math.cos(spin),
        v * Math.sin(tilt) + z * Math.cos(tilt),
      ];
    }
    function marker(j: number, large: boolean) {
      const a = (tau * j) / orbitSteps;
      const v = (x: number, y: number, z: number, c: number) =>
        print(point(a, x, y, z), tag, 0, c, 1);
      const m = large ? 8 : 4;
      const h = large ? 0.236 : 0.127;
      const low = v(0, 0, -h, 1);
      for (let l = 0; l < m; l++) {
        const b = (l * tau) / m;
        const d = large ? (l % 2 ? 0.145 : 0.343) : 0.18;
        v(d * Math.cos(b), 0.79 * d * Math.sin(b), 0, 0);
      }
      cap(low + 1, m, low, true);
      if (large) cap(low + 1, m, v(0, 0, h, 1));
    }
    let prev = -1;
    for (let j = 0; j <= orbitSteps; j++) {
      const a = (tau * j) / orbitSteps;
      const p = (x: number, z: number, v: number, b: number) =>
        print(point(a, x, 0, z), tag, j / 255, v, b);
      const u = p(-rimDepth, 0, 0, 0);
      p(rimDepth, 0, 1, 0);
      p(rimDepth * 0.72, -0.083, 0, 0.5);
      p(rimDepth * 0.72, 0.083, 1, 0.5);
      if (j) {
        edge(prev, prev + 1, u, u + 1);
        edge(prev + 2, prev + 3, u + 2, u + 3);
      }
      prev = u;
    }
    for (let j = 0; j < orbitSteps; j += orbitSteps / 4) marker(j, true);
    return marker;
  });
  // A pair of folded polar curtains. Keep separate depths all the way
  // across the sky so a crest never flickers through its neighbour.
  for (let i = 0; i < 2; i++) {
    let prev = -1;
    for (let j = 0; j <= 32; j++) {
      const u = j / 32;
      const x = (u - 0.5) * 19.3;
      const y =
        skyHeight +
        1.92 +
        1.45 * i +
        1.85 * Math.sin(7.43 * u + 2.83 * i + 0.52);
      const d = -5.97 - 1.26 * i + 0.49 * Math.cos(11 * u + 0.91 * i);
      const h =
        0.022 + Math.sin(Math.PI * u) * (1.62 + 0.77 * Math.sin(13 * u + i));
      const v = (rise: number) =>
        print(
          around(
            around([0, 0, 0], eye, d, y + rise * h),
            eye + Math.PI / 2,
            x,
            0,
          ),
          part.aurora,
          u,
          rise,
          i,
        );
      const p = v(0);
      v(1);
      if (j) edge(prev, p, prev + 1, p + 1);
      prev = p;
    }
  }
  detail();
  for (const marker of rings)
    for (let j = 0; j < orbitSteps; j += orbitSteps / 12)
      if (j % (orbitSteps / 4)) marker(j, false);
  // Satellites run just outside the swept volume of the dial.
  for (let i = 0; i < 16; i++) {
    const a = (tau * i) / 16;
    const p = around(center, a, 5.08, 2.97 * Math.sin(a * 2 + 0.67));
    const v = (d: Point, w: number) => print(d, part.stars, 0, w, 1);
    const lo = v(around(p, 0, 0, -0.23), 0);
    for (let j = 0; j < 4; j++) v(around(p, (j * tau) / 4, 0.105, 0), 0.53);
    cap(lo + 1, 4, lo, true);
    cap(lo + 1, 4, v(around(p, 0, 0, 0.23), 1));
  }
}
