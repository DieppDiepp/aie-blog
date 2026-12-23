import { bridges, shore } from "./archipelago";

type Bridge = (typeof bridges)[number];
type Point = { x: number; z: number; height: number };
const tau = Math.PI * 2;
const plans = {
  desk: [
    [1.03, 20, 3.25],
    [-1.18, 17, 1.85],
    [-2.89, 21, 2.75],
  ],
  sky: [
    [-1.02, 22, 3.85],
    [1.33, 17, 2.15],
    [2.99, 23, 3.12],
  ],
  lab: [
    [1.14, 20, 2.9],
    [-1.54, 21, 2.54],
    [2.92, 19, 2.15],
  ],
  plaza: [
    [-0.99, 21, 3.35],
    [1.19, 18, 2.33],
    [-2.85, 22, 2.71],
  ],
};
export function clearings({ site, x, z }: Bridge) {
  const facing = Math.atan2(-x, -z);
  return plans[site.id].map(([a, d, height], i) => ({
    x: site.x + d * Math.sin(facing + a),
    z: site.z + d * Math.cos(facing + a),
    height,
    radius: i === 0 ? 4.2 : 2.7,
  }));
}

// Relative to the pavilion, on the opposite bank from the tallest tree.
export function tarn(bridge: Bridge) {
  const side = -Math.sign(plans[bridge.site.id][0][0]);
  return { x: 7.6 * side, z: 19.8, rx: 4.35, rz: 6.15 };
}

// The painted shoreline and boot contacts share the same four coves.
export const waterline = 1.01;
export const cove = { round: 0.93, lobe: 0.06, inlet: 0.07 } as const;
export function shoreRadius(angle: number) {
  return (
    cove.round + cove.lobe * Math.cos(4 * angle) + cove.inlet * Math.sin(3 * angle)
  );
}

function smooth(v: number) {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
}

// Cap the rise from the nearest flat edge. Multiplying tapers alone
// made slopes steeper than 1:1 where the tall hills met a short bank.
// A soft minimum rounds the transition without shaving low foothills.
function easeCrest(height: number, limit: number) {
  const width = Math.min(height, 0.74);
  const overlap = width - Math.abs(height - limit);
  return (
    Math.min(height, limit) -
    (overlap > 0 ? (0.25 * overlap * overlap) / width : 0)
  );
}

// A solid landing for the pavilion and a level approach. The widest hill
// shoulders ease into small saddles and meet the sea cliffs at deck level.
function relief(bridge: Bridge) {
  const markers = clearings(bridge);
  const pool = tarn(bridge);
  return (x: number, z: number, r: number) => {
    const dx = x - bridge.site.x,
      dz = z - bridge.site.z;
    const verge = Math.min(r - 9.6, bridge.radius - 1.34 - r);
    if (verge <= 0) return 0;
    const side = Math.abs(dx * bridge.z - dz * bridge.x);
    const lane =
      dx * bridge.x + dz * bridge.z < 0 ? smooth((side - 3.1) / 6) : 1;
    if (!lane) return 0;
    const u = dz * bridge.x - dx * bridge.z,
      v = -dx * bridge.x - dz * bridge.z;
    const pond = ((u - pool.x) / pool.rx) ** 2 + ((v - pool.z) / pool.rz) ** 2;
    if (pond <= 1.36 ** 2) return 0;
    const shoreDistance = Math.sqrt(pond) - 1.36;
    const bank = smooth(shoreDistance / 0.72);
    let hill = 0,
      shoulder = 0;
    for (const p of markers) {
      const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      const flat = p.radius + 1.1;
      if (d2 >= (flat + 8.1) ** 2) continue;
      const blend =
        d2 <= flat * flat ? 1 : 1 - smooth((Math.sqrt(d2) - flat) / 8.1);
      hill = Math.max(hill, p.height * blend);
      shoulder = Math.max(shoulder, blend);
    }
    const inner = smooth((r - 9.6) / 4.15);
    const outer = smooth((bridge.radius - 1.34 - r) / 4.45);
    if (shoulder < 1) {
      const swell =
        0.86 +
        0.53 * Math.sin(0.25 * x + 0.093 * z) +
        0.42 * Math.sin(0.37 * z - 0.1 * x) +
        0.14 * Math.cos(0.44 * z + 0.53 * x);
      hill += Math.max(0, swell) * (1 - shoulder);
    }
    // Ease in over the first metre. The pond distance is elliptical,
    // so use its short axis for a conservative run to the water.
    const ramp = verge < 1 ? 0.5 * verge * verge : verge - 0.5;
    return easeCrest(
      lane * inner * outer * bank * hill,
      Math.min(0.56 * ramp, 0.49 * pool.rx * shoreDistance),
    );
  };
}

