import * as T from "three";
import { boardY as surface, squareSide as side, tablePost } from "./chess-place";
import { rigidSphere } from "./float-xyz";
import { closedCylinder } from "./closed-cylinder";
import { paradePieces } from "./chess-parade";
import {
  boardShade,
  carvedStone,
  chessTiles,
  gilding,
  inlayStrips,
} from "./chess-inlay";
import { bake, fixLocal, group, part } from "./parts";

const tau = 2 * Math.PI;
const opening = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
type Point = [number, number, number];

function squareCenter(square: string, point: T.Vector3) {
  return point.set(
    (square.charCodeAt(0) - 97 - 3.5) * side,
    surface,
    (4.5 - Number(square[1])) * side,
  );
}

// Sculpt in centimetres. All pigments share a single material so the
// colours survive batching, including the small enamel and filigree details.
function atelier(parent: T.Group, material: T.Material) {
  function shape(
    geometry: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) {
    const n = geometry.getAttribute("position").count;
    const rgb = new Uint8Array(3 * n);
    const c = new T.Color(color);
    for (let i = 0; i < rgb.length; i += 3) {
      rgb[i] = Math.round(c.r * 255);
      rgb[i + 1] = Math.round(c.g * 255);
      rgb[i + 2] = Math.round(c.b * 255);
    }
    geometry.setAttribute("color", new T.BufferAttribute(rgb, 3, true));
    geometry.setAttribute(
      "polish",
      new T.BufferAttribute(new Uint8Array(n).fill(gilding(color)), 1, true),
    );
    geometry.deleteAttribute("uv");
    geometry.scale(0.01, 0.01, 0.01);
    return part(parent, geometry, material, x * 0.01, y * 0.01, z * 0.01);
  }
  // Local to one sculpture or table. Only placements move while baking,
  // so equal tools with identical enamel can share their painted buffers.
  const tools = new Map<string, T.BufferGeometry>();
  function stamp(
    key: string,
    c: number,
    x: number,
    y: number,
    z: number,
    create: () => T.BufferGeometry,
  ) {
    const painted = `${c}/${key}`;
    const g = tools.get(painted);
    if (g) return part(parent, g, material, x * 0.01, y * 0.01, z * 0.01);
    const piece = shape(create(), c, x, y, z);
    tools.set(painted, piece.geometry);
    return piece;
  }
  const block = (
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) =>
    stamp(`block/${w}/${h}/${d}`, c, x, y, z, () => new T.BoxGeometry(w, h, d));
  const cone = (
    c: number,
    x: number,
    y: number,
    z: number,
    bottom: number,
    top: number,
    h: number,
    n = 12,
  ) =>
    stamp(`cone/${top}/${bottom}/${h}/${n}`, c, x, y, z, () =>
      closedCylinder(top, bottom, h, n),
    );
  function oval(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const m = stamp("oval", c, x, y, z, () => new T.SphereGeometry(1, 10, 7));
    m.scale.set(w, h, d);
    return m;
  }
  function gem(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d = w,
  ) {
    const m = stamp("gem", c, x, y, z, () => new T.OctahedronGeometry());
    m.scale.set(w, h, d);
    return m;
  }
  function wand(c: number, a: Point, b: Point, radius: number, tip = radius) {
    const dir = new T.Vector3(...b).sub(new T.Vector3(...a));
    const x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2,
      z = (a[2] + b[2]) / 2;
    let rod: T.Mesh;
    if (tip === radius) {
      rod = cone(c, x, y, z, 1, 1, 1, 7);
      rod.scale.set(radius, dir.length(), radius);
    } else rod = cone(c, x, y, z, radius, tip, dir.length(), 7);
    rod.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
    return rod;
  }
  const hoop = (
    c: number,
    x: number,
    y: number,
    z: number,
    r: number,
    t: number,
  ) =>
    stamp(`ring/${r}/${t}`, c, x, y, z, () => new T.TorusGeometry(r, t, 5, 18));
  const turned = (c: number, profile: Point2[], steps = 10) =>
    shape(
      new T.LatheGeometry(
        profile.map(([r, y]) => new T.Vector2(r, y)),
        steps,
      ),
      c,
      0,
      0,
      0,
    );
  return { block, cone, oval, gem, wand, hoop, turned, shape };
}
type Point2 = [number, number];

const ivory = [0xf4e5c6, 0x9a4934, 0xe9b654, 0xdc3816];
const obsidian = [0x253956, 0x13213b, 0xcf955b, 0x4febda];

