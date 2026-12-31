import { terrainProbe, mayTouchHills } from "./terrain";
import { bankAt } from "./reed-beds";
import { ballDepth, heelDepth, heelPad, heelRim } from "./gait";
import { MathUtils } from "three";

// A loaded toe can stay on one triangle as the heel or the other foot
// crosses an edge. Keep independent search hints, never cached heights.
function treadProbes() {
  return {
    heel: terrainProbe(),
    toe: terrainProbe(),
    rear: terrainProbe(),
    ball: terrainProbe(),
    tip: terrainProbe(),
  };
}

// Solve contact in local metres, then convert heights to the unscaled
// rig before bending the two links. Never change the walker's route.
export class SlopeContact {
  private readonly left = treadProbes();
  private readonly right = treadProbes();
  private readonly front = terrainProbe();
  private readonly back = terrainProbe();
  private readonly outer = terrainProbe();
  private readonly inner = terrainProbe();
  private bank: ReturnType<typeof bankAt>;
  private support = 0;
  private heading = NaN;
  private x = 0;
  private z = 0;
  private y = 0;
  private ux = 0;
  private uz = 0;
  private scale = 1;
  private weight = 0;
  private grade = 0;
  private heelDamping = 0;
  private bend = 0;
  private cross = 0;
  active = false;
  descent = 0;
  pitch = 0;
  roll = 0;
  forward = 0;
  height = 0;
  clearance = 0;

  private sample(
    probe: ReturnType<typeof terrainProbe>,
    forward: number,
    side: number,
  ) {
    const x = this.x + forward * this.ux + side * this.uz;
    const z = this.z + forward * this.uz - side * this.ux;
    return (probe(x, z) + (this.bank?.(x, z) ?? 0) - this.y) / this.scale;
  }

  stance(
    x: number,
    z: number,
    ground: number,
    heading: number,
    scale: number,
    run: number,
    altitude: number,
  ) {
    this.active = altitude < 0.35 && mayTouchHills(x, z, 1.12);
    this.descent = 0;
    if (!this.active) return 0;
    this.weight = 1 - MathUtils.smoothstep(altitude, 0, 0.35);
    if (
      this.x !== x ||
      this.z !== z ||
      this.heading !== heading ||
      this.y !== ground ||
      this.scale !== scale
    ) {
      this.bank = bankAt(x, z);
      // Let the knees absorb most of a fast step over a stone. Standing
      // still, lift the hips with both feet, keeping the camera level.
      this.support = (this.bank?.(x, z) ?? 0) / scale;
      this.heading = heading;
      this.x = x;
      this.z = z;
      this.y = ground;
      this.scale = scale;
      this.ux = Math.sin(heading);
      this.uz = Math.cos(heading);
      // Estimate the required hip clearance before solving either knee.
      const front = this.sample(this.front, 0.42, 0),
        back = this.sample(this.back, -0.42, 0);
      this.grade = (front - back) / 0.84;
      // Blend the height under the hips with the ground under each foot
      // (36/32/32). This keeps the hips from following every crease as
      // a step crosses the ridge. Lower the hips enough to leave some
      // knee flex, especially on the uphill leg's last toe contact.
      const rise = MathUtils.clamp(0.32 * (front + back), -0.065, 0.065);
      this.bend =
        Math.min(this.grade > 0 ? 0.19 : 0.175, 0.42 * Math.abs(this.grade)) -
        rise;
      this.cross =
        (this.sample(this.outer, 0, 0.105) - this.sample(this.inner, 0, -0.105)) /
        0.21;
    }
    // Match the cubic lift in strideFoot. Damping a short walk like a
    // run leaves too little clearance to level the foot on a side slope.
    this.heelDamping =
      0.73 *
      run *
      run *
      run *
      MathUtils.smoothstep(Math.abs(this.grade * this.weight), 0, 0.6);
    this.descent = MathUtils.clamp(-this.grade, 0, 0.76) * this.weight;
    return (
      this.weight *
      (this.bend * Math.min(1, 3 * run) +
        Math.min(0.07, 0.071 * Math.abs(this.cross)) -
        this.support * (0.78 - 0.53 * run))
    );
  }

