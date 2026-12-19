import { deckRadius } from "./deck-bounds";
import { Lens } from "./lens";
import { siteName, zones } from "./zones";
import type { Site } from "./atlas";

// The viaduct, exterior shuttle and passenger lens use one track profile.
// Positive distance on the line follows the train's negative tangent.
export const railRadius = deckRadius + 4;
export function skyHarbour(i: number) {
  const scale = 1.3;
  const radius = railRadius + 10 + (i % 3) * 9;
  const y = 1 + Math.sin(i * 53) * 2.7;
  return { radius, y, scale, foot: radius - 4 * scale };
}
export const railHeight = (a: number) =>
  15.5 + 1.6 * Math.sin(2 * a - 0.35) + Math.cos(3 * a + 0.15);
export const railGrade = (a: number) =>
  Math.atan2(
    3.2 * Math.cos(2 * a - 0.35) - 3 * Math.sin(3 * a + 0.15),
    railRadius,
  );

function station(id: Site, angle: number, height: number, detail: string) {
  const zone = zones.find((z) => z.id === id)!;
  return { id, zone, name: siteName(id), angle, height, detail };
}

// Angles are sight lines, independent of the landing pads. A little
// offset from each dome keeps the glazing and room entrance in profile.
export const stops = [
  station(
    "core",
    0.04,
    4.25,
    "Nhìn qua vòng đồng để thấy kho bài viết giữa trạm.",
  ),
  station("desk", 1.08, 3.1, "Sau mái chóp là bàn viết của các tác giả."),
  station("plaza", 2.29, 3.3, "Vườn kính trên cao dẫn vào thư viện."),
  station("sky", 4.01, 2.65, "Lần theo kính thiên văn đến bản đồ tri thức."),
  station("lab", 5.19, 3.75, "Ba tháp cộng hưởng đánh dấu phòng mô phỏng."),
] as const;

const turn = Math.PI * 2;
const rate = 0.116;
const next = (index: number) => (index + 1) % stops.length;
function span(i: number) {
  return (
    stops[next(i)].angle - stops[i].angle + (i === stops.length - 1 ? turn : 0)
  );
}
export type TourState = Readonly<{
  index: number;
  playing: boolean;
  progress: number;
}>;
export function scenicStart(at: { x: number; z: number }) {
  let closest: Site = "core",
    distance = Infinity;
  for (const { id, zone } of stops) {
    const d = Math.hypot(at.x - zone.x, at.z - zone.z);
    if (d < distance) {
      closest = id;
      distance = d;
    }
  }
  return closest;
}

// Count only uninterrupted, visible walking frames. Waiting on a menu,
// a background tab or a sleeping laptop must never trigger a departure.
export const scenicDelay = 90;
export class ScenicIdle {
  private since?: number;
  private previous?: number;

  reset = () => {
    this.since = this.previous = undefined;
  };

  ready(now: number, eligible: boolean) {
    if (!eligible || !Number.isFinite(now)) {
      this.reset();
      return false;
    }
    if (
      this.previous === undefined ||
      now < this.previous ||
      now - this.previous > 1000
    )
      this.since = now;
    this.previous = now;
    return now - (this.since ?? now) >= scenicDelay * 1000;
  }
}

export function scenicRate(playing: boolean, focused: boolean, light: boolean) {
  return playing && focused ? (light ? 12 : 24) : 0;
}

export type TourSession = {
  scenic: boolean;
  snapshot: () => TourState;
  subscribe: (change: () => void) => () => void;
  toggle: () => void;
  select: (index: number) => void;
  close: () => void;
  land: () => void;
  light: () => void;
  pan: (x: number, y: number) => void;
  zoom: (factor: number) => void;
  center: () => void;
};

