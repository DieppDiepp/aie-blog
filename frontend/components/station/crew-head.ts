import * as T from "three";
import { atlasOptions } from "./paint-paper";
import { crewProfiles } from "./crew-profiles";
import { mapPanel, panelIndex } from "./crew-sheet";
import { faceSurface, paintFace, type FaceColors } from "./portrait-face";

// The seven people share one head, one draw and one atlas. Each 256 px tile
// reserves its top 32 px for five swatches sampled by the sculpted hair.
type Style = FaceColors & { hair: string[]; short: boolean };
const honey = ["#a4534b", "#dd8963", "#f3ad77", "#e99b6d", "#f4ad7a"];
const umber = ["#6e383d", "#a2584b", "#bd7358", "#b6664d", "#d58364"];
const peach = ["#e08a81", "#ffccae", "#ffe2c7", "#ffccac", "#ffddbf"];
const amber = ["#371834", "#8c4327", "#ed932f", "#ffe699"];
const jade = ["#102039", "#0b4857", "#26a29b", "#a3ffe1"];
const lilac = ["#241845", "#47377e", "#8b73cd", "#e5ceff"];
const cocoa = ["#211522", "#402736", "#603743", "#92555a", "#f1a586"];
const midnight = ["#10132a", "#211e36", "#38304a", "#524866", "#9890bd"];
const frost = ["#66557c", "#998eb5", "#c4bcd9", "#e6ddf3", "#fff6e9"];
const chestnut = ["#38152c", "#6f2434", "#933738", "#c95634", "#ffa468"];
function style(
  skin: string[],
  iris: string[],
  hair: string[],
  short = false,
): Style {
  return {
    skin,
    iris,
    hair,
    short,
    brow: hair[1],
    lip: skin === umber ? "#622338" : "#943e40",
  };
}
const looks = [
  style(honey, jade, cocoa),
  style(umber, amber, midnight, true),
  style(peach, lilac, frost),
  style(peach, amber, cocoa),
  style(umber, jade, midnight, true),
  style(honey, lilac, midnight, true),
  style(peach, jade, chestnut),
];

