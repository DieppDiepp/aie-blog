import * as T from "three";
import { surfaceNormals } from "./float-xyz";

export type PetKind = "cat" | "dog" | "hen" | "chick";
export type Petting = { pet: number; stroke: number };
// A finish is constant over a single sculpted part. Keep its byte next
// to the joint index so markings stay in local space through every pose.
export enum Finish {
  Plain,
  Saddle,
  Stripes,
  Paw,
  Tabby,
  Puppy,
  Muzzle,
  Jade,
  Amber,
  Spark,
  Kerchief,
  Clasp,
  Down,
  Flight,
  Feather,
}
type Pose = (
  time: number,
  step: number,
  pace: number,
  rest: number,
  touch?: Petting,
) => void;
export type PetRig = {
  root: T.Group;
  body: T.Mesh;
  head: T.Mesh;
  tip?: T.Mesh;
  feet: T.Mesh[];
  pose: Pose;
};
const sides = [-1, 1];
const ivory = 0xffedcc,
  ink = 0x241925,
  pink = 0xec9486,
  gold = 0xffb83e;

// Bake each rigid joint into one indexed mesh. The long axis is local Y.
// One latitude ring gives a pointed silhouette for tufts, ears and beaks.
function sculpt(material: T.MeshStandardMaterial) {
  return function part(
    parent: T.Object3D,
    x: number,
    y: number,
    z: number,
    build: (
      oval: (
        color: number | [number, Finish],
        x: number,
        y: number,
        z: number,
        rx: number,
        ry: number,
        rz: number,
        n?: number,
        rings?: number,
        pitch?: number,
        roll?: number,
        taper?: number,
      ) => void,
    ) => void,
  ) {
    const points: number[] = [],
      indices: number[] = [],
      colors: number[] = [],
      finishes: number[] = [];
    build((color, cx, cy, cz, rx, ry, rz, n = 6, rings = 3, pitch = 0, roll = 0, taper = 0) => {
      const [hex, finish] = typeof color === "number" ? [color, Finish.Plain] : color;
      const tint = new T.Color(hex),
        rot = new T.Quaternion().setFromEuler(new T.Euler(pitch, 0, roll)),
        point = new T.Vector3();
      const start = points.length / 3;
      for (let j = 0; j <= rings + 1; j++) {
        const pole = j === 0 || j === rings + 1;
        const a = Math.PI * (j / (rings + 1) - 0.5),
          v = Math.sin(a),
          r = pole ? 0 : Math.cos(a) * (1 - v * taper);
        for (let i = 0; i < (pole ? 1 : n); i++) {
          const t = (2 * Math.PI * i) / n;
          point.set(rx * r * Math.sin(t), ry * v, rz * r * Math.cos(t)).applyQuaternion(rot);
          points.push(cx + point.x, cy + point.y, cz + point.z);
          finishes.push(finish);
          const light = 0.91 + v * 0.09;
          colors.push(tint.r * light, tint.g * light, tint.b * light);
        }
      }
      for (let j = 0; j < rings; j++)
        for (let i = 0; i < n; i++) {
          const a = start + 1 + j * n + i,
            b = start + 1 + j * n + ((i + 1) % n);
          if (j === 0) indices.push(start, b, a);
          if (j === rings - 1) indices.push(start + 1 + n * rings, a, b);
          else indices.push(a, b, a + n, b, b + n, a + n);
        }
    });
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.setAttribute("finish", new T.Uint8BufferAttribute(finishes, 1));
    g.setIndex(indices);
    surfaceNormals(g);
    const joint = new T.Mesh(g, material);
    joint.position.set(x, y, z);
    parent.add(joint);
    return joint;
  };
}
type Part = ReturnType<typeof sculpt>;

const coats = [
  [0xe98937, 0x964425, 0xffe7b7, 0x0b958e],
  [0x555069, 0x2f2b40, 0xfff1df, 0xed512b],
  [0xfff0d7, 0xa87554, 0xf9d592, 0x3368a0],
  [0xaa603b, 0x492c31, 0xffe3bc, 0xb8274b],
];

