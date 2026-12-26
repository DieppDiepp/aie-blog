import * as T from "three";
import {
  benchZ,
  cabinetX,
  floorRadius,
  pots,
  telescope,
  wallBays,
} from "./room-layout";
import { dialZ } from "./astronomy/orbits";
import { pavilionScale } from "./zones";
import { screenTravel } from "./instrument-frame";
import { assembly } from "./assembly";
import { packPosition, sharePackedVertices } from "./plaza-batches";
import { studioSurface } from "./metalwork";
import { furnishing } from "./room-art-batch";
import { roomSheet, type Interior } from "./room-art-sheets";

const ivory = 0xf4e7cc,
  ink = 0x232b37,
  black = 0x131a25,
  brass = 0xebac5e,
  copper = 0xb56536,
  clay = 0xe35c1f,
  oak = 0x884626,
  walnut = 0x502f25,
  honey = 0xffc370,
  milk = 0xffefd0,
  cyan = 0x7ee7f0;
const bindings = [0x304454, 0xab572e, 0x334c48, 0x633732, 0x916f40, 0x382d39];
const half = Math.PI / 2;

// Origin is the top of the raised sill. The door faces +Z, the work
// surface faces the traveller as they come in. Keep the aisle clear.
export function roomInterior(id: Interior, atlas: T.Texture = roomSheet(id)) {
  return assembly(assembleRoom(id, atlas)).finish();
}
export function* assembleRoom(id: Interior, atlas: T.Texture) {
  const {
    frame,
    slide,
    box,
    metal,
    glow,
    cast,
    panel,
    drum,
    ring,
    sphere,
    leaf,
    plane,
    cone,
    floor,
    setScale,
    build,
  } = furnishing(atlas);
  const sky = id === "sky",
    desk = id === "desk",
    lab = id === "lab",
    library = id === "plaza";
  const accent = lab ? cyan : honey,
    eave = sky ? 1.78 : 2.83;
  function mark(x: number, y: number, z: number) {
    for (const j of [-1, 0, 1])
      box(clay, x + j * 0.045, y, z, 0.03, 0.084, 0.009, 0, 0, -0.42);
  }
  function plant(x: number, y: number, z: number, size: number) {
    const u = size;
    drum(ivory, x, y + 0.5 * u, z, 0.63 * u, u);
    drum(brass, x, y + 0.94 * u, z, 0.674 * u, 0.087 * u);
    drum(walnut, x, y + u, z, 0.58 * u, 0.05 * u);
    for (let j = 0; j < 14; j++) {
      const a = 2.4 * j,
        h = 1 - j / 28;
      const reach = u * (0.16 + (j % 5) * 0.145);
      cast(
        leaf,
        "paint",
        [0x849048, 0x516c37, 0x98a551, 0x3c6953][j % 4],
        x + Math.sin(a) * reach,
        y + u * (1 + h * 0.66),
        z + Math.cos(a) * reach,
        0.25 * u,
        h * u,
        0.1 * u,
        0.27 + (j % 5) * 0.24,
        a,
      );
    }
  }
  function books(x: number, y: number, z: number, n: number) {
    for (let j = 0; j < n; j++) {
      const h = 0.224 + ((j * 13) % 5) * 0.018;
      const xx = x + j * 0.058;
      box(
        bindings[(j + n) % bindings.length],
        xx,
        y + h / 2,
        z,
        0.054,
        h,
        0.177,
      );
      cast(plane, "metal", brass, xx, y + h * 0.77, z + 0.09, 0.04, 0.008, 1);
      if (j % 3 !== 0)
        cast(
          plane,
          "paint",
          ivory,
          xx,
          y + h * 0.24,
          z + 0.09,
          0.033,
          0.019,
          1,
        );
    }
  }
  function libraryBay(angle: number) {
    frame(0, 0, 0, angle, () => {
      const rows = sky ? 3 : 5;
      box(walnut, 0, eave / 2, -2.78, 1.34, eave, 0.063);
      for (const s of [-1, 1]) {
        box(oak, s * 0.641, eave / 2, -2.63, 0.056, eave, 0.32);
        metal(brass, s * 0.641, eave / 2, -2.459, 0.018, eave, 0.016);
      }
      for (let j = 0; j <= rows; j++) {
        const y = 0.31 + j * 0.451;
        box(oak, 0, y, -2.62, 1.345, 0.048, 0.36);
        glow(accent, 0, y - 0.031, -2.49, 1.14, 0.009, 0.019);
        if (j === rows) continue;
        const pos = j % 2 === 0 ? -0.53 : -0.13;
        books(pos, y + 0.025, -2.58, 10 + (j % 3));
        const x = j % 2 === 0 ? 0.38 : -0.381;
        if (j === 1 || j === 4) {
          plant(x, y + 0.024, -2.59, 0.124);
        } else {
          for (let k = 0; k < 3; k++) {
            box(
              bindings[(j + k) % bindings.length],
              x,
              y + 0.052 + k * 0.063,
              -2.59,
              0.29 - 0.04 * k,
              0.06,
              0.21,
            );
            box(
              ivory,
              x,
              y + 0.052 + k * 0.063,
              -2.482,
              0.27 - 0.04 * k,
              0.036,
              0.006,
            );
          }
        }
      }
    });
  }
  function server(angle: number) {
    frame(0, 0, 0, angle, () => {
      box(black, 0, 1.22, -2.64, 0.88, 2.44, 0.29);
      for (const s of [-1, 1]) {
        metal(ink, s * 0.42, 1.2, -2.48, 0.064, 2.4, 0.08);
        glow(accent, s * 0.425, 1.21, -2.436, 0.012, 2.03, 0.01);
      }
      const lead = new T.TorusGeometry(0.144, 0.008, 5, 12, Math.PI);
      lead.rotateZ(half).rotateY(half);
      for (let j = 0; j < 7; j++) {
        const y = 0.33 + j * 0.297;
        panel("rack", 0, y, -2.482, 0.73, 0.258);
        metal(brass, 0, y - 0.138, -2.47, 0.72, 0.013, 0.025);
        if (j % 2)
          for (let k = 0; k < 3; k++) {
            cast(
              lead,
              "paint",
              k === 1 ? clay : copper,
              -0.31 + 0.035 * k,
              y - 0.15,
              -2.472,
              1,
              1,
              0.8,
            );
          }
      }
      box(ivory, 0, 2.37, -2.45, 0.81, 0.14, 0.04);
      mark(0, 2.37, -2.425);
    });
  }
  function board(angle: number) {
    frame(0, 0, 0, angle, () => {
      box(ink, 0, 1.42, -2.684, 1.91, 2.83, 0.063);
      for (let j = 0; j < 17; j++)
        metal(
          j % 3 ? 0x71614d : ink,
          (j - 8) * 0.11,
          1.51,
          -2.64,
          0.018,
          2.61,
          0.024,
        );
      box(brass, 0, 1.547, -2.556, 1.72, 1.044, 0.092);
      box(black, 0, 1.547, -2.502, 1.67, 1, 0.026);
      panel(lab ? "graph" : "board", 0, 1.547, -2.485, 1.63, 0.96);
      for (const s of [-1, 1]) {
        box(ivory, s * 0.454, 0.4, -2.52, 0.897, 0.786, 0.373);
        metal(brass, s * 0.454, 0.594, -2.318, 0.206, 0.037, 0.042);
        drum(
          clay,
          s * (lab ? 0.83 : 0.75),
          1.95,
          -2.475,
          lab ? 0.012 : 0.02,
          0.017,
          half,
        );
      }
      for (const y of [0.84, 2.186]) {
        box(oak, 0, y, -2.494, 1.91, 0.072, 0.405);
        glow(milk, 0, y - 0.045, -2.341, 1.69, 0.014, 0.023);
      }
      books(-0.808, 2.225, -2.49, 15);
      if (lab || library) {
        // Keep the lower edge of the engineering drawings clear.
        for (let i = 0; i < 3; i++) {
          const x = 0.61 + i * 0.013,
            y = 0.898 + i * 0.043;
          box(bindings[i], x, y, -2.405, 0.33, 0.042, 0.21);
          box(ivory, x + 0.009, y, -2.295, 0.304, 0.023, 0.011);
        }
      } else books(0.442, 0.877, -2.46, 7);
      plant(0.635, 2.225, -2.505, 0.195);
      plant(-0.652, 0.878, lab ? -2.378 : -2.46, lab ? 0.063 : 0.126);
      for (const j of [-1, 0, 1]) {
        ring(brass, 0.274, 2.435, -2.46, 0.136, half + 0.32 * j);
      }
      sphere(clay, 0.274, 2.435, -2.46, 0.048);
      drum(ink, 0.274, 2.26, -2.46, 0.116, 0.064);
    });
  }

  yield;
  // The wall-mounted fittings follow the shell. Keep the workstation at human scale.
  setScale(pavilionScale);
  floor(floorRadius);
  for (let j = -6; j <= 6; j++) {
    frame(0, 0, 0, (j * Math.PI) / 8, () => {
      const x = 0.554;
      // Raised sill and clerestory, with actual views out over the clouds.
      box(ink, 0, 0.161, -2.839, 1.15, 0.32, 0.104);
      box(sky ? ink : ivory, 0, 0.176, -2.776, 1.105, 0.196, 0.043);
      metal(brass, 0, 0.346, -2.81, 1.14, 0.05, 0.125);
      glow(accent, 0, 0.052, -2.763, 0.99, 0.015, 0.022);
      box(ink, 0, eave - 0.065, -2.838, 1.15, 0.145, 0.148);
      metal(copper, 0, eave - 0.147, -2.824, 1.14, 0.029, 0.167);
      if (!sky) glow(milk, 0, eave - 0.164, -2.78, 0.916, 0.012, 0.03);
      for (const s of [-1, 1]) {
        box(black, s * x, eave / 2, -2.833, 0.046, eave, 0.11);
        metal(brass, s * x, eave / 2, -2.766, 0.014, eave, 0.024);
      }
    });
  }
  for (const s of [-1, 1]) {
    const side = sky ? 1.6 : 2.83;
    if (sky) {
      metal(brass, s * 1.023, 1.607, 2.705, 0.149, 0.038, 0.263);
      box(black, s * 1.023, 1.675, 2.705, 0.103, 0.116, 0.127);
      glow(honey, s * 1.023, 1.69, 2.778, 0.079, 0.063, 0.036);
      metal(copper, s * 1.023, 1.75, 2.705, 0.119, 0.035, 0.143);
    }
    box(ink, s * 1.023, side / 2, 2.705, 0.124, side, 0.25);
    metal(brass, s * 1.023, side / 2, 2.572, 0.054, side, 0.024);
    glow(milk, s * 1.023, side / 2, 2.551, 0.018, side * 0.68, 0.016);
    frame(0, 0, 0, (s * 7 * Math.PI) / 8, () => {
      box(ink, s * 0.246, 0.169, -2.81, 0.78, 0.34, 0.155);
      metal(brass, s * 0.246, 0.342, -2.79, 0.776, 0.033, 0.13);
    });
  }
  if (!sky) {
    box(ink, 0, 2.76, 2.686, 2.18, 0.28, 0.246);
    ring(brass, 0, 2.848, 0, 1.8);
    ring(brass, 0, 2.852, 0, 1.58);
    for (let j = 0; j < 8; j++) {
      frame(0, 0, 0, (j * Math.PI) / 4, () => {
        box(ink, 0, 2.838, -2.27, 0.14, 0.092, 1.093);
        glow(milk, 0, 2.785, -2.285, 0.067, 0.011, 0.669);
      });
    }
    board(lab ? -0.78 : 0.78);
    // Hanging garden above the worktop. Its brass rail stays behind the
    // screen and frames the view through the high window.
    if (desk || library) {
      frame(0, 0, 0, desk ? -0.642 : -0.185, () => {
        for (const x of [-0.374, 0.374]) {
          metal(brass, x, 2.589, -2.504, 0.021, 0.526, 0.019);
          metal(ink, x, 2.811, -2.642, 0.051, 0.072, 0.329);
        }
        box(walnut, 0, 2.336, -2.505, 0.919, 0.144, 0.244);
        metal(brass, 0, 2.394, -2.376, 0.936, 0.025, 0.019);
        glow(honey, 0, 2.257, -2.468, 0.838, 0.009, 0.067);
        for (let j = 0; j < 22; j++) {
          const x = -0.415 + 0.04 * j;
          cast(
            leaf,
            "paint",
            j % 2 ? 0x547235 : 0x71944c,
            x,
            2.43,
            -2.481,
            0.074,
            0.129,
            0.04,
            Math.sin(j),
            0.3,
            Math.cos(j) * 0.85,
          );
          if (j % 4 === 0) sphere(clay, x, 2.473, -2.39, 0.017, true);
        }
        for (const x of [-0.33, -0.22, 0.367]) {
          for (let j = 0; j < 6; j++) {
            const side = j % 2 ? 1 : -1;
            cast(
              leaf,
              "paint",
              j % 2 ? 0x658338 : 0x47642b,
              x + 0.023 * side,
              2.4 - 0.056 * j,
              -2.318,
              0.044,
              0.086,
              0.021,
              0.41,
              0.18,
              0.51 * side,
            );
          }
        }
      });
    }
    yield;
    if (!library) server(lab ? -1.416 : 1.416);
  }
  for (const angle of wallBays[id]) libraryBay(angle);
  for (const [x, z, size] of pots[id]) plant(x, 0, z, size);

  setScale(1);

  function bench() {
    const top = lab ? ivory : oak;
    box(ink, 0, 0.735, -1.225, 2.421, 0.085, 0.779);
    for (const s of [-1, 1]) {
      box(ink, s * cabinetX, 0.37, benchZ, 0.452, 0.74, 0.685);
      for (let j = 0; j < 3; j++) {
        const y = 0.175 + j * 0.208;
        box(ivory, s * cabinetX, y, -0.866, 0.425, 0.192, 0.044);
        metal(ink, s * cabinetX, y + 0.03, -0.834, 0.164, 0.043, 0.022);
        box(clay, s * cabinetX, y + 0.027, -0.816, 0.096, 0.022, 0.013);
      }
      metal(brass, s * 1.204, 0.423, -1.207, 0.019, 0.614, 0.63);
      glow(accent, s * cabinetX, 0.07, -0.85, 0.373, 0.012, 0.017);
    }
    glow(accent, 0, 0.735, -0.825, 1.439, 0.018, 0.026);
    box(top, 0, 0.807, benchZ, 2.514, 0.093, 0.822);
    metal(brass, 0, 0.794, -0.801, 2.455, 0.014, 0.014);
    panel("wood", 0, 0.855, benchZ, 2.511, 0.819, -half);
    box(brass, 0.837, 0.906, -0.823, 0.333, 0.104, 0.019, -0.26);
    panel("name", 0.837, 0.909, -0.81, 0.32, 0.089, -0.26);
  }
  function lamp() {
    const x = 1.065;
    drum(ink, x, 0.882, -1.395, 0.134, 0.049);
    drum(brass, x, 0.912, -1.395, 0.087, 0.018);
    metal(ink, x + 0.072, 1.16, -1.395, 0.04, 0.504, 0.04, 0, 0, -0.29);
    for (const z of [-1.426, -1.364]) {
      metal(brass, x - 0.014, 1.543, z, 0.024, 0.449, 0.019, 0, 0, 0.85);
    }
    for (const [xx, yy] of [
      [x, 0.94],
      [x + 0.144, 1.39],
      [x - 0.184, 1.694],
    ]) {
      drum(brass, xx, yy, -1.395, 0.049, 0.094, half);
      drum(ink, xx, yy, -1.339, 0.023, 0.02, half);
    }
    cast(
      cone,
      "metal",
      brass,
      0.837,
      1.607,
      -1.395,
      0.136,
      0.15,
      0.136,
      0,
      0,
      -0.35,
    );
    drum(milk, 0.807, 1.529, -1.395, 0.126, 0.009, 0, 0, -0.35);
    sphere(milk, 0.808, 1.523, -1.395, 0.049, true);
  }
  function computer() {
    // Tucked swivel seat. The caster base stays under the desk, clear
    // of the approach even when the player is up against the drawers.
    frame(-0.243, 0, -1.033, -0.15, () => {
      drum(ink, 0, 0.226, 0, 0.044, 0.318);
      drum(brass, 0, 0.197, 0, 0.061, 0.119);
      for (let j = 0; j < 5; j++) {
        frame(0, 0, 0, j * Math.PI * 0.4, () => {
          metal(ink, 0, 0.08, 0.125, 0.046, 0.039, 0.26, 0.151);
          drum(black, 0, 0.037, 0.241, 0.036, 0.055, 0, 0, half);
        });
      }
      box(walnut, 0, 0.386, 0, 0.476, 0.054, 0.399);
      box(ivory, 0, 0.452, 0, 0.48, 0.081, 0.406);
      for (const x of [-0.187, 0.187]) {
        metal(brass, x, 0.537, 0.191, 0.031, 0.278, 0.022, -0.11);
      }
      box(ivory, 0, 0.63, 0.204, 0.496, 0.157, 0.051);
      mark(0, 0.63, 0.234);
    });
    // Hinged laptop and a second screen on an offset VESA arm.
    frame(-0.24, 0.86, -1.238, 0.095, () => {
      box(black, 0, 0.012, 0.187, 0.758, 0.027, 0.423);
      metal(0x727a85, 0, 0.028, 0.187, 0.762, 0.013, 0.419);
      box(black, 0, 0.037, 0.136, 0.692, 0.009, 0.226);
      for (let j = 0; j < 5; j++)
        for (let k = 0; k < 15; k++) {
          box(
            j === 0 && k === 0 ? clay : 0x414c55,
            (k - 7) * 0.045,
            0.046,
            0.049 + j * 0.043,
            0.04,
            0.013,
            0.036,
          );
        }
      box(0x4a5662, 0, 0.036, 0.319, 0.262, 0.006, 0.121);
      for (const s of [-1, 1])
        drum(brass, s * 0.276, 0.051, -0.008, 0.023, 0.128, 0, 0, half);
      box(black, 0, 0.285, -0.054, 0.766, 0.486, 0.031, -0.182);
      panel("code", 0, 0.294, -0.038, 0.723, 0.432, -0.182);
      glow(cyan, 0.287, 0.044, 0.382, 0.049, 0.004, 0.008);
    });
    frame(0.419, 0.86, -1.483, -0.174, () => {
      drum(ink, 0, 0.023, 0, 0.143, 0.042);
      drum(brass, 0, 0.248, 0, 0.029, 0.451);
      drum(ink, 0, 0.417, 0.025, 0.064, 0.083, half);
      box(black, 0, 0.489, 0.078, 0.693, 0.443, 0.046);
      panel("graph", 0, 0.493, 0.103, 0.659, 0.397);
      glow(milk, 0, 0.278, 0.103, 0.061, 0.006, 0.004);
    });
    frame(-0.825, 0.861, -1.103, 0.23, () => {
      box(walnut, 0, 0.018, 0, 0.377, 0.032, 0.281);
      box(ivory, 0, 0.04, 0, 0.363, 0.026, 0.27);
      panel("notes", 0, 0.054, 0, 0.357, 0.262, -half);
      drum(ink, 0.155, 0.063, 0, 0.008, 0.211, half, 0.12);
    });
    drum(ink, -0.795, 0.946, -1.479, 0.082, 0.181);
    drum(brass, -0.795, 1.04, -1.479, 0.081, 0.01);
    drum(walnut, -0.795, 1.046, -1.479, 0.073, 0.008);
    ring(ink, -0.7, 0.94, -1.479, 0.05, 0);
    plant(1.035, 0.856, -1.097, 0.134);
    for (let j = 0; j < 3; j++) {
      box(
        bindings[1 + j],
        -0.999,
        0.886 + j * 0.057,
        -1.479,
        0.236,
        0.053,
        0.212,
      );
    }
    lamp();
  }
  function physics() {
    // The monitor runs on a pair of guides in front of a dark sight screen.
    box(black, 0, 1.625, -1.686, 1.599, 1.534, 0.048);
    for (let n = -5; n <= 5; n++) {
      metal(ink, n * 0.114, 1.517, -1.658, 0.008, 1.249, 0.011);
      for (let j = 0; j < 3; j++)
        glow(
          0x436073,
          n * 0.114,
          1.18 + j * 0.317,
          -1.651,
          0.025,
          0.003,
          0.005,
        );
    }
    for (const side of [-1, 1]) {
      const x = 0.748 * side;
      metal(ink, x, 1.623, -1.615, 0.091, 1.534, 0.084);
      metal(brass, x, 1.628, -1.559, 0.029, 1.535, 0.029);
      for (const y of [0.896, 2.361]) {
        box(ink, x, y, -1.577, 0.13, 0.085, 0.18);
        glow(honey, x, y, -1.484, 0.071, 0.012, 0.008);
      }
    }
    slide(screenTravel, () => {
      box(ink, 0, 1.843, -1.573, 1.486, 0.844, 0.094);
      metal(brass, 0, 1.843, -1.521, 1.413, 0.794, 0.018);
      panel("board", 0, 1.843, -1.508, 1.386, 0.759);
      for (const side of [-1, 1]) {
        box(clay, side * 0.748, 1.767, -1.548, 0.095, 0.252, 0.087);
        for (const y of [1.69, 1.84])
          metal(ink, side * 0.748, y, -1.502, 0.059, 0.039, 0.012);
        glow(milk, side * 0.418, 1.42, -1.565, 0.434, 0.008, 0.054);
      }
    });
    // The live lift, glass and trajectory are installed by visitRoom.
    for (const s of [-1, 1]) {
      const x = s * 1.11;
      drum(ink, x, 0.874, -1.355, 0.114, 0.036);
      drum(copper, x, 0.982, -1.355, 0.08, 0.18);
      for (let j = 0; j < 4; j++)
        drum(brass, x, 0.9 + j * 0.054, -1.355, 0.094, 0.013);
      drum(ink, x, 1.077, -1.355, 0.087, 0.022);
      drum(brass, x, 1.105, -1.355, 0.029, 0.037);
      glow(honey, x, 0.982, -1.272, 0.01, 0.145, 0.008);
    }
  }
  function orrery() {
    // The glass dome and the sky remain part of the surrounding plaza.
    const z = dialZ;
    drum(ink, 0, 0.31, z, 0.43, 0.614);
    drum(brass, 0, 0.532, z, 0.543, 0.054);
    drum(ink, 0, 0.699, z, 0.845, 0.187);
    drum(brass, 0, 0.815, z, 0.863, 0.055);
    drum(black, 0, 0.85, z, 0.801, 0.034);
    for (let j = 0; j < 5; j++) {
      ring(brass, 0, 0.875, z, 0.23 + 0.136 * j);
    }
    // The geared dial docks here and remains live throughout the visit.
    // Inclined telescope carried by the left-hand plinth.
    frame(telescope.x, 0, telescope.z, 0.42, () => {
      drum(ink, 0, 0.326, 0, 0.322, 0.652);
      drum(brass, 0, 0.762, 0, 0.24, 0.22);
      drum(ink, 0, 1.081, 0, 0.118, 0.486);
      drum(brass, 0, 1.344, 0, 0.219, 0.425, 0, 0, half);
      const a = 0.594;
      drum(ivory, 0, 1.582, 0, 0.171, 1.46, 0, 0, a - half);
      // A narrow finder with two brass shoes, parallel to the optical tube.
      const along = (
        t: number,
        h: number,
        color: number,
        r: number,
        length: number,
      ) =>
        drum(
          color,
          t * Math.cos(a) - h * Math.sin(a),
          1.582 + t * Math.sin(a) + h * Math.cos(a),
          0,
          r,
          length,
          0,
          0,
          a - half,
        );
      along(-0.14, 0.248, ink, 0.038, 0.81);
      for (const t of [-0.49, -0.31, 0.035, 0.235]) {
        along(t, 0.248, brass, 0.049, 0.037);
        if (t === -0.31 || t === 0.035) along(t, 0.195, copper, 0.054, 0.023);
      }
      along(-0.795, 0, brass, 0.064, 0.109);
      along(-0.893, 0, ink, 0.045, 0.095);
      along(-0.938, 0, copper, 0.058, 0.022);
      for (const side of [-1, 1]) {
        drum(
          black,
          side * 0.737 * Math.cos(a),
          1.582 + side * 0.737 * Math.sin(a),
          0,
          0.139,
          0.019,
          0,
          0,
          a - half,
        );
        drum(
          0x255163,
          side * 0.754 * Math.cos(a),
          1.582 + side * 0.754 * Math.sin(a),
          0,
          0.112,
          0.021,
          0,
          0,
          a - half,
        );
        for (const h of [0.05, 0.12, 0.19])
          metal(copper, side * h, 1.173, 0.217, 0.019, 0.305, 0.017);
      }
      drum(black, 0, 1.349, 0.224, 0.13, 0.037, half);
      drum(brass, 0, 1.349, 0.243, 0.092, 0.028, half);
      drum(ink, 0, 1.349, 0.262, 0.055, 0.022, half);
      for (const t of [-0.69, -0.43, 0, 0.384, 0.66])
        drum(
          t === 0 ? ink : brass,
          t * Math.cos(a),
          1.582 + t * Math.sin(a),
          0,
          0.184,
          0.075,
          0,
          0,
          a - half,
        );
    });
  }
  function index() {
    box(ink, 0, 0.938, -1.214, 1.31, 0.166, 0.578);
    for (const s of [-1, 1]) {
      drum(brass, s * 0.638, 1.058, -1.218, 0.065, 0.598, half);
      drum(ink, s * 0.638, 1.058, -0.909, 0.045, 0.039, half);
    }
    box(walnut, 0.476, 1.025, -0.992, 0.176, 0.008, 0.13);
    panel("notes", 0.476, 1.03, -0.992, 0.168, 0.12, -half);
    box(walnut, 0, 1.795, -1.55, 1.15, 0.622, 0.058);
    metal(brass, 0, 1.795, -1.516, 1.105, 0.59, 0.014);
    panel("code", 0, 1.795, -1.505, 1.071, 0.56);
    for (const x of [-0.452, 0.452])
      metal(brass, x, 1.295, -1.55, 0.042, 0.806, 0.047);
    books(-1.093, 0.855, -1.45, 6);
    plant(-0.943, 0.855, -1.067, 0.16);
    lamp();
  }
  yield;
  if (sky) orrery();
  else {
    bench();
    if (desk) computer();
    else if (lab) physics();
    else index();
  }
  yield;
  const room = yield* build("Interior · " + id);

  // Keep the moving display strips and pickable prints in room space.
  // Decode the fixed furniture through its mesh transform, as on the dome.
  for (const mesh of room.children) {
    if (
      desk &&
      mesh instanceof T.Mesh &&
      mesh.material instanceof T.MeshStandardMaterial
    )
      studioSurface(mesh.material);
    if (
      !(mesh instanceof T.Mesh) ||
      mesh.userData.slide ||
      mesh.name === "print"
    )
      continue;
    yield;
    packPosition(mesh, mesh.geometry.boundingBox);
    yield;
    sharePackedVertices(mesh.geometry);
  }
  return room;
}
