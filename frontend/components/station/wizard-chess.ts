import * as T from "three";
import { bake, group, part } from "./parts";

const side = 0.36;
const surface = 1.05;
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
    geometry.scale(0.01, 0.01, 0.01);
    return part(parent, geometry, material, x * 0.01, y * 0.01, z * 0.01);
  }
  const block = (
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => shape(new T.BoxGeometry(w, h, d), c, x, y, z);
  const cone = (
    c: number,
    x: number,
    y: number,
    z: number,
    bottom: number,
    top: number,
    h: number,
    n = 12,
  ) => shape(new T.CylinderGeometry(top, bottom, h, n), c, x, y, z);
  function oval(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const m = shape(new T.SphereGeometry(1, 10, 7), c, x, y, z);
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
    const m = shape(new T.OctahedronGeometry(), c, x, y, z);
    m.scale.set(w, h, d);
    return m;
  }
  function wand(c: number, a: Point, b: Point, radius: number, tip = radius) {
    const dir = new T.Vector3(...b).sub(new T.Vector3(...a));
    const rod = cone(
      c,
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      radius,
      tip,
      dir.length(),
      7,
    );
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
  ) => shape(new T.TorusGeometry(r, t, 5, 18), c, x, y, z);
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
  return { block, cone, oval, gem, wand, hoop, turned };
}
type Point2 = [number, number];

