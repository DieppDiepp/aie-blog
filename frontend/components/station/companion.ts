import type { Vector3 } from "three";
import type { Position } from "./movement";
import { walkObstacles as zones } from "./island-paths";

// The drone flies independently of the avatar's collision capsule. Ease
// it out of a facade, then arc over the traveller if the left shoulder
// is pinned to the glass. Never push the avatar or redirect the camera.
export function clearShoulder(bot: Vector3, p: Position, altitude: number) {
  for (const zone of zones) {
    const dx = bot.x - zone.x,
      dz = bot.z - zone.z;
    const r = zone.radius + 0.04;
    const d2 = dx * dx + dz * dz;
    if (d2 >= (r + 0.18) ** 2) continue;
    // Inside a pavilion the exterior collision circle surrounds the
    // entire room. Keep the guide with its traveller across the sill.
    if ((p.x - zone.x) ** 2 + (p.z - zone.z) ** 2 < (zone.radius - 0.02) ** 2)
      continue;
    const distance = Math.sqrt(d2);
    const gap = distance - r;
    const offset = gap < -0.18 ? -gap : (0.18 - gap) ** 2 / 0.72;
    bot.x += (dx * offset) / distance;
    bot.z += (dz * offset) / distance;
    const side = Math.hypot(bot.x - p.x, bot.z - p.z);
    const over = Math.max(0, Math.min(1, (0.68 - side) / 0.32));
    bot.y +=
      (2.39 + altitude - bot.y) *
      over *
      over *
      (3 - 2 * over) *
      Math.min(1, offset / 0.1);
    break;
  }
}
