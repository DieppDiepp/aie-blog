import * as T from "three";
import { positionBox } from "./float-xyz";
import { assembly } from "./assembly";
import { doorPlate } from "./finish";
import { alloy, cap, shell, type Metals } from "./metalwork";
import { drum, group, part, rigidTools } from "./parts";

// Measurements in the plane of a closed leaf, relative to the pinion.
// One shaft, through both faces of the case. Racks on opposite sides
// withdraw the two shoes by five teeth before the hinge can turn.
const radius = 0.105,
  teeth = 16,
  pitch = (radius * 2 * Math.PI) / teeth;
const offset = 0.27;
export const lockStrokeTeeth = 5;

function wheelFace(body: T.Group, m: Metals) {
  const { box } = rigidTools();
  function annulus(inner: number, outer: number, z: number, paint: T.Material) {
    part(body, new T.RingGeometry(inner, outer, 32), paint, 0, 0, z);
  }
  annulus(0.059, 0.094, 0.046, m.copper);
  annulus(0.06, 0.065, 0.047, m.chrome);
  annulus(0.081, 0.086, 0.047, m.iron);
  for (let j = 0; j < teeth; j++) {
    const spoke = group(body);
    spoke.rotation.z = (j * 2 * Math.PI) / teeth;
    box(spoke, m.copper, 0, 0.104, 0.035, 0.016, 0.024, 0.022);
    box(spoke, m.chrome, 0, 0.112, 0.046, 0.014, 0.005, 0.002);
    if (j % 4 === 0) {
      box(spoke, m.iron, 0, 0.042, 0.035, 0.023, 0.05, 0.018);
      box(spoke, j ? m.copper : m.red, 0, 0.042, 0.045, 0.012, 0.042, 0.004);
    } else if (j % 2 === 0)
      cap(spoke, m.void, 0, 0.073, 0.047, 0.005, 0.002, 6);
  }
  for (const r of [0.059, 0.094]) {
    const edge = new T.CylinderGeometry(r, r, 0.022, 32, 1, true);
    if (r === 0.059) {
      const index = edge.index!;
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i);
        index.setX(i, index.getX(i + 1));
        index.setX(i + 1, a);
      }
      const normal = edge.attributes.normal;
      for (let i = 0; i < normal.count; i++)
        normal.setXYZ(i, -normal.getX(i), 0, -normal.getZ(i));
    }
    part(body, edge, m.iron, 0, 0, 0.035).rotation.x = Math.PI / 2;
  }
  cap(body, m.iron, 0, 0, 0.039, 0.034, 0.018);
  cap(body, m.chrome, 0, 0, 0.049, 0.028, 0.005);
  cap(body, m.copper, 0, 0, 0.053, 0.023, 0.005, 8);
  cap(body, m.void, 0, 0, 0.056, 0.011, 0.002, 6);
}

function shoeFace(shoe: T.Group, m: Metals) {
  const { box } = rigidTools();
  // The tooth centres start half a pitch from the horizontal axis.
  box(shoe, m.iron, 0.13, 0, 0.035, 0.026, 0.516, 0.022);
  box(shoe, m.chrome, 0.128, 0, 0.046, 0.006, 0.506, 0.003);
  for (let i = -6; i < 5; i++)
    box(shoe, m.iron, 0.107, (i + 0.5) * pitch, 0.035, 0.023, 0.016, 0.021);
  // A stepped lip rides above the wheel and lands against the two guides.
  shell(shoe, m.carbon, 0, 0.206, 0.062, 0.389, 0.375, 0.008, 0.062);
  shell(shoe, m.iron, 0, 0.209, 0.069, 0.375, 0.369, 0.01, 0.06);
  shell(shoe, m.white, 0, 0.209, 0.076, 0.356, 0.348, 0.008, 0.058);
  box(shoe, m.copper, 0, 0.034, 0.079, 0.225, 0.009, 0.004);
  // Recessed witness mark on the moving shoe.
  shell(shoe, m.iron, 0, 0.207, 0.081, 0.039, 0.124, 0.004, 0.012);
  box(shoe, m.void, 0, 0.207, 0.084, 0.024, 0.099, 0.003);
  box(shoe, m.red, 0, 0.228, 0.086, 0.015, 0.042, 0.003);
  for (const s of [-1, 1]) {
    for (const y of [0.104, 0.311]) {
      cap(shoe, m.carbon, s * 0.131, y, 0.081, 0.015, 0.003, 12);
      cap(shoe, m.chrome, s * 0.131, y, 0.083, 0.01, 0.003, 6);
      cap(shoe, m.void, s * 0.131, y, 0.085, 0.005, 0.002, 6);
    }
    box(shoe, m.iron, s * 0.144, 0.207, 0.081, 0.003, 0.114, 0.002);
    box(shoe, m.iron, s * 0.121, 0.145, 0.081, 0.05, 0.003, 0.002).rotation.z =
      s * 0.34;
  }
  shell(shoe, m.carbon, 0, 0.317, 0.081, 0.16, 0.038, 0.005, 0.01);
  for (let i = -3; i <= 3; i++)
    box(shoe, m.iron, i * 0.02, 0.317, 0.084, 0.009, 0.028, 0.003).rotation.z =
      -0.37;
  for (const s of [-1, 1]) {
    box(shoe, m.void, s * 0.078, 0.073, 0.08, 0.061, 0.018, 0.004);
    box(shoe, m.lamp, s * 0.078, 0.073, 0.083, 0.046, 0.009, 0.002);
  }
  // Standoff that bolts the armour to the rack, clear of the teeth.
  box(shoe, m.copper, 0.13, 0.15, 0.052, 0.025, 0.145, 0.015);
}

