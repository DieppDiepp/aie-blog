import * as T from "three";
import { box } from "./parts";
import { rigidCopies } from "./rig";

// Each rail nests three constant-length channels, with at least 19 cm
// of overlap at full extension. The last collar stays under the carriage.
export const channelLength = 1.34;
export function railEnd(tray: number, section: number) {
  return 4.84 + (tray - 5.24) * section * 0.5;
}

export function telescopes(
  scene: T.Scene,
  steel: T.Material,
  gold: T.Material,
  strip: T.Material,
) {
  const rail = rigidCopies(scene, 6, (g) => {
    box(g, steel, 0, 0, 0, 0.118, 0.097, channelLength);
    for (const s of [-1, 1]) {
      box(g, gold, s * 0.047, 0.048, 0, 0.019, 0.018, channelLength);
      box(g, gold, s * 0.06, 0, 0.34, 0.004, 0.036, 0.42);
    }
    box(g, strip, 0, 0.05, 0, 0.016, 0.008, channelLength);
    box(g, gold, 0, 0, 0.618, 0.144, 0.127, 0.09);
    box(g, steel, 0, 0, 0.619, 0.151, 0.134, 0.047);
    for (let i = 0; i < 4; i++)
      box(g, strip, -0.0605, 0, 0.145 + i * 0.047, 0.006, 0.019, 0.016);
  });
  return (tray: number) => {
    rail.pivots.forEach((pivot, i) => {
      const level = Math.floor(i / 2);
      const size = 1.22 - 0.21 * level;
      pivot.scale.set(size, size, 1);
      pivot.position.set(
        i % 2 ? 0.253 : -0.253,
        -0.835,
        railEnd(tray, level) - channelLength / 2,
      );
    });
    rail.update();
  };
}
