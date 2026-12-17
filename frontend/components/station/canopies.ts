import * as T from "three";
import { group, part, radial } from "./parts";

type Palette = Record<
  | "ivory"
  | "ink"
  | "grey"
  | "glass"
  | "brass"
  | "copper"
  | "orange"
  | "white"
  | "amber"
  | "cyan",
  T.Material
>;

// A strip of cladding with shared edges. On the horizontal faces the
// second edge runs closer to the axis. On the walls it runs higher.
function strip(
  p: T.Group,
  m: T.Material,
  steps: number,
  point: (t: number, edge: number) => [number, number, number],
) {
  const v: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= steps; i++) {
    v.push(...point(i / steps, 0), ...point(i / steps, 1));
    const k = i * 2;
    if (i) indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(v, 3));
  geo.setAttribute(
    "uv",
    new T.BufferAttribute(new Float32Array(4 * (steps + 1)), 2),
  );
  geo.setIndex(indices);
  geo.computeVertexNormals();
  part(p, geo, m, 0, 0, 0);
}

function band(
  p: T.Group,
  paint: T.Material,
  radius: number,
  y: number,
  inner: number,
  top: number,
  steps = 16,
  span = Math.PI * 2,
) {
  strip(p, paint, steps, (t, edge) => {
    const angle = (t - 0.5) * span,
      r = edge ? inner : radius;
    return [r * Math.sin(angle), edge ? top : y, r * Math.cos(angle)];
  });
}

function lantern(p: T.Group, m: Palette) {
  // Fit the glass to the sixteen flat copper facets, inset from the seams.
  // The two bevels make a pointed leaded light on each slope.
  const half = Math.PI / 16;
  radial(p, 16, (arm) => {
    arm.rotation.y += half;
    function light(
      paint: T.Material,
      lift: number,
      width: number,
      reach: number,
    ) {
      strip(arm, paint, 3, (t, side) => {
        const tip = t === 0 || t === 1;
        const r = 2.19 + (t < 0.5 ? 1 : -1) * (tip ? reach : 0.75);
        return [
          r * Math.sin(half) * (side ? -1 : 1) * (tip ? 0.052 : width),
          5.685 - r * (1.81 / 3.5) + lift,
          r * Math.cos(half),
        ];
      });
    }
    light(m.ink, 0.018, 0.86, 1.15);
    light(m.brass, 0.032, 0.76, 1.06);
    light(m.glass, 0.046, 0.64, 0.98);
    light(m.white, 0.058, 0.072, 0.86);
  });
  band(p, m.brass, 3.46, 3.92, 3.34, 3.982);
  band(p, m.ink, 1.24, 5.07, 0.925, 5.38);
  band(p, m.brass, 0.95, 5.4, 0.95, 5.47);
  radial(p, 12, (arm) => {
    band(arm, m.ivory, 0.95, 5.48, 0.95, 5.68, 2, 0.31);
    band(arm, m.ink, 0.825, 5.74, 0.825, 6, 1, 0.1);
  });
  band(p, m.brass, 0.88, 6.23, 0.23, 6.51);
  band(p, m.ink, 0.23, 6.51, 0.06, 6.68);
  part(p, new T.OctahedronGeometry(0.14), m.amber, 0, 7.27, 0).scale.y = 1.65;
}