function housing(frame: T.Group, m: Metals) {
  const { box, drum } = rigidTools();
  part(frame, doorPlate(-1, 0.476, 1.383, 0.038), m.carbon, -0.011, 0, 0);
  drum(frame, m.iron, -offset, 0, 0, 0.038, 1.412, 20);
  for (let j = -2; j <= 2; j++) {
    const y = j * 0.256;
    drum(frame, j % 2 ? m.iron : m.copper, -offset, y, 0, 0.054, 0.178, 16);
    for (const s of [-1, 1]) {
      drum(frame, m.void, -offset, y + s * 0.09, 0, 0.055, 0.011, 16);
      drum(frame, m.chrome, -offset, y + s * 0.102, 0, 0.052, 0.012, 16);
    }
    box(frame, m.iron, -0.215, y, 0, 0.075, 0.122, 0.036);
  }
  for (const f of [-1, 1]) {
    const face = group(frame);
    if (f < 0) face.rotation.x = Math.PI;
    cap(face, m.void, 0, 0, 0.02, 0.146, 0.004, 32);
    cap(face, m.copper, 0, 0, 0.022, 0.049, 0.004, 16);
    for (const s of [-1, 1]) {
      // Guide rod, sleeve, ferrules and recessed stops inside the boot.
      drum(face, m.chrome, s * 0.166, 0, 0.034, 0.013, 0.977, 10);
      for (const end of [-1, 1]) {
        drum(face, m.copper, s * 0.166, end * 0.246, 0.034, 0.02, 0.179, 10);
        for (const y of [0.156, 0.314, 0.465])
          drum(face, m.iron, s * 0.166, end * y, 0.034, 0.022, 0.026, 10);
      }
      box(face, m.iron, s * 0.208, 0, 0.025, 0.013, 0.998, 0.016);
      box(face, m.copper, s * 0.21, 0, 0.035, 0.005, 0.984, 0.005);
      for (const y of [-0.41, -0.12, 0.12, 0.41]) {
        box(face, m.void, s * 0.207, y, 0.036, 0.026, 0.072, 0.012);
        cap(face, m.chrome, s * 0.207, y, 0.042, 0.009, 0.004, 6);
      }
      shell(face, m.iron, -0.029, s * 0.622, 0.03, 0.273, 0.101, 0.02, 0.032);
      shell(face, m.void, -0.029, s * 0.622, 0.04, 0.216, 0.066, 0.006, 0.02);
      for (let j = -3; j <= 3; j++)
        box(
          face,
          m.copper,
          j * 0.023 - 0.029,
          s * 0.622,
          0.044,
          0.012,
          0.046,
          0.004,
        ).rotation.z = -0.39;
    }
  }
}

