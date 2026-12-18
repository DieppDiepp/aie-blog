import * as T from "three";
import { scatter } from "./scatter";

type Island = "lab" | "desk" | "plaza" | "sky";
type Point = [number, number, number];
type Palette = [number, number, number];
const bark: Palette = [0x332336, 0x705042, 0xa56d44];
// sRGB shade, midtone and highlight per cultivar. Three converts each swatch
// to linear RGB before we pack it into the instance's vertex colors.
const oasis: Palette = [0x124046, 0x38804e, 0xd1da6f];
const needles: Palette = [0x182744, 0x285275, 0x6cb0c0];
const forest: Record<Island, Palette[]> = {
  lab: [oasis, [0x174946, 0x509340, 0xc8d059], oasis],
  sky: [needles, needles, needles],
  desk: [
    [0x86315c, 0xe7708f, 0xffdbca],
    [0x9f414f, 0xf39885, 0xffe9cf],
    [0x592f60, 0xc676a9, 0xffd4f0],
  ],
  plaza: [
    [0x89452c, 0xd9922b, 0xffe983],
    [0x723329, 0xd45b24, 0xffb63e],
    [0x193639, 0x39664d, 0xb2c35b],
  ],
};
const snowTint = [0xb0d8e9, 0x92b6d9, 0x9ccfce];
const tau = 2 * Math.PI;
function offset([x, y, z]: Point, angle: number, r: number, rise = 0): Point {
  return [x + Math.sin(angle) * r, y + rise, z + Math.cos(angle) * r];
}

