import { SlopeContact } from "./slope-contact";
import { terrainHeight } from "./terrain";
import * as T from "three";
import { Reactions } from "./visitor-expression";
import { RestPose } from "./visitor-rest";
import { Glance } from "./visitor-glance";
import type { Crosswind } from "./crosswind";
import { Drape } from "./drape";
import { visitorShadow, type CapturePose } from "./visitor-shadow";
import { HEADING_RESPONSE, RUN, SPRINT, type Walker } from "./movement";
import { batchOutfit } from "./outfit";
import { explorer } from "./visitorModel";
import {
  Footstep,
  PivotStep,
  ankleTravel,
  arcInset,
  legSegment,
  soleHeight,
  standingHip,
  turnPivot,
} from "./gait";
import { CompanionMoments } from "./companion-moments";
import { clearShoulder } from "./companion";

// A staged walk can drive the existing gait without changing the player's
// navigation, collision state or saved position.
export type Footwork = Pick<Walker, "pose" | "speed" | "stride" | "striding">;

// The rig also runs without a renderer so its contact poses can be
// evaluated against the same geometry and deck as the live character.
export function animateVisitor(
  rig: ReturnType<typeof explorer>,
  moments = new CompanionMoments(),
  air?: Crosswind,
) {
  const { body, torso, head, sash, limbs, bot } = rig;
  const standingLength = rig.skirt.scale.y;
  const drape = new Drape();
  const terrain = new SlopeContact();
  const look = new Glance();
  // Three.js rebuilds the quaternion on every assignment to a live Euler.
  // Combine the gaze, idle and voice offsets before committing the head.
  const headAngles = new T.Euler(0, 0, 0, head.rotation.order);
  const idle = new RestPose();
  const reaction = new Reactions(rig.mood);
  const legs = limbs.map((limb) => ({
    ...limb,
    foot: new Footstep(limb.s),
    swingCorrection: 1 / (limb.thigh.scale.x * limb.calf.scale.x) - 1,
  }));
  const pivot = new PivotStep();
  let previousTwist = 0;
  let previousPose: Walker["pose"] | undefined;
  let run = 0,
    pace = 0,
    sprint = 0,
    dash = 0,
    bank = 0,
    steering = 0,
    flight = 0,
    reach = 0,
    previousHeading: number | undefined;
  function advance(
    walker: Walker,
    now: number,
    dt: number,
    reduce: boolean,
    previewAngle?: number,
    steps: Footwork = walker,
  ) {
    const { x, z, heading, yaw } = steps.pose;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    // A teleport replaces the pose. No backwards lean or half-dash
    // should carry over to a fresh arrival at a different door.
    const arrived = previousPose !== walker.pose;
    if (arrived) {
      previousPose = walker.pose;
      previousHeading = heading;
      run = pace = dash = sprint = bank = steering = 0;
      for (const leg of legs) leg.foot.reset();
      drape.clear();
      previousTwist = 0;
      look.reset();
      moments.whale.reset();
      idle.reset();
      reaction.clear();
    }
    const difference = heading - (previousHeading ?? heading);
    previousHeading = heading;
    const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
    const rate = turn / Math.max(dt, 0.001);
    bank += (T.MathUtils.clamp(rate * 0.03, -0.24, 0.24) - bank) * ease(11);
    // Preserve the turn on a paused, zero-time repaint.
    if (dt > 0 && rate * bank > 0) {
      const sign = Math.sign(bank);
      const filtered = Math.abs(bank) / 0.03;
      const current = sign * rate;
      // The bank lingers after a quick pivot. Lead only while the
      // current turn agrees with it, easing out ahead of the shoulders.
      steering =
        sign *
        T.MathUtils.clamp(
          current + 0.4 * (current - filtered),
          0,
          Math.min(2.5, filtered),
        );
    } else if (dt > 0) steering = 0;
    pace += (Math.min(SPRINT, steps.speed) - pace) * ease(23);
    const travel =
      arrived || walker.dashing || walker.airborne
        ? 0
        : (x - body.position.x) * Math.sin(heading) +
          (z - body.position.z) * Math.cos(heading);
    run += (Math.min(1, steps.speed / 4.5) - run) * ease(19);
    sprint +=
      (T.MathUtils.smoothstep(steps.speed, RUN, SPRINT) - sprint) * ease(12);
    dash +=
      (Number(walker.dashing && steps.speed > 0.5) - dash) *
      ease(walker.dashing ? 29 : 14);

    const ground = terrainHeight(x, z);
    const liftOff = walker.altitude;
    const airborne = T.MathUtils.smoothstep(liftOff, 0, 0.81);
    const settle = walker.compression;
    const phase = (steps.stride / (2 * Math.PI)) % 1;
    // The shoulders lead the hands slightly. During a walk the hips
    // rise over the planted leg, during a run they rise between steps.
    const drive = T.MathUtils.smoothstep(pace, 2.15, 5.6);
    const grounded = (1 - airborne) * (1 - dash);
    const carry = run * grounded;
    // A lifted, toe-led running step. Preserve the ordinary contact
    // rhythm for footfalls and ripples, and level out into a sprint.
    const spring = reduce ? 0 : carry * drive * (1 - sprint);
    const swing = Math.cos(steps.stride + 0.42 * drive) * run;
    const follow = Math.sin(steps.stride + 0.21 * drive);
    const loading = Math.cos(2 * steps.stride - 1.24 * drive);
    const floatBeat = spring * 0.5 * (1 - loading);
    const breath = reduce ? 0 : Math.sin(now * 0.0026) * (1 - run);
    const atRest =
      steps.speed < 0.05 &&
      !walker.airborne &&
      !walker.dashing &&
      !walker.dance.busy;
    const striding = steps.striding;
    const still = atRest && !striding && !settle;
    idle.step(dt, still, reduce);
    const dance = moments.waltz;
    // Use resolved displacement, including any slide along a wall.
    // The navigation heading itself is still catching up to that path.
    const lead =
      dance.spin && steps.speed > 0.04 && dt > 0
        ? Math.atan2(x - body.position.x, z - body.position.z) - heading
        : 0;
    moments.step(
      walker,
      dt,
      still,
      reduce,
      turn,
      lead,
      !!reaction.voice,
      rig.flow.x,
    );
    const crouch = moments.pet;
    // Transfer weight in two beats. Step back onto the turning toe
    // before lifting the free leg, then reverse the order on landing.
    const plant = T.MathUtils.smoothstep(dance.pivot, 0, 0.5),
      rise = T.MathUtils.smoothstep(dance.pivot, 0.5, 1),
      point = dance.point,
      spin = dance.spin;

    const shift =
      0.043 * idle.hip * (1 - crouch) * (1 - rise) * (1 - moments.quiet.lean) -
      0.033 * rise -
      0.027 * point;
    const transfer = -0.126 * crouch;
    // The navigation heading trails the tangent by one response time.
    // Aim the rig and its ground probes together. Scripted walks and
    // pirouettes already have their own turn and release curves.
    let azimuth = heading + spin,
      curvature = 0;
    if (steering && steps === walker && !dance.weight) {
      const turning = steering * grounded * T.MathUtils.smoothstep(pace, 0, 1.4);
      curvature = T.MathUtils.clamp(turning / Math.max(1, pace), -0.66, 0.66);
      azimuth += turning / HEADING_RESPONSE + turnPivot * curvature;
    }
    // Only sharp changes of direction need a pivot. Sample the trailing
    // leg before advancing either ankle. A jump or dash can still take
    // over the pose without snapping the remaining angle in one frame.
    if (arrived || steps !== walker || dance.weight || spin) {
      pivot.reset();
    } else {
      if (
        dt > 0 &&
        !pivot.side &&
        striding &&
        !walker.dashing &&
        !walker.airborne &&
        Math.abs(rate) > 17
      ) {
        const [a, b] = legs;
        pivot.side = a.foot.forward < b.foot.forward ? a.s : b.s;
      }
      if (pivot.side)
        pivot.step(
          dt,
          body.rotation.y,
          heading,
          azimuth,
          x - body.position.x,
          z - body.position.z,
        );
    }
    // The toe now defines the turn centre. A second correction for
    // walking on concentric arcs would push the outside ankle out.
    if (pivot.side) curvature = 0;
    azimuth -= pivot.lag;
    const gatherTurn = pivot.weight * grounded;
    // Hips settle on the support foot and rise through flight.
    const stance = terrain.stance(
      x,
      z,
      ground,
      azimuth,
      body.scale.y,
      run,
      liftOff,
    );
    // On a descent, absorb the step just before heel strike. Waiting for
    // the normal running beat straightens the knee and snaps it back.
    const downhill = Math.min(1, 2 * terrain.descent) * carry;
    let bounce = 0.015 * floatBeat - (reduce ? 0.016 : 0.034) * loading * run;
    if (downhill) {
      const dip = (reduce ? 0.016 : 0.036) * Math.cos(2 * steps.stride + 0.93);
      bounce = T.MathUtils.lerp(bounce, -dip, downhill);
    }
    const height =
      standingHip -
      0.036 * gatherTurn -
      0.25 * crouch +
      0.06 * rise +
      bounce -
      dance.sink -
      stance -
      0.107 * run +
      carry * (0.017 + 0.008 * drive) -
      0.132 * dash -
      0.156 * settle -
      0.009 * idle.amount +
      0.0045 * idle.breath +
      0.004 * idle.hip ** 2;
    body.position.set(x, ground + liftOff - 0.069 - 0.008 * rise, z);
    body.rotation.set(0, azimuth, 0);
    const walkSway = carry * (1 - drive);
    // Share a small weight transfer between the pelvis and the rib cage.
    // Peak over the loaded leg, with less travel as the stride speeds up.
    const weightShift = reduce
      ? 0
      : carry * ((0.015 - 0.009 * drive) * follow + 0.0015 * drive * swing);
    const shoulder = 0.105 * swing;
    torso.position.set(
      0.002 * swing + weightShift + shift,
      height,
      transfer,
    );
    const lean = reduce ? 0 : bank * run * (1 - 0.58 * gatherTurn);
    const curve = lean * (1 - dash) * (1 - airborne);
    const rest = (1 - run) * (1 - dash) * (1 - airborne);
    torso.rotation.set(
      0.035 +
        0.77 * crouch +
        0.175 * run -
        0.069 * carry -
        0.061 * walkSway +
        0.072 * sprint +
        0.39 * dash +
        0.01 * breath +
        0.18 * settle +
        0.11 * airborne,
      shoulder + 0.104 * idle.shoulder - 0.43 * curve - rest * 0.085,
      // Soften the shoulder roll as cadence rises. Counter it with a
      // small head tilt to keep the gaze steady over the loaded leg.
      -(0.014 - 0.009 * drive) * swing -
        lean +
        0.036 * idle.shoulder -
        0.012 * idle.breath,
    );
    headAngles.set(
      -torso.rotation.x * 0.74,
      -0.84 * shoulder + 0.88 * lean + 0.064 * breath,
      lean * 0.42 + 0.003 * swing,
    );
    // Carry momentum into a turn. The eyes lead the running line, the
    // outside elbow opens, and the shoulder unwinds behind the hips.
    headAngles.y += 0.58 * curve;
    headAngles.z -= rest * (0.036 + 0.013 * breath) + 0.086 * idle.wrist;
    headAngles.x += 0.029 * idle.breath;
    headAngles.y += rest * 0.126;
    const lastLook = look.yaw;
    const company = moments.enabled ? moments.company : undefined;
    const target = company?.lift ?? 0;
    // Lift before crossing a face and settle more slowly after passing.
    // A map jump or a reduced-motion pose needs no catching up.
    if (arrived || reduce || !company) flight = target;
    else if (flight !== target) {
      flight += (target - flight) * ease(target > flight ? 18 : 7);
      if (Math.abs(flight - target) < 0.0001) flight = target;
    }
    const extension = company?.reach ?? 0;
    if (arrived || reduce || !company) reach = extension;
    else if (reach !== extension) {
      reach += (extension - reach) * ease(10);
      if (Math.abs(reach - extension) < 0.0001) reach = extension;
    }
    look.step(
      dt,
      (previewAngle ?? yaw) - heading,
      atRest,
      bot.visible,
      reduce,
      flight,
    );
    headAngles.y += look.yaw - 0.072 * idle.shoulder * (1 - look.reply);
    headAngles.x += look.pitch;
    rig.gaze.copy(look.eyes);
    rig.gaze.x = T.MathUtils.clamp(rig.gaze.x + 1.76 * curve, -1, 1);
    reaction.step(walker, dt, reduce, rig.gaze, headAngles, look.reply, idle);
    head.rotation.copy(headAngles);
    if (walker.dance.busy || walker.dashing) rig.gaze.z = 0;
    for (let i = 0; i < legs.length; i++) {
      const { s, thigh, calf, boot, arm, forearm, foot } = legs[i];
      const t = (phase + (s === 1 ? 0 : 0.5)) % 1;
      foot.step(t, pace, striding, travel, dt, spring, steps.speed);
      // The reference on the ground recedes by the distance travelled.
      // Resolve the ankle above it once the final foot pitch is known.
      let forward = T.MathUtils.lerp(
        foot.forward * (1 - dash) +
          (s < 0 ? -0.077 * plant : -0.244 * rise + 0.193 * point) +
          dash * (s * 0.439 - 0.18) -
          transfer,
        s > 0 ? 0.21 : -0.39,
        airborne,
      );
      let lift = T.MathUtils.lerp(
        foot.lift * (1 - dash) +
          (s > 0
            ? 0.141 * rise + 0.034 * 4 * point * (1 - point)
            : 0.032 * 4 * plant * (1 - plant)) +
          dash * (s > 0 ? 0.012 : 0.18),
        s > 0 ? 0.27 : 0.14,
        airborne,
      );
      let pitch = T.MathUtils.lerp(
        foot.pitch * (1 - dash) +
          (s < 0 ? 0.72 * plant : 1.13 * rise + 0.63 * point) +
          (s < 0 ? 1.24 : 0.08) * dash,
        s > 0 ? 0.27 : 1.03,
        airborne,
      );
      if (gatherTurn) {
        const planted = s === pivot.side;
        forward += ((planted ? pivot.reach : 0.01) - forward) * gatherTurn;
        pitch += ((planted ? 0.78 : 0.42) - pitch) * gatherTurn;
        lift +=
          ((planted ? 0 : 0.082) - lift) * gatherTurn +
          (planted ? 0.03 : 0.047) * pivot.lift * grounded;
      }
      const hipHeight = height + 0.005 * s * idle.hip;
      const gather = foot.gathered * grounded;
      // Keep the stride on two narrow tracks. Blend per foot so the
      // supporting ankle doesn't jump sideways when braking or restarting.
      const walking = (1 - foot.gathered) * grounded;
      const recover = T.MathUtils.smoothstep(foot.lift, 0, 0.27);
      const lane = 0.06 - 0.0045 * drive - 0.003 * recover;
      let inset = 0;
      if (curvature && walking) {
        // A planted foot follows a concentric track of radius R - side*lane.
        // Release the difference in step length as the heel recovers.
        inset = walking * arcInset(foot.forward, curvature, s);
        forward -= s * lane * curvature * walking * foot.rollWeight * foot.forward;
      }
      const hipX =
        s * (0.089 - 0.008 * gather - 0.007 * walking) +
        shift +
        walking * weightShift;
      // Use the same rotation for both axes. Roll before sampling the
      // hillside so it sees the new contact at the ball and the toes.
      // A descending bank already points the toes down. Reduce only the
      // extra point before computing both the sole height and its travel.
      const stepping = walking * (1 - gatherTurn);
      if (pitch > 0 && terrain.descent)
        pitch *= 1 - 0.62 * stepping * terrain.descent;
      const sinPitch = Math.sin(pitch),
        cosPitch = Math.cos(pitch);
      const rollWeight = foot.rollWeight + (1 - foot.rollWeight) * gatherTurn;
      const rollTravel =
        rollWeight && grounded
          ? rollWeight * grounded * ankleTravel(sinPitch, cosPitch)
          : 0;
      forward += rollTravel;
      // Follow pressure across the ball-to-toe edge using the pitch
      // relative to the ground. Standing on a slope is not a toe-off.
      limbs[i].toeRoll = T.MathUtils.smoothstep(sinPitch, 0.03, 0.27);
      let ankle = soleHeight(sinPitch, cosPitch);
      if (terrain.active) {
        terrain.ankle(
          s * (0.078 - 0.026 * gather + (lane - 0.078) * walking) + inset,
          forward + transfer,
          pitch,
          lift,
          hipHeight,
          ankle,
          stepping,
          rollTravel,
          1 - rollWeight,
        );
        pitch = terrain.pitch;
        forward = terrain.forward - transfer;
        ankle = terrain.height;
        lift = terrain.clearance;
      }
      const drop = hipHeight - ankle - lift;
      // The gathered ankles sit 29 mm inboard of their hips. Add the
      // change in squared lateral reach while leaning onto one side.
      const span = shift
        ? Math.sqrt(
            Math.max(
              0,
              drop * drop + forward * forward + shift * (shift + s * 0.058),
            ),
          )
        : Math.hypot(drop, forward);
      // Ease the unloaded knee into extension instead of snapping to
      // a straight leg twice per stride. Leave the contact solve alone.
      const distance = span / (2 * legSegment);
      const soften =
        0.034 * carry * T.MathUtils.smoothstep(foot.lift, 0, 0.018);
      const reach = Math.min(
        0.999,
        soften > 0 && distance > 1 - soften
          ? 1 - (soften * soften) / (distance - 1 + 2 * soften)
          : distance,
      );
      const knee = 2 * Math.acos(reach);
      thigh.position.set(hipX, hipHeight, transfer);
      const hipPitch = -Math.atan2(forward, drop) - knee * 0.5;
      let hipRoll =
        s * ((-0.023 + 0.009 * run) * (1 - grounded) - 0.033 * gather);
      // The bow points the free foot past the planted toes. A slight
      // turnout keeps the ankles clear as the knees bend.
      hipRoll += s < 0 ? 0.007 * rise : 0.048 * rise + 0.008 * point;
      // The two 45 cm links project onto the thigh's lateral axis.
      // Cancel the hip translation at the ankle instead of moving the feet.
      const level = Math.max(0.25, reach * reach);
      const tilt = shift / (2 * legSegment * level);
      // The parallel knees shorten the sideways projection of the two
      // links by cos²(knee / 2). Preserve the gathered ankle spacing.
      hipRoll -= tilt;
      if (dance.clasp)
        hipRoll -= s * 0.033 * gather * dance.clasp * (1 / level - 1);
      // Rolling the hip alone moves the heel back out as the knee
      // folds. The two 45 cm links lose sin²(knee/2) of that inset.
      // Aim the shin inward by the missing amount without bowing the knee.
      let yawIn = 0,
        toeYaw = 0,
        soleRoll = 0;
      if (walking) {
        const roll = (walking * (s * (lane - 0.082) - weightShift) + inset) / 0.9;
        hipRoll += roll;
        yawIn = -roll * Math.sqrt(1 / level - 1);
        // Counter the two small tilts in the boot's own pitch plane.
        const turn = pitch - hipPitch;
        const cos = Math.cos(turn),
          sin = Math.sin(turn);
        // The narrow thigh and calf also scale the boot's lateral axis.
        // Unwind that squeeze with the free foot. Keep the loaded tread
        // on its original edge until it has rolled off the ground.
        const align = 1 + (1 - rollWeight) * legs[i].swingCorrection;
        toeYaw = -(yawIn * cos + roll * sin) * align;
        soleRoll = (yawIn * sin - roll * cos) * align;
      }
      thigh.rotation.set(hipPitch, yawIn, hipRoll);
      calf.rotation.x = knee;
      boot.rotation.set(
        pitch - hipPitch - knee,
        (s > 0 ? 0.26 * rise + 0.23 * point : 0) +
          (0.065 - 0.03 * gather) * s * (1 - run) * (1 - walking) +
          toeYaw,
        soleRoll +
          tilt * thigh.scale.x * calf.scale.x +
          (terrain.active ? terrain.roll : 0),
      );
      arm.scale.y = forearm.scale.y = 1;
      const pump = s * swing * (1 - 0.54 * gatherTurn);
      let opening =
        s *
        (0.118 +
          0.111 * run +
          0.55 * airborne +
          0.17 * settle +
          0.152 * rest +
          0.006 * breath);
      let reachAngle = T.MathUtils.lerp(
        (0.073 - 0.041 * rest + 0.168 * run + (0.595 + 0.092 * sprint) * pump) *
          (1 - dash) +
          dash * (0.58 + s * 0.67),
        0.16 + 0.79 * s,
        airborne,
      );
      let fold = T.MathUtils.lerp(
        -0.174 -
          0.824 * run +
          0.067 * pump +
          0.51 * dash -
          rest * (s > 0 ? 0.178 : 0.161),
        -0.72,
        airborne,
      );
      opening -= 0.38 * curve;
      fold += s * curve * 0.31;
      // Let the weighted arm hang lower. The opposite sleeve follows
      // the rib cage before the forearm and fingers catch up.
      opening += s * 0.008 * idle.breath - 0.011 * idle.shoulder;
      reachAngle += 0.022 * s * idle.wrist - 0.016 * idle.breath;
      fold += 0.043 * s * idle.wrist;
      // Start at the shoulder. The elbow follows by a fraction of a
      // breath, with a longer, softer arc on the free side.
      const cycle = idle.phase * 1.64 + (s > 0 ? 0.8 : 3.45);
      const drift = idle.amount;
      reachAngle += drift * 0.055 * Math.sin(cycle);
      // Leave the wrist behind the advancing elbow, then sweep it in as
      // the hand passes the waist. Keep the running line clear of the hip.
      opening +=
        s * carry * (0.03 - 0.042 * pump) + s * spring * (0.105 + 0.078 * pump);
      fold +=
        carry * (0.304 - 0.425 * drive + 0.178 * s * follow + 0.12 * pump);
      fold += spring * (0.155 + 0.16 * pump);
      let wristTilt = -s * carry * (0.125 + 0.04 * pump);
      opening += s * drift * 0.012 * Math.sin(0.67 * cycle);
      fold -= drift * 0.08 * Math.sin(cycle - 0.86);
      arm.rotation.set(reachAngle, 0, opening);
      const wave = s * idle.wrist + 0.46 * idle.breath;
      const curl =
        0.18 + 0.07 * run + 0.1 * dash - 0.18 * spring + 0.052 * wave;
      // Unfurl from the index to the little finger. The wrist lags the
      // elbow, then rolls back as the small fingers fold into the palm.
      const ripple = drift * Math.sin(cycle - 1.4);
      const flex = s * carry * follow;
      const wristTurn =
        s *
        (0.234 * ripple +
          0.13 * flex +
          0.105 * drift +
          0.38 * run * (1 - dash));
      // Keep a small gap between the inside of the wrist and the skirt.
      wristTilt -= s * (0.098 * rest + 0.012 * ripple);
      // Keep both mirrored hands at positive zero in the neutral pose.
      forearm.rotation.set(fold, wristTurn + 0, wristTilt);
      rig.hands[i].set(
        curl + 0.17 * ripple + 0.09 * flex,
        0.085 * wave + 0.11 * s * swing + 0.165 * ripple - 0.14 * flex,
        0.056 +
          0.055 * airborne -
          0.021 * run +
          0.035 * ripple +
          0.049 * carry +
          0.068 * spring,
        0.045 * wave -
          0.085 * s * swing +
          0.13 * flex +
          0.125 * spring +
          0.125 * drift * Math.sin(cycle - 1.9),
      );
      rig.fingers[i].set(
        curl + 0.19 + 0.19 * drift * Math.sin(cycle - 2.48) + 0.08 * flex,
        curl + 0.085 + 0.17 * drift * Math.sin(cycle - 2.16) + 0.05 * flex,
        curl - 0.026 + 0.15 * drift * Math.sin(cycle - 1.84) - 0.015 * flex,
        curl - 0.13 + 0.13 * drift * Math.sin(cycle - 1.52) - 0.04 * flex,
      );
    }
    // The resting knees stay slightly bent inside the lining. Release
    // their pressure as the feet gather, before the next step or turn.
    const slack =
      rest * Math.min(legs[0].foot.gathered, legs[1].foot.gathered) *
      (1 - crouch) * (1 - dance.weight) * (1 - gatherTurn);
    const pull = 1 - 0.86 * slack;
    rig.stride.set(
      -pull * Math.sin(legs[0].thigh.rotation.x),
      -pull * Math.sin(legs[1].thigh.rotation.x),
      Math.min(1, run * 0.68 + dash * 0.62 + 0.75 * airborne),
    );
    dance.upperBody(rig);
    if (reduce && walker.dance.busy) {
      rig.mood.set(0, 0, 0, 0);
      rig.gaze.set(0, 0, 0);
    }
    moments.pose(rig);
    if (moments.whale.sighting || moments.whale.active) {
      if (
        reduce ||
        !moments.enabled ||
        moments.pocket ||
        moments.solo ||
        moments.quiet.tired ||
        dance.weight ||
        crouch
      )
        moments.whale.reset();
      else
        moments.whale.follow(
          rig,
          walker,
          dt,
          still && !walker.goal,
          moments.quiet.hair,
        );
    }
    // Drive the cloth from the dancer's waist, independently of camera yaw.
    const twist = torso.rotation.y * dance.weight;
    const sweep = spin - pivot.lag + 0.56 * twist;
    const delta = turn + sweep - previousTwist;
    previousTwist = sweep;
    drape.step(
      dt,
      reduce,
      liftOff,
      Math.atan2(Math.sin(delta), Math.cos(delta)),
      run,
      dash,
      settle,
      swing,
      breath,
      look.yaw - lastLook,
      body.rotation.y,
      dance.pivot,
      moments.enabled ? air : undefined,
    );
    rig.bend.set(drape.curl, drape.sway, drape.lift, drape.twist);
    rig.flow.copy(drape.flow);
    // Cancel part of the torso and head pitch so the long locks hang
    // under gravity while reading and leaning down to the cat.
    const hanging =
      0.74 * crouch + 0.13 * moments.reading - 0.18 * moments.clouds;
    // The head spots ahead of the turn. Keep the lengths hanging from
    // the nape instead of carrying them through the waist with the chin.
    const tilt = head.rotation.x + torso.rotation.x;
    const gravity = dance.weight * (tilt < 0 ? 0.96 : 0.42) * tilt;
    // Make room under the long locks as the elbows sweep back.
    const clasp = dance.clasp;
    const sweepBack = clasp * (0.114 + 0.37 * (1 - clasp));
    rig.pony.rotation.set(
      drape.pitch - hanging - gravity + sweepBack,
      -drape.sway * 0.21 - 0.76 * dance.weight * head.rotation.y,
      drape.roll * 0.76,
    );
    // The attachment points follow the torso. The tips bend in the
    // vertex shader in local space, without streaming new vertex data.
    rig.tails.rotation.set(
      0.1 + 0.21 * run + 0.19 * dash + 0.14 * airborne - 0.56 * crouch,
      reduce ? 0 : -0.14 * swing,
      reduce ? 0 : 0.05 * swing - lean * 0.4 - 0.036 * idle.wrist,
    );
    sash.rotation.set(
      -0.079 - 0.116 * dash - 0.13 * airborne,
      sash.rotation.y,
      0.064 * swing + 0.24 * drape.twist,
    );
    rig.skirt.rotation.set(
      -0.61 * torso.rotation.x - 0.46 * crouch,
      // The shoulders twist above the waist. Let the skirt trail the
      // pelvis instead of adding that twist a second time at the ankles.
      -0.07 * swing - 0.25 * drape.twist - 0.56 * dance.weight * dance.opening,
      -0.014 * swing + 0.039 * idle.hip,
    );
    rig.skirt.scale.y = T.MathUtils.lerp(standingLength, 1, crouch);
    rig.fabric.uniforms.gather.value = crouch;
    rig.fabric.uniforms.temple.value = moments.quiet.temple;
    if (!bot.visible) return;
    const salute = reduce ? 0 : dance.salute;
    const answer = reduce
      ? 0
      : (company?.reply ?? 0) * flight * (1 - dance.weight) * (1 - run);
    rig.fabric.uniforms.guideLids.value = Math.max(look.pulse, salute, answer);
    const hover = reduce ? 0 : Math.sin(now * 0.003);
    rig.fabric.uniforms.guideThrust.value = reduce
      ? 0
      : Math.min(
          1,
          0.16 -
            0.09 * hover +
            0.24 * run +
            0.37 * dash +
            0.14 * airborne +
            0.42 * Math.max(0, target - flight),
        );
    const side =
      T.MathUtils.lerp(0.756 + 0.428 * dance.weight, 0.93, flight) + 0.064 * hover;
    const trail = (run * 0.229 + dash * 0.404) * (1 - 0.72 * flight);
    // Keep the guide clear of the leading shoulder on sideways dashes.
    const lag = Math.max(-0.11, trail * Math.sin(heading - yaw));
    const depth = trail * Math.cos(heading - yaw) + reach * flight;
    bot.position.set(
      x - (side + lag) * Math.cos(yaw) - depth * Math.sin(yaw),
      T.MathUtils.lerp(
        1.557 + 0.23 * dance.weight - 0.156 * salute + 0.064 * hover - 0.16 * dash,
        2.56 - 0.118 * (company?.tuck ?? 0) + 0.032 * hover - 0.034 * answer,
        flight,
      ) + liftOff * 0.46,
      z + (side + lag) * Math.sin(yaw) - depth * Math.cos(yaw),
    );
    clearShoulder(bot.position, steps.pose, liftOff);
    bot.position.y += ground;
    bot.rotation.set(
      0.34 * salute +
        0.26 * flight +
        0.28 * answer +
        0.058 * hover +
        0.147 * run +
        look.reply * 0.1 -
        look.pulse * 0.17,
      yaw + 0.594 + 0.101 * hover + 0.95 * look.reply,
      -0.23 * lean - 0.124 * dash - 0.21 * look.reply - 0.11 * answer,
      // Nod around the guide's local axle, even after a half orbit.
      "YXZ",
    );
  }
  return Object.assign(advance, {
    reaction,
    notice: reaction.notice.bind(reaction),
  });
}

