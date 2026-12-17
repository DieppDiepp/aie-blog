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
const shell = 0xfffaf3,
  seam = 0xb1c2dd,
  lining = 0x33305d,
  ink = 0x20212b,
  twill = 0x41414a,
  orange = 0xff6811,
  gold = 0xf0bb67;

export function explorer(scene: T.Object3D) {
  const hair = 0xd9a768,
    skin = 0xffcead;
  const mantle = 0x202853,
    piping = 0x71e2e3,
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
      [0.102, 0.201, 0.151, 0, 0.019, -0.014],
      [0.119, 0.207, 0.139, 0, 0.014, -0.025, seam],
      [0.164, 0.181, 0.144, 0, -0.016],
      [0.205, 0.171, 0.137, 0, -0.014, 0.022],
      [0.251, 0.174, 0.13, 0, 0.016],
      [0.41, 0.227, 0.145],
      [0.49, 0.242, 0.134, 0, 0, 0.009, seam],
      [0.545, 0.21, 0.107],
      [0.589, 0.105, 0.103],
    ],
    0.78,
  );
  // A fitted waist, crossed ribbons and a small enamel star.
  cut(
    torso,
    mantle,
    [
      [0.031, 0.224, 0.156, 0, 0, 0.015, gold],
      [0.048, 0.224, 0.16, 0, 0, 0.012],
      [0.114, 0.214, 0.157, 0, 0, 0.013],
      [0.195, 0.181, 0.145, 0, 0, 0.01],
      [0.234, 0.184, 0.144, 0, 0, -0.048],
      [0.241, 0.185, 0.145, 0, 0, -0.048, gold],
      [0.247, 0.184, 0.144, 0, 0, -0.048, shell],
    ],
    0.8,
    20,
  );
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const stitch = group(torso, 0, 0.12 + i * 0.037, 0.163 - 0.004 * i);
      stitch.rotation.z = s * 0.338;
      panel(stitch, i === 2 ? gold : seam, 0, 0, 0, 0.114, 0.006, 0.005);
      panel(
        torso,
        gold,
        0.058 * s,
        0.122 + 0.037 * i,
        0.155 - 0.005 * i,
        0.014,
        0.014,
        0.01,
      ).rotation.z = 0.785;
    }
    const dart = group(torso, s * 0.102, 0.288, 0.132);
    dart.rotation.z = -s * 0.225;
    cut(
      dart,
      mantle,
      [
        [-0.057, 0.008, 0.006],
        [0.003, 0.026, 0.009],
        [0.127, 0.005, 0.008],
      ],
      0.8,
      6,
    );
    panel(
      dart,
      gold,
      -s * 0.013,
      0.047,
      0.006,
      0.005,
      0.147,
      0.007,
    ).rotation.z = 0.024 * s;
  }
  for (const i of [-1, 1]) {
    const band = group(torso, 0, 0.081, i * 0.168);
    band.rotation.z = 0.785;
    panel(band, gold, 0, 0, 0, 0.064, 0.064, 0.012);
    panel(band, mantle, 0, 0, i * 0.008, 0.051, 0.051, 0.01);
    panel(band, piping, 0, 0, i * 0.014, 0.029, 0.029, 0.008);
  }
  cut(
    torso,
    skin,
    [
      [0.56, 0.077, 0.069],
      [0.609, 0.061, 0.056],
      [0.638, 0.056, 0.055, 0, 0, 0, 0xffc1a4],
      [0.668, 0.057, 0.057, 0, 0, 0, 0xe49882],
      [0.733, 0.075, 0.062, 0, 0, 0, 0xce826a],
    ],
    1,
    14,
  );
  cut(
    torso,
    mantle,
    [
      [0.568, 0.111, 0.097],
      [0.587, 0.093, 0.084, 0, 0, 0.016, gold],
      [0.598, 0.09, 0.082],
      [0.613, 0.089, 0.081],
      [0.619, 0.09, 0.082, 0, 0, 0, gold],
    ],
    1,
    16,
  );
  cut(
    torso,
    0x1b7185,
    [
      [0.538, 0.002, 0.004, 0.128],
      [0.572, 0.02, 0.012, 0.106],
      [0.586, 0.005, 0.006, 0.098],
    ],
    1,
    6,
  );
  for (const s of [-1, 1]) {
    const chain = group(torso, 0.022 * s, 0.565, 0.124);
    chain.rotation.z = -s * 0.69;
    panel(chain, gold, 0, 0, 0, 0.006, 0.078, 0.005);
  }
  // Follow the curve of each shoulder from the clasp to the collar.
  // The reverse fold goes over the shoulder so the edge is never floating.
  for (const side of [-1, 1]) {
    const path = [
      [0, 0.425, 0.165],
      [0.061, 0.452, 0.167],
      [0.126, 0.485, 0.171],
      [0.171, 0.504, 0.168],
      [0.209, 0.506, 0.143],
      [0.219, 0.504, 0.014],
      [0.203, 0.487, -0.086],
      [0.14, 0.468, -0.135],
      [0.092, 0.47, -0.145],
    ];
    const coords: number[] = [],
      faces: number[] = [],
      dye: number[] = [];
    const lines = [
      [0, ink],
      [0.003, gold],
      [0.009, gold],
      [0.011, mantle],
      [0.047, mantle],
      [0.05, piping],
      [0.054, piping],
      [0.056, mantle],
      [0.068, mantle],
      [0.093, mantle],
    ];
    for (let i = 0; i < path.length; i++) {
      const [x, y, z] = path[i];
      for (let j = 0; j < lines.length; j++) {
        const [height, color] = lines[j];
        const fold = height > 0.068 ? 0.66 : 1;
        coords.push(side * x * fold, y + Math.min(0.068, height), z * fold);
        const c = new T.Color(color);
        dye.push(c.r * 65535, c.g * 65535, c.b * 65535);
        if (!i || !j) continue;
        const a = coords.length / 3 - 1,
          b = a - lines.length;
        if (side > 0) faces.push(b - 1, a - 1, b, b, a - 1, a);
        else faces.push(b - 1, b, a - 1, b, a, a - 1);
      }
    }
    const panel = new T.BufferGeometry();
    panel.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
    panel.setAttribute(
      "color",
      new T.BufferAttribute(new Uint16Array(dye), 3, true),
    );
    panel.setAttribute(
      "uv",
      new T.BufferAttribute(new Float32Array((coords.length / 3) * 2), 2),
    );
    panel.setIndex(faces);
    panel.computeVertexNormals();
    part(torso, panel, fabric, 0, 0, 0);
  }
  const clasp = group(torso, 0, 0.451, 0.17);
  clasp.rotation.z = Math.PI / 4;
  panel(clasp, gold, 0, 0, 0, 0.063, 0.063, 0.02);
  panel(clasp, mantle, 0, 0, 0.012, 0.047, 0.047, 0.01);
  panel(clasp, piping, 0, 0, 0.02, 0.022, 0.022, 0.009);
  // Brass leaves radiate from the central stone.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const wing = group(
        torso,
        s * (0.041 + i * 0.014),
        0.461 + i * 0.013,
        0.177 - i * 0.002,
      );
      wing.rotation.z = -s * (0.93 + 0.16 * i);
      cut(
        wing,
        i === 1 ? 0xb48043 : 0xffd382,
        [
          [-0.025, 0.002, 0.003],
          [0.001, 0.007, 0.004],
          [0.032, 0.0005, 0.001],
        ],
        1,
        4,
      );
    }
  }
  const jewel = group(torso, 0, 0.451, 0.194);
  cut(
    jewel,
    0x187488,
    [
      [-0.028, 0.001, 0.002],
      [-0.002, 0.018, 0.009],
      [0.024, 0.002, 0.002, 0, 0, 0, 0x85ecfa],
    ],
    1,
    6,
  );
  panel(jewel, shell, -0.004, 0.004, 0.009, 0.004, 0.008, 0.001).rotation.z =
    -0.37;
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
  torso.scale.set(0.787, 0.97, 0.926);
  head.scale.set(1.147, 0.963, 1.003);
  oval(head, hair, 0, 0.206, -0.023, 0.148, 0.148, 0.143);
  part(head, hairstyle(), fabric, 0, 0, 0);
  // The brass comb sweeps above one temple, with tapered porcelain leaves.
  for (const s of [-1, 1]) {
    const pin = group(head, s * 0.14, 0.223, 0.079);
    pin.rotation.set(-0.21, s * 0.66, -0.07 * s);
    for (let j = 0; j < 4; j++) {
      const leaf = group(pin, 0, 0, 0.014 + j * 0.002);
      leaf.rotation.z = s * (j * 0.49 - 0.96);
      const l = (s === 1 ? 0.113 : 0.078) * (1 - j * 0.151);
      cut(
        leaf,
        j === 2 ? piping : shell,
        [
          [0, 0.004, 0.004],
          [l * 0.38, 0.014, 0.009],
          [l * 0.69, 0.011, 0.007],
          [l, 0.0008, 0.001, 0, 0, 0, gold],
        ],
        0.75,
        6,
      );
      panel(leaf, gold, 0, l * 0.4, 0.008, 0.003, l * 0.62, 0.003);
    }
    // Anchor the spray through the side lock. A faceted bezel catches
    // the rim light instead of leaving a flat floating square.
    const stone = group(pin, 0, 0, 0.031);
    stone.rotation.z = 0.785;
    panel(stone, mantle, 0, 0, -0.03, 0.031, 0.031, 0.069);
    const bezel = group(stone);
    bezel.rotation.x = Math.PI * 0.5;
    cut(
      bezel,
      gold,
      [
        [-0.007, 0.029, 0.029],
        [0.003, 0.029, 0.029],
        [0.007, 0.026, 0.026, 0, 0, 0, accent],
        [0.008, 0.024, 0.024, 0, 0, 0, mantle],
        [0.009, 0.019, 0.019, 0, 0, 0, mantle],
        [0.01, 0.016, 0.016, 0, 0, 0, 0x217fa6],
        [0.016, 0.009, 0.009, 0, 0, 0, piping],
        [0.017, 0.003, 0.003, 0, 0, 0, shell],
      ],
      0.73,
      8,
    );
    panel(stone, shell, -0.007, 0.006, 0.016, 0.004, 0.004, 0.002);
  }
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

  const pony = group(head, 0, 0.232, -0.161);
  cut(
    pony,
    mantle,
    [
      [-0.069, 0.031, 0.033],
      [-0.011, 0.071, 0.066],
      [0.048, 0.059, 0.057],
      [0.069, 0.032, 0.03],
    ],
    1,
    6,
  );
  part(pony, hairstyle(true), fabric, 0, 0, 0);
  for (const s of [-1, 1]) {
    const loop = group(pony, s * 0.037, 0.009, -0.055);
    loop.rotation.set(-0.27, 0.21 * s, -s * 1.144);
    cut(
      loop,
      mantle,
      [
        [0, 0.021, 0.016],
        [0.073, 0.048, 0.022, -0.016],
        [0.117, 0.043, 0.015, -0.023, 0, 0, 0x24627c],
        [0.134, 0.04, 0.01, -0.02, 0, 0, gold],
        [0.151, 0.015, 0.006, -0.02],
      ],
      0.69,
      8,
    );
  }
  // A four-point star at the ribbon knot stays legible from behind.
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    const needle = group(pony, 0, 0.017, -0.093);
    needle.rotation.z = a;
    cut(
      needle,
      shell,
      [
        [0, 0.014, 0.005],
        [0.027, 0.019, 0.006],
        [0.078, 0.001, 0.002, 0, 0, 0, gold],
      ],
      0.8,
      4,
    );
  }
  const gem = group(pony, 0, 0.017, -0.104);
  gem.rotation.z = 0.785;
  panel(gem, gold, 0, 0, 0, 0.054, 0.054, 0.01);
  panel(gem, piping, 0, 0, -0.008, 0.035, 0.035, 0.012);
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
    const thigh = group(body, s * 0.096, 0, 0);
    thigh.scale.x = 0.84;

    cut(
      thigh,
      0x39395b,
      [
        [-0.506, 0.049, 0.068],
        [-0.458, 0.081, 0.091],
        [-0.37, 0.082, 0.09],
        [-0.26, 0.094, 0.101],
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
      0x222546,
      [
        [-0.444, 0.077, 0.083],
        [-0.384, 0.078, 0.084],
        [-0.376, 0.08, 0.088, 0, 0, 0, gold],
        [-0.364, 0.081, 0.087],
        [-0.311, 0.071, 0.08],
        [-0.242, 0.076, 0.084, -0.008],
        [-0.147, 0.086, 0.095, -0.012],
        [-0.096, 0.088, 0.095, -0.008],
        [-0.076, 0.095, 0.098, -0.003, s * 0.02, 0, ink],
        [-0.057, 0.095, 0.099, -0.002, s * 0.02, 0, 0xebbc79],
        [-0.049, 0.092, 0.098, 0, s * 0.02, 0, 0x263654],
        [0.008, 0.082, 0.094, 0, 0, 0, 0x253455],
        [0.039, 0.061, 0.071, 0, 0, 0, 0x283754],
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
    for (const piece of calf.children) piece.scale.z *= 0.83;
    bake(calf, "painted");
    const boot = group(calf, 0, -0.45, 0);
    boot.scale.set(0.96, 1, 1);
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
      0x242444,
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
    panel(boot, accent, 0, 0.011, -0.095, 0.039, 0.082, 0.023);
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
      accent,
      0.094 * s,
      -0.029,
      0.029,
      0.009,
      0.019,
      0.062,
    ).rotation.x = 0.15;
    bake(boot, "painted");

    const arm = group(torso, 0.241 * s, 0.487, 0);
    arm.scale.set(0.75, 1, 0.79);
    const cuff = 0x182f50;
    cut(arm, mantle, [
      [-0.376, 0.064, 0.065],
      [-0.329, 0.09, 0.095, -0.008, 0, 0, cuff],
      [-0.3, 0.09, 0.095, -0.008, 0.021 * s, 0.011],
      [-0.276, 0.082, 0.086, -0.002, 0.016 * s, 0.018, cuff],
      [-0.24, 0.09, 0.092, -0.003, -0.011 * s, 0.011],
      [-0.209, 0.082, 0.088, 0, -0.019 * s, 0.011],
      [-0.164, 0.084, 0.088],
      [-0.07, 0.093, 0.098],
      [0.019, 0.089, 0.092],
      [0.069, 0.064, 0.069],
      [0.085, 0.031, 0.039],
    ]);
    cut(
      arm,
      0xe2edf9,
      [
        [-0.104, 0.099, 0.105, 0, -s * 0.019, 0, 0xdaa552],
        [-0.093, 0.101, 0.107, 0, -s * 0.019, 0, 0xffde89],
        [-0.086, 0.102, 0.108, 0, -s * 0.018],
        [-0.072, 0.102, 0.108, 0, -s * 0.018],
        [-0.065, 0.102, 0.108, 0, -s * 0.018, 0, 0xaccee1],
        [-0.056, 0.102, 0.108, 0, -s * 0.018],
        [0.021, 0.095, 0.101, 0, -s * 0.007],
        [0.073, 0.072, 0.072],
        [0.087, 0.024, 0.041, 0, 0, 0, 0xb4d7e6],
      ],
      1,
      10,
    );
    panel(arm, 0xe8bd6b, 0.104 * s, -0.032, 0, 0.009, 0.044, 0.044).rotation.x =
      0.785;
    cut(arm, gold, [
      [-0.192, 0.085, 0.092],
      [-0.181, 0.085, 0.092],
    ]);
    bake(arm, "painted");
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
    panel(forearm, mantle, s * 0.053, -0.375, 0.006, 0.007, 0.016, 0.053);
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
