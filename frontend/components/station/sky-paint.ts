import { scatter } from "./scatter";
import { paper, type Brush } from "./paint-paper";

// Each bank reuses the same feathered, sunlit brush. Painting a handful of
// small stamps once avoids gradients, noise and alpha sorting in the scene.
function billow(rand: () => number, shade: string, phase: Phase) {
  const c = paper(192, 128);
  const [rim, half] = {
    day: ["#fffefd", "#fff8eddd"],
    dusk: ["#ffddb0", "#ff937add"],
    night: ["#82bee9", "#526caddd"],
  }[phase];
  function dab(x: number, y: number, r: number) {
    const side = r * (phase === "day" ? 0.37 : -0.2);
    const g = c.createLinearGradient(x + side, y - r, x - side, y + r);
    g.addColorStop(0, rim);
    g.addColorStop(phase === "day" ? 0.25 : 0.32, half);
    g.addColorStop(0.74, shade + (phase === "day" ? "b9" : "65"));
    g.addColorStop(1, shade + "2a");
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 0.88;
  for (let j = 0; j < 38; j++) {
    const x = rand() * 2 - 1;
    const y = 72 + 14 * x * x + rand() * 11;
    dab(96 + x * 58, y, (16 + rand() * 22) * (1 - 0.45 * x * x));
  }
  for (let j = 0; j < 33; j++) {
    const x = rand() * 2 - 1;
    dab(
      95 + x * 70,
      45 + 38 * x * x + rand() * 16,
      (8 + rand() * 22) * (1 - 0.32 * x * x),
    );
  }
  // Broken bright edges along the top of the cloud.
  for (let j = 0; j < 64; j++) {
    const x = rand() * 2 - 1;
    c.globalAlpha = (phase === "day" ? 0.33 : 0.14) + rand() * 0.38;
    const y = 30 + 47 * x * x + rand() * 26;
    const r = 3 + rand() * 11;
    if (phase === "day") {
      dab(96 + x * 78, y - 6, r * 0.78);
      dab(96 + x * 78 + r * 0.72, y - 7, r * 0.39);
    } else dab(96 + x * 78, y, r);
  }
  return c.canvas;
}

type Phase = "day" | "dusk" | "night";

const width = 3072;
const colors = {
  day: ["#1e57af", "#3e91e3", "#a7dafc", "#ffeacd", "#a1c6e3", "#79a6ce"],
  dusk: ["#383779", "#a76599", "#ffab73", "#ffd290", "#ac6992", "#514478"],
  night: ["#050a25", "#172453", "#335384", "#587da6", "#26436a", "#101e45"],
};

function halo(c: Brush, x: number, y: number, radius: number, color: string) {
  const radial = c.createRadialGradient(x, y, 0, x, y, radius);
  radial.addColorStop(0, color);
  radial.addColorStop(1, color.slice(0, 7) + "00");
  c.fillStyle = radial;
  c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
}

const moonX = width * 0.683;
const moonY = 143;
const moonRadius = 60;

// Split the ring along its major axis. Clip the far half so it stays
// behind the limb even through the translucent daytime atmosphere.
function orbital(c: Brush, phase: Phase, near: boolean) {
  const [shade, rim, light, haze] = (
    {
      day: ["#547dbb", "#fff7d9", "#dcffff", 0.65],
      dusk: ["#714c81", "#ffe096", "#fff1c2", 0.82],
      night: ["#0f2044", "#7cb5ec", "#9dfff9", 1],
    } as const
  )[phase];
  c.save();
  c.translate(moonX, moonY);
  c.rotate(0.36);
  c.globalAlpha = haze * (near ? 1 : 0.75);
  const from = near ? 0 : Math.PI;
  const to = from + Math.PI;
  if (!near) {
    c.beginPath();
    c.rect(-210, -130, 420, 260);
    c.arc(0, 0, moonRadius, 0, Math.PI * 2, true);
    c.clip("evenodd");
  }

  // Parallel lines of the station, then shorter plates with open
  // joints. The compressed ends share a single distant profile.
  function rail(
    radius: number,
    dy: number,
    stroke: string,
    weight: number,
    a = from,
    b = to,
  ) {
    c.beginPath();
    c.ellipse(0, dy, radius, radius * 0.19, 0, a, b);
    c.lineWidth = weight;
    c.strokeStyle = stroke;
    c.stroke();
  }
  rail(185, 0, rim, 0.87);
  rail(149, 0, light, 0.84);
  rail(171, 2, shade, 1.27);
  rail(168, -1, rim, 1.15);
  const step = Math.PI / 28;
  for (let i = 1; i < 27; i++) {
    const a = from + i * step,
      b = a + step * 0.83;
    rail(169, 0, shade, 3.65, a, b);
    rail(169, -1.67, rim, 1.45, a, b);
    rail(169, 0.7, light, 1, a + step * 0.21, a + step * 0.63);
    if (i % 4 !== 1) continue;
    const t = a + step * 0.43;
    c.save();
    c.translate(169 * Math.cos(t), 32.11 * Math.sin(t));
    c.rotate(Math.atan2(0.19 * Math.cos(t), -Math.sin(t)));
    c.fillStyle = rim;
    c.fillRect(-0.7, -4, 1.4, 8);
    c.fillStyle = shade;
    c.fillRect(-3, -1.8, 6, 3.6);
    halo(c, 0, 0, 7, light + "ba");
    c.fillStyle = "#fffef2";
    c.fillRect(-1.5, -0.85, 3, 1.7);
    c.restore();
  }
  // Two unequal berths with a raised mast and paired collector wings.
  const x = near ? -105 : 98,
    z = Math.sqrt(169 * 169 - x * x);
  c.translate(x, (near ? 1 : -1) * z * 0.19);
  c.rotate(-0.36);
  if (!near) c.scale(0.65, 0.65);
  c.fillStyle = shade;
  c.fillRect(-1, -19, 2, 34);
  c.fillRect(-3, -9, 6, 15);
  c.fillRect(-6, -4, 12, 8);
  c.fillRect(-15, -1, 30, 1.8);
  for (const side of [-1, 1]) {
    c.fillStyle = shade;
    const bottom = side > 0 ? 9 : 15;
    c.fillRect(side * 11 - 3, bottom - 22, 6, 22);
    c.fillStyle = rim;
    c.fillRect(side * 11 + 1, bottom - 22, 2, 22);
    for (let j = 0; j < 4; j++)
      c.fillRect(side * 11 - 3, bottom - 22 + 6 * j, 6, 0.8);
    c.fillRect(-4, side * 10, 8, 1.6);
    c.fillStyle = light;
    c.fillRect(-3, side * 3, 6, 1.2);
  }
  halo(c, 0, -18, 13, light + "bd");
  c.fillStyle = "#fffde6";
  c.fillRect(-0.66, -24, 1.32, 12);
  c.fillRect(-5, -18.8, 10, 1.6);
  c.restore();
}

// Narrow transparent streaks, dust lanes and distant clusters. Keep the
// celestial stream continuous as the camera turns through the UV seam.
function galaxy(c: Brush) {
  const rand = scatter(809);
  const arc = (x: number) =>
    110 + 166 * Math.sin(((x - 2420) * Math.PI * 4) / width);
  c.save();
  c.globalCompositeOperation = "lighter";
  for (let i = 0; i < 550; i++) {
    const x = rand() * width;
    const y = arc(x) + (rand() + rand() - 1) * 68;
    const r = 9 + rand() * 48;
    if (y < -r || y > 236 + r) continue;
    const shade = rand() < 0.4 ? "#b056b81e" : "#4a81b21b";
    halo(c, x, y, r, shade);
    if (x < r) halo(c, x + width, y, r, shade);
    if (x > width - r) halo(c, x - width, y, r, shade);
  }
  for (let i = 0; i < 2950; i++) {
    const x = rand() * width;
    const y = i < 1550 ? rand() * 230 : arc(x) + (rand() + rand() - 1) * 65;
    if (y < 3 || y > 230 || Math.hypot(x - moonX, y - moonY) < moonRadius + 1)
      continue;
    const size = rand() ** 7;
    const radius = 0.49 + size * (i < 1550 ? 1.22 : 0.4);
    c.globalAlpha =
      Math.min(1, (230 - y) / 95, y / 22) * (0.35 + 0.55 * rand());
    c.fillStyle = i % 7 ? "#c0ddff" : "#ffd6a5";
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fill();
    if (radius > 1.64 && x > 10 && x < width - 10) {
      c.fillRect(x - 0.36, y - 5, 0.72, 10);
      c.fillRect(x - 4, y - 0.36, 8, 0.72);
      halo(c, x, y, 9, "#81c9ff88");
    }
  }
  c.restore();
}

// The atlas runs from right to left on the inside of the sky dome.
// The illuminated limb faces the sun, slightly above the horizon.
function planet(c: Brush, phase: Phase, rand: () => number) {
  c.save();
  c.translate(moonX, moonY);
  c.scale(moonRadius / 35, moonRadius / 35);
  if (phase === "day") {
    c.rotate(-0.3);
    c.beginPath();
    c.arc(0, 0, 35, 0, Math.PI * 2);
    c.fillStyle = "#afd8fd30";
    c.fill();
    c.beginPath();
    c.arc(0, 0, 35, -Math.PI / 2, Math.PI / 2);
    c.ellipse(0, 0, 16, 35, 0, Math.PI / 2, 1.5 * Math.PI);
    const face = c.createLinearGradient(-16, 0, 35, 0);
    face.addColorStop(0, "#abd6ff20");
    face.addColorStop(0.57, "#c1e2f98a");
    face.addColorStop(1, "#fffbe1f7");
    c.fillStyle = face;
    c.fill();
    c.clip();
  } else {
    const lunar = c.createRadialGradient(15, 14, 1, -3, -3, 38);
    if (phase === "night") {
      lunar.addColorStop(0, "#95c7ec");
      lunar.addColorStop(0.68, "#ceeaff");
      lunar.addColorStop(1, "#fffee9");
    } else {
      lunar.addColorStop(0, "#e4f4ff0c");
      lunar.addColorStop(0.62, "#e2f6ff48");
      lunar.addColorStop(1, "#fff9e8ce");
      c.globalAlpha = 0.42;
    }
    c.beginPath();
    c.arc(0, 0, 35, 0, 2 * Math.PI);
    c.fillStyle = lunar;
    c.fill();
    c.clip();
  }
  for (let i = 0; i < 340; i++) {
    const x = rand() * 70 - 35,
      y = rand() * 70 - 35,
      r = 0.4 + rand() ** 4 * 3;
    c.beginPath();
    if (phase === "day") {
      c.fillStyle = i % 3 ? "#568dc62a" : "#fff9ea62";
      c.moveTo(x, y);
      const drift = -0.038 * y * r;
      c.bezierCurveTo(
        x + r,
        y - r,
        x + 2 * r,
        y + drift,
        x + r * 3,
        y + drift - r * 0.45,
      );
      c.quadraticCurveTo(x + r, y + r, x, y);
    } else {
      c.fillStyle = i % 3 ? "#5f8bce1f" : "#eaf7ff55";
      c.arc(x, y, r, 0, 2 * Math.PI);
    }
    c.fill();
  }
  if (phase === "day") {
    c.beginPath();
    c.arc(0, 0, 34.45, -1.57, 1.57);
    c.lineWidth = 1.1;
    const rim = c.createLinearGradient(0, 0, 27, 0);
    rim.addColorStop(0, "#fffbee00");
    rim.addColorStop(1, "#fffbeeef");
    c.strokeStyle = rim;
    c.stroke();
  }
  c.restore();
}

// Long tapered ice streaks with a couple of smaller strands pulling
// away in the same wind. The slope rolls gently around the panorama.
function cirrus(c: Brush, r: number, thickness: number, bend: number) {
  c.moveTo(-r, 0);
  c.bezierCurveTo(-0.4 * r, bend, 0.47 * r, -bend, r, -3);
  c.bezierCurveTo(
    0.35 * r,
    thickness * 2 - bend,
    -0.5 * r,
    bend + thickness * 2,
    -r,
    0,
  );
  for (const side of [-1, 1]) {
    const start = r * 0.52 * side * Math.sin(r);
    const y = 6 * Math.sin(r + side);
    const lift = r * 0.12 * Math.cos(r);
    const length = r * 0.65;
    c.moveTo(start, y);
    c.bezierCurveTo(
      start + 5,
      y + lift,
      start + length * 0.6,
      y - 3,
      start + length,
      y + lift - 3,
    );
    c.quadraticCurveTo(start + length * 0.3, y + thickness, start, y);
  }
}

function paint(c: Brush, phase: Phase) {
  const w = width;
  const rand = scatter(602);
  // Equirectangular horizon strip, with -Z at three quarters of the width.
  const sky = c.createLinearGradient(0, 0, 0, 512);
  [0, 0.28, 0.46, 0.53, 0.72, 1].forEach((stop, i) =>
    sky.addColorStop(stop, colors[phase][i]),
  );
  c.fillStyle = sky;
  c.fillRect(0, 0, w, 512);

  if (phase === "night") {
    galaxy(c);
    halo(c, moonX, moonY, 153, "#8fb7f05e");
    halo(c, moonX, moonY, 96, "#caffff88");
  }
  orbital(c, phase, false);
  planet(c, phase, rand);
  orbital(c, phase, true);

  if (phase === "day") {
    // Light from the same side as the sun above the station.
    const sun = c.createRadialGradient(2620, 118, 0, 2620, 118, 340);
    sun.addColorStop(0, "#fffef5");
    sun.addColorStop(0.04, "#fffddc");
    sun.addColorStop(0.1, "#fff0c3d2");
    sun.addColorStop(0.4, "#ffedcc56");
    sun.addColorStop(1, "#fff2ce00");
    c.fillStyle = sun;
    c.fillRect(2280, 0, 680, 512);
  } else if (phase === "dusk") {
    const x = 2490,
      y = 177;
    halo(c, x, y, 420, "#ff9049e0");
    halo(c, x, y, 175, "#ffbf57fb");
    halo(c, x, y, 77, "#ffda80");
    halo(c, x, y, 34, "#fff4b4");
    c.fillStyle = "#fffee1";
    c.beginPath();
    c.arc(x, y, 17, 0, Math.PI * 2);
    c.fill();
  }

  for (let i = 0; i < 56; i++) {
    const x = rand() * (w - 220) + 80,
      y = 32 + 158 * rand();
    const angle = 0.32 * Math.sin((x / w) * 4 * Math.PI - 0.39);
    c.fillStyle =
      phase === "day"
        ? "#fff8ef23"
        : phase === "night"
          ? "#a7a6ff09"
          : "#ffc4792b";
    for (let j = 0; j < 6; j++) {
      c.beginPath();
      const px = x + rand() * 72,
        py = y + rand() * 9;
      const r = 15 + rand() * 63,
        thickness = 0.5 + rand() * 1.7;
      if (phase === "day") {
        const bend = 0.16 * r * Math.cos(x * 0.013);
        c.save();
        c.translate(px, py + angle * (px - x));
        c.rotate(angle);
        cirrus(c, r, thickness, bend);
        c.restore();
      } else c.ellipse(px, py, r, thickness, -0.12, 0, 2 * Math.PI);
      c.fill();
    }
  }
  const shades = {
    day: ["#c4d3e5", "#adbfdf", "#95add6", "#7598c5"],
    dusk: ["#ce7496", "#856397", "#735082", "#473868"],
    night: ["#42518c", "#314678", "#293665", "#192953"],
  }[phase];
  const clouds = shades.map((color) => billow(rand, color, phase));
  if (phase === "day") {
    // A line of very distant cumulus is visible through the gaps between
    // taller banks. It shares the four brushes without advancing the seed.
    c.globalAlpha = 0.78;
    for (let i = -2; i < width / 16; i++) {
      const y = 220 + 6 * Math.sin((i * Math.PI) / 16);
      c.drawImage(
        clouds[i & 3],
        i * 16,
        y,
        48,
        32 + 7 * Math.cos((i * Math.PI) / 3),
      );
    }
    c.globalAlpha = 1;
  }
  function bank(level: number, size: number, step: number, alpha: number) {
    c.globalAlpha = alpha;
    for (let x = 0; x < w; x += step) {
      const b = (x * 2 * Math.PI) / w;
      const y =
        level +
        size *
          (0.16 * Math.sin(11 * b) + 0.09 * Math.cos(18 * b) + rand() * 0.26);
      const width = size * (0.79 + rand() * 0.69);
      const height = width * (0.28 + rand() * 0.38);
      const stamp = clouds[Math.floor(rand() * clouds.length)];
      // Wrap large cloud clusters so the join behind the western garden is invisible.
      for (const left of [
        x - width / 2,
        x - width / 2 + w,
        x - width / 2 - w,
      ]) {
        if (left < w && left + width > 0)
          c.drawImage(stamp, left, y - height * 0.64, width, height);
      }
    }
    c.globalAlpha = 1;
  }
  bank(240, 77, 26, 0.73);
  bank(272, 139, 56, 0.88);
  bank(315, 176, 66, 0.94);
  bank(365, 235, 85, 0.9);
  bank(437, 316, 110, 0.79);
  const mist = c.createLinearGradient(0, 305, 0, 512);
  const haze = { day: "#b3d6ed", dusk: "#8b547a", night: "#152749" }[phase];
  mist.addColorStop(0, haze + "00");
  mist.addColorStop(1, haze);
  c.fillStyle = mist;
  c.fillRect(0, 305, w, 207);
  // The camera can see above the 60-degree strip. Flatten the top
  // texels so neither the Milky Way nor the solar halo streaks upward.
  const zenith = c.createLinearGradient(0, 3, 0, 45);
  zenith.addColorStop(0, colors[phase][0]);
  zenith.addColorStop(1, colors[phase][0] + "00");
  c.fillStyle = zenith;
  c.fillRect(0, 0, w, 45);
}

// Pack all three paintings into one sheet. Keep the full daytime strip;
// dusk alone uses a half-height strip. Only the weights change at runtime.
export function panorama(c: Brush) {
  function strip(phase: Phase, y: number, height: number) {
    c.save();
    c.translate(0, y);
    c.scale(1, height / 512);
    c.beginPath();
    c.rect(0, 0, width, 512);
    c.clip();
    paint(c, phase);
    c.restore();
  }
  strip("day", 0, 512);
  strip("dusk", 512, 256);
  strip("night", 768, 512);
}