// Each pair uses the same carving and gilding. Match the linear bytes
// written by atelier, leaving the common ink and the polish field intact.
function pigment(tint: number) {
  const c = new T.Color(tint);
  return [c.r, c.g, c.b].map((channel) => Math.round(channel * 255));
}
function swatch(r: number, g: number, b: number) {
  return (r << 16) | (g << 8) | b;
}
const opposite = new Map<number, number[]>();
for (let i = 0; i < ivory.length; i++) {
  const [r, g, b] = pigment(ivory[i]),
    [u, v, w] = pigment(obsidian[i]);
  opposite.set(swatch(r, g, b), [u, v, w]);
  opposite.set(swatch(u, v, w), [r, g, b]);
}

function counterpart(source: T.BufferGeometry) {
  const copy = new T.BufferGeometry();
  // Keep a separate GPU lifetime for each side. Capturing the final
  // black rook can dispose its attributes while the white rook survives.
  for (const [name, attr] of Object.entries(source.attributes)) {
    if (name === "color") continue;
    copy.setAttribute(
      name,
      new T.BufferAttribute(attr.array, attr.itemSize, attr.normalized),
    );
  }
  if (source.index) copy.setIndex(new T.BufferAttribute(source.index.array, 1));
  const color = source.attributes.color.clone();
  const rgb = color.array;
  for (let i = 0; i < rgb.length; i += 3) {
    const other = opposite.get(swatch(rgb[i], rgb[i + 1], rgb[i + 2]));
    if (other) rgb.set(other, i);
  }
  copy.setAttribute("color", color);
  // Only the pigments change. Keep separate bounds for independent lifetimes.
  if (source.boundingSphere)
    copy.boundingSphere = source.boundingSphere.clone();
  return copy;
}

