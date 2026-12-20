// The fingertip settles at the start of the hammer downstroke.
export const keyPickup = 0.024;
const spacing = 0.0236;
const offsets = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];
export function keyX(midi: number) {
  const n = midi - 12;
  return (25.5 - (Math.floor(n / 12) * 7 + offsets[n % 12] - 5)) * spacing;
}
export function sharp(midi: number) {
  return !Number.isInteger(offsets[midi % 12]);
}
export const hingeZ = -0.495;
export const topY = (dark: boolean) => (dark ? 0.818 : 0.803);
export const keyAngle = (dark: boolean, depth: number) =>
  -depth * (dark ? 0.075 : 0.056);
