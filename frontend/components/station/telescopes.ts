import * as T from "three";
import { group, rigidTools } from "./parts";
import { foldingStays } from "./folding-stays";
import { alloy } from "./metalwork";
import { rigidCopies } from "./rig";

// A cascade slide. The two idlers ride on the middle section. Pinning
// the inner belt run to the gate makes the outer run travel twice as far.
export const channelLength = 1.34;
export function railEnd(tray: number, section: number) {
  return 4.84 + (tray - 5.24) * section * 0.5;
}
const bed = -1.21,
  spacing = 0.025,
  gauge = 0.253;
const axle = 0.59,
  inset = 0.043,
  radius = 0.04;
const run = channelLength - 2 * inset,
  bend = Math.PI * radius;
const loop = 2 * (run + bend);
const markers = 24;
const clampOffset = 0.095;
const sides = [-1, 1];

export function telescopes(scene: T.Scene) {
  const { box, drum } = rigidTools();
  const stock = alloy();
  const { m, weld } = stock;
  // Only 84 mm between the rotating trim rings of adjacent tiers.
  const rails = rigidCopies(
    scene,
    6,
    (g) => {
      box(g, m.carbon, 0, 0, 0, 0.177, 0.019, channelLength);
      for (const s of sides) {
        box(g, m.chrome, s * 0.065, 0.0125, 0, 0.026, 0.006, channelLength);
        box(g, m.copper, s * 0.09, 0, 0, 0.005, 0.014, channelLength);
        box(g, m.fire, s * 0.093, 0, 0.23, 0.002, 0.006, 0.54);
      }
      box(g, m.void, 0, 0.01, 0, 0.067, 0.002, channelLength);
      for (const z of [-0.6, 0.6])
        box(g, m.red, 0, 0.012, z, 0.061, 0.003, 0.081);
    },
    weld,
  );

  const fixed = group(scene, 0, bed, 4.84);
  fixed.name = "Archive cascade drive";
  // The centre rib passes between the retracted channels to the gate.
  box(fixed, m.carbon, 0, 0.095, -0.25, 0.21, 0.296, 0.09);
  box(fixed, m.iron, 0, 0.245, -0.3, 0.26, 0.04, 0.16);
  box(fixed, m.copper, 0, -0.052, -0.18, 0.682, 0.018, 0.21);
  box(fixed, m.void, 0, -0.069, -0.18, 0.62, 0.019, 0.167);
  const carrier = group(scene, 0, bed);
  const saddle = group(scene, 0, bed);
  for (const s of sides) {
    const x = s * gauge;
    box(fixed, m.iron, x, -0.039, -0.18, 0.15, 0.009, 0.16);
    // Cast shoe under the tray. The upper shoe and lower yoke each
    // pass over only one side of the moving belt.
    box(saddle, m.iron, x, 0.129, -0.089, 0.146, 0.189, 0.118);
    box(saddle, m.copper, x, 0.05, -0.089, 0.171, 0.031, 0.14);
    box(saddle, m.void, x, 0.202, -0.089, 0.21, 0.056, 0.151);
    for (const dx of [-0.044, 0.044])
      box(saddle, m.fire, x + dx, 0.128, -0.028, 0.012, 0.094, 0.006);
    box(saddle, m.white, x, 0.13, -0.025, 0.046, 0.131, 0.012);
    // The jaws remain on the straight runs, with 52 mm to the
    // nearest axle centre even at full travel.
    const z = -clampOffset;
    box(fixed, m.iron, s * 0.436, -0.026, z, 0.236, 0.015, 0.03);
    box(fixed, m.copper, s * (axle - radius), -0.004, z, 0.031, 0.051, 0.027);
    const tail = clampOffset - channelLength;
    box(saddle, m.iron, s * 0.484, 0.03, tail, 0.34, 0.014, 0.042);
    box(saddle, m.copper, s * (axle + radius), 0.004, tail, 0.031, 0.05, 0.027);
    box(
      saddle,
      m.fire,
      s * (axle + radius + 0.018),
      0.004,
      tail,
      0.006,
      0.039,
      0.02,
    );
    // Bearing cradles below the two belt returns.
    for (const a of [-inset, inset - channelLength]) {
      box(carrier, m.iron, s * 0.486, -0.029, a, 0.24, 0.015, 0.037);
      box(carrier, m.iron, s * 0.377, -0.012, a, 0.024, 0.03, 0.037);
      box(carrier, m.iron, s * 0.354, 0, a, 0.066, 0.014, 0.037);
      drum(carrier, m.iron, s * axle, -0.029, a, 0.037, 0.015, 8);
    }
    for (const dx of [-radius, radius])
      box(
        carrier,
        m.void,
        s * (axle + dx),
        0,
        -channelLength / 2,
        0.008,
        0.028,
        run,
      );
  }
  const fold = foldingStays(scene, fixed, saddle, stock);
  weld(fixed);
  weld(carrier);
  weld(saddle);

  const wheels = rigidCopies(
    scene,
    4,
    (g) => {
      drum(g, m.void, 0, 0, 0, radius + 0.004, 0.028, 16);
      for (const s of sides) {
        drum(g, m.copper, 0, s * 0.016, 0, 0.04, 0.004, 10);
        drum(g, m.carbon, 0, s * 0.019, 0, 0.032, 0.003, 8);
        box(g, m.lamp, 0, s * 0.021, 0.025, 0.012, 0.003, 0.016);
      }
      drum(g, m.chrome, 0, 0, 0, 0.016, 0.048, 6);
    },
    weld,
  );
  // Brass cleats are evenly spaced in arc length. Derive phase from
  // absolute travel so reversing and skipping frames need no integrator.
  const cleats = rigidCopies(
    scene,
    2 * markers,
    (g) => {
      box(g, m.fire, 0, 0, 0, 0.014, 0.033, 0.023);
    },
    weld,
  );

  let last = NaN;
  return (tray: number) => {
    if (last === tray) return;
    last = tray;
    rails.pivots.forEach((p, i) => {
      const level = Math.floor(i / 2);
      p.position.set(
        sides[i % 2] * gauge,
        bed + (level - 1) * spacing,
        railEnd(tray, level) - channelLength / 2,
      );
    });
    rails.update();
    saddle.position.z = railEnd(tray, 2);
    fold();
    const middle = (carrier.position.z = railEnd(tray, 1));
    const travel = middle - fixed.position.z;
    const front = middle - inset,
      rear = front - run;
    for (let j = 0; j < 2; j++) {
      const s = sides[j];
      for (let k = 0; k < 2; k++) {
        const p = wheels.pivots[j * 2 + k];
        p.position.set(s * axle, bed, k ? front : rear);
        p.rotation.y = (-s * travel) / radius;
      }
      for (let i = 0; i < markers; i++) {
        const p = cleats.pivots[j * markers + i];
        // Each clamp sits halfway between two successive cleats.
        const u =
          (travel + (clampOffset - inset) + ((i + 0.5) * loop) / markers) %
          loop;
        const returning = u >= run + bend;
        const d = returning ? u - run - bend : u;
        const a = Math.max(0, d - run) / radius;
        const dz = Math.min(d, run) + radius * Math.sin(a);
        const dx = radius * Math.cos(a);
        p.position.set(
          s * (axle + (returning ? -dx : dx)),
          bed,
          returning ? front - dz : rear + dz,
        );
        p.rotation.y = -s * (returning ? Math.PI + a : a);
      }
    }
    wheels.update();
    cleats.update();
  };
}
