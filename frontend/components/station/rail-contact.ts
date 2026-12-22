import { bridges } from "./archipelago";
import type { Pose } from "./movement";

export const gripY = 0.64,
  gripRadius = 0.045,
  gripOffset = 0.3;
export const postInset = 0.13;
export const lanternY = 0.845;
export const spans = (length: number) => Math.ceil(length / 5.9);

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
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
      if (Math.abs(turn) > 0.78) continue;
      this.gap = gap;
      this.turn = turn;
      return true;
    }
    return false;
  }
}