// Crown anchors and the main stem are independent of detail, so an LOD
// change preserves the tree's silhouette even when the camera turns fast.
export function forestTree(
  id: Island,
  variant: number,
  close: boolean,
): T.BufferGeometry {
  const v = Math.abs(Math.trunc(variant)) % 3;
  const random = scatter(781 + v * 379);
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const color = new T.Color();
  function vertex(p: Point, tint: number, light = 1) {
    positions.push(...p);
    color.setHex(tint);
    for (const c of color)
      colors.push(Math.round(Math.min(1, c * light) * 255));
    return positions.length / 3 - 1;
  }
  function ring(n: number, fn: (i: number) => number) {
    return Array.from({ length: n }, (_, i) => fn(i));
  }
  function band(a: number[], b: number[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      indices.push(a[i], a[j], b[i], b[i], a[j], b[j]);
    }
  }
  function fan(a: number[], tip: number, down = false) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      if (down) indices.push(tip, a[j], a[i]);
      else indices.push(tip, a[i], a[j]);
    }
  }
  function trunk(nodes: Point[], radii: number[], n: number) {
    let last: number[] = [];
    nodes.forEach((p, k) => {
      const row = ring(n, (i) =>
        vertex(
          offset(p, (tau * i) / n, radii[k]),
          bark[k === 0 ? 0 : i === 2 ? 2 : 1],
          0.73 + random() * 0.42,
        ),
      );
      if (k) band(last, row);
      last = row;
    });
  }
  // Uneven skirts catch warm light at the rim with cooler shadows below.
  function cluster(
    p: Point,
    r: number,
    h: number,
    palette: Palette,
    n = 6,
    light = 1,
  ) {
    const phase = 0.65 * p[0] + p[2];
    if (!close) r *= 1.04;
    const skirt = ring(n, (i) =>
      vertex(
        offset(
          p,
          phase + (tau * i) / n,
          r * (0.93 + random() * 0.16),
          h * (random() * 0.26 - (close ? 0.36 : 0.17)),
        ),
        palette[1],
        light * (0.82 + random() * 0.32),
      ),
    );
    fan(skirt, vertex(offset(p, 0, 0, -h * 0.85), palette[0], light), true);
    const shoulder = close
      ? ring(n, (i) =>
          vertex(
            offset(
              p,
              phase + (tau * (i + 0.28)) / n,
              r * (0.72 + random() * 0.19),
              h * (0.34 + random() * 0.25),
            ),
            palette[2],
            light * (0.56 + random() * 0.34),
          ),
        )
      : skirt;
    if (close) band(skirt, shoulder);
    fan(shoulder, vertex(offset(p, phase, r * 0.16, h), palette[2], light));
  }

  const palm = id === "lab" && v !== 2;
  const cypress = id === "plaza" && v === 2;
  const pine = id === "sky";
  const acacia = id === "lab" && !palm;
  const flower = id === "desk";
  const leaf = forest[id][v];
  const foot: Point = [0, -0.56, 0];
  const bend: Point = [0.12, 3.14, -0.07];
  const head: Point = palm
    ? [v ? -0.52 : 0.56, 7.65, 0.12]
    : [0, acacia ? 8.46 : 8.12, 0];
  if (close) {
    trunk(
      [foot, [0, 0.32, 0], bend, [-0.21, 5.35, 0.08], head],
      [0.49, 0.34, 0.27, 0.22, 0.17],
      5,
    );
    for (let i = 0; i < 4; i++) {
      const a = (i * tau) / 4 + v;
      const root = [
        vertex(offset([0, 0.01, 0], a - 0.7, 0.43), bark[0]),
        vertex(offset([0, 0.58, 0], a, 0.26), bark[1]),
        vertex(offset([0, 0.01, 0], a + 0.7, 0.43), bark[0]),
      ];
      fan(root, vertex(offset(foot, a, 1.35, 0.52), bark[0]), true);
    }
  } else if (palm)
    trunk([foot, [-0.21, 5.35, 0.08], head], [0.46, 0.31, 0.22], 3);
  else trunk([foot, head], [0.42, 0.21], 3);

  if (palm) {
    // Two whorls of long, folded fronds with a high arch and drooping ends.
    for (let i = 0; i < 15; i++) {
      const upper = i >= 9;
      const angle =
        (upper ? ((i - 9 + 0.32) * tau) / 6 : (i * tau) / 9) +
        v +
        0.08 * Math.sin(i * 5);
      const radius = upper ? 2.2 : 3.08;
      const lift = upper ? 2.52 : 1.36 + Math.sin(i * 4) * 0.4;
      const point = (t: number, w: number, dy: number) =>
        offset(
          offset(
            head,
            angle,
            radius * t,
            lift * Math.sin(t * 2.65) - (upper ? 0 : 1.37) * t * t + dy,
          ),
          angle + Math.PI / 2,
          w,
        );
      let row = [vertex(head, leaf[0])];
      for (const t of close ? [0.27, 0.57, 0.84] : [0.55]) {
        const w = Math.sin(Math.PI * t) * 0.66;
        const next = close
          ? [
              vertex(point(t, -w, -0.29), leaf[1]),
              vertex(point(t, 0, 0), leaf[2], 1.15 - t * 0.5),
              vertex(point(t, w, -0.29), leaf[1], 0.8),
            ]
          : [vertex(point(t, -w, 0), leaf[2]), vertex(point(t, w, 0), leaf[1])];
        for (let j = 1; j < next.length; j++) {
          indices.push(row[j - 1] ?? row[0], next[j - 1], next[j]);
          if (row.length > 1) indices.push(row[j - 1], next[j], row[j]);
        }
        row = next;
      }
      const tip = vertex(point(1, 0, upper ? 0.33 : -0.6), leaf[0]);
      for (let j = 1; j < row.length; j++)
        indices.push(row[j - 1], tip, row[j]);
    }
    if (close)
      for (let i = 0; i < 4; i++)
        cluster(
          offset(head, (i * tau) / 4, 0.39, -0.37),
          0.23,
          0.46,
          [0x673120, 0xbd5921, 0xffb532],
          3,
        );
  } else if (pine || cypress) {
    const snowcap = 0xfffaf2;
    for (let k = 0; k < 5; k++) {
      const a = k * 1.7 + v;
      const y = 3.39 + k * 1.23 + Math.sin(v * 3 + k) * 0.15;
      const r = cypress
        ? 1.02 + 0.64 * Math.sin(k * 0.89)
        : (2.94 - v * 0.25) * (1 - 0.169 * k);
      const top = offset([0, y, 0], a, 0.26, 2.47);
      const n = close ? 10 : 8;
      const edge = (i: number) =>
        offset(
          [0, y, 0],
          a + (tau * i) / n,
          r * (i % 2 ? 0.78 : 1),
          i % 2 ? 0.28 : -0.22 + 0.18 * Math.sin(i + k + v),
        );
      const hem = ring(n, (i) =>
        vertex(
          edge(i),
          !close && pine ? 0x7897af : leaf[i % 2 ? 0 : 1],
          0.96 + k * 0.05,
        ),
      );
      if (close) {
        // Clusters of cones tucked into the lower boughs.
        if (k === 1 || k === 2)
          for (const i of [0, 6]) {
            const cone = offset(edge(i), a + (tau * i) / n, -0.13, -0.11);
            cluster(cone, 0.13, 0.31, [0x49302a, 0xa15b32, 0xd59752], 3);
          }
        fan(hem, vertex([0, y - 0.29, 0], leaf[0]), true);
        const rim = ring(n, (i) =>
          vertex(
            offset(edge(i), a + (tau * i) / n, -0.12, 0.27 + random() * 0.38),
            pine ? snowTint[v] : leaf[1],
          ),
        );
        band(hem, rim);
        fan(rim, vertex(top, pine ? snowcap : leaf[2]));
      } else fan(hem, vertex(top, pine ? snowcap : leaf[2]));
    }
  } else {
    const width = acacia ? 2.03 : flower ? 1.95 : 1.68;
    const depth = acacia ? 1.09 : flower ? 1.75 : 2.24;
    const crown = offset(head, v, 0.26, acacia ? 0.06 : 0.16);
    cluster(crown, width * 1.14, depth, leaf, close ? 5 : 6);
    for (let i = 0; i < 4; i++) {
      const angle = (i * tau) / 4 + v * 0.73;
      const branch = offset(
        head,
        angle,
        width * 0.82,
        (acacia ? -0.82 : -1.12) + Math.sin(i * 5 + v) * (acacia ? 0.27 : 0.68),
      );
      cluster(
        branch,
        width * (close ? 0.84 : 0.93),
        depth * (close ? 0.91 : 1),
        leaf,
        close ? 6 : 4,
        0.95,
      );
      if (!close) continue;
      const elbow = offset(
        bend,
        angle + 0.33 * Math.sin(v + i),
        0.86 + 0.4 * Math.sin(i * 5),
        1.32 + i * 0.22,
      );
      trunk([bend, elbow, branch], [0.215, 0.14, 0.07], 3);
      const spray = offset(branch, angle + 0.95, 1, -0.74);
      cluster(spray, width * 0.52, depth * 0.61, leaf, 3, 0.83);
      if (!flower && i < 3)
        cluster(
          offset(spray, angle + 0.37, 0.54, -0.28),
          0.43,
          0.54,
          leaf,
          3,
          0.95,
        );
      if (flower) {
        for (let j = 0; j < 3; j++) {
          const a = angle + j * 0.52;
          const p = offset(spray, a, 0.67, 0.02);
          const bud = ring(3, (h) =>
            vertex(offset(p, (h * tau) / 3, 0.28), leaf[1]),
          );
          fan(
            bud,
            vertex(offset(p, a, 0.23, -1.24 - random() * 0.93), leaf[2]),
            true,
          );
        }
      }
    }
  }

  if (close) {
    const green: Palette = pine ? leaf : [0x254431, 0x598536, 0xbccc68];
    for (let i = 0; i < 3; i++) {
      const a = i * 2.4 + v;
      const p = offset(
        [0, 0.12 + 0.05 * Math.sin(i), 0],
        a,
        0.69 + 0.12 * Math.cos(i),
      );
      cluster(p, 0.55, 0.48, green, 4);
      for (let j = 0; j < 5; j++) {
        const dir = a - 0.8 + j * 0.4;
        const edge = offset(p, dir, 0.54, 0.19 + random() * 0.44);
        const left = vertex(offset(edge, dir + Math.PI / 2, 0.14), green[1]);
        const right = vertex(offset(edge, dir - Math.PI / 2, 0.14), green[1]);
        const base = vertex(p, green[0]);
        const tip = vertex(
          offset(edge, dir, 0.31, 0.09),
          j === 2 ? leaf[2] : green[2],
        );
        indices.push(base, right, left, left, right, tip);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Uint8BufferAttribute(colors, 3, true));
  geo.computeVertexNormals();
  return geo;
}
