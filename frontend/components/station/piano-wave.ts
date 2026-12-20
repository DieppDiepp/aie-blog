import { assembly } from "./assembly";

export const rate = 24000;
export type WaveRequest = { key: number; frames: number };
// Build one small soundboard sample per minor third, only when called for.
// Each decaying partial uses a second-order recurrence. The upper strings
// stretch out of tune slightly, and paired strings beat against each other.
export function synthesize(data: Float32Array, key: number) {
  assembly(renderWave(data, key)).finish();
}

// On the local fallback yield between harmonics, outside the recurrence.
export function* renderWave(data: Float32Array, key: number) {
  const hz = 440 * 2 ** ((key - 69) / 12);

  function partial(f: number, level: number, decay: number, phase = 0) {
    if (f >= rate * 0.43) return;
    const step = (2 * Math.PI * f) / rate;
    const r = Math.exp(-decay / rate);
    const a = 2 * Math.cos(step) * r,
      b = r * r;
    let first = (level * Math.sin(phase - step)) / r;
    let second = level * Math.sin(phase);
    const frames = Math.min(data.length, Math.ceil((6 * rate) / decay));
    for (let j = 0; j < frames; j++) {
      data[j] += second;
      const next = second * a - first * b;
      first = second;
      second = next;
    }
  }
  const strengths = [
    1, 0.55, 0.33, 0.17, 0.14, 0.059, 0.018, 0.011, 0.033, 0.026, 0.017, 0.013,
  ];
  const bright = Math.min(1, 275 / hz);
  for (const [i, value] of strengths.entries()) {
    const h = i + 1;
    const f = hz * h * Math.sqrt(1 + 0.00022 * (h * h - 1));
    const level = 0.287 * value * (i ? 0.33 + 0.67 * bright : 1);
    const decay = 1 + 0.0013 * hz + i * (0.41 + 0.00069 * hz);
    const phase = 2.16 * Math.sin(h * 5.7 + key * 0.31);
    partial(f, level, decay, phase);
    yield;
    if (i < 3) partial(f * 1.0014, level * 0.36, decay * 1.14, phase + 0.41);
    // Fast energy transfer from the hammer into the shorter modes.
    partial(f * 0.9988, level * 0.55, decay + 17, phase - 0.54);
    yield;
  }
  partial(hz * 0.5, 0.044, 19);
  partial(118, 0.09, 27, 0.4);
  partial(196, 0.062, 21);
  partial(370, 0.06, 32);
  let seed = key,
    wood = 0;
  for (let i = 0; i < rate * 0.045; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const attack = Math.min(1, i / (rate * 0.002));
    const weight = 1 - i / (rate * 0.045);
    wood += 0.45 * (seed / 4294967296 - 0.5 - wood);
    data[i] = (data[i] + wood * 0.083 * weight ** 3) * attack;
  }
  yield;
  for (let i = 0; i < data.length; i += 8192) {
    reflections(data, i, Math.min(i + 8192, data.length));
    yield;
  }
  normalize(data);
  return data;
}

function reflections(data: Float32Array, start: number, end: number) {
  // Sparse early room reflections have no run-time effect node or timer.
  for (let i = start; i < end; i++) {
    if (i >= 353) data[i] += 0.118 * data[i - 353];
    if (i >= 929) data[i] -= 0.093 * data[i - 929];
    if (i >= 1423) data[i] += 0.089 * data[i - 1423];
    if (i >= 2473) data[i] += 0.061 * data[i - 2473];
  }
}

function normalize(data: Float32Array) {
  let peak = 0.7;
  for (let i = 0; i < Math.min(data.length, rate * 0.28); i++)
    peak = Math.max(peak, Math.abs(data[i]));
  for (let i = 0; i < data.length; i++) data[i] *= 0.82 / peak;
}
