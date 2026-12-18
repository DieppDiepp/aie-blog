import * as T from "three";
import { pavilionScale } from "./zones";
import { pavilionHeight } from "./pavilion-size";
import { labYaw } from "./lab-scene";
import {
  deployedReach,
  focusDepth,
  type InstrumentFrame,
} from "./instrument-frame";
import { dialScale } from "./astronomy/orbits";
import { entranceYaw, type Landmark } from "./atlas";

export type Pavilion = Exclude<Landmark["id"], "core">;

export const barrelAngle = 0.89;
export const barrelOrigin = 2.73;
// The carriage runs along local +Z. The telescope is mounted along +Y
// then tilted towards the promenade by the bearing in astronomy/shell.
export { deployedReach, focusDepth };

export function socket(site: Landmark) {
  const sky = site.id === "sky";
  const axis = new T.Quaternion().setFromEuler(
    new T.Euler(
      sky ? barrelAngle - Math.PI / 2 : 0,
      entranceYaw(site),
      0,
      "YXZ",
    ),
  );
  const base = new T.Vector3(0, 0, sky ? 3.29 : 2.86).applyQuaternion(axis);
  base.y += sky ? barrelOrigin : 1.66;
  if (site.id !== "core") {
    base.x *= pavilionScale;
    base.z *= pavilionScale;
    base.y = pavilionHeight(base.y);
  }
  base.add(new T.Vector3(site.x, 0, site.z));
  return { axis, base };
}

export function entryLens(origin: T.PerspectiveCamera, site: Landmark) {
  const { axis, base } = socket(site);
  const from = origin.position.clone(),
    rotation = origin.quaternion.clone();
  const lens = origin.clone(),
    target = new T.Vector3(),
    eye = new T.Vector3();
  const yaw = entranceYaw(site);
  const startAngle = Math.atan2(from.x - site.x, from.z - site.z);
  const delta = Math.atan2(
    Math.sin(yaw - startAngle),
    Math.cos(yaw - startAngle),
  );
  const startRadius = Math.hypot(from.x - site.x, from.z - site.z);
  const shift = origin.view?.enabled
    ? origin.view.offsetX / origin.view.fullWidth
    : 0;
  const smooth = T.MathUtils.smoothstep;
  return (progress: number) => {
    const t = T.MathUtils.clamp(progress, 0, 1);
    const move = smooth(t, 0, 0.98),
      follow = smooth(t, 0.22, 0.93);
    const aspect = origin.aspect;
    const distance = 2.65;
    const pitch = site.id === "sky" ? -0.08 : site.id === "desk" ? 0.25 : 0.32;
    const pan =
      0.45 * Math.sin(t * Math.PI) -
      T.MathUtils.lerp(0.048, 0.12, smooth(aspect, 1.29, 1.56));
    eye
      .set(
        distance * Math.sin(pan) * Math.cos(pitch),
        distance * Math.sin(pitch),
        deployedReach + distance * Math.cos(pan) * Math.cos(pitch),
      )
      .applyQuaternion(axis)
      .add(base);
    // Use polar interpolation around the building. A straight chord from
    // behind it would send the lens through the glass, walls and pedestal.
    const dx = eye.x - site.x,
      dz = eye.z - site.z;
    const endRadius = Math.hypot(dx, dz);
    const turn = Math.atan2(dx, dz) - yaw;
    const arc = Math.atan2(Math.sin(turn), Math.cos(turn));
    const dock = smooth(t, 0, 0.79);
    const angle = startAngle + delta * dock + arc * move;
    const radius = T.MathUtils.lerp(startRadius, endRadius, move);
    lens.position.set(
      site.x + radius * Math.sin(angle),
      T.MathUtils.lerp(from.y, eye.y, move) + Math.sin(move * Math.PI) * 0.58,
      site.z + radius * Math.cos(angle),
    );
    target
      .set(0, 0, follow * deployedReach)
      .applyQuaternion(axis)
      .add(base);
    lens.lookAt(target);
    lens.quaternion.slerp(rotation, 1 - smooth(t, 0, 0.46));
    // The socket stays centred while the open shields expose the two
    // drive gears. Keep both outer rows of teeth inside a portrait frame.
    const fov =
      (2 * Math.atan(Math.max(0.387, 0.501 / aspect)) * 180) / Math.PI;
    lens.fov = T.MathUtils.lerp(origin.fov, fov, move);
    lens.setViewOffset(
      aspect,
      1,
      shift * aspect * (1 - move),
      0.086 * move,
      aspect,
      1,
    );
    lens.updateMatrixWorld();
    return lens;
  };
}

