// Exterior superstructure in the gaps between islands. These are not
// destinations. The chart, the chase camera and the mesh share footprints.
export const superstructure = {
  conservatory: { x: -24, z: 0, radius: 8.35 },
  sails: { x: 0, z: -42, radius: 13.9 },
  dock: { x: 24, z: 0, radius: 8.35 },
} as const;
export const planters = [
  { x: -10.82, z: 0, radius: 1.94 },
  { x: 10.82, z: 0, radius: 1.94 },
] as const;
export const sailHeights = [18, 24, 31] as const;
