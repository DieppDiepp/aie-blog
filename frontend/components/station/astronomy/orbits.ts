// The CSS fallback, hit targets and orthographic camera share a 15 × 10 plate.
// The outline and the working instrument share their parked pose.
export const restingScale = 0.116;
export const restingTilt = 0.39;
export const dialZ = -1.301;
export const dialHeight = 1.462;
export const dialScale = 0.14;
export const pitch = Math.PI / 6;
export const radius = 5.55;
export const tau = Math.PI * 2;
export const plate = { width: 15, height: 10 };
export const wrap = (n: number, count: number) => ((n % count) + count) % count;
export function closestTurn(position: number, index: number, count: number) {
  return position + wrap(index - position + count / 2, count) - count / 2;
}
export function planet(i: number, position: number, count: number) {
  const angle = ((i - position) * tau) / count;
  const x = radius * Math.sin(angle),
    z = radius * Math.cos(angle);
  const size =
    (i === 1 ? 0.47 : i === 2 ? 0.69 : 0.59) +
    0.29 * Math.max(0, Math.cos(angle)) ** 5;
  return { x, z, size };
}
export function project(x: number, z: number) {
  return {
    left: 50 + (x * 100) / plate.width + "%",
    top: 50 + (z * Math.sin(pitch) * 100) / plate.height + "%",
  };
}
export function moon(index: number, count: number) {
  // Leave clearance for the brass spindle on the centerline.
  const side = Math.ceil(count / 2);
  const a =
    index < side
      ? -2.59 + ((index + 0.5) / side) * 2.07
      : 0.52 + ((index - side + 0.5) / (count - side)) * 2.07;
  return project(3.62 * Math.sin(a), 3.62 * Math.cos(a));
}
