import * as T from "three";
import { rigidTools, group, part, radial } from "../parts";
import { paneGrid, objective, type skyLighting } from "../glazing";
import { domeRadius as radius, roomFloor } from "../pavilion-size";
import { barrelAngle, barrelOrigin } from "../entry-lens";

export type DomePaint = Record<
  | "ink"
  | "brass"
  | "grey"
  | "ivory"
  | "copper"
  | "orange"
  | "glass"
  | "cyan"
  | "white"
  | "amber",
  T.Material
>;
export const halfGap = Math.PI / 8;
const tau = 2 * Math.PI;
const lintel = 2.91;
const shoulder = Math.acos((lintel - roomFloor) / radius);
export const horizontal = (r: number, y: number) =>
  Math.sqrt(r * r - (y - roomFloor) ** 2);

// Sweep about the vertical centreline, measuring angles from the door.
export function arc(
  parent: T.Group,
  mat: T.Material,
  r: number,
  y: number,
  t: number,
  start: number,
  end: number,
) {
  const rail = new T.TorusGeometry(
    r,
    t,
    4,
    Math.ceil(9 * (end - start)),
    end - start,
  );
  rail.rotateZ(Math.PI / 2 - end).rotateX(Math.PI / 2);
  return part(parent, rail, mat, 0, y, 0);
}
export function mullion(
  parent: T.Group,
  m: T.Material,
  r: number,
  angle: number,
  low: number,
  high: number,
  t: number,
) {
  const a = Math.asin((low - roomFloor) / r),
    b = Math.asin((high - roomFloor) / r);
  const rib = new T.TorusGeometry(r, t, 4, 10, b - a);
  rib.rotateZ(a).rotateY(angle - Math.PI / 2);
  return part(parent, rib, m, 0, roomFloor, 0);
}

// A continuous annulus from the horizontal header to the tilted oculus.
// The glass ends at the brass bearing, never across the optical path.
function roof(root: T.Group, m: DomePaint, pane: T.Material) {
  const { box, drum } = rigidTools();
  // Narrow brass bands sit against the barrel and the aperture seal.
  // Keep their outer lip, leave out the faces buried in the cylinder.
  function ring(
    parent: T.Group,
    paint: T.Material,
    r: number,
    y: number,
    t: number,
  ) {
    const band = new T.CylinderGeometry(r + t, r + t, 2 * t, 32, 1, true);
    part(parent, band, paint, 0, y, 0);
  }
  const h = barrelOrigin - roomFloor;
  const vertical = h * Math.cos(barrelAngle);
  const distance = Math.sqrt(radius ** 2 - h ** 2 + vertical ** 2) - vertical;
  const lean = Math.asin((distance * Math.sin(barrelAngle)) / radius);
  const aperture = 0.282;
  function point(i: number, j: number) {
    const phi = (i * tau) / 48,
      k = j / 8;
    const angle = T.MathUtils.lerp(aperture, shoulder, k);
    return new T.Vector3(
      Math.sin(phi) * Math.sin(angle),
      Math.cos(angle),
      Math.cos(phi) * Math.sin(angle),
    )
      .applyAxisAngle(axis, lean * (1 - k))
      .multiplyScalar(radius);
  }
  const axis = new T.Vector3(1, 0, 0);
  const crown = group(root, 0, roomFloor);
  const geo = new T.SphereGeometry(
    radius,
    48,
    8,
    Math.PI / 2,
    tau,
    aperture,
    shoulder - aperture,
  );
  const pos = geo.attributes.position;
  for (let j = 0; j <= 8; j++)
    for (let i = 0; i <= 48; i++) {
      const v = point(i, j);
      pos.setXYZ(j * 49 + i, v.x, v.y, v.z);
      geo.attributes.normal.setXYZ(
        j * 49 + i,
        v.x / radius,
        v.y / radius,
        v.z / radius,
      );
    }
  part(crown, paneGrid(geo), pane, 0, 0, 0);
  for (let i = 0; i < 48; i += 3) {
    const path = new T.CatmullRomCurve3(
      Array.from({ length: 9 }, (_, j) => point(i, j)),
    );
    part(
      crown,
      new T.TubeGeometry(path, 8, i % 6 ? 0.017 : 0.032, 4),
      i % 6 ? m.ink : m.brass,
      0,
      0,
      0,
    );
  }
  const hub = group(crown);
  hub.rotation.x = lean;
  const r = radius * Math.sin(aperture),
    y = radius * Math.cos(aperture);
  ring(hub, m.brass, r, y, 0.053);
  ring(hub, m.ink, r - 0.06, y, 0.048);
  for (const side of [-1, 1]) {
    const seal = part(
      hub,
      new T.RingGeometry(0.565, r - 0.038, 48),
      m.ink,
      0,
      y + side * 0.008,
      0,
    );
    seal.rotation.x = (-side * Math.PI) / 2;
    ring(hub, m.copper, r - 0.173, y + side * 0.014, 0.015);
  }
  radial(hub, 24, (seat, i) => {
    drum(seat, i % 3 ? m.grey : m.amber, 0, y, r - 0.113, 0.027, 0.059, 6);
  });
  // Split bearing girders below the focuser carry the short rear barrel.
  for (const s of [-1, 1]) {
    const boss = group(hub, s * 0.77, y, 0);
    box(boss, m.ink, 0, 0, 0, 0.31, 0.12, 0.53);
    box(boss, m.ivory, 0, -0.12, 0.03, 0.16, 0.39, 0.32);
    const joint = group(boss, 0, -0.16, 0.04);
    joint.rotation.z = -Math.PI / 2;
    drum(joint, m.ink, 0, 0, 0, 0.191, 0.39, 20);
    drum(joint, m.brass, 0, s * 0.2, 0, 0.157, 0.056, 20);
    drum(joint, m.cyan, 0, s * 0.234, 0, 0.061, 0.017, 16);
  }
  // Keep the objective at socket("sky") for the exterior instrument shot.
  const tube = group(root, 0, barrelOrigin);
  tube.rotation.x = barrelAngle;
  drum(tube, m.ivory, 0, 2.14, 0, 0.54, 2.03);
  for (const [t, r, length] of [
    [1.13, 0.57, 0.15],
    [1.48, 0.62, 0.18],
    [1.96, 0.59, 0.13],
    [2.73, 0.58, 0.14],
    [3.1, 0.62, 0.22],
  ]) {
    drum(tube, m.ink, 0, t, 0, r, length, 32);
    ring(tube, m.brass, r, t, 0.037);
  }
  for (const s of [-1, 1]) {
    box(tube, m.grey, 0.543 * s, 2.41, 0, 0.075, 1.23, 0.078);
    for (const y of [2.09, 2.84])
      box(tube, m.brass, 0.56 * s, y, 0, 0.134, 0.117, 0.16);
  }
  drum(tube, m.grey, 0, 1.016, 0, 0.459, 0.134, 24);
  drum(tube, m.ink, 0, 0.89, 0, 0.325, 0.134, 24);
  ring(tube, m.copper, 0.319, 0.833, 0.024);
  drum(tube, m.glass, 0, 0.812, 0, 0.227, 0.016, 20);
  drum(tube, m.ink, 0, 3.222, 0, 0.546, 0.032, 32);
  ring(tube, m.brass, 0.502, 3.244, 0.032);
  for (const y of [2.09, 2.76])
    box(tube, m.grey, 0, y, -0.602, 0.13, 0.105, 0.23);
  drum(tube, m.ink, 0, 2.49, -0.71, 0.104, 1.21, 14);
  drum(tube, m.brass, 0, 3.09, -0.71, 0.122, 0.106, 14);
  drum(tube, m.cyan, 0, 3.15, -0.71, 0.077, 0.018, 12);
  return tube;
}

