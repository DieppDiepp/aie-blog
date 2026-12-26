import * as T from "three";
import { vineAttributes, vineHem, vineV } from "./plaza-vines";
import { part } from "./parts";
import { scatter } from "./scatter";
import type { foliageCanopy } from "./foliage";

// Use the same sprays and sheets as the two sides of the well. Follow
// the straight edges of the 14-sided decks so even a low bridge view
// sees the roots touch the soil and the flowering stems cross the lip.
export function winterGarden(
  land: T.Group,
  x: number,
  crown: ReturnType<typeof foliageCanopy>["crown"],
  vines: T.Material,
) {
  const step = Math.PI / 7;
  const rand = scatter(602);
  const points: number[] = [],
    color: number[] = [],
    uv: number[] = [],
    faces: number[] = [];
  // The ends of a bed follow one straight bay. Stagger the gardens
  // between levels and leave windows clear along the length of the hall.
  for (const [level, [y, r, bays]] of (
    [
      [0.19, 7.65, [0, 1, 3, 5, 6, 7, 9, 11, 13]],
      [2.94, 6.8085, [0, 2, 3, 4, 6, 8, 10, 12]],
      [5.1, 5.814, [1, 3, 4, 5, 9, 12]],
    ] as const
  ).entries()) {
    for (const bay of bays) {
      const a = step * (bay + 0.5);
      const sx = Math.sin(a),
        sz = Math.cos(a);
      const lip = r * Math.cos(step * 0.5);
      const d = lip - (level === 2 ? 0.285 : 0.51);
      const size =
        (level === 2 ? 0.64 : 1.02) + rand() * (level === 2 ? 0.26 : 0.42);
      crown(
        land,
        x + d * sx,
        y + 0.12 * size,
        d * sz,
        size,
        (bay + level) % 5 === 0 ? 1 : (bay + level) % 3 === 1 ? 2 : 0,
      );
      if (bay > 7 && bay !== 12) continue;
      const w = r * Math.sin(step * 0.5) * (0.74 + rand() * 0.23);
      const row = (level + (bay % 3 === 0 ? 1 : 0)) % 2;
      const h = (level === 2 ? 0.62 : 0.71) + rand() * 0.83;
      const curve = rand() * 0.38;
      const flip = (bay + level) % 2 === 0;
      // Keep three random heights per bay. The following crowns depend
      // on the same seed sequence as the balcony below them.
      const left = rand(), middle = rand(), right = rand();
      const sun = 0.91 - 0.15 * sz - 0.09 * sx;
      const start = points.length / 3;
      for (const [u, end] of vineHem[row]) {
        const t = flip ? 1 - 2 * u : 2 * u - 1;
        const offset = t * w;
        const fall = middle + ((t < 0 ? left : right) - middle) * Math.abs(t);
        const drop = h * (0.71 + 0.29 * fall) * end;
        const first = points.length / 3;
        function sprig(d: number, dy: number, v: number, sway: number) {
          const k = points.length / 3;
          points.push(
            x + sx * (lip + d) + sz * offset,
            y + dy,
            sz * (lip + d) - sx * offset,
          );
          const light = sun * (1 - 0.4 * v);
          color.push(light, light, light + 0.052 * v, sway);
          uv.push(u, vineV(row, v));
          if (first > start && k > first)
            faces.push(k - 4, k - 3, k, k - 4, k, k - 1);
        }
        sprig(-0.42, 0.27, 0, 0);
        sprig(0.156 + curve * 0.33, 0.15, 0.26, 0);
        sprig(0.18 + curve, -drop, end, 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  vineAttributes(g, uv, color);
  g.setIndex(faces);
  part(land, g, vines, 0, 0, 0).name = "West garlands";
}
