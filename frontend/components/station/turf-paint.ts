import type { Brush } from "./paint-paper";
import { scatter } from "./scatter";

// Fourth corner of the deck. The other three hold the court grille and
// two drifts of petals. Periodic gutters protect the last visible mips.
export const turf = { x: 128, y: 1920, size: 224, gutter: 16 };

export function paintTurf(c: Brush) {
  const rand = scatter(2742);
  const blades = ["#8d1600", "#cf7000", "#f4a300", "#ac3200"];
  const { x, y, size, gutter } = turf;
  const extent = size + 2 * gutter;
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.beginPath();
  c.rect(-gutter, -gutter, extent, extent);
  c.clip();
  // sRGB 188 is linear .503. Red carries light, green the new shoots,
  // blue the small flowers. The actual palette comes from each hillside.
  c.fillStyle = "#bc0000";
  c.fillRect(-gutter, -gutter, extent, extent);

  // A single curved blade has a darker concave edge. Broad, rounded
  // lobes use the same path for clover leaves and the five petals.
  function leaf(
    u: number,
    v: number,
    dx: number,
    dy: number,
    length: number,
    width: number,
    round: boolean,
  ) {
    const tx = u + length * dx,
      ty = v + length * dy;
    const mx = u + length * dx * (round ? 0.96 : 0.56),
      my = v + length * dy * (round ? 0.96 : 0.56);
    c.moveTo(u, v);
    c.quadraticCurveTo(mx - width * dy, my + width * dx, tx, ty);
    const w = width * (round ? 1 : 0.12);
    c.quadraticCurveTo(mx + w * dy, my - w * dx, u, v);
  }

  // Only replay plants near a seam. All copies share the original seed,
  // including the shaded side and the contact under the leaf.
  function scatterBed(
    kind: "blade" | "clover" | "petal",
    plants: number,
    colors: string[],
    min: number,
    span: number,
    width: number,
  ) {
    const count = colors.length;
    const broad = kind !== "blade";
    // Draw all the contact marks under a small patch before its lit
    // faces. Only the origin varies between the copies at a seam.
    const layers = colors.map(() => [] as number[]);
    // Six numbers per blade (root, direction, length, width). Reuse
    // the storage between patches, including all copies in the gutter.
    function trace(row: number[], shade: "shadow" | "face" | "rib") {
      const shadow = shade === "shadow",
        rib = shade === "rib";
      const offset = shadow ? 1 : 0;
      const scale = shadow ? 1.22 : rib ? 0.13 : 1;
      for (let k = 0; k < row.length; k += 6)
        leaf(
          row[k] + offset,
          row[k + 1] + offset * 0.8,
          row[k + 2],
          row[k + 3],
          row[k + 4] * (rib ? 0.92 : 1),
          row[k + 5] * scale,
          broad && !rib,
        );
    }
    function stamp() {
      c.beginPath();
      for (const row of layers) trace(row, "shadow");
      c.fillStyle = "#380000a6";
      c.fill();
      for (let j = 0; j < count; j++) {
        c.beginPath();
        trace(layers[j], "face");
        c.fillStyle = colors[j];
        c.fill();
      }
      if (kind === "clover") {
        c.beginPath();
        for (const row of layers) trace(row, "rib");
        c.fillStyle = "#f1a400";
        c.fill();
      } else if (kind === "petal") {
        c.beginPath();
        const row = layers[0];
        for (let k = 0; k < row.length; k += 6) {
          c.moveTo(row[k] + 1.62, row[k + 1]);
          c.arc(row[k], row[k + 1], 1.62, 0, Math.PI * 2);
        }
        c.fillStyle = "#ffa400";
        c.fill();
      }
      for (const row of layers) row.length = 0;
    }
    for (let i = 0; i < plants; i++) {
      const u = rand() * size,
        v = rand() * size,
        turn = rand() * Math.PI * 2;
      const length = min + rand() * span,
        margin = gutter + length + 4;
      const firstU = u > size - margin ? u - size : u,
        firstV = v > size - margin ? v - size : v;
      for (let j = 0; j < count; j++) {
        const a =
          turn +
          (broad ? (j * 2 * Math.PI) / count : (j - 1.5) * 0.68) +
          rand() * 0.31;
        const dx = Math.cos(a),
          dy = Math.sin(a);
        const h = length * (0.58 + rand() * 0.42),
          w = h * width;
        for (let p = firstU; p < size + margin; p += size)
          for (let q = firstV; q < size + margin; q += size)
            layers[j].push(p, q, dx, dy, h, w);
      }
      if ((i + 1) % 24 === 0 || i === plants - 1) stamp();
    }
  }
  const clover = ["#cf9100", "#a44000", "#cf9100"];
  const petals = ["#ffafff", "#ffe4ff", "#ffafff", "#ffe4ff", "#ffafff"];
  scatterBed("blade", 158, blades, 7, 11, 0.306);
  scatterBed("clover", 36, clover, 5, 4, 0.68);
  scatterBed("petal", 12, petals, 4.3, 2, 0.56);
  c.restore();
}
