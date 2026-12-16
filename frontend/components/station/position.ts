import { spawn, resolve, type Pose } from "./movement";

// Both Atlas entry points must show the same starting position. Discard
// malformed poses and project old positions onto the current deck.
export function restorePose(): Pose {
  try {
    const saved = JSON.parse(sessionStorage.getItem("aie.pose") ?? "null");
    if (
      saved &&
      ["x", "z", "yaw", "heading"].every(
        (k) => Number.isFinite(saved[k]) && Math.abs(saved[k]) < 10000,
      )
    ) {
      const { x, z, yaw, heading } = saved;
      const pose = { x, z, yaw, heading };
      resolve(pose);
      return pose;
    }
  } catch {}
  return { ...spawn };
}
