import * as T from "three";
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
export function faceSurface(avatar: Avatar, crowd = false) {
  const position: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    tone: number[] = [];
  const count = crowd ? 16 : 32;
  const heroine = avatar === "female" && !crowd;
  const rows = crowd
    ? [0, 2, 4, 6, 8, 9, 10, 11, 13].map((i) => profile[i])
    : profile;
  for (const [row, [y, w, front, back, nose]] of rows.entries()) {
    const width =
      avatar === "female" && y < 0.12
        ? w * (1 - (0.063 * (0.12 - y)) / 0.1)
        : w;
    for (let k = 0; k < count; k++) {
      const angle = ((k - count / 2) * 2 * Math.PI) / count;
      const x = Math.sin(angle);
      const c = Math.cos(angle);
      const depth = (front - back) * 0.5;
      const z =
        back +
        depth * (1 + c) +
        (heroine ? 0.7 : 1) * nose * Math.max(0, c) ** 146;
      // Narrow the bottom of the jaw, with a soft transition up to the
      // cheekbone. Keep the fitted hairline and shared crowd mesh intact.
      const taper = heroine
        ? 1 - 0.084 * Math.exp(-(((y - 0.078) / 0.036) ** 2))
        : 1;
      const cheek = heroine
        ? 0.0032 *
          Math.exp(-(((y - 0.113) / 0.027) ** 2)) *
          (1 - c * c) *
          Math.max(0, c)
        : 0;
      position.push(
        x * width * taper,
        heroine ? y + 0.004 * Math.max(0, 1 - (y - 0.024) / 0.056) : y,
        z + cheek,
      );
      // The rear half is under the hair. Clamp to the skin at the temples.
      uv.push(
        T.MathUtils.clamp(0.5 + angle / Math.PI, 0, 1),
        (y - 0.024) / 0.256,
      );
      const shade = 1 - Math.pow(Math.abs(x), 5) * 0.22;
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
  return geometry;
}

// Paint both eyes on the same curved head. Lash, iris and catchlight all
// share the same depth even when seen edge-on. Reuse the canvas and
// upload only on an expression change, never per frame.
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
  function oceanEye(side: number, closed: boolean) {
    const lash = "#291e35";
    // Whisper of color from the cheekbone, feathered across the temple.
    ctx.save();
    ctx.translate(107, 335);
    ctx.scale(1, 0.52);
    const flush = ctx.createRadialGradient(0, 0, 1, 0, 0, 80);
    flush.addColorStop(0, "#f581773e");
    flush.addColorStop(1, "#fb817400");
    oval(flush, 0, 0, 81);
    ctx.restore();
    fill(
      "#cd75654d",
      "M77 335L83 340L80 340ZM88 334L94 340L91 339ZM99 333L105 338L102 338Z",
    );
    fill(
      "#955532",
      closed
        ? "M32 210 Q70 184 125 208 Q82 193 39 214Z"
        : "M34 213 C69 204 81 191 128 205 C83 198 68 212 42 217 Q38 217 34 213Z",
    );
    ctx.translate(73, 281);
    if (closed) {
      fill("#cc786652", "M-46 7 Q-5 -30 44 -4 L36 10 Q-5 -8 -46 13");
      fill(
        lash,
        "M-46 13 C-20 -10 9 -16 37 -5 Q47 -3 58 -12 Q51 0 43 1 Q52 5 58 1 Q48 8 38 6 Q-6 -8 -46 13Z",
      );
      fill("#c57668", "M16 19Q29 21 41 13Q32 23 16 19");
      return;
    }
    const opening =
      "M-50 -2 C-32 -37 10 -45 44 -27 C52 0 37 25 13 31 Q-24 38 -43 16Z";
    fill("#d8847259", "M-52 -4 C-28 -57 18 -55 49 -30 L40 2 Q8 -26 -52 2");
    ctx.save();
    ctx.clip(new Path2D(opening));
    ctx.fillStyle = fade(-34, 15, ["#aca2b7", "#e2dbe7", "#fffefe", "#fffefe"]);
    ctx.fillRect(-58, -52, 119, 110);
    // Sapphire at the lash line, violet facets, turquoise near the lower
    // waterline. Leave a sliver of white under the tapered iris.
    oval(fade(-30, 32, ["#201432", "#142156", "#196080"]), -3, -7, 31.5, 38);
    oval(
      fade(-28, 30, [
        "#271844",
        "#40316e",
        "#3e519b",
        "#2885bd",
        "#47d2da",
        "#bafcea",
      ]),
      -3,
      -7,
      28.8,
      35.9,
    );
    fill(
      "#a8ffef96",
      "M-29 1 Q-20 20 -10 16 Q1 22 13 13 L15 18 Q22 13 24 0 C19 35 -20 40 -29 1Z",
    );
    fill(
      "#8069cc85",
      "M-31 -1Q-33 -22 -18 -31L-15 -12ZM12 -31 Q26 -27 25 1 L11 -7Z",
    );
    for (let j = 0; j < 13; j++) {
      const a = 0.15 + j * 0.236;
      ctx.save();
      ctx.translate(-3 + Math.cos(a) * 23, -6 + Math.sin(a) * 29);
      ctx.rotate(a - Math.PI / 2);
      oval(j % 2 ? "#e0ffffba" : "#0e6bbda0", 0, 0, 0.72, 1.9 + (j % 4));
      ctx.restore();
    }
    oval(fade(-18, 17, ["#1b1133", "#181942", "#144877"]), -3, -6, 12.7, 21.3);
    fill("#579adba8", "M-12 6 Q-3 17 7 5 Q-1 23 -12 6Z");
    fill("#100c274c", "M-52 -6 Q-13 -28 49 -8 L50 -49H-52Z");
    // Match highlights across both eyes while keeping each lash mirrored.
    ctx.save();
    ctx.translate(-3, 0);
    ctx.scale(side, 1);
    fill("#bcaafa7f", "M-24 -10 Q-25 -22 -10 -25 L-4 -16 Q-11 -9 -24 -10Z");
    fill("#fffdf9", "M-21 -15 C-19 -25 -6 -24 -6 -16 C-6 -8 -20 -6 -21 -15Z");
    oval("#f8ffff", -21, -5, 2.6);
    oval("#ffffff", 15, 7, 3.4, 3.8);
    fill(
      "#fff9ce",
      "M-11 13 Q-10 19 -5 20 Q-10 21 -11 26 Q-12 21 -17 20 Q-12 19 -11 13Z",
    );
    oval("#dde7ff", 9, -17, 2.3, 1.5);
    ctx.restore();
    ctx.restore();
    fill("#b47063", "M-40 -25Q-22 -50 15 -47 Q-22 -45 -40 -25Z");
    fill(
      lash,
      "M-52 2 C-34 -42 7 -51 41 -35 Q47 -31 57 -37 Q53 -32 49 -28 Q52 -17 45 -3 Q46 -18 39 -25 C14 -41 -29 -37 -52 2Z",
    );
    // Separately tapered strokes lift away from the lid at different angles.
    fill(lash, "M18 -40 Q32 -41 36 -51 Q35 -42 28 -38Z");
    fill(lash, "M30 -37 Q44 -38 50 -48 Q47 -39 39 -34Z");
    fill(lash, "M39 -33 Q53 -34 64 -43 Q58 -31 46 -28Z");
    fill(lash, "M45 -27 Q58 -26 64 -32 Q60 -24 47 -22Z");
    fill("#674253", "M45 -21 Q56 -18 59 -22 Q55 -15 46 -17Z");
    fill(
      "#81505a",
      "M2 33 Q29 30 42 8Q34 30 2 33Z M32 23 L41 23 Q36 26 31 25Z M39 16 L46 14 Q43 17 38 18Z",
    );
    fill("#fff9f3", "M-34 24 Q-22 32 -11 32 Q-22 35 -34 24");
  }
  ctx.fillStyle = fade(
    105,
    487,
    heroine
      ? ["#edb08e", "#ffdec7", "#ffe8d2", "#ffe4cf", "#ffe2c8"]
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
      fade(130, 245, ["#a33b4f34", "#aa48552b", "#da666411"]),
      "M0 0H512V262Q452 241 397 181L412 244Q354 227 306 172L326 210Q280 197 249 166L211 209L215 181Q155 233 120 237L129 190Q94 252 0 270Z",
    );
  } else if (tied)
    fill(
      "#b9524226",
      "M0 0H512V277L411 214L391 269L331 196L352 221L261 158L219 205L228 161L130 225L111 200L67 263L35 222L0 254Z",
    );
  ctx.translate(256, 0);
  const contour = tied ? "#492338" : "#292039";
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const closed =
      expression === "smile" || (expression === "wink" && side === 1);
    if (heroine) {
      oceanEye(side, closed);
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
    fill("#bd7162", "M-4 345 Q-4 349 2 351 Q-5 351 -4 345Z");
  } else {
    fill("#d07960", "M-7 347L0 338L-3 351L4 355Z");
    oval("#fff3d7", 2, 339, 3.3, 5);
  }
  if (expression === "smile") {
    fill("#852f3f", "M-43 389Q-5 393 43 389Q30 426 0 427Q-27 426 -43 389");
    fill("#fb9486", "M-28 409Q0 399 26 410Q0 436 -28 409");
    fill("#fff4e5", "M-39 390Q0 394 39 390L34 397Q6 401 -33 397Z");
  } else if (heroine) {
    fill("#e68d7540", "M-28 397 Q-3 402 28 396 Q4 409 -28 397");
    fill(
      "#953f44",
      expression === "wink"
        ? "M-32 390 Q-5 401 34 387 Q7 404 -32 390Z"
        : "M-32 394 Q-9 401 3 398 Q19 398 33 391 Q17 401 4 401 Q-12 403 -32 394Z",
    );
  } else {
    fill(
      colors?.lip ?? "#9b4840",
      "M-32 400Q-9 408 1 405Q16 406 31 397Q17 412 2 409Q-14 412 -32 400Z",
    );
    oval("#fff5dc", 1, 417, 9, 2.5);
  }
  ctx.restore();
}

export function portraitFace(avatar: Avatar) {
  const surface = faceSurface(avatar);
  let texture: T.CanvasTexture | null = null;
  let current: Expression = "calm";
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    paintFace(canvas.getContext("2d")!, avatar, current);
    texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 2;
  }
  function express(next: Expression) {
    if (!texture || current === next) return;
    current = next;
    paintFace(texture.image.getContext("2d")!, avatar, current);
    texture.needsUpdate = true;
  }
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    map: texture,
    toneMapped: false,
  });
  return { face: new T.Mesh(surface, material), express };
}
