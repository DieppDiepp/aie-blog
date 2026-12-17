import * as T from "three";
import { group, box, drum, part } from "./parts";
import { type Metals, type Weld, cap, shell } from "./metalwork";

// One pitch for the straight rack and both gears. At rest a gap faces
// the upper rail and a tooth on the lower gear enters the opposite gap.
const pitch = 0.0534,
  ratio = pitch / (2 * Math.PI);
const driver = 20 * ratio,
  pinion = 12 * ratio,
  throwRadius = 0.055;
const x = 0.408,
  high = 0.319,
  low = high - driver - pinion;
function gear(parent: T.Group, m: Metals, weld: Weld, n: number, y: number) {
  const r = ratio * n;
  const large = n === 20;
  const wheel = group(parent, x, y, 0.145);
  wheel.name = large ? "drive-gear" : "pinion";
  const rim = large ? m.copper : m.chrome;
  const disk = group(wheel);
  const bore = r * 0.635;
  // Annular rim, open spokes, dark tooth roots. Only the right side of
  // the casing is built here, the complete drive is mirrored at the door.
  function annulus(a: number, b: number, z: number, mat: T.Material) {
    part(disk, new T.RingGeometry(a, b, n * 2), mat, 0, 0, z);
  }
  annulus(bore, r - 0.013, 0.014, rim);
  annulus(r - 0.024, r - 0.019, 0.015, m.chrome);
  annulus(bore, bore + 0.008, 0.015, m.iron);
  const seat = new T.CylinderGeometry(
    r - 0.013,
    r - 0.013,
    0.031,
    n * 2,
    1,
    true,
  );
  part(disk, seat, m.iron, 0, 0, 0).rotation.x = Math.PI / 2;
  for (let j = 0; j < n; j++) {
    const tooth = group(disk);
    tooth.rotation.z = (j * 2 * Math.PI) / n;
    box(tooth, rim, 0, r - 0.001, 0, 0.022, 0.026, 0.028);
    box(tooth, m.chrome, 0, r + 0.007, 0.014, 0.019, 0.004, 0.002);
    if (j % (large ? 4 : 3) === 0) {
      box(tooth, m.iron, 0, r * 0.45, -0.002, 0.026, r * 0.54, 0.026);
      box(tooth, rim, 0, r * 0.458, 0.012, 0.012, r * 0.45, 0.004);
      if (large) cap(tooth, m.void, 0, r * 0.777, 0.017, 0.009, 0.006, 6);
    }
  }
  cap(disk, m.carbon, 0, 0, 0.001, r * 0.323, 0.037, 16);
  cap(disk, rim, 0, 0, 0.022, r * 0.276, 0.012, 16);
  cap(disk, m.void, 0, 0, 0.032, r * 0.175, 0.012, 8);
  if (large) {
    cap(disk, m.chrome, 0, 0, 0.041, 0.018, 0.009, 6);
    box(disk, m.red, 0, 0.075, 0.017, 0.02, 0.062, 0.007);
  } else {
    cap(disk, m.copper, 0, throwRadius, 0.046, 0.017, 0.072, 10);
    cap(disk, m.void, 0, throwRadius, 0.086, 0.013, 0.012, 6);
  }
  weld(wheel);
  return wheel;
}
export function transmission(inner: T.Group, m: Metals, weld: Weld) {
  const drive = group(inner);
  const rack = group(drive, x, high + driver, 0.145);
  rack.name = "rack";
  box(rack, m.carbon, 0.205, 0.037, 0, 0.772, 0.043, 0.056);
  box(rack, m.chrome, 0.205, 0.022, 0.031, 0.772, 0.009, 0.009);
  for (let i = -3; i <= 10; i++) {
    box(rack, m.iron, i * pitch, 0.004, 0, 0.022, 0.031, 0.026);
    if (i % 3 === 0)
      box(rack, m.fire, i * pitch, 0.042, 0.03, 0.048, 0.008, 0.007);
  }
  weld(rack);
  const big = gear(drive, m, weld, 20, high);
  const small = gear(drive, m, weld, 12, low);
  const fork = group(drive, x, low, 0.206);
  fork.name = "crosshead";
  for (const s of [-1, 1]) {
    // The eccentric sweeps a real through-slot. Both piston rods
    // telescope into the fixed cylinders below it.
    box(fork, m.copper, 0, s * 0.025, 0, 0.19, 0.015, 0.021);
    box(fork, m.iron, s * 0.087, 0, 0, 0.017, 0.062, 0.024);
    drum(fork, m.chrome, s * 0.061, -0.169, 0, 0.019, 0.276, 10);
    drum(fork, m.copper, s * 0.061, -0.048, 0, 0.025, 0.037, 10);
  }
  weld(fork);
  return (travel: number) => {
    rack.position.x = x - travel;
    big.rotation.z = Math.PI / 20 + travel / driver;
    small.rotation.z = -travel / pinion;
    fork.position.y = low + throwRadius * Math.cos(small.rotation.z);
  };
}
export function housing(p: T.Group, m: Metals) {
  shell(p, m.void, 0.366, 0.158, 0.061, 0.553, 0.938, 0.055, 0.102);
  // Relief pipes terminate in the header and common return manifold.
  shell(p, m.iron, 0.159, 0.427, 0.135, 0.123, 0.065, 0.091, 0.019);
  shell(p, m.carbon, 0.371, -0.423, 0.115, 0.412, 0.079, 0.17, 0.021);
  for (const y of [-0.337, -0.167]) {
    shell(p, m.iron, 0.226, y, 0.144, 0.132, 0.038, 0.034, 0.01);
    for (const x of [0.178, 0.272])
      cap(p, m.void, x, y, 0.163, 0.009, 0.008, 6);
  }
  for (const y of [-0.49, -0.218]) {
    box(p, m.iron, x, y, 0.153, 0.277, 0.04, 0.104);
  }
  for (let i = 0; i < 5; i++) {
    const x = 0.176 + i * 0.057;
    box(p, m.iron, x, 0.609, 0.098, 0.045, 0.047, 0.036);
    box(
      p,
      i === 0 || i === 4 ? m.red : m.void,
      x,
      0.609,
      0.119,
      0.014,
      0.027,
      0.012,
    );
  }
  // Machined recesses, return pipe, manifolds and the two guide shoes.
  cap(p, m.iron, x, high, 0.091, 0.19, 0.021, 40);
  cap(p, m.void, x, high, 0.109, 0.182, 0.024, 40);
  cap(p, m.carbon, x, low, 0.1, 0.113, 0.025, 24);
  for (const s of [-1, 1]) {
    const px = x + s * 0.061;
    drum(p, m.carbon, px, -0.324, 0.206, 0.048, 0.376, 12);
    drum(p, m.iron, px, -0.319, 0.206, 0.042, 0.39, 12);
    drum(p, m.copper, px, -0.148, 0.206, 0.05, 0.041, 12);
    drum(p, m.red, px, -0.322, 0.206, 0.05, 0.225, 12);
    for (const y of [-0.47, -0.448, -0.197, -0.178]) {
      drum(p, m.chrome, px, y, 0.206, 0.052, 0.011, 12);
    }
    const shoe = 0.35 + s * 0.199;
    shell(p, m.white, shoe, 0.527, 0.191, 0.109, 0.124, 0.052, 0.024);
    for (const y of [0.501, 0.554])
      cap(p, m.carbon, shoe, y, 0.222, 0.012, 0.009, 6);
    const a = 0.153 + s * 0.027;
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(a, 0.409, 0.127),
      new T.Vector3(a, 0.279, 0.127),
      new T.Vector3(a, 0.182, 0.127),
      new T.Vector3(a + 0.078, 0.06, 0.127),
      new T.Vector3(a + 0.078, -0.316, 0.127),
      new T.Vector3(a + 0.078, -0.46, 0.127),
    ]);
    part(
      p,
      new T.TubeGeometry(curve, 14, 0.017, 6, false),
      s > 0 ? m.copper : m.chrome,
      0,
      0,
      0,
    );
    for (const y of [0.263, 0.303, 0.392]) {
      drum(p, m.carbon, a, y, 0.127, 0.022, 0.022, 8);
    }
  }
  shell(p, m.white, 0.357, -0.52, 0.211, 0.444, 0.136, 0.083, 0.037);
  for (let j = 0; j < 9; j++)
    box(
      p,
      m.void,
      0.314 + j * 0.026,
      -0.522,
      0.255,
      0.013,
      0.064,
      0.007,
    ).rotation.z = -0.38;
  box(p, m.red, 0.223, -0.521, 0.265, 0.057, 0.082, 0.027);
  for (const y of [-0.385, -0.273, -0.161]) {
    box(p, m.void, 0.595, y, 0.091, 0.036, 0.083, 0.064);
    box(p, m.fire, 0.595, y, 0.124, 0.018, 0.064, 0.006);
  }
}
