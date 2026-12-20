import type { Interior } from "./room-layout";

export type Footing = Interior | "deck" | "water";

// Frequency of the floor's low knock, resonance, decay in seconds,
// and the bandwidth of the brief contact transient.
const materials = {
  deck: [136, 421, 0.019, 0.51],
  desk: [108, 242, 0.028, 0.29], // walnut boards
  lab: [161, 843, 0.042, 0.69], // steel panels
  plaza: [142, 538, 0.015, 0.39], // polished stone
  sky: [128, 672, 0.052, 0.48], // the hollow brass platform
  water: [94, 286, 0.018, 0.32],
} as const;

// Bake once per surface on first use. A single mono source can replay
// the heel, sole and short reflections at the planted foot's speed.
export function footfall(ctx: BaseAudioContext, surface: Footing) {
  const rate = 22050;
  const wet = surface === "water";
  const [body, ring, decay, brightness] = materials[surface];
  const buffer = ctx.createBuffer(
    1,
    Math.ceil(rate * (wet ? 0.176 : 0.112)),
    rate,
  );
  const samples = buffer.getChannelData(0);
  // Damped resonator. No trigonometry in the sample loop.
  function knock(start: number, hz: number, volume: number, seconds: number) {
    const angle = (Math.PI * 2 * hz) / rate;
    const damping = Math.exp(-1 / (seconds * rate));
    const a = 2 * Math.cos(angle) * damping,
      b = damping * damping;
    let prev = -volume * Math.sin(angle),
      value = 0;
    const end = Math.min(
      samples.length,
      Math.ceil((start + seconds * 7) * rate),
    );
    for (let i = Math.round(start * rate); i < end; i++) {
      samples[i] += value;
      const next = a * value - b * prev;
      prev = value;
      value = next;
    }
  }
  // One rounded contact, with the ball of the foot settling into
  // the same pulse. Short inharmonic modes replace the double clack.
  knock(0, body * 0.91, 0.168, 0.014);
  knock(0.0012, body * 1.57, 0.083, 0.008);
  knock(0.002, ring, wet ? 0.018 : 0.032, Math.min(0.018, decay * 0.62));
  knock(0.009, body * 0.68, 0.067, 0.011);
  if (wet) {
    knock(0.032, 495, 0.036, 0.01);
    knock(0.067, 827, 0.019, 0.008);
    knock(0.095, 669, 0.014, 0.007);
  }
  let seed = body,
    low = 0,
    high = 0;
  const length = Math.ceil(rate * (wet ? 0.125 : 0.026));
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 22695477) + 1) >>> 0;
    high += brightness * 0.58 * (seed / 2147483648 - 1 - high);
    low += 0.04 * (high - low);
    const t = i / length;
    const touch = wet ? 0.52 * t : 0.092;
    samples[i] += (high - low) * touch * (1 - t) ** 2;
    // A two-millisecond attack keeps the very first sample silent.
    if (i < 44) samples[i] *= i / 44;
  }
  // Release the longest metal and brass resonances without a click.
  for (let i = 0; i < 220; i++) samples[samples.length - 1 - i] *= i / 220;
  return buffer;
}
