import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { box, drum, group, part, radial, ring, type Paint } from "./parts";

type Palette = Record<
  "ink" | "ivory" | "copper" | "gold" | "orange" | "teal" | "glass" | "light",
  Paint
>;
const quarterTurn = Math.PI / 2;
const sides = [-1, 1];

function shell(
  g: T.Group,
  m: Paint,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r = 0.025,
) {
  return part(g, new RoundedBoxGeometry(w, h, d, 1, r), m, x, y, z);
}

function button(
  g: T.Group,
  m: Paint,
  x: number,
  y: number,
  z: number,
  r: number,
  depth: number,
) {
  drum(g, m, x, y, z, r, depth, 16).rotation.x = quarterTurn;
}

function arch(
  g: T.Group,
  m: Paint,
  y: number,
  z: number,
  radius: number,
  gauge: number,
  bottom: number,
) {
  part(g, new T.TorusGeometry(radius, gauge, 10, 20, Math.PI), m, 0, y, z);
  for (const side of sides)
    drum(g, m, side * radius, (y + bottom) / 2, z, gauge, y - bottom, 10);
}

// Each bus is split at the midpoint so the two plugs separate with their trays.
function tray(g: T.Group, p: Palette, index: number) {
  shell(g, p.ink, 0, 0.065, 0, 0.96, 0.13, 0.98, 0.04);
  shell(g, p.copper, 0, 0.143, 0, 1, 0.054, 1.02);
  shell(g, p.ivory, 0, 0.216, 0, 1, 0.12, 1.04, 0.04);
  shell(g, p.ink, 0, 0.284, 0, 0.91, 0.056, 0.91);
  for (const side of sides) {
    if (index + side >= 0 && index + side <= 2) {
      for (const z of [-0.29, 0.29]) {
        drum(g, p.gold, side * 0.525, 0.165, z, 0.066, 0.07, 12).rotation.z =
          quarterTurn;
        drum(g, p.ink, side * 0.508, 0.165, z, 0.08, 0.035, 12).rotation.z =
          quarterTurn;
      }
    }
    for (const z of [-0.41, 0.41])
      drum(g, p.gold, side * 0.41, 0.315, z, 0.028, 0.016, 6);
  }
  box(g, p.ink, 0, 0.22, 0.521, 0.39, 0.082, 0.016);
  for (let i = 0; i <= index; i++)
    box(g, p.light, (i - index / 2) * 0.09, 0.22, 0.531, 0.058, 0.038, 0.011);
  for (const s of sides)
    box(g, p.orange, s * 0.339, 0.222, 0.521, 0.16, 0.026, 0.01);
}

