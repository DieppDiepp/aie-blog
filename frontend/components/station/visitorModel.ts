import * as T from "three";
import { bake, group, lit, part } from "./parts";

// Cross-sections in local metres. The last two values shift and slope a fold.
type Ring = [
  y: number,
  width: number,
  depth: number,
  z?: number,
  slope?: number,
];
const shell = 0xfff1da,
  seam = 0xb39d83,
  lining = 0x796859,
  ink = 0x20212b,
  twill = 0x41414a,
  slate = 0x535360,
  hair = 0x181622,
  skin = 0xd68b5d,
  orange = 0xff6811,
  rust = 0xa8340a,
  gold = 0xffb140;

export function explorer(scene: T.Object3D) {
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
  function cut(p: T.Group, c: number, rings: Ring[], power = 1) {
    const verts: number[] = [],
      indices: number[] = [];
    const shape = (v: number) => Math.sign(v) * Math.abs(v) ** power;
    const n = 12;
    for (const [y, w, d, z = 0, slope = 0] of rings) {
      const start = verts.length / 3;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        const x = shape(Math.cos(a));
        verts.push(w * x, y + slope * x, z + d * shape(Math.sin(a)));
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
    return tint(p, geo, c);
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
      [0.038, 0.216, 0.143],
      [0.074, 0.213, 0.142],
      [0.095, 0.222, 0.15, 0, 0.013],
      [0.164, 0.196, 0.144, 0, -0.016],
      [0.205, 0.201, 0.137],
      [0.251, 0.192, 0.13, 0, 0.016],
      [0.41, 0.221, 0.145],
      [0.49, 0.242, 0.134],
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
      0.184 * s,
      0.339,
      -0.08,
      0.016,
      0.25,
      0.017,
    ).rotation.z = -s * 0.1;
  }
  // Woven sling passes under the folded hood, across both sides of the shell.
  for (const z of [-0.149, 0.147]) {
    panel(torso, ink, -0.051, 0.311, z, 0.053, 0.522, 0.026).rotation.z = 0.423;
    panel(
      torso,
      lining,
      -0.035,
      0.318,
      z - 0.014,
      0.006,
      0.52,
      0.004,
    ).rotation.z = 0.423;
  }
  panel(torso, ink, -0.167, 0.52, 0, 0.053, 0.068, 0.292).rotation.z = 0.28;
  panel(torso, orange, -0.102, 0.41, -0.167, 0.061, 0.023, 0.012).rotation.z =
    0.423;
  for (let i = -1; i <= 1; i++)
    panel(
      torso,
      ink,
      0.066 + i * 0.034,
      0.376,
      -0.149,
      0.021,
      0.073,
      0.013,
    ).rotation.z = 0.47;
  oval(torso, skin, 0, 0.615, 0, 0.085, 0.109, 0.09);
  cut(torso, lining, [
    [0.496, 0.082, 0.042, -0.116],
    [0.577, 0.154, 0.127, -0.037],
    [0.644, 0.152, 0.139, -0.035],
  ]);
  cut(torso, shell, [
    [0.446, 0.071, 0.043, -0.162],
    [0.49, 0.153, 0.08, -0.132, 0.016],
    [0.531, 0.185, 0.102, -0.115],
    [0.548, 0.17, 0.122, -0.085, -0.012],
    [0.601, 0.203, 0.175, -0.037, 0.011],
    [0.648, 0.181, 0.162, -0.035],
    [0.667, 0.153, 0.145, -0.035],
    [0.645, 0.134, 0.116, -0.035],
  ]);
  cut(torso, seam, [
    [0.544, 0.171, 0.122, -0.086, -0.012],
    [0.555, 0.179, 0.132, -0.084, -0.01],
  ]);
  bake(torso, "compact");

  const head = group(torso, 0, 0.61, 0.014);
  cut(head, skin, [
    [0.027, 0.047, 0.058, 0.059],
    [0.068, 0.094, 0.094, 0.034],
    [0.148, 0.125, 0.121, 0.012],
    [0.238, 0.123, 0.118],
    [0.267, 0.082, 0.089],
  ]);
  for (const s of [-1, 1]) {
    oval(head, skin, s * 0.121, 0.131, 0, 0.026, 0.043, 0.025);
    oval(head, ink, s * 0.051, 0.14, 0.122, 0.012, 0.017, 0.009);
    panel(head, hair, s * 0.054, 0.167, 0.119, 0.045, 0.009, 0.009).rotation.z =
      s * 0.045;
  }
  oval(head, skin, 0, 0.114, 0.132, 0.015, 0.017, 0.018);
  panel(head, lining, 0, 0.079, 0.128, 0.041, 0.007, 0.006);
  oval(head, hair, 0, 0.206, -0.023, 0.148, 0.148, 0.143);
  // Swept, uneven locks, with shorter wisps along the nape.
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4,
      front = Math.sin(a),
      layer = i % 2;
    const lock = tint(
      head,
      new T.ConeGeometry(0.044, 0.133, 6),
      i % 3 === 0 ? 0x302b34 : 0x221e2c,
      (0.121 - layer * 0.038) * Math.cos(a),
      0.185 + 0.105 * layer + 0.056 * front + 0.017 * Math.sin(3.7 * i),
      (0.119 - 0.035 * layer) * front - 0.014,
    );
    lock.rotation.set(
      0.21 + front * 0.54,
      0,
      layer ? -0.85 : 2.7 - 0.53 * Math.cos(a),
    );
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const x = 0.091 * Math.cos(a),
      z = 0.091 * Math.sin(a);
    oval(
      head,
      i % 2 ? 0x28232e : 0x211d29,
      x,
      0.295 + 0.016 * Math.sin(i),
      z - 0.021,
      0.058,
      0.041,
      0.055,
    ).rotation.z = 0.24;
  }
  oval(head, ink, -0.142, 0.135, 0, 0.022, 0.039, 0.035);
  panel(head, orange, -0.163, 0.134, 0, 0.009, 0.028, 0.013);
  bake(head, "compact");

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
      [-0.1, 0.117, 0.053],
      [-0.078, 0.148, 0.069],
      [0.087, 0.149, 0.073],
      [0.114, 0.113, 0.049],
    ],
    0.3,
  );
  panel(bag, rust, 0, 0.034, -0.074, 0.262, 0.021, 0.01);
  panel(bag, ink, 0, 0.037, -0.08, 0.255, 0.009, 0.006);
  panel(bag, gold, 0.025, 0.101, -0.062, 0.151, 0.009, 0.008);
  for (const s of [-1, 1]) {
    panel(bag, ink, s * 0.099, -0.013, -0.075, 0.019, 0.168, 0.009);
    panel(bag, lining, s * 0.099, -0.002, -0.081, 0.036, 0.043, 0.012);
    panel(bag, ink, s * 0.099, -0.002, -0.089, 0.022, 0.024, 0.006);
  }
  panel(bag, shell, 0, -0.045, -0.073, 0.079, 0.025, 0.009);
  bake(bag, "compact");

  const limbs = [-1, 1].map((s) => {
    const thigh = group(body, s * 0.105, 0, 0);
    cut(thigh, twill, [
      [-0.508, 0.05, 0.057],
      [-0.454, 0.092, 0.099],
      [-0.382, 0.089, 0.096, 0, s * 0.018],
      [-0.36, 0.102, 0.115, 0, -s * 0.02],
      [-0.269, 0.094, 0.109],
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
    bake(thigh, "compact");
    const calf = group(thigh, 0, -0.45, 0);
    cut(calf, twill, [
      [-0.389, 0.066, 0.076],
      [-0.326, 0.086, 0.086, 0, s * 0.01],
      [-0.292, 0.071, 0.08],
      [-0.246, 0.09, 0.088, 0, -s * 0.021],
      [-0.184, 0.08, 0.096, -0.018],
      [-0.091, 0.094, 0.11, -0.012],
      [-0.065, 0.08, 0.088],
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
        [-0.112, 0.091, 0.156, 0.057],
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
    bake(boot, "compact");

    const arm = group(torso, 0.241 * s, 0.487, 0);
    cut(arm, shell, [
      [-0.376, 0.064, 0.065],
      [-0.328, 0.09, 0.088],
      [-0.278, 0.076, 0.079, 0, 0.013 * s],
      [-0.244, 0.086, 0.09],
      [-0.154, 0.081, 0.089],
      [-0.07, 0.093, 0.098],
      [0.019, 0.089, 0.092],
      [0.069, 0.064, 0.069],
      [0.085, 0.031, 0.039],
    ]);
    panel(arm, ink, 0.087 * s, -0.079, 0, 0.016, 0.131, 0.088);
    panel(arm, orange, 0.097 * s, -0.054, 0, 0.009, 0.044, 0.08);
    cut(arm, seam, [
      [-0.192, 0.085, 0.092],
      [-0.181, 0.085, 0.092],
    ]);
    bake(arm, "compact");
    const forearm = group(arm, 0, -0.337, 0);
    cut(forearm, shell, [
      [-0.295, 0.061, 0.058],
      [-0.261, 0.078, 0.075],
      [-0.239, 0.068, 0.064, 0, s * 0.015],
      [-0.209, 0.084, 0.08, 0, -s * 0.017],
      [-0.121, 0.078, 0.081],
      [-0.067, 0.091, 0.095],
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
    oval(forearm, ink, 0, -0.368, 0.011, 0.057, 0.095, 0.063);
    oval(forearm, ink, -s * 0.037, -0.359, 0.058, 0.03, 0.052, 0.034);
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
  return { body, torso, head, bag, limbs, bot, fabric };
}
