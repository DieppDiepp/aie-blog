import * as T from "three";
import { surveyGuide } from "./survey-guide";
import { stitchBands } from "./stitch-bands";
import { surfaceNormals } from "./float-xyz";
import { finger as digitProfile, thumb as thumbProfile } from "./hand-profile";
import { coatMaterial } from "./coat";
import { ballDepth, heelDepth, heelPad, heelRim, legSegment, standingHip } from "./gait";
import { coronet } from "./coronet";
import { hairstyle } from "./hairstyle";
import { portraitFace } from "./portrait-face";
import { eveningSkirt } from "./evening-skirt";
import { bake, group, part } from "./parts";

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
  gold = 0xe6c798;

// Keep the sleeve cap and hand at their authored size. Only the fabric
// below the gold band and the position of the elbow change with reach.
const upperArm = 0.329;

// Rest silhouette in the same frame as the two leg hinges. Split the
// standing shoulder-to-ankle line at the lower edge of the bodice, not
// at the hidden thigh socket. Shoes and the high collar are excluded.
const hipSeam = -0.05,
  shoulderLine = 0.552,
  backScale =
    (standingHip - ballDepth) / (1.5 * (shoulderLine - hipSeam) - hipSeam);

export function explorer(
  scene: T.Object3D,
  wake?: () => void,
  mode: "walk" | "stand" = "walk",
) {
  const hair = 0xb0bce3,
    skin = 0xffeae6;
  const mantle = 0x202853,
    piping = 0x82caff;
  // Keep the colour breaks across seams without adding a draw call per trim.
  const { fabric, illuminate, bend, stride, flow, hands, fingers, pianoPads } =
    coatMaterial(wake);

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
  // The final signed byte selects a rigid finish. Animated parts use
  // that byte for their strand or finger weights instead.
  function finish(
    mesh: T.Mesh,
    kind: 94 | 95 | 96 | 100 | 104 | 105 | 106 | 112,
  ) {
    const g = mesh.geometry;
    const flags = new T.BufferAttribute(
      new Int8Array(g.attributes.position.count * 4),
      4,
    );
    for (let i = 0; i < flags.count; i++) flags.setW(i, kind);
    g.setAttribute("tailoring", flags);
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
    rings = 8,
  ) {
    const m = tint(p, new T.SphereGeometry(1, 12, rings), c, x, y, z);
    m.scale.set(w, h, d);
    return m;
  }
  // Sleeves, boots and trim reuse the same few cross-sections. Compute
  // the signed powers once per profile, then write each ring in place.
  const profiles = new Map<string, Float64Array>();
  function cut(
    p: T.Group,
    c: number,
    rings: Ring[],
    power = 1,
    n = 12,
    fit?: (points: T.BufferAttribute) => void,
  ) {
    const key = n + "/" + power;
    let section = profiles.get(key);
    if (!section) {
      section = new Float64Array(n * 2);
      const shape = (v: number) => Math.sign(v) * Math.abs(v) ** power;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        section[2 * i] = shape(Math.cos(a));
        section[2 * i + 1] = shape(Math.sin(a));
      }
      profiles.set(key, section);
    }
    const count = rings.length * n;
    const verts = new Float32Array(count * 3);
    // Two triangles per span and two fans of n - 2 triangles at the ends.
    const indices = new Uint16Array(6 * (count - 2));
    let cursor = 0,
      start = 0;
    for (const [y, w, d, z = 0, slope = 0, dip = 0] of rings) {
      for (let i = 0; i < n; i++) {
        const x = section[2 * i],
          j = start + i;
        verts[3 * j] = w * x;
        verts[3 * j + 1] = y + slope * x - dip * (1 - x * x);
        verts[3 * j + 2] = z + d * section[2 * i + 1];
        if (!start) continue;
        const k = start + ((i + 1) % n);
        indices[cursor++] = j - n;
        indices[cursor++] = j;
        indices[cursor++] = k;
        indices[cursor++] = j - n;
        indices[cursor++] = k;
        indices[cursor++] = k - n;
      }
      start += n;
    }
    const end = count - n;
    for (let i = 1; i < n - 1; i++) {
      indices[cursor++] = 0;
      indices[cursor++] = i;
      indices[cursor++] = i + 1;
      indices[cursor++] = end;
      indices[cursor++] = end + i + 1;
      indices[cursor++] = end + i;
    }
    const geo = new T.BufferGeometry();
    const points = new T.BufferAttribute(verts, 3);
    fit?.(points);
    geo.setAttribute("position", points);
    geo.setIndex(new T.BufferAttribute(indices, 1));
    surfaceNormals(geo);
    stitchBands(indices, n, rings.length - 1);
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
  // Keep the player's stride and collision envelope unchanged.
  body.scale.y = 0.934;
  // Midnight silk under pearl-white shoulders. The inset, filigree and
  // stones follow the curvature of the bodice, including the narrow waist.
  const bodice = cut(
    torso,
    mantle,
    [
      [hipSeam, 0.164, 0.109, 0, 0, 0, 0x191734],
      [0.044, 0.226, 0.161, -0.005, 0, 0, 0x191734],
      [0.087, 0.219, 0.155, -0.004, 0, 0, 0x191734],
      [0.132, 0.192, 0.14, -0.004, 0, 0, 0x151937],
      [0.175, 0.161, 0.121, -0.003, 0, 0, 0x141946],
      [0.222, 0.144, 0.109, 0, 0, 0, 0x141738],
      [0.252, 0.143, 0.108, 0, 0, 0, 0x171a39],
      [0.29, 0.151, 0.114, 0.002, 0, 0, 0x161938],
      [0.333, 0.17, 0.126, 0.006, 0, 0, 0x121537],
      [0.368, 0.187, 0.136, 0.011, 0, 0, 0x101330],
      [0.399, 0.201, 0.142, 0.013, 0, 0, 0x161634],
      [0.428, 0.205, 0.144, 0.014, 0, 0, 0x1c1b39],
      [0.454, 0.206, 0.143, 0.013, 0, 0, 0x191932],
      [0.486, 0.202, 0.137, 0.009, 0, 0, 0x13142c],
      [0.534, 0.176, 0.114, 0, 0, 0, 0x1b1c37],
      [0.566, 0.093, 0.078],
    ],
    0.89,
    24,
  );
  finish(bodice, 96);
  const collar = cut(
    torso,
    shell,
    [
      [0.456, 0.203, 0.127, -0.005, 0, -0.065, seam],
      [0.509, 0.224, 0.122, 0, 0, -0.039],
      // Drop only the outside of the collar into the sleeve.
      [shoulderLine - 0.011, 0.198, 0.117, 0, 0, -0.022],
      [0.577, 0.109, 0.102],
      [0.59, 0.085, 0.078, 0, 0, 0, 0xbbc9e4],
      [0.606, 0.068, 0.062],
      [0.626, 0.074, 0.065, 0, 0, 0, 0xdbe4ff],
    ],
    0.9,
    18,
  );
  finish(collar, 106);
  cut(
    torso,
    skin,
    [
      [0.602, 0.058, 0.053],
      [0.636, 0.052, 0.052, 0, 0, 0, 0xebaa9e],
      [0.701, 0.071, 0.064],
    ],
    1,
    12,
  );
  const collarStone = cut(
    torso,
    0x1e1d3d,
    [
      [0.584, 0.003, 0.005, 0.094],
      [0.608, 0.014, 0.006, 0.069],
      [0.625, 0.004, 0.004, 0.062],
    ],
    1,
    6,
  );
  finish(collarStone, 104);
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
    finish(bead, 105);
    bead.scale.set(0.92, i % 2 ? 0.76 : 1.05, 0.74);
  }
  const brooch = cut(
    torso,
    0x191433,
    [
      [0.494, 0.002, 0.004, 0.165],
      [0.545, 0.034, 0.017, 0.134],
      [0.561, 0.016, 0.01, 0.132],
    ],
    0.83,
    8,
  );
  finish(brooch, 104);
  // Folded satin in front of the stays, pale at the neck and sapphire at the waist.
  cut(
    torso,
    0xcddfff,
    [
      [0.092, 0.004, 0.004, 0.152, 0, 0, 0x4077f4],
      [0.147, 0.052, 0.015, 0.136, 0, 0, 0x385dd8],
      [0.228, 0.069, 0.022, 0.099, 0, 0, 0x4164d2],
      [0.29, 0.067, 0.024, 0.104, 0, 0, 0x788fe2],
      [0.337, 0.072, 0.026, 0.122, 0, 0, 0xb1beeb],
      [0.37, 0.092, 0.025, 0.133, 0, 0, 0xe5d7ea],
      [0.399, 0.116, 0.026, 0.141, 0, 0, 0xffe4da],
      [0.428, 0.128, 0.028, 0.143, 0, 0, 0xffe6de],
      [0.454, 0.13, 0.026, 0.143, 0, 0, 0xffe6de],
      [0.483, 0.122, 0.022, 0.138, 0, 0, 0xffe6de],
      [0.509, 0.09, 0.017, 0.134, 0, -0.002, 0xfff2e4],
      [0.538, 0.012, 0.009, 0.131],
    ],
    0.94,
    16,
  );
  function drop(
    y: number,
    z: number,
    h: number,
    r: number,
    lower: number,
    upper: number,
  ) {
    for (let i = 0; i < 2; i++) {
      const d = group(torso, 0, y, z + i * 0.008);
      const k = i ? 0.79 : 1;
      cut(
        d,
        i ? 0xdcf3ff : 0xb47947,
        [
          [-h * k, 0.001, 0.002, lower * k, 0, 0, i ? 0x93a1d4 : gold],
          [0, r * k, 0.009, 0, 0, 0, i ? 0xdceaff : 0xffdfa4],
          [h * k, 0.001, 0.002, upper * k, 0, 0, i ? 0xf5faff : 0xb47541],
        ],
        1,
        4,
      );
    }
  }
  drop(0.431, 0.177, 0.061, 0.032, -0.013, -0.014);
  drop(0.256, 0.127, 0.058, 0.031, 0.01, 0.018);
  drop(0.11, 0.158, 0.044, 0.034, 0.012, -0.006);
  // Two raised ribs in each gilt leaf catch light from opposite sides.
  for (const s of [-1, 1]) {
    for (const [y, z, rise, reach, dz, arch] of [
      [0.339, 0.145, 0.121, 0.145, -0.02, 0.018],
      [0.194, 0.126, 0.144, 0.116, -0.017, -0.011],
      [0.103, 0.154, 0.064, 0.081, -0.032, -0.006],
    ]) {
      const leaf = group(torso, 0, y, z);
      leaf.rotation.set(
        Math.atan2(dz, Math.hypot(rise, reach)),
        0,
        -s * Math.atan2(reach, rise),
        "ZXY",
      );
      const h = Math.hypot(reach, rise);
      // Arc the upper leaves around the curved yoke, tapering back
      // into the side seams at the tips.
      const bevel = cut(
        leaf,
        gold,
        [
          [-0.012, 0.001, 0.002],
          [0.32 * h, 0.016, 0.009, 0.009 + arch * 0.82, 0, 0, 0xb18260],
          [0.66 * h, 0.024, 0.014, 0.014 + arch, 0, 0, 0xffebc0],
          [0.82 * h, 0.013, 0.009, 0.011 + arch * 0.65, 0, 0, 0xffe8c1],
          [h, 0.001, 0.001, 0.005],
        ],
        0.87,
        6,
      );
      finish(bevel, 95);
      cut(
        leaf,
        0xffecbb,
        [
          [0.11 * h, 0.001, 0.002, 0.009 + arch * 0.32],
          [0.61 * h, 0.004, 0.002, 0.028 + arch],
          [0.96 * h, 0.001, 0.002, 0.01 + arch * 0.17],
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
  finishTrim(torso);
  const tails = group(torso, 0, 0.09, -0.134);
  const skirt = group(torso, 0, 0.063, 0);
  skirt.scale.y = 1.237;
  part(skirt, eveningSkirt(), fabric, 0, 0, 0);
  bake(skirt, "painted");
  for (const s of [-1, 1]) {
    // Let the painted trains carry the silhouette. Narrow ties lie
    // flat against the back.
    const silk = group(tails, s * 0.102, 0, -0.016);
    silk.rotation.set(0.25, -0.21 * s, 0.098 * s);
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

  const head = group(torso, 0, 0.604, 0.014);
  torso.scale.set(0.683, backScale, 0.825);
  // Lengthen the portrait with its fringe and earrings. Compensate the
  // parent's vertical scale so the new back never flattens the face.
  head.scale.set(1.157, 0.9 / (body.scale.y * backScale), 1.06);
  tint(head, coronet(), shell);
  part(head, hairstyle(), fabric, 0, 0, 0);
  oval(head, hair, 0, 0.198, -0.018, 0.15, 0.147, 0.145, 6);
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
      6,
    );
  }
  finishTrim(head);
  const { face, express, gaze, mood, faceLight } = portraitFace("female", wake);
  head.add(face);

  const pony = group(head, 0, 0.184, -0.114);
  pony.scale.set(1.19, 1.34, 1);
  fabric.uniforms.tieOrigin = { value: pony.position };
  fabric.uniforms.tieRotation = { value: pony.quaternion };
  // The opaque knot and streamers hide several layers of hair and
  // cloth from the walking camera. Keep them on the same pivot but
  // write their depth before shading the covered strands.
  tint(pony, coronet(pony), shell);
  part(pony, hairstyle(pony), fabric, 0, 0, 0);
  bake(pony, "painted", (joined, [bow]) => {
    joined.userData.bowIndices = bow.index!.count;
  });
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
      0xffede8,
      [
        // Round the end around the calf pivot. A wide, flat cap sticks
        // past the shin when the knee folds during toe-off.
        [-0.512, 0.037, 0.031],
        [-0.487, 0.065, 0.059],
        [-0.441, 0.074, 0.069],
        [-0.26, 0.089, 0.087],
        [-0.195, 0.095, 0.093],
        [-0.19, 0.095, 0.093, 0, 0, 0, 0x474878],
        [-0.112, 0.101, 0.107, 0, 0, 0, 0x282849],
        [0.048, 0.09, 0.102, 0, 0, 0, 0x1b1c38],
      ],
      1,
      10,
    );
    bake(thigh, "painted");
    const calf = group(thigh, 0, -legSegment, 0);
    calf.scale.set(0.83, 1, 1);
    // A continuous calf taper into the ankle, with a single enamel
    // pendant on the free side of the turn.
    cut(
      calf,
      skin,
      [
        [-0.485, 0.039, 0.032, -0.003, 0, 0, 0xffded7],
        [-0.419, 0.061, 0.046, 0, -s * 0.006],
        [-0.365, 0.051, 0.043, -0.003],
        [-0.278, 0.06, 0.051, -0.008],
        // The inside of the calf fills out lower than the outside.
        [-0.177, 0.082, 0.067, -0.016, s * 0.015],
        [-0.105, 0.084, 0.066, -0.01, s * 0.008],
        [-0.063, 0.083, 0.064, -0.002, 0, 0, 0xf9d8d1],
        [-0.021, 0.083, 0.063, 0.002],
        [0.017, 0.073, 0.062, 0, 0, 0, 0xffede8],
        [0.048, 0.044, 0.038, 0, 0, 0, 0xffede8],
      ],
      1,
      10,
    );
    if (s > 0) {
      cut(
        calf,
        gold,
        [
          [-0.413, 0.071, 0.054, 0, 0, 0.018, 0x996743],
          [-0.405, 0.077, 0.056, 0, 0, 0.014],
          [-0.396, 0.071, 0.052, 0, 0, 0.012, 0xffedb3],
        ],
        1,
        10,
      );
    }
    bake(calf, "painted");
    const boot = group(calf, 0, -legSegment, 0);
    boot.scale.set(0.725, 1, 1);
    // Sweep along the foot instead of wrapping it in a vertical cylinder.
    // The heel, ball and distal pads follow ankleHeight's support envelope.
    const foot = group(boot);
    foot.rotation.x = Math.PI / 2;
    cut(
      foot,
      skin,
      [
        // Roll the back of the heel into the ankle above the contact
        // rim. Keep the loaded pad under the leg, clear of the arch.
        [-0.065, 0.016, 0.016, 0.059, 0, 0, 0xf5c3b9],
        [heelRim, 0.041, 0.048, heelDepth - 0.048, 0, 0, 0xf5c3b9],
        [heelPad, 0.057, 0.062, ballDepth - 0.062, 0, 0, 0xffded7],
        [-0.018, 0.065, 0.076, ballDepth - 0.076],
        [0.012, 0.069, 0.075, 0.023],
        [0.059, 0.077, 0.052, 0.042],
        [0.108, 0.092, 0.037, 0.068, -s * 0.006],
        [0.142, 0.098, 0.033, 0.079, 0, 0, 0xffdfda],
        [0.17, 0.089, 0.019, 0.091, -s * 0.01, 0, 0xfcd1c9],
      ],
      0.81,
      12,
      // Mirror the arch around the walking line. Pull the inner edge
      // inward and up, keeping the heel pivot and pedal contact flat.
      (pad) => {
        for (let j = 0; j < pad.count; j++) {
          const x = pad.getX(j),
            along = pad.getY(j),
            down = pad.getZ(j);
          if (along > 0 && along < 0.09 && x * s < 0) {
            const arch = Math.min(1, -s * x / 0.072);
            pad.setX(j, x + s * 0.019 * arch);
            pad.setZ(j, down - 0.021 * arch * Math.max(0, down / 0.09));
          }
          if (along > 0.14 && Math.abs(x) < 0.062 && down > 0.1)
            pad.setZ(j, 0.112);
        }
      },
    );
    // Nest the roots inside the curved forefoot. The outer toes get
    // smaller, so their spacing must taper too. Keep the long toe's
    // contact pad at (0.209, 0.107) for the roll off the deck.
    for (let i = 0; i < 5; i++) {
      const across = -0.075 + i * (0.046 - 0.0022 * i);
      const toe = group(foot, s * across, 0, 0.091);
      const width = 0.025 - 0.0024 * i;
      const tip = 0.221 - i * (0.002 + 0.0016 * i);
      cut(
        toe,
        skin,
        [
          [0.148, width * 0.73, 0.013, -0.008, 0, 0, 0xffdfda],
          [tip - 0.027, width, 0.018, -0.001, 0, 0, 0xf9d3cc],
          [tip - 0.012, width * 0.98, 0.016, 0, 0, 0, 0xffdfd6],
          [tip, width * 0.55, 0.008, -0.005, 0, 0, 0xf5bfb5],
        ],
        0.8,
        4,
      );
    }
    if (s > 0) {
      panel(boot, gold, 0, -0.009, 0.067, 0.013, 0.021, 0.109).rotation.x =
        0.63;
      panel(boot, gold, 0, 0.016, 0.056, 0.049, 0.033, 0.013).rotation.z =
        0.785;
      panel(boot, 0x69aefa, 0, 0.017, 0.065, 0.028, 0.021, 0.012).rotation.z =
        0.785;
    }
    bake(boot, "painted");

    const arm = group(torso, 0.224 * s, 0.486, 0);
    arm.scale.set(0.676, 1, 0.694);
    // Spend the sleeve's vertex budget around the folded elbow. Both
    // ends taper under the neighbouring cuff instead of exposing a flat
    // cap when she lifts a hand to her face.
    const braid = cut(
      arm,
      shell,
      [
        [-upperArm - 0.044, 0.021, 0.022, 0, 0, 0, 0xd7defd],
        [-upperArm - 0.026, 0.052, 0.055, 0, 0, 0, 0xd7defd],
        [-0.271, 0.069, 0.072, 0, 0, 0, 0xbfc6e5],
        [-0.23, 0.072, 0.074],
        [-0.211, 0.081, 0.082, 0, 0.011 * s, 0, 0xbd895e],
        [-0.189, 0.085, 0.086, 0, 0.011 * s, 0, 0xf2d2a1],
        [-0.168, 0.084, 0.086, 0, 0.017 * s, 0, 0x9a735e],
        [-0.146, 0.094, 0.096, 0, 0.012 * s, 0, 0xffdfb0],
        [-0.113, 0.089, 0.091, 0, 0.023 * s, 0, 0xb98767],
        [-0.105, 0.087, 0.09, 0, 0.023 * s, 0, 0xf6d6a5],
      ],
      1,
      10,
    );
    const epaulet = cut(
      arm,
      shell,
      [
        // Gather the silk into the raised brass band. Most of the volume
        // sits below the shoulder, not along the line of the collar.
        [-0.159, 0.086, 0.089, 0, 0.017 * s, 0, 0xc39064],
        [-0.14, 0.101, 0.104, 0, 0.02 * s, 0, 0xffe0ad],
        [-0.132, 0.11, 0.111, 0, 0.021 * s, 0, 0xb2b6da],
        [-0.112, 0.143, 0.14, 0, 0.015 * s, 0, 0xd2d8f7],
        [-0.074, 0.151, 0.154, 0, 0.003 * s, 0, 0xf2f4ff],
        [-0.029, 0.123, 0.135, 0, -0.015 * s],
        [0.018, 0.089, 0.11, 0, -0.02 * s],
        [0.044, 0.063, 0.078, 0, -0.018 * s],
        [0.056, 0.031, 0.044, 0, -0.011 * s],
      ],
      0.93,
      14,
      (points) => {
        // Seven pinches along the existing rows. Ease out above the
        // gathers so the top silhouette stays smooth when she turns.
        for (let i = 0; i < points.count; i++) {
          const y = points.getY(i);
          const crease = (i + (s < 0 ? 1 : 0)) % 2;
          const pinch = crease * Math.max(0, 0.12 - 1.3 * Math.abs(y + 0.11));
          points.setX(i, points.getX(i) * (1 - pinch));
          points.setZ(i, points.getZ(i) * (1 - pinch));
        }
      },
    );
    finish(epaulet, 112);
    const border = epaulet.geometry.getAttribute("tailoring");
    for (let i = 0; i < border.count; i++) border.setX(i, s);
    finish(braid, 94);
    const trim = braid.geometry.getAttribute("tailoring");
    for (let i = 0; i < trim.count; i++) trim.setX(i, s);
    finishTrim(arm);
    const forearm = group(arm, 0, -upperArm, 0);
    const sleeve = cut(forearm, shell, [
      // Gather the silk above the cuff, keeping the hand pivot free.
      [-0.3, 0.05, 0.053, 0, 0, 0, 0x34386d],
      [-0.282, 0.058, 0.064, 0, 0.003 * s, 0, 0x47497d],
      [-0.226, 0.068, 0.073, -0.004, 0.004 * s, 0, 0x777eb0],
      [-0.13, 0.074, 0.081, -0.004, 0, 0, 0xa5add6],
      [-0.064, 0.072, 0.076],
      [0.009, 0.064, 0.065],
      [0.034, 0.045, 0.047],
      [0.046, 0.019, 0.02],
    ]);
    finish(sleeve, 100);
    const cuff = cut(
      forearm,
      0x344382,
      [
        [-0.324, 0.043, 0.048, 0.002, 0, 0.004, 0x405794],
        [-0.304, 0.052, 0.055, 0, 0, 0.003, 0x364778],
        [-0.292, 0.049, 0.051, 0, 0, 0, 0x41538e],
      ],
      1,
      10,
    );
    // Carry the digit index through the existing signed byte stream.
    // Zero is the palm, -1 the thumb. Weight fades to zero at the cuff.
    function markHand(mesh: T.Mesh, digit: number, kind: 5 | 6 = 5) {
      const pos = mesh.geometry.attributes.position;
      const flags = new T.BufferAttribute(new Int8Array(pos.count * 4), 4);
      for (let j = 0; j < pos.count; j++) {
        const weight =
          digit === 0 ? T.MathUtils.smoothstep(-pos.getY(j), 0.308, 0.347) : 1;
        // The stiffer satin follows just over half of the wrist bend.
        // A full fold can pinch the outer rim on a wide bass interval.
        flags.setXYZW(
          j,
          s,
          digit,
          kind,
          Math.round((kind === 6 ? 55 : 100) * weight),
        );
      }
      mesh.geometry.setAttribute("tailoring", flags);
    }
    // Pin the upper band to the sleeve and flex only its bottom seam.
    markHand(cuff, 0, 6);
    markHand(
      cut(
        forearm,
        skin,
        [
          [-0.401, 0.011, 0.043, 0.008, 0, -0.011, 0xfbd4cb],
          [-0.389, 0.022, 0.0495, 0.008, 0, -0.004, 0xffdfd8],
          [-0.37, 0.027, 0.05, 0.007, 0, 0, 0xffeae5],
          [-0.353, 0.0295, 0.044, 0.006, 0, 0, 0xffe6e1],
          [-0.332, 0.03, 0.037, 0.003, 0, 0, 0xf3c4bc],
          [-0.302, 0.036, 0.039],
        ],
        0.83,
        10,
      ),
      0,
    );
    const thumb = group(
      forearm,
      -s * thumbProfile.offset,
      thumbProfile.baseY,
      thumbProfile.baseZ,
    );
    thumb.rotation.x = -0.53;
    markHand(
      cut(
        thumb,
        skin,
        [
          [
            -thumbProfile.length,
            thumbProfile.tipX,
            thumbProfile.tipZ,
            0,
            0,
            0,
            0xffcec7,
          ],
          [0.004 - thumbProfile.length, 0.0114, 0.0094, 0, 0, 0, 0xffdfd9],
          [-0.047, 0.0124, 0.0103, 0, 0, 0, 0xf9cec6],
          [-0.026, 0.014, 0.012, 0, 0, 0, 0xffe6de],
          [-0.004, 0.018, 0.016, -0.004, 0, 0, 0xf8c8c1],
          [0.013, 0.012, 0.011, -0.013],
        ],
        1,
        8,
      ),
      -1,
    );
    for (let i = 0; i < 4; i++) {
      const finger = group(
        forearm,
        0,
        digitProfile.baseY,
        digitProfile.outerZ + digitProfile.spacing * i,
      );
      finger.rotation.z = -s * 0.27;
      finger.scale.y = [0.77, 0.96, 1, 0.89][i];
      markHand(
        cut(
          finger,
          skin,
          [
            [
              -digitProfile.length,
              digitProfile.tipX,
              digitProfile.tipZ,
              0,
              0,
              0,
              0xffcfc9,
            ],
            [0.004 - digitProfile.length, 0.0097, 0.0066, 0, 0, 0, 0xffe4df],
            [-0.075, 0.0109, 0.0071, 0, 0, 0, 0xffeae5],
            [-0.064, 0.011, 0.0073, 0, 0, 0, 0xfbd4cd],
            [-0.046, 0.0126, 0.008, 0, 0, 0, 0xffe6de],
            [-0.036, 0.0135, 0.0084, 0, 0, 0, 0xf9d3cb],
            [-0.017, 0.0148, 0.0097, 0, 0, 0, 0xffdbd5],
            [0.009, 0.013, 0.011, 0, 0, 0, 0xe9b6b0],
          ],
          1,
          8,
        ),
        i + 1,
      );
    }
    finishTrim(forearm);
    return { s, thigh, calf, boot, arm, forearm, toeRoll: 0 };
  });

  // The fitting room only displays the dancer. Retain the empty joint
  // for the shared pose solver, without building a hidden companion.
  const bot = group(scene);
  bot.visible = mode === "walk";
  if (bot.visible) part(bot, surveyGuide(), fabric, 0, 0, 0);
  return {
    body,
    torso,
    head,
    pony,
    tails,
    sash,
    limbs,
    bot,
    fabric,
    face,
    faceLight,
    gaze,
    mood,
    hands,
    fingers,
    pianoPads,
    bend,
    flow,
    stride,
    skirt,
    express,
    illuminate,
  };
}
