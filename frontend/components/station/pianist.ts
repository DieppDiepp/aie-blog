import * as T from "three";
import type { KeyContact } from "./keybed";
import { pianoContact } from "./piano-contact";
import { ankleHeight, heelDepth, heelRim } from "./gait";
import { heelZ, toePitch } from "./sustain";
import { preparation, type RecitalCue } from "./recital";
import type { explorer } from "./visitorModel";
import { deck, keyX, seatZ, sharp } from "./grand-piano";

type Rig = ReturnType<typeof explorer>;

// Solve in the bodice frame. The upper sleeve's nonuniform tailoring
// would squash a bent forearm, so put the lower joint back in metres
// before rolling the palm down towards the keys.
function reach({ arm, forearm, s }: Rig["limbs"][number]) {
  const direction = new T.Vector3(),
    pole = new T.Vector3(),
    elbow = new T.Vector3();
  const vertical = new T.Vector3(0, -1, 0),
    yAxis = new T.Vector3(),
    xAxis = new T.Vector3(),
    zAxis = new T.Vector3();
  const frame = new T.Matrix4(),
    roll = new T.Quaternion(),
    from = new T.Quaternion();
  // Match the actual shoulder-to-elbow distance on the fitted model.
  const upper = -forearm.position.y;
  return (target: T.Vector3, blend: number, lower = 0.447) => {
    direction.subVectors(target, arm.position);
    const d = T.MathUtils.clamp(
      direction.length(),
      0.115,
      upper + lower - 0.001,
    );
    direction.normalize();
    const along = (upper * upper - lower * lower + d * d) / (2 * d);
    // Open the elbows beside the ribs. With the elbow below the keys,
    // the heel of the palm struck first and the fingertips pointed up.
    // A relaxed elbow comes in beside the waist as the hand takes
    // the keys. Keep the open pose through the seating transition.
    const playing = T.MathUtils.smoothstep(0.447 - lower, 0, 0.137);
    pole.set((2.15 - 1.62 * playing) * s, -1, -0.31);
    pole.addScaledVector(direction, -pole.dot(direction)).normalize();
    elbow
      .copy(direction)
      .multiplyScalar(along)
      .addScaledVector(
        pole,
        Math.sqrt(Math.max(0, upper * upper - along * along)),
      );
    from.copy(arm.quaternion);
    arm.quaternion.setFromUnitVectors(vertical, yAxis.copy(elbow).normalize());

    elbow.add(arm.position);
    yAxis.subVectors(elbow, target).normalize();
    zAxis.set(-s, 0, 0);
    xAxis.crossVectors(yAxis, zAxis).normalize();
    zAxis.crossVectors(xAxis, yAxis);
    frame.makeBasis(xAxis, yAxis, zAxis);
    roll.setFromRotationMatrix(frame).premultiply(arm.quaternion.invert());
    arm.quaternion.invert().slerp(from, 1 - blend);
    roll.slerp(forearm.quaternion, 1 - blend);
    // Undo the sleeve compression proportionally as we sit down.
    const scale = arm.scale;
    frame.makeScale(
      1 + blend * (1 / scale.x - 1),
      1,
      1 + blend * (1 / scale.z - 1),
    );
    forearm.matrixAutoUpdate = false;
    forearm.matrix
      .makeRotationFromQuaternion(roll)
      .scale(sleeve)
      .premultiply(frame)
      .setPosition(forearm.position);
    forearm.matrixWorldNeedsUpdate = true;
  };
}
const sleeve = new T.Vector3(0.676, 1, 0.694);
// At the close G–C exchange the thumbs still clear one another.
// A wider gap pushes the melody finger away from middle C.
const handGap = keyX(55) - keyX(60);

