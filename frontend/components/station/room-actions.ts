import type { Matrix4 } from "three";
import type { Pose } from "./movement";
import type { Panel } from "./room-detail";
import type { Interior } from "./room-layout";

export type RoomFocus = Panel | "exit" | undefined;
type Action = Panel | "exit" | "main" | "study";

// Both the prompt and the keyboard use the same two slots. The room's
// main activity stays available even beside a wall display or at the door.
export function roomChoices(id: Interior, focus: RoomFocus): [Action, Action] {
  if (focus) return [focus, "main"];
  return ["main", id === "desk" ? "study" : "exit"];
}

// Match the actual prints, including the tilted laptop, in the horizontal
// plane. The room is rigid and its fixtures already contain the shell scale.
// No per-frame mesh picking, temporary vectors or duplicate anchor lists.
export function nearbyPanel(
  p: Pose,
  room: Matrix4,
  panels: readonly Panel[],
  previous?: RoomFocus,
) {
  if (!panels.length) return;
  const m = room.elements;
  const dx = p.x - m[12],
    dz = p.z - m[14];
  const x = dx * m[0] + dz * m[2],
    z = dx * m[8] + dz * m[10];
  const s = Math.sin(p.yaw),
    c = Math.cos(p.yaw);
  const backX = s * m[0] + c * m[2],
    backZ = s * m[8] + c * m[10];
  let best = Infinity,
    next: Panel | undefined;
  for (const panel of panels) {
    const a = panel.transform.elements;
    const u = x - a[12],
      v = z - a[14],
      distance2 = u * u + v * v;
    const held = previous === panel;
    // The large wall drawings hang beyond the walking perimeter.
    const wall = a[12] * a[12] + a[14] * a[14] > 4 * 4;
    const reach = (wall ? 2.35 : 1.62) + (held ? 0.24 : 0);
    if (distance2 > reach * reach || distance2 < 1e-6) continue;
    // Flat notebooks are read from the front edge of the worktop.
    const front = panel.tile === "notes" ? v : u * a[8] + v * a[10];
    if (front < 0.18) continue;
    const facing = (u * backX + v * backZ) / Math.sqrt(distance2);
    if (facing < (held ? 0.48 : 0.65)) continue;
    // Keep the suggestion stable between adjacent screens until the
    // player takes a clear step or turns towards another one.
    const score = distance2 * 0.25 + 2 * (1 - facing) - (held ? 0.09 : 0);
    if (score < best) {
      best = score;
      next = panel;
    }
  }
  return next;
}
