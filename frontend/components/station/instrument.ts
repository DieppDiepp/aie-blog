import * as T from "three";
import {
  bake,
  box,
  drum,
  group,
  lit,
  metal,
  part,
  radial,
  ring,
} from "./parts";
import { flight, sample } from "./physics";
import { zones, type Entry } from "./zones";
import { deployedReach, type Pavilion } from "./entry-lens";

const smooth = T.MathUtils.smoothstep;
const turn = Math.PI * 2;
function glass(
  parent: T.Group,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  r: number,
) {
  return part(parent, new T.SphereGeometry(r, 28, 18), mat, x, y, z);
}
function print(
  parent: T.Group,
  width: number,
  height: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = Math.round((768 * height) / width);
  draw(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return part(
    parent,
    new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({ map }),
    0,
    0,
    0,
  );
}
function finishes() {
  return {
    blue: metal(0x18314a, 0.38, 0.29),
    dark: metal(0x101d2a, 0.38, 0.44),
    gold: metal(0xe5963c, 0.6, 0.26),
    ivory: metal(0xffe2ae, 0.18, 0.38),
    milk: lit(0xffedb7),
    cyan: lit(0x8bfaff),
    red: metal(0xed4512, 0.27, 0.25),
    teal: metal(0x128698, 0.24, 0.27),
    amber: lit(0xff9024),
  };
}
type Palette = ReturnType<typeof finishes>;

// Bolted to the door (or telescope), the carriage passes through two
// concentric collars. Its face splits out of the way of the instrument.
function rail(root: T.Group, m: Palette, sky: boolean) {
  const fixed = group(root);
  const shaft = group(fixed, 0, 0, -0.09);
  shaft.rotation.x = Math.PI / 2;
  drum(shaft, m.dark, 0, 0, 0, 0.73, 0.18);
  for (const [r, y] of [
    [0.71, 0.09],
    [0.65, 0.1],
    [0.43, 0.11],
  ])
    ring(shaft, m.gold, r, y, 0.012);
  radial(shaft, 36, (g, i) =>
    box(
      g,
      i % 3 ? m.ivory : m.amber,
      0,
      0.106,
      0.61,
      0.013,
      0.01,
      i % 3 ? 0.038 : 0.076,
    ),
  );
  bake(fixed, "compact");
  const boom = group(root);
  boom.rotation.x = Math.PI / 2;
  drum(boom, m.blue, 0, 0.5, 0, 0.32, 1);
  radial(boom, 12, (g) => {
    box(g, m.gold, 0, 0.5, 0.33, 0.045, 0.94, 0.046);
    box(g, m.cyan, 0, 0.5, 0.356, 0.012, 0.85, 0.005);
  });
  for (let j = 0; j < 5; j++) ring(boom, m.dark, 0.37, 0.13 + j * 0.17, 0.035);
  bake(boom, "compact");
  const head = group(root);
  const face = group(head);
  face.rotation.x = Math.PI / 2;
  drum(face, m.blue, 0, -0.048, 0, 0.9, 0.1, 80);
  drum(face, lit(0x071226), 0, 0.003, 0, 0.84, 0.012, 80);
  for (const r of [0.83, 0.89]) ring(face, m.gold, r, 0.014, 0.016);
  for (const r of [0.54, 0.66, 0.745])
    ring(face, lit(0x244566), r, 0.017, 0.002);
  ring(face, sky ? m.cyan : m.milk, 0.785, 0.013, 0.006);
  radial(face, 72, (g, i) => {
    box(
      g,
      i % 6 === 0 ? m.milk : m.gold,
      0,
      0.017,
      0.713,
      0.007,
      0.012,
      i % 6 ? 0.022 : 0.063,
    );
    if (i % 6 === 0) {
      box(g, m.dark, 0, 0.013, 0.864, 0.12, 0.064, 0.071);
      box(g, m.amber, 0, 0.05, 0.864, 0.074, 0.014, 0.017);
    }
  });
  if (sky)
    for (let i = 0; i < 135; i++) {
      const r = 0.72 * Math.sqrt((i + 1) / 136);
      const w = i % 5 ? 0.003 : 0.007;
      box(
        face,
        i % 7 ? m.milk : m.cyan,
        Math.sin(2.4 * i) * r,
        0.02,
        Math.cos(2.4 * i) * r,
        w,
        0.003,
        w,
      );
    }
  bake(face, "compact");
  const shutters = [-1, 1].map((side) => {
    // Hinge each leaf at the outer edge, keeping the two jaws visible
    // at the end of the stroke instead of clipping them into the plate.
    const blade = group(head, side * 0.808, 0, 0.055);
    const lid = group(blade, -side * 0.808);
    lid.rotation.x = Math.PI / 2;
    const sector = new T.CylinderGeometry(
      0.795,
      0.795,
      0.06,
      48,
      1,
      false,
      side > 0 ? 0 : Math.PI,
      Math.PI,
    );
    part(lid, sector, m.blue, 0, 0, 0);
    box(lid, m.gold, 0.032 * side, 0.033, 0, 0.045, 0.008, 1.54);
    box(lid, m.cyan, 0.035 * side, 0.04, 0, 0.012, 0.008, 1.16);
    for (let i = -3; i <= 3; i++)
      box(
        lid,
        i ? m.dark : m.red,
        0.35 * side,
        0.04,
        i * 0.14,
        0.41,
        0.025,
        0.064,
      );
    bake(blade, "compact");
    return blade;
  });
  return (t: number) => {
    const extend = smooth(t, 0.1, 0.69);
    boom.scale.y = 0.025 + extend * 0.68;
    head.position.z = boom.scale.y;
    const split = smooth(t, 0.29, 0.71);
    shutters.forEach((s, i) => {
      s.rotation.y = (i ? 1 : -1) * split * 1.71;
    });
    return head.position.z;
  };
}

// Twin linear guides carry the model out of the split disk. The last
// joint slides under the cradle while it turns about the vertical bearing.
function guides(root: T.Group, m: Palette, id: Pavilion) {
  const slide = group(root);
  const fork = group(slide);
  const gap =
    id === "desk" ? 0.47 : id === "lab" ? 0.37 : id === "plaza" ? 0.36 : 0.51;
  const spacing = id === "desk" ? 0.36 : 0.28;
  for (const s of [-1, 1]) {
    const x = s * spacing;
    box(fork, m.dark, x, -gap, -0.416, 0.083, 0.09, 0.864);
    box(fork, m.gold, x, -gap + 0.051, -0.427, 0.046, 0.014, 0.823);
    box(fork, m.cyan, x, -gap + 0.06, -0.397, 0.011, 0.006, 0.742);
    for (const z of [-0.67, -0.41, -0.15]) {
      box(fork, m.blue, x, -gap, z, 0.103, 0.106, 0.035);
    }
    box(fork, m.gold, x, -gap, 0, 0.106, 0.119, 0.061);
    box(fork, m.milk, x, -gap, 0.034, 0.059, 0.015, 0.012);
  }
  box(fork, m.blue, 0, -gap, 0, spacing * 2, 0.091, 0.06);
  drum(fork, m.gold, 0, -gap + 0.039, 0, 0.155, 0.091);
  ring(fork, m.cyan, 0.155, -gap + 0.054, 0.007);
  if (id === "sky") {
    drum(fork, m.dark, 0, -0.383, 0, 0.12, 0.1);
    ring(fork, m.milk, 0.115, -0.338, 0.009);
  } else if (id === "plaza") drum(fork, m.gold, 0, -0.238, 0, 0.11, 0.119);
  else if (id === "lab") drum(fork, m.dark, 0, -0.255, 0, 0.114, 0.107);
  bake(fork, "compact");
  return (lift: number, z: number) => {
    slide.visible = lift > 0.03;
    slide.position.z = z;
    slide.scale.set(0.42 + lift * 0.58, lift, lift);
  };
}
function sun() {
  // A luminous, marbled enamel globe. Bake its surface once, animate only
  // the axis and orbit pivots in the plaza render loop.
  const w = 256,
    h = 128;
  const pixels = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = (turn * x) / w,
        b = (Math.PI * y) / h;
      const fire =
        0.5 +
        0.24 * Math.sin(16 * a + 3 * Math.sin(19 * b + Math.sin(7 * a))) +
        0.26 * Math.sin(51 * b + 5 * Math.cos(9 * a + 8 * b));
      const k = (x + w * y) * 4;
      pixels[k] = 255;
      pixels[k + 1] = 112 + 135 * fire;
      pixels[k + 2] = 16 + 119 * fire * fire;
      pixels[k + 3] = 255;
    }
  const map = new T.DataTexture(pixels, w, h);
  map.colorSpace = T.SRGBColorSpace;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return new T.MeshBasicMaterial({ map });
}
function skyModel(p: T.Group, m: Palette) {
  const center = group(p);
  glass(center, sun(), 0, 0, 0, 0.143);
  for (const angle of [0, 0.6, 1.2, 1.8, 2.4]) {
    const band = group(center);
    band.rotation.z = angle;
    ring(band, m.milk, 0.153, 0, 0.0016);
  }
  bake(center, "compact");
  const orbiters = [m.teal, m.red, m.gold, m.ivory].map((mat, i) => {
    const node = group(p);
    node.rotation.z = -0.28 + i * 0.115;
    node.rotation.x = 0.36 + i * 0.035;
    const r = 0.257 + i * 0.148;
    ring(node, i % 2 ? m.gold : m.milk, r, 0, 0.0035);
    const spindle = group(node);
    const planet = group(spindle, r, 0, 0);
    const radius = [0.048, 0.065, 0.092, 0.052][i];
    glass(planet, mat, 0, 0, 0, radius);
    if (i === 2) {
      planet.rotation.z = -0.38;
      for (const k of [1.32, 1.48, 1.63])
        ring(planet, m.ivory, radius * k, 0, 0.004);
    } else {
      ring(planet, m.gold, radius, 0, 0.003);
      glass(planet, m.milk, 0, radius + 0.029, 0, 0.012);
    }
    bake(planet, "compact");
    return spindle;
  });
  return (t: number, s: number) => {
    center.rotation.y = t * 2 + s * 0.32;
    orbiters.forEach(
      (o, i) =>
        (o.rotation.y = i * 2.25 - (1 - t) * 2.5 + (s * 0.42) / (1 + i * 0.62)),
    );
  };
}

