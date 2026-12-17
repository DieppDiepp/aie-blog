import * as T from "three";
import { box, drum, group, part, radial, ring } from "./parts";

type Palette = Record<
  | "ink"
  | "ivory"
  | "copper"
  | "gold"
  | "orange"
  | "teal"
  | "glass"
  | "light",
  T.Material
>;

function crate(
  parent: T.Group,
  p: Palette,
  panel: T.Material,
  y: number,
  z: number,
) {
  const shell = group(parent, 0, y, z);
  box(shell, panel, 0, 0, 0, 2.32, 0.93, 0.96);
  const trim = panel === p.ivory ? p.teal : p.ivory;

  // Taper the crowns of the corrugations so the sheet catches grazing light.
  for (let i = -6; i <= 6; i++) {
    const x = i * 0.17;
    box(shell, panel, x, 0.476, 0, 0.095, 0.037, 0.91);
    for (const side of [-1, 1]) {
      const rib = box(shell, panel, x, 0, side * 0.495, 0.114, 0.87, 0.046);
      const v = rib.geometry.getAttribute("position");
      for (let j = 0; j < v.count; j++)
        if (v.getZ(j) * side > 0) v.setX(j, v.getX(j) * 0.58);
      rib.geometry.computeVertexNormals();
    }
  }

  for (const sign of [-1, 1]) {
    const face = group(shell);
    if (sign < 0) face.rotation.y = Math.PI;
    box(face, p.ink, 0, 0, 0.526, 0.78, 0.44, 0.036);
    box(face, p.copper, 0, -0.191, 0.547, 0.78, 0.035, 0.016);
    for (let j = -1; j <= 1; j++)
      box(
        face,
        j ? trim : p.light,
        j * 0.175,
        0.015,
        0.555,
        0.105,
        0.29,
        0.028,
      ).rotation.z = -0.39;
    box(face, trim, -0.871, 0.25, 0.521, 0.29, 0.16, 0.023);
    for (let j = 0; j < 4; j++)
      box(face, p.ink, -0.97 + j * 0.058, 0.25, 0.537, 0.021, 0.094, 0.012);

    // Corner castings, lifting holes, sidelights and the transverse rails.
    for (const h of [-1, 1]) {
      box(face, p.ink, 0, h * 0.469, 0.499, 2.36, 0.093, 0.081);
      box(face, p.gold, 0, h * 0.443, 0.541, 2.18, 0.02, 0.014);
      box(face, p.ink, 1.187, h * 0.464, 0, 0.104, 0.108, 1.035);
      for (const end of [-1, 1]) {
        const x = end * 1.178;
        box(face, p.copper, x, h * 0.463, 0.492, 0.153, 0.14, 0.142);
        box(face, p.ink, x, h * 0.463, 0.565, 0.075, 0.056, 0.012);
        if (h > 0) box(face, p.ink, x, 0.536, 0.492, 0.08, 0.012, 0.057);
        else {
          box(face, p.ink, x, -0.536, 0.492, 0.115, 0.034, 0.114);
          const lampX = end * 0.947;
          box(face, p.light, lampX, -0.474, 0.548, 0.172, 0.038, 0.023);
        }
      }
    }
    for (const end of [-1, 1])
      box(face, trim, end * 1.177, 0, 0.498, 0.105, 0.85, 0.085);
  }

  // The loading end faces +X. Each door has its own pair of locking bars.
  const doors = group(shell, 1.16, 0, 0);
  doors.rotation.y = Math.PI / 2;
  box(doors, p.ink, 0, 0, 0, 0.98, 0.86, 0.064);
  for (const side of [-1, 1]) {
    box(doors, panel, side * 0.223, 0, 0.034, 0.426, 0.795, 0.048);
    for (const h of [-1, 0, 1]) {
      box(doors, p.copper, side * 0.438, h * 0.303, 0.064, 0.11, 0.072, 0.062);
      box(doors, panel, side * 0.222, h * 0.222, 0.061, 0.349, 0.09, 0.023);
    }
    for (const offset of [0.104, 0.318]) {
      drum(doors, p.gold, side * offset, 0, 0.094, 0.024, 0.864, 8);
      for (const h of [-1, 1])
        box(doors, p.ink, side * offset, h * 0.308, 0.091, 0.073, 0.065, 0.076);
    }
    box(doors, trim, side * 0.204, -0.146, 0.121, 0.257, 0.051, 0.052);
  }

  box(shell, p.ink, -1.168, 0, 0, 0.063, 0.85, 0.91);
  for (let i = -3; i <= 3; i++)
    box(shell, panel, -1.216, i * 0.104, 0, 0.067, 0.064, 0.78)
      .rotation.z = -0.29;
}

function cartridges(stage: T.Group, p: Palette) {
  drum(stage, p.ink, 0, 0.078, 0, 1.49, 0.155, 32);
  ring(stage, p.copper, 1.478, 0.106, 0.035);
  drum(stage, p.teal, 0, 0.38, 0, 1.11, 0.52, 24);
  drum(stage, p.ink, 0, 0.64, 0, 1.31, 0.085, 32);
  radial(stage, 8, (arm, i) => {
    const cover = i % 2 ? p.ivory : p.orange;
    box(arm, p.ink, 0, 0.382, 1.275, 0.819, 0.483, 0.515);
    box(arm, cover, 0, 0.386, 1.251, 0.768, 0.4, 0.647);
    box(arm, p.ink, 0, 0.398, 1.581, 0.626, 0.235, 0.048);
    box(arm, p.glass, 0, 0.396, 1.605, 0.557, 0.168, 0.028);
    for (const x of [-0.209, 0.209])
      box(arm, p.gold, x, 0.398, 1.646, 0.053, 0.076, 0.099);
    box(arm, p.copper, 0, 0.398, 1.687, 0.486, 0.062, 0.072);
    box(arm, p.light, 0, 0.228, 1.578, 0.211, 0.036, 0.015);
    box(arm, p.gold, 0, 0.617, 1.41, 0.119, 0.087, 0.258);
  });
}