// Desktop browser and portable terminal share the same hinged display.
function terminal(g: T.Group, p: Palette, portable: boolean) {
  const hinge = portable ? 0.586 : 0.847;
  const back = portable ? -0.242 : 0;
  shell(g, p.copper, 0, 0.355, 0, 0.77, 0.09, 0.65);
  shell(g, p.ivory, 0, 0.441, 0, 0.86, 0.096, 0.72);
  if (portable) {
    shell(g, p.ink, 0, 0.516, 0, 0.91, 0.075, 0.75);
    for (let row = 0; row < 4; row++)
      for (let i = -4; i <= 4; i++)
        box(
          g,
          p.ivory,
          i * 0.087,
          0.559,
          row * 0.074 - 0.161,
          0.075,
          0.017,
          0.057,
        );
    box(g, p.glass, 0, 0.556, 0.221, 0.316, 0.013, 0.152);
  } else {
    shell(g, p.ink, 0, 0.676, 0, 0.25, 0.41, 0.17);
    box(g, p.gold, 0, 0.666, 0.09, 0.108, 0.37, 0.02);
    drum(g, p.copper, 0, 0.507, 0, 0.234, 0.067, 24);
  }
  drum(g, p.gold, 0, hinge, back, 0.057, 0.718, 16).rotation.z = quarterTurn;
  const screen = group(g, 0, hinge, back);
  screen.rotation.x = portable ? -0.135 : -0.19;
  if (portable) screen.scale.y = 1.11;
  shell(screen, p.ivory, 0, 0.371, 0, 0.984, 0.746, 0.116, 0.047);
  const bezel = group(screen, 0, 0.366, -0.058);
  button(bezel, p.copper, 0, 0, 0, 0.156, 0.02);
  button(bezel, p.ink, 0, 0, -0.017, 0.127, 0.019);
  for (let i = -1; i <= 1; i++)
    box(
      bezel,
      i === 0 ? p.gold : p.light,
      0.057 * i,
      0,
      -0.029,
      0.029,
      0.104,
      0.01,
    ).rotation.z = 0.34;
  for (const s of sides)
    for (let i = 0; i < 3; i++)
      box(bezel, p.ink, 0.312 * s, -0.213 + i * 0.043, 0, 0.131, 0.019, 0.013);
  shell(screen, p.ink, 0, 0.374, 0.06, 0.917, 0.672, 0.045, 0.022);
  box(screen, p.glass, 0, 0.375, 0.084, 0.857, 0.601, 0.008);
  box(screen, p.teal, 0, 0.611, 0.094, 0.857, 0.131, 0.014);
  for (const [i, m] of [p.orange, p.gold, p.light].entries())
    button(screen, m, -0.355 + i * 0.08, 0.612, 0.105, 0.024, 0.018);
  box(screen, p.ink, 0.132, 0.612, 0.105, 0.493, 0.071, 0.013);
  box(screen, p.light, 0.09, 0.612, 0.114, 0.332, 0.021, 0.009);
  if (portable) {
    for (const s of sides)
      box(
        screen,
        p.light,
        -0.22,
        0.31 + s * 0.059,
        0.1,
        0.18,
        0.04,
        0.021,
      ).rotation.z = -s * 0.73;
    box(screen, p.gold, 0.04, 0.211, 0.1, 0.218, 0.042, 0.02);
  } else {
    // Search lens cast in relief on the browser face.
    part(
      screen,
      new T.TorusGeometry(0.106, 0.022, 8, 24),
      p.gold,
      -0.222,
      0.342,
      0.114,
    );
    box(screen, p.gold, -0.106, 0.222, 0.115, 0.151, 0.047, 0.041).rotation.z =
      -0.8;
    for (const [i, w] of [0.318, 0.238, 0.281].entries())
      box(
        screen,
        i === 0 ? p.light : p.teal,
        0.031 + w / 2,
        0.416 - i * 0.095,
        0.104,
        w,
        0.041,
        0.02,
      );
  }
}

function globe(g: T.Group, p: Palette) {
  drum(g, p.copper, 0, 0.375, 0, 0.422, 0.138, 32);
  drum(g, p.ink, 0, 0.47, 0, 0.351, 0.098, 32);
  ring(g, p.light, 0.353, 0.483, 0.018);
  drum(g, p.gold, 0, 0.551, 0, 0.27, 0.075, 24);
  drum(g, p.teal, 0, 0.699, 0, 0.092, 0.261, 16);
  drum(g, p.gold, 0, 0.817, 0, 0.136, 0.068, 24);
  const globe = group(g, 0, 1.255, 0);
  globe.rotation.z = -0.29;
  part(globe, new T.SphereGeometry(0.428, 28, 18), p.glass, 0, 0, 0);
  drum(globe, p.copper, 0, 0, 0, 0.031, 1.09, 12);
  for (const s of sides) {
    drum(globe, p.gold, 0, s * 0.48, 0, 0.073, 0.083, 16);
    ring(globe, p.teal, 0.377, s * 0.216, 0.014);
  }
  ring(globe, p.teal, 0.434, 0, 0.017);
  for (let i = 0; i < 4; i++) {
    const meridian = group(globe);
    meridian.rotation.y = (i * quarterTurn) / 2;
    ring(meridian, p.teal, 0.437, 0, 0.012).rotation.x = 0;
  }
  const orbit = group(globe);
  orbit.rotation.z = 0.75;
  orbit.rotation.x = 0.24;
  ring(orbit, p.gold, 0.578, 0, 0.022);
  radial(orbit, 5, (node) => {
    part(node, new T.SphereGeometry(0.054, 10, 6), p.light, 0, 0, 0.578);
    drum(node, p.copper, 0, 0, 0.494, 0.013, 0.123, 8).rotation.x = quarterTurn;
  });
}

