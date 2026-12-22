import * as T from "three";
import { rigidTools, group, part } from "./parts";

export type Finish = Record<
  | "ivory"
  | "ink"
  | "grey"
  | "glass"
  | "brass"
  | "copper"
  | "orange"
  | "white"
  | "amber",
  T.Material
>;

// Height above the socket, inner and outer distances from the axis, front
// and rear Z. The waist clears the whole tilted rotor, including its lamps.
const sections = [
  [0, 1.94, 3.86, -0.19, -2.07],
  [0.46, 2.08, 3.81, -0.32, -2.08],
  [1.08, 2.32, 3.77, -0.68, -2.09],
  [1.72, 2.52, 3.73, -0.96, -2.1],
  [2.96, 2.57, 3.67, -1.14, -2.13],
  [4.25, 2.55, 3.59, -1.21, -2.16],
  [5.54, 2.5, 3.51, -1.26, -2.18],
  [6.7, 2.47, 3.46, -1.32, -2.19],
  [7.8, 2.48, 3.43, -1.4, -2.2],
  [8.72, 2.54, 3.42, -1.49, -2.22],
  [9.54, 2.68, 3.46, -1.62, -2.25],
  [10.28, 2.95, 3.53, -1.82, -2.29],
  [10.87, 3.33, 3.65, -2.07, -2.32],
  [11.32, 3.77, 3.77, -2.35, -2.35],
];

// Keep hard creases across a reveal, but share the sweep tangent up the
// entire porcelain face. Averaging triangle normals biased each successive
// row towards its diagonal, leaving a sawtooth in the reflected light.
type Strip = { positions: number[]; normals: number[]; indices: number[] };

