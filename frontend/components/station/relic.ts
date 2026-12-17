import * as T from "three";
import { bake, box, group, lit, metal, part } from "./parts";

// A specimen suspended inside a brass instrument. Only built on first
// inspection. All parts rotate in world space in front of the same tree.
export function relic(scene: T.Scene) {
  const view = new T.PerspectiveCamera(41, 1, 0.07, 120);
  view.position.set(2.8, 2.1, -15);
  view.lookAt(-0.35, 6.9, -25);
  const mount = group(scene);
  const leaf = group(mount);
  const depth = 0.62;
  const dial = group(mount, 0, 0, -depth);
  const copper = metal(0xe28b45, 0.66, 0.28),
    gold = metal(0xf6c36a, 0.56, 0.23);
  const glow = lit(0xffe4a2),
    mint = lit(0xb0fff1),
    ink = metal(0x143342, 0.37, 0.26);
  const enamel = metal(0x027961, 0.38, 0.24),
    bright = metal(0x47bb97, 0.42, 0.31);
  const lacquer = metal(0x144b50, 0.32, 0.27);
  const colors = [
    [0x00755c, 0x22c999, 0x105156],
    [0xd64715, 0xff9727, 0x873021],
    [0x2851ac, 0x59c2ff, 0x14306a],
    [0x853452, 0xf17074, 0x541c48],
    [0x336340, 0x9eca3f, 0x124133],
  ];
  const stroke = (
    parent: T.Group,
    points: T.Vector3[],
    m: T.Material,
    r: number,
  ) => {
    const curve = new T.CatmullRomCurve3(points);
    part(
      parent,
      new T.TubeGeometry(curve, Math.max(4, points.length * 2), r, 5, false),
      m,
      0,
      0,
      0,
    );
  };
  const disc = (
    p: T.Group,
    m: T.Material,
    r: number,
    y: number,
    z: number,
    h = 0.025,
  ) => {
    const cap = part(p, new T.CylinderGeometry(r, r, h, 40), m, 0, y, z);
    cap.rotation.x = Math.PI / 2;
  };
  const hoop = (
    p: T.Group,
    m: T.Material,
    r: number,
    y: number,
    z: number,
    t = 0.008,
  ) => {
    part(p, new T.TorusGeometry(r, t, 6, 72), m, 0, y, z);
  };
  disc(
    dial,
    new T.MeshStandardMaterial({
      color: 0x0a242a,
      metalness: 0.18,
      roughness: 0.91,
    }),
    0.913,
    0,
    0,
  );
  for (const [r, m] of [
    [0.94, copper],
    [0.905, gold],
    [0.84, gold],
    [0.695, copper],
  ] as const)
    hoop(dial, m, r, 0, 0.024, r === 0.94 ? 0.014 : 0.004);
  for (let i = 0; i < 72; i++) {
    const a = group(dial);
    a.rotation.z = (Math.PI * i) / 36;
    const major = i % 6 === 0;
    box(
      a,
      major ? glow : gold,
      0,
      0.872,
      0.026,
      major ? 0.012 : 0.006,
      major ? 0.053 : 0.019,
      0.009,
    );
    if (major) {
      box(a, gold, 0, 0.945, 0.025, 0.053, 0.053, 0.025).rotation.z =
        Math.PI / 4;
      part(a, new T.OctahedronGeometry(0.033), mint, 0, 0.945, 0.046);
      box(a, copper, 0, 0.758, 0.018, 0.003, 0.128, 0.004);
    }
  }
  // Folded enamel vanes follow a curved midrib. A bevel catches the rim
  // light on both faces when the visitor spins the specimen around.
  const mid = (t: number) =>
    new T.Vector3(
      0.049 * Math.sin(t * Math.PI * 2),
      -0.57 + 1.35 * t,
      0.054 * Math.sin(t * Math.PI),
    );
  const edge = (t: number, s: number, u: number) => {
    const w = 0.385 * Math.pow(Math.sin(t * Math.PI), 0.81) * (1.12 - 0.34 * t);
    const v = mid(t);
    v.x += s * w * u;
    v.y += 0.194 * Math.sin(t * Math.PI) * u;
    v.z += Math.sin(t * Math.PI) * (-0.139 * u + 0.075 * u * u + 0.042 * s * u);
    return v;
  };
  for (const s of [-1, 1]) {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = i / n,
        b = (i + 1) / n;
      const pos: number[] = [],
        index: number[] = [];
      for (let j = 0; j <= 5; j++) {
        const u = j / 5;
        for (const t of [a, b]) {
          const v = edge(t, s, u);
          pos.push(v.x, v.y, v.z);
        }
        if (j) {
          const k = 2 * j;
          index.push(k - 2, k - 1, k, k, k - 1, k + 1);
        }
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute(
        "uv",
        new T.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2),
      );
      geo.setIndex(index);
      geo.computeVertexNormals();
      const m = [enamel, bright, enamel, lacquer][(i + (s > 0 ? 0 : 1)) % 4];
      m.side = T.DoubleSide;
      part(leaf, geo, m, 0, 0, 0);
      if (i) {
        stroke(
          leaf,
          [0, 0.35, 0.7, 1].map((u) => edge(a, s, u)),
          gold,
          0.0075,
        );
        const q = edge(a, s, 0.79);
        part(
          leaf,
          new T.SphereGeometry(0.017, 8, 6),
          i % 2 ? glow : mint,
          q.x,
          q.y,
          q.z,
        );
      }
      if (i > 0 && i < 9) {
        stroke(
          leaf,
          [0.24, 0.44, 0.66, 0.87].map((u) => edge(a + 0.046, s, u)),
          s === 1 ? mint : glow,
          0.0034,
        );
      }
    }
    stroke(
      leaf,
      Array.from({ length: 21 }, (_, j) => edge(j / 20, s, 1)),
      gold,
      0.014,
    );
  }
  stroke(
    leaf,
    [
      new T.Vector3(-0.036, -0.76, 0),
      ...Array.from({ length: 18 }, (_, j) => mid(j / 17)),
    ],
    gold,
    0.019,
  );
  disc(leaf, copper, 0.129, -0.53, 0.028, 0.082);
  disc(leaf, ink, 0.104, -0.53, 0.08, 0.046);
  hoop(leaf, glow, 0.1, -0.53, 0.107, 0.006);
  for (let i = -1; i <= 1; i++)
    box(leaf, gold, i * 0.042, -0.53, 0.109, 0.022, 0.082, 0.01).rotation.z =
      -0.48;
  part(leaf, new T.OctahedronGeometry(0.039), mint, -0.037, -0.765, 0);
  bake(leaf, "compact");
  bake(dial, "compact");
  const position = new T.Vector3();
  let cx = 0,
    cy = 0,
    size = 0,
    turn = 0,
    phase = 1,
    direction = 1;
  mount.visible = false;
  return {
    place(x: number, y: number, r: number) {
      cx = x;
      cy = y;
      size = r;
    },
    turn(by: number) {
      turn += by;
      phase = 1;
    },
    choose(i: number, sign: number) {
      direction = sign;
      turn = 0;
      phase = 0;
      const shade = colors[i % colors.length];
      [enamel, bright, lacquer].forEach((m, n) => m.color.setHex(shade[n]));
    },
    hide() {
      mount.visible = false;
      size = 0;
    },
    get moving() {
      return phase < 1;
    },
    render(aspect: number, dt: number, reduce: boolean) {
      view.aspect = aspect;
      view.updateProjectionMatrix();
      view.updateMatrixWorld();
      mount.visible = size > 0;
      phase = reduce ? 1 : Math.min(1, phase + dt / 0.83);
      const enter = (1 - phase) ** 3;
      const half = 1.85 * Math.tan((view.fov * Math.PI) / 360);
      position.set(cx * half * aspect, cy * half, -1.85);
      mount.position.copy(position).applyMatrix4(view.matrixWorld);
      mount.quaternion.copy(view.quaternion);
      mount.scale.setScalar(size * half * (1 - 0.19 * enter));
      // Keep the backplate outside the full sweep of the leaf. Compensate
      // for its depth so both centres project to the same pixel off-axis.
      dial.position.x = (cx * half * aspect * depth) / 1.85;
      dial.position.y = (cy * half * depth) / 1.85;
      dial.scale.setScalar(1 + (depth * mount.scale.x) / 1.85);
      leaf.rotation.set(
        0.14,
        -0.21 + turn + enter * direction * 4.25,
        -0.38 + 0.42 * enter,
      );
      dial.rotation.z = -0.086 + enter * direction * 1.2;
      return view;
    },
  };
}
