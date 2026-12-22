import * as T from "three";
import { atlasOptions } from "./paint-paper";
import { crewProfiles } from "./crew-profiles";
import { mapPanel, panelIndex } from "./crew-sheet";
import { faceSurface, paintFace, type FaceColors } from "./portrait-face";

// The seven people share one head, one draw and one atlas. Each 256 px tile
// reserves its top 32 px for the colour ramp sampled by sculpted hair.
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
  const face = (item: Style, i: number, smile: boolean) => {
    ctx.translate(0, 32);
    ctx.scale(0.5, 224 / 512);
    paintFace(ctx, item.short ? "male" : "female", smile ? "smile" : "calm", item);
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
  };
  looks.forEach((item, i) => {
    ctx.save();
    ctx.translate(256 * (i % 4), 256 * Math.floor(i / 4));
    // An interpolated UV crosses every shade between the roots and
    // the specular ridge. Keep the colour continuous across the lock.
    const gloss = ctx.createLinearGradient(25, 0, 229, 0);
    item.hair.forEach((tone, k) => gloss.addColorStop(k / 4, tone));
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, 256, 32);
    face(item, i, false);
    ctx.restore();
    if (i < 3) {
      // Three 128 px expressions in the unused eighth tile. Only the
      // face changes during a greeting, never the hair above it.
      ctx.save();
      ctx.translate(768 + (i % 2) * 128, 256 + Math.floor(i / 2) * 128);
      ctx.scale(0.5, 0.5);
      face(item, i, true);
      ctx.restore();
    }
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
    [0.666, 314],
    [1.012, 239],
    [0.966, 138],
    [0.736, 64],
  ].entries()) {
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides;
      const front = T.MathUtils.smoothstep(Math.cos(a), 0.05, 0.92);
      const neck =
        j === 4 ? (1 - front) * (9 * Math.cos(5 * a) + 3 * Math.sin(3 * a)) : 0;
      const k = hair(
        Math.sin(a) * 154 * r,
        y + front * [0, 0, 14, 82, 145][j] + neck,
        Math.cos(a) * 158 * r - 15,
        [1.65, 2.23, 1.68, 0.98, 0.26][j],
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
      if (j === 4) {
        // Both halves converge at the tip. Use the two triangles saved
        // on every strand for locks that sweep around the nape.
        const tip = hair(x, y, z, 0.46);
        indices.push(tip - 3, tip - 2, tip, tip - 2, tip - 1, tip);
        continue;
      }
      const span = width * [0.18, 0.985, 1, 0.66][j];
      const first = hair(x - dx * span, y, z - dz * span, j === 2 ? 1.81 : 0.86);
      hair(
        x - dz * span * 0.51,
        y + 2,
        z + dx * span * 0.51,
        j === 2 ? light : j === 1 ? 2.76 : 1.96,
      );
      hair(x + dx * span, y - 3, z + dz * span, j === 2 ? 1.4 : 0.44);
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
      [-10 * s, 337, -40],
      [93 * s, 241, -234],
      [23 * s, 47 + s * 8, -123],
      69,
      s * 2.86,
      2.78,
    );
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
      [181 * s, 294, -175],
      [68 * s, 44, -112],
      61,
      s * 2.3,
      2.75,
    );
  }
  for (const s of [-1, 1]) {
    lock(
      [s * 133, 225, 37],
      [s * 185, 153, 41],
      [s * 149, 36, 56],
      31,
      s * 1.08,
      3,
    );
    lock(
      [s * 91, 244, 99],
      [s * 169, 149, 124],
      [s * 127, 51, 100],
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
  // Address the face by its original atlas column, independent of
  // visibility compaction. Keep the same single texture fetch.
  const smile = new T.Vector3();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.crewSmile = { value: smile };
    shader.vertexShader =
      "attribute vec4 haircut; attribute float lockWeight; uniform vec3 crewSmile;\n" +
      mapPanel(
        shader.vertexShader,
        `
        if(panel.y==.5 && panel.x<.75 && vMapUv.y<.44 &&
           (panel.x==0. ? crewSmile.x : (panel.x==.25 ? crewSmile.y : crewSmile.z))>.5) {
          vec2 corner = vec2(panel.x==.25 ? .875 : .75, panel.x==.5 ? 0. : .25);
          vMapUv = corner + .5 * vMapUv;
        } else vMapUv += panel;
        `,
      ).replace(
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
  return { geometry, material, select, distance, smile };
}