const rings = 18;
const subdivisions = 2;
const inner = 9.45;
function makeTerrain(bridge: Bridge) {
  const { site, rim } = bridge;
  const surface = relief(bridge);
  const profile: Point[][] = [];
  const angles: number[] = [];
  // Split the long retaining-wall chords for the hill grid. Keep the
  // opening between the first and last bearings as the bridge seam.
  for (let i = 0; i <= rim.count; i++) {
    const from = shore[rim.first + i],
      to = shore[rim.first + ((i + 1) % (rim.count + 1))];
    for (let j = 0; j < (i === rim.count ? 1 : subdivisions); j++) {
      const dx = from.x - site.x + ((to.x - from.x) * j) / subdivisions;
      const dz = from.z - site.z + ((to.z - from.z) * j) / subdivisions;
      const angle = Math.atan2(dz, dx);
      angles.push(angle < angles[0] ? angle + tau : angle);
      const d = Math.hypot(dx, dz);
      const row: Point[] = [];
      for (let k = 0; k <= rings; k++) {
        const r = inner + ((d - inner) * k) / rings;
        const f = r / d;
        const x = site.x + dx * f,
          z = site.z + dz * f;
        row.push({
          x,
          z,
          height: k === 0 || k === rings ? 0 : surface(x, z, r),
        });
      }
      profile.push(row);
    }
  }
  return { profile, angles };
}

const terrain = new Map<Bridge, ReturnType<typeof makeTerrain>>();
export function islandRelief(bridge: Bridge) {
  let data = terrain.get(bridge);
  if (!data) {
    data = makeTerrain(bridge);
    terrain.set(bridge, data);
  }
  return data;
}

// Expand the same annuli as the point sampler by the full projected
// footprint. A flat bridge or pavilion can skip all 25 shadow probes.
const flatRadius = 9,
  edgePadding = 0.6;
export function mayTouchHills(x: number, z: number, radius: number) {
  const inner2 = Math.max(0, flatRadius - radius) ** 2;
  for (const bridge of bridges) {
    const d2 = (x - bridge.site.x) ** 2 + (z - bridge.site.z) ** 2;
    if (d2 >= inner2 && d2 <= (bridge.radius + edgePadding + radius) ** 2)
      return true;
  }
  return false;
}

// Intersect the spoke pair, then interpolate the exact triangle used by
// the renderer. No sampling, raycaster or allocation in the walking loop.
export function terrainHeight(x: number, z: number) {
  return locate(x, z);
}

type TriangleHint = { a?: Point; b?: Point; c?: Point };
// Repeated samples under a foot or a moving shadow vertex usually
// remain in the same triangle. Keep one hint per track, never a rounded
// height. Near an edge use the same full search and ownership rules.
export function terrainProbe() {
  const hit: TriangleHint = {};
  return (x: number, z: number) => {
    if (hit.a && hit.b && hit.c) {
      const h = interpolate(x, z, hit.a, hit.b, hit.c, 1e-6);
      if (h !== undefined) return h;
    }
    return locate(x, z, hit);
  };
}
function locate(x: number, z: number, hit?: TriangleHint) {
  for (const bridge of bridges) {
    const dx = x - bridge.site.x,
      dz = z - bridge.site.z;
    const d2 = dx * dx + dz * dz;
    if (d2 <= flatRadius ** 2 || d2 >= (bridge.radius + edgePadding) ** 2)
      continue;
    const { profile, angles } = islandRelief(bridge);
    let a = Math.atan2(dz, dx);
    if (a < angles[0]) a += tau;
    let lo = 0,
      hi = angles.length;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (angles[m] > a) hi = m;
      else lo = m;
    }
    const left = profile[lo],
      right = profile[hi % profile.length];
    // Radial rings have a constant step on each spoke. Use the nearest
    // nominal interval and check its immediate neighbours at the seams.
    const k = Math.max(
      0,
      Math.floor(
        ((Math.sqrt(d2) - inner) * rings) / (bridge.radius + 0.43 - inner),
      ),
    );
    for (let j = Math.max(0, k - 1); j <= Math.min(k + 1, rings - 1); j++) {
      const p = left[j],
        q = right[j],
        s = left[j + 1],
        t = right[j + 1];
      const h = interpolate(x, z, p, s, q);
      if (h !== undefined) {
        if (hit) {
          hit.a = p;
          hit.b = s;
          hit.c = q;
        }
        return h;
      }
      const v = interpolate(x, z, s, t, q);
      if (v !== undefined) {
        if (hit) {
          hit.a = s;
          hit.b = t;
          hit.c = q;
        }
        return v;
      }
    }
  }
  return 0;
}
function interpolate(
  x: number,
  z: number,
  a: Point,
  b: Point,
  c: Point,
  margin = -1e-7,
) {
  const u = b.x - a.x,
    v = b.z - a.z,
    w = c.x - a.x,
    t = c.z - a.z;
  const det = u * t - v * w;
  const ib = ((x - a.x) * t - (z - a.z) * w) / det;
  const ic = (u * (z - a.z) - v * (x - a.x)) / det;
  if (ib < margin || ic < margin || ib + ic > 1 - margin) return;
  return a.height + ib * (b.height - a.height) + ic * (c.height - a.height);
}

