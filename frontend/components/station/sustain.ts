import * as T from "three";
import { ballDepth, heelDepth } from "./gait";

// The right pedal is on the treble side (negative X in the pianist's frame).
// Rotate the shank and pad about the lyre, then lift the damper rod behind it.
const pivotY = 0.111,
  pivotZ = -0.35;
const travel = -0.116;
export const pedalPad = { y: 0.09, z: -0.518, height: 0.021, length: 0.063 };
const lipY = pedalPad.y + pedalPad.height / 2 - pivotY;
const lipZ = pedalPad.z - pedalPad.length / 2 - pivotZ;
// Plant the shorter foot far enough forward to keep the ball over the lip.
export const heelZ = -0.749;

// In the unscaled leg plane, the heel rim is 7 mm higher than the
// tread. Pitch the latter tangent to the near edge of the moving pad.
export function toePitch(amount: number, scale: number) {
  const a = travel * amount,
    c = Math.cos(a),
    s = Math.sin(a);
  const dz = pivotZ + lipY * s + lipZ * c - heelZ;
  const dy = (pivotY + lipY * c - lipZ * s - 0.009) / scale;
  return Math.atan2(dy, dz) + Math.asin((ballDepth - heelDepth) / Math.hypot(dy, dz));
}

export function sustainAction(shank: T.BufferGeometry) {
  let positions: T.BufferAttribute, normals: T.BufferAttribute;
  let rest: Float32Array, directions: Int16Array;
  let first = 0,
    previous = 0;
  function bind(out: T.BufferGeometry, sources: T.BufferGeometry[]) {
    const index = sources.indexOf(shank);
    if (index < 0) return;
    // Three contiguous pieces in the existing opaque draw. The pushrod
    // translates vertically so its normals never need uploading.
    for (let j = 0; j < index; j++)
      first += sources[j].attributes.position.count;
    const turn =
      first +
      shank.attributes.position.count +
      sources[index + 1].attributes.position.count;
    const end = turn + sources[index + 2].attributes.position.count;
    positions = out.attributes.position as T.BufferAttribute;
    normals = out.attributes.normal as T.BufferAttribute;
    rest = (positions.array as Float32Array).slice(first * 3, end * 3);
    directions = (normals.array as Int16Array).slice(first * 3, turn * 3);
  }
  function update(attr: T.BufferAttribute, count: number) {
    if (!attr.updateRanges.length) attr.addUpdateRange(3 * first, count);
    attr.needsUpdate = true;
  }
  function press(amount: number) {
    if (previous === amount) return;
    previous = amount;
    const a = travel * amount,
      c = Math.cos(a),
      s = Math.sin(a);
    for (let i = 0; i < directions.length; i += 3) {
      const j = first + i / 3,
        y = rest[i + 1] - pivotY,
        z = rest[i + 2] - pivotZ;
      positions.setXYZ(
        j,
        rest[i],
        pivotY + c * y - s * z,
        pivotZ + s * y + c * z,
      );
      const ny = directions[i + 1] / 32767,
        nz = directions[i + 2] / 32767;
      normals.setXYZ(
        j,
        directions[i] / 32767,
        c * ny - s * nz,
        s * ny + c * nz,
      );
    }
    for (let i = directions.length; i < rest.length; i += 3)
      positions.setY(first + i / 3, rest[i + 1] - 0.055 * s);
    update(positions, rest.length);
    update(normals, directions.length);
  }
  return { bind, press };
}