function spire(p: T.Group, m: Finish, sign: number) {
  const rise = sign < 0 ? 0.83 : 1;
  const last = sections.length - 1;
  function point(i: number, u: number, v: number) {
    const [h, inner, outer, front, back] = sections[i];
    return new T.Vector3(
      sign * T.MathUtils.lerp(inner, outer, u),
      0.7 + rise * h,
      T.MathUtils.lerp(front, back, v),
    );
  }

  // The brass lips and recessed light channels follow the narrowing
  // section right to the tip. Each entry starts one face of the shell.
  const skin: [number, number, T.Material][] = [
    [0.075, 0, m.brass],
    [0.135, 0, m.ink],
    [0.16, 0.055, m.ink],
    [0.19, 0.055, m.amber],
    [0.275, 0.055, m.ink],
    [0.31, 0.055, m.brass],
    [0.345, 0, m.ivory],
    [0.884, 0, m.brass],
    [0.906, 0.009, m.ivory],
    [0.975, 0.068, m.ivory],
    [1, 0.145, m.ivory],
    [1, 0.673, m.brass],
    [1, 0.724, m.ink],
    [0.958, 0.77, m.glass],
    [0.958, 0.832, m.amber],
    [0.958, 0.902, m.ink],
    [0.89, 1, m.brass],
    [0.84, 1, m.ink],
    [0.81, 0.95, m.ink],
    [0.77, 0.95, m.amber],
    [0.7, 0.95, m.ink],
    [0.65, 0.95, m.brass],
    [0.61, 1, m.ivory],
    [0.14, 1, m.grey],
    [0, 0.84, m.ink],
    [0, 0.43, m.brass],
    [0, 0.397, m.grey],
    [0, 0.26, m.brass],
    [0, 0.11, m.glass],
  ];
  const batches = new Map<T.Material, Strip>();
  function batch(finish: T.Material) {
    let strip = batches.get(finish);
    if (!strip) {
      strip = { positions: [], normals: [], indices: [] };
      batches.set(finish, strip);
    }
    return strip;
  }
  function vertex(strip: Strip, at: T.Vector3, n: T.Vector3) {
    const i = strip.positions.length / 3;
    strip.positions.push(at.x, at.y, at.z);
    strip.normals.push(n.x, n.y, n.z);
    return i;
  }
  function connect(strip: Strip, a: number, b: number, tip = false) {
    strip.indices.push(a, a + 1, b);
    if (!tip) strip.indices.push(b, a + 1, b + 1);
  }

  const down = new T.Vector3(0, -1, 0);
  const base = batch(m.ink);
  // The socket is narrower than the shoe. Follow the concave recesses
  // on the underside too, visible when the lens drops into the shaft.
  const outline = skin.map(([u, v]) => new T.Vector2(u, v));
  skin.forEach(([u, v]) => vertex(base, point(0, u, v), down));
  for (const [a, b, c] of T.ShapeUtils.triangulateShape(outline, []))
    base.indices.push(c, b, a);

  const left = new T.Vector3();
  const right = new T.Vector3();
  const normal = new T.Vector3();
  const columns = skin.map(([u, v]) => sections.map((_, i) => point(i, u, v)));
  skin.forEach(([, , finish], k) => {
    const a = columns[k];
    const b = columns[(k + 1) % skin.length];
    const directions = sections.map((_, i) => {
      const from = Math.max(0, i - 1);
      const to = Math.min(last, i + 1);
      const across = Math.min(i, last - 1);
      const tangent = left.subVectors(a[to], a[from]);
      tangent.add(right.subVectors(b[to], b[from]));
      return new T.Vector3()
        .subVectors(b[across], a[across])
        .cross(tangent)
        .normalize()
        .multiplyScalar(sign);
    });
    const panel = batch(finish);
    let edge = -1;
    for (let i = 1; i <= last; i++) {
      if (edge < 0) {
        edge = vertex(panel, a[i - 1], directions[i - 1]);
        vertex(panel, b[i - 1], directions[i - 1]);
      }
      // Cut the light at its mullion instead of covering it with a box.
      // A fine bronze joint aligns the ceramic plates every third pane.
      const lamp = finish === m.amber && i <= 11;
      const seam = finish === m.ivory && i % 3 === 2;
      if (lamp || seam) {
        const f = (lamp ? 0.074 : 0.024) / (a[i].y - a[i - 1].y);
        left.lerpVectors(a[i], a[i - 1], f);
        right.lerpVectors(b[i], b[i - 1], f);
        normal.lerpVectors(directions[i], directions[i - 1], f).normalize();
        const end = vertex(panel, left, normal);
        vertex(panel, right, normal);
        connect(panel, edge, end);
        const trim = batch(lamp ? m.ink : m.brass);
        const start = vertex(trim, left, normal);
        vertex(trim, right, normal);
        vertex(trim, a[i], directions[i]);
        vertex(trim, b[i], directions[i]);
        connect(trim, start, start + 2);
        edge = -1;
      } else {
        const end = vertex(panel, a[i], directions[i]);
        if (i !== last) vertex(panel, b[i], directions[i]);
        connect(panel, edge, end, i === last);
        edge = end;
      }
    }
  });

  // Three enamel slashes lie parallel to the lower plate. Mirror their
  // spacing, but preserve the reading direction on the opposite wing.
  const badge = batch(m.orange);
  const low = point(3, 0.614, 0);
  const high = point(4, 0.614, 0);
  const up = high.clone().sub(low).normalize();
  normal.set(0, -up.z, up.y);
  const center = low.lerp(high, 0.5).addScaledVector(normal, 0.012);
  for (const offset of [-0.16, 0, 0.16]) {
    const start = badge.positions.length / 3;
    for (const h of [-1, 1]) {
      left.copy(center).addScaledVector(up, 0.29 * h);
      left.x += offset + 0.082 * h;
      right.copy(left);
      left.x -= sign * 0.051;
      right.x += sign * 0.051;
      vertex(badge, left, normal);
      vertex(badge, right, normal);
    }
    connect(badge, start, start + 2);
  }

  // These parts go straight into the plaza's compact, world-textured
  // batches. No UV stream or individual box transforms are needed.
  for (const [finish, strip] of batches) {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(strip.positions, 3));
    geo.setAttribute("normal", new T.Float32BufferAttribute(strip.normals, 3));
    geo.setIndex(sign < 0 ? strip.indices.reverse() : strip.indices);
    part(p, geo, finish, 0, 0, 0);
  }
}

// The fins sit on stepped masonry that continues down the inside of the
// well. Keep their bases behind the moving rings even at full extension.
export function crownAssembly(p: T.Group, m: Finish) {
  const { box } = rigidTools();
  for (const sign of [-1, 1]) {
    const fin = group(p, -sign * 1.16, -0.24, -1.55);
    fin.scale.y = 0.84;
    spire(fin, m, sign);
    const foot = group(p, sign * 1.67, 0, -2.66);
    foot.rotation.y = -sign * 0.56;
    box(foot, m.ink, 0, -2.85, 0, 1.88, 6.35, 1.42);
    box(foot, m.ivory, 0, 0.24, 0, 2.04, 0.23, 1.67);
    box(foot, m.copper, 0, 0.12, 0, 2.09, 0.078, 1.74);
    for (const x of [-0.69, 0.69]) {
      box(foot, m.grey, x, -2.9, 0.74, 0.19, 6, 0.27);
      box(foot, m.amber, x, -2.9, 0.88, 0.045, 6, 0.03);
    }
  }
  const rear = group(p, -1.88, -0.13, -2.85);
  rear.scale.set(0.64, 0.71, 0.6);
  spire(rear, m, 1);
  box(p, m.ink, 0, 0, -3.61, 1.43, 0.58, 1.58);
  box(p, m.brass, 0, 0.28, -3.61, 1.46, 0.19, 1.63);
}
