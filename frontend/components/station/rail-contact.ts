import { bridges, coastPoint, stageRims } from "./archipelago";
import type { Pose } from "./movement";

export const gripY = 0.64,
  gripRadius = 0.045,
  gripOffset = 0.3;
export const postInset = 0.13;
export const lanternY = 0.845;
export const spans = (length: number) => Math.ceil(length / 5.9);

// Keep the palm targets on the same mitres as the physical rails.
// The southern lookout between the two terraces stays open to the falls.
export const stageRails = stageRims.map(([first, last]) =>
  Array.from({ length: last - first }, (_, i) => {
    const a = coastPoint(first + i, gripOffset);
    const b = coastPoint(first + i + 1, gripOffset);
    const dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const lamp = i === 0 || i === Math.floor((last - first) / 2);
    return { a, b, lamp, length, nx: dz / length, nz: -dx / length };
  }),
);

// The two end lamps and the one at the outer bend share their
// coordinates with the halo, the night atlas and the physical fitting.
export const stageLights = stageRails.flatMap((rail) => [
  ...rail.filter(({ lamp }) => lamp).map(({ a }) => a),
  rail[rail.length - 1].b,
]);

export class RailContact {
  gap = 0;
  turn = 0;
  find({ x, z, heading }: Pose) {
    for (const b of bridges) {
      const along = x * b.x + z * b.z - b.start;
      if (along <= 0 || along >= b.length) continue;
      const across = x * b.z - z * b.x;
      const gap = b.half + gripOffset - Math.abs(across);
      if (gap < gripOffset - 1e-5 || gap > 0.46001) continue;
      const spacing = (b.length - 2 * postInset) / spans(b.length);
      const station = (along - postInset) / spacing;
      if (Math.abs(station - Math.round(station)) * spacing < 0.43) continue;
      const side = Math.sign(across);
      const angle = Math.atan2(side * b.z, -side * b.x) - heading;
      if (this.face(gap, angle)) return true;
    }
    for (const rail of stageRails) {
      for (const { a, length, nx, nz } of rail) {
        const dx = a.x - x, dz = a.z - z;
        const gap = dx * nx + dz * nz;
        if (gap < gripOffset - 1e-5 || gap > 0.46001) continue;
        const along = dx * nz - dz * nx;
        if (along < 0.43 || along > length - 0.43) continue;
        if (this.face(gap, Math.atan2(nx, nz) - heading)) return true;
      }
    }
    return false;
  }

  private face(gap: number, angle: number) {
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (Math.abs(turn) > 0.78) return false;
    this.gap = gap;
    this.turn = turn;
    return true;
  }
}