function miniature(code: string, enamel: T.Material) {
  const model = new T.Group();
  const { block, cone, oval, gem, wand, hoop, turned } = atelier(model, enamel);
  const kind = code.toLowerCase();
  const light = code !== kind;
  const body = light ? 0xfff0cb : 0x203751;
  const relief = light ? 0xc79354 : 0x415375;
  const trim = light ? 0xffcb56 : 0xcd804f;
  const stone = light ? 0xed6726 : 0x46ebdd;
  const ink = 0x131626;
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
    gem(stone, 0, 31, 0, 4, 5);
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
      wand(relief, [s * 5.5, 23, 4], [s * 7, 10, 4], 0.65);
      gem(stone, s * 5.6, 23, 4, 1.8, 2.4);
      oval(ink, s * 2.1, 25, 16.5, 1, 1, 0.55);
    }
    wand(trim, [-4.4, 28.5, 12], [4.4, 28.5, 12], 0.8);
    for (const s of [-1, 1]) {
      gem(trim, s * 7.4, 15, 0, 1.9, 7, 5.5);
      gem(body, s * 7.98, 15, 0, 1.7, 5.8, 4.2);
      gem(stone, s * 8.88, 15, 0, 1.2, 3, 2);
    }
  } else {
    const shoulders = pupil ? 15 : kind === "b" ? 23 : 26;
    const face = shoulders + 5;
    const waist = shoulders * 0.72;
    turned(body, [
      [0, 6],
      [foot - 2, 6],
      [foot - 2.5, 8],
      [5, waist],
      [7.4, shoulders],
      [0, shoulders + 2],
    ]);
    if (!pupil) {
      const folds = kind === "q" ? 12 : 7;
      for (let i = 0; i < folds; i++) {
        const t = (i * tau) / folds;
        wand(
          i % 2 ? relief : trim,
          [10.9 * Math.sin(t), 7, 10.9 * Math.cos(t)],
          [4.7 * Math.sin(t), waist, 4.7 * Math.cos(t)],
          0.84,
          0.29,
        );
      }
      cone(trim, 0, waist, 0, 5.8, 5.6, 1.6);
      gem(stone, 0, waist, 5.6, 1.55, 2);
      oval(relief, 0, shoulders - 5, -4, 7.2, 9, 3.6).rotation.x = 0.15;
    }
    cone(trim, 0, shoulders, 0, 8, 7, 2.3);
    oval(body, 0, face, 0, 5.55, 6.2, 5.2);
    for (const s of [-1, 1]) {
      oval(ink, s * 2.2, face + 0.45, 4.6, 0.72, 1.1, 0.62);
      wand(
        body,
        [s * 6, shoulders, 0],
        [s * (pupil ? 6.6 : 8), shoulders - 3, 5],
        2.1,
        2.55,
      );
    }
    if (pupil) {
      // Apprentice with an open grimoire and a tasselled square cap.
      cone(relief, 0, 23.5, 0, 5.95, 5.2, 3.1);
      cone(trim, 0, 22, 0, 6.1, 6.1, 0.8);
      block(trim, 0, 20, 5.2, 0.9, 4, 1.1);
      block(body, 0, 25.5, 0, 11.6, 1.5, 11.6).rotation.y = Math.PI / 4;
      wand(trim, [0, 26.5, 0], [8, 26.5, 0], 0.48);
      wand(stone, [8, 26.5, 0], [8, 21, 0], 0.4, 0.9);
      for (const s of [-1, 1]) {
        block(ink, s * 3.25, 12.5, 7.1, 6.9, 6.4, 1).rotation.y = s * 0.26;
        block(trim, s * 3.25, 12.6, 7.7, 5.8, 5.6, 0.7).rotation.y = s * 0.26;
      }
    } else if (kind === "k") {
      // A bent star hat, forked beard and cross-tipped royal staff.
      cone(body, 0, 35, 0, 11.7, 8.4, 2.6, 18);
      cone(trim, 0, 34, 0, 11.8, 11.8, 0.88, 18);
      wand(body, [0, 35, 0], [-0.3, 45, -1], 7.2, 3.3);
      wand(body, [-0.3, 45, -1], [4.7, 51, -2], 3.55, 0.1);
      cone(trim, 0, 38, -0.3, 6.75, 6.1, 1.9);
      gem(stone, 0, 38, 6.3, 2.1, 3);
      for (const s of [-1, 1])
        wand(body, [s * 2.3, 29, 4], [s, 18, 8], 3.25, 0.1);
      wand(trim, [10, 6, 5], [10, 46, 5], 0.78);
      wand(trim, [6.5, 42.8, 5], [13.5, 42.8, 5], 0.81);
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
      cone(trim, 0, 32, 0, 6, 6, 1.6);
      wand(trim, [-2, 34, 3.7], [1, 38, 3.9], 0.77);
      wand(trim, [1, 38, 3.9], [3.1, 42, 1.3], 0.72);
      gem(stone, 0, 32, 5.7, 1.4, 2);
      wand(trim, [10, 6, 4], [10, 36, 4], 0.78);
      hoop(trim, 10, 36, 4, 3.4, 0.75);
      gem(stone, 10, 36, 4, 1.5, 2.2);
    }
  }
  bake(model, "painted");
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
function lectern(enamel: T.Material) {
  const table = new T.Group();
  const { block, cone, oval, gem, wand, hoop } = atelier(table, enamel);
  const glow = atelier(table, new T.MeshBasicMaterial({ vertexColors: true }));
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
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      const x = (i - 3.5) * 36,
        z = (j - 3.5) * 36;
      // a1 and h8 are dark.
      block(
        (i + j) % 2 === 0 ? 0xe2c79b : 0x24545a,
        x,
        104.56,
        z,
        35.76,
        0.88,
        35.76,
      );
    }
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      const x = 127 * s,
        z = 127 * t;
      cone(slate, x, 5, z, 22, 19, 10, 8);
      cone(brass, x, 11, z, 19, 15, 3, 8);
      cone(wood, x, 22, z, 14, 8, 20, 8);
      oval(brass, x, 31, z, 11, 6, 11);
      cone(slate, x, 54, z, 8, 13, 44, 8);
      cone(brass, x, 71, z, 14, 14, 3, 8);
      cone(wood, x, 78, z, 14, 22, 10, 8);
      for (let i = 0; i < 8; i++) {
        const a = (i * tau) / 8;
        wand(
          brass,
          [x + 8 * Math.cos(a), 32, z + 8 * Math.sin(a)],
          [x + 12 * Math.cos(a), 69, z + 12 * Math.sin(a)],
          0.9,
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
        wand(gold, [lx + h * 5.7, 110, lz], [lx + h * 5.7, 125, lz], 0.72);
        wand(gold, [lx, 110, lz + h * 5.7], [lx, 125, lz + h * 5.7], 0.72);
      }
      cone(brass, lx, 126, lz, 7, 1.2, 6, 8);
      gem(gold, lx, 130, lz, 1.6, 3);
    }
  for (let i = 0; i < 4; i++) {
    // Local +Z points out from each edge. Orient file and rank glyphs
    // towards the board's two players.
    const along = i % 2 === 0;
    const s = i < 2 ? 1 : -1;
    const edge = (x: number, y: number, z: number): Point =>
      along ? [s * x, y, s * z] : [s * z, y, -s * x];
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
          wand(gold, at(n), at(n + 2), 0.49);
      }
      gem(brass, ...edge(x, 93, 163), 4, 4, 4);
      for (const k of [-1, 1]) {
        wand(brass, edge(x, 93, 163), edge(x + 18 * k, 96.8, 163), 0.77);
        wand(brass, edge(x, 93, 163), edge(x + 18 * k, 89.4, 163), 0.77);
      }
    }
    hoop(gold, ...edge(0, 90, 163), 10, 1.25).rotation.y = along
      ? 0
      : Math.PI / 2;
    gem(gold, ...edge(0, 90, 163), 5, 15, 5);
    glow.gem(0x72ece0, ...edge(0, 90, 166), 3, 6, 3);
  }
  bake(table, "painted");
  return table;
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

