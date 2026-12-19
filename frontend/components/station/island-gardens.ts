import * as T from "three";
import { bridges } from "./archipelago";
import { deckY } from "./deck-bounds";
import { scatter } from "./scatter";

const tau = Math.PI * 2;
type Section = [height: number, radius: number, tint: number];
type XYZ = [number, number, number];

// The large silhouettes read across a bridge. Smaller leaf clusters
// follow the curb. Keep the aisle open and all supporting stems outboard.
export function islandGardens(land: T.Group) {
  const positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  const pigments = new Map<number, T.Color>();
  const rand = scatter(1729);
  const bronze = 0xa05e37,
    brass = 0xf9bf61,
    slate = 0x374256,
    basalt = 0x283446;
  let ox = 0,
    oz = 0,
    dx = 0,
    dz = 0;
  // Each outcrop has its own tangent X, height Y and outward normal Z.
  function site(bridge: (typeof bridges)[number], angle: number, offset = 0.5) {
    const a = Math.atan2(-bridge.x, -bridge.z) + angle;
    dx = Math.sin(a);
    dz = Math.cos(a);
    const r = bridge.radius + offset;
    ox = bridge.site.x + r * dx;
    oz = bridge.site.z + r * dz;
  }
  function point(x: number, y: number, z: number, color: number, shade = 1) {
    const i = positions.length / 3;
    positions.push(ox + x * dz + z * dx, y, oz - x * dx + z * dz);
    let c = pigments.get(color);
    if (!c) {
      c = new T.Color(color);
      pigments.set(color, c);
    }
    const intensity = shade * 255;
    colors.push(
      Math.min(255, Math.round(c.r * intensity)),
      Math.min(255, Math.round(c.g * intensity)),
      Math.min(255, Math.round(c.b * intensity)),
    );
    return i;
  }
  function loop(
    n: number,
    vertex: (sn: number, cs: number, i: number) => number,
    phase = 0,
  ) {
    const ring: number[] = [];
    for (let j = 0; j < n; j++) {
      const a = phase + (tau * j) / n;
      ring.push(vertex(Math.sin(a), Math.cos(a), j));
    }
    return ring;
  }
  function join(a: number[], b: number[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      indices.push(a[i], a[j], b[i], a[j], b[j], b[i]);
    }
  }
  function fan(a: number[], center: number, down = false) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      indices.push(a[down ? j : i], a[down ? i : j], center);
    }
  }
  function lathe(profile: Section[], n = 8, scale = 1) {
    let last: number[] | undefined;
    for (const [y, r, c] of profile) {
      const next = loop(
        n,
        (s, t, i) => point(s * r, y, t * r * scale, c, i % 2 ? 1 : 0.84),
        Math.PI / n,
      );
      if (last) join(last, next);
      else fan(next, point(0, y, 0, c, 0.58), true);
      last = next;
    }
    const [height, , color] = profile[profile.length - 1];
    fan(last!, point(0, height, 0, color));
  }
  // Suspended pockets slot over the brass rim. The dark lower taper
  // reaches into the gallery, leaving no floating trees over the clouds.
  function socket(width: number, stone: number, edge: number) {
    lathe(
      [
        [-0.93, width * 0.44, basalt],
        [-0.36, width * 0.86, stone],
        [0.09, width, stone],
        [0.155, width, edge],
        [0.18, width * 0.91, 0x433430],
      ],
      6,
      0.42 / width,
    );
  }
  function bough(
    start: XYZ,
    end: XYZ,
    base: number,
    tip: number,
    color: number,
  ) {
    const axis = new T.Vector3(...end).sub(new T.Vector3(...start)).normalize();
    const side = new T.Vector3(axis.y, -axis.x, 0).normalize();
    const front = new T.Vector3().crossVectors(side, axis);
    function section([x, y, z]: XYZ, w: number) {
      return loop(5, (s, c) =>
        point(
          x + w * (s * side.x + c * front.x),
          y + w * (s * side.y + c * front.y),
          z + w * (s * side.z + c * front.z),
          color,
          0.85 + 0.26 * s,
        ),
      );
    }
    join(section(start, base), section(end, tip));
  }
  function blossom(x: number, y: number, z: number, w: number, light: number) {
    const rim = loop(8, (s, c) =>
      point(
        x + s * w * (0.82 + rand() * 0.3),
        y + (rand() - 0.5) * 0.32 * w,
        z + c * w * 0.82,
        0xf18590,
        0.64 + rand() * 0.38,
      ),
    );
    const upper = loop(
      8,
      (s, c) =>
        point(
          x + s * w * 0.71,
          y + (0.19 + 0.25 * rand()) * w,
          z + c * w * 0.61,
          light,
          0.73 + rand() * 0.3,
        ),
      0.21,
    );
    fan(rim, point(x, y - 0.48 * w, z, 0x903757), true);
    join(rim, upper);
    fan(upper, point(x + 0.1 * w, y + w * 0.56, z, 0xffebde));
  }
  function cherry(h: number, hand: number) {
    socket(0.89, 0x84585c, 0xf0a86a);
    const bend: XYZ = [hand * 0.22, h * 0.38, 0.03],
      fork: XYZ = [-hand * 0.12, h * 0.59, -0.04];
    bough([0, 0.1, 0], bend, 0.245, 0.16, 0x5e3935);
    bough(bend, fork, 0.18, 0.144, 0x653238);
    const seed = rand();
    for (let i = 0; i < 5; i++) {
      const a = seed + i * 2.4;
      const x = Math.sin(a) * h * 0.39,
        z = Math.cos(a) * 0.93 - 0.19;
      const elbow: XYZ = [x * 0.69, h * (0.64 + i * 0.046), z * 0.5];
      // Even the lowest canopy reaches over the walk above head height.
      const high = h * (0.845 + i * 0.048);
      bough(fork, elbow, 0.123, 0.066, 0x6e3842);
      bough(elbow, [x, high, z], 0.073, 0.024, 0x80464d);
      blossom(x, high, z, 0.85 + rand() * 0.48, i % 2 ? 0xffc7c0 : 0xff9db1);
      if (i % 2 === 0) blossom(x * 0.72, high - 0.31, z + 0.38, 0.63, 0xffb4ae);
    }
    blossom(fork[0], h + 0.45, 0, 1.26, 0xffd7ca);
  }
  function lantern() {
    lathe(
      [
        [-0.52, 0.36, basalt],
        [0.17, 0.39, slate],
        [0.24, 0.19, 0x897a70],
        [0.94, 0.13, 0xc4ab8e],
        [1.02, 0.39, slate],
        [1.1, 0.25, brass],
        [1.54, 0.24, 0xfffacf],
        [1.56, 0.59, basalt],
        [1.84, 0.14, slate],
        [2.04, 0.045, brass],
      ],
      4,
    );
    for (const sign of [-1, 1]) {
      const x = sign * 0.17;
      bough([x, 1.04, -0.17], [x, 1.55, -0.17], 0.023, 0.029, basalt);
    }
  }
  function cypress(h: number) {
    socket(0.63, 0x9e765b, brass);
    bough([0, 0.17, 0], [0, h * 0.64, 0], 0.127, 0.046, 0x563624);
    let last: number[] | undefined;
    for (const [level, w, color] of [
      [0.14, 0.06, 0x653829],
      [0.28, 0.128, 0xb55323],
      [0.51, 0.142, 0xe58120],
      [0.76, 0.082, 0xffbc26],
      [0.92, 0.043, 0xfbc447],
    ]) {
      const ring = loop(9, (s, c) =>
        point(
          h * (s * w * (rand() * 0.38 + 0.8) + level * 0.04),
          h * (level + rand() * 0.069),
          0.04 + c * Math.min(0.49, h * w * 0.72),
          color,
          0.54 + rand() * 0.51,
        ),
      );
      if (last) join(last, ring);
      else fan(ring, point(0, h * 0.095, 0, 0x844424), true);
      last = ring;
    }
    fan(last!, point(h * 0.042, h * 1.07, 0, 0xffdf73));
  }
  function cloister(
    bridge: (typeof bridges)[number],
    center: number,
    count: number,
  ) {
    const span = 0.32,
      r = bridge.radius + 0.54;
    const sandstone = 0xeabf82,
      limestone = 0xffe4b3;
    for (let j = 0; j <= count; j++) {
      const angle = center + span * (j - count / 2);
      site(bridge, angle, 0.54);
      lathe(
        [
          [-0.5, 0.43, bronze],
          [0.28, 0.42, limestone],
          [0.44, 0.26, bronze],
          [2.55, 0.21, sandstone],
          [2.69, 0.36, limestone],
          [2.78, 0.35, brass],
        ],
        6,
      );
      if (j === count) break;
      site(bridge, angle + span / 2, r * Math.cos(span / 2) - bridge.radius);
      const half = r * Math.sin(span / 2);
      let last: number[] | undefined;
      // Chord between neighbouring column centres. A dark soffit and
      // gold key make each opening recognizable from the approach.
      for (let k = 0; k <= 12; k++) {
        const a = (Math.PI * k) / 12;
        const edge = (w: number, z: number, c: number) =>
          point(
            -Math.cos(a) * (half + w),
            2.72 + Math.sin(a) * (half + w),
            z,
            c,
          );
        const slice = [
          edge(-0.17, -0.14, bronze),
          edge(0.17, -0.14, k === 6 ? brass : limestone),
          edge(0.17, 0.14, sandstone),
          edge(-0.17, 0.14, bronze),
        ];
        if (last) join(last, slice);
        last = slice;
      }
      lathe(
        [
          [half + 2.41, 0.105, bronze],
          [half + 2.98, 0.25, brass],
          [half + 3.08, 0.08, limestone],
        ],
        4,
      );
    }
  }

  function agave(size: number) {
    socket(0.68, 0x944021, 0xf59847);
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4,
        s = Math.sin(a),
        c = Math.cos(a),
        u = i / 17;
      const width = size * (0.135 - 0.05 * u);
      const tip = size * (1.04 - u * 0.74);
      const h = size * (0.33 + u * 0.94);
      function leaf(t: number, y: number, x: number, color: number) {
        const r = t * tip;
        return point(
          r * s + x * c,
          0.15 + y * h,
          (r * c - x * s) * 0.34,
          color,
        );
      }
      const far = leaf(1, 1, 0, 0xf6b45f);
      const root = leaf(0, 0, 0, 0x174441);
      const ridge = leaf(0.57, 0.42, 0, 0x5ac1a5);
      const left = leaf(0.53, 0.65, width, 0xbfe898);
      const right = leaf(0.53, 0.65, -width, 0x7bafa2);
      indices.push(
        root,
        left,
        ridge,
        ridge,
        left,
        far,
        root,
        ridge,
        right,
        ridge,
        far,
        right,
      );
    }
  }
  function scoop(h: number, hand: number) {
    lathe(
      [
        [-0.65, 0.49, slate],
        [0.19, 0.5, 0xd15023],
        [0.27, 0.26, brass],
        [0.48, 0.24, slate],
        [h - 0.45, 0.24, bronze],
        [h - 0.4, 0.3, brass],
        [h - 0.29, 0.3, 0xcc5127],
        [h, 0.26, bronze],
      ],
      8,
    );
    // Sweep a bell from the vertical socket into the prevailing wind,
    // then return down the inside to a dark recessed throat.
    const neck = (a: number, x: number, r: number, color: number) =>
      loop(10, (s, c, i) => {
        const across = r * c;
        const along = r * s * Math.cos(a) + x;
        return point(
          hand * along * 0.8 + across * 0.6,
          h + Math.sin(a) * (0.61 - r * s),
          -0.6 * along + across * 0.8 * hand,
          color,
          i % 2 ? 0.79 : 1,
        );
      });
    let previous = neck(0, 0, 0.257, bronze);
    for (const [a, d, r, color] of [
      [0.55, 0.082, 0.28, 0xd27734],
      [1.07, 0.29, 0.36, bronze],
      [Math.PI / 2, 0.61, 0.55, 0xe2772a],
      [Math.PI / 2, 0.89, 0.71, brass],
      [Math.PI / 2, 0.9, 0.59, 0xffd28b],
      [Math.PI / 2, 0.67, 0.47, 0x1a202d],
    ]) {
      const ring = neck(a, d, r, color);
      join(previous, ring);
      previous = ring;
    }
    fan(previous, point(hand * 0.38, h + 0.61, -0.285, 0x090d13));
  }
  function fir(h: number) {
    socket(0.86, 0x4e6682, 0x8fd3d9);
    bough([0, 0.11, 0], [0, h * 0.94, 0], 0.148, 0.05, 0x66453a);
    for (let j = 0; j < 5; j++) {
      const span = (0.243 - j * 0.033) * h,
        base = (0.17 + j * 0.16) * h;
      const rim = loop(
        14,
        (s, c, i) => {
          const r = span * (i % 2 ? 0.72 : 1) * (0.88 + rand() * 0.17);
          return point(
            s * r,
            base + span * (rand() * 0.23 + (i % 2 ? 0.15 : 0)),
            c * Math.min(base < 2.36 ? 0.45 : 1.25, r * 0.78),
            i % 2 ? 0x0b4e58 : 0x2f8589,
            0.65 + rand() * 0.34,
          );
        },
        j * 0.32,
      );
      fan(rim, point(0, base + 0.08 * h, 0, 0x10314b), true);
      fan(
        rim,
        point(
          0.07,
          base + (j === 4 ? 0.28 : 0.34) * h,
          0,
          j === 4 ? 0xc2f1f9 : 0x7bbebe,
        ),
      );
    }
  }
  function geode(scale: number) {
    socket(0.8, slate, 0x75aecf);
    for (const side of [-1, 0, 1]) {
      const h = scale * (side === 0 ? 1 : side === 1 ? 0.64 : 0.43);
      const w = side === 0 ? 0.26 : 0.18;
      const tint = side === 0 ? 0x138ae8 : 0x5361c4;
      const cap = side === 0 ? 0x8af5ff : 0x94cbff;
      const ridge = h * 0.77;
      // Duplicate the edges here only. Each prism face has its own
      // normal and the adjacent facets catch different sky reflections.
      for (let i = 0; i < 5; i++) {
        const edge = (k: number, top: boolean) => {
          const a = (tau * k) / 5;
          return point(
            side * (top ? 0.74 : 0.32) + w * Math.sin(a),
            top ? ridge : 0.14,
            w * Math.cos(a),
            top ? cap : tint,
            i % 2 ? 0.61 : 1,
          );
        };
        const a = edge(i, false),
          b = edge(i + 1, false),
          c = edge(i, true),
          d = edge(i + 1, true);
        const peak = point(side * 0.84, h, 0, 0xe4ffff);
        indices.push(a, b, c, b, d, c, c, d, peak);
      }
    }
  }
  // Loose leaf sprays, short enough to walk through. Keep the bridge
  // axis clear even where a causeway flares into the island.
  function margin(bridge: (typeof bridges)[number], base: number, tip: number) {
    for (let i = 0; i < 36; i++) {
      const a = 0.31 + ((tau - 0.62) * (i + rand())) / 36;
      site(bridge, a, -0.13 - rand() * 0.68);
      const skew = rand() - 0.5;
      for (let j = 0; j < 6; j++) {
        const x = j * 0.12 + rand() * 0.07 - 0.35;
        const z = rand() * 0.22;
        const y = 0.025 + rand() * 0.135;
        const a = point(x - 0.044, deckY, z, base),
          b = point(x + 0.044, deckY, z - 0.05, base);
        const c = point(
          x + skew * 0.19,
          y,
          z - 0.12 - rand() * 0.18,
          tip,
          0.66 + rand() * 0.34,
        );
        indices.push(a, b, c);
      }
    }
  }
  for (const bridge of bridges) {
    switch (bridge.site.id) {
      case "desk":
        for (const a of [-2.68, -1.72, -0.86, 0.57, 1.5, 2.45]) {
          site(bridge, a, 0.52);
          cherry(3.77 + rand() * 1.49, Math.sign(a));
        }
        for (const a of [-2.16, -0.37, 0.89, 1.96]) {
          site(bridge, a);
          lantern();
        }
        margin(bridge, 0x4e5434, 0xffa8ae);
        break;
      case "plaza":
        cloister(bridge, -1.06, 3);
        cloister(bridge, 1.22, 3);
        cloister(bridge, Math.PI, 2);
        for (const a of [-2.48, -2.2, -1.84, -0.34, 0.42, 0.58, 2.05, 2.42]) {
          site(bridge, a, 0.58);
          cypress(3.52 + rand() * 2.46);
        }
        margin(bridge, 0x664332, 0xffb43b);
        break;
      case "lab":
        for (const a of [-2.42, -0.92, -0.58, 0.74, 2.14]) {
          site(bridge, a, 0.54);
          scoop(2.57 + rand() * 2.02, Math.sign(a));
        }
        for (const a of [
          -2.78, -2.1, -1.75, -1.27, -0.32, 0.36, 1.12, 1.48, 1.81, 2.56, 3.04,
        ]) {
          site(bridge, a, 0.58);
          agave(0.74 + rand() * 0.56);
        }
        margin(bridge, 0x224d4d, 0x91cab0);
        break;
      case "sky":
        for (const a of [
          -2.98, -2.66, -1.82, -1.13, -0.84, 0.37, 1.07, 1.84, 2.13, 2.55,
        ]) {
          site(bridge, a, 0.57);
          fir(3.63 + rand() * 2.9);
        }
        for (const a of [-2.23, -1.49, -0.39, 0.72, 1.49, 2.93]) {
          site(bridge, a);
          geode(1.43 + rand() * 1.75);
        }
        margin(bridge, 0x29304e, 0x84d9fc);
        break;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Uint8BufferAttribute(colors, 3, true));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Reuse the final compact normal format during the static bake.
  const normals = geo.getAttribute("normal");
  const packed = new T.Int16BufferAttribute(normals.count * 3, 3, true);
  for (let i = 0; i < normals.count; i++)
    packed.setXYZ(i, normals.getX(i), normals.getY(i), normals.getZ(i));
  geo.setAttribute("normal", packed);
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.72,
    metalness: 0.08,
  });
  material.name = "Island gardens";
  land.add(new T.Mesh(geo, material));
  return gardenSight(material);
}
export function gardenSight(
  material: T.MeshStandardMaterial | T.MeshLambertMaterial,
) {
  // Pull back just the foliage between the lens and the traveller.
  // A stippled edge keeps depth writes and all four islands in one batch.
  // Clipping the camera arm against every branch would change its pitch
  // even when looking through a gap between trees.
  const focus = new T.Vector3();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.gardenFocus = { value: focus };
    shader.fragmentShader =
      "uniform vec3 gardenFocus;\n" +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
      if (vViewPosition.z < gardenFocus.z && gardenFocus.z > 0.1 && gardenFocus.z < 12.) {
        float t = vViewPosition.z / gardenFocus.z;
        vec2 d = vViewPosition.xy - gardenFocus.xy * t;
        // Cover the shoulders, including the slanted view down from above.
        d.y = max(0., abs(d.y - .52*t) - .58*t);
        float r2 = dot(d,d);
        if (r2 < 2.56) {
          float noise = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
          if (smoothstep(.42,2.56,r2) <= noise) discard;
        }
      }`,
      );
  };
  return (camera: T.Camera, target: T.Vector3) => {
    focus.copy(target).applyMatrix4(camera.matrixWorldInverse).negate();
  };
}