function labModel(p: T.Group, m: Palette) {
  const fixed = group(p, 0, -0.169, 0);
  box(fixed, m.blue, 0, -0.044, 0, 1.55, 0.086, 0.59);
  box(fixed, m.gold, 0, -0.04, 0.294, 1.55, 0.018, 0.012);
  for (let i = -20; i <= 20; i++) {
    box(
      fixed,
      i % 5 ? m.gold : m.milk,
      i * 0.036,
      -0.019,
      0.3,
      0.005,
      i % 5 ? 0.013 : 0.025,
      0.008,
    );
  }
  // Mipmapped engraving avoids sub-pixel geometry shimmering on a phone.
  const glassPanel = print(fixed, 1.48, 0.555, (c) => {
    const g = c.createLinearGradient(0, 0, 700, 280);
    g.addColorStop(0, "#132433");
    g.addColorStop(0.5, "#225069");
    g.addColorStop(1, "#0c1b2b");
    c.fillStyle = g;
    c.fillRect(0, 0, 768, 288);
    for (let x = 0; x <= 48; x++) {
      c.fillStyle = x % 4 ? "#72d4d94f" : "#88eee9ad";
      c.fillRect(16 * x - 1, 0, 2, 288);
    }
    for (let y = 0; y <= 18; y++) {
      c.fillStyle = (y - 9) % 4 ? "#72d4d94f" : "#88eee9ad";
      c.fillRect(0, 16 * y - 1, 768, 2);
    }
    c.fillStyle = "#ffe3b2";
    for (let x = 0; x <= 12; x++)
      for (let y = 0; y <= 4; y++) {
        c.fillRect(x * 64 - 5, 16 + y * 64 - 1, 10, 2);
        c.fillRect(x * 64 - 1, 16 + y * 64 - 5, 2, 10);
      }
  });
  glassPanel.rotation.x = -Math.PI / 2;
  glassPanel.position.y = 0.002;
  const gun = group(fixed, -0.62, 0.07, 0);
  drum(gun, m.gold, 0, -0.04, 0, 0.112, 0.055);
  const barrel = group(gun);
  barrel.rotation.z = (-52 * Math.PI) / 180;
  drum(barrel, m.blue, 0, 0.024, 0, 0.064, 0.205);
  for (const y of [-0.045, 0.072, 0.13]) ring(barrel, m.gold, 0.064, y, 0.009);
  for (const r of [0.04, 0.08, 0.12]) {
    const target = group(fixed, 0.62, 0.011, 0);
    ring(target, m.amber, r, 0, 0.006);
  }
  const f = flight(38, 25);
  const at = (fraction: number) => {
    const { x, y } = sample(f, f.duration * fraction);
    return new T.Vector3(
      (x / f.distance - 0.5) * 1.24,
      0.077 + (y / f.distance) * 1.24,
      0,
    );
  };
  const arc = new T.CatmullRomCurve3(
    Array.from({ length: 41 }, (_, i) => at(i / 40)),
  );
  part(fixed, new T.TubeGeometry(arc, 48, 0.003, 6, false), m.amber, 0, 0, 0);
  for (let i = 0; i <= 20; i++)
    glass(fixed, m.milk, ...at(i / 20).toArray(), 0.009);
  const plaque = print(fixed, 0.79, 0.111, (c) => {
    c.fillStyle = "#102539";
    c.fillRect(0, 0, 768, 110);
    c.font = "bold 50px monospace";
    c.fillStyle = "#fdbe73";
    c.fillText("38°   /   25 m/s   /   3,14 s", 14, 72, 739);
  });
  plaque.position.set(0, -0.123, 0.293);
  bake(fixed);
  const ball = group(p, 0, -0.169, 0);
  const shot = glass(ball, m.red, 0, 0, 0, 0.053);
  return (t: number, s: number) =>
    shot.position.copy(at((0.5 * t + s / f.duration) % 1));
}
function deskModel(p: T.Group, m: Palette, entry?: Entry) {
  const spine = group(p, 0, 0, 0);
  const covers = [-1, 1].map((side) => {
    const panel = group(spine);
    const x = side * 0.302;
    box(panel, m.blue, x, 0, 0, 0.596, 0.827, 0.056);
    for (const y of [-0.38, 0.38])
      box(panel, m.gold, x, y, 0.032, 0.577, 0.024, 0.023);
    box(panel, m.ivory, x, 0, 0.067, 0.55, 0.744, 0.075);
    for (let n = 0; n < 4; n++)
      box(
        panel,
        m.gold,
        x + side * 0.275,
        0,
        0.04 + n * 0.016,
        0.004,
        0.72,
        0.003,
      );
    const page = print(panel, 0.548, 0.742, (c) => {
      c.fillStyle = "#ffebc3";
      c.fillRect(0, 0, 768, 1040);
      c.strokeStyle = "#ad692a";
      c.lineWidth = 4;
      c.strokeRect(37, 37, 694, 966);
      c.fillStyle = "#a94916";
      c.font = "bold 39px monospace";
      c.fillText(side < 0 ? "01   /   TÁC GIẢ" : "02   /   BÀI VIẾT", 83, 133);
      c.fillStyle = "#1a2632";
      if (side < 0) {
        c.font = "bold 143px Georgia";
        c.fillText("Nguyên", 76, 352, 613);
        c.font = "42px monospace";
        c.fillText("AI ENGINEER BLOG", 86, 454);
        c.strokeStyle = "#904919";
        c.lineWidth = 5;
        for (let k = 0; k < 6; k++) {
          c.beginPath();
          c.ellipse(384, 712, 218, 72, (k * Math.PI) / 6, 0, turn);
          c.stroke();
        }
        c.fillStyle = "#c44916";
        c.beginPath();
        c.arc(384, 712, 37, 0, turn);
        c.fill();
      } else {
        c.font = "bold 72px Georgia";
        let line = "",
          y = 287;
        for (const word of (entry?.title ?? "AI Engineer Blog").split(" ")) {
          if (line && c.measureText(line + word).width > 604) {
            c.fillText(line, 80, y, 605);
            line = "";
            y += 88;
          }
          if (y > 754) break;
          line += word + " ";
        }
        c.fillText(line, 80, y, 605);
        for (let i = 0; i < 3; i++) {
          c.fillStyle = "#db5a1d";
          c.beginPath();
          const a = 96 + i * 51;
          c.moveTo(a, 900);
          c.lineTo(a + 48, 818);
          c.lineTo(a + 86, 818);
          c.lineTo(a + 38, 900);
          c.fill();
        }
      }
    });
    page.position.set(x, 0, 0.106);
    bake(panel);
    if (side > 0 && entry) panel.name = "journal-article";
    return panel;
  });
  for (const y of [-0.31, -0.23, 0.23, 0.31])
    drum(spine, m.gold, 0, y, 0.024, 0.041, 0.038, 16);
  const bookmark = box(spine, m.red, 0.48, -0.409, 0.114, 0.061, 0.189, 0.011);
  return (t: number) => {
    covers.forEach(
      (panel, i) => (panel.rotation.y = (i ? 1 : -1) * (-1.14 + 0.99 * t)),
    );
    bookmark.visible = t > 0.97;
    spine.rotation.x = -0.26 * t;
  };
}