// Mounted only on the outside. At rest the left slide seats a dowel
// in the right socket exactly on the centreline. Both depart together.
function latch(plate: T.Group, side: number, m: Metals) {
  const { box, drum } = rigidTools();
  const x = 0.535 - offset;
  shell(plate, m.carbon, 0.199, 0.126, 0.095, 0.191, 0.102, 0.023, 0.026);
  shell(plate, m.iron, 0.196, 0.126, 0.108, 0.18, 0.088, 0.009, 0.02);
  box(plate, m.copper, 0.191, 0.126, 0.114, 0.057, 0.018, 0.005);
  for (const y of [0.105, 0.147]) {
    cap(plate, m.void, 0.138, y, 0.114, 0.012, 0.004, 8);
    cap(plate, m.chrome, 0.138, y, 0.117, 0.007, 0.004, 6);
  }
  drum(plate, m.void, x, 0.119, 0.108, 0.047, 0.129, 16);
  drum(plate, m.copper, x, 0.12, 0.108, 0.049, 0.082, 16);
  for (const y of [0.062, 0.177])
    drum(plate, m.chrome, x, y, 0.108, 0.048, 0.018, 16);
  if (side < 0) drum(plate, m.iron, x, -0.006, 0.108, 0.026, 0.138, 16);
  else {
    // The mouth of the sleeve faces down in its own (inverted) frame.
    const mouth = part(
      plate,
      new T.RingGeometry(0.027, 0.042, 16),
      m.iron,
      x,
      0.046,
      0.108,
    );
    mouth.rotation.x = Math.PI / 2;
    const collar = new T.CylinderGeometry(0.042, 0.042, 0.01, 16, 1, true);
    part(plate, collar, m.void, x, 0.051, 0.108);
  }
}

export function bookLocks(volume: T.Group) {
  return assembly(assembleLocks(volume)).finish();
}

export function* assembleLocks(volume: T.Group) {
  const { m, weld, clearance } = alloy();
  const frame = new T.Group(),
    wheel = new T.Group(),
    shoe = new T.Group();
  housing(frame, m);
  weld(frame, "housing");
  yield;
  drum(wheel, m.iron, 0, 0, 0, 0.026, 0.077, 16).rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    // The second rim is keyed to the same shaft.
    const gear = group(wheel);
    if (side < 0) gear.rotation.x = Math.PI;
    wheelFace(gear, m);
  }

  weld(wheel, "pinion");
  yield;
  // Both faces ride on the same rack. Bake their mirrored triangles
  // together so all four articulated shoes reuse one two-sided casting.
  shoeFace(shoe, m);
  const back = shoe.clone();
  back.scale.z = -1;
  shoe.add(back);
  weld(shoe);
  yield;
  const wings = [-1, 1].map((side) => {
    const hinge = group(volume, side * 0.535, 0, 0.116);
    hinge.scale.x = -side;
    const body = group(hinge, offset);
    const pinion = wheel.clone(),
      upper = shoe.clone(),
      lower = shoe.clone();
    lower.rotation.z = Math.PI;
    const catchPlate = group(side < 0 ? upper : lower);
    if (side > 0) catchPlate.scale.x = -1;
    latch(catchPlate, side, m);
    weld(catchPlate);
    body.add(frame.clone(), pinion, upper, lower);
    return { side, hinge, pinion, upper, lower, catchPlate };
  });
  function set(unlock: number, spread: number) {
    const travel = unlock * lockStrokeTeeth * pitch;
    const angle = travel / radius;
    clearance.set(travel, Math.sin(angle), Math.cos(angle));
    for (const wing of wings) {
      wing.pinion.rotation.z = angle;
      wing.upper.position.y = travel;
      wing.lower.position.y = -travel;
      wing.hinge.rotation.y = wing.side * 2.43 * spread;
    }
  }
  // At a low, oblique viewing angle the nearer door can cover part
  // of the inscription or a tab. Only raycast triangles for a candidate
  // behind that door. At full spread every part lies in front of the glass.
  for (const { hinge } of wings)
    hinge.traverse((o) => {
      if (o instanceof T.Mesh && !o.geometry.boundingBox)
        positionBox(o.geometry);
    });
  const hits: T.Intersection[] = [];
  function occludes(ray: T.Raycaster) {
    hits.length = 0;
    for (const { hinge } of wings) {
      ray.intersectObject(hinge, true, hits);
      if (hits.length) return true;
    }
    return false;
  }
  return { wings, set, occludes };
}
