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
  const low: Limb = [0.28, 1.28, -0.11, 0.2];
  const fork: Limb = [-0.04, 2.07, 0.07, 0.161];
  const high: Limb = [-0.45, 2.86, 0.22, 0.104];
  // Keep the wood and leaves on the same anchors. The longest boughs
  // follow the oval bed. The shorter pair frame the view into the well.
  const peak: Limb = [0.26 + s * 0.18, 4.52 + s * 0.16, 0.04, 0.02];
  const near: Limb = [0.35, 3.36 + s * 0.19, -1.67, 0.022];
  const far: Limb = [-0.23, 3.81 - s * 0.17, 1.67, 0.018];
  const inside: Limb = [-0.99, 3.66 + s * 0.2, -0.42, 0.021];
  const outside: Limb = [1.46, 3.98 - s * 0.17, 0.32, 0.016];
  const shade: Limb = [1.39, 2.87, -0.89, 0.02];
  const fringe: Limb = [-0.92, 3.01, 1.16, 0.018];
  limb(
    [
      [-0.04, 0.01, 0, 0.49],
      [0.02, 0.43, -0.03, 0.27],
      [0.21, 0.9, -0.11, 0.217],
      low,
      fork,
      high,
      [-0.38, 3.51, 0.32, 0.077],
      [0.08, 3.97, 0.23, 0.043],
      peak,
    ],
    6,
    1,
  );
  const elbow: Limb = [0.53, 1.92, -0.71, 0.112];
  limb([low, elbow, [0.29, 2.62, -1.49, 0.063], near], 4, 1);
  const joint: Limb = [-0.13, 2.51, 0.87, 0.092];
  limb([fork, joint, [-0.49, 3.02, 1.48, 0.056], far], 4, 1);
  limb(
    [
      [fork[0], fork[1], fork[2], 0.117],
      [0.47, 2.69, 0.44, 0.095],
      [1.28, 3.06, 0.56, 0.062],
      outside,
    ],
    4,
    1,
  );
  limb([high, [-0.89, 3.17, 0.02, 0.064], inside], 3, 1);
  limb([elbow, [1.13, 2.24, -0.78, 0.061], shade], 3, 1);
  limb([joint, fringe], 3, 1);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3 + 0.36;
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
  function bloom([u, h, v]: Limb, r: number, type = 1) {
    crown(land, x + s * u, h, z + s * v, r, type, true);
  }
  bloom(near, 1.16);
  bloom(far, 1.18);
  bloom(inside, 0.93);
  bloom(outside, 1.17);
  bloom(peak, 1.45);
  bloom(shade, 0.88, 2);
  bloom(fringe, 0.87, 0);
  for (let i = 0; i < 8; i++) {
    const angle = (i * 2 * Math.PI) / 8 + 0.23 * s;
    const size = 0.54 + 0.46 * rand();
    const radius = 0.53 + 0.084 * Math.cos(i * 2.39);
    crown(
      land,
      x + s * soilX * radius * Math.sin(angle),
      0.17 + 0.29 * size,
      z + s * soilZ * radius * Math.cos(angle),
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
    // Three spans per strip leave room for the curved forks above.
    for (let j = 0; j <= 3; j++) {
      const u = j / 3;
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
