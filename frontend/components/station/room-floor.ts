import { pavilionScale } from "./zones";
import type { Brush } from "./paint-paper";
import { dialZ } from "./astronomy/orbits";
import {
  type Interior,
  benchZ,
  cabinetX,
  floorRadius,
  pots,
  telescope,
  tileInset,
  wallBays,
} from "./room-layout";

const tau = Math.PI * 2;

export function paintFloor(
  c: Brush,
  id: Interior,
  width: number,
  rand: () => number,
  rule: (points: number[], color: string, weight?: number) => void,
  spill: (x: number, y: number, rx: number, ry: number, color: string) => void,
) {
  const desk = id === "desk",
    lab = id === "lab",
    sky = id === "sky",
    library = id === "plaza";
  const metal = lab ? "#a3bbbf" : "#dfbb7e";
  const half = width / 2;
  const scale = (half - tileInset) / floorRadius;
  const metre = scale / pavilionScale;
  c.translate(half, half);
  function ring(
    r: number,
    weight: number,
    color: string,
    start = 0,
    end = tau,
  ) {
    c.lineWidth = weight;
    c.strokeStyle = color;
    c.beginPath();
    c.arc(0, 0, r, start, end);
    c.stroke();
  }
  function repeat(count: number, draw: (i: number) => void) {
    c.save();
    for (let i = 0; i < count; i++) {
      draw(i);
      c.rotate(tau / count);
    }
    c.restore();
  }

  // Stagger walnut boards in the study. Diamond stone in the library,
  // brushed panels in the lab, a radial deck under the glass dome.
  if (!sky) {
    c.save();
    if (library) c.rotate(Math.PI / 4);
    const w = desk ? 98 : library ? 34 : 48,
      h = desk ? 12 : w;
    for (let row = -Math.ceil(half / h); row * h < half; row++) {
      const y = row * h;
      const span = Math.sqrt(
        Math.max(0, half * half - Math.max(0, Math.abs(y) - h) ** 2),
      );
      for (
        let x =
          -Math.ceil(span / w) * w - (desk ? Math.floor(rand() * 3) * 30 : 0);
        x < span;
        x += w
      ) {
        const tone = rand();
        c.fillStyle = desk
          ? tone < 0.25
            ? "#200d2442"
            : tone < 0.6
              ? "#38101920"
              : "#ffbc6e21"
          : tone > 0.48
            ? "#fff9dd0b"
            : "#0a10211a";
        c.fillRect(x, y, w, h);
        rule([x, y + h, x, y, x + w, y], desk ? "#130e20b0" : "#060d1c80");
        rule([x + 1, y + h - 1, x + w - 1, y + h - 1], desk ? "#ffd4974a" : "#e8dbbe25");
        if (desk) {
          // Bend the grain around one centre per plank. Stroke the
          // fibres together so the painter can yield a finished sheet sooner.
          const bend = (tone - 0.5) * 5;
          c.strokeStyle = "#35112150";
          c.lineWidth = 0.65;
          c.beginPath();
          for (let j = 0; j < 4; j++) {
            const v = y + 2.3 + j * 2.27;
            c.moveTo(x + 1, v);
            c.bezierCurveTo(
              x + 23, v + bend,
              x + 49, v - bend + (j - 1.5) * 0.72,
              x + w, v + bend * 0.33,
            );
          }
          c.stroke();
        }
      }
    }
    c.restore();
  } else {
    repeat(16, () => rule([0, 69, 0, 224], "#0d1426b0"));
  }
  for (let i = 0; i < (desk ? 365 : 440); i++) {
    c.fillStyle = rand() < 0.5 ? "#050c221c" : "#fff2cd13";
    c.fillRect(
      rand() * width - half,
      rand() * width - half,
      rand() * (sky ? 2 : desk ? 44 : 13) + 1,
      sky ? 1.5 : 0.7,
    );
  }

  if (desk) {
    // Pools of light from the high windows soften toward the central
    // aisle. Bake into the existing floor below the brass and contact shade.
    c.save();
    c.rotate(-0.41);
    const reflection = c.createLinearGradient(-219, 0, 147, 0);
    reflection.addColorStop(0, "#cedfff00");
    reflection.addColorStop(0.24, "#ffe0a46e");
    reflection.addColorStop(0.64, "#ffd69337");
    reflection.addColorStop(1, "#ffa25f00");
    c.fillStyle = reflection;
    for (const y of [-98, -40, 18, 76]) {
      c.fillRect(-219, y, 366, 48);
      c.fillRect(-219, y + 50, 366, 2);
    }
    c.restore();
    spill(135, 16, 107, 159, "#779bd63f");
    spill(9, -1.23 * metre, 85, 53, "#ffac5e47");
  }

  // Reflected skylight between ribs, and a patinated brass threshold.
  spill(0, 35, 203, 157, sky ? "#6aa6da32" : lab ? "#c3f9ff26" : "#ffcd8536");
  repeat(16, (i) => {
    if (i !== 0) spill(0, 185, 34, 94, lab || sky ? "#bdeaff25" : "#ffdfaf29");
    c.fillStyle = metal;
    c.fillRect(-1, 184, 2, 10);
    c.fillRect(-4, 192, 8, 1);
  });
  ring(181, 5, "#090e2144");
  for (const r of [179, 184, 221, 224])
    ring(r, r === 184 ? 1.7 : 1, metal + "cc");

  if (sky) {
    c.save();
    c.translate(0, dialZ * metre);
    // Keep the meridian clear of the telescope's feet on the west side.
    ring(42, 1, "#afcfff88");
    ring(69, 1, "#afcfffaa", Math.PI + 0.37, 3 * Math.PI - 0.37);
    ring(110, 1.2, "#afcfffaa");
    ring(152, 1, "#afcfff88", -0.32, Math.PI + 0.32);
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      spill(144, -48, 11, 11, "#94d8ff8a");
      rule([144, -54, 147, -48, 144, -42, 141, -48, 144, -54], metal, 1.5);
      c.restore();
    }
    repeat(60, (i) => {
      c.fillStyle = metal + "bd";
      c.fillRect(-0.65, 110, 1.3, i % 5 ? 3 : 8);
      if (i % 5 || i === 30) return;
      c.save();
      c.translate(0, 130);
      rule([-5, 0, 0, -9, 5, 0, 0, 9, -5, 0], metal + "ba");
      c.restore();
    });
    c.restore();
  } else if (lab) {
    for (const side of [1, -1]) {
      c.save();
      c.scale(side, 1);
      const race = [37, 175, 37, 123, 95, 65, 95, -90, 46, -139, 22, -139];
      rule(race, "#101c29b0", 6);
      rule(race, "#7deafaad", 1.6);
      c.fillStyle = "#7deafa";
      c.fillRect(21, -142, 3, 6);
      for (const z of [-65, 10]) {
        for (let j = 0; j < 5; j++)
          rule([101, z + 5 * j, 109, z + 5 * j - 4], "#ff9b57b8", 2);
      }
      c.restore();
    }
    for (const x of [-11, 0, 11])
      rule([x - 4, -132, x + 4, -146], "#ff994b", 5);
  } else {
    repeat(library ? 12 : 4, () => {
      if (library) {
        ring(159, 1, metal + "a0", -0.2, 0.2);
        rule([0, 124, 10, 142, 0, 173, -10, 142, 0, 124], metal + "ba");
        rule([0, 134, 0, 162], metal + "a0");
      } else {
        rule([-68, 151, -36, 151, 0, 128, 36, 151, 68, 151], metal + "bc");
        rule([-32, 157, 0, 137, 32, 157], metal + "aa");
        c.save();
        c.rotate(Math.PI / 4);
        rule([-53, 157, -15, 157, 0, 142, 15, 157, 53, 157], metal + "aa");
        rule([-7, 157, 0, 150, 7, 157, 0, 164, -7, 157], metal, 1.5);
        c.restore();
      }
    });
  }

  // Map furniture contacts from the same X/Z anchors used by the meshes.
  // The wall bays scale with the hull. Desks and instruments do not.
  for (const angle of wallBays[id]) {
    c.save();
    c.rotate(-angle);
    spill(0, -2.59 * scale, 0.99 * scale, 0.61 * scale, "#0a0919e1");
    c.restore();
  }
  for (const [x, z, size] of pots[id])
    spill(
      x * scale,
      z * scale,
      size * scale * 1.32,
      size * scale * 1.2,
      "#090b18e3",
    );
  if (sky) {
    for (const { x, z, r } of [
      { x: 0, z: dialZ, r: 0.43 },
      { ...telescope, r: 0.322 },
    ]) {
      c.save();
      c.translate(x * metre, z * metre);
      spill(0, 0, 2.84 * r * metre, 2.67 * r * metre, "#030511bc");
      spill(0, 0, 1.62 * r * metre, 1.62 * r * metre, "#020719fd");
      ring((r + 0.16) * metre, 1.2, metal + "d6");
      c.restore();
    }
  } else {
    spill(0, benchZ * metre, metre * 2.03, metre * 1.07, "#090915c6");
    for (const x of [-cabinetX, cabinetX]) {
      spill(x * metre, benchZ * metre, 0.52 * metre, 0.67 * metre, "#080916f8");
      spill(
        x * metre,
        -0.81 * metre,
        0.39 * metre,
        0.16 * metre,
        lab ? "#70eaff70" : "#ffb65268",
      );
    }
    if (desk)
      spill(
        -0.243 * metre,
        -1.033 * metre,
        0.55 * metre,
        0.58 * metre,
        "#090813cb",
      );
  }
  const edge = c.createRadialGradient(0, 0, 169, 0, 0, 252);
  edge.addColorStop(0, "#0d121700");
  edge.addColorStop(1, "#101420f2");
  c.fillStyle = edge;
  c.fillRect(-half, -half, width, width);
}
