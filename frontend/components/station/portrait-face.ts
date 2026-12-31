import * as T from "three";
import { atlasOptions } from "./paint-paper";
import { atelierPrint } from "./atelier-print";
import { installEyes, portraitTiles } from "./portrait-eyes";
import type { Avatar } from "./walk-options";

// A continuous surface from chin to hairline. The side profile sweeps
// back at the jaw, while the front describes the bridge of the nose.
const profile = [
  // y, half-width, front, back, nose
  [0.024, 0.006, 0.104, 0.095, 0],
  [0.032, 0.03, 0.113, 0.041, 0],
  [0.048, 0.058, 0.121, -0.012, 0],
  [0.071, 0.087, 0.127, -0.043, 0.002],
  [0.089, 0.104, 0.127, -0.061, 0.001],
  [0.102, 0.112, 0.128, -0.074, 0.008],
  [0.108, 0.115, 0.128, -0.079, 0.014],
  [0.117, 0.119, 0.129, -0.087, 0.011],
  [0.134, 0.122, 0.129, -0.099, 0.006],
  [0.153, 0.125, 0.131, -0.107, 0.003],
  [0.178, 0.127, 0.133, -0.115, 0],
  [0.218, 0.126, 0.125, -0.117, 0],
  [0.256, 0.108, 0.098, -0.094, 0],
  [0.28, 0.075, 0.074, -0.069, 0],
];
// More samples around the chin than the forehead. Keep the smaller
// shared crowd mesh on the original profile and texture coordinates.
// The neutral portrait runs from the chin to the hairline in equal
// thirds. The bangs sweep below the hairline independently of the skin.
const chin = 0.032,
  third = 0.07,
  noseBase = chin + third,
  browLine = chin + 2 * third,
  hairline = chin + 3 * third;
