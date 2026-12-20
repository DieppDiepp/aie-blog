import type { PerspectiveCamera } from "three";
import type { MusicTheme } from "./score";
export type Avatar = "male" | "female";
export type WalkOptions = {
  voice: number;
  musicTheme: MusicTheme;
  musicVolume: number;
  pianoVolume: number;
  sensitivity: number;
  inverted: boolean;
  tap: boolean;
  labels: boolean;
  steady: boolean;
  autoScenic: boolean;
  framing: "left" | "center" | "right";
  quality: "light" | "auto" | "sharp";
};
export const defaults: WalkOptions = {
  voice: 75,
  musicTheme: "interstellar",
  musicVolume: 80,
  pianoVolume: 80,
  sensitivity: 100,
  inverted: false,
  tap: true,
  labels: true,
  steady: false,
  autoScenic: false,
  framing: "center",
  quality: "auto",
};
const key = "aie.walk.options.v1";
function volume(value: unknown, fallback: number, min = 0) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(100, Math.round(value)))
    : fallback;
}
export function walkOptions(value: unknown): WalkOptions {
  const v = (
    value && typeof value === "object" ? value : {}
  ) as Partial<WalkOptions>;
  return {
    voice: volume(v.voice, defaults.voice),
    musicTheme: v.musicTheme === "nocturne" ? "nocturne" : defaults.musicTheme,
    musicVolume: volume(v.musicVolume, defaults.musicVolume, 5),
    pianoVolume: volume(v.pianoVolume, defaults.pianoVolume),
    sensitivity:
      typeof v.sensitivity === "number" && Number.isFinite(v.sensitivity)
        ? Math.min(180, Math.max(40, Math.round(v.sensitivity / 5) * 5))
        : 100,
    inverted: v.inverted === true,
    tap: v.tap !== false,
    labels: v.labels !== false,
    steady: v.steady === true,
    autoScenic: v.autoScenic === true,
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
  if (quality === "sharp")
    return { cap: 2, pixels: coarse ? 2450000 : 3686400 };
  return { cap: coarse ? 1.5 : 1.35, pixels: coarse ? 1536000 : 2304000 };
}
// The stand renders just one character. Portrait photos are demand-driven.
// Keep the walking budget independent, including its learned motion level.
export function portraitRatio(width: number, height: number, device: number) {
  return Math.min(
    2.5,
    Math.max(1.25, device),
    Math.sqrt(3686400 / Math.max(1, width * height)),
  );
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

// Keep only the most recent motion intervals, locally. Nothing is sampled
// on a timer. Only opening the controls computes or displays a summary.
export class WalkMeter {
  private intervals = new Float32Array(240);
  private count = 0;
  private cursor = 0;
  private quality?: WalkOptions["quality"];
  private width = 0;
  private height = 0;

  record(
    ms: number,
    width: number,
    height: number,
    quality: WalkOptions["quality"],
  ) {
    if (!(ms > 0) || !Number.isFinite(ms)) return;
    if (quality !== this.quality) {
      this.count = this.cursor = 0;
      this.quality = quality;
    }
    this.width = width;
    this.height = height;
    this.intervals[this.cursor] = ms;
    this.cursor = (this.cursor + 1) % this.intervals.length;
    if (this.count < this.intervals.length) this.count++;
  }

  snapshot() {
    if (this.count < 12 || !this.quality) return;
    let elapsed = 0,
      longest = 0,
      samples = 0;
    while (samples < this.count && elapsed < 5000) {
      const i =
        (this.cursor + this.intervals.length - 1 - samples) %
        this.intervals.length;
      const ms = this.intervals[i];
      elapsed += ms;
      longest = Math.max(ms, longest);
      samples++;
    }
    if (Math.round(elapsed) < 500) return;
    return {
      quality: this.quality,
      width: this.width,
      height: this.height,
      seconds: elapsed / 1000,
      rate: Math.round((samples * 1000) / elapsed),
      longest: Math.round(longest),
    };
  }
}

export type AdjustSession = {
  motion?: ReturnType<WalkMeter["snapshot"]>;
  stationary?: ReturnType<WalkMeter["snapshot"]>;
  exhibit: import("./model-stand").StageHost;
  current: WalkOptions;
  preview: (value: WalkOptions) => void;
  close: (changes?: WalkOptions, scenic?: boolean) => void;
};