function padlock(g: T.Group, p: Palette) {
  drum(g, p.copper, 0, 0.386, 0, 0.386, 0.151, 24);
  drum(g, p.ink, 0, 0.487, 0, 0.331, 0.056, 24);
  arch(g, p.gold, 1.33, 0, 0.257, 0.077, 1.05);
  for (const side of sides)
    drum(g, p.ink, side * 0.257, 1.117, 0, 0.104, 0.095, 20);
  shell(g, p.copper, 0, 0.816, 0, 0.883, 0.631, 0.515, 0.079);
  shell(g, p.ivory, 0, 0.818, 0.043, 0.855, 0.569, 0.487, 0.056);
  shell(g, p.ink, 0, 0.816, -0.259, 0.731, 0.458, 0.03, 0.012);
  // Raised verification mark on the back of the lock.
  box(g, p.light, 0.083, 0.802, -0.284, 0.154, 0.05, 0.022).rotation.z = 0.78;
  box(g, p.light, -0.052, 0.858, -0.284, 0.312, 0.05, 0.022).rotation.z = -0.78;
  button(g, p.gold, 0, 0.836, 0.296, 0.192, 0.028);
  button(g, p.ink, 0, 0.874, 0.317, 0.074, 0.021);
  box(g, p.ink, 0, 0.789, 0.317, 0.069, 0.142, 0.019);
  for (const s of sides)
    for (const y of [0.638, 0.996])
      button(g, p.copper, s * 0.318, y, 0.288, 0.024, 0.014);
}

// Receding hoops and threshold lights give the edge gateway a visible bore.
function gateway(g: T.Group, p: Palette) {
  shell(g, p.copper, 0, 0.376, 0, 0.947, 0.137, 0.858);
  box(g, p.glass, 0, 0.455, 0, 0.68, 0.046, 0.814);
  for (let i = 0; i < 3; i++) {
    const z = 0.282 - i * 0.282;
    arch(g, i === 0 ? p.ivory : p.copper, 1.32, z, 0.41, 0.082, 0.438);
    arch(g, i === 0 ? p.light : p.teal, 1.32, z, 0.32, 0.019, 0.462);
    box(g, p.teal, 0, 0.479, z, 0.629, 0.016, 0.043);
    for (const s of sides) drum(g, p.ink, s * 0.41, 0.548, z, 0.103, 0.247, 12);
  }
  for (const s of sides) {
    box(g, p.gold, s * 0.41, 1.277, 0, 0.107, 0.11, 0.659);
    box(g, p.orange, s * 0.41, 0.838, 0, 0.108, 0.174, 0.692);
    box(g, p.ink, s * 0.41, 0.838, 0.36, 0.122, 0.186, 0.043);
    box(g, p.light, s * 0.41, 0.838, 0.391, 0.041, 0.126, 0.023);
  }
  shell(g, p.ink, 0, 1.754, 0, 0.291, 0.16, 0.766);
  for (const s of sides)
    box(g, p.orange, 0, 1.753, s * 0.392, 0.216, 0.082, 0.028);
  // A scalloped cloud floats inside the innermost arch.
  const cloud = group(g, 0, 1.012, 0.207);
  button(cloud, p.teal, 0, 0.078, 0, 0.168, 0.108);
  for (const s of sides) button(cloud, p.teal, s * 0.156, 0, 0, 0.105, 0.099);
  box(cloud, p.teal, 0, -0.047, 0, 0.308, 0.118, 0.103);
  for (const s of sides)
    box(
      cloud,
      p.light,
      s * 0.044,
      0.019,
      0.062,
      0.037,
      0.132,
      0.022,
    ).rotation.z = -s * 0.756;
  box(cloud, p.light, 0, 0.119, 0.062, 0.036, 0.135, 0.022);
}

