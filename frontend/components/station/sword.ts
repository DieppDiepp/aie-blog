import * as T from "three";
import { bake, group, part } from "./parts";

// A lenticular blade with a recessed navy fuller, two enamel quillons
// and an amber lamp in the guard. The fist is the origin, +Z is the tip.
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
  const navy = 0x18294b,
    brass = 0xf5ae43,
    ivory = 0xffefc3,
    ember = 0xff8a1d,
    mint = 0x9affff;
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
  function grip(z: number, r: number, h: number, tint: number) {
    add(new T.CylinderGeometry(r, r, h, 10), tint, 0, 0, z).rotation.x =
      Math.PI / 2;
  }
  grip(-0.018, 0.019, 0.267, navy);
  for (let i = 0; i < 9; i++)
    grip(-0.123 + i * 0.027, 0.02, 0.005, i % 3 ? 0x845235 : brass);
  grip(-0.142, 0.031, 0.035, brass);
  grip(0.103, 0.031, 0.044, brass);
  add(new T.OctahedronGeometry(0.04), navy, 0, 0, -0.169).scale.z = 1.41;
  add(new T.OctahedronGeometry(0.022), mint, 0, 0, -0.203, true);
  // Mirrored strips keep a hard highlight on either edge even when
  // the wrist rolls. Join the last two bevels to a single angular point.
  const profile = [
    [0.128, 0.039, 0.015],
    [0.193, 0.057, 0.018],
    [0.255, 0.039, 0.013],
    [0.653, 0.032, 0.009],
    [0.742, 0.026, 0.008],
    [tip, 0, 0],
  ];
  const ridge = [
    [0, 1],
    [0.16, 0.93],
    [0.27, 0.9],
    [0.8, 0.36],
    [1, 0],
  ];
  for (const side of [-1, 1])
    for (const face of [-1, 1]) {
      const colors = [
        navy,
        mint,
        side === face ? 0x92b8d5 : 0xe5f5ff,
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
  for (const s of [-1, 1]) {
    add(
      new T.BoxGeometry(0.145, 0.035, 0.049),
      brass,
      0.071 * s,
      0,
      0.123,
    ).rotation.y = -s * 0.23;
    add(
      new T.BoxGeometry(0.09, 0.037, 0.038),
      navy,
      0.115 * s,
      0,
      0.166,
    ).rotation.y = -s * 0.95;
    add(new T.OctahedronGeometry(0.031), ivory, 0.143 * s, 0, 0.203).scale.z =
      1.59;
    add(
      new T.BoxGeometry(0.067, 0.041, 0.011),
      ember,
      0.112 * s,
      0,
      0.166,
      true,
    ).rotation.y = -s * 0.95;
  }
  for (const [z, r, tint] of [
    [0.134, 0.069, brass],
    [0.141, 0.057, navy],
    [0.147, 0.034, ember],
  ]) {
    const stone = add(
      new T.OctahedronGeometry(r),
      tint,
      0,
      0,
      z,
      tint === ember,
    );
    stone.scale.set(
      1,
      0.83 + (tint === ember ? 0.95 : tint === navy ? 0.18 : 0),
      1.42,
    );
  }
  bake(mount, "painted");
  mount.scale.setScalar(1.14);
  return mount;
}
