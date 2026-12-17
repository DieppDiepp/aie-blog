import type { PerspectiveCamera } from "three";
export type Avatar = "male" | "female";
export type WalkOptions = {
  avatar: Avatar;
  sensitivity: number;
  inverted: boolean;
  tap: boolean;
  labels: boolean;
  steady: boolean;
  framing: "left" | "center" | "right";
  quality: "light" | "auto" | "sharp";
};
export const defaults: WalkOptions = {
  avatar: "male",
  sensitivity: 100,
  inverted: false,
  tap: true,
  labels: true,
  steady: false,
  framing: "center",
  quality: "auto",
};
const key = "aie.walk.options.v1";
export function walkOptions(value: unknown): WalkOptions {
  const v = (
    value && typeof value === "object" ? value : {}
  ) as Partial<WalkOptions>;
  return {
    avatar: v.avatar === "female" ? "female" : "male",
    sensitivity:
      typeof v.sensitivity === "number" && Number.isFinite(v.sensitivity)
        ? Math.min(180, Math.max(40, Math.round(v.sensitivity / 5) * 5))
        : 100,
    inverted: v.inverted === true,
    tap: v.tap !== false,
    labels: v.labels !== false,
    steady: v.steady === true,
    framing:
      v.framing === "left" || v.framing === "right" ? v.framing : "center",
    quality:
      v.quality === "sharp" || v.quality === "light" ? v.quality : "auto",
  };
}
let transient: WalkOptions | undefined;
export function loadOptions() {
  if (transient) return { ...transient };
  try {
    return walkOptions(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return { ...defaults };
  }
}
export function saveOptions(value: WalkOptions) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    transient = undefined;
    return true;
  } catch {
    transient = { ...value };
    return false;
  }
}
export function displayLimit(quality: WalkOptions["quality"], coarse: boolean) {
  if (quality === "light") return { cap: 0.85, pixels: 1000000 };
  if (quality === "sharp") return { cap: coarse ? 1.35 : 1.5, pixels: 2450000 };
  return { cap: coarse ? 1 : 1.25, pixels: 2000000 };
}
// Use an off-axis frustum. The collision boom, yaw, floor picking and
// avatar heading still use the same world coordinates.
export function composeWalk(
  camera: PerspectiveCamera,
  frame: WalkOptions["framing"],
  width: number,
  height: number,
) {
  const sign = frame === "left" ? 1 : frame === "right" ? -1 : 0;
  const shift = sign * Math.min(0.143, 0.09 + (0.04 * width) / height);
  camera.aspect = width / height;
  if (!shift) camera.clearViewOffset();
  else camera.setViewOffset(width, height, width * shift, 0, width, height);
}

export type AdjustSession = {
  exhibit: import("./model-stand").StageHost;
  current: WalkOptions;
  preview: (value: WalkOptions) => void;
  close: (changes?: WalkOptions) => void;
};