function server(g: T.Group, p: Palette) {
  shell(g, p.copper, 0, 0.393, 0, 0.827, 0.165, 0.769);
  shell(g, p.ink, 0, 0.929, 0, 0.748, 1.077, 0.699, 0.049);
  for (const s of sides) {
    shell(g, p.ivory, s * 0.366, 0.933, 0, 0.092, 1.052, 0.728);
    box(g, p.copper, s * 0.415, 0.924, -0.18, 0.02, 0.972, 0.079);
    for (let i = 0; i < 7; i++)
      box(g, p.ink, s * 0.414, 0.686 + i * 0.078, 0.084, 0.012, 0.034, 0.28);
  }
  for (const y of [0.773, 1.149]) {
    button(g, p.copper, 0, y, -0.357, 0.169, 0.034);
    button(g, p.glass, 0, y, -0.378, 0.144, 0.027);
    for (let i = -2; i <= 2; i++)
      box(g, p.ink, 0, y + i * 0.049, -0.395, 0.312, 0.024, 0.016);
  }
  for (const s of sides) {
    box(g, p.gold, s * 0.139, 0.521, -0.354, 0.204, 0.081, 0.029);
    box(g, p.ink, s * 0.139, 0.521, -0.367, 0.161, 0.05, 0.022);
  }
  for (let i = 0; i < 5; i++) {
    const y = 0.565 + i * 0.181;
    shell(g, p.glass, 0, y, 0.357, 0.603, 0.14, 0.078, 0.012);
    box(g, p.gold, -0.13, y, 0.399, 0.259, 0.026, 0.019);
    button(g, i === 3 ? p.orange : p.teal, 0.132, y, 0.405, 0.031, 0.02);
    button(g, p.light, 0.231, y, 0.402, 0.023, 0.02);
  }
  shell(g, p.ivory, 0, 1.444, 0, 0.861, 0.128, 0.787);
  box(g, p.orange, 0, 1.448, 0.396, 0.293, 0.044, 0.015);
  drum(g, p.ink, 0, 1.507, 0, 0.283, 0.036, 24);
  ring(g, p.copper, 0.284, 1.523, 0.018);
  radial(group(g, 0, 1.531, 0), 8, (blade) => {
    box(blade, p.teal, 0, 0, 0.151, 0.079, 0.017, 0.173).rotation.y = 0.38;
  });
  drum(g, p.gold, 0, 1.543, 0, 0.105, 0.038, 16);
}

function windows(g: T.Group, p: Palette, y: number) {
  box(g, p.ink, 0, y, -0.356, 0.73, 0.258, 0.034);
  for (let i = -2; i <= 2; i++)
    box(g, p.teal, i * 0.14, y, -0.378, 0.109, 0.196, 0.023);
  box(g, p.copper, 0, y + 0.149, -0.378, 0.757, 0.045, 0.107);
}

function factory(g: T.Group, p: Palette) {
  shell(g, p.copper, 0, 0.392, 0, 0.874, 0.163, 0.782);
  shell(g, p.ivory, 0, 0.741, 0, 0.828, 0.604, 0.701);
  windows(g, p, 0.752);
  for (const [i, h] of [0.742, 0.491].entries()) {
    const x = -0.247 + i * 0.333;
    drum(g, p.ink, x, 1.054, -0.177, 0.142, 0.16, 20);
    part(
      g,
      new T.CylinderGeometry(0.078, 0.119, h, 20),
      p.copper,
      x,
      1.069 + h / 2,
      -0.177,
    );
    drum(g, p.ivory, x, 1.069 + h - 0.123, -0.177, 0.091, 0.121, 20);
    drum(g, p.orange, x, 1.069 + h - 0.045, -0.177, 0.092, 0.061, 20);
    drum(g, p.ink, x, 1.069 + h, -0.177, 0.109, 0.058, 20);
    drum(g, p.gold, x, 1.069 + h + 0.032, -0.177, 0.059, 0.014, 16);
  }
  for (let i = -1; i <= 1; i++) {
    const x = i * 0.277;
    const glazing = new T.Shape();
    glazing.moveTo(-0.132, 0);
    glazing.lineTo(0.132, 0);
    glazing.lineTo(0.132, 0.174);
    glazing.lineTo(-0.132, 0.055);
    glazing.closePath();
    part(
      g,
      new T.ExtrudeGeometry(glazing, { depth: 0.364, bevelEnabled: false }),
      p.teal,
      x,
      1.038,
      -0.027,
    );
    box(g, p.ink, x, 1.169, 0.147, 0.305, 0.05, 0.392).rotation.z = 0.431;
  }
  for (let i = 0; i < 3; i++)
    box(g, p.glass, 0.415, 0.729, -0.219 + i * 0.207, 0.023, 0.307, 0.148);
  box(g, p.ink, 0, 0.726, 0.354, 0.748, 0.464, 0.042);
  const gear = group(g, 0, 0.724, 0.407);
  button(gear, p.orange, 0, 0, 0, 0.165, 0.082);
  const teeth = group(gear);
  teeth.rotation.x = quarterTurn;
  radial(teeth, 8, (tooth) => {
    box(tooth, p.orange, 0, 0, 0.175, 0.066, 0.069, 0.081);
  });
  button(gear, p.gold, 0, 0, 0.043, 0.088, 0.038);
  button(gear, p.ink, 0, 0, 0.064, 0.051, 0.018);
}

