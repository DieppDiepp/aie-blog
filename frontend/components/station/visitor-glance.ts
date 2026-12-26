import { MathUtils, Vector3 } from "three";

const smooth = MathUtils.smootherstep;
// Quicker on the way down. Leave the lids closed long enough for a
// complete blink to be visible even at the plaza's 24 Hz idle cadence.
export function lidFrame(age: number) {
  if (age <= 0 || age >= 0.224) return 0;
  return Math.round(4 * Math.min(1, age / 0.078, (0.224 - age) / 0.099));
}
const intervals = [3.75, 5.12, 2.86, 4.55, 3.27];

// A gaze is entirely local to the skeleton. Eyes acquire the lens first,
// then the head catches up. Neither can turn the player or adjust the camera.
export class Glance {
  readonly eyes = new Vector3();
  yaw = 0;
  pitch = 0;
  reply = 0;
  pulse = 0;
  private idle = 0;
  private blink = -2.34;
  private sequence = 0;
  reset() {
    this.eyes.set(0, 0, 0);
    this.yaw = this.pitch = this.reply = this.pulse = 0;
    this.idle = this.sequence = 0;
    this.blink = -2.34;
  }
  step(
    dt: number,
    azimuth: number,
    still: boolean,
    guide: boolean,
    reduce: boolean,
    flight = 0,
  ) {
    if (reduce) {
      this.reset();
      return;
    }
    dt = MathUtils.clamp(dt, 0, 0.1);
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.idle = still ? this.idle + dt : 0;
    this.blink += dt;
    if (this.blink >= 0.224) {
      this.blink -= intervals[this.sequence];
      this.sequence = (this.sequence + 1) % intervals.length;
    }
    const rel = Math.atan2(Math.sin(azimuth), Math.cos(azimuth));
    const front = 1 - smooth(Math.abs(rel), 0.8, 1.48);
    const settle = smooth(this.idle, 0.21, 0.72);
    // From behind, the hovering guide is just to her right. A short
    // glance cues an answering nod and a quick blink of its light bars.
    const t = this.idle % 13.7;
    const back = guide ? smooth(Math.abs(rel), 2.72, 3.06) : 0;
    const glance = back * smooth(t, 3.85, 4.06) * (1 - smooth(t, 5.22, 5.48));
    const nod = back * smooth(t, 4.12, 4.53) * (1 - smooth(t, 5.46, 5.99));
    this.reply += (nod - this.reply) * ease(12);
    this.pulse = back * smooth(t, 4.63, 4.72) * (1 - smooth(t, 4.78, 4.91));
    const desired = settle * front * rel;
    const turn = MathUtils.clamp(desired * 0.5, -0.35, 0.35) + glance * 0.47;
    // Counter-rotate the eyes as the head turns, with a short fixation
    // break instead of mechanically following every change in azimuth.
    const shift = front * smooth(t, 6.42, 6.54) * (1 - smooth(t, 7.16, 7.31));
    const horizontal = MathUtils.clamp(
      (desired - this.yaw) * 1.74 + glance * 1.64 - shift * 0.46,
      -1,
      1,
    );
    const vertical =
      (0.49 * flight - 0.32) * glance + 0.13 * front * settle - 0.21 * shift;
    this.eyes.x += (horizontal - this.eyes.x) * ease(27);
    this.eyes.y += (vertical - this.eyes.y) * ease(23);
    this.eyes.z = lidFrame(this.blink);
    this.yaw += (turn - this.yaw) * ease(still ? 6.7 : 15);
    this.pitch +=
      ((0.119 - 0.26 * flight) * glance + 0.047 * shift - this.pitch) * ease(8.1);
  }
}
