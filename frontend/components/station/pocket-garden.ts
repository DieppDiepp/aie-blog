import * as T from "three";
import { vineAttributes } from "./plaza-vines";
import { grow, type Limb } from "./wood";
import { scatter } from "./scatter";
import { part } from "./parts";
import type { foliageCanopy } from "./foliage";
import { flowerBed, type planters } from "./ship-layout";

// The two brass lips flank the archive. Grow the trees and their borders
// into the existing wood, crown and flowering vine batches before the bake.
export function pocketGarden(
  land: T.Group,
  bed: (typeof planters)[number],
  crown: ReturnType<typeof foliageCanopy>["crown"],
  bark: T.Material,
  vines: T.Material,
) {
  const { x, z } = bed;
  const { soilX, soilZ } = flowerBed;
  const s = Math.sign(x);
  const rand = scatter(s > 0 ? 812 : 485);
  const root = new T.Group();
  root.position.set(x, 0, z);
  // Turn the entire tree, including the grain, without mirroring its faces.
  root.rotation.y = s > 0 ? 0 : Math.PI;
  land.add(root);
  const { limb, finish } = grow(root, bark, rand);
  const low: Limb = [0.29, 1.31, -0.13, 0.179];
  const fork: Limb = [-0.12, 2.18, 0.1, 0.121];
  const high: Limb = [0.21, 3.08, 0.31, 0.077];
  limb(
    [
      [-0.04, 0.01, 0, 0.49],
      [-0.03, 0.43, 0.03, 0.245],
      low,
      fork,
      high,
      [0.49, 3.46, 0.13, 0.048],
      [0.46, 4.07, -0.19, 0.015],
    ],
    6,
    1,
  );
  // Forks split at different heights so the outline opens towards the
  // bridge. A slight difference in reach breaks the symmetry of the pair.
  const reach = 1.41 + s * 0.19;
  limb(
    [
      [low[0], low[1], low[2], 0.115],
      [0.39, 1.88, -0.51, 0.091],
      [0.54, 2.23, -reach * 0.85, 0.058],
      [0.11, 2.96, -reach - 0.24, 0.021],
    ],
    4,
    1,
  );
  limb(
    [
      [fork[0], fork[1], fork[2], 0.098],
      [-0.32, 2.53, 0.77, 0.071],
      [0.01, 2.73, 1.41, 0.046],
      [-0.12, 3.43, 1.76, 0.02],
    ],
    4,
    1,
  );
  limb([fork, [-0.63, 2.52, -0.26, 0.06], [-0.88, 3.2, -0.64, 0.015]], 4, 1);
  limb([high, [0.96, 3.49, 0.85, 0.017]], 3, 1);
  // The lower fans split off the two long branches before the tips.
  limb([[0.39, 1.88, -0.51, 0.058], [-0.12, 2.53, -1.07, 0.017]], 3, 1);
  limb([[-0.32, 2.53, 0.77, 0.051], [-0.75, 2.98, 1.23, 0.015]], 3, 1);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.36;
    limb(
      [
        [-0.03, 0.51, 0.02, 0.151],
        [0.42 * Math.sin(a), 0.21, 0.42 * Math.cos(a), 0.089],
        [0.77 * Math.sin(a), 0.105, 0.77 * Math.cos(a), 0.02],
      ],
      3,
      1,
    );
  }
  finish();
  function spray(u: number, h: number, v: number, r: number, type = 1) {
    crown(land, x + s * u, h, z + s * v, r, type);
  }
  spray(0.11, 2.96, -reach - 0.24, 1.12);
  spray(-0.12, 3.43, 1.76, 1.11);
  spray(-0.88, 3.2, -0.64, 0.98);
  spray(0.96, 3.49, 0.85, 1.31, 0);
  spray(0.46, 4.07, -0.19, 1.52);
  spray(-0.11, 2.52, -1.06, 0.85, 2);
  spray(-0.55, 2.87, 1.19, 0.94, 0);
  for (let i = 0; i < 8; i++) {
    const angle = (i * 2 * Math.PI) / 8 + 0.23 * s;
    const size = 0.54 + 0.46 * rand();
    const radius = 0.53 + 0.084 * Math.cos(i * 2.39);
    spray(
      soilX * radius * Math.sin(angle),
      0.17 + 0.29 * size,
      soilZ * radius * Math.cos(angle),
      size,
      i % 3 === 2 ? 2 : 0,
    );
  }

  // Tilt the flowering tips over the edge in irregular banks. Follow
  // the ellipse in plan so no patch presents a straight edge from above.
  // Each strip samples a different colour row of the hanging garden sheet.
  const positions: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const row = (i + (s > 0 ? 1 : 0)) % 2;
    const rise = 0.42 + 0.36 * rand();
    const bank = 0.77 + 0.08 * rand();
    for (let j = 0; j <= 4; j++) {
      const u = j / 4;
      const a = ((i + (u - 0.5) * 1.39) * 2 * Math.PI) / count;
      const sn = Math.sin(a),
        cs = Math.cos(a);
      const top = rise * (0.71 + rand() * 0.32);
      const tips = 0.115 + 0.082 * rand();
      for (let k = 0; k < 3; k++) {
        const r = k === 0 ? 0.56 : k === 1 ? bank : 1.05;
        const y = k === 0 ? 0.1 : k === 1 ? top : -0.12;
        // Turn the flower sheet back on itself at the ridge. The view
        // from the other bridge should see heads, not stretched stripes.
        const v = k === 0 ? 0.81 : k === 1 ? tips : 1;
        const p = positions.length / 3;
        positions.push(soilX * sn * r, y, soilZ * cs * r);
        uv.push(i % 3 ? 1 - u : u, 1 - (row + 0.022 + 0.956 * v) / 2);
        const shade = k === 1 ? 0.9 - s * (0.1 * sn + 0.06 * cs) : 0.41;
        colors.push(shade, shade, shade + 0.04, k === 1 ? 1 : 0);
        if (j && k) indices.push(p - 4, p - 3, p, p - 4, p, p - 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  vineAttributes(g, uv, colors);
  g.setIndex(indices);
  part(root, g, vines, 0, 0, 0);
}
