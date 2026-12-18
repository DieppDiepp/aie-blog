import { terrainHeight } from "./terrain";
import * as T from "three";
import { swordPose } from "./sword-pose";
import { swordTrail } from "./sword-trail";
import { Glance } from "./visitor-glance";
import { Drape } from "./drape";
import { visitorShadow } from "./visitor-shadow";
import { RUN, SPRINT, type Walker } from "./movement";
import { batchOutfit } from "./outfit";
import { explorer } from "./visitorModel";
import { Footstep, ankleHeight } from "./gait";
import { clearShoulder } from "./companion";

// The rig also runs without a renderer so its contact poses can be
// evaluated against the same geometry and deck as the live character.
export function animateVisitor(rig: ReturnType<typeof explorer>) {
  const { body, torso, head, sash, limbs, bot } = rig;
  const drape = new Drape();
  const look = new Glance();
  const wield = swordPose(rig);
  const legs = limbs.map((limb) => ({ ...limb, foot: new Footstep(limb.s) }));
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
  ) {
    const { x, z, heading, yaw } = walker.pose;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    // A teleport replaces the pose. No backwards lean or half-dash
    // should carry over to a fresh arrival at a different door.
    if (previousPose !== walker.pose) {
      previousPose = walker.pose;
      previousHeading = heading;
      run = pace = dash = sprint = bank = 0;
      for (const leg of legs) leg.foot.reset();
      drape.clear();
      look.reset();
    }
    const difference = heading - (previousHeading ?? heading);
    previousHeading = heading;
    const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
    bank +=
      (T.MathUtils.clamp((turn / Math.max(dt, 0.001)) * 0.03, -0.24, 0.24) -
        bank) *
      ease(11);
    pace += (Math.min(SPRINT, walker.speed) - pace) * ease(23);
    const travel =
      (x - body.position.x) * Math.sin(heading) +
      (z - body.position.z) * Math.cos(heading);
    run += (Math.min(1, walker.speed / 4.5) - run) * ease(19);
    sprint +=
      (T.MathUtils.smoothstep(walker.speed, RUN, SPRINT) - sprint) * ease(12);
    dash +=
      (Number(walker.dashing && walker.speed > 0.5) - dash) *
      ease(walker.dashing ? 29 : 14);

    const ground = terrainHeight(x, z);
    const liftOff = walker.altitude;
    const airborne = T.MathUtils.smoothstep(liftOff, 0, 0.81);
    const settle = walker.compression;
    const phase = (walker.stride / (2 * Math.PI)) % 1;
    const swing = Math.cos(walker.stride + 0.925 * run) * run;
    const loading = Math.cos(2 * walker.stride - 1.22 * run);
    const breath = reduce ? 0 : Math.sin(now * 0.0026) * (1 - run);
    const lean = reduce ? 0 : bank * run;
    // Plant a lead foot when fencing from rest. Ease back into the
    // existing gait as soon as input moves the runner, with no root motion.
    const sword = walker.sword;
    const beat = sword.phase;
    const planted = sword.move
      ? (1 - run) *
        (1 - dash) *
        (1 - airborne) *
        (1 - settle) *
        (sword.previous ? 1 : T.MathUtils.smoothstep(beat, 0, 0.34)) *
        (sword.chained ? 1 : 1 - T.MathUtils.smoothstep(beat, 0.69, 1))
      : 0;
    const drive =
      planted * Math.sin(Math.PI * T.MathUtils.smoothstep(beat, 0.21, 0.87));
    const lunge =
      drive * (sword.move === 4 ? 0.14 : sword.move === 5 ? 0.104 : 0.047);
    // Hips settle on the support foot and rise through flight.
    const height =
      1.004 -
      0.107 * run -
      (reduce ? 0.02 : 0.05) * loading * run -
      0.132 * dash -
      0.156 * settle -
      0.066 * planted -
      lunge * 0.61;
    body.position.set(x, ground + liftOff - 0.069, z);
    body.rotation.y = heading;
    torso.position.set(0.015 * swing - drive * 0.035, height, lunge * 0.53);
    torso.rotation.set(
      0.035 +
        0.175 * run +
        0.095 * sprint +
        0.39 * dash +
        0.01 * breath +
        0.18 * settle +
        0.11 * airborne,
      0.166 * swing,
      -0.043 * swing - lean,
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
      reduce ? 0 : 0.05 * swing - lean * 0.4,
    );
    sash.rotation.x = -0.079 - 0.116 * dash - 0.13 * airborne;
    const rest = (1 - run) * (1 - dash) * (1 - airborne) * (1 - planted);
    head.rotation.z -= rest * (0.036 + 0.013 * breath);
    torso.rotation.y -= rest * 0.085;
    head.rotation.y += rest * 0.126;
    const atRest =
      walker.speed < 0.05 && !walker.airborne && !walker.dashing && !sword.busy;
    const lastLook = look.yaw;
    look.step(dt, (previewAngle ?? yaw) - heading, atRest, bot.visible, reduce);
    // Let the long locks trail the turn of the head. The skirt is driven
    // only by the body, so looking aside never moves the hem.
    drape.step(
      dt,
      reduce,
      liftOff,
      turn,
      run,
      dash,
      settle,
      swing,
      breath,
      look.yaw - lastLook,
    );
    rig.bend.set(drape.curl, drape.sway, drape.lift, drape.twist);
    rig.pony.rotation.set(drape.pitch, 0, drape.roll * 0.82);
    sash.rotation.z = 0.064 * swing + 0.24 * drape.twist;
    rig.skirt.rotation.set(
      -0.61 * torso.rotation.x,
      0.04 * swing + 0.16 * drape.twist,
      -0.052 * swing,
    );
    head.rotation.y += look.yaw;
    head.rotation.x += look.pitch;
    rig.gaze.copy(look.eyes);
    if (sword.busy || walker.dashing) rig.gaze.z = 0;
    for (const light of rig.lights) light.scale.y = 1 - 0.86 * look.pulse;
    for (const { s, thigh, calf, boot, arm, forearm, foot } of legs) {
      const t = (phase + (s === 1 ? 0 : 0.5)) % 1;
      foot.step(t, pace, walker.striding, travel, dt);
      // Slide the support ankle backward by the distance travelled,
      // then transfer the load from heel to toe before recovery.
      const forward = T.MathUtils.lerp(
        foot.forward * (1 - dash) +
          dash * (s * 0.439 - 0.18) -
          s * (0.16 * planted + lunge),
        s > 0 ? 0.21 : -0.39,
        airborne,
      );
      const lift = T.MathUtils.lerp(
        foot.lift * (1 - dash) + dash * (s > 0 ? 0.012 : 0.18),
        s > 0 ? 0.27 : 0.14,
        airborne,
      );
      const pitch = T.MathUtils.lerp(
        foot.pitch * (1 - dash) + (s < 0 ? 1.24 : 0.08) * dash,
        s > 0 ? 0.27 : 1.03,
        airborne,
      );
      const drop = height - ankleHeight(pitch) - lift;
      const knee =
        2 * Math.acos(Math.min(0.999, Math.hypot(drop, forward) / 0.9));
      const gather =
        foot.gathered * (1 - planted) * (1 - airborne) * (1 - dash);
      thigh.position.set(s * (0.089 - 0.008 * gather), height, 0);
      thigh.rotation.x = -Math.atan2(forward, drop) - knee * 0.5;
      thigh.rotation.z =
        s *
        T.MathUtils.lerp(0.042 - 0.034 * run + 0.118 * planted, -0.033, gather);
      calf.rotation.x = knee;
      boot.rotation.x = pitch - thigh.rotation.x - knee;
      boot.rotation.y =
        (0.103 - 0.068 * gather) * s * (1 - run) +
        (s === 1 ? 0.32 : -0.105) * planted;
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
    }

    rig.stride.set(
      -Math.sin(legs[0].thigh.rotation.x),
      -Math.sin(legs[1].thigh.rotation.x),
      Math.min(1, run * 0.68 + dash * 0.62 + 0.75 * airborne),
    );
    wield(walker.sword, run, dash, airborne, reduce);
    const hover = reduce ? 0 : Math.sin(now * 0.003);
    const side = 0.756 + 0.064 * hover;
    const trail = run * 0.229 + dash * 0.404;
    // Keep the guide clear of the leading shoulder on sideways dashes.
    const lag = Math.max(-0.11, trail * Math.sin(heading - yaw));
    const depth = trail * Math.cos(heading - yaw);
    bot.position.set(
      x - (side + lag) * Math.cos(yaw) - depth * Math.sin(yaw),
      1.557 + 0.064 * hover - 0.16 * dash + liftOff * 0.46,
      z + (side + lag) * Math.sin(yaw) - depth * Math.cos(yaw),
    );
    clearShoulder(bot.position, walker.pose, liftOff);
    bot.position.y += ground;
    bot.rotation.set(
      0.058 * hover + 0.147 * run + look.reply * 0.1 - look.pulse * 0.17,
      yaw + 0.594 + 0.101 * hover + 0.95 * look.reply,
      -0.23 * lean - 0.124 * dash - 0.21 * look.reply,
    );
  }
  return advance;
}

export function visitor(
  scene: T.Object3D,
  sun: T.Vector3,
  deck?: T.Texture | null,
  wake?: () => void,
) {
  const rig = explorer(scene, wake);
  const outfit = batchOutfit(scene, rig.body, rig.fabric);
  const pose = animateVisitor(rig);
  const trail = swordTrail(scene, rig.blade);
  const shadow = visitorShadow(scene, rig, sun, deck);
  function advance(walker: Walker, now: number, dt: number, reduce: boolean) {
    pose(walker, now, dt, reduce);
    shadow();
    trail(walker, dt, reduce);
  }
  // Slightly warmer bounce on the visitor keeps dark fabrics readable
  // against the cool deck without adding lights to every plaza material.
  function illuminate(d: number, n: number) {
    rig.face.material.color.setRGB(
      1 - 0.19 * n,
      1 - 0.17 * d - 0.17 * n,
      1 - 0.27 * d + 0.1 * n,
    );
    rig.illuminate(d, n);
  }
  return Object.assign(advance, {
    illuminate,
    fabric: rig.fabric,
    portrait: rig.face.material,
    fitPortrait: outfit?.fitPortrait,
    body: rig.body,
    head: rig.head,
    express: rig.express,
    gaze: rig.gaze,
  });
}