const portraitRows = [
  // A shallow arc under the chin rolls into steeper arcs at the jaw.
  // Keep the lip, philtrum and eye rows at their atlas heights.
  [chin, 0.0045, 0.09, 0.086, 0],
  [0.033, 0.015, 0.095, 0.079, 0],
  [0.036, 0.0285, 0.1, 0.064, 0],
  [0.05, 0.055, 0.111, 0.012, 0],
  [0.06, 0.07, 0.116, -0.016, 0],
  [0.075, 0.087, 0.122, -0.047, 0.0014],
  [0.083, 0.0945, 0.123, -0.058, 0.0007],
  [0.093, 0.102, 0.123, -0.069, 0.0014],
  [noseBase, 0.108, 0.125, -0.077, 0.005],
  [0.108, 0.111, 0.126, -0.082, 0.022],
  [0.114, 0.114, 0.126, -0.086, 0.019],
  [0.125, 0.118, 0.127, -0.094, 0.01],
  [0.136, 0.121, 0.128, -0.1, 0.004],
  profile[9],
  [browLine, 0.126, 0.133, -0.115, 0],
  [0.218, 0.12, 0.122, -0.114, 0],
  [hairline, 0.112, 0.108, -0.103, 0],
  profile[13],
];
export function faceSurface(
  avatar: Avatar,
  crowd: boolean | "distant" = false,
) {
  const position: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    tone: number[] = [];
  const heroine = avatar === "female" && !crowd;
  const count = crowd === "distant" ? 8 : crowd ? 16 : 32;
  const rows = crowd
    ? [
        [0.029, 0.013, 0.103, 0.084, 0],
        [0.048, 0.051, 0.12, -0.012, 0],
        ...[4, 6, 8, 9, 10, 11, 13].map((i) => profile[i]),
      ]
    : heroine
      ? portraitRows
      : profile;
  for (const [row, [y, w, front, back, nose]] of rows.entries()) {
    const width =
      !heroine && avatar === "female" && y < 0.12
        ? w * (1 - (0.063 * (0.12 - y)) / 0.1)
        : w;
    // Open the planes below the fringe. Keep the iris and outer lash
    // on the same plane in three-quarter view, blending into the temples.
    const cheeks = heroine || crowd
      ? (heroine ? 1 : 0.6) *
        T.MathUtils.smoothstep(y, 0.048, 0.111) *
        (1 - T.MathUtils.smoothstep(y, 0.152, 0.218))
      : 0;
    // Shift the facial landmarks together without moving any atlas tile.
    const lift = heroine
      ? T.MathUtils.smoothstep(y, chin, 0.069) *
        (1 - T.MathUtils.smoothstep(y, browLine, 0.218)) *
        (0.006 + 0.002 * T.MathUtils.smoothstep(y, 0.136, browLine))
      : 0;
    // The crew's last ring is entirely under the opaque hair cap. Seal
    // the forehead at a shared pole instead of leaving an open tube.
    if (crowd && row === rows.length - 1) {
      const pole = row * count;
      position.push(0, y, (front + back) / 2);
      uv.push(0.5, 1);
      tone.push(65535, 65535, 65535);
      for (let k = 0; k < count; k++)
        indices.push(pole - count + k, pole - count + ((k + 1) % count), pole);
      continue;
    }
    for (let k = 0; k < count; k++) {
      // Spend 24 of the 32 arcs on the exposed half of the head.
      // The other eight only connect the jaw to the nape under the hair.
      const step = k - count / 2;
      const angle = heroine
        ? Math.PI *
          (step / 24 +
            (Math.sign(step) * Math.max(0, Math.abs(step) - 12)) / 12)
        : (step * 2 * Math.PI) / count;
      const x = Math.sin(angle);
      const c = Math.cos(angle);
      const depth = (front - back) * 0.5;
      const z =
        back +
        depth * (1 + c) +
        nose * Math.max(0, c) ** (heroine ? 100 : 146);
      const plane = c > 0 ? cheeks * 0.051 * x * x * c * c : 0;
      const relief =
        heroine && c > 0
          ? (0.0024 * Math.exp(-(((y - 0.105) / 0.023) ** 2)) -
              0.0009 * Math.exp(-(((y - 0.134) / 0.014) ** 2))) *
            Math.exp(-(((Math.abs(x) - 0.56) / 0.27) ** 2)) *
            c
          : 0;
      // Take width from the temples and jaw, keeping the eye centres
      // and the bridge on their original atlas samples.
      const contour = heroine
        ? 1 - 0.06 * T.MathUtils.smoothstep(Math.abs(x), 0.52, 1)
        : 1;
      position.push(x * width * contour, y, z + plane + relief);
      // The rear half is under the hair. Clamp to the skin at the temples.
      uv.push(
        T.MathUtils.clamp(0.5 + (angle / Math.PI) * (1 - 0.077 * cheeks), 0, 1),
        (y - 0.024 + lift) / 0.256,
      );
      const shade = 1 - Math.pow(Math.abs(x), 5) * (crowd ? 0.31 : 0.22);
      tone.push(65535 * shade, 65535 * shade ** 1.6, 65535 * shade ** 1.85);
      if (!row) continue;
      const j = count * row + k,
        n = count * row + ((k + 1) % count);
      indices.push(j - count, n - count, j, j, n - count, n);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute(
    "color",
    new T.BufferAttribute(new Uint16Array(tone), 3, true),
  );
  geometry.setIndex(indices);
  if (heroine) geometry.computeVertexNormals();
  return geometry;
}

// Paint both eyes on the same curved head. Lash, iris and catchlight all
// share the same depth even when seen edge-on. All selectable expressions
// live on the same sheet as the blink tiles.
export type Expression = "calm" | "wink" | "smile";
export type FaceColors = {
  skin: string[];
  iris: string[];
  brow: string;
  lip: string;
};
export function paintFace(
  ctx: CanvasRenderingContext2D,
  avatar: Avatar,
  expression: Expression,
  colors?: FaceColors,
  discs?: HTMLImageElement,
  irisOnly = false,
) {
  const tied = avatar === "female";
  ctx.save();
  type Paint = string | CanvasGradient;
  const fill = (color: Paint, path: string) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  };
  function oval(color: Paint, x: number, y: number, rx: number, ry = rx) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function fade(top: number, bottom: number, colors: string[]) {
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    colors.forEach((color, i) =>
      g.addColorStop(i / (colors.length - 1), color),
    );
    return g;
  }
  // Keep the principal portrait independent of the atlas palettes used by
  // passing visitors. The iris is a layered wash over the same UV surface.
  const heroine = tied && !colors;
  function oceanEye(closed: boolean, lid = 0) {
    const lash = "#23172d";
    // Whisper of color from the cheekbone, feathered across the temple.
    ctx.save();
    ctx.translate(107, 335);
    ctx.scale(1, 0.52);
    const flush = ctx.createRadialGradient(0, 0, 1, 0, 0, 80);
    flush.addColorStop(0, "#ec698230");
    flush.addColorStop(1, "#fb817400");
    oval(flush, 0, 0, 81);
    ctx.restore();
    fill(
      "#d5777552",
      "M77 335L83 340L80 340ZM88 334L94 340L91 339ZM99 333L105 338L102 338Z",
    );
    fill(
      "#787599",
      closed
        ? "M35 209 Q74 182 126 206 Q82 190 40 212Z"
        : "M31 192 C56 197 98 186 128 213 C97 193 54 201 34 196 Q31 195 31 192Z",
    );
    oval("#fff9f4c9", 110, 326, 3.6, 1.7);
    oval("#fff9f4ab", 101, 328, 1.6, 1.2);
    ctx.translate(73, 281);
    ctx.scale(0.97, 0.91);
    if (closed) {
      fill("#cc786652", "M-46 7 Q-5 -30 44 -4 L36 10 Q-5 -8 -46 13");
      fill(
        lash,
        "M-46 13 C-20 -10 9 -16 37 -5 Q47 -3 58 -12 Q51 0 43 1 Q52 5 58 1 Q48 8 38 6 Q-6 -8 -46 13Z",
      );
      fill("#c57668", "M16 19Q29 21 41 13Q32 23 16 19");
      return;
    }
    // The top lash sweeps down over the iris, while the lower lid
    // travels only a few pixels. Preserve the open eye's lower contour.
    const x = 44 - lid * 3,
      corner = -17 + 25 * lid;
    const y = 7 * lid,
      a = -34 + 62 * lid,
      b = -35 + 62 * lid;
    const upper = `M-49 ${y} C-32 ${a} 10 ${b} ${x} ${corner}`;
    if (lid < 1) {
      const opening =
        upper +
        ` C${52 - lid * 10} ${lid * 16} 37 ${25 - lid * 4} 13 ${31 - lid * 7} C-18 ${38 - lid * 7} -38 ${23 - lid * 4} -49 ${y}Z`;
      fill(
        "#d8847259",
        upper +
          ` L${x + 4} ${corner - 7} C10 ${b - 11} -32 ${a - 10} -53 ${y}Z`,
      );
      ctx.save();
      ctx.clip(new Path2D(opening));
      ctx.fillStyle = fade(-34 + lid * 44, 15 + lid * 14, [
        "#9085ae",
        "#e5e0f0",
        "#fffefe",
        "#fffefe",
      ]);
      ctx.fillRect(-58, -52, 119, 110);
      // Only the sclera is translucent. Use that alpha as an iris mask
      // instead of sending a second texture or adding geometry.
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0,0,0,0.75)";
      ctx.fillRect(-58, -52, 119, 110);
      ctx.restore();
      fill(
        "#77536c",
        `M-7 ${33 - lid * 7} Q29 ${32 - lid * 6} 42 ${8 + lid * 5} Q34 ${34 - lid * 6} -7 ${33 - lid * 7}Z`,
      );
      fill(
        "#fff9f3",
        `M-34 ${24 - lid * 3} Q-22 ${32 - lid * 6} -11 ${32 - lid * 6} Q-22 ${35 - lid * 6} -34 ${24 - lid * 3}`,
      );
    }
    ctx.save();
    ctx.translate(0, lid * 16);
    fill("#bc777b", "M-45 -20Q-25 -46 17 -40 Q-24 -42 -45 -20Z");
    ctx.restore();
    fill(
      lash,
      upper +
        ` Q${x + 6} ${corner - 1} 59 ${corner - 12} Q${x + 10} ${corner + 3} ${x - 1} ${corner + 2} C10 ${b - 17} -32 ${a - 10} -52 ${y + 1}Z`,
    );
    if (lid < 0.55) {
      // A thin plum edge catches the light along the outer wing.
      fill(
        "#684361",
        `M6 ${corner - 11} Q25 ${corner - 9} ${x + 4} ${corner - 3} Q30 ${corner - 6} 6 ${corner - 11}Z`,
      );
      fill(
        "#995969",
        "M24 27Q29 28 31 34Q29 30 24 27 M30 23Q36 24 39 29Q36 26 30 23 M36 17Q42 18 45 22Q40 20 36 17",
      );
    }
    ctx.translate(x, corner);
    ctx.rotate(-0.65 * lid);
    fill(
      lash,
      "M-29 -10 Q-16 -10 -15 -28 Q-11 -11 -19 -8Z M-16 -7 Q-2 -10 0 -23 Q0 -11 -7 -4Z M-6 -3 Q5 -5 14 -17 Q11 -6 1 -1Z M0 0 Q14 2 20 -6 Q14 4 -1 3Z",
    );
    fill("#564365", "M1 6 Q12 9 15 5 Q11 12 2 10Z");
    if (lid < 0.6) fill(lash, "M-5 0 Q2 9 1 22 Q8 8 3 -3Z");
  }
  function iris(side: number) {
    // The pale centre sits under a dark upper reflection. A rim of
    // caustics and a small droplet follow the pupil when looking aside.
    // The left tile is mirrored by the eye shader. Counter-mirror
    // its artwork to keep the glints on the same side in both eyes.
    if (discs) {
      ctx.save();
      ctx.translate(-3, -4);
      ctx.scale(side * 0.9, 0.99);
      oval("#211942", 0, 0, 31.5, 33);
      ctx.clip();
      const tile = discs.naturalWidth / 2;
      ctx.drawImage(
        discs,
        side < 0 ? 0 : tile,
        0,
        tile,
        discs.naturalHeight,
        -35,
        -36.8,
        70,
        73.6,
      );
      ctx.fillStyle = fade(-30, 5, ["#191538bb", "#26204a00"]);
      ctx.fillRect(-32, -32, 64, 38);
      fill("#1c205dc9", "M0 -22 Q2 -6 5 0 Q2 6 0 16 Q-2 6 -5 0 Q-2 -6 0 -22");
      fill("#aefbff", "M0 -5L2 0L0 4L-2 0Z");
      // A broken ring follows the lower iris. Leave the upper half
      // in shadow so the bright accents stay below the lashes.
      fill(
        "#26317385",
        "M-31 0 Q-24 32 0 33 Q25 31 31 0 Q24 28 0 30 Q-23 29 -31 0Z",
      );
      fill(
        "#e1fcffb8",
        "M-24 12 Q-16 25 -4 26 Q-17 27 -24 12ZM4 26 Q14 24 23 15 Q15 26 4 26Z",
      );
      oval("#fff", -16, -10, 4.1, 3.45);
      oval("#ebffffec", -20, -5.9, 1.15);
      oval("#fff", 13, 9, 1.8);
      fill(
        "#f3ffff",
        "M-9 11 Q-8.5 15 -5.6 15.5 Q-8.5 16 -9 20 Q-9.5 16 -12.4 15.5 Q-9.5 15 -9 11Z",
      );
      ctx.restore();
      return;
    }
    ctx.scale(0.92, 0.97);
    oval(fade(-25, 30, ["#29214b", "#324480", "#5383ba"]), -3, -6, 30, 34);
    oval(
      fade(-27, 28, [
        "#312456",
        "#495197",
        "#616dcb",
        "#6f9cf1",
        "#90ceff",
        "#d2faff",
      ]),
      -3,
      -6,
      27.5,
      32,
    );
    fill(
      "#cec8ff65",
      "M-30 -5Q-31 -22 -17 -29L-16 -9ZM12 -28Q27 -21 24 1L12 -6Z",
    );
    fill(
      "#bdeeffab",
      "M-29 -2 Q-21 15 -13 11 Q-6 22 11 12 L12 16 Q21 11 24 0 C18 31 -21 37 -29 -2Z",
    );
    for (let j = 0; j < 12; j++) {
      const a = 0.22 + j * 0.246;
      ctx.save();
      ctx.translate(-3 + Math.cos(a) * 22, -6 + Math.sin(a) * 27);
      ctx.rotate(a - Math.PI / 2);
      oval(j % 2 ? "#f5ffffc4" : "#496cc296", 0, 0, 0.76, 1.5 + (j % 4));
      ctx.restore();
    }
    oval(fade(-16, 15, ["#30255e", "#4058a1", "#4672c4"]), -3, -5, 11.8, 18);
    fill("#a8dfff", "M-3 -9 Q-2 -3 2 1 Q1 7 -3 9 Q-8 7 -8 1 Q-4 -4 -3 -9Z");
    fill("#1b184747", "M-32 -5 Q-15 -20 26 -7 Q28 -39 -3 -42 Q-29 -39 -32 -5Z");
    ctx.save();
    ctx.translate(-3, 0);
    ctx.scale(side, 1);
    fill("#a4adff99", "M-25 -7 Q-26 -23 -11 -25 L-6 -15 Q-14 -8 -25 -7Z");
    oval("#fffefc", -14, -12, 6.1, 5.1);
    oval("#f1ffff", -20, -5, 2.3);
    oval("#ffffff", 15, 8, 3, 3.2);
    fill(
      "#faffff",
      "M-11 10 Q-10 16 -6 17 Q-10 18 -11 22 Q-12 18 -16 17 Q-12 16 -11 10Z",
    );
    oval("#daeaff", 10, -15, 2.1, 1.5);
    ctx.restore();
  }
  function skin() {
    ctx.fillStyle = fade(
      105,
      487,
      heroine
        ? ["#c894a0", "#f6cdd2", "#fff3f1", "#fff0ef", "#ffe6e5"]
        : (colors?.skin ?? [
            "#e78f77",
            "#ffceac",
            "#ffdbbe",
            "#ffd4ae",
            "#ffddbd",
          ]),
    );
    ctx.fillRect(0, 0, 512, 512);
    // Soft cast shadow below the fringe, following the parting.
    if (heroine) {
      fill(
        fade(130, 245, ["#7f567c22", "#a55c7617", "#e1778808"]),
        "M0 0H512V263Q141 247 214 132Q226 205 348 249Q285 201 271 155Q368 229 512 249V0Z",
      );
    } else if (tied)
      fill(
        "#b9524226",
        "M0 0H512V277L411 214L391 269L331 196L352 221L261 158L219 205L228 161L130 225L111 200L67 263L35 222L0 254Z",
      );
  }
  function mouth(pose: Expression) {
    if (pose === "smile") {
      fill("#852f3f", "M-43 389Q-5 393 43 389Q30 426 0 427Q-27 426 -43 389");
      fill("#fb9486", "M-28 409Q0 399 26 410Q0 436 -28 409");
      fill("#fff4e5", "M-39 390Q0 394 39 390L34 397Q6 401 -33 397Z");
    } else if (heroine) {
      ctx.translate(0, -12);
      ctx.scale(1.29, 1.04);
      fill("#d35d6757", "M-23 398 Q-3 402 23 396 Q4 409 -23 398");
      fill("#fff7e5", "M-10 405 Q-4 403 3 405 Q-4 408 -10 405");
      fill(
        "#87465c",
        pose === "wink"
          ? "M-32 390 Q-5 401 34 387 Q7 404 -32 390Z"
          : "M-27 393 Q-18 397 -6 397 L-3 399 Q-17 400 -27 393Z M0 397 Q16 398 26 392 Q18 400 1 400Z",
      );
    } else {
      fill(
        colors?.lip ?? "#9b4840",
        "M-32 400Q-9 408 1 405Q16 406 31 397Q17 412 2 409Q-14 412 -32 400Z",
      );
      oval("#fff5dc", 1, 417, 9, 2.5);
    }
  }

  if (heroine) {
    const { irisLeft, irisRight, blink, closed, wink, smile } = portraitTiles;
    // The two iris cells are the only part that changes on image decode.
    ctx.clearRect(irisLeft[0] - 56, irisLeft[1] - 72, 224, 144);
    for (const side of [-1, 1]) {
      ctx.save();
      const [x, y] = side < 0 ? irisLeft : irisRight;
      ctx.translate(x, y);
      iris(side);
      ctx.restore();
    }
    if (irisOnly) {
      ctx.restore();
      return;
    }
    function patch(
      x: number,
      y: number,
      w: number,
      h: number,
      cx: number,
      cy: number,
      paint: () => void,
    ) {
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath();
      ctx.rect(-w / 2, -h / 2, w, h);
      ctx.clip();
      ctx.translate(-cx, -cy);
      skin();
      ctx.translate(256, 0);
      paint();
      ctx.restore();
    }
    // One row of four blink phases. The shared smiling lid includes
    // the arched eyebrow; the other eye can still track the camera.
    for (const [i, phase] of [0.27, 0.55, 0.81, 1].entries())
      patch(blink[0] + 128 * i, blink[1], 128, 112, 329, 281, () =>
        oceanEye(false, phase),
      );
    patch(...closed, 144, 144, 329, 251, () => oceanEye(true));
    patch(...wink, 144, 72, 256, 405, () => mouth("wink"));
    patch(...smile, 144, 72, 256, 405, () => mouth("smile"));
  }
  skin();
  ctx.translate(256, 0);
  const contour = tied ? "#492338" : "#292039";
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const closed =
      expression === "smile" || (expression === "wink" && side === 1);
    if (heroine) {
      oceanEye(closed);
      ctx.restore();
      continue;
    }
    const flush = ctx.createRadialGradient(100, 337, 3, 100, 337, 72);
    flush.addColorStop(0, tied ? "#ff726a46" : "#ff85604d");
    flush.addColorStop(1, "#f9787200");
    oval(flush, 100, 337, 76, 58);
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(85 + i * 10, 338 + i);
      ctx.rotate(0.43);
      oval("#e887706e", 0, 0, 1.8, 6);
      ctx.restore();
    }
    fill(
      colors?.brow ?? (tied ? "#925835" : "#533043"),
      closed
        ? "M33 209Q70 172 119 206Q75 183 37 215Z"
        : tied
          ? "M32 216Q78 182 125 201Q83 195 42 219Z"
          : "M30 217Q84 199 130 200Q80 207 37 227Z",
    );
    ctx.translate(73, 283);
    ctx.scale(1, tied ? 0.95 : 0.85);
    if (closed) {
      fill("#f1a086", "M-45 11Q-5 -37 43 2L42 12Q4 -8 -45 11");
      fill(contour, "M-44 13Q-7 -24 37 -3L55 -8L46 1L57 4L45 8Q5 -11 -44 13Z");
      fill("#c97265", "M17 17Q31 21 41 14Q34 24 17 17");
      ctx.restore();
      continue;
    }
    const eye = "M-45 -7 Q-11 -50 42 -29 Q53 -1 30 25 Q-2 45 -35 22Z";
    fill("#e89577", "M-46 -7Q-20 -58 42 -37L50 -21L37 20L-34 26Z");
    ctx.save();
    ctx.clip(new Path2D(eye));
    ctx.fillStyle = fade(-34, 25, ["#d2acaf", "#fff9ec", "#fffdf8"]);
    ctx.fillRect(-55, -55, 110, 110);
    oval(contour, -3, -2, 30, 39);
    oval(
      fade(
        -26,
        33,
        colors?.iris ??
          (tied
            ? ["#122246", "#1c4161", "#258cbb", "#83edfc"]
            : ["#251736", "#6c2c29", "#de671e", "#ffd563"]),
      ),
      -3,
      -2,
      27.5,
      36.5,
    );
    fill(
      colors?.iris[3] ?? (tied ? "#92f3ff" : "#ffda70"),
      "M-26 10Q-11 35 19 9Q-4 49 -26 10",
    );
    oval("#18162f", -3, -4, 13, 24);
    oval(colors?.iris[1] ?? (tied ? "#174471" : "#793629"), -3, 7, 7, 10);
    fill("#170e2944", "M-48 -4Q-14 -31 49 -9L44 -42H-48Z");
    for (let k = 0; k < 7; k++) {
      const a = k * 0.38 + 0.38;
      oval("#ffffcbad", -3 + Math.cos(a) * 21, Math.sin(a) * 26, 1, 1.8);
    }
    oval("#fffef2", side * -15, -11, 7, 8);
    oval("#ffffff", side * 12, 9, 3.4);
    oval("#ffffffdb", side * 18, -12, 2.1);
    ctx.restore();
    fill(
      contour,
      "M-46 -5Q-21 -49 26 -40Q47 -35 60 -43L48 -31Q55 -11 38 9Q46 -7 36 -26Q-14 -46 -46 -5Z",
    );
    if (tied)
      fill(contour, "M24 -36L46 -48L40 -34L62 -30L45 -26L52 -14L40 -12Z");
    fill(
      "#b6685c",
      "M-39 -23Q-12 -51 17 -47Q-16 -45 -39 -23M6 33Q27 28 38 13Q30 31 6 33",
    );
    ctx.restore();
  }
  if (heroine) {
    const tint = ctx.createRadialGradient(0, 344, 1, 0, 344, 25);
    tint.addColorStop(0, "#ee98962d");
    tint.addColorStop(1, "#ffa1a000");
    oval(tint, 0, 344, 25);
    fill("#c27c7f", "M-4 342 Q-5 347 3 352 Q-8 351 -4 342Z");
    fill("#fffdf7", "M-2 339 Q-4 332 0 326 Q5 338 -2 339Z");
  } else {
    fill("#d07960", "M-7 347L0 338L-3 351L4 355Z");
    oval("#fff3d7", 2, 339, 3.3, 5);
  }
  mouth(expression);
  ctx.restore();
}

