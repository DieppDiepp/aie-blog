import type { Waypoint } from "./atlas";
import type { Position } from "./movement";

export const piano = { id: "piano", x: 8.6, z: 15.2, radius: 1.93 } as const;
export const pianoSeat: Waypoint = {
  id: "pin",
  piano: true,
  x: piano.x,
  z: piano.z - 2.8,
};
export const pianoIcon =
  "M9 18V5l12-3v13M9 9l12-3M9 18a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0m12-3a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0";
export function byPiano(p: Position, near = false) {
  return (
    (p.x - piano.x) ** 2 + (p.z - piano.z) ** 2 < (near ? 4.15 : 3.66) ** 2
  );
}
