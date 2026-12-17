import * as T from "three";
import { entranceYaw, type Landmark } from "./atlas";

export type Pavilion = Exclude<Landmark["id"], "core">;

// The carriage runs along local +Z. The telescope is mounted along +Y
// then tilted 0.89 rad towards the promenade in plaza.ts.
export const deployedReach = 1.57;
export function socket(site: Landmark) {
  const sky = site.id === "sky";
  const axis = new T.Quaternion().setFromEuler(
    new T.Euler(sky ? 0.89 - Math.PI / 2 : 0, entranceYaw(site), 0, "YXZ"),
  );
  const base = new T.Vector3(0, 0, sky ? 3.29 : 2.86).applyQuaternion(axis);
  base.add(new T.Vector3(site.x, sky ? 2.73 : 1.66, site.z));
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
    const pan = 0.45 * Math.sin(t * Math.PI) - 0.12;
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
    const fov = (2 * Math.atan(0.387 / Math.min(1, aspect)) * 180) / Math.PI;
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
