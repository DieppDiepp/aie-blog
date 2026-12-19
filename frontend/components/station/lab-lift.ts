import * as T from "three";
import { worktopApproach } from "./worktop-lens";
import { box, drum, group, part, ring } from "./parts";
import { screenTravel } from "./instrument-frame";
import { alloy } from "./metalwork";

const { smoothstep, lerp, clamp } = T.MathUtils;
const length = 1.06,
  rest = 0.079;
const lead = 0.036;
const foldedSpan = Math.sqrt(length ** 2 - rest ** 2);

// Left and right nuts run on opposite threads. The diagonal length stays
// fixed and each top roller sits directly over the opposite lower journal.
export function liftPose(t: number) {
  const travel = smoothstep(t, 0.25, 0.83);
  const height = lerp(rest, 0.439, travel);
  const span = Math.sqrt(length ** 2 - height ** 2);
  const feed = (foldedSpan - span) / 2;
  return {
    height,
    span,
    tilt: Math.atan2(height, span),
    turn: feed * ((2 * Math.PI) / lead),
    display: screenTravel * smoothstep(t, 0.135, 0.635),
    extension: 0.536 * smoothstep(t, 0.53, 0.98),
  };
}

// Each thread is one continuous tube. Its advance per turn matches the
// nut displacement above, even when the mechanism runs backwards.
class Thread extends T.Curve<T.Vector3> {
  constructor(private side: number) {
    super();
  }
  getPoint(t: number, p = new T.Vector3()) {
    const phase = t * 12 * Math.PI;
    return p.set(
      this.side * (0.409 + 6 * lead * t),
      0.016 * Math.cos(phase),
      0.016 * Math.sin(phase),
    );
  }
}
// Shift the monitor and its printed tile in the original room batches.
// Use absolute rest coordinates so a partial reversal cannot accumulate drift.
function displayLift(room: T.Object3D) {
  const strips: Array<(dy: number) => void> = [];
  for (const mesh of room.children) {
    if (!(mesh instanceof T.Mesh) || !mesh.userData.slide) continue;
    const { start, count } = mesh.userData.slide as {
      start: number;
      count: number;
    };
    const p = mesh.geometry.attributes.position as T.BufferAttribute;
    const rest = p.array.slice(start, start + count);
    const board = (
      mesh.userData.panels as
        | { tile: string; transform: T.Matrix4 }[]
        | undefined
    )?.find((panel) => panel.tile === "board");
    const y = board?.transform.elements[13] ?? 0;
    strips.push((dy) => {
      for (let i = 1; i < count; i += 3) p.array[start + i] = rest[i] + dy;
      p.clearUpdateRanges();
      p.addUpdateRange(start, count);
      p.needsUpdate = true;
      if (board) board.transform.elements[13] = y + dy;
    });
  }
  let last = 0;
  return (dy: number) => {
    if (last === dy) return;
    for (const update of strips) update(dy);
    last = dy;
  };
}
export function* assembleLift(room: T.Group) {
  const root = group(room);
  const display = displayLift(room);
  root.name = "Physics workbench";
  root.position.set(0, 0.897, -1.215);
  const { m, weld } = alloy();
  const { carbon: iron, copper: brass, chrome: steel, fire: glow } = m;
  const foot = group(root),
    shaft = group(root);
  shaft.name = "Lead screw";
  // Matched screw halves and a striped coupling sit between the two skids.
  box(foot, iron, 0, -0.029, 0, 1.525, 0.025, 0.493);
  drum(shaft, steel, 0, 0, 0, 0.016, 1.296, 18).rotation.z = Math.PI / 2;
  drum(shaft, brass, 0, 0, 0, 0.03, 0.108, 20).rotation.z = Math.PI / 2;
  for (let j = 0; j < 6; j++) {
    const a = (j * Math.PI) / 3;
    box(
      shaft,
      iron,
      0,
      0.03 * Math.cos(a),
      0.03 * Math.sin(a),
      0.078,
      0.002,
      0.008,
    ).rotation.x = a;
  }
  for (const side of [-1, 1]) {
    box(foot, steel, 0, -0.015, side * 0.145, 1.276, 0.021, 0.053);
    box(foot, brass, 0, -0.01, side * 0.223, 1.455, 0.012, 0.011);
    box(foot, iron, side * 0.654, 0.003, 0, 0.084, 0.076, 0.415);
    for (const z of [-0.145, 0.145])
      drum(foot, brass, side * 0.654, 0.044, z, 0.023, 0.008, 8);
    part(
      shaft,
      new T.TubeGeometry(new Thread(side), 72, 0.003, 4),
      brass,
      0,
      0,
      0,
    );
  }
  weld(foot);
  weld(shaft);
  yield;
  const arms: { bar: T.Group; nut: T.Group; side: number }[] = [];
  for (const side of [-1, 1]) {
    const bar = group(root);
    bar.name = "Cross link";
    for (const depth of [-1, 1]) {
      const z = 0.145 * depth + 0.014 * side;
      box(bar, side === 1 ? brass : steel, 0, 0, z, length, 0.045, 0.021);
      for (const sign of [-1, 1]) {
        box(bar, iron, sign * 0.264, 0, z + depth * 0.011, 0.391, 0.018, 0.002);
        box(
          bar,
          brass,
          sign * 0.264,
          0,
          z + depth * 0.012,
          0.312,
          0.004,
          0.002,
        );
        drum(
          bar,
          iron,
          sign * length * 0.5,
          0,
          z,
          0.032,
          0.026,
          16,
        ).rotation.x = Math.PI / 2;
        drum(
          bar,
          brass,
          sign * length * 0.5,
          0,
          z,
          0.021,
          0.058,
          16,
        ).rotation.x = Math.PI / 2;
      }
      if (side === 1) {
        drum(bar, iron, 0, 0, depth * 0.145, 0.032, 0.069, 20).rotation.x =
          Math.PI / 2;
        drum(bar, brass, 0, 0, depth * 0.145, 0.022, 0.077, 8).rotation.x =
          Math.PI / 2;
      }
    }
    weld(bar);
    const nut = group(root);
    nut.name = "Slider nut";
    box(nut, iron, 0, 0, 0, 0.07, 0.043, 0.236);
    for (const dx of [-0.031, 0.031])
      drum(nut, brass, dx, 0, 0, 0.026, 0.01, 16).rotation.z = Math.PI / 2;
    weld(nut);
    arms.push({ bar, nut, side });
    yield;
  }
  const frame = group(root),
    rails = group(root),
    cart = group(root);
  for (const side of [-1, 1]) {
    box(frame, iron, 0, 0.022, 0.145 * side, 1.276, 0.024, 0.06);
    box(frame, brass, 0, 0.022, 0.178 * side, 1.218, 0.008, 0.007);
    const x = 0.363 * side;
    box(frame, iron, x, 0.043, 0, 0.125, 0.03, 0.51);
    box(rails, steel, x, 0.057, 0.058, 0.095, 0.026, 0.557);
    box(rails, iron, x, 0.071, 0.058, 0.065, 0.008, 0.508);
    box(rails, glow, x, 0.076, 0.058, 0.011, 0.002, 0.494);
    box(cart, iron, x, 0.081, -0.102, 0.102, 0.023, 0.377);
    for (const z of [-0.204, 0.047])
      drum(cart, brass, x, 0.094, z, 0.018, 0.011, 8);
  }
  box(cart, steel, 0, 0.092, 0, 0.845, 0.018, 0.132);
  drum(cart, iron, 0, 0.106, 0, 0.125, 0.016, 32);
  ring(cart, brass, 0.118, 0.111, 0.007);
  for (const section of [frame, rails, cart]) weld(section);
  const model = group(root);
  model.name = "Flight bench";
  // The stage origin is 195 mm above its glass. Seat the 65 mm deep
  // underside on the bearing without deforming or scaling the instrument.
  let previous = -1;
  function set(t: number) {
    if (t === previous) return;
    previous = t;
    const pose = liftPose(t);
    display(pose.display);
    shaft.rotation.x = pose.turn;
    for (const { bar, nut, side } of arms) {
      bar.rotation.z = side * pose.tilt;
      bar.position.y = pose.height / 2;
      nut.position.x = (side * pose.span) / 2;
    }
    frame.position.y = rails.position.y = cart.position.y = pose.height;
    rails.position.z = pose.extension * 0.5;
    cart.position.z = pose.extension;
    model.position.set(0, pose.height + 0.374, pose.extension);
  }
  set(0);
  return { root, model, set };
}

