import * as T from "three";
import { packNormals, surfaceNormals } from "./float-xyz";
import { stitchBands } from "./stitch-bands";

// Rigid finishes share the last byte of the traveller's tailoring stream.
type Finish = 90 | 91 | 92 | 93 | 101 | 102;
type Profile = [along: number, radius: number, paint: number][];
type Axis = "front" | "left" | "right" | "top" | "bottom";

export function surveyGuide() {
  const points: number[] = [],
    colors: number[] = [],
    tags: number[] = [];
  const faces: number[] = [],
    bands: [number, number, number][] = [];
  const tint = new T.Color();
  function vertex(x: number, y: number, z: number, finish: Finish) {
    points.push(x, y, z);
    colors.push(
      Math.round(tint.r * 65535),
      Math.round(tint.g * 65535),
      Math.round(tint.b * 65535),
    );
    tags.push(0, 0, 0, finish);
  }

  // All profiles divide a turn into 8, 10, 12 or 20 parts. Reuse the
  // same directions across rings, mirrored bearings and the nozzle.
  const circle = new Float64Array(240);
  for (let i = 0; i < 120; i++) {
    circle[2 * i] = Math.cos((i * Math.PI) / 60);
    circle[2 * i + 1] = Math.sin((i * Math.PI) / 60);
  }

  // Turn each open profile in the guide's own coordinates. Keep a
  // single vertex at each pole and omit the faces buried under a seal.
  function turn(
    axis: Axis,
    finish: Finish,
    n: 8 | 10 | 12 | 20,
    profile: Profile,
  ) {
    const first = profile[0][1] ? 0 : 1;
    const last = profile.length - (profile[profile.length - 1][1] ? 1 : 2);
    bands.push([n, last - first, faces.length + first * 3 * n]);
    let previous = points.length / 3;
    for (let i = 0; i < profile.length; i++) {
      const [z, r, color] = profile[i];
      const start = points.length / 3;
      tint.setHex(color);
      for (let j = 0; j < (r ? n : 1); j++) {
        const k = (j * 240) / n;
        const x = r * circle[k],
          y = r * circle[k + 1];
        if (axis === "front") vertex(x, y, z, finish);
        if (axis === "left") vertex(-z, y, x, finish);
        if (axis === "right") vertex(z, y, -x, finish);
        if (axis === "top") vertex(x, z, -y, finish);
        if (axis === "bottom") vertex(x, -z, y, finish);
      }
      if (!i) continue;
      const pole = !profile[i - 1][1];
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        if (pole) faces.push(previous, start + k, start + j);
        else if (!r) faces.push(previous + j, previous + k, start);
        else {
          faces.push(previous + j, previous + k, start + k);
          faces.push(previous + j, start + k, start + j);
        }
      }
      previous = start;
    }
  }

  const ivory = 0xfff4da,
    ink = 0x17212f,
    brass = 0xffbd68;
  turn("front", 93, 20, [
    [-0.195, 0, 0xc5bda9],
    [-0.17, 0.09, 0xe7dbbc],
    [-0.108, 0.157, ivory],
    [-0.018, 0.19, ivory],
    [0.058, 0.182, ivory],
    [0.093, 0.165, 0xebdac3],
    [0.112, 0.14, 0x665342],
  ]);
  turn("front", 92, 20, [
    [0.09, 0.151, ink],
    [0.107, 0.159, 0x8a633e],
    [0.117, 0.159, brass],
    [0.126, 0.15, ink],
    [0.165, 0.147, 0x344352],
    [0.185, 0.14, 0x101523],
    [0.196, 0.125, 0xc48c53],
    [0.195, 0.107, ink],
  ]);
  turn("front", 101, 20, [
    [0.194, 0.112, 0x070f19],
    [0.216, 0.102, 0x08131b],
    [0.23, 0.069, 0x092134],
    [0.237, 0.038, 0x0b2534],
    [0.239, 0, 0x0d2934],
  ]);
  for (const side of ["left", "right"] as const)
    turn(side, 91, 10, [
      [0.145, 0.071, ink],
      [0.176, 0.083, 0x54483f],
      [0.197, 0.073, 0xe8d6b1],
      [0.205, 0.062, ivory],
      [0.206, 0, ivory],
    ]);
  turn("bottom", 91, 12, [
    [0.126, 0.111, ink],
    [0.159, 0.115, 0x544634],
    [0.182, 0.097, ink],
    [0.202, 0.074, 0xd08348],
    [0.202, 0.041, ink],
  ]);
  turn("bottom", 102, 10, [
    [0.197, 0.046, 0xffb940],
    [0.213, 0.038, 0xfffcce],
    [0.229, 0.015, 0xffbd55],
    [0.26, 0, 0xff6f18],
  ]);
  turn("top", 91, 8, [
    [0.154, 0.067, ink],
    [0.186, 0.061, brass],
    [0.202, 0, ink],
  ]);

  // A swept enamel blade with its own edge normals. Keep the orange
  // lacquer out of the dark underside of the mounting bracket.
  const outline = [
    [-0.059, 0.188],
    [0.122, 0.188],
    [0.063, 0.268],
    [0.046, 0.277],
    [-0.118, 0.277],
    [-0.121, 0.268],
  ];
  const n = outline.length;
  for (const sign of [-1, 1]) {
    const start = points.length / 3;
    tint.setHex(0xff6015);
    for (const [x, y] of outline) vertex(x, y, sign * 0.012, 90);
    for (let j = 2; j < n; j++) {
      if (sign > 0) faces.push(start, start + j - 1, start + j);
      else faces.push(start, start + j, start + j - 1);
    }
  }
  for (let j = 0; j < n; j++) {
    const start = points.length / 3;
    const [x, y] = outline[j],
      [u, v] = outline[(j + 1) % n];
    tint.setHex(y > 0.26 ? brass : 0x932b0c);
    vertex(x, y, -0.012, 90);
    vertex(u, v, -0.012, 90);
    vertex(u, v, 0.012, 90);
    vertex(x, y, 0.012, 90);
    faces.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  const geo = new T.BufferGeometry();
  const index = new Uint16Array(faces);
  geo.setIndex(new T.BufferAttribute(index, 1));
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.setAttribute("color", new T.Uint16BufferAttribute(colors, 3, true));
  geo.setAttribute("tailoring", new T.Int8BufferAttribute(tags, 4));
  surfaceNormals(geo);
  packNormals(geo, 16);
  for (const [cols, rows, start] of bands) stitchBands(index, cols, rows, start);
  return geo;
}
