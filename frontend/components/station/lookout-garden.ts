import * as T from "three";
import { part } from "./parts";
import { scatter } from "./scatter";
import { mountLantern, type bridgeLantern } from "./island-deck";
import { lookoutBanks, lookoutLights } from "./lookout-border";
import { vineAttributes } from "./plaza-vines";

type Finish = Record<"white" | "ivory" | "brass" | "ink", T.Material>;

// Roll the projecting planter back into the body at each end. The flared
// ceramic, brass and recessed soil join the existing opaque batches.
function borders(land: T.Group, paint: Finish) {
  const profile = [
    [0.29, -0.46, paint.ivory],
    [0.87, 0.02, paint.brass],
    [0.89, 0.13, paint.brass],
    [0.81, 0.145, paint.ink],
    [0.38, 0.068, paint.ink],
  ] as const;
  for (let j = 0; j + 1 < profile.length; j++) {
    const xyz: number[] = [], faces: number[] = [];
    for (const { side, bay, at } of lookoutBanks) {
      const samples = bay === 1 ? [0, 0.17, 1] : bay === 2 ? [1] : [0.93, 1];
      for (const t of samples) {
        const start = bay === 1 && t === 0;
        const taper = start || (bay === 3 && t === 1);
        const i = xyz.length / 3;
        for (const [d, y] of [profile[j], profile[j + 1]]) {
          const p = at(t, taper ? 0.29 + d * 0.12 : d);
          xyz.push(p.x, taper ? -0.14 + 0.17 * y : y, p.z);
        }
        if (start) continue;
        if (side > 0) faces.push(i - 2, i - 1, i, i, i - 1, i + 1);
        else faces.push(i - 2, i, i - 1, i, i + 1, i - 1);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    part(land, geo, profile[j][2], 0, 0, 0);
  }
}

export function lookoutGarden(
  land: T.Group,
  vines: T.Material,
  m: Finish,
  lamps: ReturnType<typeof bridgeLantern>,
) {
  borders(land, m);
  for (const { x, z } of lookoutLights) mountLantern(land, m, lamps, x, z);

  const rand = scatter(51357);
  const xyz: number[] = [],
    color: number[] = [],
    uv: number[] = [],
    faces: number[] = [];
  for (const { side, bay, at } of lookoutBanks) {
    // One, two and three overlapping patches along progressively longer
    // sections. The light comes from the north-west. Use both colour
    // strips of the hanging garden sheet without crossing the gutter.
    for (let patch = 0; patch < bay; patch++) {
      const row = (patch + bay + (side > 0 ? 1 : 0)) % 2;
      const height = 0.32 + 0.15 * rand();
      const fall = 0.76 + 0.62 * rand();
      const sun = 0.88 - 0.085 * side + 0.09 * rand();
      // Four columns leave room for an upright spray along the fold
      // without adding a vertex or a triangle to the original strip.
      const lean = rand() < 0.5 ? -1 : 1;
      for (let col = 0; col <= 3; col++) {
        const u = col / 3;
        const start = patch === 0 && bay === 1 ? 0.04 : -0.105;
        const end = patch === bay - 1 && bay === 3 ? 0.985 : 1.105;
        const t = (patch + start + u * (end - start)) / bay;
        const edge = (u - 0.5) ** 2 * 4;
        const endCap = (bay === 1 && t < 0.05) || (bay === 3 && t > 0.98);
        const peak = height * (0.69 + 0.34 * rand() - 0.39 * edge);
        const tip = fall * (0.86 + 0.24 * rand() - 0.34 * edge);
        const rise = 0.43 + 0.135 * rand();
        const column = xyz.length / 3;
        function point(
          d: number,
          y: number,
          v: number,
          light: number,
          sway: number,
          link: number,
        ) {
          const p = at(t, endCap ? 0.32 + 0.31 * (d - 0.32) : d);
          const i = xyz.length / 3;
          xyz.push(p.x, y, p.z);
          uv.push(row ? u : 1 - u, 1 - (row + 0.022 + 0.956 * v) / 2);
          const shade = sun * light;
          color.push(0.97 * shade, shade, 0.9 * shade + 0.027, sway);
          if (col && i > column) {
            const j = column + link;
            faces.push(j - 5, i - 5, i, j - 5, i, j);
          }
        }
        // Pin the inside roots. Fold over a windblown ridge, then let the
        // outside shoots hang clear of the tapered ceramic return.
        point(0.32, 0.048, 0.63, 0.49, 0, 0);
        // Keep opaque foliage at the crease. Sampling the clear top of
        // the atlas here used to reveal the soil through a long slit.
        point(rise, peak, 0.236 + 0.04 * rand(), 0.93, 0.34, 0);
        // Root both sprays at the same inner anchor. Connecting their two
        // raised edges stretched a few rows of petals across the soil.
        point(0.91 + 0.11 * rand(), 0.24 + peak * 0.58, 0.064, 0.88, 0.6, 0);
        point(1.04 + 0.19 * rand(), -tip, 0.99, 0.39, 1, 2);
        // Turn the transparent row upright and lean small clusters
        // across the bed. Each tip now has its own wind displacement.
        const lift = (0.194 + 0.184 * rand()) * (1 - 0.56 * edge);
        point(rise + lean * (0.048 + 0.13 * rand()), peak + lift, 0.012, 1.14, 1, 1);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  vineAttributes(geo, uv, color);
  geo.setIndex(faces);
  part(land, geo, vines, 0, 0, 0);
}