  ankle(
    side: number,
    forward: number,
    pitch: number,
    lift: number,
    hip: number,
    flat: number,
    walking: number,
    rollTravel: number,
    swing: number,
  ) {
    const weight = this.weight;
    // Read the slope under the planted tread before applying heel roll.
    // The hip probe can cross a ridge while the same foot is still loaded.
    const tread = side < 0 ? this.left : this.right;
    const contact = forward - rollTravel;
    const heel = this.sample(tread.heel, contact + heelRim, side);
    const toe = this.sample(tread.toe, contact + 0.188, side);
    const slope = (toe - heel) / (0.188 - heelRim);
    const tangent = slope * weight;
    const stretchSquared = 1 + tangent * tangent;
    const stretch = Math.sqrt(stretchSquared);
    if (walking && tangent) {
      // Rotate the ankle's heel-to-toe travel into the ground tangent.
      // Bias both tracks uphill together to spare the downhill knee.
      const rise = flat - ballDepth;
      const travel = (rollTravel - rise * tangent) / stretch;
      forward += walking * (travel - rollTravel + 0.085 * tangent);
    }
    lift *= 1 - walking * this.heelDamping;
    this.clearance = lift;
    // Pull in a reaching foot when the ground drops away from it.
    // Estimate the ground directly below the ankle on this same line.
    // It already includes the height across the bank at this foot.
    const floor = heel * weight + (forward - contact - heelRim) * tangent;
    const drop = hip - lift - flat * stretch - floor;
    // Squared reach of the two leg segments, with a little knee flex.
    const excess = drop * drop + forward * forward - 0.79;
    if (tangent * forward < 0 && excess > 0) {
      const b = forward - tangent * drop;
      const root = Math.sqrt(Math.max(0, b * b - stretchSquared * excess));
      forward -=
        MathUtils.smoothstep(Math.abs(tangent), 0, 0.18) *
        Math.sign(b) *
        Math.min(Math.abs(forward), excess / (Math.abs(b) + root));
    }
    // Bring the trailing heel through sooner on a descent. The swing
    // envelope is zero at both ends of support, preserving the toe pivot.
    const free = walking * swing;
    if (forward < 0 && this.descent)
      forward -= 0.34 * this.descent * forward * free;
    this.forward = forward;
    const angle = Math.atan(slope);
    this.pitch = pitch - angle * weight;
    // Follow the local tangent again as the heel comes in to land.
    if (angle < 0 && pitch > 0)
      this.pitch += 0.8 * angle * pitch * free * weight;
    // Ease out the heel flick before it can point the toes backwards.
    if (walking && this.pitch > 1.1) {
      const extra = this.pitch - 1.1;
      this.pitch -= walking * (extra - extra / (1 + 3.8 * extra));
    }
    // Level the free foot above a cross slope. Keep the sole aligned
    // until both edges have cleared the higher side of the track.
    const level = free * MathUtils.smoothstep(lift, 0, 0.03);
    this.roll = Math.atan(0.61 * this.cross) * weight * (1 - level);
    const sin = Math.sin(this.pitch),
      cos = Math.cos(this.pitch);
    const offset = side + 0.039 * Math.sin(this.roll);
    // Rotate the sole landmarks used by ankleHeight, then lift the
    // ankle just enough to clear the highest tread contact.
    const heelY =
      this.sample(tread.rear, forward - ballDepth * sin + heelPad * cos, offset) +
      ballDepth * cos +
      heelPad * sin;
    const ballY =
      this.sample(tread.ball, forward - ballDepth * sin + 0.182 * cos, offset) +
      ballDepth * cos +
      0.182 * sin;
    const toeY =
      this.sample(tread.tip, forward - 0.105 * sin + 0.213 * cos, offset) +
      0.105 * cos +
      0.213 * sin;
    const highToe = toeY - 0.029 * cos + 0.008 * sin;
    const endHeel =
      heelY - (ballDepth - heelDepth) * cos + (heelRim - heelPad) * sin;
    this.height =
      flat + weight * (Math.max(heelY, ballY, toeY, highToe, endHeel) - flat);
  }
}
