import * as T from "three";

// The machine has its own local coordinates. Its suspension ends exactly
// beneath the plasma column. Both cameras share the same projection in flight.
export const machineDepth = 19.2;
// Normalized shaft progress when the last radial shoe reaches its stop.
export const clutchOpen = 0.332;
const { lerp, smoothstep } = T.MathUtils;
const bearing = (p: T.Vector3) => Math.atan2(p.x, p.z);
const radius = (p: T.Vector3) => Math.hypot(p.x, p.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function shaftFlight(origin: T.PerspectiveCamera) {
  const start = origin.clone();
  const from = start.position;
  // Each point stores horizontal radius, deck elevation and downward pitch.
  // The two knots bracketing the mouth keep the lens inside the railings.
  const path = new T.CatmullRomCurve3(
    [
      [radius(from), from.y, 0],
      [lerp(radius(from), 6.2, 0.52), lerp(from.y, 4.8, 0.62), 0.13],
      [6.2, 4.8, 0.32],
      [4.72, 4.62, 0.56],
      [2.82, 2.98, 0.83],
      [2.12, 0.24, 0.93],
      [2.1, -2.52, 0.93],
      [2.12, -4.53, 0.99],
      [2.17, -6.22, 1.02],
      [4.16, -8.11, 0.94],
      [6.84, -9.96, 0.83],
      [8.87, -12.28, 0.64],
      [10.1, -15, 0.41],
      [10.44, -17.6, 0.16],
      [10.2, -18.88, 0],
    ].map(([r, y, pitch]) => new T.Vector3(r, y, pitch)),
    false,
    "catmullrom",
  );
  const sample = new T.Vector3();
  const initial = bearing(from);
  const heading = new T.Euler().setFromQuaternion(start.quaternion, "YXZ");
  // Follow the orbit across the ±π seam when the core is in view. If the
  // player faces away, pan directly to the mouth without a full revolution.
  const offset = wrap(heading.y - initial);
  const pan = Math.abs(offset) < Math.PI / 2 ? initial + offset : heading.y;
  // The gap between two of the ten hose bundles lies on this meridian.
  const exit = -Math.PI / 10;
  return (
    view: T.PerspectiveCamera,
    endpoint: T.PerspectiveCamera,
    progress: number,
  ) => {
    if (progress <= 0 || progress >= 1) {
      view.copy(progress <= 0 ? start : endpoint, false);
      if (progress >= 1) view.position.y -= machineDepth;
      view.updateMatrixWorld();
      return;
    }
    // A constant travel clock in the middle, eased over the first and last
    // eighth. Seeking backwards retraces the same curve without any history.
    const t = progress;
    const u =
      t < 0.125
        ? 64 * t * t
        : t > 0.875
          ? 14 - 64 * (1 - t) * (1 - t)
          : 16 * t - 1;
    path.points[14].set(
      radius(endpoint.position),
      endpoint.position.y - machineDepth,
      0,
    );
    path.getPoint(u / 14, sample);
    const enter = smoothstep(u, 0, 3.6),
      dock = smoothstep(u, 11, 14);
    const yaw =
      initial * (1 - enter) +
      exit * smoothstep(u, 4, 7.6) +
      wrap(bearing(endpoint.position) - exit) * smoothstep(u, 10.35, 14);
    view.position.set(
      sample.x * Math.sin(yaw),
      sample.y,
      sample.x * Math.cos(yaw),
    );
    // Unwrap relative to the fixed initial bearing. Recomputing a shortest
    // quaternion arc from the moving lens can flip when facing away.
    const departure = 1 - smoothstep(u, 0, 2.6);
    view.rotation.set(
      lerp(-sample.z, heading.x, departure),
      yaw + (pan - initial) * (1 - enter),
      heading.z * departure,
      "YXZ",
    );
    view.quaternion.slerp(endpoint.quaternion, dock);

    const aspect = lerp(start.aspect, endpoint.aspect, t);
    const wide = lerp(77, 62, smoothstep(aspect, 0.5, 1.5));
    view.fov = lerp(lerp(start.fov, wide, enter), endpoint.fov, dock);
    view.zoom = lerp(lerp(start.zoom, 1, enter), endpoint.zoom, dock);
    view.near = lerp(start.near, endpoint.near, t);
    view.far = lerp(start.far, endpoint.far, t);
    // Neutralize shoulder framing above the opening and restore the shelf's
    // framing at the bottom, including a crop on a portrait screen.
    const frame = u < 7 ? start.view : endpoint.view;
    const shift = u < 7 ? 1 - enter : dock;
    if (frame?.enabled && shift > 0) {
      view.setViewOffset(
        aspect,
        1,
        ((aspect * frame.offsetX) / frame.fullWidth) * shift,
        (frame.offsetY / frame.fullHeight) * shift,
        aspect * lerp(1, frame.width / frame.fullWidth, shift),
        lerp(1, frame.height / frame.fullHeight, shift),
      );
    } else {
      view.aspect = aspect;
      view.clearViewOffset();
    }
    view.updateMatrixWorld();
  };
}
