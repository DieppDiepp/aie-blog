import * as T from "three";
import type { KeyContact } from "./keybed";
import { finger, thumb as thumbProfile, pianoScale } from "./hand-profile";
import type { Grip } from "./fingering";
import { preparation, type RecitalCue } from "./recital";
import { sharp, keyAngle, topY, hingeZ, keyPickup } from "./keyboard";

const { lerp, smoothstep } = T.MathUtils;
// The end rings are eight-sided ellipses. Project their two axes onto
// the moving key normal (0,1,slope), then test the axes and diagonals.
// This keeps the lowest vertex seated even as the hand pronates.
function support(
  frame: T.Matrix4,
  slope: number,
  side: number,
  thumb: boolean,
) {
  const e = frame.elements;
  const x = e[1] + slope * e[2],
    y = e[5] + slope * e[6],
    z = e[9] + slope * e[10];
  const a =
    (thumb ? thumbProfile.tipX : finger.tipX) *
    Math.abs(thumb ? x : x * Math.cos(0.27) - side * y * Math.sin(0.27));
  const b = thumb
    ? thumbProfile.tipZ * Math.abs(y * Math.sin(0.53) + z * Math.cos(0.53))
    : finger.tipZ * Math.abs(z);
  return Math.max(a, b, (a + b) * Math.SQRT1_2);
}
// Anchor a held pad to one spot on its rotating key, even while the
// wrist follows another finger. Mixed chords sit farther up the naturals.
const whiteRow = [-0.638, -0.63, -0.626, -0.632, -0.653];
const blackRow = -0.584;
const restingExtension = [0.043, 0.052, 0.056, 0.05, 0.04];
const pickup = [0.006, 0.004, 0.008, 0.009, 0.004];
const relaxedSpread = [0.036, 0.018, 0, -0.018, -0.051];
export function pianoContact(
  i: number,
  pads: T.Vector4[],
  palms: T.Matrix4[],
  normal: T.Matrix3,
) {
  const side = i === 0 ? -1 : 1;
  const frame = new T.Matrix4();
  const tip = new T.Vector3();
  const positions = Array.from({ length: 5 }, () => new T.Vector4());
  const basis = new T.Matrix4().makeBasis(
    new T.Vector3(0, side * pianoScale.height, 0),
    new T.Vector3(0, 0, -pianoScale.length),
    new T.Vector3(-side * pianoScale.width, 0, 0),
  );
  const orientation = new T.Euler(0, 0, 0, "YXZ"),
    rotation = new T.Matrix4(),
    inverse = new T.Matrix4();

  const pose = {
    x: 0,
    black: 0,
    approach: 0,
    arc: 0,
    pressure: 0,
    tilt: 0,
    sweep: 0,
    thumb: positions[4],
    reach: 0,
    lateral: 0,
  };
  const pressure = new Float32Array(5);
  const startPad = new T.Vector4();
  function sample(
    out: T.Vector4,
    grip: Grip,
    d: number,
    t: number,
    cue: RecitalCue,
    reduced: boolean,
  ) {
    const p = grip.pads[d];
    const dark = !!p.key && sharp(p.key);
    let amount = 0,
      prepare = 0;
    // Lift before a strike and unroll on approach. The ring finger stays
    // closer to its neighbours. A repeated note can cancel the pickup.
    for (const n of p.notes) {
      if (reduced) {
        if (t >= n.at && t < n.lift) amount = 1;
        continue;
      }
      const time = t - n.at;
      const down = smoothstep(time, -0.112, -keyPickup);
      amount = Math.max(amount, down * (1 - smoothstep(t - n.lift, 0, 0.095)));
      prepare = Math.max(
        prepare,
        smoothstep(time, -0.196, -0.112) * (1 - down),
      );
    }
    const depth = reduced ? amount : (cue.depth?.[p.key - 21] ?? 0);
    const slope = Math.tan(keyAngle(dark, depth));
    const y = lerp(
      0.831 + 0.003 * Math.abs(2 - d) + pickup[d] * prepare,
      topY(dark),
      amount,
    );
    // Curl back between strikes. Keep room on both sides of the
    // resting finger, even when the next grip spans a full octave.
    const free = 1 - amount;
    const gap = d === 4 ? 0.023 : 0.017;
    const outer = d ? side * (grip.pads[d - 1].x - p.x) - gap : 0.012;
    const inner = d < 4 ? side * (p.x - grip.pads[d + 1].x) - 0.017 : 0.006;
    const rest = side * (grip.x - p.x) + relaxedSpread[d];
    const gather = T.MathUtils.clamp(
      rest,
      -Math.max(0, inner) * 0.46,
      Math.max(0, outer) * (d === 4 ? 0.82 : 0.46),
    );
    // Signed contact weight: positive on sharps, negative on naturals,
    // zero during free travel. Keep the spring slope separate from it.
    out.set(
      p.x + side * gather * free,
      y,
      dark ? amount : -amount,
      slope * amount,
    );
  }
  function score(cue: RecitalCue, reduced: boolean) {
    const grips = cue.fingering![i],
      t = cue.seconds!;
    let low = 0,
      high = grips.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (grips[mid].lift < t) low = mid + 1;
      else high = mid;
    }
    const b = grips[low],
      a = grips[Math.max(0, low - 1)];
    const start = Math.max(a.lift, b.at - 0.22);
    const u = a === b ? 1 : smoothstep(t, start, b.at - keyPickup);
    const arc = reduced ? 0 : 4 * u * (1 - u);
    pose.x = lerp(a.x, b.x, u);
    pose.black = lerp(a.black, b.black, u);
    pose.arc = arc;
    for (let d = 0; d < 5; d++) {
      const prev = a.pads[d],
        next = b.pads[d];
      const point = positions[d];
      if (u === 0) sample(point, a, d, t, cue, reduced);
      else {
        sample(point, b, d, t, cue, reduced);
        if (u < 1) {
          // Blend both independently moving key surfaces. Switching the
          // note halfway across used to teleport a releasing finger.
          sample(startPad, a, d, t, cue, reduced);
          point.lerp(startPad, 1 - u);
          point.y +=
            arc * Math.min(0.018, 0.003 + Math.abs(prev.x - next.x) * 0.1);
        }
      }
    }
    pose.sweep = arc ? arc * Math.tanh((b.x - a.x) * 9) : 0;
  }

  // A seated player stays in the same wrist basis through silence, early
  // stops and restarts. Snapshot the last displayed grip, including a
  // half-finished transfer, before sampling the next score.
  const home = side > 0 ? 0.24 : -0.05;
  const origin = positions.map(() => new T.Vector4());
  const returnTime = 0.32;
  let previous: RecitalCue["fingering"];
  let clock = 0,
    elapsed = returnTime,
    fromX = home,
    fromBlack = 0,
    fromArc = 0;
  function relax() {
    pose.x = home;
    pose.arc = pose.sweep = pose.black = pose.approach = 0;
    pose.reach = pose.lateral = pose.pressure = pose.tilt = 0;
    for (let d = 0; d < 5; d++) {
      positions[d].set(
        home + side * relaxedSpread[d],
        0.831 + 0.003 * Math.abs(2 - d),
        0,
        0,
      );
    }
  }
  function reset() {
    previous = undefined;
    clock = 0;
    elapsed = returnTime;
    relax();
  }
  reset();
  function demand(p: T.Vector4, span: number) {
    return (
      (1 - smoothstep(p.y, 0.818, 0.834)) *
      T.MathUtils.clamp(Math.abs(p.x - pose.x) - span, 0, 0.021)
    );
  }
  function guide(cue: RecitalCue | undefined, reduced: boolean, dt: number) {
    const track = cue?.fingering;
    if (!track && !previous && elapsed === returnTime) return pose;
    const t = track ? (cue?.seconds ?? 0) : 0;
    if (track !== previous || t < clock) {
      fromX = pose.x;
      fromBlack = pose.black;
      fromArc = pose.arc;
      for (let d = 0; d < 5; d++) origin[d].copy(positions[d]);
      elapsed = 0;
      previous = track;
    }
    clock = t;
    elapsed = reduced ? returnTime : Math.min(returnTime, elapsed + dt);
    if (track && cue) score(cue, reduced);
    else relax();
    // Finish before the 24 ms key pickup, even if a frame was missed.
    // A silent return has no audio clock and can take a wider arc.
    const u = reduced
      ? 1
      : track
        ? smoothstep(t, -preparation, -keyPickup)
        : smoothstep(elapsed, 0, returnTime);
    if (u < 1) {
      const arc = 4 * u * (1 - u);
      const distance = pose.x - fromX;
      pose.x = lerp(fromX, pose.x, u);
      pose.black = lerp(fromBlack, pose.black, u);
      pose.arc = lerp(fromArc, pose.arc, u) + arc * 0.7;
      pose.sweep = arc * Math.tanh(distance * 9);
      // Release vertically before crossing other keys. During device
      // latency the old chord can lift while the new one waits to start.
      const lift = smoothstep(elapsed, 0, 0.07);
      for (let d = 0; d < 5; d++) {
        const p = positions[d],
          a = origin[d];
        p.lerp(a, 1 - u);
        p.y += (1 - u) * lift * Math.max(0, 0.834 - a.y) + arc * 0.014;
      }
    }
    // Carry the whole wrist towards whichever finger is taking a sharp.
    // The pad's continuous trajectory also covers releases and score changes.
    pose.approach = Math.min(1, pose.black * 4);
    pose.reach = 0;
    let heldWhite = 0;
    for (let d = 0; d < 5; d++) {
      const p = positions[d];
      heldWhite = Math.max(heldWhite, -p.z);
      // A short thumb can bring the hand farther up the keyboard unless
      // a neighbouring finger must stay out in front on a white key.
      pose.reach = Math.max(pose.reach, p.z * (d === 4 ? 1.42 : 1));
    }
    pose.reach = Math.min(pose.reach, 1.42 - 0.61 * heldWhite);
    // Let the wrist lead an isolated outer note. A simultaneous octave
    // balances the two pulls instead of chasing either extreme.
    const outer = positions[0],
      inner = positions[4];
    pose.lateral = side * (0.68 * demand(outer, 0.051) - demand(inner, 0.054));
    pose.tilt = 0;
    pose.pressure = 0;
    if (!reduced) {
      // The adjacent fingers follow only while free. Protect every
      // actual contact including the instant the downstroke starts.
      for (let d = 0; d < 5; d++) {
        const weight = 1 - smoothstep(positions[d].y, 0.804, 0.831);
        pressure[d] = weight;
        pose.pressure += weight;
        pose.tilt += weight * (d - 2) * 0.5;
      }
      pose.tilt /= Math.max(1, pose.pressure);
      for (let d = 0; d < 4; d++) {
        const p = positions[d];
        const neighbour =
          (d ? pressure[d - 1] : 0) + (d < 3 ? pressure[d + 1] : 0);
        const follow = smoothstep(p.y, 0.82, 0.834) * neighbour;
        p.y -= follow * (d < 2 ? 0.0038 : 0.0026);
      }
    }
    return pose;
  }
  function place(
    forearm: T.Group,
    originX: number,
    originY: number,
    originZ: number,
    weight: number,
    roll: number,
    sweep: number,
    seatedWrist?: T.Vector3,
    touch?: KeyContact,
  ) {
    const x0 = originX,
      y0 = originY,
      z0 = originZ;
    // The pianist has already solved the torso and this upper arm.
    forearm.updateWorldMatrix(false, false);
    const wrist = tip.set(0, -0.31, 0).applyMatrix4(forearm.matrixWorld);
    if (seatedWrist) {
      // During the walk-to-seat blend the elbow is not yet solved all
      // the way to the keyboard. Carry the grip in the moving wrist
      // frame until the sleeve and key targets coincide.
      const align = smoothstep(weight, 0.62, 1);
      originX = lerp(wrist.x - seatedWrist.x, originX, align);
      originY = lerp(wrist.y - seatedWrist.y, originY, align);
      originZ = lerp(wrist.z - seatedWrist.z, originZ, align);
    }
    const elbow = forearm.matrixWorld.elements;
    // Follow the forearm in plan. Roll onto the playing finger and
    // let the knuckles lead the wrist through a sideways transfer.
    const yaw = Math.atan2(
      wrist.x - elbow[12],
      Math.max(0.08, wrist.z - elbow[14]),
    );
    orientation.set(
      -0.075 + 0.042 * Math.min(1, pose.pressure) - 0.065 * pose.arc,
      0.23 * Math.tanh(yaw * 1.55) + 0.09 * sweep,
      side * (0.14 * roll + 0.032),
    );
    rotation.makeRotationFromEuler(orientation);
    frame.multiplyMatrices(rotation, basis);
    const e = frame.elements;
    frame.setPosition(
      wrist.x + 0.31 * e[4],
      wrist.y + 0.31 * e[5],
      wrist.z + 0.31 * e[6],
    );
    palms[i].copy(forearm.matrixWorld).invert().multiply(frame);
    // The palm has a nonuniform physical scale. Transform normals once
    // per hand instead of inverting this matrix at every finger vertex.
    normal.getNormalMatrix(palms[i]);
    inverse.copy(frame).invert();
    for (let d = 0; d < 5; d++) {
      const p = positions[d];
      const height = support(frame, p.w, side, d === 4);
      const pad = pads[5 * i + d];
      const rootZ =
        e[14] +
        (d === 4
          ? -side * thumbProfile.offset * e[2] +
            thumbProfile.baseY * e[6] +
            thumbProfile.baseZ * e[10]
          : finger.baseY * e[6] + (finger.spacing * d + finger.outerZ) * e[10]);
      const rest = rootZ - originZ + restingExtension[d];
      const anchor = p.z > 0 ? blackRow : whiteRow[d] + 0.012 * pose.approach;
      // Project the local contact through the same hinge as the key.
      const z = hingeZ + (anchor - hingeZ) / Math.sqrt(1 + p.w * p.w);
      const reach = lerp(rest, z, Math.abs(p.z));
      const y = p.y - p.w * (reach - hingeZ);
      // Reuse the solved lower surface before converting to hand space.
      // During the seat blend, carry the footprint with the real wrist
      // and soften it as the unposed fingers take over.
      touch?.place(
        i,
        d,
        p.x + (originX - x0),
        y + (originY - y0) + 0.085 * (1 - weight),
        reach + (originZ - z0),
      );
      pad
        .set(originX + p.x, originY + y + height, originZ + reach, 1)
        .applyMatrix4(inverse);
      pad.w = weight;
    }
  }
  return {
    home,
    guide,
    place,
    reset,
    get settling() {
      return !previous && elapsed < returnTime;
    },
  };
}
