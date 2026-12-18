import * as T from "three";
import { bake, group, part } from "./parts";

// Meridian. The fist is the origin, +Z is the tip.
export const tip = 0.835;
export function sword(body: T.Group) {
  const mount = group(body);
  mount.name = "Meridian";
  const metal = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.44,
    roughness: 0.26,
  });
  const glow = new T.MeshBasicMaterial({ vertexColors: true });
  const navy = 0x172852,
    brass = 0xffc467,
    ivory = 0xfff2c9,
    mint = 0x91faff;
  function add(
    geometry: T.BufferGeometry,
    color: number,
    x = 0,
    y = 0,
    z = 0,
    lit = false,
  ) {
    geometry.deleteAttribute("uv");
    const paint = new T.Color(color);
    const attribute = new T.BufferAttribute(
      new Uint16Array(geometry.attributes.position.count * 3),
      3,
      true,
    );
    for (let i = 0; i < attribute.count; i++)
      attribute.setXYZ(i, paint.r, paint.g, paint.b);
    geometry.setAttribute("color", attribute);
    return part(mount, geometry, lit ? glow : metal, x, y, z);
  }
  function grip(z: number, r: number, h: number, tint: number, taper = 1) {
    add(
      new T.CylinderGeometry(r * taper, r, h, 8, 1, h < 0.01),
      tint,
      0,
      0,
      z,
    ).rotation.x = Math.PI / 2;
  }
  grip(-0.018, 0.019, 0.267, navy);
  for (let i = 0; i < 9; i++)
    grip(-0.123 + i * 0.027, 0.02, 0.005, i % 3 ? 0x7997ca : brass);
  grip(-0.142, 0.031, 0.035, brass, 0.72);
  grip(0.103, 0.023, 0.044, brass, 1.56);
  add(new T.OctahedronGeometry(0.038), brass, 0, 0, -0.165).scale.z = 1.48;
  add(new T.OctahedronGeometry(0.032), navy, 0, 0, -0.182).scale.z = 1.36;
  add(new T.OctahedronGeometry(0.025), mint, 0, 0, -0.198, true).scale.z = 1.24;
  // Mirrored strips keep a hard highlight on either edge even when
  // the wrist rolls. Join the last two bevels to a single angular point.
  const profile = [
    [0.128, 0.039, 0.015],
    [0.193, 0.053, 0.018],
    [0.245, 0.038, 0.014],
    [0.284, 0.044, 0.013],
    [0.344, 0.036, 0.012],
    [0.634, 0.026, 0.009],
    [0.691, 0.031, 0.009],
    [0.746, 0.021, 0.008],
    [tip, 0, 0],
  ];
  const ridge = [
    [0, 1],
    [0.13, 0.93],
    [0.31, 0.9],
    [0.78, 0.36],
    [1, 0],
  ];
  for (const side of [-1, 1])
    for (const face of [-1, 1]) {
      const colors = [
        navy,
        mint,
        side === face ? 0x688cce : 0xc6e7ff,
        0xfff9e6,
      ];
      for (let j = 0; j < 4; j++) {
        const pos: number[] = [],
          index: number[] = [];
        for (let i = 0; i < profile.length; i++) {
          const [z, w, h] = profile[i];
          for (const k of [j, j + 1]) {
            const [u, v] = ridge[k];
            pos.push(u * w * side, v * h * face, z);
          }
          const a = i * 2;
          if (i) {
            index.push(a - 2, a, a - 1);
            if (w) index.push(a - 1, a, a + 1);
          }
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
        geo.setIndex(side === face ? index : index.reverse());
        geo.computeVertexNormals();
        add(geo, colors[j], 0, 0, 0, j === 1 || j === 3);
      }
    }
  // Slip two swept prongs through the collar. A hollow centre between
  // the waves reads at a distance, with the cutting edge echoed in gold.
  // Sections in millimetres: x, z, half width, height of the raised ridge.
  type Section = [number, number, number, number];
  function vane(path: Section[], edge: number, inside: number, lit = false) {
    for (const rim of [-1, 1]) {
      const pos: number[] = [],
        indices: number[] = [];
      for (const side of [-1, 1])
        for (const face of [-1, 1]) {
          for (let i = 0; i < path.length; i++) {
            const [x, z, w, h] = path[i];
            const a = path[Math.max(0, i - 1)],
              b = path[Math.min(i + 1, path.length - 1)];
            const dx = b[0] - a[0],
              dz = b[1] - a[1];
            const offset = (rim * w) / Math.hypot(dx, dz);
            const k = pos.length / 3;
            pos.push(
              side * (x + offset * dz),
              0,
              z - offset * dx,
              side * x,
              face * h,
              z,
            );
            if (!i) continue;
            const flip = side * face * rim < 0;
            if (path[i - 1][2])
              indices.push(k - 2, flip ? k : k - 1, flip ? k - 1 : k);
            if (w) indices.push(k - 1, flip ? k : k + 1, flip ? k + 1 : k);
          }
        }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      geo.scale(0.001, 0.001, 0.001);
      geo.setIndex(indices);
      geo.computeVertexNormals();
      add(geo, rim > 0 ? edge : inside, 0, 0, 0, lit);
    }
  }
  vane(
    [
      [20, 105, 13, 15],
      [48, 106, 17, 16],
      [80, 120, 14, 15],
      [104, 150, 11, 12],
      [118, 188, 9, 10],
      [135, 215, 7, 8],
      [163, 239, 0, 0],
    ],
    brass,
    ivory,
  );
  vane(
    [
      [24, 172, 11, 14],
      [56, 147, 12, 14],
      [82, 137, 9, 10],
      [107, 137, 8, 9],
      [132, 147, 6, 6],
      [158, 168, 0, 0],
    ],
    navy,
    brass,
  );
  vane(
    [
      [33, 160, 5, 18],
      [56, 140, 5, 17],
      [81, 129, 4, 16],
      [101, 143, 3, 15],
      [116, 182, 0, 0],
    ],
    0x4770de,
    mint,
    true,
  );
  // Two bright pinions flare back towards the blade, repeating the
  // silver and glacier blue of the visitor's hair.
  vane(
    [
      [36, 183, 8, 12],
      [68, 186, 13, 10],
      [84, 200, 10, 9],
      [90, 225, 6, 6],
      [86, 256, 0, 0],
    ],
    ivory,
    0x6696ca,
  );
  vane(
    [
      [35, 189, 5, 14],
      [62, 202, 6, 9],
      [69, 226, 4, 6],
      [60, 285, 0, 0],
    ],
    mint,
    0x5074db,
    true,
  );
  // The elongated setting frames a sapphire which reads on both faces.
  for (const [z, w, h, l, color, lit] of [
    [146, 62, 26, 94, brass, 0],
    [153, 52, 34, 84, navy, 0],
    [159, 45, 46, 74, ivory, 0],
    [160, 38, 58, 65, 0x3372dd, 1],
    [162, 26, 72, 44, mint, 1],
    [262, 15, 24, 49, brass, 0],
    [266, 10, 27, 37, ivory, 1],
    [332, 9, 18, 17, mint, 1],
    [371, 6, 16, 12, ivory, 1],
    [403, 5, 15, 10, mint, 1],
    [694, 10, 15, 39, ivory, 1],
  ]) {
    add(
      new T.OctahedronGeometry(0.001),
      color,
      0,
      0,
      z * 0.001,
      !!lit,
    ).scale.set(w, h, l);
  }
  for (const sign of [-1, 1]) {
    add(
      new T.OctahedronGeometry(0.013),
      mint,
      sign * 0.098,
      0,
      0.176,
      true,
    ).scale.set(0.72, 1, 1.58);
  }
  // Only the metal needs normals. The unlit inlay keeps colour and position.
  bake(mount, "compact");
  mount.scale.setScalar(1.14);
  return mount;
}