function registry(g: T.Group, p: Palette) {
  shell(g, p.copper, 0, 0.391, 0, 0.934, 0.159, 0.867);
  const wall = new T.Shape();
  wall.moveTo(-0.43, 0);
  wall.lineTo(0.43, 0);
  wall.lineTo(0.43, 0.843);
  wall.lineTo(0, 1.132);
  wall.lineTo(-0.43, 0.843);
  wall.closePath();
  part(
    g,
    new T.ExtrudeGeometry(wall, { depth: 0.704, bevelEnabled: false }),
    p.ivory,
    0,
    0.446,
    -0.352,
  );
  windows(g, p, 0.709);
  windows(g, p, 1.08);
  for (const s of sides) {
    box(g, p.ink, s * 0.253, 1.414, 0, 0.627, 0.078, 0.866).rotation.z =
      -s * 0.59;
    box(g, p.copper, s * 0.253, 1.417, 0.436, 0.629, 0.078, 0.028).rotation.z =
      -s * 0.59;
    for (const z of [-0.3, -0.1, 0.1, 0.3])
      box(g, p.copper, s * 0.259, 1.454, z, 0.58, 0.017, 0.019).rotation.z =
        -s * 0.59;
    box(g, p.teal, s * 0.432, 0.894, 0, 0.018, 0.487, 0.583);
    for (const z of [-0.21, 0, 0.21])
      box(g, p.ivory, s * 0.447, 0.891, z, 0.025, 0.502, 0.04);
  }
  shell(g, p.gold, 0, 1.593, 0, 0.105, 0.079, 0.924);
  button(g, p.copper, 0, 1.318, 0.366, 0.112, 0.033);
  button(g, p.ink, 0, 1.318, 0.386, 0.08, 0.027);
  box(g, p.light, 0, 1.318, 0.407, 0.076, 0.076, 0.021).rotation.z =
    quarterTurn / 2;
  box(g, p.ink, 0, 0.794, 0.36, 0.693, 0.669, 0.035);
  for (let i = 0; i < 3; i++)
    box(g, p.glass, 0, 1.066 - i * 0.064, 0.39, 0.626, 0.053, 0.049);
  box(g, p.orange, 0, 1.123, 0.392, 0.719, 0.066, 0.069);
  for (const [x, y] of [
    [-0.147, 0.58],
    [0.147, 0.58],
    [0, 0.799],
  ]) {
    shell(g, p.copper, x, y, 0.482, 0.28, 0.218, 0.239, 0.019);
    box(g, p.gold, x, y, 0.604, 0.254, 0.176, 0.012);
    box(g, p.ink, x, y + 0.054, 0.612, 0.05, 0.087, 0.014);
    box(g, p.light, x - 0.073, y - 0.043, 0.613, 0.075, 0.035, 0.013);
  }
}

export function relayModel(
  topic: "dns" | "tunnel" | "pipeline",
  stages: T.Group[],
  p: Palette,
): void {
  const [left, center, right] = stages.map((stage, i) => {
    const base = group(stage, (i - 1) * 1.12);
    tray(base, p, i);
    return base;
  });
  if (topic === "dns") {
    terminal(left, p, false);
    globe(center, p);
    padlock(right, p);
  } else if (topic === "tunnel") {
    terminal(group(left, -0.046, 0, 0.046), p, true);
    gateway(center, p);
    server(right, p);
  } else {
    factory(left, p);
    registry(center, p);
    server(right, p);
  }
}
