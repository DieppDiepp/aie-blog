import { paper, type Brush } from "./paint-paper";
import { scatter } from "./scatter";
import { finishes } from "./island-paving";
import { rootBearing } from "./tree-foot";
import type { woods } from "./woodland";

type Stand = (typeof woods)[number];
const tau = Math.PI * 2;
const foot = 1.56;

function forestBed(id: Stand["bridge"]["site"]["id"], variant: number) {
  // The largest root patch occupies 48 pixels on the deck. One small
  // software brush per cultivar is reused by all 26 of its trees.
  const c = paper(52, 52);
  c.translate(26, 26);
  c.scale(26 / foot, 26 / foot);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, foot);
  g.addColorStop(0, "#0d1425df");
  g.addColorStop(0.33, "#121c32bd");
  g.addColorStop(0.67, "#17233d61");
  g.addColorStop(1, "#1b244000");
  c.fillStyle = g;
  c.fillRect(-foot, -foot, 2 * foot, 2 * foot);
  const rand = scatter(843 + id.charCodeAt(0) * 383 + variant * 177);
  const { litter, moss, glow } = finishes[id];
  const palm = id === "lab" && variant !== 2;
  const ridges = palm ? 3 : 4;
  // Run a twisted root out of each raised rib of the 3D collar.
  // Its exposed edge narrows into the bank, with moss in the hollows.
  for (let i = 0; i < ridges; i++) {
    c.save();
    c.rotate(-rootBearing((i * tau) / ridges, variant));
    const end = 0.94 + 0.39 * rand();
    const bend = 0.47 * (rand() - 0.5);
    for (const [width, color] of [
      [0.31, "#121923ad"],
      [0.21, palm ? "#594331" : "#43322c"],
      [0.085, "#9577548a"],
    ] as const) {
      c.beginPath();
      c.moveTo(-width, 0.29);
      c.quadraticCurveTo(bend - width, 0.77, -bend, end);
      c.quadraticCurveTo(bend + width, 0.64, width, 0.29);
      c.fillStyle = color;
      c.fill();
      c.translate(-0.037, -0.068);
    }
    c.restore();
  }

  // Fallen colour collects in asymmetric drifts between exposed roots.
  // Keep this a wash. Each deck texel covers ten centimetres, so a
  // fully lit petal here would become a bright smear on steep ground.
  c.globalAlpha = 0.37;
  for (let i = 0; i < 5; i++) {
    const a = ((i + rand()) * tau) / 5;
    const r = 0.66 + rand() * 0.47;
    const x = Math.sin(a) * r,
      z = Math.cos(a) * r;
    for (let j = 0; j < 10; j++) {
      const u = x + (rand() - 0.5) * 0.54;
      const v = z + (rand() - 0.5) * 0.54;
      const w = 0.06 + rand() * 0.103;
      if (u * u + v * v > (foot - w - 0.09) ** 2) continue;
      const turn = a + rand() * 3;
      const h = w * (id === "sky" ? 0.39 : 0.62);
      c.fillStyle = "#10182d91";
      c.beginPath();
      c.ellipse(u + 0.026, v + 0.045, w, h, turn, 0, tau);
      c.fill();
      c.fillStyle = j < 5 ? moss : j < 7 ? glow : litter[j - 7];
      c.beginPath();
      c.ellipse(u, v, w, h, turn, 0, tau);
      c.fill();
    }
  }
  return c.canvas;
}

export function forestFloor(c: Brush, { bridge, trees }: Stand) {
  for (let variant = 0; variant < 3; variant++) {
    const bed = forestBed(bridge.site.id, variant);
    for (const tree of trees) {
      if (tree.variant !== variant) continue;
      const r = foot * tree.scale;
      // Positive Y rotations take +Z towards +X. In the (x,z) plane
      // of the deck this is a negative rotation.
      c.save();
      c.translate(tree.x, tree.z);
      c.rotate(-tree.angle);
      c.drawImage(bed, -r, -r, 2 * r, 2 * r);
      c.restore();
    }
  }
}
