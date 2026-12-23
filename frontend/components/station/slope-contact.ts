import { terrainProbe, mayTouchHills } from "./terrain";
import { ballDepth } from "./gait";
import { MathUtils } from "three";

// Solve contact in local metres, then convert heights to the unscaled
// rig before bending the two links. Never change the walker's route.
export class SlopeContact {
  private readonly terrain = terrainProbe();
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

  private sample(forward: number, side: number) {
    return (
      (this.terrain(
        this.x + forward * this.ux + side * this.uz,
        this.z + forward * this.uz - side * this.ux,
      ) -
        this.y) /
      this.scale
    );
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
      this.heading = heading;
      this.x = x;
      this.z = z;
      this.y = ground;
      this.scale = scale;
      this.ux = Math.sin(heading);
      this.uz = Math.cos(heading);
      // Estimate the required hip clearance before solving either knee.
      const front = this.sample(0.42, 0),
        back = this.sample(-0.42, 0);
      this.grade = (front - back) / 0.84;
      // Blend the height under the hips with the ground under each foot
      // (36/32/32). This keeps the hips from following every crease as
      // a step crosses the ridge. Lower the hips enough to leave some
      // knee flex, especially on the uphill leg's last toe contact.
      const rise = MathUtils.clamp(0.32 * (front + back), -0.065, 0.065);
      this.bend =
        Math.min(this.grade > 0 ? 0.19 : 0.175, 0.42 * Math.abs(this.grade)) -
        rise;
      this.cross = (this.sample(0, 0.105) - this.sample(0, -0.105)) / 0.21;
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
        Math.min(0.07, 0.071 * Math.abs(this.cross)))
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
    const step = this.grade * weight;
    const stretchSquared = 1 + step * step;
    const stretch = Math.sqrt(stretchSquared);
    if (walking && step) {
      // Rotate the ankle's heel-to-toe travel into the ground tangent.
      // Bias both tracks uphill together to spare the downhill knee.
      const rise = flat - ballDepth;
      const travel = (rollTravel - rise * step) / stretch;
      forward += walking * (travel - rollTravel + 0.085 * step);
      lift *= 1 - walking * this.heelDamping;
    }
    this.clearance = lift;
    // Pull in a reaching foot when the ground drops away from it.
    const drop =
      hip - lift - flat * stretch - step * forward - this.cross * weight * side;
    // Squared reach of the two leg segments, with a little knee flex.
    const excess = drop * drop + forward * forward - 0.79;
    if (step * forward < 0 && excess > 0) {
      const b = forward - step * drop;
      const root = Math.sqrt(Math.max(0, b * b - stretchSquared * excess));
      forward -=
        MathUtils.smoothstep(Math.abs(step), 0, 0.18) *
        Math.sign(b) *
        Math.min(Math.abs(forward), excess / (Math.abs(b) + root));
    }
    // Bring the trailing heel through sooner on a descent. The swing
    // envelope is zero at both ends of support, preserving the toe pivot.
    const free = walking * swing;
    if (forward < 0 && step < 0) forward += 0.34 * step * forward * free;
    this.forward = forward;
    const heel = this.sample(forward - 0.096, side);
    const toe = this.sample(forward + 0.188, side);
    const slope = (toe - heel) / 0.284;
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
      this.sample(forward - ballDepth * sin - 0.078 * cos, offset) +
      ballDepth * cos -
      0.078 * sin;
    const ballY =
      this.sample(forward - ballDepth * sin + 0.182 * cos, offset) +
      ballDepth * cos +
      0.182 * sin;
    const toeY =
      this.sample(forward - 0.105 * sin + 0.213 * cos, offset) +
      0.105 * cos +
      0.213 * sin;
    const highToe = toeY - 0.029 * cos + 0.008 * sin;
    const endHeel = heelY - 0.007 * cos - 0.021 * sin;
    this.height =
      flat + weight * (Math.max(heelY, ballY, toeY, highToe, endHeel) - flat);
  }
}
