// Stride zero plants the positive-side boot. Keep floor sounds and
// water contact on that same boot even if the rig changes limb order.
export function plantedLeg<L extends { s: number }>(
  limbs: readonly L[],
  step: number,
) {
  const side = step % 2 ? -1 : 1;
  return limbs[0].s === side ? limbs[0] : limbs[1];
}

// Distance in metres per complete left/right cycle. Scale the cycle down
// for light stick input and the last few steps of a route. Cap cadence
// at 17 rad/s when sprinting by extending the aerial part of the stride.
export function cycleLength(speed: number) {
  return Math.max(
    Math.min((2 * Math.PI) / 1.94, 0.38 + speed * 0.68),
    speed * ((2 * Math.PI) / 17),
  );
}

export function supportFraction(speed: number) {
  return Math.min(
    0.565,
    (0.59 + 0.24 * Math.min(1, speed / 4.5)) / cycleLength(speed),
  );
}

// Same pose keys at every pace. Map the first 26% to the full support
// interval and use the rest for toe-off, knee recovery and heel strike.
// Columns are phase, longitudinal position, sole clearance and toe pitch.
const keys = [
  [0, 0.37, 0, -0.16],
  [0.105, 0.37 - (0.82 * 0.105) / 0.26, 0, 0],
  [0.19, 0.37 - (0.82 * 0.19) / 0.26, 0, 0.26],
  [0.26, -0.45, 0, 0.67],
  // Release the rear foot before lifting the heel. The toe roll already
  // raises the ankle, so carry the shin forward in a shallow arc instead
  // of holding the sole nearly vertical behind the calf.
  [0.43, -0.58, 0.158, 1.01],
  [0.55, -0.45, 0.294, 1.205],
  [0.69, -0.067, 0.172, 0.78],
  [0.815, 0.31, 0.097, 0.18],
  [0.938, 0.465, 0.043, -0.19],
  [1, 0.37, 0, -0.16],
];

// Periodic monotone Hermite interpolation. Never let the boot overshoot
// a heel strike or let the knee snap at an extremum of the swing.
const slopes = keys.map((b, i) => {
  const a = keys[i - 1] ?? keys[keys.length - 2],
    c = keys[i + 1] ?? keys[1];
  return b.map((value, j) => {
    const left = (value - a[j]) / (b[0] - a[0] + Number(i === 0));
    const right =
      (c[j] - value) / (c[0] - b[0] + Number(i === keys.length - 1));
    return left * right > 0 ? (2 * left * right) / (left + right) : 0;
  });
});
function sample(i: number, t: number, j: number) {
  const a = keys[i - 1],
    b = keys[i];
  const h = b[0] - a[0],
    f = (t - a[0]) / h;
  return (
    a[j] +
    (b[j] - a[j]) * f * f * (3 - 2 * f) +
    h * f * (1 - f) * ((1 - f) * slopes[i - 1][j] - f * slopes[i][j])
  );
}

export type Foot = { forward: number; lift: number; pitch: number };
export function strideFoot(
  foot: Foot,
  phase: number,
  speed: number,
  spring = 0,
) {
  const support = supportFraction(speed);
  const t =
    phase <= support
      ? (0.26 * phase) / support
      : 0.26 + (0.74 * (phase - support)) / (1 - support);
  let i = 1;
  while (i < keys.length - 1 && t > keys[i][0]) i++;
  const weight = Math.min(1, speed / 4.5);
  foot.forward =
    ((phase <= support ? 0.37 - (0.82 * phase) / support : sample(i, t, 1)) *
      support *
      cycleLength(speed)) /
    0.82;
  // Keep the recovery low at walking pace. Let the toe trail behind
  // the knee before adding a higher heel flick at running speed.
  const roll = weight * weight;
  foot.pitch = sample(i, t, 3) * (0.3 + 0.7 * roll);
  foot.lift = sample(i, t, 2) * (0.075 + 0.79 * roll * weight);
  if (spring && t > 0.26) {
    // The back foot pushes away, then the leading knee carries a
    // pointed toe forward. Unroll to the same heel strike before landing.
    const push = Math.max(0, 1 - ((t - 0.39) / 0.13) ** 2);
    const point = Math.max(0, 1 - ((t - 0.805) / 0.163) ** 2);
    foot.pitch += spring * (0.084 * push * push + 0.34 * point * point);
    foot.lift += spring * (0.041 * push * push + 0.031 * point * point);
  }
}