function miniature(code: string, enamel: T.Material) {
  const model = new T.Group();
  const { block, cone, oval, gem, wand, hoop, turned, shape } = atelier(
    model,
    enamel,
  );
  const kind = code.toLowerCase();
  const [body, relief, trim, stone] = code === kind ? obsidian : ivory;
  const ink = 0x0e1420;
  const pupil = kind === "p";
  const foot = pupil ? 10.8 : 13.6;
  turned(ink, [
    [0, 0.1],
    [foot - 0.8, 0.1],
    [foot, 1.1],
    [foot - 0.2, 1.8],
    [0, 1.8],
  ]);
  turned(body, [
    [0, 1.8],
    [foot - 0.2, 1.8],
    [foot - 0.6, 3.1],
    [foot - 2, 4.1],
    [foot - 3, 5.7],
    [0, 5.7],
  ]);
  cone(trim, 0, 3.4, 0, foot - 0.7, foot - 1.4, 0.8, 10);
  cone(relief, 0, 6, 0, foot - 2, foot - 2, 0.9, 10);
  // Local forward is +Z. Both ranks of figurines look towards their foes.
  if (kind === "r") {
    cone(body, 0, 16, 0, 11, 8.8, 19, 8);
    for (let i = 0; i < 8; i++) {
      const t = (tau * i) / 8;
      const u = Math.sin(t),
        v = Math.cos(t);
      wand(relief, [10.5 * u, 6, 10.5 * v], [8.6 * u, 26, 8.6 * v], 1.45, 0.85);
      const a = t + tau / 16;
      const slit = block(
        ink,
        9.2 * Math.sin(a),
        18,
        9.2 * Math.cos(a),
        1.8,
        5,
        1,
      );
      slit.rotation.y = a;
      block(body, 10 * u, 32, 10 * v, 5, 5.6, 4).rotation.y = t;
    }
    cone(trim, 0, 26.5, 0, 10.2, 12.2, 2.2, 8);
    cone(body, 0, 28.6, 0, 12.2, 12.2, 2.4, 8);
    cone(ink, 0, 29.9, 0, 8, 8, 0.5, 8);
    // Stepped battlements and a portcullis beneath a kite escutcheon.
    cone(trim, 0, 9.08, 0, 11.55, 11.45, 0.84, 8);
    for (const s of [-1, 1]) {
      block(ink, 0, 13, s * 10.21, 6.9, 10, 1.17);
      for (const x of [-2, 0, 2])
        block(trim, x, 12.64, s * 10.91, 0.43, 8.59, 0.5);
      for (const y of [11, 15])
        block(relief, 0, y, s * 11.14, 6.48, 0.47, 0.42);
      gem(trim, 0, 21.7, s * 10.03, 6.45, 7.05, 2.25);
      gem(ink, 0, 21.7, s * 10.61, 5.38, 5.98, 2.08);
      gem(stone, 0, 21.7, s * 11.4, 2.35, 4.17, 1.83);
    }
    gem(trim, 0, 31, 0, 6, 3);
    gem(stone, 0, 32, 0, 4, 4);
  } else if (kind === "n") {
    // Arched neck, cheek plates, reins, swept crest and flared muzzle.
    oval(body, 0, 17, -1, 7.1, 12, 8.2).rotation.x = -0.28;
    oval(body, 0, 28, 0, 6, 9, 7.8).rotation.x = 0.55;
    oval(body, 0, 28, 6, 5.3, 6.3, 10.3).rotation.x = 0.48;
    oval(relief, 0, 24, 13, 4.7, 4.1, 4.5);
    for (let i = 0; i < 7; i++) {
      const a = i * 0.34 - 0.36;
      gem(
        trim,
        0,
        24 + 11 * Math.sin(a),
        -8.4 * Math.cos(a),
        3.2,
        5.5,
        4,
      ).rotation.x = a - 0.75;
    }
    for (const s of [-1, 1]) {
      wand(body, [s * 3, 33, 1], [s * 4.4, 41, -1], 2.6, 0);
      oval(ink, s * 5.35, 30, 6, 1, 1.6, 1.9);
      oval(stone, s * 6, 30.3, 6.4, 0.8, 1, 1);
      wand(trim, [s * 5.7, 33, 1], [s * 5.5, 23, 4], 0.75);
      wand(trim, [s * 5.5, 23, 4], [s * 4.6, 24, 12], 0.7);
      wand(trim, [s * 4.6, 24, 12], [s * 4.4, 28.5, 12], 0.75);
      wand(relief, [s * 5.5, 23, 4], [s * 6.8, 11, 2.3], 0.65);
      gem(stone, s * 5.6, 23, 4, 1.8, 2.4);
      oval(ink, s * 2.1, 25, 16.5, 1, 1, 0.55);
    }
    wand(trim, [-4.4, 28.5, 12], [4.4, 28.5, 12], 0.8);
    gem(trim, 0, 34.31, 5.94, 4.88, 1.41, 5.83).rotation.x = 0.52;
    gem(stone, 0, 35.06, 6.73, 2.23, 1.16, 3.13).rotation.x = 0.52;
    for (const s of [-1, 1]) {
      wand(trim, [s * 4.4, 28.5, 12], [s * 6.44, 32.36, 3.6], 0.59, 0.86);
      wand(relief, [s * 4.69, 23.3, 12.4], [s * 8.36, 14.6, 1.47], 0.52);
      wand(trim, [s * 7.73, 14.8, 2.4], [s * 5.86, 8.1, -5.74], 0.41);
    }
    for (const s of [-1, 1]) {
      gem(trim, s * 7.4, 15, 0, 1.9, 7, 5.5);
      gem(body, s * 7.98, 15, 0, 1.7, 5.8, 4.2);
      gem(stone, s * 8.88, 15, 0, 1.2, 3, 2);
      wand(trim, [0, 10, 1.9], [s * 7.4, 12, 1.87], 0.71);
    }
  } else {
    const shoulders = pupil ? 15 : kind === "b" ? 23 : 26;
    const face = shoulders + 5;
    const waist = shoulders * 0.72;
    // A scalloped mantle falls over the shoulders. Alternate the raised
    // ribs and the recesses all the way round to the player's side.
    const facets = pupil ? 16 : 24;
    const cloth: number[] = [],
      folds: number[] = [];
    for (const [y, radius, pleat] of [
      [6.15, foot - 2.2, 1.1],
      [8.6, foot - 2.6, 0.9],
      [waist, 5.2, 0.32],
      [shoulders - 2, 6.6, 0.24],
      [shoulders, 7, 0.1],
    ]) {
      for (let i = 0; i < facets; i++) {
        const a = (tau * i) / facets;
        const r = radius + (i % 2 ? 0.1 : pleat);
        const p = cloth.length / 3;
        cloth.push(r * Math.sin(a), y, r * Math.cos(a));
        if (p >= facets) {
          const next = i === facets - 1 ? p - i : p + 1;
          folds.push(p - facets, next - facets, p, next - facets, next, p);
        }
      }
    }
    const robe = new T.BufferGeometry();
    robe.setAttribute("position", new T.Float32BufferAttribute(cloth, 3));
    robe.setIndex(folds);
    robe.computeVertexNormals();
    shape(robe, body, 0, 0, 0);
    cone(trim, 0, waist, 0, 5.87, 5.95, pupil ? 0.93 : 1.57, 10);
    cone(relief, 0, shoulders - 1.11, 0, 8.4, 7.51, 2.1, 12);
    cone(trim, 0, shoulders, 0, 7.62, 7.1, 0.63, 12);
    // Blackened visors and narrow inlaid brows carry the colour of each side.
    cone(ink, 0, face - 0.88, 0, 4.25, 5.41, 7.5, 10);
    cone(body, 0, face + 0.99, 0, 5.81, 4.63, 4.2, 10);
    cone(trim, 0, face - 0.95, 0, 5.95, 5.82, 0.64, 10);
    for (const s of [-1, 1]) {
      const cheek = gem(body, s * 4.51, face - 2, 0.79, 1.95, 4.89, 3.73);
      cheek.rotation.z = -s * 0.18;
      block(stone, s * 2.12, face - 2.01, 4.84, 2.72, 0.48, 0.55).rotation.y =
        s * 0.32;
      wand(
        body,
        [s * 6, shoulders, 0],
        [s * (pupil ? 6.1 : 8), shoulders - 3, 5],
        2.38,
        2.14,
      );
      gem(trim, s * (pupil ? 6.1 : 8), shoulders - 3, 5.44, 1.91, 2.08, 2.18);
      if (!pupil) {
        gem(body, s * 7.1, shoulders - 0.24, 0.68, 3.5, 2.9, 4.72);
        wand(trim, [s * 0.55, waist, 5.93], [s * 5.3, 8.6, 10.85], 0.43, 0.65);
        wand(trim, [s * 5.3, 8.6, 10.85], [s * 5.67, 6.12, 11.03], 0.66, 0.78);
      }
    }
    gem(trim, 0, face - 1.4, 5.35, 0.78, 3, 0.97);
    if (!pupil) {
      gem(stone, 0, waist, 6, 1.49, 2.06);
      if (kind !== "q") {
        // A tapered guard on the free arm, with a double inlaid star.
        const y = shoulders - 5;
        gem(trim, -8.68, y, 7.38, 5.19, 8.09, 2.39);
        gem(relief, -8.68, y, 7.99, 4.54, 7.1, 2.24);
        gem(trim, -8.68, y, 9.79, 1.25, 5.12, 1.41);
        gem(trim, -8.68, y, 9.79, 3.49, 1.29, 1.39);
        gem(stone, -8.68, y, 10.68, 1.41, 1.78, 0.98);
      }
      // The rear tabard and its inset lozenge read from the home rank.
      const fall = gem(
        relief,
        0,
        (shoulders + 8) / 2,
        -8.04,
        6,
        (shoulders - 6) / 2,
        2.48,
      );
      fall.rotation.x = 0.22;
      gem(trim, 0, waist, -10.15, 2.76, 5.14, 1.09).rotation.x = 0.22;
      gem(stone, 0, waist, -10.67, 1.39, 2.96, 0.87).rotation.x = 0.22;
    }
    if (pupil) {
      // The apprentices carry bound folios.
      cone(relief, 0, 23.09, 0, 5.84, 4.59, 2.7, 8);
      cone(trim, 0, 24.62, 0, 6.22, 6.22, 0.78, 8);
      block(body, 0, 25.54, 0, 11.6, 1.25, 11.6).rotation.y = Math.PI / 4;
      gem(trim, 0, 26.14, 0, 5.4, 0.91, 5.4);
      gem(stone, 0, 26.96, 0, 1.42, 0.62, 1.42);
      wand(trim, [0, 26.89, 0], [7.9, 26.14, 0], 0.36);
      wand(stone, [7.9, 26.14, 0], [7.9, 21, 0], 0.32, 0.82);
      for (const s of [-1, 1]) {
        block(relief, s * 3.25, 12.5, 7.1, 6.9, 6.65, 1).rotation.y = s * 0.26;
        block(trim, s * 3.25, 12.6, 7.7, 6.02, 5.91, 0.67).rotation.y =
          s * 0.26;
        block(ink, s * 3.25, 12.6, 8.08, 5.11, 5, 0.45).rotation.y = s * 0.26;
        gem(stone, s * 3.25, 12.6, 8.42, 1.19, 1.88, 0.58);
      }
      block(trim, 0, 12.5, 8.24, 0.89, 6.7, 1.24);
    } else if (kind === "k") {
      // A bent star hat, forked beard and cross-tipped royal staff.
      cone(body, 0, 35, 0, 11.7, 8.4, 2.6, 18);
      cone(trim, 0, 34, 0, 11.8, 11.8, 0.88, 18);
      wand(body, [0, 35, 0], [-0.3, 45, -1], 7.2, 3.3);
      wand(body, [-0.3, 45, -1], [4.7, 51, -2], 3.55, 0.1);
      cone(trim, 0, 38, -0.3, 6.75, 6.1, 1.9);
      gem(stone, 0, 38, 6.3, 2.1, 3);
      for (const s of [-1, 1]) {
        wand(body, [s * 2.3, 27, 5], [s * 1.61, 18.9, 9.1], 2.56, 0.14);
        wand(trim, [s * 2.65, 26.96, 6.62], [s * 1.61, 19.4, 9.06], 0.54, 0.13);
      }
      cone(relief, 0, 44.07, -0.95, 3.96, 3.7, 1.05, 9);
      cone(trim, 0, 44.8, -0.95, 3.71, 3.69, 0.43, 9);
      gem(trim, 12.4, 6.4, 5, 1.05, 1.44);
      wand(trim, [12.4, 6, 5], [10, 26, 5], 0.78);
      wand(trim, [10, 26, 5], [10, 46, 5], 0.78);
      wand(trim, [6.5, 42.8, 5], [13.5, 42.8, 5], 0.81);
      wand(body, [8, 23, 5], [10, 26, 5], 1.92, 1.42);
      cone(trim, 10, 26.9, 5, 1.62, 1.62, 1.1);
      gem(stone, 10, 37.5, 5, 2.8, 3.3);
      gem(trim, 10, 46.7, 5, 1.7, 2.2);
    } else if (kind === "q") {
      for (const s of [-1, 1]) {
        oval(relief, s * 4.8, 31, -1, 2, 7.5, 4);
        wand(trim, [s * 8, 23, 5], [s * 2, 23, 9], 1.45, 1.05);
      }
      cone(trim, 0, 36, 0, 5.6, 7.8, 3.7);
      for (let i = 0; i < 7; i++) {
        const a = (i * tau) / 7;
        const x = Math.sin(a),
          z = Math.cos(a);
        wand(body, [x * 5, 36, z * 5], [x * 9, 43, z * 9], 2.5, 0);
        gem(trim, x * 9, 43, z * 9, 1.5, 1.9);
      }
      oval(stone, 0, 41, 0, 4, 4.4, 4);
      oval(stone, 0, 24, 9, 3, 3, 3);
    } else {
      // A gold split down the mitre and an open crozier.
      gem(body, 0, 36, 0, 7.2, 10, 5);
      for (const s of [-1, 1]) {
        gem(relief, 0, 36, s * 4.34, 4.31, 5.41, 1.29);
        gem(trim, 0, 36, s * 4.8, 2.57, 4.52, 1.14);
        gem(stone, 0, 36, s * 5.26, 1.29, 2.82, 1.14);
      }
      cone(trim, 0, 32, 0, 6, 6, 1.6);
      for (const s of [-1, 1])
        wand(trim, [s * 5.79, 37.82, 0], [0, 46, 0], 0.54, 0.26);
      gem(stone, 0, 32, 5.7, 1.4, 2);
      gem(trim, 12.4, 6.4, 4, 1.05, 1.44);
      wand(trim, [12.4, 6, 4], [10, 22, 4], 0.78);
      wand(trim, [10, 22, 4], [10, 36, 4], 0.78);
      hoop(trim, 10, 36, 4, 3.4, 0.75);
      wand(body, [8, 20, 5], [10, 22, 4], 1.92, 1.62);
      cone(trim, 10, 23, 4, 1.81, 1.62, 1.1);
      gem(stone, 10, 36, 4, 1.5, 2.2);
    }
  }
  // Warm each carving in its own preparation slot. The first close
  // view must not scan all twelve sets of positions together.
  bake(model, "painted", rigidSphere);
  return (model.children[0] as T.Mesh).geometry;
}

