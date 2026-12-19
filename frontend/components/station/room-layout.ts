import type { Room } from "./zones";
export type Interior = Exclude<Room, "home" | "core">;

// Shared by the mesh builder and the off-thread floor painter. Wall
// fixtures use shell coordinates. Workstations stay at human scale.
export const floorRadius = 3.155;
export const tileInset = 3;
export const cabinetX = 0.971;
export const benchZ = -1.217;
export const telescope = { x: -1.648, z: -1.364 };
export const wallBays = {
  desk: [-1.32, -1.985],
  sky: [-1.27],
  lab: [1.32],
  plaza: [-0.67, -1.33, 1.48, 2.08, -2.03],
} as const;
export const pots = {
  desk: [[2.348, 1.05, 0.32]],
  lab: [
    [-2.348, 1.05, 0.32],
    [2.348, 1.05, 0.32],
  ],
  sky: [[2.28, 0.91, 0.28]],
  plaza: [],
} as const;
