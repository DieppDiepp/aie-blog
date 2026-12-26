import { piano } from "./piano-place";
import type { Waypoint } from "./atlas";
import type { Position } from "./movement";
import { zones } from "./zones";

export const table = { id: "chess", x: -8.6, z: 15.2, radius: 2.66 } as const;
// The collision radius includes the lectern and its lanterns. Only
// the playing surface and the tallest crown matter to the piece LODs.
export const squareSide = 0.36;
export const boardY = 1.05;
export const pieceReach = Math.hypot(4 * squareSide, 4 * squareSide, 0.52);
// Centre of each post, in metres along either axis from the board centre.
export const tablePost = 1.27;
export const obstacles = [...zones, table, piano];
export const chessSeat: Waypoint = {
  id: "pin",
  chess: true,
  x: table.x + 3.65,
  z: table.z,
};
export function byTable(p: Position, already = false) {
  return Math.hypot(p.x - table.x, p.z - table.z) < (already ? 4.98 : 4.45);
}
export const rookIcon =
  "M5 3h3v3h2V3h4v3h2V3h3v6l-2 2 1 7H6l1-7-2-2zm2 8h10M4 18h16v3H4z";