// Reuse the final optical setup of the exterior instrument, translated
// to the real moving pivot. Rotate the eye around the tabletop, never the
// bolted cradle. Let a visitor looking at the door turn before it rises.
export function benchLens(
  seat: T.PerspectiveCamera,
  model: T.Group,
  socket: T.Vector3,
  axis: T.Quaternion,
  reach: number,
  depth: number,
) {
  const aim = new T.Vector3(),
    relative = new T.Vector3(),
    end = new T.Quaternion();
  const local = new T.Quaternion(),
    orbit = new T.Euler(0, 0, 0, "YXZ");
  const guide = worktopApproach(
    seat,
    model.getWorldPosition(new T.Vector3()),
    axis,
  );
  const inverse = axis.clone().invert();
  let yaw = 0,
    pitch = 0;
  function rotate(dx: number, dy: number) {
    if (!Number.isFinite(dx + dy)) return;
    yaw = clamp(yaw - dx * 0.006, -0.59, 0.59);
    pitch = clamp(pitch - dy * 0.004, -0.21, 0.085);
  }
  function align(view: T.PerspectiveCamera, t: number, focus = 0) {
    model.getWorldPosition(aim);
    const dolly = smoothstep(t, 0, 0.91),
      track = smoothstep(t, 0, 0.32);
    const inspect = (1 - focus) * smoothstep(t, 0.56, 1);
    relative.copy(view.position).sub(socket).applyQuaternion(inverse);
    relative.z -= reach + depth * focus;
    end.copy(inverse).multiply(view.quaternion);
    if (inspect && (yaw || pitch)) {
      orbit.setFromQuaternion(end, "YXZ");
      local.setFromEuler(
        orbit.set(orbit.x - pitch * inspect, orbit.y + yaw * inspect, 0, "YXZ"),
      );
      relative.applyQuaternion(end.invert()).applyQuaternion(local);
      end.copy(local);
    }
    end.premultiply(axis);
    view.position.copy(relative).applyQuaternion(axis).add(aim);
    if (t < 1) {
      guide(view, aim, dolly, track);
      view.quaternion.slerp(end, smoothstep(t, 0.59, 0.95));
      const distance = view.position.distanceTo(aim);
      // A visitor may be almost touching the glass. Keep the near edge in
      // frame as the lens clears it, especially on a tall phone.
      const half = Math.max(0.57, 0.94 / view.aspect);
      const wide = T.MathUtils.radToDeg(
        2 * Math.atan(half / Math.max(0.58, distance - 0.45)),
      );
      const fov = lerp(seat.fov, view.fov, dolly);
      view.fov = lerp(
        fov,
        Math.max(wide, fov),
        track * (1 - smoothstep(t, 0.84, 1)),
      );
      if (view.view?.enabled) view.view.offsetY *= smoothstep(t, 0.44, 0.9);
      view.updateProjectionMatrix();
    } else view.quaternion.copy(end);
    view.updateMatrixWorld();
    return view;
  }
  return { align, rotate };
}
