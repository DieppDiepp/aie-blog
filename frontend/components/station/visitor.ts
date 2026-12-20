import { SlopeContact } from "./slope-contact";
import { terrainHeight } from "./terrain";
import * as T from "three";
import { Reactions } from "./visitor-expression";
import { RestPose, foldBehind } from "./visitor-rest";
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
  moments = new CompanionMoments(),
) {
  const { body, torso, head, sash, limbs, bot } = rig;
  const standingLength = rig.skirt.scale.y;
  const drape = new Drape();
  const terrain = new SlopeContact();
  const look = new Glance();
  const idle = new RestPose();
  const reaction = new Reactions(rig.mood);
  const legs = limbs.map((limb) => ({ ...limb, foot: new Footstep(limb.s) }));
  let previousTwist = 0;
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
      previousTwist = 0;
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
    // The shoulders lead the hands slightly. During a walk the hips
    // rise over the planted leg, during a run they rise between steps.
    const drive = T.MathUtils.smoothstep(pace, 2.15, 5.6);
    const carry = run * (1 - airborne) * (1 - dash);
    // A lifted, toe-led running step. Preserve the ordinary contact
    // rhythm for footfalls and ripples, and level out into a sprint.
    const spring = reduce ? 0 : carry * drive * (1 - sprint);
    const swing = Math.cos(steps.stride + 0.42 * drive) * run;
    const follow = Math.sin(steps.stride + 0.21 * drive);
    const loading = Math.cos(2 * steps.stride - 1.24 * drive);
    const floatBeat = spring * 0.5 * (1 - loading);
    const breath = reduce ? 0 : Math.sin(now * 0.0026) * (1 - run);
    const lean = reduce ? 0 : bank * run;
    const atRest =
      steps.speed < 0.05 &&
      !walker.airborne &&
      !walker.dashing &&
      !walker.dance.busy;
    idle.step(dt, atRest && !steps.striding && !settle, reduce);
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
      atRest && !steps.striding && !settle && !reaction.voice,
      reduce,
      turn,
      lead,
    );
    const crouch = moments.pet;
    const free =
      1 - Math.max(crouch, moments.clouds, moments.reading, dance.weight);
    const clasp = idle.clasp * free;
    const dip = idle.dip * free;
    // Transfer weight in two beats. Step back onto the turning toe
    // before lifting the free leg, then reverse the order on landing.
    const plant = T.MathUtils.smoothstep(dance.pivot, 0, 0.5),
      rise = T.MathUtils.smoothstep(dance.pivot, 0.5, 1),
      point = dance.point,
      spin = dance.spin;

    const shift =
      0.043 * idle.hip * (1 - crouch) * (1 - rise) -
      0.033 * rise -
      0.027 * point;
    const transfer = -0.126 * crouch;
    // Hips settle on the support foot and rise through flight.
    const stance = terrain.stance(
      x,
      z,
      ground,
      heading + spin,
      body.scale.y,
      run,
      liftOff,
    );
    const height =
      1.004 -
      0.25 * crouch +
      0.06 * rise +
      0.021 * floatBeat -
      dance.sink -
      0.041 * dip -
      stance -
      0.107 * run +
      carry * (0.017 + 0.008 * drive) -
      (reduce ? 0.016 : 0.034) * loading * run -
      0.132 * dash -
      0.156 * settle -
      0.009 * idle.amount +
      0.0045 * idle.breath +
      0.004 * idle.hip ** 2;
    body.position.set(x, ground + liftOff - 0.069 - 0.008 * rise, z);
    body.rotation.set(0, heading + spin, 0);
    const walkSway = carry * (1 - drive);
    const shoulder = 0.105 * swing;
    torso.position.set(
      0.009 * swing + 0.021 * walkSway * follow + shift,
      height,
      transfer,
    );
    torso.rotation.set(
      0.035 +
        0.77 * crouch +
        0.095 * dip +
        0.175 * run -
        0.069 * carry -
        0.061 * walkSway +
        0.072 * sprint +
        0.39 * dash +
        0.01 * breath +
        0.18 * settle +
        0.11 * airborne,
      shoulder + 0.104 * idle.shoulder,
      -0.022 * swing - lean + 0.036 * idle.shoulder - 0.012 * idle.breath,
    );
    head.rotation.set(
      -torso.rotation.x * 0.74,
      -0.84 * shoulder + 0.88 * lean + 0.064 * breath,
      lean * 0.42 - 0.009 * swing,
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
    const curve = lean * (1 - dash) * (1 - airborne);
    torso.rotation.y -= 0.43 * curve;
    head.rotation.y += 0.58 * curve;
    const rest = (1 - run) * (1 - dash) * (1 - airborne);
    head.rotation.z -= rest * (0.036 + 0.013 * breath) + 0.086 * idle.wrist;
    head.rotation.x += 0.029 * idle.breath + 0.046 * clasp + 0.082 * dip;
    head.rotation.z -= 0.074 * dip;
    head.rotation.y -= 0.16 * clasp;
    torso.rotation.y -= rest * 0.085;
    head.rotation.y += rest * 0.126;
    const lastLook = look.yaw;
    look.step(dt, (previewAngle ?? yaw) - heading, atRest, bot.visible, reduce);
    head.rotation.y += look.yaw - 0.072 * idle.shoulder * (1 - look.reply);
    head.rotation.x += look.pitch;
    rig.gaze.copy(look.eyes);
    rig.gaze.x = T.MathUtils.clamp(rig.gaze.x + 1.76 * curve, -1, 1);
    reaction.step(walker, dt, reduce, rig.gaze, head.rotation, look.reply);
    if (walker.dance.busy || walker.dashing) rig.gaze.z = 0;
    if (clasp) {
      rig.gaze.y = T.MathUtils.lerp(rig.gaze.y, -0.36, dip);
      rig.mood.x = T.MathUtils.lerp(rig.mood.x, 0.46 + 0.2 * dip, clasp);
    }
    for (const { s, thigh, calf, boot, arm, forearm, foot } of legs) {
      const t = (phase + (s === 1 ? 0 : 0.5)) % 1;
      foot.step(t, pace, steps.striding, travel, dt, spring);
      // Slide the support ankle backward by the distance travelled,
      // then transfer the load from heel to toe before recovery.
      let forward = T.MathUtils.lerp(
        foot.forward * (1 - dash) +
          (s < 0 ? -0.077 * plant : -0.244 * rise + 0.193 * point) +
          dash * (s * 0.439 - 0.18) -
          transfer,
        s > 0 ? 0.21 : -0.39,
        airborne,
      );
      const lift = T.MathUtils.lerp(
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
      const hipHeight = height + 0.005 * s * idle.hip;
      const gather = foot.gathered * (1 - airborne) * (1 - dash);
      let ankle;
      if (terrain.active) {
        terrain.ankle(
          s * (0.078 - 0.026 * gather),
          forward + transfer,
          pitch,
          lift,
          hipHeight,
        );
        pitch = terrain.pitch;
        forward = terrain.forward - transfer;
        ankle = terrain.height;
      } else ankle = ankleHeight(pitch);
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
      const distance = span / 0.9;
      const soften =
        0.034 * carry * T.MathUtils.smoothstep(foot.lift, 0, 0.018);
      const reach = Math.min(
        0.999,
        soften > 0 && distance > 1 - soften
          ? 1 - (soften * soften) / (distance - 1 + 2 * soften)
          : distance,
      );
      const knee = 2 * Math.acos(reach);
      thigh.position.set(
        s * (0.089 - 0.008 * gather) + shift,
        hipHeight,
        transfer,
      );
      thigh.rotation.x = -Math.atan2(forward, drop) - knee * 0.5;
      thigh.rotation.z =
        s * T.MathUtils.lerp(-0.023 + 0.009 * run, -0.033, gather);
      // The bow points the free foot past the planted toes. A slight
      // turnout keeps the ankles clear as the knees bend.
      thigh.rotation.z += s < 0 ? 0.007 * rise : 0.048 * rise + 0.008 * point;
      // The two 45 cm links project onto the thigh's lateral axis.
      // Cancel the hip translation at the ankle instead of moving the feet.
      const level = Math.max(0.25, reach * reach);
      const tilt = shift / (0.9 * level);
      // The parallel knees shorten the sideways projection of the two
      // links by cos²(knee / 2). Preserve the gathered ankle spacing.
      thigh.rotation.z -= tilt;
      if (dip) thigh.rotation.z -= s * 0.033 * gather * dip * (1 / level - 1);
      boot.rotation.z =
        tilt * thigh.scale.x * calf.scale.x +
        (terrain.active ? terrain.roll : 0);
      calf.rotation.x = knee;
      boot.rotation.x = pitch - thigh.rotation.x - knee;
      boot.rotation.y =
        (s > 0 ? 0.26 * rise + 0.23 * point : 0) +
        (0.065 - 0.03 * gather) * s * (1 - run);
      arm.scale.y = forearm.scale.y = 1;
      // Wrist follow-through and the journal add rotations to this frame.
      arm.rotation.y = forearm.rotation.y = forearm.rotation.z = 0;
      const pump = s * swing;
      arm.rotation.z =
        s *
        (0.118 +
          0.111 * run +
          0.55 * airborne +
          0.17 * settle +
          0.152 * rest +
          0.006 * breath);
      arm.rotation.x = T.MathUtils.lerp(
        (0.073 - 0.045 * rest + 0.168 * run + (0.595 + 0.092 * sprint) * pump) *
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
          rest * (s > 0 ? 0.178 : 0.161),
        -0.72,
        airborne,
      );
      arm.rotation.z -= 0.38 * curve;
      forearm.rotation.x += s * curve * 0.31;
      // Let the weighted arm hang lower. The opposite sleeve follows
      // the rib cage before the forearm and fingers catch up.
      arm.rotation.z += s * 0.008 * idle.breath - 0.011 * idle.shoulder;
      arm.rotation.x += 0.022 * s * idle.wrist - 0.016 * idle.breath;
      forearm.rotation.x += 0.043 * s * idle.wrist;
      // Start at the shoulder. The elbow follows by a fraction of a
      // breath, with a longer, softer arc on the free side.
      const cycle = idle.phase * 1.64 + (s > 0 ? 0.8 : 3.45);
      const drift = idle.amount;
      arm.rotation.x += drift * 0.055 * Math.sin(cycle);
      // Leave the wrist behind the advancing elbow, then sweep it in as
      // the hand passes the waist. Keep the running line clear of the hip.
      arm.rotation.z +=
        s * carry * (0.03 - 0.042 * pump) + s * spring * (0.105 + 0.078 * pump);
      forearm.rotation.x +=
        carry * (0.304 - 0.425 * drive + 0.178 * s * follow + 0.12 * pump);
      forearm.rotation.x += spring * (0.155 + 0.16 * pump);
      forearm.rotation.z -= s * carry * (0.125 + 0.04 * pump);
      arm.rotation.z += s * drift * 0.012 * Math.sin(0.67 * cycle);
      forearm.rotation.x -= drift * 0.08 * Math.sin(cycle - 0.86);
    }

    rig.stride.set(
      -Math.sin(legs[0].thigh.rotation.x),
      -Math.sin(legs[1].thigh.rotation.x),
      Math.min(1, run * 0.68 + dash * 0.62 + 0.75 * airborne),
    );
    dance.upperBody(rig);
    if (reduce && walker.dance.busy) {
      rig.mood.set(0, 0, 0, 0);
      rig.gaze.set(0, 0, 0);
    }
    for (let i = 0; i < 2; i++) {
      const side = limbs[i].s;
      const wave = side * idle.wrist + 0.46 * idle.breath;
      const curl =
        0.18 + 0.07 * run + 0.1 * dash - 0.18 * spring + 0.052 * wave;
      // Unfurl from the index to the little finger. The wrist lags the
      // elbow, then rolls back as the small fingers fold into the palm.
      const phase = idle.phase * 1.64 + (side > 0 ? 0.8 : 3.45);
      const float = idle.amount;
      const ripple = float * Math.sin(phase - 1.4);
      const flex = side * carry * follow;
      limbs[i].forearm.rotation.y +=
        side *
        (0.234 * ripple +
          0.13 * flex +
          0.105 * float +
          0.38 * run * (1 - dash));
      // Keep a small gap between the inside of the wrist and the skirt.
      limbs[i].forearm.rotation.z -= side * (0.098 * rest + 0.012 * ripple);
      rig.hands[i].set(
        curl + 0.17 * ripple + 0.09 * flex,
        0.085 * wave + 0.11 * side * swing + 0.165 * ripple - 0.14 * flex,
        0.056 +
          0.055 * airborne -
          0.021 * run +
          0.035 * ripple +
          0.049 * carry +
          0.068 * spring,
        0.045 * wave -
          0.085 * side * swing +
          0.13 * flex +
          0.125 * spring +
          0.125 * float * Math.sin(phase - 1.9),
      );
      rig.fingers[i].set(
        curl + 0.19 + 0.19 * float * Math.sin(phase - 2.48) + 0.08 * flex,
        curl + 0.085 + 0.17 * float * Math.sin(phase - 2.16) + 0.05 * flex,
        curl - 0.026 + 0.15 * float * Math.sin(phase - 1.84) - 0.015 * flex,
        curl - 0.13 + 0.13 * float * Math.sin(phase - 1.52) - 0.04 * flex,
      );
    }
    if (clasp) foldBehind(rig, clasp, idle.breath);
    moments.pose(rig);
    // Drive the cloth from the dancer's waist, independently of camera yaw.
    const twist = torso.rotation.y * dance.weight;
    const sweep = spin + 0.56 * twist;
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
    const sweepBack = clasp * (0.114 + 0.37 * (1 - clasp));
    rig.pony.rotation.set(
      drape.pitch - hanging - gravity + sweepBack,
      -drape.sway * 0.21 - 0.76 * dance.weight * head.rotation.y,
      drape.roll * 0.76,
    );
    rig.tails.rotation.x -= 0.56 * crouch;
    sash.rotation.z = 0.064 * swing + 0.24 * drape.twist;
    rig.skirt.rotation.set(
      -0.61 * torso.rotation.x - 0.46 * crouch,
      0.04 * swing - 0.25 * drape.twist,
      -0.052 * swing + 0.039 * idle.hip,
    );
    rig.skirt.scale.y = T.MathUtils.lerp(standingLength, 1, crouch);
    rig.fabric.uniforms.gather.value = crouch;
    if (!bot.visible) return;
    const salute = reduce ? 0 : dance.salute;
    rig.fabric.uniforms.guideLids.value = Math.max(look.pulse, salute);
    const hover = reduce ? 0 : Math.sin(now * 0.003);
    const side = 0.756 + 0.064 * hover + 0.428 * dance.weight;
    const trail = run * 0.229 + dash * 0.404;
    // Keep the guide clear of the leading shoulder on sideways dashes.
    const lag = Math.max(-0.11, trail * Math.sin(heading - yaw));
    const depth = trail * Math.cos(heading - yaw);
    bot.position.set(
      x - (side + lag) * Math.cos(yaw) - depth * Math.sin(yaw),
      1.557 +
        0.23 * dance.weight -
        0.156 * salute +
        0.064 * hover -
        0.16 * dash +
        liftOff * 0.46,
      z + (side + lag) * Math.sin(yaw) - depth * Math.cos(yaw),
    );
    clearShoulder(bot.position, steps.pose, liftOff);
    bot.position.y += ground;
    bot.rotation.set(
      0.34 * salute +
        0.058 * hover +
        0.147 * run +
        look.reply * 0.1 -
        look.pulse * 0.17,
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
