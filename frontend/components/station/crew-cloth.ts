import * as T from "three";
import { mapPanel, panelIndex } from "./crew-sheet";

// The seam of every lathed panel runs down the back. Across the front,
// 64..192 spans shoulder to shoulder, 128 is the centre button line.
const ink = "#18253d",
  shadow = "#121b32",
  gold = "#ffbd55",
  light = "#ffe7ac",
  white = "#fff6dd";
const dyes = [
  ["#0c5360", "#22a697", "#8cf3d9"],
  ["#733624", "#f37628", "#ffbc4f"],
  ["#422857", "#783e81", "#cfb4ff"],
  ["#182741", "#345874", "#90c9ce"],
];

function paintPanel(
  ctx: CanvasRenderingContext2D,
  id: number,
  sleeve: boolean,
) {
  const [deep, dye, trim] = dyes[id];
  function shape(color: string, path: string) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  function line(color: string, w: number, path: string) {
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke(new Path2D(path));
  }
  function stud(x: number, y: number, r: number) {
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.52, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = light;
    ctx.fillRect(x - r * 0.25, y - r * 0.66, r * 0.5, r * 0.55);
  }
  function stripe(color: string, y: number, h: number) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, 256, h);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 256, 256);
  ctx.clip();
  const canvas = ctx.createLinearGradient(0, 18, 0, 230);
  canvas.addColorStop(0, white);
  canvas.addColorStop(0.42, "#fff9ed");
  canvas.addColorStop(0.96, "#cabfb4");
  ctx.fillStyle = canvas;
  ctx.fillRect(0, 0, 256, 256);
  if (sleeve) {
    stripe(ink, 0, 46);
    stripe(gold, 39, 4);
    stripe(deep, 137, 8);
    stripe(dye, 145, 23);
    stripe(trim, 162, 4);
    stripe(ink, 168, 5);
    stripe(ink, 225, 31);
    stripe(gold, 219, 4);
    for (const side of [64, 192]) {
      ctx.save();
      ctx.translate(side, 0);
      shape(ink, "M-23 33H23V93L0 107L-23 93Z");
      line(trim, 2, "M-19 47V89L0 101L19 89V47");
      for (let j = -1; j <= 1; j++) {
        ctx.save();
        ctx.translate(j * 9, 0);
        shape(j === 0 ? gold : white, "M-6 82L0 62H6L0 82Z");
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();
    return;
  }
  // Split tails, shoulder yoke, piping and three embroidered chevrons.
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(128, 0);
    ctx.scale(sign, 1);
    shape(deep, "M40 58L62 86L75 184L46 256H24L36 180Z");
    shape(ink, "M33 0H84L104 41L70 61L47 54Z");
    shape(dye, "M36 0L76 0L96 34L64 45L48 42Z");
    line(gold, 2.2, "M39 0L51 38L67 41L99 29");
    line("#8d8587", 1.5, "M31 92L26 169L27 247");
    line(ink, 4, "M24 160L43 142");
    line(trim, 2, "M25 163L44 145");
    shape(ink, "M67 241L108 191L128 185V256H64Z");
    shape(dye, "M102 0L128 0V60L101 45L90 13Z");
    line(gold, 1.6, "M100 0L86 16L101 52L128 67");
    ctx.restore();
  }
  for (const x of [0, 256]) {
    for (let j = -1; j <= 1; j++) {
      ctx.save();
      ctx.translate(x + j * 8, 78);
      shape(ink, "M-6 23L0 0H6L0 23Z");
      ctx.restore();
    }
  }
  shape(ink, "M95 0H161L136 140L136 256H120L120 140Z");
  shape(deep, "M103 0H153L131 143V197H125V143Z");
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(128, 0);
    ctx.scale(sign, 1);
    shape(dye, "M15 0L35 34L26 55L34 62L6 143L10 101Z");
    line(gold, 2.5, "M18 8L32 34L23 56L30 63L7 137");
    line(trim, 1.6, "M12 84L21 57");
    for (let j = 0; j < 3; j++) stud(15, 122 + 25 * j, 3.4);
    ctx.restore();
  }
  if (id === 0) {
    shape("#9d282c", "M117 33L140 34L148 107L130 90L116 128L113 124Z");
    shape("#ff6f4e", "M119 40L132 44L117 119Z");
    line(light, 1.8, "M116 115L126 56M138 54L146 100");
  } else if (id === 1) {
    shape("#c4591b", "M111 0H145L136 94L130 135L120 86Z");
    line(ink, 3, "M128 36V196");
    line(gold, 1, "M129 37V196");
    shape(ink, "M146 84H167V118H146Z");
    line(gold, 3, "M148 90H165M148 101H161");
  } else {
    shape(trim, "M113 0H143L130 116L118 141L124 91Z");
    line(gold, 2, "M118 43L129 106L139 44");
    shape(white, "M128 41L136 71L128 96L120 71Z");
  }
  stripe(shadow, 193, 23);
  stripe(gold, 197, 3);
  stripe(ink, 232, 24);
  stripe(trim, 232, 4);
  ctx.restore();
}

function coatSheet() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 1024, 512);
  for (let tile = 0; tile < 7; tile++) {
    ctx.save();
    ctx.translate((tile % 4) * 256, tile < 4 ? 0 : 256);
    paintPanel(ctx, tile % 4, tile >= 4);
    ctx.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

export function crewCloth(geometry: T.BufferGeometry, count: number) {
  geometry.rotateY(Math.PI);
  const { uv, position } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(
      i,
      (5 + 246 * uv.getX(i)) / 1024,
      (5 + 246 * (0.5 + position.getY(i))) / 512,
    );
  }
  const assign = panelIndex(geometry, count);
  const material = new T.MeshStandardMaterial({
    map: coatSheet(),
    roughness: 0.88,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = mapPanel(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      "outgoingLight += diffuseColor.rgb * .18;\n#include <opaque_fragment>",
    );
  };
  return { material, select: assign };
}