function plazaModel(p: T.Group, m: Palette) {
  const deck = group(p);
  deck.rotation.x = 0.43;
  drum(deck, m.blue, 0, -0.21, 0, 0.77, 0.08);
  for (let i = 1; i <= 8; i++)
    ring(deck, i % 2 ? m.teal : m.gold, i * 0.094, -0.164, 0.005);
  radial(deck, 24, (g) => box(g, m.gold, 0, -0.16, 0.41, 0.006, 0.007, 0.611));
  bake(deck, "compact");
  const blocks = zones.map(({ x, z, radius, id }) => {
    const building = group(deck, x * 0.033, -0.145, z * 0.033);
    const tall = id === "core";
    const r = radius * 0.029;
    drum(building, m.ivory, 0, 0.09, 0, r, 0.18, 24);
    for (const y of [0.02, 0.087, 0.174]) ring(building, m.gold, r, y, 0.014);
    if (tall) {
      drum(building, m.teal, 0, 0.255, 0, r * 0.68, 0.35);
      for (let i = 0; i < 5; i++)
        ring(building, m.gold, r * 0.75, 0.21 + i * 0.05, 0.009);
      glass(building, m.amber, 0, 0.48, 0, 0.086);
    } else
      glass(building, id === "plaza" ? m.teal : m.red, 0, 0.167, 0, r * 0.88);
    bake(building, "compact");
    return building;
  });
  return (t: number, s: number) => {
    deck.rotation.y = (1 - t) * 1.3 + s * 0.14;
    blocks.forEach(
      (b, i) =>
        (b.scale.y = 0.02 + 0.98 * smooth(t, i * 0.08, 0.65 + i * 0.08)),
    );
  };
}