function portraitSheet() {
  if (typeof document === "undefined") return null;
  const paper = document.createElement("canvas");
  paper.width = 1024;
  paper.height = 512;
  const ctx = paper.getContext("2d", atlasOptions)!;
  looks.forEach((item, i) => {
    ctx.save();
    ctx.translate(256 * (i % 4), 256 * Math.floor(i / 4));
    for (let j = 0; j < 5; j++) {
      ctx.fillStyle = item.hair[j];
      ctx.fillRect(j * 51, 0, 52, 32);
    }
    ctx.translate(0, 32);
    ctx.scale(0.5, 224 / 512);
    paintFace(ctx, item.short ? "male" : "female", "calm", item);
    if (i === 0 || i === 1) {
      ctx.fillStyle = i === 0 ? "#963a38a1" : "#692736b0";
      for (const side of [-1, 1]) {
        for (const [x, y, r] of [
          [68, 350, 3.5],
          [89, 340, 2.3],
          [103, 359, 3],
          [53, 341, 1.7],
        ]) {
          ctx.beginPath();
          ctx.arc(256 + side * x, y + side * 2, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  });
  const texture = new T.CanvasTexture(paper);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

type Point = [number, number, number];
function headShape(distant: boolean) {
  const skin = faceSurface("female", distant ? "distant" : true);
  const pos = Array.from(skin.attributes.position.array),
    indices = Array.from(skin.index!.array);
  const uv: number[] = [],
    colors: number[] = [];
  const coords = skin.attributes.uv;
  for (let i = 0; i < coords.count; i++) {
    uv.push(
      (5 + coords.getX(i) * 246) / 1024,
      (6 + coords.getY(i) * 212) / 512,
    );
    const shade = skin.attributes.color.getX(i);
    colors.push(shade * 255, shade ** 1.6 * 255, shade ** 1.85 * 255);
  }
  skin.dispose();
  function hair(x: number, y: number, z: number, tint: number) {
    const id = pos.length / 3;
    pos.push(x * 0.001, y * 0.001, z * 0.001);
    uv.push((25 + 51 * tint) / 1024, 240 / 512);
    colors.push(255, 255, 255);
    return id;
  }
  // An unbroken crown wraps round to the nape. Raise the front hairline
  // for the temples so the painted eyelids remain clear in profile.
  const sides = distant ? 8 : 16;
  for (const [j, [r, y]] of [
    [0, 343],
    [0.7, 320],
    [1, 245],
    [1, 150],
    [0.82, 55],
  ].entries()) {
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides;
      const front = T.MathUtils.smoothstep(Math.cos(a), 0.05, 0.92);
      const k = hair(
        Math.sin(a) * 154 * r,
        y + front * [0, 0, 8, 70, 154][j],
        Math.cos(a) * 158 * r - 15,
        j === 0 ? 2 : j === 4 ? 0 : 1,
      );
      if (j) {
        const n = i === sides - 1 ? k + 1 - sides : k + 1;
        // The crown starts at a pole. Its first two vertices coincide.
        if (j > 1) indices.push(k - sides, n - sides, k);
        indices.push(k, n - sides, n);
      }
    }
  }
  // Parted locks with a narrow ridge. A second strip of highlights breaks
  // up the silhouette in the sun, without alpha blended planes.
  function lock(
    start: Point,
    bend: Point,
    end: Point,
    width: number,
    angle: number,
    light: number,
  ) {
    const dx = Math.cos(angle),
      dz = -Math.sin(angle);
    for (const [j, t] of [0, 0.38, 0.53, 0.72, 1].entries()) {
      if (distant && (j === 1 || j === 3)) continue;
      const q = 1 - t;
      const at = (axis: number) =>
        q * q * start[axis] + 2 * q * t * bend[axis] + t * t * end[axis];
      const x = at(0),
        y = at(1),
        z = at(2);
      const span = width * [0.18, 0.97, 1, 0.72, 0.018][j];
      const first = hair(x - dx * span, y, z - dz * span, j === 2 ? 2 : 1);
      hair(
        x - dz * span * 0.51,
        y + 2,
        z + dx * span * 0.51,
        j === 2 ? light : j === 1 ? 3 : 2,
      );
      hair(x + dx * span, y - 3, z + dz * span, j === 2 ? 2 : 0);
      if (j)
        for (let i = first; i < first + 2; i++)
          indices.push(i - 3, i - 2, i, i, i - 2, i + 1);
    }
  }
  const fringe = pos.length / 3;
  lock([-22, 338, 8], [-14, 327, 162], [-118, 171, 91], 50, -0.57, 3);
  lock([-30, 342, 6], [-54, 309, 174], [-64, 188, 134], 33, -0.26, 4);
  lock([-20, 334, 42], [13, 322, 163], [28, 161, 150], 32, 0.04, 3);
  lock([-33, 339, 4], [55, 347, 166], [97, 178, 124], 40, 0.39, 4);
  lock([-39, 323, 63], [-23, 253, 174], [-41, 197, 148], 17, -0.07, 3);
  lock([6, 324, 73], [86, 301, 170], [75, 163, 138], 16, 0.37, 4);
  for (const s of [-1, 1]) {
    lock(
      [-18, 337, 13],
      [169 * s, 330, 86],
      [140 * s, 134, 80],
      49,
      s * 1.02,
      3,
    );
    lock(
      [79 * s, 268, 74],
      [164 * s, 169, 107],
      [106 * s, 57, 98],
      32,
      s * 0.92,
      3,
    );
    lock(
      [-6, 335, -5],
      [180 * s, 349, -22],
      [154 * s, 112, -55],
      43,
      s * 1.62,
      3,
    );
    lock(
      [-9, 325, -64],
      [174 * s, 305, -142],
      [80 * s, 39, -111],
      56,
      s * 2.3,
      2,
    );
  }
  for (const s of [-1, 1]) {
    lock(
      [s * 133, 225, 37],
      [s * 191, 153, 41],
      [s * 164, 41, 47],
      31,
      s * 1.08,
      3,
    );
    lock(
      [s * 91, 244, 99],
      [s * 164, 149, 127],
      [s * 144, 48, 98],
      17,
      s * 0.76,
      4,
    );
  }
  const geo = new T.BufferGeometry();
  // A shared base keeps the neck and face fixed. Only the ribbon vertices
  // move with the cut, so the lenses and earrings keep their alignment.
  const flow = new Uint8Array(pos.length / 3);
  flow.fill(1, fringe);
  geo.setAttribute("lockWeight", new T.Uint8BufferAttribute(flow, 1));
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Uint8BufferAttribute(colors, 3, true));
  geo.setAttribute(
    "uv",
    new T.Uint16BufferAttribute(
      uv.map((x) => Math.round(x * 65535)),
      2,
      true,
    ),
  );
  geo.setIndex(indices);
  return geo;
}

export function crewHeads(count: number) {
  const { geometry, distance } = crewProfiles(
    headShape(false),
    headShape(true),
  );
  const assign = panelIndex(geometry, count);
  const style = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  geometry.setAttribute("haircut", style);
  const material = new T.MeshBasicMaterial({
    map: portraitSheet(),
    vertexColors: true,
    side: T.DoubleSide,
    toneMapped: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute vec4 haircut; attribute float lockWeight;\n" +
      mapPanel(shader.vertexShader).replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        if(lockWeight>0.5){
          float edge = smoothstep(.09,.14,abs(position.x));
          float low = 1.-smoothstep(.025,.22,position.y);
          float bang = smoothstep(.08,.15,position.z)*(1.-edge);
          transformed.x = position.x * haircut.x;
          transformed.x += haircut.z*bang*(1.-smoothstep(.17,.36,position.y));
          transformed.y += haircut.w*bang;
          transformed.y -= haircut.y*low*mix(.17,1.,edge);
          transformed.x += sign(transformed.x)*low*haircut.y*(.17+position.z);
          transformed.z += haircut.y*low*edge*.18;
        }
      `,
      );
  };
  // Mirror, side length, fringe sweep and lift, in local metres.
  const cuts = [
    [1, 0.044, -0.036, 0.016],
    [-1, -0.025, 0.015, 0.031],
    [-1, 0.209, 0.021, 0.004],
    [1, 0.071, 0.038, 0.023],
    [-1, -0.03, -0.055, 0.046],
    [1, -0.018, -0.045, 0.044],
    [1, 0.093, 0.007, 0.01],
  ];
  function select(slot: number, person: number) {
    const tile = person % looks.length;
    assign(slot, tile);
    style.set(cuts[tile], slot * 4);
  }
  return { geometry, material, select, distance };
}
