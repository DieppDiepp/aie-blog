import * as T from "three";
import { surfaceNormals } from "./float-xyz";
import { bridges } from "./archipelago";
import { islandRelief } from "./terrain";
import { deckY } from "./deck-bounds";
import { scatter } from "./scatter";

const colors = {
  desk: [0x94af62, 0x4b774c, 0xd0a691, 0x886458, 0x4a4352, 0x292f44],
  lab: [0xe3aa5b, 0xb57149, 0xd89155, 0x98513b, 0x603f3e, 0x3c3139],
  plaza: [0xb5ae5b, 0x728440, 0xcfac76, 0x856552, 0x56514f, 0x303341],
  sky: [0x88c0b5, 0x376971, 0x8fa5c5, 0x586888, 0x394361, 0x222e46],
};

// The top seam follows the exact last ring of the height field. Each
// outcrop then fans into shelves, fractured strata and a suspended root.
export function floatingCrags(land: T.Group) {
  const random = scatter(11729);
  const xyz: number[] = [],
    tints: number[] = [],
    indices: number[] = [];
  function point(
    x: number,
    y: number,
    z: number,
    tint: T.Color,
    light: number,
  ) {
    const intensity = 255 * light;
    tints.push(
      Math.min(255, tint.r * intensity),
      Math.min(255, tint.g * intensity),
      Math.min(255, tint.b * intensity),
    );
    xyz.push(x, y, z);
    return xyz.length / 3 - 1;
  }
  for (const bridge of bridges) {
    const { site } = bridge;
    const palette = colors[site.id].map((t) => new T.Color(t));
    const columns = islandRelief(bridge).profile;
    const tip = point(site.x, -24, site.z, palette[5], 0.74);
    const first = xyz.length / 3;
    const phase = random() * 6;
    const layers = 7;
    for (let i = 0; i < columns.length; i++) {
      const p = columns[i].at(-1)!;
      const dx = p.x - site.x,
        dz = p.z - site.z;
      const d = Math.hypot(dx, dz);
      const a = (i * 2 * Math.PI) / columns.length;
      const strength = Math.min(1, i * 0.33, (columns.length - 1 - i) * 0.33);
      const cliff =
        0.48 +
        0.24 * Math.sin(a * 6 + phase) +
        0.21 * Math.cos(a * 13 + phase) +
        0.07 * random();
      const spread = strength * (0.74 + cliff * 1.57);
      const ridge = strength * (0.18 + cliff * cliff * 2.2);
      const brightness = 0.65 + random() * 0.43;
      function layer(y: number, w: number, id: number, light = 1) {
        point(
          site.x + dx * (1 + w / d),
          y,
          site.z + dz * (1 + w / d),
          palette[id],
          brightness * light,
        );
      }
      layer(deckY, 0, 0, 1.13);
      layer(deckY - 0.04 + ridge * 0.66, spread * 0.54, cliff < 0.5 ? 0 : 2);
      layer(deckY + ridge * 0.82 - 0.26, spread, cliff < 0.5 ? 1 : 2);
      layer(-0.59 - random() * 1.06, spread * 0.81, random() < 0.46 ? 1 : 3);
      layer(
        -2.61 - random() * 1.83,
        spread * (0.5 + 0.41 * random()) - 0.38,
        2,
      );
      layer(-4.82 - random() * 3.11, -1.18 - random() * 2.66, 3);
      layer(-9.3 - cliff * 5.85 - random() * 6.22, -3.74 - random() * 8.43, 4);
      const left = first + i * layers,
        right = first + ((i + 1) % columns.length) * layers;
      for (let k = 0; k < layers - 1; k++) {
        const l = left + k,
          r = right + k;
        indices.push(l, r, l + 1, l + 1, r, r + 1);
      }
      indices.push(left + layers - 1, right + layers - 1, tip);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new T.Uint8BufferAttribute(tints, 3, true));
  geometry.setIndex(indices);
  surfaceNormals(geometry);
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.89,
  });
  material.name = "Floating crags";
  land.add(new T.Mesh(geometry, material));
}