// All parts belong to this assembly. No shared materials with the plaza.
// Building only the selected instrument keeps the normal walk budget intact.
export function instrument(id: Pavilion, entry?: Entry) {
  const root = new T.Group();
  const m = finishes();
  const advance = rail(root, m, id === "sky");
  const tracks = guides(root, m, id);
  const cradle = group(root);
  const model = group(cradle);
  const animate = {
    lab: labModel,
    desk: deskModel,
    plaza: plazaModel,
    sky: skyModel,
  }[id](model, m, entry);
  let yaw = 0,
    pitch = 0;
  return {
    root,
    model,
    rotate(dx: number, dy: number) {
      yaw += dx * 0.009;
      pitch = T.MathUtils.clamp(pitch + dy * 0.008, -0.65, 0.68);
    },
    update(t: number, seconds: number) {
      root.visible = t > 0.06;
      const distance = advance(t);
      const lift = smooth(t, 0.37, 0.94);
      cradle.position.z = distance + 0.095 + lift * (deployedReach - 0.8);
      tracks(lift, cradle.position.z);
      cradle.visible = lift > 0.01;
      cradle.scale.setScalar(0.04 + 0.96 * lift);
      model.rotation.set(pitch, yaw + (1 - lift) * -0.93, 0, "YXZ");
      animate(smooth(t, 0.48, 1), seconds);
    },
  };
}
