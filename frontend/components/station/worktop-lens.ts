import * as T from "three";

const { lerp, smoothstep } = T.MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// Measure the departure once in the plane of the worktop. A straight
// line from behind a display crosses the lift and flips lookAt overhead.
export function worktopApproach(
  seat: T.PerspectiveCamera,
  pivot: T.Vector3,
  orientation: T.Quaternion,
) {
  const axis = 2 * Math.atan2(orientation.y, orientation.w);
  const x = seat.position.x - pivot.x,
    z = seat.position.z - pivot.z;
  const radius = Math.hypot(x, z);
  let start = wrap(Math.atan2(x, z) - axis);
  const rear = smoothstep(Math.abs(start), 1, 2.3);
  const pose = new T.Euler().setFromQuaternion(seat.quaternion, "YXZ");
  const offset = wrap(pose.y - axis - start);
  // When both routes round the back are comparable, favour the side
  // the visitor is already facing instead of making a full revolution.
  if (Math.abs(start) > 2.55 && Math.abs(start + offset) > Math.PI)
    start -= Math.sign(start) * Math.PI * 2;

  return (
    view: T.PerspectiveCamera,
    aim: T.Vector3,
    travel: number,
    track: number,
  ) => {
    if (travel === 0) {
      view.position.copy(seat.position);
      view.quaternion.copy(seat.quaternion);
      return;
    }
    if (travel === 1) {
      view.lookAt(aim);
      return;
    }
    const dx = view.position.x - aim.x,
      dz = view.position.z - aim.z;
    const end = wrap(Math.atan2(dx, dz) - axis);
    const reach = Math.hypot(dx, dz);
    // Rotate more slowly on the wide end of the arc.
    const sweep =
      travel +
      ((rear * (reach - radius)) / Math.max(0.001, reach + radius)) *
        travel *
        (1 - travel);
    const angle = axis + lerp(start, end, sweep);
    const arc = 4 * travel * (1 - travel) * rear;
    const distance =
      lerp(radius, reach, travel) + arc * (1.96 - 0.5 * (radius + reach));
    // Ease the lens up if it starts just above the object. This avoids
    // a wide-angle pulse as a large dial or bench enters a narrow view.
    const lift =
      (1 - smoothstep(radius, 0.55, 1.76)) *
      track *
      (1 - smoothstep(travel, 0.18, 0.84));
    const height =
      lerp(seat.position.y, view.position.y, travel) + arc * 0.9 + 0.74 * lift;
    view.position.set(
      aim.x + Math.sin(angle) * distance,
      height,
      aim.z + Math.cos(angle) * distance,
    );
    // Unwrap once at departure. Interpolating straight to a moving
    // quaternion can change the chosen half-turn halfway through a shot.
    view.rotation.set(
      lerp(pose.x, Math.atan2(aim.y - height, distance), track),
      angle + offset * (1 - track),
      pose.z * (1 - track),
      "YXZ",
    );
  };
}