export function trailheads(bridge: Bridge) {
  const { x, z } = bridge.site;
  return clearings(bridge).map((p) => ({
    x: (p.z - z) * bridge.x - (p.x - x) * bridge.z,
    z: -(p.x - x) * bridge.x - (p.z - z) * bridge.z,
    radius: p.radius,
  }));
}
type TrailPen = Pick<
  CanvasPath,
  "moveTo" | "lineTo" | "closePath" | "bezierCurveTo" | "quadraticCurveTo"
>;
// Keep the same order and spacing for tree exclusion and the deck
// painter. A move lifts the brush between the loop and each branch.
export function trailRows(marks: ReturnType<typeof trailheads>) {
  const paths: Pick<Point, "x" | "z">[][] = [];
  let u = 0,
    v = 0;
  function put(x: number, z: number) {
    paths[paths.length - 1].push({ x, z });
    u = x;
    v = z;
  }
  traceTrails(
    {
      moveTo(x, z) {
        paths.push([]);
        put(x, z);
      },
      closePath() {},
      lineTo(x, z) {
        put((u + x) / 2, (v + z) / 2);
        put(x, z);
      },
      bezierCurveTo(a, b, c, d, x, z) {
        const X = u,
          Z = v;
        for (let i = 1; i <= 18; i++) {
          const t = i / 18,
            s = 1 - t;
          put(
            X * s ** 3 + 3 * a * s * s * t + 3 * c * s * t * t + x * t ** 3,
            Z * s ** 3 + 3 * b * s * s * t + 3 * d * s * t * t + z * t ** 3,
          );
        }
      },
      quadraticCurveTo(a, b, x, z) {
        const X = u,
          Z = v;
        for (let i = 1; i <= 12; i++) {
          const t = i / 12,
            s = 1 - t;
          put(
            X * s * s + 2 * a * s * t + x * t * t,
            Z * s * s + 2 * b * s * t + z * t * t,
          );
        }
      },
    },
    marks,
  );
  return paths;
}

export function traceTrails(
  c: TrailPen,
  marks: ReturnType<typeof trailheads>,
  segments = 88,
) {
  for (let i = 0; i <= segments; i++) {
    const a = (i * tau) / segments,
      r = 26.83 + 1.23 * Math.sin(5 * a) + 0.74 * Math.sin(9 * a);
    const u = r * Math.sin(a),
      v = r * Math.cos(a);
    if (!i) c.moveTo(u, v);
    else c.lineTo(u, v);
  }
  c.closePath();
  for (const spot of marks) {
    const a = Math.atan2(spot.x, spot.z),
      r = Math.hypot(spot.x, spot.z);
    const sx = Math.sin(a),
      sz = Math.cos(a);
    c.moveTo(7.5 * sx, 7.5 * sz);
    c.bezierCurveTo(
      11 * sx + 4 * sz,
      11 * sz - 4 * sx,
      (r - 1) * sx - (spot.radius + 3) * sz,
      (r - 1) * sz + (spot.radius + 3) * sx,
      spot.x - (spot.radius + 1) * sz,
      spot.z + (spot.radius + 1) * sx,
    );
    c.quadraticCurveTo(
      22 * sx - 3 * sz,
      22 * sz + 3 * sx,
      27.8 * sx,
      27.8 * sz,
    );
  }
}