function storageBank(stage: T.Group, p: Palette) {
  drum(stage, p.glass, 0, 1.07, 0, 1.069, 0.812, 40);
  for (let i = 0; i < 3; i++) {
    const y = 0.816 + i * 0.252;
    drum(stage, p.ivory, 0, y, 0, 1.163, 0.157, 40);
    drum(stage, p.teal, 0, y - 0.062, 0, 1.19, 0.061, 40);
    ring(stage, p.light, 1.084, y + 0.105, 0.018);
    radial(stage, 8, (arm) => {
      box(arm, p.ink, 0, y + 0.018, 1.158, 0.39, 0.09, 0.041);
      for (let j = -1; j <= 1; j++) {
        const led = j === i - 1 ? p.orange : p.light;
        box(arm, led, j * 0.1, y + 0.018, 1.179, 0.066, 0.042, 0.019);
      }
    });
  }
  const cage = group(stage);
  cage.rotation.y = Math.PI / 8;
  radial(cage, 8, (arm) => {
    drum(arm, p.copper, 0, 1.059, 1.229, 0.061, 0.794, 10);
    for (const h of [0.756, 1.37])
      drum(arm, p.gold, 0, h, 1.229, 0.089, 0.136, 10);
    box(arm, p.ink, 0, 1.06, 1.281, 0.123, 0.317, 0.063);
    box(arm, p.light, 0, 1.06, 1.317, 0.04, 0.19, 0.022);
  });
  drum(stage, p.ink, 0, 1.462, 0, 1.306, 0.086, 40);
  ring(stage, p.gold, 1.294, 1.47, 0.031);
}

function uplink(stage: T.Group, p: Palette) {
  const deck = group(stage);
  deck.rotation.y = Math.PI / 9;
  drum(deck, p.teal, 0, 1.538, 0, 1.214, 0.094, 40);
  drum(deck, p.ivory, 0, 1.58, 0, 1.108, 0.073, 40);
  ring(deck, p.copper, 1.088, 1.618, 0.031);
  drum(deck, p.ink, 0, 1.629, 0, 0.712, 0.067, 32);
  ring(deck, p.light, 0.638, 1.666, 0.024);
  drum(deck, p.gold, 0, 1.685, 0, 0.395, 0.077, 24);
  drum(deck, p.light, 0, 1.746, 0, 0.212, 0.129, 24);
  radial(deck, 16, (arm) => {
    box(arm, p.ink, 0, 1.616, 0.896, 0.073, 0.029, 0.22);
  });

  for (const side of [-1, 1]) {
    const x = side * 1.02;
    drum(deck, p.ink, x, 1.652, 0, 0.144, 0.171, 16);
    drum(deck, p.copper, x, 1.794, 0, 0.082, 0.223, 12);
    drum(deck, p.gold, x, 1.989, 0, 0.035, 0.243, 10);
    drum(deck, p.light, x, 2.146, 0, 0.055, 0.111, 10);
  }

  // A two-sided enamel cloud above the transmitter, readable in orbit.
  const cloud = new T.Shape();
  cloud.moveTo(-0.54, 0);
  cloud.bezierCurveTo(-0.88, 0, -0.86, 0.464, -0.506, 0.451);
  cloud.bezierCurveTo(-0.406, 0.756, 0.129, 0.769, 0.22, 0.408);
  cloud.bezierCurveTo(0.371, 0.504, 0.535, 0.44, 0.566, 0.319);
  cloud.bezierCurveTo(0.83, 0.317, 0.821, 0, 0.548, 0);
  cloud.closePath();
  const arrow = new T.Shape();
  arrow.moveTo(-0.079, 0.078);
  arrow.lineTo(-0.079, 0.284);
  arrow.lineTo(-0.222, 0.284);
  arrow.lineTo(0, 0.519);
  arrow.lineTo(0.222, 0.284);
  arrow.lineTo(0.079, 0.284);
  arrow.lineTo(0.079, 0.078);
  arrow.closePath();

  function relief(
    outline: T.Shape,
    finish: T.Material,
    z: number,
    depth: number,
    bevel: number,
  ) {
    const geometry = new T.ExtrudeGeometry(outline, {
      depth,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 2,
      curveSegments: 8,
    });
    part(deck, geometry, finish, 0, 1.754, z);
  }
  relief(cloud, p.gold, -0.133, 0.266, 0.049);
  for (const sign of [-1, 1]) {
    // Extrusions grow towards +Z, including on the back of the badge.
    relief(cloud, p.ivory, sign * 0.1825 - 0.0315, 0.063, 0.019);
    relief(arrow, p.orange, sign * 0.248 - 0.025, 0.05, 0.01);
  }
}

export function miniature(
  topic: "docker" | "storage",
  stages: T.Group[],
  p: Palette,
): void {
  const [base, middle, top] = stages;
  if (topic === "docker") {
    crate(base, p, p.teal, 0.5535, 0.589);
    crate(middle, p, p.orange, 0.5535, -0.589);
    crate(top, p, p.ivory, 1.6235, 0);
  } else {
    cartridges(base, p);
    storageBank(middle, p);
    uplink(top, p);
  }
}