export function domeShell(
  root: T.Group,
  m: DomePaint,
  pane: T.Material,
  sky: ReturnType<typeof skyLighting>,
) {
  const { box, ring } = rigidTools();
  const tube = roof(root, m, pane);
  const lens = objective(sky);
  lens.position.y = 3.244;
  tube.add(lens);
  part(
    root,
    paneGrid(
      new T.SphereGeometry(
        radius,
        42,
        10,
        Math.PI / 2 + halfGap,
        tau - 2 * halfGap,
        shoulder,
        Math.PI / 2 - shoulder,
      ),
    ),
    pane,
    0,
    roomFloor,
    0,
  );
  for (let j = 1; j <= 15; j++) {
    const a = j * halfGap;
    mullion(
      root,
      j % 2 ? m.ink : m.brass,
      3.474,
      a,
      roomFloor,
      lintel,
      j % 2 ? 0.022 : 0.036,
    );
  }
  const start = halfGap,
    end = tau - halfGap;
  for (const y of [0.54, 1.38, 2.62]) {
    arc(root, m.ink, horizontal(3.475, y), y, 0.031, start, end);
  }
  for (const [y, dy, mat] of [
    [0.572, 0.286, m.ink],
    [0.746, 0.059, m.brass],
    [0.479, 0.038, m.copper],
  ] as const) {
    part(
      root,
      new T.CylinderGeometry(3.505, 3.505, dy, 56, 1, true, start, end - start),
      mat,
      0,
      y,
      0,
    );
  }
  radial(root, 32, (arm, i) => {
    if (i <= 2 || i >= 30) return;
    box(
      arm,
      i % 4 ? m.grey : m.amber,
      0,
      0.614,
      3.511,
      i % 4 ? 0.24 : 0.38,
      0.084,
      0.041,
    );
  });
  ring(root, m.ink, horizontal(radius, lintel), lintel, 0.078);
  ring(root, m.copper, horizontal(radius, lintel) + 0.055, lintel, 0.035);
  return lens.material;
}
