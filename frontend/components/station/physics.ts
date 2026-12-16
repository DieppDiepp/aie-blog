// A point mass above a level surface, in SI units. Both visualizations share
// a uniform spatial scale so a steeper curve also looks steeper in elevation.
export const gravity = 9.81;
export function flight(angle: number, speed: number) {
  const theta = (angle * Math.PI) / 180;
  const vx = speed * Math.cos(theta),
    vy = speed * Math.sin(theta);
  const duration = (2 * vy) / gravity;
  return {
    angle,
    speed,
    vx,
    vy,
    duration,
    distance: vx * duration,
    height: (vy * vy) / (2 * gravity),
  };
}
export type Flight = ReturnType<typeof flight>;
export function sample(f: Flight, time: number) {
  const t = Math.max(0, Math.min(time, f.duration));
  return {
    t,
    x: f.vx * t,
    y: Math.max(0, gravity * 0.5 * t * (f.duration - t)),
    vy: f.vy - gravity * t,
  };
}
export function layout(f: Flight, other?: Flight) {
  const width = Math.max(f.distance, other?.distance ?? 0);
  const height = Math.max(f.height, other?.height ?? 0);
  const scale = Math.min(11.2 / width, 4.7 / height);
  return { scale, left: (-width * scale) / 2 };
}
export type Layout = ReturnType<typeof layout>;
export function point(f: Flight, fit: Layout, time: number) {
  const { x, y } = sample(f, time);
  return { x: fit.left + x * fit.scale, y: y * fit.scale };
}
