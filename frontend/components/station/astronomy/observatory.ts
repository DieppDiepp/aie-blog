import * as T from "three";
import { worktopApproach } from "../worktop-lens";
import { alloy } from "../metalwork";
import { box, drum, group, radial, ring } from "../parts";
import type { InstrumentSample } from "../instrument-frame";
import { assembly } from "../assembly";
import { canopy, assembleDial } from "./dome";
import {
  dialScale,
  pitch,
  radius,
  tau,
  restingScale,
  restingTilt,
  dialZ,
  dialHeight,
} from "./orbits";

const { clamp, lerp, smoothstep } = T.MathUtils;

// Fit the projected field between the pedestal and the doorway. Otherwise
// wide charts pick up the bookcases and portrait charts clip the door posts.
const projectionTravel = (focus: number) => smoothstep(focus, 0.17, 0.94);
const fieldScale = (focus: number) => 1 - 0.5 * projectionTravel(focus);

// Three wheels share the same pitch. Both pinions sit half a tooth out
// of phase with the crown. A quarter turn drives the lift to its stop.
function* clockwork(root: T.Group, count: number) {
  const { m, weld } = alloy();
  const wheels = [-1, 0, 1].map((side) => {
    const n = side ? 16 : 48;
    const r = n * 0.0065;
    const wheel = group(root, side * 0.416, 0.925, 0);
    wheel.name = side ? "Pinion" : "Crown";
    drum(wheel, m.carbon, 0, 0, 0, r - 0.012, 0.038, n);
    drum(wheel, m.copper, 0, 0.022, 0, r - 0.012, 0.011, n);
    drum(wheel, m.void, 0, 0.03, 0, r * 0.77, 0.01, n);
    radial(wheel, n, (tooth) =>
      box(tooth, m.copper, 0, 0.003, r - 0.003, 0.016, 0.038, 0.025),
    );
    radial(wheel, side ? 5 : 12, (spoke) => {
      box(spoke, m.copper, 0, 0.037, 0.46 * r, 0.018, 0.012, r * 0.65);
      drum(spoke, m.chrome, 0, 0.032, r * 0.83, 0.007, 0.012, 8);
    });
    drum(wheel, m.iron, 0, 0.048, 0, 0.31 * r, 0.028, 12);
    drum(wheel, m.copper, 0, 0.065, 0, 0.23 * r, 0.012, 8);
    weld(wheel);
    return wheel;
  });
  yield;
  const fixed = group(root);
  for (const x of [-0.416, 0, 0.416])
    drum(fixed, m.iron, x, 0.89, 0, 0.048, 0.048, 20);
  drum(fixed, m.carbon, 0, 1.068, 0, 0.087, 0.153, 24);
  ring(fixed, m.copper, 0.085, 1.134, 0.01);
  radial(fixed, 24, (g, i) => {
    box(
      g,
      i % 6 === 0 ? m.lamp : m.copper,
      0,
      0.882,
      0.687,
      0.012,
      0.012,
      i % 6 === 0 ? 0.087 : 0.048,
    );
  });
  weld(fixed);
  const sleeve = group(root),
    rod = group(root),
    bearing = group(root);
  drum(sleeve, m.copper, 0, 0, 0, 0.073, 0.196, 24);
  ring(sleeve, m.iron, 0.073, 0.08, 0.009);
  drum(rod, m.chrome, 0, -0.104, 0, 0.051, 0.208, 24);
  ring(rod, m.copper, 0.055, -0.042, 0.008);
  box(bearing, m.carbon, 0, 0, -0.052, 0.124, 0.058, 0.167);
  drum(bearing, m.copper, 0, 0, -0.104, 0.046, 0.174, 24).rotation.z =
    Math.PI / 2;
  drum(bearing, m.iron, 0, 0, -0.104, 0.029, 0.19, 16).rotation.z = Math.PI / 2;
  for (const g of [sleeve, rod, bearing]) weld(g);
  yield;
  // An articulated fork supports each globe. The entire carrier stays
  // attached to the bearing when the sky opens and the dial is projected.
  const pivot = group(bearing, 0, 0, -0.104);
  pivot.scale.setScalar(restingScale);
  const carrier = group(pivot);
  carrier.name = "Orbital carrier";
  drum(carrier, m.carbon, 0, -0.094, 0, 1.045, 0.104, 36);
  ring(carrier, m.copper, 1.035, -0.09, 0.041);
  radial(carrier, count, (spoke) => {
    box(spoke, m.copper, 0, -0.044, 2.24, 0.095, 0.094, 2.52);
    box(spoke, m.lamp, 0, 0.009, 2.16, 0.022, 0.009, 1.79);
    for (const side of [-1, 1]) {
      const strut = box(
        spoke,
        m.iron,
        side * 0.16,
        0.42,
        4.36,
        0.044,
        0.052,
        2.33,
      );
      strut.rotation.x = -0.42;
      box(spoke, m.copper, side * 0.16, 0.918, radius, 0.058, 0.079, 0.61);
    }
    drum(spoke, m.copper, 0, 0, 3.39, 0.14, 0.172, 10);
    drum(spoke, m.carbon, 0, 0.116, 3.39, 0.081, 0.07, 8);
    drum(spoke, m.copper, 0, 0.89, radius, 0.227, 0.101, 16);
    drum(spoke, m.chrome, 0, 1.185, radius, 0.04, 0.554, 8);
    drum(spoke, m.fire, 0, 0.97, radius, 0.109, 0.075, 12);
  });
  weld(carrier);
  return (
    lift: number,
    release: number,
    height: number,
    depth: number,
    tilt: number,
    turn: number,
  ) => {
    const drive = lift * (1 - release);
    wheels[1].rotation.y = (drive * Math.PI) / 2;
    wheels[0].rotation.y = wheels[2].rotation.y =
      Math.PI / 16 - 3 * wheels[1].rotation.y;
    sleeve.position.y = 1.154 + 0.103 * drive;
    rod.position.y = bearing.position.y = lerp(height, 1.239, release);
    bearing.position.z = 0.104 - depth;
    pivot.rotation.x = lerp(tilt, restingTilt, release);
    carrier.rotation.y = (-turn * tau) / Math.max(count, 1);
  };
}