function faceCanvas(avatar: Avatar) {
  const canvas = document.createElement("canvas");
  // Keep design coordinates at 512 x 768. The iris repaint inherits the transform.
  const density = avatar === "female" ? 2 : 1;
  canvas.width = 512 * density;
  canvas.height = (avatar === "female" ? 768 : 512) * density;
  const brush = canvas.getContext("2d", atlasOptions)!;
  brush.scale(density, density);
  brush.imageSmoothingQuality = "high";
  paintFace(brush, avatar, "calm");
  return canvas;
}
const facePrint = atelierPrint("/station/atelier-eye.webp", {
  prepare: () => faceCanvas("female"),
  finish: (canvas, image) =>
    paintFace(
      canvas.getContext("2d")!,
      "female",
      "calm",
      undefined,
      image,
      true,
    ),
});

export function portraitFace(avatar: Avatar, wake?: () => void) {
  const surface = faceSurface(avatar);
  let texture: T.Texture | null = null;
  let current: Expression = "calm";
  const portraitPose = new T.Uniform(0);
  const gaze = new T.Vector3();
  const mood = new T.Vector4(0, 0, 0, 0);
  if (typeof document !== "undefined") {
    if (avatar === "female") texture = facePrint(wake);
    else {
      texture = new T.CanvasTexture(faceCanvas(avatar));
      texture.colorSpace = T.SRGBColorSpace;
      texture.anisotropy = 2;
    }
  }
  function express(next: Expression) {
    gaze.set(0, 0, 0);
    mood.set(0, 0, 0, 0);
    if (current === next) return;
    current = next;
    if (avatar === "female") {
      portraitPose.value = next === "wink" ? 1 : next === "smile" ? 2 : 0;
      return;
    }
    if (!texture) return;
    paintFace(texture.image.getContext("2d")!, avatar, current);
    texture.needsUpdate = true;
  }
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    map: texture,
    toneMapped: false,
  });
  const faceLight =
    avatar === "female"
      ? installEyes(material, gaze, mood, portraitPose)
      : new T.Vector2();
  return {
    face: new T.Mesh(surface, material),
    express,
    gaze,
    mood,
    faceLight,
  };
}