export function pianist(rig: Rig, x: number, z: number, touch?: KeyContact) {
  const { body, torso, bot, head, limbs, skirt, pony, tails } = rig;
  const joints = [
    body,
    torso,
    head,
    bot,
    pony,
    skirt,
    tails,
    ...limbs.flatMap((l) => [l.arm, l.forearm, l.thigh, l.calf, l.boot]),
  ];
  const current = body.position.clone(),
    heading = body.quaternion.clone(),
    standingSkirt = skirt.scale.clone();
  const saved = joints.map((node) => ({
    canBlend: !limbs.some(
      (l) => node === l.arm || node === l.forearm || node === body,
    ),
    node,
    position: node.position.clone(),
    quaternion: node.quaternion.clone(),
    scale: node.scale.clone(),
    auto: node.matrixAutoUpdate,
  }));
  const mood = rig.mood.clone(),
    gaze = rig.gaze.clone();
  const palms = rig.hands.map((h) => h.clone()),
    digits = rig.fingers.map((f) => f.clone());
  let entered = false;
  const hands = limbs.map((l, i) => {
    const contact = pianoContact(
      i,
      rig.pianoPads,
      rig.fabric.uniforms.pianoPalm.value,
      rig.fabric.uniforms.pianoNormal.value[i],
    );
    return {
      contact,
      place: reach(l),
      x: contact.home,
      press: 0,
      load: 0,
      roll: 0,
      sweep: 0,
      black: 0,
    };
  });
  const seatedWrist = new T.Vector3(),
    target = new T.Vector3(),
    inverse = new T.Matrix4();
  let age = 0,
    look = 0,
    eyes = 0,
    turn = 0,
    sway = 0,
    effort = 0,
    release = 0,
    intent = 0;
  // Call after the standing animation and before projecting the shadow.
  function step(
    keys: readonly number[],
    dt: number,
    reduced: boolean,
    seated = 1,
    lead?: RecitalCue,
  ) {
    const blend = T.MathUtils.clamp(seated, 0, 1);
    if (!entered) {
      entered = true;
      palms.forEach((p, i) => {
        p.copy(rig.hands[i]);
        digits[i].copy(rig.fingers[i]);
      });
      mood.copy(rig.mood);
      gaze.copy(rig.gaze);
      for (const { node, position, quaternion, scale } of saved) {
        position.copy(node.position);
        quaternion.copy(node.quaternion);
        scale.copy(node.scale);
      }
    }
    touch?.clear();
    for (const pad of rig.pianoPads) pad.w = 0;
    if (!blend) {
      for (const { forearm } of limbs) forearm.matrixAutoUpdate = true;
      skirt.scale.copy(standingSkirt);
      return;
    }
    current.copy(body.position);
    heading.copy(body.quaternion);
    const tick = reduced ? 0 : T.MathUtils.clamp(dt, 0, 0.1);
    age += tick;
    let bass = Infinity,
      treble = -Infinity;
    if (lead && !reduced) {
      bass = lead.left.held || Infinity;
      treble = lead.right.held || -Infinity;
    } else {
      for (const note of keys) {
        if (!Number.isInteger(note) || note < 21 || note > 108) continue;
        if (note < 60) bass = Math.min(bass, note);
        else treble = Math.max(treble, note);
      }
    }
    // Slide the thumbs as a pair for a direct preview. The actual score
    // can pass a key between hands, so its grip targets take precedence.
    const leftKey =
      !reduced && lead && lead.left.delay <= preparation ? lead.left.key : bass;
    const rightKey =
      !reduced && lead && lead.right.delay <= preparation
        ? lead.right.key
        : treble;
    const leftX = Number.isFinite(leftKey) ? keyX(leftKey) : hands[1].x;
    const rightX = Number.isFinite(rightKey) ? keyX(rightKey) : hands[0].x;
    const spread = Math.max(0, (handGap - leftX + rightX) * 0.5);
    const playing = bass !== Infinity || treble !== -Infinity;
    const ease = (rate: number) => (reduced ? 1 : 1 - Math.exp(-rate * tick));
    // Read ahead with the eyes, then follow with the chin. The torso
    // stays over both wrists so wide bass intervals do not pull the pose.
    const phrasing = !reduced && lead && lead.bar >= 0;
    const bar = phrasing ? lead.bar : 0;
    const ending = phrasing ? lead.ending : 0;
    const cadence = T.MathUtils.smootherstep(ending, 0.21, 0.84);
    const pulse = phrasing ? lead.accent : 0;
    const breath = reduced ? 0 : Math.sin(age * 1.81);
    const gazeKey = Number.isFinite(rightKey) ? rightX : leftX;
    const center = (hands[0].x + hands[1].x) * 0.5;
    const focus = phrasing ? 1 - cadence : 0;
    const follow =
      playing || Number.isFinite(rightKey) || Number.isFinite(leftKey);
    eyes += ((follow ? gazeKey * focus : 0) - eyes) * ease(13);
    turn += (eyes - turn) * ease(5);
    look += ((playing && !reduced ? center : 0) - look) * ease(5);
    sway += (Math.sin(Math.PI * bar) * focus - sway) * ease(5);
    effort += (pulse - effort) * ease(pulse > effort ? 11 : 4);
    intent += (focus - intent) * ease(4);
    release += (cadence - release) * ease(cadence > release ? 5 : 1.65);
    const lift = release + 0.15 * (1 - intent) * (1 - release);
    const beat = 0.55 * breath + 0.45 * sway;
    body.position.set(x, deck, z + seatZ);
    body.rotation.set(0, 0, 0);
    torso.position.set(look * 0.19, 0.639, 0);
    torso.rotation.set(
      0.115 + 0.012 * beat + 0.033 * effort - 0.041 * release,
      look * 0.21 + 0.028 * sway,
      -look * 0.23 - 0.025 * sway,
    );
    head.rotation.set(
      0.23 + 0.017 * breath + 0.053 * effort - 0.154 * lift,
      look * 0.31 + turn * 0.55 - 0.21 * release,
      -0.052 + 0.045 * sway + 0.077 * release,
    );
    rig.gaze.set(
      T.MathUtils.clamp(3.1 * eyes - 1.3 * turn - 0.52 * release, -1, 1),
      -0.68 + 0.69 * lift - 0.12 * effort,
      reduced ? 0 : rig.gaze.z,
    );
    rig.mood.set(
      0.4 + 0.07 * beat - 0.13 * intent + 0.39 * release,
      0.04 + 0.15 * intent + 0.32 * effort,
      0.06 + 0.2 * release + 0.1 * Math.max(0, sway),
      0,
    );
    skirt.scale.y = 0.691;
    skirt.rotation.set(-0.38, 0, 0);
    tails.rotation.set(0.25, 0, 0);
    pony.rotation.set(-0.12 + 0.024 * beat, 0, -0.036 * beat);
    bot.position.set(x - 0.82, deck + 1.49 + 0.039 * beat, z + 1.12);
    bot.rotation.set(0, -2.19, 0.12 * beat);
    // Only an explicit note preview without a score uses the two-anchor pose.
    const preview = !lead?.fingering && keys.length > 0;
    const rightGrip = preview
      ? undefined
      : hands[0].contact.guide(lead, reduced, tick);
    const leftGrip = preview
      ? undefined
      : hands[1].contact.guide(lead, reduced, tick);
    // Both shoulders depend on the same seated torso. Resolve the shared
    // parent chain once, only when the keyboard needs world-space contact.
    if (blend > 0.5 && (rightGrip || leftGrip))
      torso.updateWorldMatrix(true, false);
    else torso.updateMatrix();
    inverse.copy(torso.matrix).invert();
    if (rightGrip && leftGrip) {
      // When the hands trade B3, tuck only the free thumb(s) towards
      // the index finger. The sounding key retains priority.
      const a = rightGrip.thumb,
        b = leftGrip.thumb;
      const clearance = 0.024 - (b.x - a.x);
      if (clearance > 0) {
        const r = T.MathUtils.smoothstep(a.y, 0.819, 0.832),
          l = T.MathUtils.smoothstep(b.y, 0.819, 0.832);
        const shift = clearance / Math.max(1, r + l);
        a.x -= shift * r;
        b.x += shift * l;
      }
    }
    for (let i = 0; i < limbs.length; i++) {
      const { s, thigh } = limbs[i];
      thigh.position.set(0.085 * s, 0.639, 0);
      const hand = hands[i];
      const note = s > 0 ? bass : treble;
      const active = Number.isFinite(note);
      const cue = s > 0 ? lead?.left : lead?.right;
      const advance =
        cue &&
        !reduced &&
        cue.delay <= preparation &&
        (!active || cue.key !== note);
      const grip = i === 0 ? rightGrip : leftGrip;
      const aim = grip
        ? grip.x + grip.lateral
        : s > 0
          ? leftX + spread
          : rightX - spread;
      const progress = advance
        ? T.MathUtils.smoothstep(preparation - cue.delay, 0, preparation - 0.03)
        : 0;
      // Use the scheduled note's time, not a frame counter. A travelling
      // wrist lifts away from the old key and settles just before attack.
      const step = grip
        ? aim - hand.x
        : (aim - hand.x) * (advance ? ease(6 + progress * 30) : ease(28));
      const limit = 2.45 * tick;
      hand.x += reduced ? aim - hand.x : T.MathUtils.clamp(step, -limit, limit);
      const attack = advance
        ? 1 - T.MathUtils.smoothstep(cue.delay, 0, 0.068)
        : Number(active);
      hand.press +=
        (attack - hand.press) *
        ease(attack > hand.press ? 62 : advance ? 25 : 12);
      let height: number, forward: number;
      if (grip) {
        // Wrist weight and rotation follow the active finger, while
        // the pad positions stay pinned to the audio clock.
        const load = Math.min(1, grip.pressure * 0.6);
        hand.load += (load - hand.load) * ease(load > hand.load ? 24 : 13);
        hand.roll += (grip.tilt - hand.roll) * ease(22);
        hand.sweep += (grip.sweep - hand.sweep) * ease(32);
        height =
          0.845 + 0.006 * grip.reach + 0.019 * grip.arc - 0.005 * hand.load;
        // Approach mixed groups a little farther up the keyboard, so a
        // held natural can stay anchored as its neighbour reaches a sharp.
        forward =
          0.348 +
          0.006 * grip.black +
          0.038 * grip.reach +
          0.009 * grip.approach * Math.max(0, 1 - grip.reach);
      } else {
        hand.black += (Number(active && sharp(note)) - hand.black) * ease(24);
        const lift = Math.min(0.061, Math.abs(aim - hand.x) * 0.33);
        height =
          0.815 +
          0.016 * hand.black -
          0.002 * T.MathUtils.smoothstep(Math.abs(hand.x), 0.35, 0.6) +
          0.042 * (1 - hand.press) +
          lift;
        forward = 0.458 + 0.061 * hand.black;
      }
      target
        .set(
          hand.x + (grip ? 0.014 : 0.012) * s,
          height / body.scale.y,
          forward,
        )
        .applyMatrix4(inverse);
      hand.place(target, blend, grip ? 0.31 : 0.447);
      if (grip && blend > 0.5) {
        if (blend < 1)
          seatedWrist.set(hand.x + 0.014 * s, height, seatZ + forward);
        limbs[i].arm.updateWorldMatrix(false, false);
        hand.contact.place(
          limbs[i].forearm,
          x,
          deck,
          z,
          T.MathUtils.smoothstep(blend, 0.5, 1),
          hand.roll,
          hand.sweep,
          blend < 1 ? seatedWrist : undefined,
          touch,
        );
      }
      const arch = reduced ? 0 : hand.press;
      const float = reduced ? 0 : Math.sin(progress * Math.PI);
      rig.hands[i]
        .set(0.055 + 0.09 * arch, -0.08 * float, 0.04 - 0.022 * arch, 0)
        .lerp(palms[i], 1 - blend);
      rig.fingers[i]
        .set(
          -0.13 - 0.27 * arch,
          -0.085 - 0.19 * arch,
          0,
          -0.07 - 0.15 * arch - 0.18 * float,
        )
        .lerp(digits[i], 1 - blend);
    }
    if (blend < 1) {
      body.position.lerp(current, 1 - blend);
      body.quaternion.slerp(heading, 1 - blend);
      // A bent thigh projects a cosine on the vertical axis. Linear hip
      // descent would put the boots ten centimetres below the deck.
      const descent = (1 - Math.cos(blend * 1.42)) / (1 - Math.cos(1.42));
      // Keep the hips ahead of the cushion until the knees start bending.
      body.position.z = T.MathUtils.lerp(current.z, z + seatZ, descent);
      for (const { node, position, quaternion, scale, canBlend } of saved) {
        if (!node.matrixAutoUpdate || !canBlend) continue;
        node.position.lerp(position, 1 - blend);
        if (
          node === torso ||
          node === limbs[0].thigh ||
          node === limbs[1].thigh
        )
          node.position.y = T.MathUtils.lerp(position.y, 0.639, descent);
        node.quaternion.slerp(quaternion, 1 - blend);
        node.scale.lerp(scale, 1 - blend);
      }
      // Z selects a discrete eyelid frame. Only blend the gaze direction.
      rig.gaze.x = T.MathUtils.lerp(gaze.x, rig.gaze.x, blend);
      rig.gaze.y = T.MathUtils.lerp(gaze.y, rig.gaze.y, blend);
      rig.mood.lerp(mood, 1 - blend);
    }
    // Raise the right toe before it reaches the lyre. Keep the left boot
    // on the plinth, behind the soft pedal. Both knees solve after the hip
    // blend so the soles follow the deck on the way down and back up.
    const pedal = reduced ? 0 : (lead?.pedal ?? 0);
    const pitch = toePitch(pedal, body.scale.y);
    const advance = T.MathUtils.smootherstep(blend, 0.28, 1);
    const gather = T.MathUtils.smoothstep(blend, 0, 0.28);
    for (const { s, thigh, calf, boot } of limbs) {
      const right = s < 0;
      const tilt = right
        ? pitch * T.MathUtils.smoothstep(blend, 0.05, 0.53) +
          0.072 * Math.sin(advance * Math.PI)
        : 0;
      const targetZ = right
        ? heelZ - heelRim * Math.cos(tilt) - heelDepth * Math.sin(tilt)
        : -0.825;
      const forward =
        T.MathUtils.lerp(current.z, z + targetZ, advance) - body.position.z;
      const drop =
        thigh.position.y -
        ankleHeight(-tilt) -
        (deck + 0.009 - body.position.y) / body.scale.y;
      const knee = 2 * Math.acos(Math.min(1, Math.hypot(drop, forward) / 0.9));
      const hip = -Math.atan2(forward, drop) - knee / 2;
      thigh.rotation.set(
        T.MathUtils.lerp(thigh.rotation.x, hip, gather),
        0,
        thigh.rotation.z * (1 - gather),
      );
      calf.rotation.set(T.MathUtils.lerp(calf.rotation.x, knee, gather), 0, 0);
      boot.rotation.set(
        T.MathUtils.lerp(boot.rotation.x, -tilt - hip - knee, gather),
        T.MathUtils.lerp(boot.rotation.y, right ? 0 : 0.055, gather),
        boot.rotation.z * (1 - gather),
      );
    }
  }
  function leave() {
    if (!entered) return;
    entered = false;
    touch?.clear();
    for (const pad of rig.pianoPads) pad.w = 0;
    age = look = eyes = turn = sway = effort = release = intent = 0;
    for (const hand of hands) {
      hand.press = hand.black = hand.load = hand.roll = hand.sweep = 0;
      hand.contact.reset();
      hand.x = hand.contact.home;
    }
    palms.forEach((p, i) => {
      rig.hands[i].copy(p);
      rig.fingers[i].copy(digits[i]);
    });
    rig.mood.copy(mood);
    rig.gaze.copy(gaze);
    for (const { node, position, quaternion, scale, auto } of saved) {
      node.matrixAutoUpdate = auto;
      node.position.copy(position);
      node.quaternion.copy(quaternion);
      node.scale.copy(scale);
      node.updateMatrix();
    }
  }
  return {
    step,
    leave,
    get settling() {
      return hands[0].contact.settling || hands[1].contact.settling;
    },
  };
}
