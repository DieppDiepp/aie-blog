import {
  trailheads,
  trailRows,
  tarn,
  shoreRadius,
  waterline,
} from "./terrain";
import { reedBeds, springBlooms } from "./reed-beds";
import type { Brush } from "./paint-paper";
import type { bridges } from "./archipelago";
import { scatter } from "./scatter";
import { walkwayLayout } from "./walkway-layout";
import { paintVerge, toadstools, vergeLayout } from "./verge";
import { paintPatches } from "./meadow-patches";

const tau = 2 * Math.PI;
export const finishes = {
  desk: {
    bed: "#7eaa63",
    moss: "#396349",
    glow: "#c2d278",
    trail: "#debd93",
    joint: "#90796b",
    slabs: ["#e7c6aa", "#dcb59d", "#ddbdab"],
    accent: "#f3d3a7",
    litter: ["#ffe2ed", "#dd8290", "#b8bc78"],
  },
  plaza: {
    bed: "#a3aa4e",
    moss: "#4b6a36",
    glow: "#e0bd57",
    trail: "#e5c288",
    joint: "#8b654c",
    slabs: ["#e4c596", "#dfb989", "#edce9e"],
    accent: "#40756a",
    litter: ["#c65122", "#ffb336", "#e0803e"],
  },
  lab: {
    bed: "#cf9357",
    moss: "#ac5a33",
    glow: "#ffd583",
    trail: "#eed195",
    joint: "#96765b",
    slabs: ["#d8aa75", "#e3b880", "#d2a16c"],
    accent: "#724530",
    litter: ["#8c634c", "#f1d499", "#89976b"],
  },
  sky: {
    bed: "#53877b",
    moss: "#284964",
    glow: "#8bc5b3",
    trail: "#becbca",
    joint: "#455365",
    slabs: ["#899ea9", "#7991a0", "#96a5b3"],
    accent: "#f1d397",
    litter: ["#7fbab7", "#c7eceb", "#314f64"],
  },
};

// Follow the chart centreline. Wear each shoulder independently and
// share its offsets between the three washes, including the loop seam.
function paintTrails(
  c: Brush,
  marks: ReturnType<typeof trailheads>,
  id: keyof typeof finishes,
) {
  const { trail, moss, joint, slabs } = finishes[id];
  const random = scatter(2095 * id.charCodeAt(0));
  const rows = trailRows(marks).map((points, path) => {
    const last = points.length - 1;
    const loop = path === 0;
    const row = points.map(({ x, z }, i) => {
      const a = points[i ? i - 1 : loop ? last - 1 : 0];
      const b = points[i < last ? i + 1 : loop ? 1 : last];
      const angle = Math.atan2(b.z - a.z, b.x - a.x);
      const half = loop ? 0.69 : i === last ? 0.12 : 0.54;
      return {
        x,
        z,
        angle,
        u: -Math.sin(angle),
        v: Math.cos(angle),
        left: half * (0.69 + 0.64 * random()),
        right: half * (0.69 + 0.64 * random()),
        leftWear: 0.34 + random(),
        rightWear: 0.34 + random(),
      };
    });
    if (loop) row[last] = row[0];
    return row;
  });

  // Draw each layer in one fill so the forks don't darken twice.
  for (const [d, color] of [
    [0.46, moss + "59"],
    [0.24, trail + "65"],
    [0, trail + "b3"],
  ] as const) {
    c.beginPath();
    for (const row of rows) {
      for (let i = 0; i < row.length; i++) {
        const p = row[i];
        const r = p.left + d * p.leftWear;
        const x = p.x + p.u * r,
          z = p.z + p.v * r;
        if (!i) c.moveTo(x, z);
        else c.lineTo(x, z);
      }
      for (let i = row.length - 1; i >= 0; i--) {
        const p = row[i];
        const r = p.right + d * p.rightWear;
        c.lineTo(p.x - p.u * r, p.z - p.v * r);
      }
      c.closePath();
    }
    c.fillStyle = color;
    c.fill();
  }

  // Grit at the margins, pale scuffs on the compacted soil.
  for (const [color, inner] of [
    [joint + "83", false],
    [slabs[0] + "b0", true],
  ] as const) {
    c.beginPath();
    for (const row of rows) {
      for (const p of row) {
        const side = random() < 0.5 ? p.left : -p.right;
        const offset = side * (inner ? 1.08 * random() : 0.68 + 0.74 * random());
        const x = p.x + offset * p.u,
          z = p.z + offset * p.v;
        const r = 0.11 + 0.38 * random() ** 2;
        c.moveTo(x + r * p.v, z - r * p.u);
        c.ellipse(x, z, r, 0.06 + 0.12 * random(), p.angle, 0, tau);
      }
    }
    c.fillStyle = color;
    c.fill();
  }
}

