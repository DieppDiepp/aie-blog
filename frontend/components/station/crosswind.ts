import { Uniform, Vector2 } from "three";

export function windStrength(t: number) {
  return 0.55 + 0.26 * Math.sin(t * 1.37) + 0.19 * Math.sin(t * 2.51 + 0.63);
}
export function windBearing(t: number) {
  return 0.94 + 0.74 * Math.sin(t * 0.83);
}

// All outdoor shots share this simulation clock, including streamed trees.
// Heading zero faces +Z. The local right axis is (cos(yaw), -sin(yaw)).
export class Crosswind {
  readonly clock = new Uniform(0);
  readonly force = new Uniform(new Vector2());
  strength = 0;
  bearing = 0;
  advance(dt: number, reduce: boolean) {
    if (reduce || !(dt > 0) || !Number.isFinite(dt)) return;
    const t = (this.clock.value += dt);
    this.strength = windStrength(t);
    this.bearing = windBearing(t);
    this.force.value.set(
      this.strength * Math.sin(this.bearing),
      -this.strength * Math.cos(this.bearing),
    );
  }
}
