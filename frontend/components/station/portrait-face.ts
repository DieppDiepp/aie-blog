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
      const z = back + depth * (1 + c) + nose * Math.max(0, c) ** 146;
      position.push(x * width, y, z);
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
  ctx.fillStyle = fade(
    105,
    487,
    colors?.skin ?? ["#e78f77", "#ffceac", "#ffdbbe", "#ffd4ae", "#ffddbd"],
  );
  ctx.fillRect(0, 0, 512, 512);
  // Soft cast shadow below the fringe, following the parting.
  if (tied)
    fill(
      "#b9524226",
      "M0 0H512V277L411 214L391 269L331 196L352 221L261 158L219 205L228 161L130 225L111 200L67 263L35 222L0 254Z",
    );
  ctx.translate(256, 0);
  const contour = tied ? "#492338" : "#292039";
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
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
    const closed =
      expression === "smile" || (expression === "wink" && side === 1);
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
  fill("#d07960", "M-7 347L0 338L-3 351L4 355Z");
  oval("#fff3d7", 2, 339, 3.3, 5);
  if (expression === "smile") {
    fill("#852f3f", "M-43 389Q-5 393 43 389Q30 426 0 427Q-27 426 -43 389");
    fill("#fb9486", "M-28 409Q0 399 26 410Q0 436 -28 409");
    fill("#fff4e5", "M-39 390Q0 394 39 390L34 397Q6 401 -33 397Z");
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