function companion(root: T.Group, part: Part, dog: boolean, v: number): PetRig {
  const [coat, shade, bib, scarf] = coats[v];
  const scale = dog ? 1.3 : 0.95;
  const body = part(root, 0, 0, 0, (o) => {
    o([coat, dog ? Finish.Saddle : Finish.Stripes], 0, 0, 0, 0.114, 0.126, 0.259, 10, 5);
    o(bib, 0, 0.01, 0.158, 0.113, 0.142, 0.109, 8, 4, -0.35);
    // Knotted kerchief with a folded point and brass stud.
    o([scarf, Finish.Kerchief], 0, 0.085, 0.181, 0.13, 0.054, 0.125, 9, 3, 0.33);
    o([scarf, Finish.Kerchief], 0, 0.046, 0.282, 0.092, 0.092, 0.025, 4, 1, 0.12);
    o([gold, Finish.Clasp], 0, 0.026, 0.302, 0.021, 0.022, 0.012, 8, 2);
    o([scarf, Finish.Kerchief], 0.119, 0.063, 0.154, 0.04, 0.082, 0.032, 4, 1, -0.84, 0.44);
  });
  body.scale.setScalar(scale);
  const head = part(body, 0, 0.16, 0.216, (o) => {
    o([coat, dog ? Finish.Puppy : Finish.Tabby], 0, 0, 0, 0.144, 0.133, 0.137, 12, 6);
    o(bib, 0, -0.046, 0.061, 0.135, 0.079, 0.098, 8, 4);
    o(bib, 0, 0.021, 0.117, 0.028, 0.072, 0.022, 5, 2, -0.49, 0, 0.62);
    for (const s of sides) {
      if (dog) {
        o(shade, s * 0.129, 0.025, -0.033, 0.051, 0.124, 0.066, 6, 3, -0.38, s * 0.31, -0.26);
        o(bib, s * 0.067, 0.071, 0.097, 0.031, 0.016, 0.014, 5, 2, 0, -0.25 * s);
      } else {
        o(shade, s * 0.091, 0.097, -0.009, 0.061, 0.103, 0.049, 5, 2, -0.17, -s * 0.34, 0.69);
        for (const whisker of sides)
          o(
            ivory,
            s * 0.107,
            -0.043 + whisker * 0.013,
            0.125,
            0.061,
            0.003,
            0.003,
            4,
            1,
            0,
            whisker * s * 0.23,
          );
        o(pink, s * 0.095, 0.117, 0.015, 0.034, 0.055, 0.023, 4, 1, -0.17, -s * 0.34);
        o(shade, s * 0.129, -0.007, 0.039, 0.035, 0.019, 0.026, 4, 1, 0, -s * 0.69);
      }
      o([ivory, Finish.Muzzle], s * 0.032, -0.042, dog ? 0.145 : 0.125, 0.05, 0.043, dog ? 0.066 : 0.047, 6, 3);
    }
    o(
      dog ? ink : 0x9a4649,
      0,
      -0.019,
      dog ? 0.198 : 0.168,
      dog ? 0.035 : 0.021,
      0.019,
      0.016,
      6,
      2,
      0,
      0,
      -0.35,
    );
    if (dog) o(pink, 0, -0.082, 0.168, 0.026, 0.04, 0.016, 6, 2, 0.21);
  });
  // Both eyes share a pivot. Tuck the highlights inside the dark oval
  // as it closes so they don't remain as dots on the sleeping face.
  const eyes = part(head, 0, 0.012, 0.12, (o) => {
    for (const s of sides) o([ink, dog ? Finish.Amber : Finish.Jade], s * 0.065, 0, 0, 0.023, 0.031, 0.018, 9, 4);
  });
  const glints = part(eyes, 0, 0, 0.016, (o) => {
    for (const s of sides)
      o([0xffffff, Finish.Spark], s * 0.065 - 0.005, 0.009, 0, 0.008, 0.009, 0.005, 4, 1);
  });
  const tail = part(body, 0, 0.039, -0.209, (o) => {
    o(dog ? coat : shade, 0, 0.116, 0, dog ? 0.053 : 0.034, 0.148, dog ? 0.058 : 0.039, 7, 4);
  });
  const tip = part(tail, 0, 0.191, 0, (o) => {
    o(coat, 0, 0.083, 0, dog ? 0.071 : 0.043, 0.142, dog ? 0.072 : 0.043, 7, 4, 0, 0, 0.33);
    o(bib, 0, 0.171, 0, dog ? 0.047 : 0.037, 0.07, dog ? 0.049 : 0.037, 6, 3, 0, 0, 0.49);
  });
  const legs: { upper: T.Mesh; lower: T.Mesh; phase: number; bend: number }[] = [];
  for (const s of sides)
    for (const front of [false, true]) {
      const upper = part(body, 0.068 * s, 0, front ? 0.151 : -0.146, (o) => {
        o(front ? coat : shade, 0, -0.047, 0, 0.055, 0.106, front ? 0.054 : 0.076, 6, 3, 0, 0, -0.29);
      });
      const lower = part(upper, 0, -0.15, 0, (o) => {
        o(front ? bib : coat, 0, -0.064, 0, 0.036, 0.103, 0.04, 5, 3);
        o([bib, Finish.Paw], 0, -0.15, 0.006, 0.047, 0.045, 0.054, 7, 3);
      });
      legs.push({ upper, lower, phase: (s < 0 ? Math.PI : 0) + (front ? 0 : 2.62), bend: front ? 1 : -1 });
    }
  const pose: Pose = (t, step, pace, rest, touch) => {
    // The hand already eases in and out. Sample its actual stroke rather
    // than advancing a second clock while this animal is out of sight.
    const pet = touch?.pet ?? 0;
    const stroke = touch?.stroke ?? 0;
    const phase = (t + v * 0.63 + (dog ? 1.1 : 0)) % 8.7;
    const blink = phase - (phase < 4 ? 2.1 : 5.47);
    const closed = Math.max(
      T.MathUtils.smoothstep(pet, 0.64, 0.95),
      T.MathUtils.smoothstep(blink, -0.078, 0) *
        (1 - T.MathUtils.smoothstep(blink, 0.034, 0.176)),
    );
    eyes.scale.y = 1 - 0.9 * closed;
    glints.position.z = 0.016 - 0.014 * closed;
    const breath = Math.sin(t * 3.1);
    const y = 0.315 - 0.091 * rest + 0.004 * breath + 0.009 * Math.cos(step * 2) * pace;
    body.position.y = y * scale;
    // Lean the crown into the palm, then follow its path with the chin.
    head.position.set(0, 0.16 + 0.014 * pet, 0.216 + 0.009 * stroke);
    head.rotation.set(
      0.22 * rest - 0.056 * pace * Math.cos(2 * step) + 0.037 * breath + 0.16 * stroke,
      0.32 * Math.sin(t * 1.58) * (1 - pace) * (1 - pet),
      0.071 * Math.sin(t * 2.21) * (1 - pet) - 0.134 * pet - 0.035 * stroke,
    );
    tail.rotation.set(
      (dog ? -1.23 : -0.85) - rest * 0.48 + 0.12 * Math.sin(3 * t),
      0,
      (dog ? 0.71 : 0.33) * Math.sin(t * (dog ? 7 : 2.4)),
    );
    tip.rotation.set(
      (dog ? 0.86 : 1.39) + 0.33 * Math.sin(t * 2.6),
      0,
      0.46 * Math.sin(t * (dog ? 7 : 2.4) - 1.03),
    );
    for (const leg of legs) {
      // Solve two equal segments from the desired foot position, bending the
      // front elbows back and the hind knees forward as the animal crouches.
      const a = step + leg.phase;
      const stride = -0.088 * Math.cos(a) * pace,
        lift = 0.062 * Math.max(0, Math.sin(a)) * pace;
      // Hind paws rotate toward the toe, front paws toward the heel.
      const drop = y - 0.045 - lift + (leg.bend === 1 ? 0 : -0.006 - 0.005 * rest);
      const flex = leg.bend * Math.acos(Math.min(1, Math.hypot(drop, stride) / 0.3));
      leg.upper.rotation.x = flex - Math.atan2(stride, drop);
      leg.lower.rotation.x = -2 * flex;
    }
  };
  return { root, body, head, tip, feet: legs.map((leg) => leg.lower), pose };
}
const plumage = [
  [0xbe5326, 0xf88c38, 0x323544, 0xffc344],
  [0xfff1ce, 0xedbd78, 0xb77750, 0xffe79e],
  [0x4c5362, 0xa2b4b2, 0x27303d, 0xa98259],
  [0xa97352, 0xfdd596, 0x653e32, 0xf3a446],
];
function fowl(root: T.Group, part: Part, small: boolean, v: number): PetRig {
  const [feather, ruff, tail, down] = plumage[v];
  const comb = 0xd32b25;
  const size = small ? 0.51 : 1;
  const body = part(root, 0, 0, 0, (o) => {
    o(small ? down : feather, 0, 0, 0, 0.159, 0.161, 0.206, small ? 7 : 10, small ? 4 : 6, 0.23);
    if (small) o(down, 0, 0.059, -0.147, 0.061, 0.102, 0.052, 4, 1, -0.82);
    else {
      o(ruff, 0, 0.074, 0.101, 0.129, 0.173, 0.128, 9, 5, 0.41, 0, 0.25);
      for (let i = -2; i <= 2; i++) {
        o(
          i % 2 ? feather : tail,
          i * 0.031,
          0.101,
          -0.19,
          0.05,
          0.182 - 0.014 * Math.abs(i),
          0.065,
          6,
          3,
          -0.63 - Math.abs(i) * 0.15,
          -0.18 * i,
        );
      }
    }
  });
  body.scale.setScalar(size);
  const head = part(body, 0, 0.158, 0.148, (o) => {
    o([small ? down : ruff, Finish.Down], 0, 0, 0, 0.129, 0.137, 0.13, small ? 7 : 9, small ? 4 : 5);
    for (const s of sides) {
      o(ink, s * 0.079, 0.016, 0.095, 0.018, 0.023, 0.018, small ? 4 : 6, small ? 2 : 3);
      o([0xffffff, Finish.Spark], s * 0.079, 0.023, 0.111, 0.007, 0.007, 0.005, 4, 1);
      if (!small) {
        o(comb, s * 0.026, -0.086, 0.111, 0.024, 0.053, 0.031, 6, 3, 0.21);
        o(ivory, s * 0.101, -0.026, 0.066, 0.018, 0.024, 0.018, 5, 2);
      }
    }
    if (small)
      for (const s of sides) o(down, 0.017 * s, 0.124, -0.025, 0.022, 0.05, 0.024, 4, 1, -0.68, -s * 0.32);
    else
      for (let i = -1; i <= 1; i++)
        o(comb, 0, 0.148, 0.057 * i, 0.031, 0.079 - 0.019 * Math.abs(i), 0.041, 6, 3, 0.25);
    o(gold, 0, -0.021, 0.148, 0.053, 0.067, 0.037, small ? 4 : 6, 2, 1.73, 0, 0.68);
    o(0xe77727, 0, -0.052, 0.138, 0.044, 0.049, 0.024, 4, 1, 1.74);
  });
  const limbs: { foot: T.Mesh; wing: T.Mesh; s: number }[] = [];
  for (const s of sides) {
    const wing = part(body, s * 0.136, 0.018, -0.014, (o) => {
      o(
        [small ? ivory : feather, Finish.Flight],
        0,
        -0.013,
        0,
        0.059,
        0.152,
        0.096,
        small ? 5 : 8,
        small ? 2 : 4,
        -1.31,
        0,
        0.48,
      );
      if (!small)
        for (let i = -1; i <= 1; i++)
          o([i === 1 ? tail : ruff, Finish.Feather], s * 0.03, i * 0.038, -0.05, 0.021, 0.119, 0.031, 6, 3, -1.42 - 0.12 * i);
    });
    const foot = part(root, s * 0.061 * size, 0, 0, (o) => {
      o(0xec862c, 0, 0.099, 0, 0.021, 0.098, 0.022, small ? 4 : 6, 2);
      o(gold, 0, 0.018, 0.027, 0.04, 0.018, 0.069, small ? 4 : 6, small ? 2 : 3);
      for (const i of sides)
        o(gold, i * 0.031, 0.016, 0.046, 0.013, 0.014, 0.048, small ? 4 : 5, small ? 1 : 2);
    });
    foot.scale.setScalar(size);
    limbs.push({ foot, wing, s });
  }
  const pose: Pose = (t, step, pace, rest) => {
    const peck = rest * Math.pow(Math.max(0, Math.cos(t * (small ? 6.9 : 5.3))), 3);
    const bob = Math.cos(2 * step) * pace * (1 - rest);
    body.position.y = size * (0.234 + 0.009 * bob - 0.026 * peck + 0.004 * Math.sin(t * 4) * (1 - peck));
    body.rotation.x = 0.09 * pace * (1 - rest) + 0.592 * peck;
    head.rotation.set(
      0.79 * peck - 0.075 * bob + 0.04 * Math.sin(t * 9) * (1 - peck),
      0.34 * Math.sin(t * 2.7) * (1 - peck),
      0.064 * Math.sin(t * 4),
    );
    head.position.z = 0.148 + 0.029 * bob + 0.011 * Math.sin(t * 6) * (1 - peck) + 0.073 * peck;
    for (const { foot, wing, s } of limbs) {
      wing.rotation.z = s * (0.062 + 0.16 * pace + 0.13 * bob);
      foot.position.z = -size * s * 0.064 * pace * Math.cos(step);
      foot.position.y = size * 0.059 * pace * Math.max(0, s * Math.sin(step));
    }
  };
  return { root, body, head, feet: limbs.map((leg) => leg.foot), pose };
}

export function petModel(kind: PetKind, variant: number): PetRig {
  const root = new T.Group();
  root.name = kind;
  const part = sculpt(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 }));
  const v = variant & 3;
  const rig =
    kind === "cat" || kind === "dog"
      ? companion(root, part, kind === "dog", v)
      : fowl(root, part, kind === "chick", v);
  rig.pose(0, 0, 0, 0);
  return rig;
}
