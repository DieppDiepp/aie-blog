import * as T from "three";
import { bake, box, drum, group, lit, metal, part } from "./parts";

// One replaceable glass insert. Bake all the etched lines into its colour map
// so even the finest divisions fade into the mip chain at grazing angles.
function glass() {
  const w = 1536,
    h = 448;
  const pixels = new Uint8Array(w * h * 4);
  const grid = (n: number, pitch: number) =>
    Math.abs(n - pitch * Math.round(n / pitch));
  // All the graduations repeat on the two axes. Compute each column's
  // spacing once, instead of rounding four times per texel on room entry.
  const major = new Float32Array(w),
    minor = new Float32Array(w),
    tick = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const x = Math.abs(i + 0.5 - w / 2);
    major[i] = grid(x, 64);
    minor[i] = grid(x, 16);
    tick[i] = grid(x, 8);
  }
  for (let j = 0; j < h; j++) {
    const y = Math.abs(j + 0.5 - h / 2),
      b = grid(y, 64),
      row = grid(y, 16),
      mark = grid(y, 8);
    for (let i = 0; i < w; i++) {
      const x = Math.abs(i + 0.5 - w / 2),
        a = major[i];
      const sheen = Math.max(0, 1 - Math.abs(i + 0.42 * j - 560) / 540);
      const light = 13 * sheen + (12 * j) / h;
      let r = 34 + light,
        g = 50 + light,
        bv = 64 + light;
      if (y < 193 && x < 737) {
        const line =
          Math.min(a, b) < 1 ? 40 : Math.min(minor[i], row) < 1 ? 11 : 0;
        r += line;
        g += line;
        bv += line;
        if ((a < 1 && b < 6) || (b < 1 && a < 6)) {
          r = 215;
          g = 218;
          bv = 206;
        }
        if (y < 1.5 && minor[i] < 6) {
          r = 247;
          g = 181;
          bv = 92;
        }
      } else {
        const depth = y >= 193 ? y - 193 : x - 737;
        const long = (y >= 193 ? a : b) < 1.5;
        if (
          depth < 2 ||
          (depth > 5 &&
            (long ? depth < 24 : (y >= 193 ? tick[i] : mark) < 1 && depth < 14))
        ) {
          r = long ? 255 : 175;
          g = long ? 181 : 192;
          bv = long ? 81 : 195;
        }
      }
      const k = (j * w + i) * 4;
      pixels[k] = r;
      pixels[k + 1] = g;
      pixels[k + 2] = bv;
      pixels[k + 3] = 255;
    }
  }
  const map = new T.DataTexture(pixels, w, h);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return new T.MeshBasicMaterial({ map });
}

// Chamfered sheet metal with a narrow highlight along the folded edge.
function shell(
  parent: T.Group,
  paint: T.Material,
  width: number,
  depth: number,
  top: number,
  height: number,
  cut: number,
) {
  const x = width / 2 - 0.012,
    z = depth / 2 - 0.012;
  const shape = new T.Shape();
  shape.moveTo(x - cut, z);
  shape.lineTo(-x + cut, z);
  shape.lineTo(-x, z - cut);
  shape.lineTo(-x, -z + cut);
  shape.lineTo(-x + cut, -z);
  shape.lineTo(x - cut, -z);
  shape.lineTo(x, -z + cut);
  shape.lineTo(x, z - cut);
  shape.closePath();
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: height - 0.024,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  geometry.rotateX(-Math.PI / 2);
  part(parent, geometry, paint, 0, top - height + 0.012, 0);
}

