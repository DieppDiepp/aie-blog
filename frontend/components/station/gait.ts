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

// Leave the knee a little flex at each end of the step. A straight leg
// makes the heel bounce on approach, especially at low stick speeds.
// The support distance levels off as the stride reaches running pace.
export function supportFraction(speed: number) {
  return supportAt(Math.min(1, speed / 4.5), cycleLength(speed));
}

function supportAt(weight: number, length: number) {
  return Math.min(0.565, (0.8 - 0.42 * (1 - weight) ** 2) / length);
}

// Same pose keys at every pace. Map the first 26% to the full support
// interval and use the rest for toe-off, knee recovery and heel strike.
// Columns are phase, longitudinal position, sole clearance and toe pitch.
const toeOff = 0.26,
  heelPeak = 0.55,
  approach = 0.815;
const keys = [
  [0, 0.37, 0, -0.16],
  [0.105, 0.37 - (0.82 * 0.105) / toeOff, 0, 0],
  [0.19, 0.37 - (0.82 * 0.19) / toeOff, 0, 0.26],
  [toeOff, -0.45, 0, 0.67],
  // Release the rear foot before lifting the heel. The toe roll already
  // raises the ankle, so carry the shin forward in a shallow arc instead
  // of holding the sole nearly vertical behind the calf. Delay the
  // point until the knee has folded, keeping the same heel apex.
  [0.43, -0.535, 0.158, 0.83],
  [heelPeak, -0.45, 0.28, 1.05],
  [0.69, -0.067, 0.172, 0.735],
  [approach, 0.31, 0.097, 0.18],
  [0.95, 0.4, 0.036, -0.18],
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
function sample(i: number, j: number, mix: number, start: number, end: number) {
  const a = keys[i - 1][j];
  return (
    a +
    (keys[i][j] - a) * mix +
    start * slopes[i - 1][j] -
    end * slopes[i][j]
  );
}

// The ground moves past the hips at a different rate in swing time
// for each pace. Match that velocity at both ends of the planted step.
function swingReach(i: number, f: number, span: number, support: number) {
  const landing = i === keys.length - 1;

  // Measure outwards from contact to the nearest turning point. A
  // rational quadratic keeps the reach between those keys even when
  // the ground tangent is steep. Its slope at the turning point is zero.
  const contact = keys[landing ? i : i - 1];
  const peak = keys[landing ? i - 1 : i];
  const distance = peak[1] - contact[1];
  const u = landing ? 1 - f : f;
  const slope =
    (0.82 * (1 - support) * span) / ((1 - toeOff) * support * Math.abs(distance));
  const weight = u * (u + slope * (1 - u));
  return contact[1] + (distance * weight) / (weight + (1 - u) ** 2);
}

export type Foot = {
  forward: number;
  lift: number;
  pitch: number;
  rollWeight: number;
};
export function strideFoot(
  foot: Foot,
  phase: number,
  speed: number,
  spring = 0,
) {
  const length = cycleLength(speed);
  const weight = Math.min(1, speed / 4.5);
  const support = supportAt(weight, length);
  const t =
    phase <= support
      ? (toeOff * phase) / support
      : toeOff + ((1 - toeOff) * (phase - support)) / (1 - support);
  let i = 1;
  while (i < keys.length - 1 && t > keys[i][0]) i++;
  // Pitch, lift and reach use the same interval and Hermite weights.
  const span = keys[i][0] - keys[i - 1][0];
  const f = (t - keys[i - 1][0]) / span;
  const mix = f * f * (3 - 2 * f);
  const tangent = span * f * (1 - f);
  const start = tangent * (1 - f),
    end = tangent * f;
  let reach: number;
  if (phase <= support) reach = 0.37 - (0.82 * phase) / support;
  else if (keys[i - 1][0] === toeOff || i === keys.length - 1)
    reach = swingReach(i, f, span, support);
  else reach = sample(i, 1, mix, start, end);
  // Forward is the planted reference on the deck. Allow the ankle to
  // roll over it through support, release by peak recovery, then restore
  // the heel pivot on approach. Use pose time even for a short step.
  const free =
    t <= toeOff
      ? 0
      : Math.min(1, (t - toeOff) / (heelPeak - toeOff), (1 - t) / (1 - approach));
  foot.rollWeight = 1 - free * free * (3 - 2 * free);
  foot.forward = (reach * support * length) / 0.82;
  // Keep the recovery low at walking pace. Let the toe trail behind
  // the knee before adding a higher heel flick at running speed.
  const roll = weight * weight;
  foot.pitch = sample(i, 3, mix, start, end) * (0.3 + 0.7 * roll);
  foot.lift = sample(i, 2, mix, start, end) * (0.11 + 0.755 * roll * weight);
  if (spring && t > toeOff) {
    // The back foot pushes away before the leading knee swings through.
    const push = Math.max(0, 1 - ((t - 0.39) / 0.13) ** 2);
    // Start pointing as the heel rises. A late, symmetric pulse made
    // the heel dip and kick up again in the rear camera. Release the
    // point faster than it builds so the heel still lands on time.
    const offset = t - 0.79;
    const point = Math.max(0, 1 - (offset / (offset < 0 ? 0.275 : 0.175)) ** 2);
    const accent = point * point;
    foot.pitch += spring * (0.035 * push * push + 0.32 * accent);
    foot.lift += spring * (0.041 * push * push + 0.028 * accent);
  }
}

// Positions of the last ball pad and the lowest toe pad on the foot mesh.
// As the foot rolls forward, it pivots about the ball until the short
// edge between these two pads lies flat, then about the toe.
const ballZ = 0.176,
  toeZ = 0.209;
export const ballDepth = 0.112;
// Local heel supports shared by the mesh, gait, hillside, pedal and shadow.
// The rounded rim takes over from the flat pad as the toes lift.
export const heelPad = -0.042,
  heelRim = -0.06,
  heelDepth = 0.105;
// The planted knee is slightly flexed even in the neutral portrait.
export const standingHip = 1.004;
export const legSegment = 0.45;
const toeDepth = 0.107;
const padRun = toeZ - ballZ;
const padRise = ballDepth - toeDepth;
const edge = Math.hypot(padRun, padRise);

// Keep the toe facing along the path instead of twisting it at the ankle.
// Lead the turn from a point 5 cm ahead of the ankle, near the centre of
// the roll. The remaining lateral motion is small even at heel strike.
export const turnPivot = 0.05;

export function arcInset(f: number, curvature: number, side: number) {
  // For distance f from the hips, the arc departs from its tangent by
  // curvature * f² / 2. The loaded pad adds its own lever arm. Integrate
  // that arm over the step, switching pads near f = +35 mm and -90 mm.
  const pad = Math.min(
    heelPad * f + 0.035 * (ballZ - heelPad),
    ballZ * f,
    toeZ * f + 0.003,
  );
  // Centre the arc, bound the free heel and leave clearance between
  // the two soles as the inside leg takes a shorter step.
  const arc = Math.min(0.027, 0.5 * f * f + pad - turnPivot * f) - 0.008;
  return curvature * arc + side * 0.012 * Math.abs(curvature);
}

// A point at (y=-depth, z) moves back by depth*sin + z*(1-cos)
// around a fixed ankle. Move the ankle forward by that same distance.
// At the toe pivot, include the extra length of the edge now on deck.
export function ankleTravel(sin: number, cos: number) {
  const arc = 1 - cos;
  if (sin < 0) return ballDepth * sin + heelPad * arc;
  if (sin * edge < padRise) return ballDepth * sin + ballZ * arc;
  return toeDepth * sin + toeZ * arc + (edge - padRun);
}

// Project the segmented tread and the wider rim of the sole onto the
// deck normal. The ankle rises as the boot rolls from heel to toe.
export function ankleHeight(pitch: number) {
  return soleHeight(Math.sin(pitch), Math.cos(pitch));
}

export function soleHeight(sin: number, cos: number) {
  return Math.max(
    ballDepth * cos + (sin < 0 ? heelPad : 0.182) * sin,
    sin < 0 ? heelDepth * cos + heelRim * sin : 0.105 * cos + 0.213 * sin,
    0.076 * cos + 0.221 * sin,
  );
}

// A reversal needs a short step on the trailing toe. The walker can
// change direction immediately. Only the visible rig takes this arc,
// without resetting the ordinary distance-based stride underneath it.
export class PivotStep {
  side = 0;
  lag = 0;
  weight = 0;
  lift = 0;
  reach = 0;
  private age = 0;

  reset() {
    this.side = this.age = this.lag = this.weight = this.lift = this.reach = 0;
  }

  step(
    dt: number,
    previous: number,
    heading: number,
    aim: number,
    dx: number,
    dz: number,
  ) {
    if (!dt) return;
    const loaded = this.weight === 1;
    this.age += dt;
    // Gather for 62 ms, stay over the toe until 100 ms and unfold
    // over the next 100 ms. Both transfers clear the paving.
    const gather = 0.062;
    const t = Math.max(0, Math.min(1, this.age / gather, (0.2 - this.age) / 0.1));
    this.weight = t * t * (3 - 2 * t);
    this.lift = 4 * t * (1 - t);

    // Follow the shortest arc. Leave out the usual steering lead until
    // the legs open again, so the body doesn't recoil past its target.
    const angle = (t ? heading : aim) - previous;
    const rotation = Math.atan2(Math.sin(angle), Math.cos(angle));
    // Sample the angular speed ramp at mid-frame. Brake over the
    // remaining arc using v² = 2aθ to ease into the exit heading.
    const peak = 26;
    const cap = 10 + (peak - 10) * Math.min(1, (this.age - dt / 2) / gather);
    const limit = Math.min(cap, Math.sqrt(2 * 525 * Math.abs(rotation))) * dt;
    const turn = Math.max(-limit, Math.min(limit, rotation));
    this.lag = (t ? aim - heading : 0) + (rotation - turn);
    if (!t && !this.lag) {
      this.reset();
      return;
    }

    if (loaded && t === 1) {
      // Transform the loaded toe into the new local frame. At this
      // pitch the pad is on the inner edge, about 4 cm inboard of
      // the ankle. Keep the ankle on its own lane.
      const yaw = aim - this.lag;
      const travel = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const toe =
        (this.reach + toeZ) * Math.cos(turn) +
        this.side * 0.016 * Math.sin(turn) -
        travel;
      this.reach = Math.max(-0.585, Math.min(-0.16, toe - toeZ));
    } else if (this.age <= gather + dt) {
      // Place the toe at the turn radius v / ω, within leg reach.
      const speed = Math.sqrt(dx * dx + dz * dz) / dt;
      this.reach = -toeZ - Math.min(0.368, speed / peak);
    }
  }
}

// Remember the contact pose when movement ends. Smoothly changing gait
// speed all the way to zero would rewind the swing and drag both boots
// along the ground. Recover the unloaded foot first, then lift and
// gather the planted one. Never feed this visual correction into physics.
export class Footstep implements Foot {
  forward: number;
  lift = 0;
  pitch = 0;
  rollWeight = 0;
  private readonly rest: number;
  private lastSpeed = 0;
  private offset = 0;
  private driving = false;
  private age = 1;
  private delay = 0;
  private launching = false;
  gathered = 1;
  private start = { forward: 0, lift: 0, pitch: 0, rollWeight: 0, gathered: 1 };

  constructor(side: number) {
    this.forward = this.rest = 0.009 * side;
  }

  reset() {
    this.driving = this.launching = false;
    this.offset = this.lastSpeed = 0;
    this.age = this.gathered = 1;
    this.forward = this.rest;
    this.lift = this.pitch = this.rollWeight = 0;
  }

  // A change in cycle length can move the loaded pad by a large part
  // of a step. Keep it on the same patch of deck until the sole lifts,
  // then let the free leg catch up without moving the footfall clock.
  private followDeck(anchor: number, dt: number, changing: boolean) {
    // A short walking step can pass close to the floor in mid-swing.
    // Wait for the heel to roll into place before taking a new anchor.
    if (!this.offset && (this.lift >= 0.016 || !this.rollWeight)) return;
    const t = Math.min(1, Math.max(0, (this.lift - 0.004) / 0.012));
    const air = Math.max(t * t * (3 - 2 * t), (1 - this.rollWeight) ** 2);
    if (changing)
      this.offset = this.offset * air + (anchor - this.forward) * (1 - air);

    // When slowing down, the hips rise and the new step is shorter.
    // Unload the toe once the leg trails by 26 cm and would have to
    // stretch another 22 mm. Leave the front heel in place.
    const excess = Math.min(-this.offset - 0.022, -anchor - 0.26);
    const u = Math.min(1, Math.max(0, excess / 0.115));
    const release = u * u * (3 - 2 * u);
    this.lift = Math.max(this.lift, 0.018 * release * (2 - release));
    this.offset *= Math.exp(-18 * dt * (air + release));
    if (Math.abs(this.offset) < 0.0001) this.offset = 0;
    this.forward += this.offset;
  }

  step(
    phase: number,
    speed: number,
    driving: boolean,
    travel: number,
    dt: number,
    spring = 0,
    measuredSpeed = speed,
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
      this.start.rollWeight = this.rollWeight;
    }
    // A paused redraw must not discard the current deck contact.
    if (driving && !dt && this.offset) return;
    const duration = this.launching ? 0.14 : driving ? 0.082 : 0.154;
    this.age += dt;
    const settled = this.age >= duration + this.delay;
    if (driving) {
      // A quick restart can land while the ankles are still separating.
      // Keep the launch's own anchor until the first heel has settled.
      const trackDeck = !this.launching || (settled && this.lift <= 0.006);
      const anchor = this.forward - travel;
      strideFoot(this, phase, speed, spring);
      const changed = Math.abs(measuredSpeed - this.lastSpeed) > 0.0001;
      this.lastSpeed = measuredSpeed;
      if (travel > 0 && trackDeck && (changed || this.offset)) {
        // The stride clock follows the actual speed. The pose eases into
        // it over several frames. Only recapture during that transition.
        this.followDeck(
          anchor,
          dt,
          changed || Math.abs(measuredSpeed - speed) > 0.003,
        );
      } else this.offset = 0;
    } else {
      this.lastSpeed = this.offset = 0;
      this.forward = this.rest;
      this.lift = this.pitch = this.rollWeight = 0;
    }
    this.gathered = driving ? 0 : 1;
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
    if (!this.launching && travel > 0) {
      // Carry the loaded pad in deck space through braking and a quick
      // restart. Let the raised foot follow the hips as it comes through.
      // Full contact through 1 cm of clearance, free swing by 5 cm.
      const grip = Math.min(1, Math.max(0, (0.05 - this.start.lift) / 0.04));
      const step = travel * grip * grip;
      this.start.forward -= step;
      // Past the normal toe-off reach, ease the old pose up onto the
      // toe instead of straightening the knee against the moving hips.
      const trail = -this.start.forward - 0.43;
      this.start.lift += 0.35 * Math.max(0, Math.min(step, trail));
    }
    const distance = Math.abs(this.start.forward - this.forward);
    this.forward = this.start.forward + (this.forward - this.start.forward) * f;
    this.pitch = this.start.pitch + (this.pitch - this.start.pitch) * f;
    this.rollWeight =
      this.start.rollWeight + (this.rollWeight - this.start.rollWeight) * f;
    this.lift =
      this.start.lift +
      (this.lift - this.start.lift) * f +
      Math.min(0.054, distance * 0.21) * 16 * t * t * (1 - t) * (1 - t);
  }
}
