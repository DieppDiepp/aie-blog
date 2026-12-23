import * as T from "three";
import { surfaceNormals, packNormals } from "./float-xyz";
import { rootBearing } from "./tree-foot";
import { scatter } from "./scatter";

type Island = "lab" | "desk" | "plaza" | "sky";
type Point = [number, number, number];
type Palette = [number, number, number];
// Axially symmetric envelopes shared by distant, close and flight meshes.
// The widest band is between lower and upper, with a taper to the tip.
// All have a 1.9 m root disk at -0.65 m. Includes the strongest gust on
// a tree at 80% scale. The vertex tests validate all 36 prototypes.
export function treeProfile(id: Island, variant: number) {
  if (id === "lab")
    return variant === 2
      ? { lower: 5.95, upper: 8.85, radius: 4.55, height: 10.55, tip: 2.95 }
      : { lower: 5.9, upper: 8.7, radius: 3.9, height: 10.6, tip: 2.25 };
  if (id === "plaza")
    return variant === 2
      ? { lower: 4, upper: 7.9, radius: 2.5, height: 11.83, tip: 1.15 }
      : { lower: 4, upper: 10.15, radius: 4, height: 11.83, tip: 2.1 };
  if (id === "sky")
    return {
      lower: 2.7,
      upper: 4.15,
      radius: 4.15 - 0.35 * variant,
      height: 12,
      tip: 1.15,
    };
  return { lower: 3.9, upper: 9.4, radius: 4.5, height: 11.35, tip: 2.8 };
}
const bark: Palette = [0x332336, 0x705042, 0xa56d44];
// sRGB shade, midtone and highlight per cultivar. Three converts each swatch
// to linear RGB before we pack it into the instance's vertex colors.
const oasis: Palette = [0x124046, 0x38804e, 0xd1da6f];
const needles: Palette = [0x182744, 0x285275, 0x6cb0c0];
const forest: Record<Island, Palette[]> = {
  lab: [oasis, [0x174946, 0x509340, 0xc8d059], oasis],
  sky: [needles, needles, needles],
  desk: [
    [0x86315c, 0xe7708f, 0xffdbca],
    [0x9f414f, 0xf39885, 0xffe9cf],
    [0x592f60, 0xc676a9, 0xffd4f0],
  ],
  plaza: [
    [0x89452c, 0xd9922b, 0xffe983],
    [0x723329, 0xd45b24, 0xffb63e],
    [0x193639, 0x39664d, 0xb2c35b],
  ],
};
const snowTint = [0xb0d8e9, 0x92b6d9, 0x9ccfce];
const tau = 2 * Math.PI;
function offset([x, y, z]: Point, angle: number, r: number, rise = 0): Point {
  return [x + Math.sin(angle) * r, y + rise, z + Math.cos(angle) * r];
}

// Both fern (512 px) and evergreen (256 px) have a transparent border.
// Inset 12 packed UV steps (24 or 12 px), retaining a filtering margin.
// The other two corners lie on the original shared diagonal. Interpolate
// on each triangle so even tapered, wind-bent sprays keep their mapping.
const inset = 12;
function trimSpray(data: number[], start: number, bytes: boolean) {
  const t = inset / 255;
  for (let k = start; k < start + 3; k++) {
    const a = data[k],
      b = data[k + 3],
      c = data[k + 6],
      d = data[k + 9];
    const sum = b + c;
    const first = a + t * (sum - 2 * a),
      right = b + t * (c - b),
      left = c + t * (b - c),
      last = d + t * (sum - 2 * d);
    data[k] = bytes ? Math.round(first) : first;
    data[k + 3] = bytes ? Math.round(right) : right;
    data[k + 6] = bytes ? Math.round(left) : left;
    data[k + 9] = bytes ? Math.round(last) : last;
  }
}