// No third clock: time only advances when the shared renderer paints.
// The train continues over the seam without a step in position or velocity.
export class Tour {
  readonly lens = new Lens();
  yaw = 0;
  pitch = 0;
  pan(dx: number, dy: number) {
    if (!Number.isFinite(dx + dy)) return;
    // Keep the horizontal angle continuous across north. Every drag adds
    // to the previous one, even after several full turns in either direction.
    this.yaw += (dx * 0.0031) / this.lens.value;
    this.pitch += (dy * 0.0031) / this.lens.value;
  }
  tilt(base: number) {
    // Clamp the total tilt, not just the offset from the moving sightline.
    const pitch = Math.max(-1.49, Math.min(1.49, base + this.pitch));
    this.pitch = pitch - base;
    return pitch;
  }
  center() {
    this.yaw = this.pitch = 0;
    this.lens.reset();
  }
  private segment: number;
  private phase = 0;
  private playing: boolean;
  private state: TourState;
  private listeners = new Set<() => void>();
  constructor(
    site: Site,
    reduced: boolean,
    readonly scenic = false,
  ) {
    this.segment = Math.max(
      0,
      stops.findIndex((s) => s.id === site),
    );
    this.playing = !reduced;
    this.state = { index: this.segment, playing: this.playing, progress: 0.5 };
  }
  snapshot = () => this.state;
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };
  private publish() {
    const index = this.phase < 0.5 ? this.segment : next(this.segment);
    // Only notify React when a visible tick changes, never for each frame.
    const progress = Math.floor(((this.phase + 0.5) % 1) * 80) / 80;
    const last = this.state;
    if (
      last.index === index &&
      last.playing === this.playing &&
      last.progress === progress
    )
      return;
    this.state = { index, playing: this.playing, progress };
    this.listeners.forEach((f) => f());
  }
  select(index: number) {
    if (!Number.isSafeInteger(index)) return;
    this.segment = ((index % stops.length) + stops.length) % stops.length;
    this.phase = 0;
    this.center();
    this.publish();
  }
  toggle() {
    this.playing = !this.playing;
    this.publish();
  }
  advance(seconds: number) {
    if (!this.playing || !Number.isFinite(seconds) || seconds <= 0)
      return false;
    // Integrate over a bounded step so a restored tab never skips a stop.
    const step = Math.min(0.1, seconds) * (this.scenic ? turn / 180 : rate);
    const angle = span(this.segment);
    const traveled = this.phase * angle + step;
    const arrived = traveled >= angle;
    if (arrived) {
      this.segment = next(this.segment);
      this.phase = (traveled - angle) / span(this.segment);
    } else this.phase = traveled / angle;
    // The scenic lens has no ticket, progress ring or station bell.
    if (!this.scenic) this.publish();
    return arrived;
  }
  // Slight slow-down in front of each landmark. Avoid sudden pans through
  // the long arc between the conservatory and observatory.
  get angle() {
    const t = this.phase;
    return -(
      stops[this.segment].angle +
      span(this.segment) * (t - (0.52 * Math.sin(turn * t)) / turn)
    );
  }
  // A continuous three-minute aerial shot. Rise to reveal the bridges,
  // then move closer to the dome and gardens above the train.
  eye(position: { set: (x: number, y: number, z: number) => unknown }) {
    const a = this.angle;
    const r = this.scenic
      ? railRadius + 5 - 13 * Math.sin(3 * a + 0.8)
      : railRadius - 1.14;
    const y = this.scenic
      ? 37 + 8 * Math.cos(2 * a - 0.45) + 3 * Math.sin(5 * a)
      : railHeight(a) + 1.57;
    position.set(Math.sin(a) * r, y, Math.cos(a) * r);
  }
  aim(target: { set: (x: number, y: number, z: number) => unknown }) {
    const a = stops[this.segment],
      b = stops[next(this.segment)];
    const p = this.phase;
    const f = p * p * (3 - 2 * p);
    target.set(
      a.zone.x + (b.zone.x - a.zone.x) * f,
      a.height + (b.height - a.height) * f,
      a.zone.z + (b.zone.z - a.zone.z) * f,
    );
  }
}
