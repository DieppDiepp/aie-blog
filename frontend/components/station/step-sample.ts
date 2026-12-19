import type { Interior } from "./room-layout";

export type Footing = Interior | "deck" | "water";

// Frequency of the floor's low knock, resonance, decay in seconds,
// and the brightness of the sole brushing against the surface.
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
    Math.ceil(rate * (wet ? 0.22 : 0.18)),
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
  knock(0, body, 0.164, 0.016);
  knock(0.001, ring, wet ? 0.027 : 0.049, decay);
  knock(0.026, body * 0.78, 0.078, 0.012);
  if (wet) {
    knock(0.037, 495, 0.048, 0.012);
    knock(0.079, 827, 0.029, 0.009);
    knock(0.119, 669, 0.022, 0.009);
  } else knock(0.027, ring * 1.62, 0.018, decay * 0.6);

  let seed = body,
    low = 0,
    high = 0;
  const length = rate * (wet ? 0.19 : 0.082);
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 22695477) + 1) >>> 0;
    high += brightness * (seed / 2147483648 - 1 - high);
    low += 0.08 * (high - low);
    const t = i / length;
    const brush = wet ? t * 1.7 : 0.185;
    samples[i] += (high - low) * brush * Math.min(1, i / 25) * (1 - t) ** 2;
  }
  // Release the longest metal and brass resonances without a click.
  for (let i = 0; i < 220; i++) samples[samples.length - 1 - i] *= i / 220;
  return buffer;
}
