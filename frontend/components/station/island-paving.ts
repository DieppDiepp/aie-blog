import type { Brush } from "./paint-paper";
import type { bridges } from "./archipelago";
import { scatter } from "./scatter";

const tau = 2 * Math.PI;
const finishes = {
  desk: {
    bed: "#859064",
    joint: "#90796b",
    slabs: ["#e7c6aa", "#dcb59d", "#ddbdab"],
    accent: "#f3d3a7",
    litter: ["#ffe2ed", "#dd8290", "#b8bc78"],
  },
  plaza: {
    bed: "#ad704d",
    joint: "#8b654c",
    slabs: ["#e4c596", "#dfb989", "#edce9e"],
    accent: "#40756a",
    litter: ["#c65122", "#ffb336", "#e0803e"],
  },
  lab: {
    bed: "#cea071",
    joint: "#96765b",
    slabs: ["#d8aa75", "#e3b880", "#d2a16c"],
    accent: "#724530",
    litter: ["#8c634c", "#f1d499", "#89976b"],
  },
  sky: {
    bed: "#4d797a",
    joint: "#455365",
    slabs: ["#899ea9", "#7991a0", "#96a5b3"],
    accent: "#f1d397",
    litter: ["#7fbab7", "#c7eceb", "#314f64"],
  },
};

// One pass in the existing deck painter. Local +Z points down the
// causeway, so the pavers meet both rails regardless of island heading.
export function paintIsland(
  c: Brush,
  { site, radius, half }: (typeof bridges)[number],
) {
  const { id, x, z } = site;
  const { bed, joint, slabs, accent, litter } = finishes[id];
  const random = scatter(257 + id.charCodeAt(0));
  c.save();
  c.translate(x, z);
  c.rotate(-Math.atan2(-x, -z));
  function band(r: number, w: number, color: string) {
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke();
  }
  const outside = radius - 1.49;
  const inside = site.radius - 0.25;
  band((radius + 0.4 + inside) / 2, radius + 0.4 - inside, bed);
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
  const aisle = radius - site.radius + 0.16;
  const path = id === "desk" ? "#815044" : id === "lab" ? "#384551" : joint;
  c.fillStyle = path;
  c.fillRect(-half, site.radius, 2 * half, aisle);
  const n = id === "desk" ? 18 : 6;
  for (let i = 0; i < n; i++) {
    const start = site.radius + (i * aisle) / n;
    c.fillStyle =
      id === "desk"
        ? ["#b77a5a", "#a86e53", "#c08762"][i % 3]
        : id === "lab"
          ? i % 2
            ? "#5b6267"
            : "#636566"
          : slabs[i % 3];
    c.fillRect(0.15 - half, start, half * 2 - 0.3, aisle / n - 0.04);
    for (const sign of [-1, 1]) {
      c.fillStyle = id === "lab" ? "#f3a14f" : accent;
      c.fillRect(sign * (half - 0.22) - 0.04, start, 0.08, aisle / n - 0.04);
      if (id === "lab" || id === "sky")
        c.fillRect(sign * (half - 0.37) - 0.06, start + 0.14, 0.12, 0.12);
    }
  }
  for (let i = 0; i < 190; i++) {
    const a = random() * tau;
    const r = radius - 0.05 - Math.pow(random(), 2) * 3.5;
    c.fillStyle = litter[i % 3];
    c.beginPath();
    c.ellipse(
      r * Math.cos(a),
      r * Math.sin(a),
      0.05 + random() * 0.06,
      0.035,
      random() * tau,
      0,
      tau,
    );
    c.fill();
  }
  c.restore();
}