export function wizardChess() {
  const root = new T.Group();
  const enamel = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.53,
    metalness: 0.19,
  });
  const { dot, outline, highlight } = indicators();
  root.add(lectern(enamel), dot, outline);
  const pieces: T.Group[] = [];
  const cells = new Map<string, T.Group>();
  const models = new Map<string, T.BufferGeometry>();
  // A single silhouette batch replaces all the figures at walking distance.
  // Its transforms only change on crossing the threshold or restoring a game.
  const silhouettes = new T.InstancedMesh(
    new T.LatheGeometry(
      [
        [0, 0],
        [0.13, 0],
        [0.13, 0.12],
        [0.065, 0.56],
        [0.096, 0.71],
        [0.07, 0.93],
        [0, 1],
      ].map(([x, y]) => new T.Vector2(x, y)),
      7,
    ),
    new T.MeshStandardMaterial({ roughness: 0.64 }),
    32,
  );
  silhouettes.visible = false;
  group(root).add(silhouettes);
  const matrix = new T.Matrix4(),
    color = new T.Color();
  function rebuildSilhouettes() {
    silhouettes.count = pieces.length;
    pieces.forEach((piece, i) => {
      const code = piece.userData.piece;
      const geo = (piece.children[0] as T.Mesh).geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const scale = code.toLowerCase() === "p" ? 0.8 : 1;
      matrix
        .makeScale(scale, geo.boundingBox!.max.y, scale)
        .setPosition(piece.position);
      silhouettes.setMatrixAt(i, matrix);
      silhouettes.setColorAt(
        i,
        color.setHex(code === code.toLowerCase() ? 0x24344b : 0xffe4aa),
      );
      piece.visible = false;
    });
    silhouettes.boundingSphere = null;
    silhouettes.instanceMatrix.needsUpdate = true;
    if (silhouettes.instanceColor) silhouettes.instanceColor.needsUpdate = true;
  }
  function detail(distance: number) {
    const distant = distance > (silhouettes.visible ? 8 : 10);
    if (distant === silhouettes.visible) return;
    silhouettes.visible = distant;
    if (distant) rebuildSilhouettes();
    else for (const p of pieces) p.visible = true;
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
        let geometry = models.get(code);
        if (!geometry) {
          geometry = miniature(code, enamel);
          models.set(code, geometry);
        }
        used.add(code);
        let piece = pieces[index++];
        if (!piece) {
          piece = group(root);
          pieces.push(piece);
          part(piece, geometry, enamel, 0, 0, 0);
        }
        const mesh = piece.children[0] as T.Mesh;
        mesh.geometry = geometry;
        piece.userData = mesh.userData = { square, piece: code };
        piece.rotation.y = code === code.toLowerCase() ? 0 : Math.PI;
        squareCenter(square, piece.position);
        piece.visible = true;
        piece.scale.setScalar(1);
        cells.set(square, piece);
      }
    });
    while (pieces.length > index) root.remove(pieces.pop()!);
    if (silhouettes.visible) rebuildSilhouettes();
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
  }
  setPosition(opening);
  return { root, pieces, setPosition, move, highlight, detail };
}
