import * as T from "three";
import type { RecitalCue } from "./recital";
import { sharp, keyAngle, topY, hingeZ } from "./keyboard";

const { lerp, smoothstep } = T.MathUtils;
// The last five vertices of each fingertip form an elliptical ring.
// Preserve its section in the shader and solve for its *lowest* vertex
// against the tilted key plane, not the centre of the fingertip.
const section = Array.from({ length: 5 }, (_, j) => {
  const a = (2 * Math.PI * j) / 5;
  const shape = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.84);
  return [shape(Math.cos(a)), shape(Math.sin(a)), Math.cos(a), Math.sin(a)];
});
function support(
  matrix: T.Matrix4,
  slope: number,
  side: number,
  thumb: boolean,
) {
  const m = matrix.elements;
  const x = m[1] + slope * m[2],
    y = m[5] + slope * m[6],
    z = m[9] + slope * m[10];
  const a = thumb
    ? 0.009 * x
    : 0.012 * (x * Math.cos(0.27) - side * y * Math.sin(0.27));
  const b = thumb
    ? 0.009 * (y * Math.sin(0.53) + z * Math.cos(0.53))
    : 0.008 * z;
  let bottom = 0;
  for (const p of section)
    bottom = Math.min(bottom, a * p[thumb ? 2 : 0] + b * p[thumb ? 3 : 1]);
  return -bottom;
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
function rowZ(key: number, d: number) {
  return key && sharp(key) ? (d === 4 ? -0.583 : -0.569) : row[d];
}
const row = [-0.638, -0.622, -0.618, -0.627, -0.654];
export function pianoContact(i: number, pads: T.Vector4[], palms: T.Matrix4[]) {
  const side = i === 0 ? -1 : 1;
  const frame = new T.Matrix4();
  const inv = new T.Matrix4(),
    tip = new T.Vector3();
  const positions = Array.from({ length: 5 }, () => new T.Vector3());
  const slopes = new Float64Array(5);
  const pose = { x: 0, black: 0, arc: 0 };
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
      const p = u < 0.5 ? prev : next;
      const dark = !!p.key && sharp(p.key);
      const amount = touch(p.notes, t, reduced);
      const depth = reduced ? amount : (cue.depth?.[p.key - 21] ?? 0);
      const slope = Math.tan(keyAngle(dark, depth));
      const z = lerp(rowZ(prev.key, d), rowZ(next.key, d), u);
      const hover = 0.831 + 0.003 * Math.abs(2 - d) + arc * 0.022;
      const y = lerp(hover, topY(dark) - slope * (z - hingeZ), amount);
      positions[d].set(lerp(prev.x, next.x, u), y, z);
      slopes[d] = slope;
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
      -side * 0.81,
      wrist.x,
      side * 0.58,
      0,
      0,
      wrist.y,
      0,
      -0.83,
      0,
      wrist.z - 0.31 * 0.83,
      0,
      0,
      0,
      1,
    );
    palms[i].copy(forearm.matrixWorld).invert().multiply(frame);
    inv.copy(frame).invert();
    for (let d = 0; d < 5; d++) {
      const p = positions[d];
      tip
        .set(
          originX + p.x,
          originY + p.y + support(frame, slopes[d], side, d === 4),
          originZ + p.z,
        )
        .applyMatrix4(inv);
      pads[5 * i + d].set(tip.x, tip.y, tip.z, weight);
    }
  }
  return { guide, place };
}