// Crown anchors and the main stem are independent of detail, so an LOD
// change preserves the tree's silhouette even when the camera turns fast.
export function forestTree(
  id: Island,
  variant: number,
  detail: boolean | "aerial",
): T.BufferGeometry {
  // From above we need layered, perforated crowns on every island, but
  // roots, ground cover and individual fruit are subpixel at this scale.
  const aerial = detail === "aerial";
  const close = detail !== false;
  const v = Math.abs(Math.trunc(variant)) % 3;
  const random = scatter(781 + v * 379);
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const color = new T.Color();
  // Packed (u,v,kind) for the local and distant prototypes. Kinds are constant
  // per triangle. 0 solid, 1 bark, 2/3 broadleaf core/spray, 4/5 palm/fern,
  // 6/7 cypress core/spray, 8/9 spruce core/spray, 10 ringed palm bark.
  const twig: number[] = [];
  function vertex(p: Point, tint: number, light = 1, kind = 0, u = 0, v = 0) {
    twig.push(
      Math.round(255 * u),
      Math.round(255 * v),
      palm && kind === 1 ? 10 : pine && kind >= 6 ? kind + 2 : kind,
    );
    // Constrain only the outer tips, leaving room for wind on small trees.
    if (kind === 3) p[1] = Math.max(-0.4, p[1]);
    const y = p[1] - 5.1;
    const r2 = p[0] * p[0] + y * y + p[2] * p[2];
    if ((kind === 3 || kind === 7) && r2 > 6.73 ** 2) {
      const s = 6.73 / Math.sqrt(r2);
      positions.push(p[0] * s, 5.1 + y * s, p[2] * s);
    } else positions.push(...p);
    color.setHex(tint);
    for (const c of color)
      colors.push(Math.round(Math.min(1, c * light) * 255));
    return positions.length / 3 - 1;
  }
  function ring(n: number, fn: (i: number) => number) {
    return Array.from({ length: n }, (_, i) => fn(i));
  }
  function band(a: number[], b: number[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      indices.push(a[i], a[j], b[i], b[i], a[j], b[j]);
    }
  }
  function fan(a: number[], tip: number, down = false) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      if (down) indices.push(tip, a[j], a[i]);
      else indices.push(tip, a[i], a[j]);
    }
  }
  const seams: number[][] = [];
  let stemRing: number[] = [];
  function trunk(nodes: Point[], radii: number[], n: number, flare = false) {
    let last: number[] = [],
      length = 0;
    nodes.forEach((p, k) => {
      if (k) {
        const q = nodes[k - 1];
        length += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      }
      const row = ring(n, (i) => {
        const a = (tau * i) / n;
        // The near trunk widens into a single continuous root collar.
        // Ridges twist towards the soil and alternate with damp hollows.
        // Keep every branch and crown on its original random sequence.
        const variation = flare && k === 1 ? 0.48 : random();
        if (flare && k < 3) {
          const strength = i % 2 ? 0.13 : 0.82 + 0.18 * Math.cos(a * 3 + v);
          // Keep the buried edge inside a 0.63 m disk. A wider
          // foot pokes through the downhill side of the steepest banks.
          const spread = k === 0 ? 0.63 - radii[k] : k === 1 ? 0.23 : 0.064;
          const ridge = offset(
            p,
            rootBearing(a, v, k),
            radii[k] + spread * strength,
            k === 0 ? 0 : (strength - 0.46) * (k === 1 ? 0.14 : 0.31),
          );
          return vertex(
            ridge,
            collar[k],
            0.71 + 0.33 * variation + 0.32 * strength,
            1,
            i / n,
            (length + ridge[1] - p[1]) / 11,
          );
        }
        return vertex(
          offset(p, a, radii[k]),
          bark[k === 0 && close ? 0 : i === 2 ? 2 : 1],
          0.73 + variation * 0.42,
          1,
          i / n,
          length / 11,
        );
      });
      if (close) {
        // Share a smooth normal but let the grain wrap at the seam.
        const end = positions.length / 3;
        positions.push(...positions.slice(row[0] * 3, row[0] * 3 + 3));
        colors.push(...colors.slice(row[0] * 3, row[0] * 3 + 3));
        twig.push(255, twig[row[0] * 3 + 1], twig[row[0] * 3 + 2]);
        seams.push([row[0], end]);
        row.push(end);
      }
      if (k) {
        if (!close) band(last, row);
        else
          for (let j = 0; j < n; j++)
            indices.push(
              last[j],
              last[j + 1],
              row[j],
              row[j],
              last[j + 1],
              row[j + 1],
            );
      }
      if (!close && k === 1) stemRing = row;
      last = row;
    });
  }
  // A tilted outer branch grows through the mass of the crown. Its tips
  // have a different lean from the next one, including from straight above.
  function leafSpray(
    p: Point,
    a: number,
    w: number,
    h: number,
    lean: number,
    palette: Palette,
    hang = false,
    exposure = 1,
    kind: 2 | 3 | 7 = pine || cypress ? 7 : 3,
  ) {
    const broad = kind !== 7;
    const curl = (broad ? 0.23 : 0.44) * Math.sin(a * 3);
    const corner = (edge: number, tip: number) => {
      // Crop transparent atlas margins on the far cards. Keep the UV
      // scale and leaf size through the cut to the detailed branches.
      // Broadleaf cores use the denser middle of the fern sheet.
      const margin = close ? 0 : kind === 2 ? 0.083 : inset / 255;
      const u = margin + (1 - 2 * margin) * edge;
      const t = margin + (1 - 2 * margin) * tip;
      let span = 1;
      if (hang) span = 1.16 - 0.51 * t;
      else if (broad) span = 1.09 - 0.2 * t;
      else if (!close) span = 1.17 - 0.55 * t;
      // The flexible end of a hanging spray is in the shade. Leave its
      // wind coordinate pointing down, but put the highlight at its root.
      const drape = broad && hang;
      const sunlit = drape ? !tip : !!tip;
      const anchor = offset(
        p,
        a,
        lean * (t - 0.5),
        h * (t - 0.5) * (hang ? -1 : 1),
      );
      return vertex(
        offset(
          anchor,
          a + Math.PI / 2,
          (u - 0.5) * w * span,
          h * curl * (u - 0.5),
        ),
        palette[sunlit ? 2 : 1],
        exposure * (drape && tip ? 0.59 : tip ? 1.09 : 0.79),
        kind,
        u,
        // Evergreen crests always point up, including drooping boughs.
        kind === 7 && hang ? 1 - t : t,
      );
    };
    const first = corner(0, 0),
      right = corner(1, 0),
      left = corner(0, 1),
      end = corner(1, 1);
    if (close) {
      trimSpray(positions, first * 3, false);
      trimSpray(colors, first * 3, true);
      for (let i = first * 3; i <= end * 3; i += 3) {
        twig[i] = twig[i] ? 255 - inset : inset;
        twig[i + 1] = twig[i + 1] ? 255 - inset : inset;
      }
    }
    indices.push(first, right, left, left, right, end);
  }
  // Inner limbs run through the heart of the crown. Shorter, pitched
  // shoots catch the light above them and break up the silhouette.
  function cluster(
    p: Point,
    r: number,
    h: number,
    palette: Palette,
    n = 6,
    light = 1,
    anchor?: Point,
  ) {
    const phase = 0.65 * p[0] + p[2];
    if (close && r > 0.32) {
      const count = aerial
        ? r > 1.18
          ? 6
          : 3
        : r > 1.18
          ? 7
          : r > 0.65
            ? 5
            : 3;
      for (let i = 0; i < count; i++) {
        const a = phase + i * 2.39996,
          f = i / count;
        const rise = (f - 0.44) * 1.17 + (random() - 0.5) * 0.29;
        const stem = offset(
          p,
          a,
          r * (0.45 + 0.23 * random()) * (1 - 0.47 * Math.abs(rise)),
          h * rise,
        );
        const w = r * (1.52 + 0.55 * random());
        leafSpray(
          stem,
          a + random() * 1.34 - 0.67,
          w,
          h * (1.15 + 0.72 * random()),
          r * (1.53 * f - 0.81) + 0.22 * Math.sin(a * 4),
          palette,
          false,
          light * (0.68 + 0.49 * f),
        );
      }
      if (aerial) {
        // Stagger a second, sunlit tier across the top of the crown.
        leafSpray(
          offset(p, phase + 0.9, r * 0.18, h * 0.39),
          phase + 1.48,
          r * 2.17,
          h * 0.7,
          -r * 1.94,
          palette,
          false,
          light * 1.06,
        );
      }
      leafSpray(
        p,
        phase,
        r * 2.23,
        h * 0.43,
        r * 2.29,
        palette,
        false,
        light * 0.84,
      );
      return;
    }
    // Small cones and palm fruits use solid geometry.
    const skirt = ring(n, (i) =>
      vertex(
        offset(
          p,
          phase + (tau * i) / n,
          r * (0.93 + random() * 0.16),
          h * (random() * 0.26 - 0.17),
        ),
        palette[1],
        light * (0.82 + random() * 0.32),
      ),
    );
    fan(skirt, vertex(offset(p, 0, 0, -h * 0.85), palette[0], light), true);
    const end = anchor ?? offset(p, phase, r * 0.16, h);
    fan(skirt, vertex(end, palette[2], light));
  }

  const palm = id === "lab" && v !== 2;
  const cypress = id === "plaza" && v === 2;
  const pine = id === "sky";
  const acacia = id === "lab" && !palm;
  const flower = id === "desk";
  const leaf = forest[id][v];
  const collar: Palette = [
    0x49372d,
    0x806044,
    pine ? 0x947976 : palm ? 0xc19259 : 0x996745,
  ];
  const foot: Point = [0, close && !aerial ? -0.6 : -0.56, 0];
  const bend: Point =
    pine || cypress
      ? [0.12, 3.14, -0.07]
      : [0.36 * Math.cos(v * 2.4), 3.04 + v * 0.16, 0.31 * Math.sin(v * 2.4)];
  const head: Point = palm
    ? [v ? -0.52 : 0.56, 7.65, 0.12]
    : [0, acacia ? 8.46 : 8.12, 0];
  // Sample one bowed trunk at every distance. The flight mesh must
  // keep the same lean when it replaces a walking silhouette.
  function palmStem(y: number): Point {
    const t = y / head[1];
    const bow = 4 * t * (1 - t);
    return [
      head[0] * t + (v ? 0.09 : -0.31) * bow,
      y,
      head[2] * t + (v ? 0.15 : -0.12) * bow,
    ];
  }
  if (aerial) {
    trunk(
      palm
        ? [foot, palmStem(2.55), palmStem(5.1), head]
        : [foot, bend, [-0.21, 5.35, 0.08], head],
      [0.42, 0.28, 0.21, 0.16],
      4,
    );
  } else if (close) {
    const trunkPoints: Point[] = palm
      ? [
          foot,
          [0, 0.12, 0],
          [-0.04, 0.75, 0],
          palmStem(2.1),
          palmStem(3.67),
          palmStem(5.24),
          palmStem(6.38),
          head,
        ]
      : [
          foot,
          [0, 0.13, 0],
          [bend[0] * 0.19, 0.87, bend[2] * 0.19],
          bend,
          [-0.21, 5.35, 0.08],
          head,
        ];
    trunk(
      trunkPoints,
      palm
        ? [0.43, 0.33, 0.28, 0.26, 0.236, 0.207, 0.197, 0.185]
        : [0.49, 0.37, 0.32, 0.27, 0.22, 0.17],
      palm ? 6 : 8,
      true,
    );
  } else if (palm)
    trunk([foot, palmStem(3.67), head], [0.41, 0.28, 0.2], 3);
  else if (pine || cypress)
    // Don't let the coarse stem pierce the thin upper tiers.
    trunk([foot, [0, 4.68, 0]], [0.41, 0.14], 3);
  else {
    trunk([foot, bend], [0.42, 0.29], 3);
    fan(stemRing, vertex(head, bark[1], 0.82, 1, 0.5, head[1] / 11));
  }

  if (palm) {
    // Both tiers share the same anchor and cutout at every distance.
    // Along the stem u is the wind weight. Across it v stores the signed
    // physical width, so the cuts follow the arch even as rows disappear.
    const base = vertex(head, leaf[0], 1, 4, 0, 128 / 255);
    for (let i = 0; i < 15; i++) {
      const upper = i >= 9;
      const angle =
        (upper ? ((i - 9 + 0.48) * tau) / 6 : (i * tau) / 9) +
        v +
        0.13 * Math.sin(i * 5 + v);
      // Young shoots stand higher, then lengthen and droop as they
      // age. Keep the same angles and tip positions at every distance.
      const age = Math.cos(2.42 * i + 1.46 * v);
      const twist = Math.sin(3.7 * i + v);
      const exposure = (upper ? 1.14 : 1.08) - 0.22 * twist;
      const green = upper
        ? age > 0 ? 0x439547 : 0x539743
        : age > 0 ? 0x276d44 : 0x398c43;
      const radius = upper
        ? 2.45 + 0.44 * age
        : 2.98 + 0.26 * twist - 0.21 * Math.sin(angle) * (v ? -1 : 1);
      const rise = upper ? 1.25 - 0.88 * age : -0.96 - 1.23 * age;
      const arch = upper ? 1.24 + 0.24 * twist : 1.39 + 0.28 * twist;
      const width = (upper ? 0.5 + 0.06 * age : 0.665) + 0.045 * twist;
      // A curved midrib rolls one side into the light. The lower tips
      // sweep down under the crown while the six central fans stand up.
      function blade(t: number, side: number, light: number) {
        const spread = 4 * t * (1 - t);
        const across = side * spread;
        const fold = 0.23 * Math.abs(across);
        const height = rise * t + arch * spread + 0.28 * twist * across - fold;
        const stem = offset(head, angle, radius * t, height);
        const edge = offset(
          stem,
          angle + Math.PI / 2,
          width * across + 0.27 * spread * twist,
        );
        const sun = exposure * (1 - 0.66 * (1 - t) * (1 - t));
        return vertex(edge, green, light * sun, 4, t, (128 + 127 * across) / 255);
      }

      const tip = blade(1, 0, upper ? 1.09 : 0.88);
      const shoulder = (t: number) => [
        blade(t, -1, 0.87),
        blade(t, 1, 1.09),
      ];
      const crest = (upper ? 0.59 : 0.417) - 0.042 * age;
      if (!close) {
        // Offset the two sides of the fold across the distant blade.
        const skew = 0.08 * twist;
        const l = blade(crest + skew, -1, 0.87);
        const r = blade(crest - skew, 1, 1.09);
        indices.push(base, l, r, l, tip, r);
      } else if (aerial) {
        const [a, b] = shoulder(0.33),
          [c, d] = shoulder(0.69);
        indices.push(base, a, b, a, c, d, a, d, b, c, tip, d);
      } else {
        // Keep the fold over the crest. Join the wings directly at both
        // shoulders so even the near palm fits in byte indices.
        const [a, b] = shoulder(upper ? 0.27 : 0.2);
        const [l, r] = shoulder(crest);
        const spine = blade(crest, 0, 1.4);
        const [c, d] = shoulder(upper ? 0.81 : 0.73);
        indices.push(
          base, a, b,
          a, l, spine, a, spine, b, b, spine, r,
          l, c, spine, spine, c, d, spine, d, r,
          c, tip, d,
        );
      }
    }
    if (close && !aerial)
      for (let i = 0; i < 3; i++) {
        // Seat the stem of each fruit inside the collar. The blades
        // can then lift away without leaving fruit floating below them.
        const a = (i * tau) / 3 + v;
        cluster(
          offset(head, a, 0.28, -0.22 - 0.071 * i),
          0.21,
          0.23,
          [0x442524, 0xb7712c, 0xe4bc58],
          4,
          0.98 - 0.092 * i,
          offset(head, a, 0.11, -0.045),
        );
      }
  } else if (pine || cypress) {
    const snowcap = 0xe3f6ff;
    // Blend a stripe of blue needles into the distant snow line. Near
    // the lens there is a separate branch of needles underneath each cap.
    const tips: Palette = pine
      ? [leaf[0], close ? snowTint[v] : 0x3e83aa, snowcap]
      : leaf;
    for (let k = 0; k < 5; k++) {
      const a = k * 1.7 + v;
      const y = 3.39 + k * 1.23 + Math.sin(v * 3 + k) * 0.15;
      const r = cypress
        ? 1.02 + 0.64 * Math.sin(k * 0.89)
        : (2.94 - v * 0.25) * (1 - 0.169 * k);
      const top = offset([0, y, 0], a, 0.26, 2.47);
      if (!close) {
        // The painted skirt carries the individual lobes and snow line.
        // Cross two gently pitched whorls, with no central fold that
        // could split the highlights into sharp triangles on a turn.
        const base: Point = [0, y, 0];
        const hem = ring(4, (i) => {
          const high = i > 1;
          const side = i === 0 || i === 3 ? -1 : 1;
          const tilt = Math.sin(a * 2.3 + i) * 0.14;
          const span = (high ? 0.68 : 1.17) * r;
          const p = offset(
            base,
            a + Math.PI / 2,
            side * span,
            high ? 2.37 + tilt : -0.32 + tilt,
          );
          return vertex(
            offset(p, a, r * (high ? -0.18 : 0.22)),
            high ? tips[2] : leaf[1],
            high ? 1 : 0.92,
            6,
            side < 0 ? inset / 255 : 1 - inset / 255,
            high ? 1 - inset / 255 : inset / 255,
          );
        });
        indices.push(hem[0], hem[1], hem[3], hem[3], hem[1], hem[2]);
        leafSpray(
          offset(base, a, -0.02 * r, 1.02),
          a + 1.47,
          r * 2.13 + 0.14,
          2.54,
          0.57 * r,
          tips,
          false,
          1.09,
        );
        continue;
      }
      // Drooping, staggered whorls with a separate layer of fresh snow.
      const count = (aerial ? 8 : 10) - k;
      for (let j = 0; j < count; j++) {
        const angle = a + (tau * j) / count + 0.15 * random();
        const reach = r * (0.85 + 0.24 * random());
        const joint = offset(
          [0, y, 0],
          angle,
          0.5 * reach,
          0.61 + random() * 0.41,
        );
        leafSpray(
          joint,
          angle,
          reach * 0.85 + 0.54,
          1.65,
          reach * 1.38,
          leaf,
          true,
          0.75,
        );
        const cap = offset(joint, angle, -0.13, 0.39 + 0.33 * random());
        leafSpray(
          cap,
          angle + 0.15,
          reach * 0.68 + 0.49,
          1.9,
          reach * 1.18,
          tips,
          true,
          0.86,
        );
        if (!aerial && j % 2 === 0) {
          leafSpray(
            offset(joint, angle, reach * 0.32, -0.41),
            angle - 0.47,
            reach * 0.55 + 0.35,
            1.16,
            reach * 0.58,
            leaf,
            true,
          );
          if ((k === 1 || k === 2) && j % 6 === 0)
            cluster(
              offset(joint, angle, reach * 0.32, -0.64),
              0.13,
              0.31,
              [0x49302a, 0xa15b32, 0xd59752],
              3,
            );
        }
      }
      if (k === 4)
        for (let i = 0; i < 3; i++)
          leafSpray(
            offset(top, 0, 0, -0.93),
            a + i * 1.05,
            1.2,
            2.64,
            0.3,
            tips,
          );
    }
  } else {
    const width = acacia ? 2.03 : flower ? 1.95 : 1.68;
    const depth = acacia ? 1.09 : flower ? 1.75 : 2.24;
    const crown = offset(head, v, 0.26, acacia ? 0.06 : 0.16);
    if (close) cluster(crown, width * 1.14, depth, leaf, 5);
    else {
      // Tilt the two upper lobes in opposite directions. The new outer
      // layers overlap them, so neither needs to protrude at the sides.
      const top = offset(crown, 0, 0, depth * 0.25);
      const phase = v * 1.27;
      leafSpray(
        top,
        phase,
        2.48 * width,
        1.87 * depth,
        0.68 * width,
        leaf,
        false,
        0.89,
        2,
      );
      leafSpray(
        top,
        phase + Math.PI / 2,
        2.47 * width,
        1.82 * depth,
        -0.51 * width,
        leaf,
        false,
        0.97,
        2,
      );
    }
    for (let i = 0; i < 4; i++) {
      const angle = (i * tau) / 4 + v * 0.73 + 0.16 * Math.cos(4 * i + v);
      const bank = Math.sin(i * 5 + v);
      const branch = offset(
        head,
        angle,
        width * 0.86,
        (acacia ? -0.61 : -1.04) + bank * (acacia ? 0.21 : 0.48),
      );
      const elbow = offset(
        bend,
        angle + 0.33 * Math.sin(v + i),
        0.86 + 0.4 * Math.sin(i * 5),
        1.32 + i * 0.22,
      );
      if (!close) {
        // Two crooked limbs take the place of four straight spikes.
        // Their elbow and tip coincide with the detailed branch centres.
        if ((i + v) % 2 === 0) {
          const side = Math.floor((angle * 3) / tau) % 3;
          const a = stemRing[side],
            b = stemRing[(side + 1) % 3];
          const joint = (s: number) =>
            vertex(
              offset(elbow, angle + Math.PI / 2, s * 0.14),
              bark[1],
              0.9 + 0.08 * s,
              1,
              0.31 + 0.18 * s,
              elbow[1] / 11,
            );
          const l = joint(-1),
            r = joint(1);
          const tip = vertex(branch, bark[1], 0.82, 1, 0.31, branch[1] / 11);
          indices.push(a, b, l, l, b, r, l, r, tip);
        }
        // A sunlit spray reaches inwards. A cooler skirt falls away
        // from the same branch, exposing different lobes as we orbit.
        leafSpray(
          offset(branch, angle, -0.19 * width, 0.18 * depth),
          angle + 0.19 * bank,
          width * 2.02,
          depth * 1.98,
          -width * (0.69 + 0.14 * bank),
          leaf,
          false,
          0.92,
        );
        leafSpray(
          offset(branch, angle, 0.09 * width, -0.26 * depth),
          angle + 1.27 + 0.19 * bank,
          width * 1.9,
          depth * (flower ? 1.6 : 1.45),
          width * (0.36 + 0.21 * bank),
          leaf,
          true,
          0.87,
        );
        continue;
      }
      cluster(branch, width * 0.84, depth * 0.91, leaf, 6, 0.95);
      if (aerial) {
        trunk([bend, elbow, branch], [0.16, 0.095, 0.04], 3);
        const outer = offset(branch, angle + 0.32, 0.92, -0.67);
        cluster(outer, width * 0.54, depth * 0.63, leaf, 3, 0.83);
        if (flower)
          leafSpray(
            offset(outer, angle, 0.57, -0.72),
            angle + 0.62,
            1.45,
            2.43,
            0.6,
            leaf,
            true,
            0.86,
          );
        continue;
      }
      const branchStart = offset(bend, angle, 0.01, 0.18 * i);
      const fork = offset(elbow, angle + 0.43, 0.3, 0.54);
      trunk([branchStart, elbow, fork, branch], [0.19, 0.13, 0.095, 0.035], 3);
      const spray = offset(branch, angle + 0.95, 1, -0.74);
      trunk(
        [fork, offset(fork, angle + 0.81, 0.52, 0.3), spray],
        [0.09, 0.057, 0.025],
        3,
      );
      cluster(spray, width * 0.52, depth * 0.61, leaf, 3, 0.83);
      if (!flower && i < 3)
        cluster(
          offset(spray, angle + 0.37, 0.54, -0.28),
          0.43,
          0.54,
          leaf,
          3,
          0.95,
        );
      if (flower) {
        for (let j = 0; j < 3; j++) {
          const a = angle + j * 0.52;
          const p = offset(spray, a, 0.67, 0.02);
          const length = 0.96 + random() * 1.02;
          leafSpray(
            offset(p, a, 0, -length * 0.39),
            a,
            0.93 + 0.58 * random(),
            length * 1.44,
            0.21 + 0.55 * random(),
            leaf,
            true,
          );
        }
      }
    }
  }

  if (close && !aerial) {
    // Three rosettes share the tree's draw. Each has two low fronds
    // and a taller one that unfurls above them. No upright leaf cards.
    const green: Palette = pine
      ? [0x163846, 0x3d8387, 0xcaf8e1]
      : palm || acacia
        ? [0x123e38, 0x37954d, 0xd1ed69]
        : flower
          ? [0x1a393e, 0x409073, 0xb8e180]
          : [0x24392a, 0x669038, 0xffcf61];
    for (let i = 0; i < 3; i++) {
      const a = (i * tau) / 3 + v * 1.42 + 0.72 + 0.33 * Math.sin(i * 4 + v);
      const p = offset([0, -0.34, 0], a, 0.32);
      const rise = (pine ? 0.77 : palm ? 1.09 : 0.95) * (0.71 + 0.51 * random());
      const root = vertex(p, green[0], 0.63, 5, 0, 128 / 255);
      for (const j of [-1, 0, 1]) {
        const angle = a + j * 0.78 + 0.24 * (random() - 0.5);
        const turn = random() - 0.5;
        const reach = (j ? 1.06 : 0.92) + 0.42 * random();
        const high = rise * (j ? 0.42 + random() * 0.32 : 0.86);
        const width = (pine ? 0.24 : 0.29) + 0.063 * random();
        // U runs along the stem. V is physical distance from its
        // centre, signed around byte 128 and tapered towards the tip.
        // Twist the shoulders in opposite directions as the tip rolls.
        function pair(t: number, r: number, h: number, span: number) {
          const bearing = angle + 0.43 * turn * t;
          const centre = offset(p, bearing, r * reach, h - p[1]);
          const roll = turn * (0.44 - 0.87 * t) + 0.052 * j;
          const edge = (side: number) =>
            vertex(
              offset(
                centre,
                bearing + Math.PI / 2,
                side * span * width,
                side * roll,
              ),
              t < 0.5 ? green[1] : green[2],
              (t < 0.5 ? 0.85 : 0.69) * (1 + 0.18 * side),
              5,
              t,
              (128 + 127 * side * span) / 255,
            );
          return [edge(-1), edge(1)];
        }
        // The older outer fronds arch early and trail towards the ground.
        // The young centre leaf is still unrolling. Vary the droop and
        // the crest together so neither shoulder folds back on itself.
        const droop = j ? 0.72 + 0.29 * turn : 0.33 + 0.36 * turn;
        const [l, r] = pair(0.35, 0.29, high * (0.57 + droop * 0.26), 1);
        const [s, t] = pair(0.69, 0.75 - 0.16 * droop, high, 0.76);
        const tip = vertex(
          offset(p, angle + turn * 0.49, reach, high * (1 - droop) - p[1]),
          green[2],
          j ? 0.69 : 1.07,
          5,
          1,
          128 / 255,
        );
        indices.push(root, l, r, l, s, r, s, t, r, s, tip, t);
      }
    }
  }
  const geo = new T.BufferGeometry();
  // WebGL supports byte indices for the small walking silhouettes.
  // Reserve 255 for primitive restart.
  if (positions.length / 3 <= 255)
    geo.setIndex(new T.Uint8BufferAttribute(indices, 1));
  else geo.setIndex(indices);
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Uint8BufferAttribute(colors, 3, true));
  surfaceNormals(geo);
  if (close) {
    const normal = geo.attributes.normal;
    const left = new T.Vector3(),
      right = new T.Vector3();
    for (const [a, b] of seams) {
      left
        .fromBufferAttribute(normal, a)
        .add(right.fromBufferAttribute(normal, b))
        .normalize();
      for (const i of [a, b]) normal.setXYZ(i, left.x, left.y, left.z);
    }
  }
  geo.setAttribute("twig", new T.Uint8BufferAttribute(twig, 3));
  packNormals(geo, 16);
  return geo;
}
