import * as T from "three";
import type { Grip } from "./fingering";
import type { RecitalCue } from "./recital";
import { sharp, keyAngle, topY, hingeZ } from "./keyboard";

const { lerp, smoothstep } = T.MathUtils;
// In the level palm basis the distal ring's lowest vertex does not
// change over the full hinge travel. The thumb's two equal low vertices
// on the left separate as the key tilts. Their lower one faces the rear.
const leftEdge = Math.pow(Math.cos(Math.PI / 5), 0.84);
const palmHeight = 0.58,
  palmLength = 0.83,
  palmWidth = 0.81;
function support(slope: number, side: number, thumb: boolean) {
  if (thumb) {
    const edge =
      side < 0
        ? palmHeight
        : palmHeight * Math.cos(Math.PI / 5) -
          slope * palmLength * Math.sin(0.53) * Math.sin(Math.PI / 5);
    return 0.009 * edge;
  }
  const edge = side < 0 ? 1 : leftEdge;
  return (
    0.012 *
    edge *
    (palmHeight * Math.cos(0.27) + slope * palmLength * Math.sin(0.27))
  );
}
function touch(
  notes: { at: number; lift: number }[],
  t: number,
  reduced: boolean,
) {
  let contact = 0;
  for (const n of notes) {
    if (reduced) {
      if (t >= n.at && t < n.lift) return 1;
      continue;
    }
    contact = Math.max(
      contact,
      smoothstep(t - n.at, -0.112, -0.024) *
        (1 - smoothstep(t - n.lift, 0, 0.095)),
    );
  }
  return contact;
}
const row = [-0.638, -0.622, -0.618, -0.627, -0.654];
export function pianoContact(i: number, pads: T.Vector4[], palms: T.Matrix4[]) {
  const side = i === 0 ? -1 : 1;
  const frame = new T.Matrix4();
  const tip = new T.Vector3();
  const positions = Array.from({ length: 5 }, () => new T.Vector3());

  const pose = { x: 0, black: 0, arc: 0, pressure: 0 };
  const pressure = new Float32Array(5);
  const startPad = new T.Vector3();
  function sample(
    out: T.Vector3,
    grip: Grip,
    d: number,
    t: number,
    cue: RecitalCue,
    reduced: boolean,
  ) {
    const p = grip.pads[d];
    const dark = !!p.key && sharp(p.key);
    const amount = touch(p.notes, t, reduced);
    const depth = reduced ? amount : (cue.depth?.[p.key - 21] ?? 0);
    const slope = Math.tan(keyAngle(dark, depth));
    const z = dark ? (d === 4 ? -0.583 : -0.569) : row[d];
    const y = lerp(
      0.831 + 0.003 * Math.abs(2 - d),
      topY(dark) - slope * (z - hingeZ),
      amount,
    );
    // Curl the free thumb back toward the palm, especially when both
    // hands exchange the same part of the keyboard.
    const tuck =
      d === 4
        ? (1 - amount) *
          T.MathUtils.clamp(Math.abs(p.x - grip.pads[3].x) - 0.019, 0, 0.015)
        : 0;
    out.set(
      p.x + side * tuck,
      y + support(slope, side, d === 4),
      z - tuck * 0.62,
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
    pose.pressure = 0;
    if (!reduced) {
      // The adjacent fingers follow only while free. Protect every
      // actual contact including the instant the downstroke starts.
      for (let d = 0; d < 5; d++) {
        const weight = 1 - smoothstep(positions[d].y, 0.801, 0.838);
        pressure[d] = weight;
        pose.pressure += weight;
      }
      for (let d = 0; d < 4; d++) {
        const p = positions[d];
        const neighbour =
          (d ? pressure[d - 1] : 0) + (d < 3 ? pressure[d + 1] : 0);
        p.y -=
          smoothstep(p.y, 0.825, 0.84) * neighbour * (d < 2 ? 0.0022 : 0.0013);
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
  ) {
    forearm.updateWorldMatrix(true, false);
    // Level the hand independently of elbow flare. The wrist stays
    // sewn to the sleeve at -0.31, including the octave at either end.
    const wrist = tip.set(0, -0.31, 0).applyMatrix4(forearm.matrixWorld);
    frame.set(
      0,
      0,
      -side * palmWidth,
      wrist.x,
      side * palmHeight,
      0,
      0,
      wrist.y,
      0,
      -palmLength,
      0,
      wrist.z - 0.31 * palmLength,
      0,
      0,
      0,
      1,
    );
    palms[i].copy(forearm.matrixWorld).invert().multiply(frame);
    // The inverse of the signed axis permutation above is a swizzle.
    for (let d = 0; d < 5; d++) {
      const p = positions[d];
      pads[5 * i + d].set(
        (side * (originY + p.y - wrist.y)) / palmHeight,
        (wrist.z - originZ - p.z) / palmLength - 0.31,
        (side * (wrist.x - originX - p.x)) / palmWidth,
        weight,
      );
    }
  }
  return { guide, place };
}