export function createTable(): T.Group {
  const table = new T.Group();
  const ivory = metal(0xffeed1, 0.21, 0.4),
    steel = metal(0x96a1a9, 0.42, 0.32);
  const ink = metal(0x19252d, 0.3, 0.52),
    black = lit(0x0b131e);
  const brass = metal(0xe09a46, 0.38, 0.32),
    orange = metal(0xf6611c, 0.16, 0.36);
  const amber = lit(0xffb246),
    mint = lit(0x8ef9ed),
    white = lit(0xfff3c8);
  shell(table, ink, 13.16, 4.08, -0.42, 0.16, 0.37);
  shell(table, steel, 13.36, 4.3, -0.36, 0.095, 0.32);
  shell(table, ink, 13.49, 4.42, -0.12, 0.26, 0.27);
  shell(table, ivory, 13.6, 4.6, -0.052, 0.104, 0.24);
  shell(table, brass, 12.24, 3.62, -0.03, 0.057, 0.072);
  shell(table, ink, 12.13, 3.56, -0.012, 0.04, 0.048);
  const insert = new T.PlaneGeometry(12, 3.5);
  insert.rotateX(-Math.PI / 2);
  part(table, insert, glass(), 0, 0, 0);
  for (const side of [-1, 1]) {
    const end = group(table);
    if (side === -1) end.rotation.y = Math.PI;
    // Twin service hatches, with a protected copper bus on the outer edge.
    for (const z of [-1.33, 1.33]) {
      box(end, steel, 6.42, -0.045, z, 0.43, 0.038, 1.03);
      for (const dz of [-0.39, 0.39])
        drum(end, ink, 6.42, -0.022, z + dz, 0.055, 0.017, 6);
      for (let i = -2; i <= 2; i++)
        box(
          end,
          ink,
          6.42,
          -0.021,
          z + i * 0.107,
          0.26,
          0.012,
          0.045,
        ).rotation.y = 0.28;
    }
    box(end, ink, 6.43, -0.039, 0, 0.45, 0.05, 1.41);
    box(end, orange, 6.43, -0.017, 0, 0.34, 0.027, 1.22);
    for (let i = -1; i <= 1; i++)
      box(end, white, 6.43, -0.002, 0.17 * i, 0.22, 0.004, 0.073).rotation.y =
        -0.37;
    box(end, brass, 6.717, -0.26, 0, 0.068, 0.09, 3.48);
    for (const z of [-1.57, 1.57]) {
      box(end, orange, 6.72, -0.25, z, 0.14, 0.28, 0.39);
      box(end, ink, 6.789, -0.25, z, 0.018, 0.114, 0.22);
    }
    // A removable front panel repeated on the far side.
    for (const x of [-5.56, -3.24, 3.24, 5.56]) {
      box(end, ivory, x, -0.265, 2.22, 1.65, 0.242, 0.11);
      box(end, ink, x, -0.265, 2.277, 1.39, 0.14, 0.013);
      for (let k = -5; k <= 5; k++)
        box(
          end,
          steel,
          x + k * 0.115,
          -0.265,
          2.288,
          0.037,
          0.124,
          0.018,
        ).rotation.z = -0.3;
    }
    box(end, black, 0, -0.27, 2.219, 4.48, 0.217, 0.033);
    box(end, amber, 0, -0.226, 2.239, 4.17, 0.032, 0.018);
    for (const x of [-4.39, 4.39]) {
      box(end, orange, x, -0.265, 2.231, 0.488, 0.263, 0.117);
      box(end, ink, x, -0.26, 2.29, 0.3, 0.12, 0.009);
      box(end, amber, x, -0.26, 2.296, 0.195, 0.04, 0.005);
    }
    for (let k = -9; k <= 9; k++)
      box(
        end,
        k % 5 === 0 ? mint : steel,
        k * 0.207,
        -0.315,
        2.239,
        0.127,
        0.047,
        0.012,
      );
    box(end, ink, 0, -0.044, 2.03, 11.92, 0.031, 0.335);
    for (const sign of [-1, 1]) {
      box(end, brass, sign * 4.41, -0.022, 2.03, 2.83, 0.016, 0.038);
      for (let k = 0; k < 6; k++) {
        box(
          end,
          k === 0 ? amber : mint,
          sign * (3.23 + k * 0.164),
          -0.015,
          2.032,
          0.104,
          0.026,
          0.091,
        );
      }
      for (const x of [4.66, 5.15, 5.64]) {
        drum(end, steel, sign * x, -0.015, 2.03, 0.146, 0.031, 16);
        drum(end, ink, sign * x, 0.008, 2.03, 0.118, 0.054, 16);
        box(
          end,
          white,
          sign * x,
          0.036,
          1.975,
          0.025,
          0.005,
          0.091,
        ).rotation.y = 0.28;
      }
      box(end, steel, sign * 1.75, -0.026, 2.03, 1.88, 0.013, 0.22);
      box(end, black, sign * 1.75, -0.018, 2.03, 1.69, 0.015, 0.065);
      box(
        end,
        orange,
        sign * (1.77 + sign * 0.37),
        -0.003,
        2.03,
        0.184,
        0.059,
        0.228,
      );
    }
    for (let k = -1; k <= 1; k++)
      box(end, amber, k * 0.169, -0.022, 2.03, 0.089, 0.016, 0.215).rotation.y =
        -0.42;
  }
  bake(table);
  return table;
}