// Stroke lettering is part of the inlay. This also works offscreen with no
// fonts or canvas, and stays sharp when the camera comes in over the rail.
const alphabet: Record<string, string> = {
  A: "080210304248 0545",
  B: "00304143344547380800 0434",
  C: "4130100107183847",
  D: "08002041472808",
  E: "40000848 0434",
  F: "400008 0434",
  G: "41301001071838474424",
  H: "0008 4048 0444",
  1: "022028 0848",
  2: "02004044040848",
  3: "0040444808 0444",
  4: "000444 4048",
  5: "400004444808",
  6: "400008484404",
  7: "004018",
  8: "0008484000 0444",
};
function lectern(enamel: T.Material, floorY: number) {
  const table = new T.Group();
  const { block, cone, oval, gem, wand, hoop, shape } = atelier(table, enamel);
  const glow = atelier(table, new T.MeshBasicMaterial({ vertexColors: true }));
  // Put the tile bevels and thin gold rods between the silhouette and lettering.
  const rods = new T.Group();
  const brass = 0xc28a46,
    gold = 0xf8ca73,
    wood = 0x442835,
    slate = 0x162639,
    lacquer = 0x372839;
  // Every structural element stays within the inscribed 2.43 m radius.
  block(wood, 0, 90, 0, 316, 17, 316);
  block(brass, 0, 86, 0, 321, 4, 321);
  block(slate, 0, 94, 0, 326, 10, 326);
  block(brass, 0, 99, 0, 328, 2, 328);
  block(lacquer, 0, 101.8, 0, 326, 3.6, 326);
  block(gold, 0, 103.45, 0, 322, 0.9, 322);
  block(slate, 0, 103.75, 0, 319, 0.9, 319);
  block(brass, 0, 104, 0, 293, 0.9, 293);
  part(table, chessTiles(side, surface, false), enamel, 0, 0, 0);
  part(rods, chessTiles(side, surface, true), enamel, 0, 0, 0);
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      const x = tablePost * 100 * s,
        z = tablePost * 100 * t;
      // The board and its picking plane sit at 1.05 m. Extend the shoe
      // to the recessed paving without shifting the ranks or the lens.
      const floor = floorY * 100;
      cone(slate, x, (10 + floor) / 2, z, 22, 19, 10 - floor, 8);
      cone(brass, x, 11, z, 19, 15, 3, 8);
      cone(wood, x, 22, z, 14, 8, 20, 8);
      oval(brass, x, 31, z, 11, 6, 11);
      cone(slate, x, 54, z, 8, 13, 44, 8);
      cone(brass, x, 71, z, 14, 14, 3, 8);
      cone(wood, x, 78, z, 14, 22, 10, 8);
      for (let i = 0; i < 8; i++) {
        const a = (i * tau) / 8;
        rods.add(
          wand(
            brass,
            [x + 8 * Math.cos(a), 32, z + 8 * Math.sin(a)],
            [x + 12 * Math.cos(a), 69, z + 12 * Math.sin(a)],
            0.9,
          ),
        );
      }
      wand(brass, [x, 47, z], [x * 0.58, 82, z], 3.6);
      wand(brass, [x, 47, z], [x, 82, z * 0.58], 3.6);
      // Corner lanterns leave the last file and rank unobstructed.
      const lx = 154 * s,
        lz = 154 * t;
      cone(brass, lx, 105, lz, 10, 8, 4, 8);
      cone(slate, lx, 109, lz, 8, 5.8, 5, 8);
      glow.gem(t === 1 ? 0xffdb86 : 0x76f9ef, lx, 118, lz, 5.75, 8);
      for (const h of [-1, 1]) {
        rods.add(
          wand(gold, [lx + h * 5.7, 110, lz], [lx + h * 5.7, 125, lz], 0.72),
        );
        rods.add(
          wand(gold, [lx, 110, lz + h * 5.7], [lx, 125, lz + h * 5.7], 0.72),
        );
      }
      cone(brass, lx, 126, lz, 7, 1.2, 6, 8);
      gem(gold, lx, 130, lz, 1.6, 3);
    }
  // Keep the inscribed border in the tail of the same index buffer.
  // Distant views skip it without changing the playing surface or lights.
  function indexCount(group: T.Group) {
    let count = 0;
    for (const node of group.children)
      if (node instanceof T.Mesh && node.material === enamel)
        count += (node.geometry.index ?? node.geometry.attributes.position)
          .count;
    return count;
  }
  const silhouette = indexCount(table);
  const base = silhouette + indexCount(rods);
  table.add(rods);
  const letters = inlayStrips(),
    trim = inlayStrips(),
    up = new T.Vector3(0, 1, 0);
  for (let i = 0; i < 4; i++) {
    // Local +Z points out from each edge. Orient file and rank glyphs
    // towards the board's two players.
    const along = i % 2 === 0;
    const s = i < 2 ? 1 : -1;
    const edge = (x: number, y: number, z: number): Point =>
      along ? [s * x, y, s * z] : [s * z, y, -s * x];
    const front = along ? new T.Vector3(0, 0, s) : new T.Vector3(s, 0, 0);
    const glyphs = ["ABCDEFGH", "12345678", "HGFEDCBA", "87654321"][i];
    for (let j = 0; j < 8; j++) {
      const x = (j - 3.5) * 36;
      for (const line of alphabet[glyphs[j]].split(" ")) {
        const at = (n: number) =>
          edge(
            x + (Number(line[n]) - 2) * 1.26,
            104.25,
            153 + Number(line[n + 1]) - 4,
          );
        for (let n = 0; n < line.length - 2; n += 2)
          letters.line(at(n), at(n + 2), up, 0.49);
      }
      gem(brass, ...edge(x, 93, 163), 4, 4, 4);
      for (const k of [-1, 1]) {
        trim.line(edge(x, 93, 163), edge(x + 18 * k, 96.8, 163), front, 0.77);
        trim.line(edge(x, 93, 163), edge(x + 18 * k, 89.4, 163), front, 0.77);
      }
    }
    hoop(gold, ...edge(0, 90, 163), 10, 1.25).rotation.y = along
      ? 0
      : Math.PI / 2;
    gem(gold, ...edge(0, 90, 163), 5, 15, 5);
    glow.gem(0x72ece0, ...edge(0, 90, 166), 3, 6, 3);
  }
  shape(letters.finish(), gold, 0, 0, 0);
  shape(trim.finish(), brass, 0, 0, 0);
  bake(table, "painted", rigidSphere);
  const frame = table.children.find(
    (o) => o instanceof T.Mesh && o.material === enamel,
  ) as T.Mesh;
  frame.geometry.userData.shadowCount = silhouette;
  return {
    table,
    frame,
    detail(close: boolean, far = false) {
      frame.geometry.setDrawRange(
        0,
        close ? Infinity : far ? silhouette : base,
      );
    },
  };
}

