import * as T from "three";
import { entranceYaw, type Landmark } from "./atlas";

export type Pavilion = Exclude<Landmark["id"], "core">;

// The painted alcove sits 2.84 m from its local origin. Approach along
// the open tracks. At the dome the optical axis replaces the doorway.
export function entryLens(origin: T.PerspectiveCamera, site: Landmark) {
  const sky = site.id === "sky";
  const yaw = entranceYaw(site);
  const from = origin.position.clone(),
    rotation = origin.quaternion.clone();
  const lens = origin.clone();
  const azimuth = Math.atan2(from.x - site.x, from.z - site.z);
  const arc = Math.atan2(Math.sin(yaw - azimuth), Math.cos(yaw - azimuth));
  const distance = Math.hypot(from.x - site.x, from.z - site.z);
  const height = sky ? 2.73 + Math.cos(0.89) * 4.4 : 1.66;
  const end = sky ? Math.sin(0.89) * 4.4 : 3.94;
  const target = new T.Vector3();
  const smooth = T.MathUtils.smoothstep;
  return (progress: number) => {
    const t = T.MathUtils.clamp(progress, 0, 1);
    const dock = smooth(t, 0, 0.71),
      push = smooth(t, 0.1, 1);
    const a = azimuth + arc * dock;
    const radius = T.MathUtils.lerp(distance, end, push);
    const x = Math.sin(a),
      z = Math.cos(a);
    lens.position.set(
      site.x + x * radius,
      T.MathUtils.lerp(from.y, height, push) + Math.sin(Math.PI * dock) * 0.45,
      site.z + z * radius,
    );
    target.set(
      site.x + x * (sky ? 0 : 2.84),
      sky ? 2.73 : 1.66,
      site.z + z * (sky ? 0 : 2.84),
    );
    lens.lookAt(target);
    lens.quaternion.slerp(rotation, 1 - smooth(t, 0, 0.47));
    lens.fov = T.MathUtils.lerp(origin.fov, sky ? 34 : 42, push);
    lens.aspect = origin.aspect;
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
    return lens;
  };
}
