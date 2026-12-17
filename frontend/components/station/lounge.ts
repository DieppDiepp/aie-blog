import * as T from "three";
import { box, group, part } from "./parts";

// Cross-sections follow the circular edge of the terrazzo planter. The
// entire seat stays beyond the camera boundary, including its end caps.
export function lounge(
  bed: T.Group,
  ivory: T.Material,
  ink: T.Material,
  copper: T.Material,
  orange: T.Material,
) {
  function arc(
    material: T.Material,
    inside: number,
    outside: number,
    y: number,
    h: number,
    spread = 1.04,
  ) {
    const position: number[] = [],
      index: number[] = [];
    const edges = [
      [inside, y],
      [inside, y + h],
      [outside, y + h],
      [outside, y],
    ];
    const steps = 10;
    for (let side = 0; side < 4; side++) {
      for (let i = 0; i <= steps; i++) {
        const a = ((i * 2) / steps - 1) * spread;
        const n = position.length / 3;
        for (const [r, level] of [edges[side], edges[(side + 1) % 4]]) {
          position.push(r * Math.sin(a), level, -r * Math.cos(a));
        }
        if (i) index.push(n - 2, n, n + 1, n - 2, n + 1, n - 1);
      }
    }
    const mesh = new T.BufferGeometry();
    mesh.setAttribute("position", new T.Float32BufferAttribute(position, 3));
    mesh.setAttribute(
      "uv",
      new T.BufferAttribute(new Float32Array((position.length / 3) * 2), 2),
    );
    mesh.setIndex(index);
    mesh.computeVertexNormals();
    part(bed, mesh, material, 0, 0, 0);
  }
  arc(ink, 1.48, 1.94, 0.21, 0.09);
  arc(ivory, 1.45, 1.72, 0.45, 0.29);
  for (let i = 0; i < 3; i++)
    arc(copper, 1.53 + 0.148 * i, 1.662 + 0.148 * i, 0.3, 0.073);
  for (let j = -2; j <= 2; j++) {
    const a = group(bed);
    a.rotation.y = j * 0.51;
    box(a, ivory, 0, 0.12, -1.72, 0.11, 0.38, 0.46);
    if (Math.abs(j) === 2) box(a, ivory, 0, 0.48, -1.72, 0.135, 0.41, 0.48);
    else if (j !== 0) {
      box(a, ivory, 0, 0.51, -1.73, 0.58, 0.35, 0.12).rotation.x = 0.16;
      box(a, orange, 0, 0.51, -1.81, 0.32, 0.29, 0.095).rotation.x = 0.19;
    }
  }
}

// One indexed mesh for each clump. The leaf midrib lifts out of the blade
// so a travelling camera sees the highlights change across both halves.
export function lilies(parent: T.Group, material: T.Material, seed: number) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const green = [0x144735, 0x227053, 0x528829, 0x829f2b, 0xc7db50].map(
    (c) => new T.Color(c),
  );
  const blossom = [0x9f162d, 0xfe3c0c, 0xff9029, 0xffed9e].map(
    (c) => new T.Color(c),
  );
  function vertex(x: number, y: number, z: number, c: T.Color) {
    positions.push(x, y, z);
    colors.push(
      Math.round(255 * c.r),
      Math.round(255 * c.g),
      Math.round(255 * c.b),
    );
  }
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4 + seed;
    const sin = Math.sin(a),
      cos = Math.cos(a);
    const r = 0.25 + 0.21 * Math.abs(Math.sin(i * 2.1));
    const h = 0.47 + (i % 5) * 0.095;
    const n = positions.length / 3;
    vertex(0, 0, 0, green[0]);
    vertex(
      sin * r * 0.42 + cos * 0.095,
      h * 0.58,
      cos * r * 0.42 - sin * 0.095,
      green[1],
    );
    vertex(sin * r * 0.4, h * 0.72, cos * r * 0.4, green[3]);
    vertex(
      sin * r * 0.42 - cos * 0.095,
      h * 0.58,
      cos * r * 0.42 + sin * 0.095,
      green[1],
    );
    vertex(sin * r, h * 0.91, cos * r, green[2 + (i % 3)]);
    indices.push(
      n,
      n + 1,
      n + 2,
      n + 1,
      n + 4,
      n + 2,
      n,
      n + 2,
      n + 3,
      n + 2,
      n + 4,
      n + 3,
    );
  }
  for (let i = 0; i < 3; i++) {
    const x = Math.sin(seed + i * 2.1) * 0.145,
      z = Math.cos(seed + i * 2.1) * 0.145;
    const height = 0.59 + i * 0.125;
    for (let j = 0; j < 5; j++) {
      const angle = j * 1.2566 + seed;
      const dx = 0.135 * Math.sin(angle),
        dz = 0.135 * Math.cos(angle);
      const n = positions.length / 3;
      vertex(x, height - 0.15, z, blossom[0]);
      vertex(
        x + dx * 0.46 - dz * 0.33,
        height,
        z + dz * 0.46 + dx * 0.33,
        blossom[1],
      );
      vertex(x + dx, height + 0.09, z + dz, blossom[2]);
      vertex(
        x + dx * 0.46 + dz * 0.33,
        height,
        z + dz * 0.46 - dx * 0.33,
        blossom[1],
      );
      vertex(x, height + 0.035, z, blossom[3]);
      indices.push(n, n + 1, n + 2, n, n + 2, n + 3, n + 1, n + 4, n + 3);
    }
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  mesh.setAttribute("color", new T.Uint8BufferAttribute(colors, 3, true));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  part(parent, mesh, material, 0, 0, 0);
}