function indicators() {
  const paint = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    toneMapped: false,
  });
  const corners: number[] = [];
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      for (const [x, z] of [
        [16.8, 16.8],
        [5, 16.8],
        [14.5, 14.5],
        [16.8, 16.8],
        [14.5, 14.5],
        [16.8, 5],
      ]) {
        corners.push(x * s * 0.01, 0, z * t * 0.01);
      }
    }
  const frame = new T.BufferGeometry();
  frame.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  const outline = new T.InstancedMesh(frame, paint, 64);
  const dot = new T.InstancedMesh(
    new T.RingGeometry(0.026, 0.055, 8).rotateX(-Math.PI / 2),
    paint,
    64,
  );
  dot.count = outline.count = 0;
  const matrix = new T.Matrix4(),
    point = new T.Vector3(),
    tint = new T.Color();
  function stamp(mesh: T.InstancedMesh, square: string, color: number) {
    squareCenter(square, point).y += 0.002;
    matrix.makeTranslation(point);
    mesh.setMatrixAt(mesh.count, matrix);
    mesh.setColorAt(mesh.count++, tint.setHex(color));
  }
  function highlight(
    selected: string | null,
    targets: string[],
    last: string[],
    check?: string,
  ) {
    const marks = new Map<string, number>();
    dot.count = outline.count = 0;
    for (const key of last) marks.set(key, 0xb8abff);
    for (const key of new Set(targets)) {
      marks.set(key, 0x26f5bc);
      stamp(dot, key, 0x13c6af);
    }
    if (selected) marks.set(selected, 0xffc220);
    if (check) marks.set(check, 0xff193e);
    for (const [key, color] of marks) stamp(outline, key, color);
    for (const mesh of [dot, outline]) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.boundingSphere = null;
    }
  }
  highlight(null, [], []);
  return { dot, outline, highlight };
}

