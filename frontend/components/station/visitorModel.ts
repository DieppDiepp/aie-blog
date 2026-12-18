import * as T from "three";
import { sword } from "./sword";
import { coatMaterial } from "./coat";
import { hairstyle } from "./hairstyle";
import { portraitFace } from "./portrait-face";
import { eveningSkirt } from "./evening-skirt";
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
const shell = 0xf6f7ff,
  seam = 0xafbfe9,
  lining = 0x33305d,
  ink = 0x20212b,
  twill = 0x41414a,
  orange = 0xff6811,
  gold = 0xecc78e;

export function explorer(scene: T.Object3D) {
  const hair = 0xb0bce3,
    skin = 0xffcead;
  const mantle = 0x202853,
    piping = 0x82caff,
    accent = 0xfbd482;
  // Keep the colour breaks across seams without adding a draw call per trim.
  const { fabric, illuminate, bend, stride } = coatMaterial();

  // Pack four bytes only on batches that mix locks with jewellery or
  // animate the coat hem. Plain batches use the shader's zero default.
  function finishTrim(group: T.Group, hem = false) {
    group.traverse((node) => {
      if (!(node instanceof T.Mesh)) return;
      const geo: T.BufferGeometry = node.geometry;
      if (geo.hasAttribute("tailoring")) return;
      const flags = new Int8Array(geo.attributes.position.count * 4);
      if (hem) for (let i = 2; i < flags.length; i += 4) flags[i] = 3;
      geo.setAttribute("tailoring", new T.BufferAttribute(flags, 4));
    });
    bake(group, "painted");
  }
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
  // Midnight silk under pearl-white shoulders. The inset, filigree and
  // stones follow the curvature of the bodice, including the narrow waist.
  cut(
    torso,
    mantle,
    [
      [-0.05, 0.164, 0.109],
      [0.044, 0.219, 0.155, 0, 0, 0, 0x243a78],
      [0.087, 0.209, 0.152, 0, 0, 0, 0x1b265e],
      [0.152, 0.172, 0.132, 0, 0, 0, 0x141946],
      [0.221, 0.151, 0.113, 0, 0, 0, 0x141738],
      [0.282, 0.159, 0.119, 0, 0, 0, 0x161938],
      [0.366, 0.187, 0.142, 0.006, 0, 0, 0x161634],
      [0.425, 0.206, 0.148, 0.009, 0, 0, 0x1c1b39],
      [0.481, 0.211, 0.135, 0.003, 0, 0, 0x13142c],
      [0.534, 0.19, 0.118, 0, 0, 0, 0x1b1c37],
      [0.581, 0.105, 0.083],
    ],
    0.89,
    24,
  );
  cut(
    torso,
    shell,
    [
      [0.456, 0.209, 0.127, -0.005, 0, -0.065, seam],
      [0.512, 0.239, 0.122, 0, 0, -0.036],
      [0.552, 0.209, 0.117, 0, 0, -0.011],
      [0.577, 0.117, 0.102],
      [0.59, 0.085, 0.078, 0, 0, 0, 0xbbc9e4],
      [0.626, 0.068, 0.062],
      [0.638, 0.071, 0.065, 0, 0, 0, 0xdbe4ff],
    ],
    0.9,
    18,
  );
  cut(
    torso,
    skin,
    [
      [0.617, 0.058, 0.053],
      [0.67, 0.052, 0.052, 0, 0, 0, 0xebaa9e],
      [0.736, 0.071, 0.064],
    ],
    1,
    12,
  );
  cut(
    torso,
    0x1e1d3d,
    [
      [0.584, 0.003, 0.005, 0.094],
      [0.618, 0.009, 0.006, 0.069],
      [0.637, 0.004, 0.004, 0.062],
    ],
    1,
    6,
  );
  // A pearl collar with an alternating scalloped edge.
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.305;
    const bead = tint(
      torso,
      new T.SphereGeometry(0.015, 5, 3),
      i % 2 ? 0xe1e8ff : shell,
      0.087 * Math.sin(a),
      0.568 + 0.021 * Math.abs(Math.sin(a)),
      0.114 * Math.cos(a) + 0.015,
    );
    bead.scale.set(0.92, i % 2 ? 0.76 : 1.05, 0.74);
  }
  cut(
    torso,
    0x191433,
    [
      [0.494, 0.002, 0.004, 0.154],
      [0.545, 0.034, 0.017, 0.134],
      [0.561, 0.016, 0.01, 0.132],
    ],
    0.83,
    8,
  );
  // Folded satin in front of the stays, pale at the neck and sapphire at the waist.
  cut(
    torso,
    0xcddfff,
    [
      [0.092, 0.004, 0.004, 0.152, 0, 0, 0x4077f4],
      [0.147, 0.052, 0.015, 0.136, 0, 0, 0x385dd8],
      [0.228, 0.084, 0.024, 0.103, 0, 0, 0x4164d2],
      [0.303, 0.081, 0.027, 0.11, 0, 0, 0x899cf2],
      [0.374, 0.102, 0.024, 0.134, 0, 0, 0xd2cdf0],
      [0.44, 0.122, 0.028, 0.14, 0, 0, 0xffe4d9],
      [0.491, 0.105, 0.021, 0.133, 0, 0, 0xffe6de],
      [0.518, 0.078, 0.011, 0.131, 0, 0, 0xfff2e4],
      [0.538, 0.012, 0.009, 0.131],
    ],
    0.94,
    16,
  );
  function drop(y: number, z: number, h: number, r: number) {
    for (let i = 0; i < 2; i++) {
      const d = group(torso, 0, y, z + i * 0.008);
      const k = i ? 0.79 : 1;
      cut(
        d,
        i ? 0x557edc : 0xb47947,
        [
          [-h * k, 0.001, 0.002, 0, 0, 0, i ? 0x4276d2 : gold],
          [0, r * k, 0.009, 0, 0, 0, i ? 0x8fc7ff : 0xffdfa4],
          [h * k, 0.001, 0.002, 0, 0, 0, i ? 0xf5faff : 0xb47541],
        ],
        1,
        4,
      );
    }
  }
  drop(0.443, 0.167, 0.061, 0.036);
  drop(0.256, 0.14, 0.066, 0.031);
  drop(0.11, 0.168, 0.044, 0.034);
  // Two raised ribs in each gilt leaf catch light from opposite sides.
  for (const s of [-1, 1]) {
    for (const [y, z, rise, reach, dz] of [
      [0.338, 0.152, 0.119, 0.137, 0.018],
      [0.194, 0.127, 0.144, 0.116, -0.008],
      [0.103, 0.154, 0.064, 0.081, 0.028],
    ]) {
      const leaf = group(torso, 0, y, z);
      leaf.rotation.set(
        Math.atan2(-dz, rise),
        0,
        -s * Math.atan2(reach, rise),
        "ZXY",
      );
      const h = Math.hypot(reach, rise);
      cut(
        leaf,
        gold,
        [
          [-0.012, 0.001, 0.002],
          [0.32 * h, 0.016, 0.009, 0.009, 0, 0, 0xb18260],
          [0.66 * h, 0.024, 0.014, 0.014, 0, 0, 0xf8d598],
          [0.82 * h, 0.013, 0.009, 0.011, 0, 0, 0xffe8c1],
          [h, 0.001, 0.001, 0.005],
        ],
        0.87,
        6,
      );
      cut(
        leaf,
        0xffecbb,
        [
          [0.11 * h, 0.001, 0.002, 0.009],
          [0.61 * h, 0.004, 0.002, 0.028],
          [0.96 * h, 0.001, 0.002, 0.01],
        ],
        1,
        4,
      );
    }
    for (let i = 0; i < 18; i++) {
      const x = 0.069 + 0.093 * ((i * 0.618) % 1),
        y = 0.065 + 0.16 * (1 - i / 19) * (1 - x * 2.7);
      const z =
        (0.161 - 0.34 * (y - 0.057)) *
          Math.sqrt(1 - (x / (0.239 - 0.393 * y)) ** 2) +
        0.003;
      const size = i % 5 ? 0.0023 : 0.004;
      // Tiny inlaid stars only need the outward face. Use the saved
      // vertices for the curved silhouette of the crown.
      const star = tint(
        torso,
        new T.PlaneGeometry(size * 1.32, size * 1.93),
        i % 3 ? 0x9cc8ff : shell,
        s * x,
        y,
        z,
      );
      star.rotation.set(0, s * Math.asin(x / (0.239 - 0.393 * y)), 0.73);
    }
  }
  bake(torso, "painted");
  const tails = group(torso, 0, 0.09, -0.134);
  const skirt = group(torso, 0, 0.063, 0);
  part(skirt, eveningSkirt(), fabric, 0, 0, 0);
  bake(skirt, "painted");
  for (const s of [-1, 1]) {
    const fold = group(tails, 0.077 * s, 0, -0.018);
    fold.rotation.set(0.47, -0.42 * s, 0.365 * s);
    // The underside is darker than the satin facing. Corners fall at
    // different heights so the train splits cleanly behind the sword.
    cut(
      fold,
      mantle,
      [
        [-0.733, 0.003, 0.004, -0.183, 0, 0, 0xa0ebed],
        [-0.645, 0.073, 0.012, -0.155, 0.042 * s, 0, gold],
        [-0.631, 0.082, 0.014, -0.151, 0.042 * s, 0, piping],
        [-0.615, 0.085, 0.014, -0.147, 0.042 * s, 0, 0x23587a],
        [-0.45, 0.109, 0.023, -0.124, 0.015 * s, 0, 0x383c72],
        [-0.285, 0.126, 0.032, -0.125, 0, 0, 0x27325c],
        [-0.196, 0.125, 0.034, -0.101, 0.017 * s, 0, piping],
        [-0.182, 0.124, 0.032, -0.093, 0.017 * s, 0, shell],
        [-0.041, 0.092, 0.022, -0.056, 0, 0, 0xe0e6fb],
        [0, 0.075, 0.013, -0.02, 0, 0, shell],
      ],
      0.82,
      10,
    );
    const silk = group(tails, s * 0.102, 0, -0.016);
    silk.rotation.set(0.61, -0.54 * s, 0.57 * s);
    cut(
      silk,
      shell,
      [
        [-0.594, 0.003, 0.003, -0.126, 0, 0, gold],
        [-0.521, 0.038, 0.006, -0.119, 0.024 * s, 0, piping],
        [-0.5, 0.04, 0.007, -0.117, 0.022 * s, 0, gold],
        [-0.48, 0.04, 0.007, -0.113, 0.022 * s, 0, shell],
        [-0.362, 0.035, 0.009, -0.13, 0, 0, 0xdceefa],
        [-0.211, 0.041, 0.012, -0.096],
        [-0.038, 0.026, 0.009, -0.044, 0, 0, gold],
        [0, 0.022, 0.008],
      ],
      0.75,
      6,
    );
  }
  finishTrim(tails, true);

  const head = group(torso, 0, 0.639, 0.014);
  torso.scale.set(0.716, 0.984, 0.851);
  head.scale.set(1.157, 0.942, 1.032);
  oval(head, hair, 0, 0.206, -0.023, 0.143, 0.145, 0.14);
  part(head, hairstyle(), fabric, 0, 0, 0);
  for (const s of [-1, 1]) {
    // Enamel ear pendants are set behind the long strands.
    const ear = group(head, s * 0.117, 0.122, 0.015);
    ear.rotation.z = -s * 0.26;
    cut(
      ear,
      skin,
      [
        [-0.027, 0.014, 0.013],
        [-0.006, 0.023, 0.019],
        [0.017, 0.025, 0.023],
        [0.029, 0.019, 0.018],
        [0.033, 0.01, 0.012],
      ],
      1,
      10,
    );
    const hollow = group(ear, s * 0.021, 0, 0);
    cut(
      hollow,
      0xda897a,
      [
        [-0.012, 0.002, 0.004],
        [0.004, 0.004, 0.012],
        [0.022, 0.002, 0.007],
      ],
      1,
      8,
    );
    const stud = group(head, s * 0.129, 0.104, 0.022);
    cut(
      stud,
      gold,
      [
        [-0.071, 0.002, 0.002],
        [-0.044, 0.013, 0.013],
        [-0.015, 0.003, 0.003],
        [0.006, 0.009, 0.009],
      ],
      1,
      6,
    );
    cut(
      stud,
      piping,
      [
        [-0.065, 0.003, 0.003],
        [-0.044, 0.014, 0.014],
        [-0.029, 0.005, 0.005],
      ],
      1,
      6,
    );
  }
  finishTrim(head);
  const { face, express, gaze } = portraitFace("female");
  head.add(face);

  const pony = group(head, 0, 0.184, -0.114);
  part(pony, hairstyle(true), fabric, 0, 0, 0);
  finishTrim(pony);
  const sash = group(torso, 0, 0.108, -0.174);
  for (const s of [-1, 1]) {
    const bow = group(sash, s * 0.009, -0.009, -0.011);
    bow.rotation.set(-0.16, 0.18 * s, -s * 1.25);
    cut(
      bow,
      mantle,
      [
        [0, 0.034, 0.019],
        [0.062, 0.05, 0.027, -0.041],
        [0.142, 0.075, 0.032, -0.03, 0, 0, 0x315787],
        [0.171, 0.072, 0.022, -0.025, 0, 0, gold],
        [0.183, 0.064, 0.012, -0.02, 0, 0, shell],
      ],
      0.72,
      8,
    );
  }
  const pinBack = group(sash, 0, 0, -0.052);
  pinBack.rotation.z = Math.PI / 4;
  panel(pinBack, gold, 0, 0, 0, 0.078, 0.078, 0.031);
  panel(pinBack, piping, 0, 0, -0.019, 0.053, 0.053, 0.019);
  bake(sash, "painted");

  const limbs = [-1, 1].map((s) => {
    const thigh = group(body, s * 0.089, 0, 0);
    thigh.scale.x = 0.732;

    cut(
      thigh,
      0xe0e7fc,
      [
        [-0.506, 0.049, 0.068],
        [-0.458, 0.074, 0.074],
        [-0.37, 0.081, 0.08],
        [-0.26, 0.094, 0.091],
        [-0.112, 0.103, 0.118],
        [0.048, 0.09, 0.102],
      ],
      1,
      10,
    );
    bake(thigh, "painted");
    const calf = group(thigh, 0, -0.45, 0);
    calf.scale.set(0.83, 1, 1);
    cut(
      calf,
      0xe8edff,
      [
        [-0.444, 0.077, 0.083, 0, 0, 0, 0x252445],
        [-0.384, 0.078, 0.084, 0, 0, 0, 0x252445],
        [-0.376, 0.08, 0.088, 0, 0, 0, gold],
        [-0.364, 0.081, 0.087],
        [-0.311, 0.063, 0.069],
        [-0.242, 0.071, 0.08, -0.008],
        [-0.147, 0.086, 0.095, -0.012],
        [-0.096, 0.088, 0.095, -0.008],
        [-0.076, 0.095, 0.098, -0.003, s * 0.02, 0, ink],
        [-0.057, 0.095, 0.099, -0.002, s * 0.02, 0, 0xebbc79],
        [-0.049, 0.092, 0.098, 0, s * 0.02, 0, 0xc2ceec],
        [0.008, 0.082, 0.094, 0, 0, 0, 0xd7e0fa],
        [0.039, 0.061, 0.071, 0, 0, 0, 0xd7e0fa],
      ],
      1,
      10,
    );
    panel(
      calf,
      0xb58d57,
      s * 0.079,
      -0.225,
      0,
      0.009,
      0.278,
      0.012,
    ).rotation.z = -s * 0.06;
    panel(
      calf,
      gold,
      s * 0.082,
      -0.105,
      0.015,
      0.012,
      0.032,
      0.032,
    ).rotation.x = 0.785;
    // Taper the boot leather alone. Scaling the joint would also distort
    // the sole when it pivots on the ankle during push-off.
    for (const piece of calf.children) piece.scale.z *= 0.754;
    bake(calf, "painted");
    const boot = group(calf, 0, -0.45, 0);
    boot.scale.set(0.8, 1, 1);
    cut(
      boot,
      ink,
      [
        [-0.105, 0.091, 0.156, 0.057],
        [-0.076, 0.094, 0.164, 0.057],
        [-0.054, 0.094, 0.159, 0.057],
      ],
      0.86,
    );
    cut(
      boot,
      0x242444,
      [
        [-0.075, 0.093, 0.162, 0.057],
        [-0.051, 0.094, 0.161, 0.057],
        [-0.011, 0.09, 0.13, 0.042],
        [0.031, 0.1, 0.101, 0.006],
        [0.069, 0.104, 0.086, 0, 0, 0, 0x292545],
        [0.074, 0.104, 0.086, 0, 0, 0, gold],
      ],
      0.89,
    );
    const shoe = group(boot, 0, 0.006, 0.135);
    shoe.rotation.x = -0.64;
    for (const dir of [-1, 1]) {
      const petal = group(shoe, 0, 0, 0);
      petal.rotation.z = dir * 0.88;
      cut(
        petal,
        gold,
        [
          [0, 0.004, 0.005],
          [0.047, 0.014, 0.007],
          [0.078, 0.001, 0.002],
        ],
        0.83,
        5,
      );
    }
    panel(shoe, piping, 0, 0, 0.006, 0.032, 0.032, 0.012).rotation.z = 0.785;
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
      accent,
      0.094 * s,
      -0.029,
      0.029,
      0.009,
      0.019,
      0.062,
    ).rotation.x = 0.15;
    bake(boot, "painted");

    const arm = group(torso, 0.233 * s, 0.486, 0);
    arm.scale.set(0.676, 1, 0.694);
    cut(arm, shell, [
      [-0.368, 0.055, 0.063],
      [-0.274, 0.069, 0.072, 0, 0, 0, 0xbfc6e5],
      [-0.23, 0.072, 0.074],
      [-0.211, 0.085, 0.086, 0, 0.011 * s, 0, 0xbd895e],
      [-0.189, 0.09, 0.09, 0, 0.011 * s, 0, 0xf2d2a1],
      [-0.168, 0.09, 0.092, 0, 0.017 * s, 0, 0x9a735e],
      [-0.146, 0.106, 0.107, 0, 0.012 * s, 0, 0xffdfb0],
      [-0.113, 0.097, 0.097, 0, 0.023 * s, 0, 0xb98767],
      [-0.105, 0.095, 0.097, 0, 0.023 * s, 0, 0xf6d6a5],
    ]);
    cut(
      arm,
      shell,
      [
        [-0.137, 0.092, 0.092, 0, 0.024 * s, 0, 0x9a704e],
        [-0.096, 0.123, 0.121, 0, 0.013 * s, 0, 0xfbe1b6],
        [-0.081, 0.129, 0.124, 0, 0.01 * s, 0, 0x9b795c],
        [-0.073, 0.133, 0.125, 0, 0.009 * s, 0, 0xc6cfee],
        [-0.047, 0.126, 0.123, 0, 0.004 * s, 0, 0xf6f7ff],
        [-0.001, 0.099, 0.103],
        [0.039, 0.093, 0.092],
        [0.063, 0.074, 0.071],
        [0.075, 0.037, 0.042],
      ],
      0.93,
      14,
    );
    bake(arm, "painted");
    const forearm = group(arm, 0, -0.337, 0);
    cut(forearm, shell, [
      [-0.3, 0.055, 0.056],
      [-0.273, 0.052, 0.056, 0, 0, 0, seam],
      [-0.235, 0.054, 0.057],
      [-0.13, 0.068, 0.07],
      [-0.084, 0.074, 0.076],
      [-0.03, 0.069, 0.073],
      [0.014, 0.062, 0.063],
      [0.039, 0.045, 0.047],
    ]);
    cut(
      forearm,
      gold,
      [
        [-0.312, 0.064, 0.066],
        [-0.299, 0.071, 0.071, 0, 0, 0, 0xfde2b2],
        [-0.283, 0.072, 0.075],
      ],
      1,
      10,
    );
    // Pearl gloves, with fingers curled towards the palm.
    panel(
      forearm,
      gold,
      s * 0.043,
      -0.292,
      -0.054,
      0.028,
      0.031,
      0.016,
    ).rotation.y = -0.62 * s;
    cut(
      forearm,
      shell,
      [
        [-0.398, 0.042, 0.057, 0.012],
        [-0.37, 0.049, 0.063, 0.009],
        [-0.337, 0.048, 0.059, 0.007, 0, 0, seam],
        [-0.302, 0.044, 0.048],
      ],
      0.8,
    );
    panel(forearm, seam, s * 0.047, -0.36, 0.006, 0.009, 0.056, 0.065);
    panel(forearm, gold, s * 0.053, -0.375, 0.006, 0.007, 0.016, 0.053);
    const thumb = group(forearm, -s * 0.033, -0.358, 0.055);
    thumb.rotation.x = -0.53;
    cut(
      thumb,
      shell,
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
        shell,
        [
          [-0.071, 0.018, 0.011],
          [-0.049, 0.03, 0.014, 0, 0, 0, seam],
          [0.005, 0.036, 0.016],
        ],
        0.75,
        6,
      );
    }
    bake(forearm, "painted");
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
  bake(bot, "painted");
  const lens = lit(0x86faff);
  const lights = [-1, 1].map((s) =>
    part(
      bot,
      new T.CapsuleGeometry(0.013, 0.037, 3, 6),
      lens,
      s * 0.038,
      0.004,
      0.239,
    ),
  );
  part(
    bot,
    new T.ConeGeometry(0.048, 0.086, 12),
    lit(0xffdd95),
    0,
    -0.237,
    0,
  ).rotation.x = Math.PI;
  return {
    body,
    blade: sword(body),
    torso,
    head,
    pony,
    tails,
    sash,
    limbs,
    bot,
    lights,
    fabric,
    face,
    gaze,
    bend,
    stride,
    skirt,
    express,
    illuminate,
  };
}
