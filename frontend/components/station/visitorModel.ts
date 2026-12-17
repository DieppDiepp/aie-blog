import * as T from "three";
import type { Avatar } from "./walk-options";
import { bake, group, lit, part } from "./parts";

// Cross-sections in local metres. Dip the middle of a fold independently
// of its tilt and tint the recessed edge, even in flat midday light.
type Ring = [
  y: number,
  width: number,
  depth: number,
  z?: number,
  slope?: number,
  dip?: number,
  shade?: number,
];
const shell = 0xfff1da,
  seam = 0xb39d83,
  lining = 0x796859,
  ink = 0x20212b,
  twill = 0x41414a,
  slate = 0x535360,
  orange = 0xff6811,
  rust = 0xa8340a,
  gold = 0xffb140;

export function explorer(scene: T.Object3D, avatar: Avatar = "male") {
  const tied = avatar === "female";
  const hair = tied ? 0x74293a : 0x1b2136,
    streak = tied ? 0xc55644 : 0x454265,
    mid = tied ? 0x963747 : 0x302e49,
    skin = 0xffb888,
    iris = tied ? 0x168793 : 0xb45b17;

  const mantle = tied ? 0x07505e : 0x293558,
    piping = tied ? 0x4ce1ca : 0xff8739;
  // Keep the colour breaks across seams without adding a draw call per trim.
  const fabric = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.79,
  });
  function tint(
    p: T.Group,
    geo: T.BufferGeometry,
    hex: number,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const c = new T.Color(hex);
    const colors = new T.BufferAttribute(
      // All paints are in the linear [0,1] range. Keep shadow tones
      // precise while halving the colour stream for the entire rig.
      new Uint16Array(geo.attributes.position.count * 3),
      3,
      true,
    );
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b);
    geo.setAttribute("color", colors);
    return part(p, geo, fabric, x, y, z);
  }
  function panel(
    p: T.Group,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    return tint(p, new T.BoxGeometry(w, h, d), c, x, y, z);
  }
  function oval(
    p: T.Group,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const m = tint(p, new T.SphereGeometry(1, 12, 8), c, x, y, z);
    m.scale.set(w, h, d);
    return m;
  }
  function cut(p: T.Group, c: number, rings: Ring[], power = 1, n = 12) {
    const verts: number[] = [],
      indices: number[] = [];
    const shape = (v: number) => Math.sign(v) * Math.abs(v) ** power;
    for (const [y, w, d, z = 0, slope = 0, dip = 0] of rings) {
      const start = verts.length / 3;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        const x = shape(Math.cos(a));
        verts.push(
          w * x,
          y + slope * x - dip * (1 - x * x),
          z + d * shape(Math.sin(a)),
        );
        const j = start + i,
          k = start + ((i + 1) % n);
        if (start) indices.push(j - n, j, k, j - n, k, k - n);
      }
    }
    const end = verts.length / 3 - n;
    for (let i = 1; i < n - 1; i++)
      indices.push(0, i, i + 1, end, end + i + 1, end + i);
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    // Match the stock geometries for batching.
    geo.setAttribute(
      "uv",
      new T.BufferAttribute(new Float32Array((verts.length / 3) * 2), 2),
    );
    const mesh = tint(p, geo, c);
    const paint = geo.attributes.color;
    for (const [i, ring] of rings.entries()) {
      const shade = ring[6];
      if (shade === undefined) continue;
      const color = new T.Color(shade);
      for (let j = 0; j < n; j++)
        paint.setXYZ(i * n + j, color.r, color.g, color.b);
    }
    return mesh;
  }

  // Every rigid group is baked before attaching its animated children.
  const body = group(scene),
    torso = group(body);
  cut(torso, twill, [
    [-0.079, 0.148, 0.103],
    [0.016, 0.198, 0.132],
    [0.14, 0.17, 0.11],
  ]);
  cut(
    torso,
    lining,
    [
      [0.015, 0.206, 0.14],
      [0.058, 0.211, 0.142],
    ],
    0.74,
  );
  cut(
    torso,
    shell,
    [
      [0.038, 0.216, 0.143, 0, 0, 0, seam],
      [0.056, 0.218, 0.146],
      [0.065, 0.213, 0.144, 0, 0, 0, seam],
      [0.074, 0.213, 0.142],
      [0.102, 0.223, 0.151, 0, 0.019, -0.014],
      [0.119, 0.207, 0.139, 0, 0.014, -0.025, seam],
      [0.164, 0.196, 0.144, 0, -0.016],
      [0.205, 0.201, 0.137, 0, -0.014, 0.022],
      [0.251, 0.192, 0.13, 0, 0.016],
      [0.41, 0.221, 0.145],
      [0.49, 0.242, 0.134, 0, 0, 0.009, seam],
      [0.545, 0.21, 0.107],
      [0.589, 0.105, 0.103],
    ],
    0.78,
  );
  panel(torso, lining, 0, 0.296, 0.143, 0.016, 0.49, 0.017);
  for (const s of [-1, 1]) {
    panel(torso, seam, 0.135 * s, 0.173, 0.12, 0.018, 0.147, 0.02).rotation.z =
      -s * 0.4;
    panel(torso, ink, 0.093 * s, 0.469, 0.133, 0.077, 0.018, 0.01);
    // Side panels and shoulder piping
    panel(
      torso,
      lining,
      0.174 * s,
      0.339,
      -0.079,
      0.018,
      0.23,
      0.018,
    ).rotation.z = -s * 0.18;
  }
  // Woven sling passes under the folded hood, across both sides of the shell.
  for (const z of [-0.149, 0.147]) {
    panel(torso, ink, -0.051, 0.311, z, 0.053, 0.522, 0.026).rotation.z = 0.423;
    panel(
      torso,
      lining,
      -0.035,
      0.318,
      z + Math.sign(z) * 0.014,
      0.006,
      0.52,
      0.004,
    ).rotation.z = 0.423;
  }
  // A zipper pull sits just below the collar.
  panel(torso, ink, 0, 0.504, 0.151, 0.026, 0.038, 0.014);
  panel(torso, orange, 0, 0.481, 0.162, 0.014, 0.052, 0.011).rotation.z = 0.14;
  panel(torso, ink, -0.167, 0.52, 0, 0.053, 0.068, 0.292).rotation.z = 0.28;
  // Return the webbing around the other shoulder. The back stays clear
  // of the three embroidered station bars.
  panel(torso, ink, 0.177, 0.523, 0, 0.044, 0.057, 0.276).rotation.z = -0.28;
  for (const z of [-0.129, 0.129]) {
    panel(torso, ink, 0.176, 0.465, z, 0.041, 0.144, 0.021).rotation.z = -0.11;
    panel(torso, lining, 0.175, 0.414, z * 1.08, 0.044, 0.018, 0.016);
    panel(torso, ink, 0.18, 0.38, z * 0.863, 0.039, 0.074, 0.023).rotation.set(
      Math.sign(z) * 0.75,
      0,
      0.32,
    );
    panel(torso, ink, 0.196, 0.352, z * 0.38, 0.024, 0.037, 0.107).rotation.y =
      -Math.sign(z) * 0.24;
    const buckle = group(torso, -0.061, 0.332, z < 0 ? -0.168 : 0.165);
    buckle.rotation.z = 0.423;
    panel(buckle, slate, 0, 0, 0, 0.068, 0.053, 0.014);
    panel(buckle, ink, 0, 0, z < 0 ? -0.008 : 0.008, 0.046, 0.029, 0.009);
  }
  panel(torso, orange, -0.102, 0.41, -0.167, 0.061, 0.023, 0.012).rotation.z =
    0.423;
  for (let i = -1; i <= 1; i++)
    panel(
      torso,
      ink,
      0.066 + i * 0.034,
      0.376,
      -0.149,
      0.023,
      0.077,
      0.013,
    ).rotation.z = 0.47;
  oval(torso, skin, 0, 0.615, 0, 0.085, 0.109, 0.09);
  cut(torso, lining, [
    [0.496, 0.082, 0.042, -0.116],
    [0.577, 0.154, 0.127, -0.037],
    [0.644, 0.152, 0.139, -0.035],
  ]);
  cut(torso, mantle, [
    [0.459, 0.086, 0.052, -0.152, 0, 0.022, lining],
    [0.513, 0.162, 0.089, -0.129, 0.012, 0.042],
    [0.534, 0.18, 0.107, -0.11, 0, 0.018],
    [0.551, 0.165, 0.117, -0.083, -0.009, 0.012, seam],
    [0.573, 0.183, 0.137, -0.069, -0.006, 0.021],
    [0.61, 0.201, 0.17, -0.045, 0.012, 0.02],
    [0.648, 0.182, 0.163, -0.035, 0.008, 0.013],
    [0.664, 0.163, 0.147, -0.035, 0.006, 0.011, piping],
    [0.655, 0.15, 0.14, -0.035, 0.006, 0.009, lining],
    [0.622, 0.129, 0.116, -0.035, 0, 0, lining],
  ]);
  cut(torso, gold, [
    [0.544, 0.175, 0.122, -0.087, -0.008, 0.016],
    [0.555, 0.173, 0.125, -0.082, -0.01, 0.014],
  ]);
  // The two travelling scholars wear the station's ivory shell over a
  // high collar. A gold clasp and a double border follow the shoulder yoke.
  for (const side of [-1, 1]) {
    const sash = group(torso, side * 0.113, 0.505, 0.15);
    sash.rotation.z = 0.52 * side;
    panel(sash, mantle, 0, 0, 0, 0.238, 0.059, 0.022);
    panel(sash, gold, 0, -0.027, 0.012, 0.22, 0.008, 0.01);
    panel(sash, piping, side * 0.027, 0.018, 0.014, 0.126, 0.006, 0.008);
  }
  const clasp = group(torso, 0, 0.451, 0.17);
  clasp.rotation.z = Math.PI / 4;
  panel(clasp, gold, 0, 0, 0, 0.063, 0.063, 0.02);
  panel(clasp, mantle, 0, 0, 0.012, 0.047, 0.047, 0.01);
  panel(clasp, piping, 0, 0, 0.02, 0.022, 0.022, 0.009);
  bake(torso, "compact");
  const tails = group(torso, 0, 0.09, -0.134);
  for (const side of [-1, 1]) {
    const fold = group(tails, side * 0.105, 0, 0);
    fold.rotation.z = side * (tied ? 0.22 : 0.15);
    fold.rotation.y = -side * 0.52;
    fold.scale.y = tied ? (side > 0 ? 1.26 : 1.09) : side > 0 ? 0.66 : 0.86;
    cut(
      fold,
      mantle,
      [
        [-0.49, 0.007, 0.006, -0.13, 0, 0, gold],
        [-0.414, 0.099, 0.017, -0.106, side * 0.032, 0, gold],
        [-0.401, 0.103, 0.018, -0.101, side * 0.032, 0, piping],
        [-0.384, 0.109, 0.019, -0.094, side * 0.032],
        [-0.135, 0.126, 0.03, -0.056],
        [-0.056, 0.113, 0.025, -0.031, 0, 0, shell],
        [0.008, 0.102, 0.023, 0, 0, 0, shell],
      ],
      0.63,
      8,
    );
    panel(fold, gold, 0, -0.325, -0.108, 0.039, 0.039, 0.012).rotation.z =
      0.785;
  }
  bake(tails, "compact");

  const head = group(torso, 0, 0.61, 0.014);
  // Both profiles share all joint positions, including the ankle solver.
  // Narrow only the costume and keep the face in the same camera envelope.
  torso.scale.set(tied ? 0.82 : 0.91, tied ? 0.97 : 1, 0.95);
  head.scale.set(tied ? 1.25 : 1.13, 1.07, 1.08);
  cut(head, skin, [
    [0.026, tied ? 0.028 : 0.037, 0.043, 0.067],
    [0.068, 0.085, 0.094, 0.034],
    [0.148, 0.125, 0.121, 0.012],
    [0.238, 0.123, 0.118],
    [0.267, 0.082, 0.089],
  ]);
  for (const s of [-1, 1]) {
    const eye = group(head, s * 0.05, 0.137, 0.12);
    eye.rotation.y = s * 0.36;
    eye.scale.y = tied ? 1.05 : 0.92;
    oval(eye, 0xfff4df, 0, 0, 0, 0.034, 0.022, 0.009);
    oval(eye, iris, -s * 0.002, 0, 0.007, 0.018, 0.023, 0.006);
    oval(eye, ink, -s * 0.002, 0.004, 0.013, 0.009, 0.014, 0.003);
    panel(eye, 0xfffcf5, -0.008, 0.007, 0.018, 0.009, 0.009, 0.002);
    panel(
      eye,
      tied ? 0x5cffe1 : 0xffca52,
      0.003,
      -0.013,
      0.014,
      0.011,
      0.005,
      0.002,
    );
    // Taper both ends of the upper lash and lift its outer corner.
    const lash = new T.Shape();
    // Mirror the path before triangulation so both lashes still face
    // outward once their geometry has been baked into the head.
    lash.moveTo(-0.033 * s, 0.008);
    lash.quadraticCurveTo(0, 0.031, 0.03 * s, 0.019);
    lash.lineTo(s * (tied ? 0.043 : 0.038), 0.023);
    lash.lineTo(0.029 * s, 0.003);
    lash.quadraticCurveTo(0.021 * s, 0.021, -0.033 * s, 0.008);
    tint(eye, new T.ShapeGeometry(lash, 5), ink, 0, 0, 0.016);
    panel(eye, hair, s * 0.004, 0.042, 0.002, 0.049, 0.005, 0.005).rotation.z =
      s * (tied ? -0.082 : 0.072);
    panel(eye, 0xe68c71, s * 0.01, -0.03, 0, 0.024, 0.005, 0.003).rotation.z =
      s * 0.11;
  }
  oval(head, skin, 0, 0.109, 0.128, 0.006, 0.009, 0.008);
  for (const s of [-1, 1])
    panel(
      head,
      0x954e43,
      s * 0.011,
      0.079,
      0.13,
      0.024,
      0.004,
      0.006,
    ).rotation.z = s * 0.15;
  oval(head, hair, 0, 0.206, -0.023, 0.148, 0.148, 0.143);
  // Two staggered whorls. Long tapered tips turn out at the nape, then
  // sweep forward in a shorter fringe above the eyes.
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    const front = Math.sin(a);
    const lock = group(
      head,
      0.117 * Math.cos(a),
      0.198 + 0.061 * front + 0.015 * Math.sin(4.7 * i),
      0.108 * front - 0.02,
    );
    lock.rotation.y = Math.PI / 2 - a;
    lock.rotation.z = 0.47 + 0.29 * Math.cos(2.6 * i);
    lock.rotation.x = -0.12 + 0.09 * Math.sin(i);
    lock.scale.y = 0.85 + 0.14 * Math.sin(i * 4.32) - 0.13 * front;
    cut(
      lock,
      i % 3 === 0 ? mid : hair,
      [
        [-0.088, 0.004, 0.005, 0.034],
        [-0.057, 0.019, 0.016, 0.009],
        [-0.027, 0.038, 0.029, 0.007],
        [0.018, 0.046, 0.038, 0],
        [0.07, 0.028, 0.025, -0.03],
      ],
      1,
      6,
    );
  }
  for (let i = 0; i < 13; i++) {
    const a = 2.4 * i;
    const lock = group(
      head,
      0.082 * Math.cos(a),
      0.284 + 0.029 * Math.sin(i * 4.6),
      0.082 * Math.sin(a) - 0.023,
    );
    lock.rotation.set(
      0.62 * Math.sin(a),
      0.3 * Math.sin(i * 3),
      -1.02 + 0.31 * Math.cos(a),
    );
    lock.scale.y = 0.94 + 0.21 * Math.sin(i * 3.8);
    cut(
      lock,
      i % 3 === 0 ? mid : hair,
      [
        [-0.079, 0.033, 0.032],
        [-0.021, 0.051, 0.052, 0, 0, 0, streak],
        [0.025, 0.037, 0.039, 0.008],
        [0.057, 0.019, 0.023, 0.012],
        [0.079, 0.002, 0.003, 0.015],
      ],
      1,
      6,
    );
  }
  // Sweep a second layer down over the back of the crown.
  for (let i = -2; i <= 2; i++) {
    const lock = group(
      head,
      i * 0.047,
      0.208 - 0.011 * Math.sin(5 * i),
      -0.149 + i * i * 0.009,
    );
    lock.rotation.set(0.35, 0.31 * i, 0.61 + 0.23 * Math.cos(i * 1.8));
    cut(
      lock,
      i % 2 === 0 ? hair : mid,
      [
        [-0.093, 0.003, 0.003, -0.011],
        [-0.039, 0.032, 0.019, 0.001],
        [0.009, 0.042, 0.024, 0],
        [0.071, 0.031, 0.019, 0.022],
      ],
      1,
      6,
    );
  }
  const tuft = group(head, -0.046, 0.341, -0.007);
  tuft.rotation.z = 0.99;
  cut(
    tuft,
    mid,
    [
      [-0.066, 0.024, 0.029],
      [-0.028, 0.035, 0.043],
      [0.017, 0.018, 0.02],
      [0.055, 0.002, 0.003, 0.012],
    ],
    1,
    6,
  );
  // A broken, swept fringe leaves the irises clear at three-quarter view.
  for (let k = -2; k <= 2; k++) {
    const strand = group(head, k * 0.048, 0.246, 0.127 - k * k * 0.006);
    strand.rotation.set(-0.19, k * 0.28, k === -2 ? -0.52 : 0.23 + k * 0.09);
    cut(
      strand,
      mid,
      [
        [
          k === 0 ? -0.086 : Math.abs(k) === 2 ? -0.154 : -0.067,
          0.002,
          0.003,
          0.005,
        ],
        [-0.027, 0.029, 0.017, 0],
        [0.009, 0.036, 0.021, -0.008, 0, 0, streak],
        [0.061, 0.021, 0.016, -0.053, 0, 0, hair],
      ],
      1,
      6,
    );
  }
  if (tied) {
    for (const s of [-1, 1]) {
      const lock = group(head, s * 0.118, 0.156, 0.078);
      lock.rotation.z = s * 0.11;
      cut(
        lock,
        mid,
        [
          [-0.136, 0.004, 0.003, 0.043],
          [-0.085, 0.024, 0.023, 0.015],
          [0, 0.026, 0.029],
          [0.107, 0.019, 0.031],
        ],
        1,
        6,
      );
    }
    for (let i = 0; i < 2; i++)
      panel(
        head,
        gold,
        0.114,
        0.226 + i * 0.021,
        0.126,
        0.054,
        0.011,
        0.01,
      ).rotation.z = 0.39;
  }
  // A compact comms unit with padded cups and a recessed orange bezel.
  for (const s of [-1, 1]) {
    const cup = group(head, s * 0.142, 0.137, -0.002);
    cup.rotation.z = (-s * Math.PI) / 2;
    cut(cup, ink, [
      [-0.024, 0.048, 0.049],
      [0.004, 0.062, 0.058],
      [0.022, 0.058, 0.053],
      [0.028, 0.05, 0.046],
    ]);
    cut(cup, orange, [
      [0.022, 0.053, 0.05],
      [0.031, 0.051, 0.048],
      [0.034, 0.043, 0.04],
    ]);
    cut(cup, slate, [
      [0.032, 0.042, 0.039],
      [0.04, 0.035, 0.033],
    ]);
    panel(cup, shell, 0, 0.041, 0, 0.011, 0.005, 0.039).rotation.y = 0.36;
  }
  bake(head, "compact");

  const pony = tied ? group(head, 0, 0.258, -0.146) : null;
  if (pony) {
    oval(pony, 0x108c92, 0, 0, 0, 0.071, 0.069, 0.066);
    for (let i = -2; i <= 2; i++) {
      const tail = group(pony, 0.017 * i, 0, -0.02);
      tail.rotation.z = i * 0.084;
      tail.scale.y = 1 - 0.066 * Math.abs(i);
      cut(
        tail,
        i % 2 ? mid : hair,
        [
          [-0.506, 0.004, 0.005, -0.245 + 0.02 * i],
          [-0.448, 0.023, 0.022, -0.201],
          [-0.293, 0.041, 0.044, -0.135, 0, 0, mid],
          [-0.154, 0.046, 0.039, -0.118],
          [-0.018, 0.041, 0.062, -0.094, 0, 0, streak],
          [0.049, 0.031, 0.042, -0.061],
          [0.025, 0.018, 0.023, -0.014],
        ],
        1,
        6,
      );
    }
    for (const s of [-1, 1])
      panel(
        pony,
        0x29b8be,
        s * 0.085,
        0.026,
        0,
        0.102,
        0.036,
        0.046,
      ).rotation.z = s * 0.39;
    bake(pony, "compact");
  }
  const bag = group(torso, 0.064, 0.183, -0.198);
  cut(
    bag,
    rust,
    [
      [-0.111, 0.118, 0.043],
      [-0.091, 0.151, 0.07],
      [0.081, 0.15, 0.07],
      [0.113, 0.112, 0.05],
    ],
    0.32,
  );
  cut(
    bag,
    orange,
    [
      [-0.1, 0.117, 0.053, 0, 0, 0, rust],
      [-0.078, 0.148, 0.069],
      [0.021, 0.148, 0.07],
      [0.028, 0.149, 0.071, 0, 0, 0, rust],
      [0.049, 0.153, 0.074],
      [0.087, 0.149, 0.073],
      [0.114, 0.113, 0.049],
    ],
    0.3,
  );
  panel(bag, rust, 0, 0.034, -0.074, 0.262, 0.021, 0.01);
  panel(bag, ink, 0, 0.037, -0.08, 0.255, 0.009, 0.006);
  panel(bag, gold, 0.025, 0.101, -0.062, 0.151, 0.009, 0.008);
  for (const s of [-1, 1]) {
    panel(bag, rust, s * 0.148, -0.006, 0, 0.013, 0.134, 0.016);
    panel(bag, ink, s * 0.153, 0.034, 0, 0.014, 0.046, 0.049);
    panel(bag, ink, s * 0.099, 0.106, -0.002, 0.019, 0.014, 0.119);
    panel(bag, ink, s * 0.099, -0.013, -0.075, 0.019, 0.168, 0.009);
    panel(bag, lining, s * 0.099, -0.002, -0.081, 0.036, 0.043, 0.012);
    panel(bag, ink, s * 0.099, -0.002, -0.089, 0.022, 0.024, 0.006);
  }
  panel(bag, shell, 0, -0.045, -0.073, 0.079, 0.025, 0.009);
  // Zip pull with a short fabric tab.
  panel(bag, ink, -0.061, 0.014, -0.087, 0.021, 0.055, 0.011).rotation.z =
    -0.17;
  panel(bag, gold, -0.058, 0.001, -0.094, 0.016, 0.016, 0.006);
  bake(bag, "compact");

  const limbs = [-1, 1].map((s) => {
    const thigh = group(body, s * (tied ? 0.096 : 0.105), 0, 0);
    thigh.scale.x = tied ? 0.84 : 0.92;
    cut(thigh, twill, [
      [-0.508, 0.05, 0.057],
      [-0.468, 0.088, 0.093, 0, 0, 0, ink],
      [-0.422, 0.099, 0.105, -0.007, s * 0.023, 0.002],
      [-0.403, 0.092, 0.098, -0.002, s * 0.019, 0.009, ink],
      [-0.362, 0.099, 0.109, -0.005, -s * 0.011, 0.021],
      [-0.344, 0.091, 0.101, 0, -s * 0.015, 0.015, 0x33323e],
      [-0.269, 0.094, 0.109],
      [-0.123, 0.105, 0.122, 0, 0.024 * s, 0.023, 0x383842],
      [-0.084, 0.106, 0.127],
      [0.045, 0.082, 0.105],
    ]);
    const pocket = group(thigh, 0.093 * s, -0.222, 0);
    cut(
      pocket,
      slate,
      [
        [-0.103, 0.021, 0.064],
        [-0.087, 0.04, 0.084],
        [0.09, 0.04, 0.087],
        [0.108, 0.022, 0.073],
      ],
      0.52,
    );
    panel(pocket, ink, 0.04 * s, 0.046, 0, 0.017, 0.049, 0.174);
    panel(pocket, orange, 0.049 * s, 0.033, -0.055, 0.016, 0.052, 0.018);
    panel(pocket, ink, 0.025 * s, 0.039, -0.082, 0.055, 0.037, 0.016);
    panel(pocket, orange, 0.026 * s, 0.019, -0.092, 0.024, 0.061, 0.011);
    // Piping runs into the top edge of the cargo pocket.
    panel(
      thigh,
      ink,
      0.078 * s,
      -0.083,
      -0.076,
      0.014,
      0.106,
      0.018,
    ).rotation.z = -0.086 * s;
    bake(thigh, "compact");
    const calf = group(thigh, 0, -0.45, 0);
    cut(calf, twill, [
      [-0.389, 0.066, 0.076],
      [-0.34, 0.082, 0.089, 0, s * 0.012, 0, ink],
      [-0.319, 0.093, 0.094, 0, s * 0.013, 0.011],
      [-0.297, 0.081, 0.084, 0, s * 0.015, 0.014, ink],
      [-0.274, 0.087, 0.089, 0, -s * 0.007, 0.009, slate],
      [-0.252, 0.079, 0.08, 0, -s * 0.011, 0, ink],
      [-0.232, 0.089, 0.096, 0, -s * 0.017, -0.006],
      [-0.184, 0.08, 0.096, -0.018],
      [-0.108, 0.092, 0.104, -0.014, s * 0.011],
      [-0.065, 0.08, 0.088, 0, s * 0.015, 0, ink],
      [-0.037, 0.088, 0.095, -0.004, s * 0.016, 0.012],
      [0.007, 0.09, 0.097],
      [0.055, 0.062, 0.065],
    ]);
    oval(calf, ink, 0, -0.012, 0.07, 0.077, 0.089, 0.04);
    cut(calf, ink, [
      [-0.439, 0.077, 0.09],
      [-0.332, 0.081, 0.088],
      [-0.317, 0.077, 0.088],
    ]);
    cut(calf, orange, [
      [-0.384, 0.084, 0.091],
      [-0.357, 0.084, 0.092],
    ]);
    bake(calf, "compact");
    const boot = group(calf, 0, -0.45, 0);
    cut(
      boot,
      ink,
      [
        [-0.105, 0.091, 0.156, 0.057],
        [-0.076, 0.094, 0.164, 0.057],
        [-0.054, 0.094, 0.159, 0.057],
      ],
      0.56,
    );
    cut(
      boot,
      lining,
      [
        [-0.075, 0.093, 0.162, 0.057],
        [-0.051, 0.094, 0.161, 0.057],
        [-0.011, 0.092, 0.146, 0.051],
        [0.031, 0.083, 0.101, 0.006],
        [0.072, 0.079, 0.085],
      ],
      0.65,
    );
    panel(boot, ink, 0, -0.034, -0.095, 0.112, 0.069, 0.018);
    panel(boot, orange, 0, 0.011, -0.095, 0.039, 0.082, 0.023);
    for (let i = 0; i < 3; i++)
      panel(
        boot,
        ink,
        0,
        0.04 - i * 0.02,
        0.093 + i * 0.029,
        0.12,
        0.017,
        0.022,
      );
    // Segmented outsole stays within the ankle solver's contact plane.
    for (const z of [-0.05, 0.018, 0.086, 0.154]) {
      const width = z < 0 || z > 0.14 ? 0.143 : 0.169;
      panel(boot, twill, 0, -0.103, z, width, 0.018, 0.036).rotation.y =
        0.14 * s;
    }
    panel(boot, ink, 0.083 * s, -0.033, 0.027, 0.018, 0.045, 0.161).rotation.x =
      0.15;
    panel(
      boot,
      orange,
      0.094 * s,
      -0.029,
      0.029,
      0.009,
      0.019,
      0.062,
    ).rotation.x = 0.15;
    bake(boot, "compact");

    const arm = group(torso, 0.241 * s, 0.487, 0);
    arm.scale.x = 0.91;
    cut(arm, shell, [
      [-0.376, 0.064, 0.065],
      [-0.329, 0.09, 0.095, -0.008, 0, 0, seam],
      [-0.3, 0.09, 0.095, -0.008, 0.021 * s, 0.011],
      [-0.276, 0.082, 0.086, -0.002, 0.016 * s, 0.018, seam],
      [-0.24, 0.09, 0.092, -0.003, -0.011 * s, 0.011],
      [-0.209, 0.082, 0.088, 0, -0.019 * s, 0.011],
      [-0.164, 0.084, 0.088],
      [-0.07, 0.093, 0.098],
      [0.019, 0.089, 0.092],
      [0.069, 0.064, 0.069],
      [0.085, 0.031, 0.039],
    ]);
    panel(arm, ink, 0.087 * s, -0.079, 0, 0.016, 0.131, 0.088);
    panel(arm, orange, 0.097 * s, -0.054, 0, 0.009, 0.044, 0.08);
    panel(arm, ink, 0.067 * s, -0.079, -0.065, 0.065, 0.13, 0.016).rotation.y =
      -0.71 * s;
    panel(
      arm,
      orange,
      0.073 * s,
      -0.054,
      -0.071,
      0.071,
      0.044,
      0.009,
    ).rotation.y = -0.71 * s;
    cut(arm, seam, [
      [-0.192, 0.085, 0.092],
      [-0.181, 0.085, 0.092],
    ]);
    bake(arm, "compact");
    const forearm = group(arm, 0, -0.337, 0);
    cut(forearm, shell, [
      [-0.295, 0.061, 0.058],
      [-0.261, 0.078, 0.082, 0, 0.015 * s, 0.011],
      [-0.242, 0.072, 0.074, 0, 0.018 * s, 0.012, seam],
      [-0.202, 0.085, 0.083, 0, -0.016 * s, 0.018],
      [-0.184, 0.076, 0.08, 0, -0.019 * s, 0.016, 0xddcdb5],
      [-0.132, 0.081, 0.083, 0, 0.014 * s, 0.007],
      [-0.086, 0.094, 0.095, -0.001, -0.015 * s, 0.011],
      [-0.062, 0.08, 0.086, 0, -0.01 * s, 0.008, seam],
      [0.008, 0.081, 0.083],
      [0.04, 0.063, 0.067],
    ]);
    cut(forearm, lining, [
      [-0.31, 0.062, 0.065],
      [-0.272, 0.071, 0.074],
    ]);
    cut(forearm, ink, [
      [-0.302, 0.067, 0.07],
      [-0.285, 0.071, 0.074],
    ]);
    // Knit cuff, reinforced knuckles, fingers curled towards the palm.
    panel(
      forearm,
      orange,
      s * 0.043,
      -0.292,
      -0.054,
      0.028,
      0.031,
      0.016,
    ).rotation.y = -0.62 * s;
    cut(
      forearm,
      ink,
      [
        [-0.398, 0.042, 0.057, 0.012],
        [-0.37, 0.049, 0.063, 0.009],
        [-0.337, 0.048, 0.059, 0.007, 0, 0, twill],
        [-0.302, 0.044, 0.048],
      ],
      0.8,
    );
    panel(forearm, twill, s * 0.047, -0.36, 0.006, 0.009, 0.056, 0.065);
    panel(forearm, slate, s * 0.053, -0.375, 0.006, 0.007, 0.016, 0.053);
    const thumb = group(forearm, -s * 0.033, -0.358, 0.055);
    thumb.rotation.x = -0.53;
    cut(
      thumb,
      ink,
      [
        [-0.057, 0.012, 0.014],
        [-0.039, 0.024, 0.024],
        [0.025, 0.025, 0.025],
      ],
      1,
      7,
    );
    for (let i = 0; i < 4; i++) {
      const finger = group(forearm, 0, -0.387, 0.03 * i - 0.034);
      finger.rotation.z = -s * 0.27;
      finger.scale.y = [0.77, 0.96, 1, 0.89][i];
      cut(
        finger,
        ink,
        [
          [-0.071, 0.018, 0.011],
          [-0.049, 0.03, 0.014, 0, 0, 0, twill],
          [0.005, 0.036, 0.016],
        ],
        0.75,
        6,
      );
    }
    bake(forearm, "compact");
    return { s, thigh, calf, boot, arm, forearm };
  });

  const bot = group(scene);
  oval(bot, shell, 0, 0, 0, 0.188, 0.18, 0.198);
  function bezel(c: number, r: number, z: number, d: number) {
    return (tint(
      bot,
      new T.CylinderGeometry(r, r, d, 20),
      c,
      0,
      0,
      z,
    ).rotation.x = Math.PI / 2);
  }
  bezel(lining, 0.15, 0.13, 0.059);
  bezel(orange, 0.141, 0.16, 0.026);
  bezel(ink, 0.123, 0.181, 0.044);
  oval(bot, 0x144052, 0, 0, 0.202, 0.102, 0.102, 0.04);
  for (const s of [-1, 1]) {
    oval(bot, ink, s * 0.173, 0, 0, 0.025, 0.074, 0.071);
    oval(bot, orange, s * 0.19, 0, 0, 0.02, 0.041, 0.042);
  }
  const fin = group(bot, 0, 0.165, 0);
  fin.rotation.z = 0.56;
  panel(fin, orange, 0, 0.061, 0, 0.145, 0.132, 0.03);
  for (let i = -1; i <= 1; i++)
    panel(fin, shell, i * 0.033, 0.065, 0.016, 0.014, 0.08, 0.006);
  cut(bot, ink, [
    [-0.201, 0.077, 0.077],
    [-0.146, 0.116, 0.116],
  ]);
  cut(bot, gold, [
    [-0.21, 0.068, 0.068],
    [-0.196, 0.08, 0.08],
  ]);
  bake(bot, "compact");
  const lens = lit(0x86faff);
  for (const s of [-1, 1])
    part(
      bot,
      new T.CapsuleGeometry(0.013, 0.037, 3, 6),
      lens,
      s * 0.038,
      0.004,
      0.239,
    );
  part(
    bot,
    new T.ConeGeometry(0.048, 0.086, 12),
    lit(0xffdd95),
    0,
    -0.237,
    0,
  ).rotation.x = Math.PI;
  return { body, torso, head, pony, tails, bag, limbs, bot, fabric };
}