// A hidden Group still recomputes all of its children's world matrices.
// While the distant silhouettes stand in, keep the carved set reachable
// for preparation and disposal, but skip that entire transform traversal.
class CarvedSet extends T.Group {
  override updateMatrixWorld(force?: boolean) {
    if (this.visible) super.updateMatrixWorld(force);
  }
}

export function wizardChess(walking = false, floorY = 0) {
  const root = new T.Group();
  const enamel = carvedStone();
  const shade = boardShade();
  const { dot, outline, highlight } = indicators();
  const board = lectern(shade.material, floorY);
  root.add(board.table, dot, outline);
  const pieces: T.Group[] = [];
  const cells = new Map<string, T.Group>();
  const models = new Map<string, T.BufferGeometry>();
  // Choose detail from the lens, including overhead views. Miniatures are
  // resolved one rank and colour at a time near the table or on approach.
  const { figures, place, profileDetail } = paradePieces();
  let far = false,
    skyline = false;
  figures.visible = walking;
  group(root).add(figures);
  // Board, legal-square markers and the distant set move only through
  // their parent or instance buffers. Live pieces have their own pivots.
  for (const child of root.children) child.traverse(fixLocal);
  const carved = new CarvedSet();
  carved.visible = !walking;
  root.add(carved);
  board.detail(!walking);

  function fit(piece: T.Group, geo: T.BufferGeometry) {
    const mesh =
      (piece.children[0] as T.Mesh | undefined) ??
      part(piece, geo, enamel, 0, 0, 0);
    mesh.geometry = geo;
    mesh.userData = piece.userData;
  }
  function resolve(code: string) {
    let geometry = models.get(code);
    if (!geometry) {
      const twin = models.get(
        code === code.toLowerCase() ? code.toUpperCase() : code.toLowerCase(),
      );
      geometry = twin ? counterpart(twin) : miniature(code, enamel);
      models.set(code, geometry);
    }
    return geometry;
  }
  function prepare() {
    for (const piece of pieces) {
      if (piece.children.length) continue;
      const code = piece.userData.piece;
      const geo = resolve(code);
      // Every cached shape stays under the root for disposal, even if a
      // visitor turns away in the middle of the approach.
      for (const p of pieces) if (p.userData.piece === code) fit(p, geo);
      return false;
    }
    return true;
  }
  function detail(distance: number) {
    const distant = distance > (figures.visible ? 8 : 10);
    const aerial = distance > (far ? 23 : 28);
    const tiny = distance > (skyline ? 49 : 57);
    if (distant === figures.visible && aerial === far && tiny === skyline)
      return;
    far = aerial;
    skyline = tiny;
    profileDetail(far, skyline);
    board.detail(!distant, far);
    if (distant === figures.visible) return;
    figures.visible = distant;
    carved.visible = !distant;
    if (distant) place(pieces);
    else
      for (const p of pieces) {
        if (!p.children.length) fit(p, resolve(p.userData.piece));
        p.visible = true;
      }
  }
  function evict() {
    if (!figures.visible || !models.size) return;
    for (const piece of pieces) piece.clear();
    for (const geometry of models.values()) geometry.dispose();
    models.clear();
    enamel.dispose();
  }
  let enPassant = "-";
  function setPosition(fen: string) {
    const [placement, , , ep] = fen.split(/\s+/);
    enPassant = ep ?? "-";
    const used = new Set<string>();
    cells.clear();
    let index = 0;
    placement.split("/").forEach((rank, i) => {
      let file = 0;
      for (const code of rank) {
        if (/[1-8]/.test(code)) {
          file += Number(code);
          continue;
        }
        const square = String.fromCharCode(97 + file++) + (8 - i);
        used.add(code);
        let piece = pieces[index++];
        if (!piece) {
          piece = group(carved);
          pieces.push(piece);
        }
        piece.userData = { square, piece: code };
        const geometry = figures.visible ? models.get(code) : resolve(code);
        if (geometry) fit(piece, geometry);
        else piece.clear();
        piece.rotation.y = code === code.toLowerCase() ? 0 : Math.PI;
        squareCenter(square, piece.position);
        piece.visible = true;
        piece.scale.setScalar(1);
        cells.set(square, piece);
      }
    });
    while (pieces.length > index) carved.remove(pieces.pop()!);
    shade.update(pieces);
    if (figures.visible) place(pieces);
    // Keep all live geometries reachable by disposeScene(root).
    for (const [symbol, geo] of models)
      if (!used.has(symbol)) {
        geo.dispose();
        models.delete(symbol);
      }
  }

  const dest = new T.Vector3();
  function move(from: string, to: string, t: number) {
    const actor = cells.get(from);
    if (!actor) return;
    const type = actor.userData.piece.toLowerCase();
    const castle =
      type === "k" && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2;
    const victim = cells.get(
      type === "p" && to === enPassant ? to[0] + from[1] : to,
    );
    const progress = T.MathUtils.smoothstep(t, 0, 1);
    squareCenter(from, actor.position).lerp(squareCenter(to, dest), progress);
    if (t > 0 && t < 1)
      actor.position.y +=
        Math.sin(Math.PI * progress) * (type === "n" || castle ? 0.52 : 0.21);
    if (victim && victim !== actor) {
      const scale = 1 - T.MathUtils.smoothstep(t, 0.18, 0.76);
      victim.visible = scale > 0;
      victim.scale.setScalar(scale);
    }
    if (castle) {
      const right = to[0] === "g";
      const rookFrom = (right ? "h" : "a") + from[1];
      const rook = cells.get(rookFrom);
      if (rook)
        squareCenter(rookFrom, rook.position).lerp(
          squareCenter((right ? "f" : "d") + from[1], dest),
          T.MathUtils.smoothstep(t, 0.12, 0.84),
        );
    }
    shade.update(pieces);
  }
  setPosition(opening);
  return {
    root,
    caster: board.frame,
    figures,
    pieces,
    setPosition,
    move,
    highlight,
    detail,
    prepare,
    evict,
    shade,
  };
}
