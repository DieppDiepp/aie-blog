import { terrainHeight } from "./terrain";
import * as T from "three";
import { swordPose } from "./sword-pose";
import { swordTrail } from "./sword-trail";
import { Reactions } from "./visitor-expression";
import { RestPose } from "./visitor-rest";
import { Glance } from "./visitor-glance";
import { Drape } from "./drape";
import { visitorShadow } from "./visitor-shadow";
import { RUN, SPRINT, type Walker } from "./movement";
import { batchOutfit } from "./outfit";
import { explorer } from "./visitorModel";
import { Footstep, ankleHeight } from "./gait";
import { CompanionMoments } from "./companion-moments";
import { clearShoulder } from "./companion";

// A staged walk can drive the existing gait without changing the player's
// navigation, collision state or saved position.
export type Footwork = Pick<Walker, "pose" | "speed" | "stride" | "striding">;

// The rig also runs without a renderer so its contact poses can be
// evaluated against the same geometry and deck as the live character.
export function animateVisitor(
  rig: ReturnType<typeof explorer>,
  moments?: CompanionMoments,
) {
  const { body, torso, head, sash, limbs, bot } = rig;
  const standingLength = rig.skirt.scale.y;
  const drape = new Drape();
  const look = new Glance();
  const idle = new RestPose();
  const reaction = new Reactions(rig.mood);
  const wield = swordPose(rig);
  const legs = limbs.map((limb) => ({ ...limb, foot: new Footstep(limb.s) }));
  let previousTwist = 0,
    rotation = 0,
    lastMove = 0,
    pivoting = false;
  let previousPose: Walker["pose"] | undefined;
  let run = 0,
    pace = 0,
    sprint = 0,
    dash = 0,
    bank = 0,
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
    if (previousPose !== walker.pose) {
      previousPose = walker.pose;
      previousHeading = heading;
      run = pace = dash = sprint = bank = 0;
      for (const leg of legs) leg.foot.reset();
      drape.clear();
      previousTwist = rotation = lastMove = 0;
      pivoting = false;
      look.reset();
      idle.reset();
      reaction.clear();
    }
    const difference = heading - (previousHeading ?? heading);
    previousHeading = heading;
    const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
    bank +=
      (T.MathUtils.clamp((turn / Math.max(dt, 0.001)) * 0.03, -0.24, 0.24) -
        bank) *
      ease(11);
    pace += (Math.min(SPRINT, steps.speed) - pace) * ease(23);
    const travel =
      (x - body.position.x) * Math.sin(heading) +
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
    const swing = Math.cos(steps.stride + 0.925 * run) * run;
    const loading = Math.cos(2 * steps.stride - 1.22 * run);
    const breath = reduce ? 0 : Math.sin(now * 0.0026) * (1 - run);
    const lean = reduce ? 0 : bank * run;
    // Plant a lead foot when fencing from rest. Ease back into the
    // existing gait as soon as input moves the runner, with no root motion.
    const sword = walker.sword;
    const atRest =
      steps.speed < 0.05 && !walker.airborne && !walker.dashing && !sword.busy;
    idle.step(dt, atRest && !steps.striding && !settle, reduce);
    moments?.step(
      walker,
      dt,
      atRest && !steps.striding && !settle && !reaction.voice,
      reduce,
    );
    const crouch = moments?.pet ?? 0;
    const dance = moments?.waltz;
    const toe = dance?.pivot ?? 0,
      cross = dance?.cross ?? 0,
      spin = dance?.spin ?? 0;

    const beat = sword.move ? sword.phase : 1;
    const grounded = (1 - run) * (1 - dash) * (1 - airborne) * (1 - settle);
    const bow = reduce ? 0 : sword.bow * grounded;
    const planted = sword.figure
      ? grounded *
        T.MathUtils.lerp(
          sword.previousStrength,
          1,
          T.MathUtils.smoothstep(beat, 0, 0.34),
        ) *
        sword.strength
      : 0;
    // Pivot on the sword-side foot only from rest. A dash can
    // interrupt the turn without changing the walker's heading.
    const priorRotation = rotation;
    if (sword.move !== 4 || reduce) pivoting = false;
    else if (lastMove !== 4)
      pivoting = !steps.striding && run < 0.1 && !walker.airborne;
    lastMove = sword.move;
    if (pivoting)
      rotation = Math.PI * 2 * T.MathUtils.smoothstep(beat, 0.08, 0.73);
    else if (reduce) rotation = 0;
    else if (rotation) {
      rotation =
        Math.atan2(Math.sin(rotation), Math.cos(rotation)) * Math.exp(-24 * dt);
      if (Math.abs(rotation) < 0.0001) rotation = 0;
    }
    const turnStep = rotation - priorRotation;
    const pivot = pivoting
      ? planted *
        T.MathUtils.smoothstep(beat, 0, 0.2) *
        (1 - T.MathUtils.smoothstep(beat, 0.59, 0.74))
      : 0;
    // Transfer weight over planted feet. The hips move in the dancer's
    // frame, not the walker's. Only the leading foot steps into the thrust.
    const point = sword.move === 3;
    const drive =
      planted *
      T.MathUtils.smoothstep(beat, 0.12, point ? 0.395 : 0.48) *
      (1 - T.MathUtils.smoothstep(beat, point ? 0.51 : 0.48, 0.74));
    const lunge =
      drive * (point ? 0.132 : sword.move === 5 ? 0.081 : 0.047) * (1 - pivot);
    const shift =
      0.043 * idle.hip * (1 - crouch) * (1 - toe) -
      0.033 * toe -
      0.027 * cross -
      0.045 * drive -
      0.037 * pivot -
      0.027 * bow;
    const transfer = lunge - 0.047 * bow - 0.04 * pivot - 0.126 * crouch;
    // Straighten over the ball of the foot as the blade sweeps
    // through, then lower the heel before the finishing diagonal.
    const rise =
      pivot * Math.sin(Math.PI * T.MathUtils.smoothstep(beat, 0.16, 0.66));
    const step = point
      ? planted *
        T.MathUtils.smoothstep(beat, 0.08, 0.36) *
        (1 - T.MathUtils.smoothstep(beat, 0.54, 0.74))
      : 0;
    // Hips settle on the support foot and rise through flight.
    const height =
      1.004 -
      0.25 * crouch +
      0.06 * toe -
      (dance?.sink ?? 0) -
      0.107 * run -
      (reduce ? 0.02 : 0.05) * loading * run -
      0.132 * dash -
      0.156 * settle -
      0.039 * planted +
      0.026 * pivot +
      0.028 * rise -
      lunge * 0.41 -
      0.054 * bow -
      0.009 * idle.amount +
      0.0045 * idle.breath +
      0.004 * idle.hip ** 2;
    body.position.set(x, ground + liftOff - 0.069 - 0.008 * toe, z);
    body.rotation.set(0, heading + rotation + spin, 0);
    torso.position.set(0.015 * swing + shift, height, transfer);
    torso.rotation.set(
      0.035 +
        0.77 * crouch +
        0.175 * run +
        0.095 * sprint +
        0.39 * dash +
        0.01 * breath +
        0.18 * settle +
        0.11 * airborne,
      0.166 * swing + 0.104 * idle.shoulder,
      -0.043 * swing - lean + 0.036 * idle.shoulder - 0.012 * idle.breath,
    );
    head.rotation.set(
      -torso.rotation.x * 0.74,
      -0.137 * swing + 0.88 * lean + 0.064 * breath,
      lean * 0.42,
    );
    // The attachment points follow the torso. The tips bend in the
    // vertex shader in local space, without streaming new vertex data.
    rig.tails.rotation.set(
      0.1 + 0.21 * run + 0.19 * dash + 0.14 * airborne,
      reduce ? 0 : -0.14 * swing,
      reduce ? 0 : 0.05 * swing - lean * 0.4 - 0.036 * idle.wrist,
    );
    sash.rotation.x = -0.079 - 0.116 * dash - 0.13 * airborne;
    // Carry momentum into a turn. The eyes lead the running line, the
    // outside elbow opens, and the shoulder unwinds behind the hips.
    const curve = lean * (1 - dash) * (1 - airborne) * (1 - planted);
    torso.rotation.y -= 0.43 * curve;
    head.rotation.y += 0.58 * curve;
    const rest = (1 - run) * (1 - dash) * (1 - airborne) * (1 - planted);
    head.rotation.z -= rest * (0.036 + 0.013 * breath) + 0.086 * idle.wrist;
    head.rotation.x += 0.029 * idle.breath - 0.033 * idle.lift;
    torso.rotation.y -= rest * 0.085;
    head.rotation.y += rest * 0.126;
    const lastLook = look.yaw;
    look.step(dt, (previewAngle ?? yaw) - heading, atRest, bot.visible, reduce);
    head.rotation.y += look.yaw - 0.072 * idle.shoulder * (1 - look.reply);
    head.rotation.x += look.pitch;
    rig.gaze.copy(look.eyes);
    rig.gaze.x = T.MathUtils.clamp(rig.gaze.x + 1.76 * curve, -1, 1);
    reaction.step(walker, dt, reduce, rig.gaze, head.rotation, look.reply);
    if (sword.busy || walker.dashing) rig.gaze.z = 0;
    for (const light of rig.lights) light.scale.y = 1 - 0.86 * look.pulse;
    const gesture = Math.max(idle.lift, 0.3 * look.reply * idle.amount);
    for (const { s, thigh, calf, boot, arm, forearm, foot } of legs) {
      const t = (phase + (s === 1 ? 0 : 0.5)) % 1;
      foot.step(t, pace, steps.striding, travel, dt);
      // Slide the support ankle backward by the distance travelled,
      // then transfer the load from heel to toe before recovery.
      const forward = T.MathUtils.lerp(
        foot.forward * (1 - dash) +
          (s < 0 ? -0.077 * toe : -0.244 * toe + 0.128 * cross) +
          dash * (s * 0.439 - 0.18) -
          s * 0.128 * planted -
          transfer +
          // Bring the supporting toe under the turn axis and let the
          // other boot follow the sweep behind the body.
          (s < 0 ? 0.14 * step - 0.281 * pivot : -0.235 * pivot - 0.09 * bow),
        s > 0 ? 0.21 : -0.39,
        airborne,
      );
      const lift = T.MathUtils.lerp(
        foot.lift * (1 - dash) +
          (s > 0 ? 0.141 * toe + 0.034 * 4 * cross * (1 - cross) : 0) +
          dash * (s > 0 ? 0.012 : 0.18) +
          (s > 0
            ? 0.135 * pivot + 0.071 * rise
            : 0.047 * 4 * step * (1 - step) - 0.014 * pivot),
        s > 0 ? 0.27 : 0.14,
        airborne,
      );
      const pitch = T.MathUtils.lerp(
        foot.pitch * (1 - dash) +
          (s < 0 ? 0.72 * toe : 1.13 * toe + 0.49 * cross) +
          (s < 0 ? 1.24 : 0.08) * dash +
          pivot * (s > 0 ? 0.81 : 0.31) +
          (s > 0 ? 0.31 * step + 0.22 * bow : 0),
        s > 0 ? 0.27 : 1.03,
        airborne,
      );
      const hipHeight = height + 0.005 * s * idle.hip;
      const drop = hipHeight - ankleHeight(pitch) - lift;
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
      const reach = Math.min(0.999, span / 0.9);
      const knee = 2 * Math.acos(reach);
      const gather =
        foot.gathered * (1 - planted) * (1 - airborne) * (1 - dash);
      thigh.position.set(
        s * (0.089 - 0.008 * gather) + shift,
        hipHeight,
        transfer,
      );
      thigh.rotation.x = -Math.atan2(forward, drop) - knee * 0.5;
      thigh.rotation.z =
        s *
        T.MathUtils.lerp(0.042 - 0.034 * run + 0.036 * planted, -0.033, gather);
      thigh.rotation.z += pivot * (s > 0 ? 0.085 : 0.178);
      thigh.rotation.z += s < 0 ? 0.011 * toe : 0.048 * toe - 0.093 * cross;
      // The two 45 cm links project onto the thigh's lateral axis.
      // Cancel the hip translation at the ankle instead of moving the feet.
      const tilt = shift ? shift / (0.9 * Math.max(0.25, reach * reach)) : 0;
      thigh.rotation.z -= tilt;
      boot.rotation.z = tilt * thigh.scale.x * calf.scale.x;
      calf.rotation.x = knee;
      boot.rotation.x = pitch - thigh.rotation.x - knee;
      boot.rotation.y =
        (s > 0 ? 0.26 * toe + 0.23 * cross : 0) +
        (0.103 - 0.068 * gather) * s * (1 - run) +
        (s === 1 ? 0.32 : -0.105) * planted;
      arm.scale.y = forearm.scale.y = 1;
      const pump = s * swing;
      arm.rotation.z =
        s *
        (0.118 +
          0.111 * run +
          0.55 * airborne +
          0.17 * settle +
          rest * (s > 0 ? 0.309 : 0.312) +
          0.014 * breath);
      arm.rotation.x = T.MathUtils.lerp(
        (0.073 - 0.113 * rest + 0.138 * run + (0.84 + 0.129 * sprint) * pump) *
          (1 - dash) +
          dash * (0.58 + s * 0.67),
        0.16 + 0.79 * s,
        airborne,
      );
      forearm.rotation.x = T.MathUtils.lerp(
        -0.174 -
          0.824 * run +
          0.067 * pump +
          0.51 * dash -
          rest * (s > 0 ? 0.353 : 0.326),
        -0.72,
        airborne,
      );
      arm.rotation.z -= 0.38 * curve;
      forearm.rotation.x += s * curve * 0.31;
      // Let the weighted arm hang lower. The opposite sleeve follows
      // the rib cage before the forearm and fingers catch up.
      arm.rotation.z +=
        s * (-0.074 * idle.amount + 0.023 * idle.breath) -
        0.049 * idle.shoulder;
      arm.rotation.x += 0.047 * s * idle.wrist - 0.045 * idle.breath;
      forearm.rotation.x += 0.104 * idle.amount + 0.101 * s * idle.wrist;
      // Start at the shoulder. The elbow follows by a fraction of a
      // breath, with a longer, softer arc on the free side.
      const cycle = idle.phase * 1.64 + (s > 0 ? 0.8 : 3.45);
      const drift = idle.amount * (1 - planted) * (1 - gesture * 0.45);
      arm.rotation.x += drift * 0.094 * Math.sin(cycle);
      // Leave the wrist behind the advancing elbow, then sweep it in as
      // the hand passes the waist. Keep the running line clear of the hip.
      const carry = run * (1 - airborne) * (1 - dash) * (1 - planted);
      arm.rotation.z += s * carry * (0.082 + 0.046 * pump);
      forearm.rotation.x +=
        carry * (0.105 + 0.19 * s * Math.sin(steps.stride + 0.58));
      arm.rotation.z += s * drift * 0.065 * Math.sin(0.67 * cycle);
      forearm.rotation.x -= drift * (0.067 + 0.14 * Math.sin(cycle - 0.86));
      if (s > 0) {
        arm.rotation.z += 0.12 * gesture;
        arm.rotation.x -= 0.29 * gesture;
        forearm.rotation.x -= 1.08 * gesture;
      }
    }

    rig.stride.set(
      -Math.sin(legs[0].thigh.rotation.x),
      -Math.sin(legs[1].thigh.rotation.x),
      Math.min(1, run * 0.68 + dash * 0.62 + 0.75 * airborne),
    );
    // The sheath follows the final shoulder line, including the bow.
    dance?.upperBody(rig);
    wield(walker.sword, run, dash, airborne, bow, pivoting);
    // The little finger settles first. Let the index stay extended through
    // the gesture, then oppose the thumb as the sword reaches the palm.
    for (let i = 0; i < 2; i++) {
      const side = limbs[i].s;
      const grip =
        i === 0 ? T.MathUtils.smootherstep(sword.drawn, 0.22, 0.52) : 0;
      const free = 1 - grip;
      const open = i === 1 ? Math.max(gesture, bow, planted * 0.66) : 0;
      const wave = side * idle.wrist + 0.46 * idle.breath;
      const curl =
        0.92 * grip +
        free * (0.18 + 0.07 * run + 0.1 * dash + 0.052 * wave - 0.32 * open);
      // Unfurl from the index to the little finger. The wrist lags the
      // elbow, then rolls back as the small fingers fold into the palm.
      const phase = idle.phase * 1.64 + (side > 0 ? 0.8 : 3.45);
      const float = free * idle.amount * (1 - planted);
      const ripple = float * Math.sin(phase - 1.4);
      const flex = free * run * Math.sin(steps.stride + side * 0.87);
      limbs[i].forearm.rotation.y +=
        side *
        (0.39 * ripple +
          0.13 * flex +
          0.25 * float +
          0.38 * free * run * (1 - dash) * (1 - planted));
      // Turn the inner wrist toward the face as the elbow lifts.
      // At rest let each forearm fall back towards the hip.
      limbs[i].forearm.rotation.z -=
        side *
        (0.045 * float + 0.035 * ripple + (i === 1 ? 0.21 * gesture : 0));
      rig.hands[i].set(
        curl + 0.17 * ripple + 0.09 * flex,
        free * (0.085 * wave - 0.19 * open + 0.13 * side * swing) +
          0.165 * ripple,
        free * (0.056 + 0.112 * open + 0.055 * airborne - 0.021 * run) +
          0.035 * ripple,
        free * (0.045 * wave + 0.16 * open - 0.09 * side * swing) +
          0.125 * float * Math.sin(phase - 1.9),
      );
      rig.fingers[i].set(
        curl +
          0.19 * free +
          0.19 * float * Math.sin(phase - 2.48) +
          0.08 * flex,
        curl +
          0.085 * free +
          0.17 * float * Math.sin(phase - 2.16) +
          0.05 * flex,
        curl -
          0.026 * free +
          0.15 * float * Math.sin(phase - 1.84) -
          0.015 * flex,
        curl -
          0.13 * free +
          0.13 * float * Math.sin(phase - 1.52) -
          0.04 * flex,
      );
    }
    if (bow) {
      rig.gaze.z = T.MathUtils.smoothstep(bow, 0.68, 1);
      rig.gaze.y -= 0.22 * bow;
    }
    limbs[1].forearm.rotation.y += 1.14 * gesture + 0.127 * idle.wrist;
    // Spot the turn like a dancer: the eyes stay on the audience,
    // then find it again before the shoulders complete the pirouette.
    if (pivot) {
      const spot = Math.sin(rotation) * pivot;
      head.rotation.y -= 0.59 * spot;
      rig.gaze.x -= 0.52 * spot;
    }
    moments?.pose(rig);
    // Read the resolved pose, including the sword's waist turn. Neither
    // orbiting the camera nor turning the head alone pulls the hem.
    const twist =
      sword.figure || bow
        ? torso.rotation.y
        : torso.rotation.y * (dance?.weight ?? 0);
    const sweep = spin + 0.56 * twist;
    const delta = turnStep + sweep - previousTwist;
    previousTwist = sweep;
    drape.step(
      dt,
      reduce,
      liftOff,
      turn + Math.atan2(Math.sin(delta), Math.cos(delta)),
      run,
      dash,
      settle,
      swing,
      breath,
      look.yaw - lastLook,
      body.rotation.y,
    );
    rig.bend.set(drape.curl, drape.sway, drape.lift, drape.twist);
    rig.flow.copy(drape.flow);
    // Cancel part of the torso and head pitch so the long locks hang
    // under gravity while reading and leaning down to the cat.
    const hanging =
      0.74 * crouch +
      0.13 * (moments?.reading ?? 0) -
      0.18 * (moments?.clouds ?? 0);
    rig.pony.rotation.set(
      drape.pitch - hanging,
      -drape.sway * 0.21,
      drape.roll * 0.76,
    );
    rig.tails.rotation.x -= 0.56 * crouch;
    sash.rotation.z = 0.064 * swing + 0.24 * drape.twist;
    rig.skirt.rotation.set(
      -0.61 * torso.rotation.x - 0.46 * crouch,
      0.04 * swing - 0.25 * drape.twist,
      -0.052 * swing + 0.039 * idle.hip,
    );
    if (moments) {
      rig.skirt.scale.y = T.MathUtils.lerp(standingLength, 1, crouch);
      rig.fabric.uniforms.gather.value = crouch;
    }
    if (!bot.visible) return;
    const hover = reduce ? 0 : Math.sin(now * 0.003);
    const side = 0.756 + 0.064 * hover + 0.428 * (dance?.weight ?? 0);
    const trail = run * 0.229 + dash * 0.404;
    // Keep the guide clear of the leading shoulder on sideways dashes.
    const lag = Math.max(-0.11, trail * Math.sin(heading - yaw));
    const depth = trail * Math.cos(heading - yaw);
    bot.position.set(
      x - (side + lag) * Math.cos(yaw) - depth * Math.sin(yaw),
      1.557 +
        0.23 * (dance?.weight ?? 0) +
        0.064 * hover -
        0.16 * dash +
        liftOff * 0.46,
      z + (side + lag) * Math.sin(yaw) - depth * Math.cos(yaw),
    );
    clearShoulder(bot.position, steps.pose, liftOff);
    bot.position.y += ground;
    bot.rotation.set(
      0.058 * hover + 0.147 * run + look.reply * 0.1 - look.pulse * 0.17,
      yaw + 0.594 + 0.101 * hover + 0.95 * look.reply,
      -0.23 * lean - 0.124 * dash - 0.21 * look.reply,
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
) {
  const rig = explorer(scene, wake);
  const outfit = batchOutfit(scene, rig.body, rig.fabric);
  const moments = new CompanionMoments();
  const pose = animateVisitor(rig, moments);
  const trail = swordTrail(scene, rig.blade);
  const shadow = visitorShadow(scene, rig, sun, deck);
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
    shadow();
    trail(walker, dt, reduce);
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