// One pass in the existing deck painter. Local +Z points down the
// causeway, so the pavers meet both rails regardless of island heading.
export function paintIsland(c: Brush, bridge: (typeof bridges)[number]) {
  const { site, radius, half } = bridge;
  const { id, x, z } = site;
  const { bed, joint, slabs, accent, litter, moss, glow, trail } = finishes[id];
  const random = scatter(257 + id.charCodeAt(0));
  c.save();
  c.translate(x, z);
  c.rotate(-Math.atan2(-x, -z));
  function band(r: number, w: number, color: string | CanvasGradient) {
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke();
  }
  const outside = 7.78;
  const inside = site.radius - 0.25;
  band((radius + 0.4 + inside) / 2, radius + 0.4 - inside, bed);
  // A valley between the approach road and the three crest clearings.
  // Use the same bridge-local axes and anchors as the height field.
  const marks = trailheads(bridge);
  function oval(
    u: number,
    v: number,
    w: number,
    h: number,
    a: number,
    col: string,
  ) {
    c.beginPath();
    c.ellipse(u, v, w, h, a, 0, tau);
    c.fillStyle = col;
    c.fill();
  }
  function wash(u: number, v: number, r: number, col: string) {
    const g = c.createRadialGradient(u, v, 0, u, v, r);
    g.addColorStop(0, col + "ce");
    g.addColorStop(1, col + "00");
    c.fillStyle = g;
    c.fillRect(u - r, v - r, 2 * r, 2 * r);
  }
  function clipBank() {
    c.save();
    c.beginPath();
    c.arc(0, 0, radius + 0.5, 0, tau);
    c.clip();
  }
  clipBank();
  // Fade the island rim through the soil, with broken drifts of ochre,
  // lichen or snow carried along the contour in the prevailing wind.
  const border = c.createRadialGradient(0, 0, radius - 5, 0, 0, radius + 0.5);
  border.addColorStop(0, moss + "00");
  border.addColorStop(0.58, moss + "72");
  border.addColorStop(1, moss);
  band(radius - 2.25, 5.5, border);
  const drift = scatter(701 * id.charCodeAt(0));
  for (const color of [moss + "94", glow + "42", litter[1] + "54"]) {
    c.beginPath();
    for (let i = 0; i < 30; i++) {
      const angle = tau * drift();
      const edge = radius - 0.28 - 3.3 * drift();
      for (let j = 0; j < 5; j++) {
        const a = angle + 0.021 * j + 0.01 * drift();
        const r = edge + 0.82 * drift() - 0.41;
        const w = 0.15 + 0.63 * drift() ** 2;
        const u = Math.sin(a),
          v = Math.cos(a);
        c.moveTo(r * u + w * v, r * v - w * u);
        c.ellipse(r * u, r * v, w, 0.05 + 0.23 * drift(), -a, 0, tau);
      }
    }
    c.fillStyle = color;
    c.fill();
  }
  c.restore();
  for (let i = 0; i < 94; i++) {
    const angle = random() * tau;
    const r = 9 + random() * 23;
    const u = Math.cos(angle) * r,
      v = Math.sin(angle) * r;
    const extent = 1.35 + random() * 3.7;
    const tint = i % 3 ? glow : moss;
    // A circular clip is expensive on a software canvas. The radial
    // wash is transparent beyond its extent. Bound all four oval centres
    // by their sampling square and keep two texels for antialiasing.
    const reach = Math.SQRT2 * Math.max(1, extent - 1) + 0.46 * extent;
    const rim = r + Math.max(extent, reach) > radius + 0.25;
    if (rim) clipBank();
    wash(u, v, extent, tint);
    for (let p = 0; p < 4; p++)
      oval(
        u + random() * extent - 1,
        v + random() * extent - 1,
        extent * 0.46,
        extent * 0.16,
        angle,
        tint + "45",
      );
    if (rim) c.restore();
  }
  // Both the paths and the pond fit inside the island. Avoid a costly
  // circular clip during the shoreline strokes and water mask pass.
  paintTrails(c, marks, id);

  // Keep one outline for the mineral bands, the water and the shoreline.
  const pool = tarn(bridge);
  c.save();
  c.translate(pool.x, pool.z);
  // Exposed sand collects in the sheltered coves, while moss reaches
  // the water around the steeper edges. Only the dry bands wander.
  const shoreSeed = id.charCodeAt(0) * 41;
  const grain = scatter(shoreSeed);
  const bank = Array.from({ length: 64 }, (_, i) => {
    const a = (i * tau) / 64;
    const water = waterline * shoreRadius(a);
    const drift =
      0.48 +
      0.24 * Math.cos(a * 3 + shoreSeed) +
      0.17 * Math.sin(a * 7) +
      0.11 * Math.cos(a * 11 + shoreSeed);
    const grit = grain();
    const sand = water + 0.017 + 0.109 * drift + 0.022 * grit;
    return {
      x: pool.rx * Math.cos(a),
      z: pool.rz * Math.sin(a),
      moss: sand + 0.014 + 0.075 * grit,
      sand,
      wet: water + 0.012 + 0.023 * grit,
      water,
    };
  });
  function contour(layer: "moss" | "sand" | "wet" | "water") {
    c.beginPath();
    for (let i = 0; i <= bank.length; i++) {
      const p = bank[i % bank.length];
      const u = p.x * p[layer],
        v = p.z * p[layer];
      if (!i) c.moveTo(u, v);
      else c.lineTo(u, v);
    }
    c.closePath();
  }
  contour("moss");
  c.fillStyle = moss + "ad";
  c.fill();
  contour("sand");
  c.fillStyle = trail + "c9";
  c.fill();
  contour("wet");
  c.fillStyle = joint + "d9";
  c.fill();

  // Short runs of rounded shingle break the long strip of sand.
  // Batch the shadow faces and the sunlit caps in just two fills.
  for (const lit of [false, true]) {
    const gravel = scatter(shoreSeed + 566);
    c.beginPath();
    for (let j = 0; j < 66; j++) {
      const a = ((j % 11) * tau) / 11 + 0.37 * gravel();
      const r = waterline * shoreRadius(a) + 0.018 + 0.077 * gravel();
      const w = 0.065 + 0.16 * gravel() ** 2;
      const angle = a + Math.PI / 2;
      const x = pool.rx * r * Math.cos(a) - (lit ? w * 0.23 : 0);
      const z = pool.rz * r * Math.sin(a) - (lit ? w * 0.28 : 0);
      const major = lit ? w * 0.84 : w * 1.13;
      c.moveTo(x + major * Math.cos(angle), z + major * Math.sin(angle));
      c.ellipse(x, z, major, w * (lit ? 0.54 : 0.79), angle, 0, tau);
    }
    c.fillStyle = lit ? slabs[0] + "c9" : "#23242b9a";
    c.fill();
  }
  contour("water");
  c.fillStyle = "#76cbb7";
  c.fill();
  // Keep the same contact contour, fading from an off-centre basin to
  // the sand shelf. The gradient lives in local pool units so every cove
  // keeps its own shape. Paint all submerged details before the wet mask.
  c.save();
  c.clip();
  c.scale(pool.rx, pool.rz);
  const [deep, mid, rim] = {
    desk: ["#23496e", "#398c9c", "#a0dba9"],
    lab: ["#165374", "#19939e", "#90e3c5"],
    plaza: ["#194d5b", "#268e82", "#b6d986"],
    sky: ["#253e75", "#3a94c2", "#c0f3ff"],
  }[id];
  const depth = c.createRadialGradient(-0.14, 0.08, 0.12, 0, 0, 1.06);
  depth.addColorStop(0, deep);
  depth.addColorStop(0.52, mid);
  depth.addColorStop(0.84, rim);
  depth.addColorStop(1, trail);
  c.fillStyle = depth;
  c.fillRect(-1.1, -1.1, 2.2, 2.2);
  c.scale(1 / pool.rx, 1 / pool.rz);
  // Repeat the seed for the sunlit faces. Each bank only needs two fills.
  for (const lit of [false, true]) {
    const shingle = scatter(1846 + id.charCodeAt(0));
    c.beginPath();
    for (let j = 0; j < 34; j++) {
      const a = (j % 3) * 2.1 + shingle() * 0.84;
      const r = shoreRadius(a) * (0.73 + 0.225 * shingle());
      const w = 0.07 + 0.14 * shingle();
      const x = pool.rx * r * Math.cos(a) - (lit ? w * 0.28 : 0);
      const z = pool.rz * r * Math.sin(a) - (lit ? w * 0.25 : 0);
      const rx = lit ? w : w * 1.28;
      c.moveTo(x + rx * Math.cos(a), z + rx * Math.sin(a));
      c.ellipse(x, z, rx, w * (lit ? 0.7 : 0.88), a, 0, tau);
    }
    c.fillStyle = lit ? "#e1f4d87a" : "#1036566b";
    c.fill();
  }
  c.restore();
  // Opaque paving already uses half alpha for voids. Water at 245/255 stays
  // above the contact shadow's .95 cutoff.
  // Painting the pads afterwards restores full alpha under each leaf.
  c.save();
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = "#000";
  c.globalAlpha = 10 / 255;
  contour("water");
  c.fill();
  c.restore();
  c.save();
  c.clip();
  // Preserve the seeded litter and paving beyond the pond. Only a
  // handful of highlights remain, all clipped to the actual shoreline.
  for (let i = 0; i < 42; i++) {
    const a = random() * tau,
      r = 0.54 + random() * 0.32;
    if (id === "sky" || i % 3 === 0) {
      const length = 0.15 + random() * 0.29;
      if (i % 3 === 0)
        oval(
          pool.rx * r * Math.cos(a),
          pool.rz * r * Math.sin(a),
          length,
          0.038,
          0.06,
          "#ccffff70",
        );
    }
  }
  // Contact and distant colour stay on the existing map when the
  // detailed petals are out of range or are still streaming in.
  for (const { pads, size } of springBlooms(bridge)) {
    for (const { u, v, radius, turn } of pads) {
      const x = u - pool.x,
        z = v - pool.z;
      oval(
        x + 0.035,
        z + 0.042,
        radius * 1.08,
        radius * 0.99,
        turn,
        "#0d233bc4",
      );
      oval(
        x,
        z,
        radius * 0.78,
        radius * 0.74,
        turn,
        id === "sky" ? "#479fae" : "#49875a",
      );
    }
    oval(
      pads[0].u - pool.x,
      pads[0].v - pool.z,
      0.114 * size,
      0.108 * size,
      0,
      id === "sky" ? "#d6faff" : "#ffdfb7",
    );
  }
  c.restore();
  c.restore();
  // Seat the rocks in damp sand. The low-frequency stains also keep
  // the edge readable before the nearby meadow finishes streaming.
  const grit = scatter(312 + id.charCodeAt(0));
  for (const { u, v, rock, size, heading } of reedBeds(bridge)) {
    const r = rock ? size : 0.24;
    oval(u + 0.05, v + 0.04, 1.18 * r, 0.82 * r, heading, "#19263863");
    oval(u, v, r, 0.63 * r, heading, "#1526338c");
    for (let j = 0; j < 8; j++) {
      const a = grit() * tau,
        d = r * (1.1 + 0.8 * grit());
      oval(
        u + d * Math.cos(a),
        v + d * Math.sin(a),
        0.046 + 0.061 * grit(),
        0.035 + 0.03 * grit(),
        a,
        j % 3 ? "#56453988" : "#fff3bf96",
      );
    }
  }
  for (const spot of marks) {
    wash(spot.x, spot.z, spot.radius * 1.57, moss);
    wash(spot.x + 1.18, spot.z + 0.59, spot.radius * 1.34, "#2a293a");
    wash(spot.x, spot.z, spot.radius * 0.9, "#192436");
  }
  paintPatches(c, bridge, moss);
  paintVerge(c, bridge, moss);
  // Ground the streamable miniatures in the deck atlas. The spread under
  // each cap is proportional to its height, not to the size of its bed.
  const { corner, clusters } = vergeLayout(bridge);
  wash(corner.u + 0.1, corner.v + 0.06, id === "sky" ? 0.52 : 1.1, "#181f32");
  for (const { u, v } of clusters) {
    wash(u + 0.1, v + 0.14, 0.76, moss);
    for (const [x, z, h] of toadstools)
      oval(
        u + x + 0.08 * h,
        v + z + 0.04 * h,
        0.39 * h,
        0.31 * h,
        0.5,
        "#20163160",
      );
  }
  // Scattered accents on the sunlit banks follow the same seed as
  // the terrain colours. Keep the crossing and the pond clear. Even
  // the outer petals fit in the bleed (31.4 m + 1 m drift + 0.22 m).
  for (let i = 0; i < 154; i++) {
    const angle = random() * tau;
    const r = 8.9 + random() * 22.5;
    const u = r * Math.sin(angle),
      v = r * Math.cos(angle);
    if (
      (Math.abs(u) < 2.4 && v > 0) ||
      Math.hypot((u - pool.x) / pool.rx, (v - pool.z) / pool.rz) < 1.13
    )
      continue;
    for (let j = 0; j < 3; j++) {
      const t = random() * tau;
      oval(
        u + Math.sin(t) * random(),
        v + Math.cos(t) * random(),
        random() * 0.13 + 0.09,
        0.079,
        t,
        j === 0 ? litter[i % 3] : j % 2 ? moss + "88" : glow + "cc",
      );
    }
  }
  band((outside + inside) / 2, outside - inside, joint);
  for (let row = 0; row < 3; row++) {
    const h = (outside - inside) / 3;
    const r = inside + (row + 0.5) * h;
    const count = id === "desk" ? 32 : 24 + row * 6;
    const step = tau / count;
    for (let i = 0; i < count; i++) {
      const a = (i + 0.5 * (row % 2)) * step;
      c.strokeStyle = slabs[Math.floor(random() * slabs.length)];
      c.lineWidth = h - 0.035;
      c.beginPath();
      c.arc(0, 0, r, a + 0.003, a + step - 0.003);
      c.stroke();
    }
  }
  band(outside, 0.24, joint);
  band(outside, 0.115, accent);
  // Details framing the perimeter walk, leaving the entrance inlay clear.
  c.save();
  for (let i = 0; i < 48; i++) {
    c.rotate(tau / 48);
    if (id === "desk") {
      c.beginPath();
      c.arc(0, outside + 0.43, 0.46, Math.PI, tau);
      c.strokeStyle = "#ccd38c";
      c.lineWidth = 0.045;
      c.stroke();
    } else if (id === "plaza") {
      c.fillStyle = i % 2 ? accent : "#ffe3ad";
      c.fillRect(-0.44, outside + 0.17, 0.88, 0.28);
      c.fillRect(-0.13, outside - 0.52, 0.26, 0.26);
    } else if (id === "lab") {
      c.fillStyle = joint;
      for (let j = -2; j <= 2; j++)
        c.fillRect(0.14 * j, outside - 0.5, 0.065, 0.31);
    } else {
      c.fillStyle = accent;
      c.fillRect(-0.03, outside - 0.36, 0.06, i % 6 ? 0.18 : 0.72);
      if (i % 6 === 0) {
        c.beginPath();
        c.moveTo(-0.25, outside - 0.38);
        c.lineTo(0, outside - 1.28);
        c.lineTo(0.25, outside - 0.38);
        c.fill();
      }
    }
  }
  c.restore();
  if (id === "sky") {
    band(outside - 0.42, 0.043, accent);
    band(outside - 1.45, 0.048, "#d6faff");
  }
  const { rows, length, pitch, stripe } = walkwayLayout(bridge);
  const path = id === "desk" ? "#815044" : id === "lab" ? "#384551" : joint;
  c.fillStyle = path;
  c.fillRect(-half, site.radius, 2 * half, length);
  for (let i = 0; i < rows; i++) {
    const start = site.radius + i * pitch;
    c.fillStyle =
      id === "desk"
        ? ["#b77a5a", "#a86e53", "#c08762"][i % 3]
        : id === "lab"
          ? i % 2
            ? "#5b6267"
            : "#636566"
          : slabs[i % 3];
    c.fillRect(0.15 - half, start, half * 2 - 0.3, pitch - 0.04);
  }
  // Leave sub-texel studs and seams to the close finish. Two strokes
  // carry the guide rails in the distance, even down the timber walk.
  c.fillStyle = id === "lab" ? "#f3a14f" : accent;
  for (const sign of [-1, 1])
    c.fillRect(sign * stripe - 0.04, site.radius, 0.08, length);
  c.restore();
}