// One assembly from first sight through inspection and the topic chart.
// A lift raises the dial before it tilts. The bearing then withdraws and
// the star field opens behind the same planets, ahead of the telescope.
export function installObservatory(
  ...args: Parameters<typeof assembleObservatory>
) {
  return assembly(assembleObservatory(...args)).finish();
}
export function* assembleObservatory(
  interior: T.Group,
  count = 6,
  initial?: number,
) {
  const root = group(interior, 0, 0, dialZ);
  root.name = "Brass observatory";
  const drive = yield* clockwork(root, count);
  yield;
  const cradle = group(root),
    model = group(cradle);
  const motion = yield* assembleDial(model, count, initial);
  yield;
  const open = canopy(cradle);
  function update(
    t: number,
    seconds: number,
    focus = 0,
    _article = false,
    sample?: InstrumentSample,
    outer = 4,
  ) {
    const lift = smoothstep(t, 0.14, 0.79);
    const tilt =
      lerp(restingTilt, pitch + 0.15, smoothstep(t, 0.34, 0.95)) - 0.15 * focus;
    const scale = lerp(restingScale, dialScale, focus);
    const height = dialHeight + 0.196 * lift + 0.1 * focus;
    const release = smoothstep(focus, 0, 0.34);
    const turn = motion.turn(
      seconds,
      focus,
      typeof sample === "number" ? sample : undefined,
    );
    drive(
      lift,
      release,
      height - 1.8 * scale * Math.cos(tilt),
      1.8 * scale * Math.sin(tilt),
      tilt,
      turn,
    );
    cradle.position.set(0, height, 1.516 * projectionTravel(focus));
    cradle.scale.setScalar(fieldScale(focus));
    model.rotation.x = tilt;
    model.scale.setScalar(scale);
    open(focus, outer);
  }
  update(0, 0);
  return {
    root,
    model,
    book: null,
    update,
    park() {
      const position = motion.park();
      update(0, 0);
      return position;
    },
  };
}

// readingLens supplies the projection (including the phone sheet offset).
// Keep its chart coordinates fixed as the field unfolds in the room.
export function observatoryLens(
  seat: T.PerspectiveCamera,
  model: T.Group,
  orientation: T.Quaternion,
) {
  const center = new T.Vector3(),
    end = new T.Quaternion(),
    orbit = new T.Euler(0, 0, 0, "YXZ");
  const guide = worktopApproach(
    seat,
    model.getWorldPosition(new T.Vector3()),
    orientation,
  );
  let yaw = -0.09,
    elevation = 0.16;
  function rotate(dx: number, dy: number) {
    if (!Number.isFinite(dx + dy)) return;
    yaw = clamp(yaw - dx * 0.006, -0.56, 0.56);
    elevation = clamp(elevation - dy * 0.004, -0.065, 0.34);
  }
  function align(view: T.PerspectiveCamera, t: number, focus = 0) {
    model.getWorldPosition(center);
    const travel = smoothstep(t, 0, 0.91),
      track = smoothstep(t, 0, 0.32);
    end
      .setFromEuler(
        orbit.set(-elevation * (1 - focus), yaw * (1 - focus), 0, "YXZ"),
      )
      .premultiply(orientation);
    const scale = fieldScale(focus);
    view.position
      .set(0, 0, scale * (2.36 - 0.83 * focus))
      .applyQuaternion(end)
      .add(center);
    if (t < 1) {
      guide(view, center, travel, track);
      const clearance = Math.max(0.5, view.position.distanceTo(center) - 0.56);
      const half = Math.max(0.78, 1.06 / view.aspect);
      const wide = T.MathUtils.radToDeg(2 * Math.atan(half / clearance));
      const fov = lerp(seat.fov, view.fov, travel);
      view.fov = lerp(
        fov,
        Math.max(wide, fov),
        track * (1 - smoothstep(t, 0.79, 1)),
      );
      if (view.view?.enabled) view.view.offsetY *= smoothstep(t, 0.44, 0.9);
      view.updateProjectionMatrix();
    } else {
      view.quaternion.copy(end);
      if (scale !== 1) {
        // Rescale the homogeneous translation, including w, throughout
        // the perspective-to-orthographic blend. Keep the inverse in sync.
        const m = view.projectionMatrix.elements;
        for (let i = 12; i < 16; i++) m[i] *= scale;
        view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
      }
    }
    view.updateMatrixWorld();
    return view;
  }
  return { align, rotate };
}