export function visitor(
  scene: T.Object3D,
  sun: T.Vector3,
  deck?: T.Texture | null,
  wake?: () => void,
  air?: Crosswind,
  sunStrength?: T.Uniform<number>,
  capture?: CapturePose,
) {
  const rig = explorer(scene, wake);
  const outfit = batchOutfit(scene, rig.body, rig.fabric);
  const moments = new CompanionMoments();
  const pose = animateVisitor(rig, moments, air);
  const shadow = visitorShadow(scene, rig, sun, deck, sunStrength, capture);
  function advance(
    walker: Walker,
    now: number,
    dt: number,
    reduce: boolean,
    perform?: () => void,
    steps?: Footwork,
  ) {
    pose(walker, now, dt, reduce, undefined, steps);
    perform?.();
    outfit?.fitGuide(rig.bot.position);
    shadow(moments.volume);
  }
  // Slightly warmer bounce on the visitor keeps dark fabrics readable
  // against the cool deck without adding lights to every plaza material.
  function illuminate(d: number, n: number) {
    rig.faceLight.set(d, n);
    rig.face.material.color.setRGB(
      1 - 0.19 * n,
      1 - 0.17 * d - 0.17 * n,
      1 - 0.27 * d + 0.1 * n,
    );
    rig.illuminate(d, n);
  }
  return Object.assign(advance, {
    illuminate,
    rig,
    moments,
    reaction: pose.reaction,
    notice: pose.notice,
    fabric: rig.fabric,
    portrait: rig.face.material,
    fitPortrait: outfit?.fitPortrait,
    body: rig.body,
    head: rig.head,
    express: rig.express,
    gaze: rig.gaze,
  });
}
