// Exterior superstructure in the gaps between islands. These are not
// destinations. The chart, the chase camera and the mesh share footprints.
export const superstructure = {
  conservatory: { x: -24, z: 0, radius: 8.35 },
  sails: { x: 0, z: -42, radius: 13.9 },
  dock: { x: 24, z: 0, radius: 8.35 },
} as const;
// Shared by the brass rim, the bloom strips and the moss contact shader.
const rimX = 2.62,
  rimZ = 3.91,
  inset = 0.91;
export const flowerBed = {
  rimX,
  rimZ,
  inset,
  soilX: rimX * inset,
  soilZ: rimZ * inset,
};
export const planters = [
  { x: -10.82, z: 0, radius: 1.94 },
  { x: 10.82, z: 0, radius: 1.94 },
] as const;
export const sailHeights = [18, 24, 31] as const;
