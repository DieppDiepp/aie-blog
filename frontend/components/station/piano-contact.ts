import * as T from "three";
import { finger, thumb as thumbProfile } from "./hand-profile";
import type { Grip } from "./fingering";
import type { RecitalCue } from "./recital";
import { sharp, keyAngle, topY, hingeZ } from "./keyboard";

const { lerp, smoothstep } = T.MathUtils;
const palmHeight = 0.58,
  palmLength = 0.83,
  palmWidth = 0.81;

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
const row = [-0.638, -0.622, -0.618, -0.627, -0.654];
const relaxedRow = [-0.649, -0.635, -0.629, -0.636, -0.659];
const pickup = [0.006, 0.004, 0.008, 0.009, 0.004];
const relaxedSpread = [0.036, 0.018, 0, -0.018, -0.051];
export function pianoContact(i: number, pads: T.Vector4[], palms: T.Matrix4[]) {
  const side = i === 0 ? -1 : 1;
  const frame = new T.Matrix4();
  const tip = new T.Vector3();
  const positions = Array.from({ length: 5 }, () => new T.Vector4());
  const basis = new T.Matrix4().makeBasis(
    new T.Vector3(0, side * palmHeight, 0),
    new T.Vector3(0, 0, -palmLength),
    new T.Vector3(-side * palmWidth, 0, 0),
  );
  const orientation = new T.Euler(0, 0, 0, "YXZ"),
    rotation = new T.Matrix4(),
    inverse = new T.Matrix4();

  const pose = {
    x: 0,
    black: 0,
    arc: 0,
    pressure: 0,
    tilt: 0,
    sweep: 0,
    thumb: positions[4],
    reach: 0,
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
      const down = smoothstep(time, -0.112, -0.024);
      amount = Math.max(amount, down * (1 - smoothstep(t - n.lift, 0, 0.095)));
      prepare = Math.max(
        prepare,
        smoothstep(time, -0.196, -0.112) * (1 - down),
      );
    }
    const depth = reduced ? amount : (cue.depth?.[p.key - 21] ?? 0);
    const slope = Math.tan(keyAngle(dark, depth));
    const z = dark ? (d === 4 ? -0.583 : -0.569) : row[d];
    const y = lerp(
      0.831 + 0.003 * Math.abs(2 - d) + pickup[d] * prepare,
      topY(dark) - slope * (z - hingeZ),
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
    out.set(
      p.x + side * gather * free,
      y,
      lerp(z, relaxedRow[d] + 0.028 * grip.black + prepare * pickup[d], free),
      slope,
    );
  }
  function guide(cue: RecitalCue, reduced: boolean) {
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
    const u = a === b ? 1 : smoothstep(t, start, b.at - 0.024);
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
    // A thumb on a sharp takes the whole hand forward. Carry the
    // unloaded fingers with it instead of stretching a single digit.
    pose.reach = smoothstep(positions[4].z, -0.628, -0.583);
    pose.tilt = 0;
    pose.sweep = arc * Math.tanh((b.x - a.x) * 9);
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
        p.z += follow * (d < 2 ? 0.0045 : 0.003);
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
  ) {
    forearm.updateWorldMatrix(true, false);
    const wrist = tip.set(0, -0.31, 0).applyMatrix4(forearm.matrixWorld);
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
    inverse.copy(frame).invert();
    for (let d = 0; d < 5; d++) {
      const p = positions[d];
      const height = support(frame, p.w, side, d === 4);
      const pad = pads[5 * i + d];
      const free = smoothstep(p.y, 0.819, 0.831);
      const rootZ =
        e[14] +
        (d === 4
          ? -side * thumbProfile.offset * e[2] +
            thumbProfile.baseY * e[6] +
            thumbProfile.baseZ * e[10]
          : finger.baseY * e[6] + (finger.spacing * d + finger.outerZ) * e[10]);
      const targetZ = originZ + p.z;
      const reach = lerp(
        targetZ,
        Math.max(targetZ, rootZ + (d === 4 ? 0.032 : 0.029)),
        free,
      );
      pad
        .set(originX + p.x, originY + p.y + height, reach, 1)
        .applyMatrix4(inverse);
      pad.w = weight;
    }
  }
  return { guide, place };
}