// Project the segmented tread and the wider rim of the sole onto the
// deck normal. The ankle rises as the boot rolls from heel to toe.
export function ankleHeight(pitch: number) {
  const sin = Math.sin(pitch),
    cos = Math.cos(pitch);
  return Math.max(
    0.112 * cos + (sin < 0 ? -0.078 : 0.182) * sin,
    0.105 * cos + (sin < 0 ? -0.099 : 0.213) * sin,
    0.076 * cos + 0.221 * sin,
  );
}

// Remember the contact pose when movement ends. Smoothly changing gait
// speed all the way to zero would rewind the swing and drag both boots
// along the ground. Recover the unloaded foot first, then lift and
// gather the planted one. Never feed this visual correction into physics.
export class Footstep implements Foot {
  forward: number;
  lift = 0;
  pitch = 0;
  private readonly rest: number;
  private driving = false;
  private age = 1;
  private delay = 0;
  private launching = false;
  gathered = 1;
  private start = { forward: 0, lift: 0, pitch: 0, gathered: 1 };

  constructor(side: number) {
    this.forward = this.rest = 0.009 * side;
  }

  reset() {
    this.driving = this.launching = false;
    this.age = this.gathered = 1;
    this.forward = this.rest;
    this.lift = this.pitch = 0;
  }

  step(
    phase: number,
    speed: number,
    driving: boolean,
    travel: number,
    dt: number,
    spring = 0,
  ) {
    if (this.driving !== driving) {
      this.driving = driving;
      this.age = 0;
      // A stop can leave the stride clock anywhere. Hold the trailing
      // foot through the first weight transfer, whichever side it is.
      this.launching = driving && this.gathered === 1 && travel > 0;
      this.delay = !driving && this.lift < 0.018 ? 0.055 : 0;
      if (this.launching && phase >= 0.11 && phase < 0.61) this.delay = 0.05;
      this.start.gathered = this.gathered;
      this.start.forward = this.forward;
      this.start.lift = this.lift;
      this.start.pitch = this.pitch;
    }
    if (driving) strideFoot(this, phase, speed, spring);
    else {
      this.forward = this.rest;
      this.lift = this.pitch = 0;
    }
    const duration = this.launching ? 0.14 : driving ? 0.082 : 0.154;
    this.age += dt;
    this.gathered = driving ? 0 : 1;
    const settled = this.age >= duration + this.delay;
    if (this.launching) {
      // Keep the original contact in deck space. The stored phase can
      // ask for a rear swing before the hips have even passed this foot.
      // Round the join to the moving target over a wider arc in the air.
      this.start.forward -= Math.max(0, travel);
      const gap = this.forward - this.start.forward;
      const radius = 0.035 + 1.45 * this.lift;
      if (gap < radius) {
        const reach = Math.max(0, gap + radius);
        this.forward = this.start.forward + (reach * reach) / (4 * radius);
      } else if (settled) this.launching = false;
    }
    if (settled) return;
    const t = Math.max(0, (this.age - this.delay) / duration);
    const f = this.launching
      ? t * (1.5 - 0.5 * t * t)
      : t * t * (3 - 2 * t);
    // Gather each ankle during its own recovery, after it releases
    // the ground. Resume from the current width on a quick reversal.
    this.gathered =
      this.start.gathered + (this.gathered - this.start.gathered) * f;
    if (!driving) this.start.forward -= travel;
    const distance = Math.abs(this.start.forward - this.forward);
    this.forward = this.start.forward + (this.forward - this.start.forward) * f;
    this.pitch = this.start.pitch + (this.pitch - this.start.pitch) * f;
    this.lift =
      this.start.lift +
      (this.lift - this.start.lift) * f +
      Math.min(0.054, distance * 0.21) * 16 * t * t * (1 - t) * (1 - t);
  }
}
