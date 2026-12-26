import * as T from "three";

// The promenade and the shoe pivots use the same distances in metres.
// Dimensions are in rig space except for the radius of the path.
export const orbitRadius = 6.38;
export const halfStride = 0.71;
export const sole = {
  center: 0.044,
  length: 0.245,
};
// Distance from the ankle pivot to the flat underside of the boot.
export const treadDepth = 0.1005;
const heel = sole.center - sole.length * 0.5;
const toe = sole.center + sole.length * 0.5;

type Leg = { thigh: T.Object3D; calf: T.Object3D; shoe: T.Object3D };

export function promenadeLeg(
  { thigh, calf, shoe }: Leg,
  size: number,
  hip: number,
  phase: number,
  walk: number,
  curve = 1 / orbitRadius,
  hipShift = 0,
) {
  // One step per unit of phase, two per cycle. Start transferring
  // weight onto the new heel before the trailing toe leaves the deck.
  // The cubic joins the next heel strike at the same speed as the floor.
  const t = Math.max(0, (phase - 1.085) / 0.915);
  const sweep = 2 * t * t * (3 - 2 * t) - phase;
  const reach = walk * size * (0.347 + halfStride * sweep);
  const pitch =
    walk *
    (-0.175 * (1 - T.MathUtils.smoothstep(phase, 0, 0.24)) +
      0.64 * T.MathUtils.smoothstep(phase, 0.69, 1.2) -
      0.815 * T.MathUtils.smoothstep(phase, 1.25, 1.91));
  const sin = Math.sin(pitch),
    cos = Math.cos(pitch);
  // Change edges while flat, then ease back to the heel in the air.
  const pivot =
    phase < 0.5
      ? heel
      : toe + (heel - toe) * T.MathUtils.smoothstep(phase, 1.56, 1.86);
  const lift = 16 * t * t * (1 - t) * (1 - t) * 0.062 * walk;

  // Each planted shoe has its own radius and a fixed tangent. Express
  // the arc in that tangent frame, then roll over the loaded edge.
  const yaw = reach * curve;
  const lane = 1 / size - curve * thigh.position.x;
  const sy = Math.sin(yaw),
    cy = Math.cos(yaw);
  // Avoid subtracting nearly equal cosines as a detour straightens.
  const chord = lane * (Math.abs(curve) > 1e-5 ? sy / curve : reach);
  // Take the load on one hip without dragging either contact sideways.
  const x = (-chord * sy) / (1 + cy) - hipShift;
  const z =
    chord +
    Math.sign(thigh.position.x) * 0.044 * (1 - walk) +
    treadDepth * sin +
    pivot * (1 - cos);
  const drop = hip - treadDepth * cos - pivot * sin - lift;
  const vertical = Math.sqrt(drop * drop + x * x);

  // Equal links. Split the bend about the hip-ankle line using the
  // cosine rule. Keep the rotations as unit vectors to avoid inverse
  // trig and intermediate transforms across the moving crowd.
  const span = Math.sqrt(vertical * vertical + z * z);
  const bend = Math.min(1, span / (-calf.position.y - shoe.position.y));
  const fold = Math.sqrt(1 - bend * bend);
  const down = vertical / span,
    back = -z / span;
  const sr = x / vertical,
    cr = drop / vertical;
  const thighCos = down * bend + back * fold;
  const thighSin = back * bend - down * fold;
  const shinCos = down * bend - back * fold;
  const shinSin = back * bend + down * fold;

  // Yaw into the lane, then roll to the chord and pitch the thigh.
  thigh.matrix.set(
    cy * cr, sy * thighSin - cy * sr * thighCos, sy * thighCos + cy * sr * thighSin, thigh.position.x,
    sr, cr * thighCos, -cr * thighSin, 0,
    -sy * cr, cy * thighSin + sy * sr * thighCos, cy * thighCos - sy * sr * thighSin, 0,
    0, 0, 0, 1,
  );
  // The knee rotates through twice the half-angle.
  const c = 2 * bend * bend - 1,
    s = 2 * bend * fold;
  calf.matrix.set(
    1, 0, 0, 0,
    0, c, -s, calf.position.y,
    0, s, c, 0,
    0, 0, 0, 1,
  );
  // Unwind the shin pitch and roll before rocking the sole.
  shoe.matrix.set(
    cr, sr * cos, -sr * sin, 0,
    -shinCos * sr, shinCos * cr * cos + shinSin * sin, shinSin * cos - shinCos * cr * sin, shoe.position.y,
    shinSin * sr, shinCos * sin - shinSin * cr * cos, shinCos * cos + shinSin * cr * sin, 0,
    0, 0, 0, 1,
  );
}