function resonators(p: T.Group, m: Palette) {
  const deck = group(p, 0, 3.9);
  // An annular scale on the ceramic roof, with a wider index every sixth tick.
  band(deck, m.ink, 3.31, 0, 2.72, 0, 64);
  band(deck, m.brass, 3.38, 0.01, 3.28, 0.01, 64);
  band(deck, m.copper, 2.76, 0.01, 2.68, 0.01, 64);
  radial(deck, 48, (arm, i) => {
    const major = i % 6 === 0;
    band(
      arm,
      major ? m.cyan : m.ivory,
      3.22,
      0.018,
      major ? 2.83 : 3.03,
      0.018,
      1,
      major ? 0.047 : 0.024,
    );
  });
  for (let j = 0; j < 3; j++) {
    const tower = group(deck, (j - 1) * 1.65, 0, 0);
    const h = 1.8 + j * 0.91;
    band(tower, m.ink, 0.81, 0, 0.74, 0.18);
    band(tower, m.brass, 0.745, 0.28, 0.69, 0.36);
    band(tower, m.ink, 0.68, h + 0.15, 0.42, h + 0.15);
    band(tower, m.brass, 0.43, h + 0.15, 0.2, h + 0.27);
    band(tower, m.glass, 0.225, h + 0.32, 0.225, h + 0.58, 12);
    band(tower, m.cyan, 0.225, h + 0.58, 0.225, h + 0.65, 12);
    radial(tower, 8, (arm, k) => {
      arm.rotation.y += Math.PI / 8;
      band(arm, m.ivory, 0.701, 0.35, 0.701, h - 0.68, 2, 0.46);
      band(arm, m.ink, 0.72, 0.47, 0.72, h - 0.77, 1, 0.145);
      if (k % 2 === 0)
        band(arm, m.cyan, 0.725, 0.51, 0.725, h - 0.84, 1, 0.064);
    });
    // The feed tubes turn out at the foot of each stack, clear of the dial.
    radial(tower, 2, (arm) => {
      const pipe = new T.CatmullRomCurve3([
        new T.Vector3(0, h - 0.37, 0.65),
        new T.Vector3(0, h - 0.57, 0.93),
        new T.Vector3(0, 0.51, 0.99),
        new T.Vector3(0, 0.29, 1.28),
        new T.Vector3(0, 0.29, 1.74),
        new T.Vector3(0, -0.03, 1.91),
      ]);
      part(arm, new T.TubeGeometry(pipe, 14, 0.087, 7), m.copper, 0, 0, 0);
      const socket = group(arm, 0, 0, 1.91);
      band(socket, m.ink, 0.19, 0, 0.16, 0.13, 10);
      band(socket, m.orange, 0.16, 0.13, 0.075, 0.18, 10);
    });
  }
}

export function canopies(p: T.Group, id: "desk" | "lab", m: Palette) {
  const desk = id === "desk";
  if (desk) lantern(p, m);
  else resonators(p, m);

  band(p, m.brass, 3.54, 3.81, 3.54, 3.86, 48);
  // Spring each arch from the existing broad mullions. The two bays
  // facing the plaza stay clear for the sign and sliding door pockets.
  radial(p, 8, (arm, i) => {
    if (!i || i === 7) return;
    arm.rotation.y += Math.PI / 8;
    const spring = desk ? 2 : 2.33;
    function arch(
      t: number,
      radius: number,
      offset: number,
    ): [number, number, number] {
      const a = (t - 0.5) * Math.PI;
      const az = (0.346 + offset / 3.2) * Math.sin(a);
      const y = spring + (2.81 - spring + offset) * Math.cos(a);
      return [radius * Math.sin(az), y, radius * Math.cos(az)];
    }
    strip(arm, m.ink, 14, (t, edge) => arch(t, 3.28, edge * 0.12));
    strip(arm, m.grey, 14, (t, edge) => arch(t, 3.28 - edge * 0.14, 0.12));
    strip(arm, m.ink, 14, (t, edge) => arch(t, 3.14 + edge * 0.14, 0));
    strip(arm, desk ? m.brass : m.ivory, 14, (t, edge) =>
      arch(t, 3.295, edge * 0.073),
    );
    part(arm, new T.OctahedronGeometry(0.18), m.brass, 0, 2.8, 3.29).scale.set(
      0.84,
      1.32,
      0.44,
    );
    part(
      arm,
      new T.OctahedronGeometry(0.1),
      desk ? m.white : m.cyan,
      0,
      2.8,
      3.35,
    ).scale.set(0.77, 1.36, 0.53);
    band(arm, m.ink, 3.26, 0.78, 3.26, 0.965, 8, 0.71);
    band(arm, m.grey, 3.26, 0.965, 3.14, 0.965, 8, 0.71);
    band(arm, desk ? m.amber : m.cyan, 3.275, 0.836, 3.275, 0.89, 8, 0.59);
  });
}