// Move along the instrument's physical viewing axis. At the end the
// selected leaf, lab surface or sun occupies the centre on both aspect ratios.
export function readingLens(site: Landmark) {
  const { axis, base } = socket(site);
  const eye = new T.Vector3();
  const pose = new T.Quaternion();
  const angle = new T.Euler(0, 0, 0, "YXZ");
  const lab = site.id === "lab",
    desk = site.id === "desk",
    sky = site.id === "sky";
  const parallel = new T.Matrix4();
  return (
    camera: T.PerspectiveCamera,
    focus: number,
    frame?: InstrumentFrame,
    article = false,
  ) => {
    if (focus <= 0) return camera;
    const { aspect } = camera;
    const pane = lab || sky || desk ? frame : undefined;
    const distance = desk ? 1.48 : lab ? 2.52 : 2.28;
    const halfHeight = desk
      ? pane
        ? 0.371 / pane.height
        : Math.max(0.438, 0.336 / aspect)
      : lab
        ? Math.max(
            0.455 / (pane?.height ?? 1),
            0.859 / (aspect * (pane?.width ?? 1)),
          )
        : (5 * dialScale) / (pane?.height ?? Math.min(1, aspect / 1.5));
    const pitch = lab ? Math.atan(6.74 / 20) : 0;
    const yaw = lab ? labYaw : 0;
    const depth = site.id === "core" ? 0 : focusDepth[site.id];
    pose.setFromEuler(angle.set(-pitch, yaw, 0));
    // A desk frame bounds the right sheet, not the binding. The left
    // board stays beside it on monitors and beyond the edge on phones.
    eye
      .set(desk && pane && !article ? 0.302 : 0, 0, distance)
      .applyQuaternion(pose);
    eye.z += deployedReach + depth;
    eye.applyQuaternion(axis).add(base);
    camera.position.lerp(eye, focus);
    camera.quaternion.slerp(pose.premultiply(axis), focus);
    camera.fov = T.MathUtils.lerp(
      camera.fov,
      (2 * Math.atan(halfHeight / distance) * 180) / Math.PI,
      focus,
    );
    camera.setViewOffset(
      aspect,
      1,
      (0.5 - (pane?.x ?? 0.5)) * aspect * focus,
      0.086 * (1 - focus) + (0.5 - (pane?.y ?? 0.5)) * focus,
      aspect,
      1,
    );
    if (sky) {
      // Switch continuously to parallel projection as the compass locks.
      // Both transforms have w=1 at the focal plane, keeping the sun fixed
      // and every globe centred on its corresponding HTML target.
      const cx = pane?.x ?? 0.5,
        cy = pane?.y ?? 0.5;
      const w = 2 * halfHeight * aspect,
        h = 2 * halfHeight;
      parallel.makeOrthographic(
        -cx * w,
        (1 - cx) * w,
        cy * h,
        -(1 - cy) * h,
        camera.near,
        camera.far,
      );
      const a = camera.projectionMatrix.elements,
        b = parallel.elements;
      const k = T.MathUtils.smoothstep(focus, 0.1, 0.97);
      for (let i = 0; i < 16; i++)
        a[i] = (a[i] * (1 - k)) / distance + b[i] * k;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    camera.updateMatrixWorld();
    return camera;
  };
}
