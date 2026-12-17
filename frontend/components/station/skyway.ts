import * as T from "three";
import { railGrade, railHeight, railRadius as radius } from "./tour";
import { bake, box, group, part } from "./parts";

type Paints = Record<
  "ivory" | "ink" | "orange" | "glass" | "copper" | "grey" | "amber" | "white",
  T.Material
>;

const turn = Math.PI * 2;

// Sweep one panel at a time. Adjacent panels keep their hard bevels but
// vertices on a panel are shared all the way along the curve.
function panel(
  parent: T.Group,
  paint: T.Material,
  segments: number,
  point: (i: number, side: number) => [number, number, number],
) {
  const vertices = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    vertices.push(...point(i, 0), ...point(i, 1));
    const k = 2 * i;
    if (i) indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute(
    "uv",
    new T.BufferAttribute(new Float32Array(4 * (segments + 1)), 2),
  );
  geo.setIndex(indices);
  geo.computeVertexNormals();
  part(parent, geo, paint, 0, 0, 0);
}

function viaduct(land: T.Group, p: Paints) {
  // Cross-section from the outer crown to the dark underside of the beam.
  const edges: [number, number, T.Material][] = [
    [0.69, 0, p.grey],
    [-0.69, 0, p.copper],
    [-0.76, -0.1, p.ivory],
    [-0.76, -0.37, p.grey],
    [-0.38, -0.58, p.ink],
    [-0.38, -0.75, p.ink],
    [0.38, -0.75, p.ivory],
  ];
  const steps = 108;
  edges.forEach(([, , paint], j) => {
    panel(land, paint, steps, (i, side) => {
      const a = (turn * i) / steps;
      const [dr, dy] = edges[(j + side) % edges.length];
      const r = radius + dr;
      return [r * Math.sin(a), railHeight(a) + dy, r * Math.cos(a)];
    });
  });

  const up = new T.Vector3(0, 1, 0);
  // Each outlying garden carries a fork of the line. Keep the support
  // columns out of the cloud layer and the playable deck entirely clear.
  for (let i = 0; i < 9; i++) {
    const a = (turn * i) / 9;
    const span = group(land);
    span.rotation.y = a;
    const y = railHeight(a);
    const base = new T.Vector3(
      0,
      0.75 + Math.sin(i * 53) * 2.7,
      45 + (i % 3) * 9,
    );
    const joint = new T.Vector3(0, y - 2.55, radius + 0.8);
    function brace(from: T.Vector3, to: T.Vector3, width: number) {
      const d = to.clone().sub(from);
      const mid = from.clone().lerp(to, 0.5);
      const spar = box(
        span,
        p.ivory,
        mid.x,
        mid.y,
        mid.z,
        width,
        d.length(),
        width * 0.88,
      );
      spar.quaternion.setFromUnitVectors(up, d.normalize());
    }
    brace(base, joint, 0.84);
    box(span, p.ink, 0, joint.y, joint.z, 1.03, 0.76, 0.99);
    box(span, p.orange, 0, joint.y, joint.z - 0.51, 0.63, 0.39, 0.06);
    for (const sign of [-1, 1]) {
      const wedge = sign * 0.104;
      const tip = new T.Vector3(
        radius * Math.sin(wedge),
        railHeight(a + wedge) - 0.61,
        radius * Math.cos(wedge),
      );
      brace(joint, tip, 0.46);
    }
    for (let j = 0; j < 3; j++) {
      const offset = (turn * j) / 27;
      const marker = group(span, 0, railHeight(a + offset), 0);
      marker.rotation.y = offset;
      box(marker, p.ink, 0, -0.27, radius - 0.74, 0.55, 0.38, 0.12);
      box(marker, p.amber, 0, -0.24, radius - 0.81, 0.32, 0.14, 0.04);
    }
  }
}

function shuttle(car: T.Group, p: Paints) {
  // The nose faces the negative tangent. Bend the body in plan so the
  // wheel housings stay over the beam even in a close view from the rim.
  const stations = [
    [-5.3, 0, 0],
    [-5, 0.67, 0.38],
    [-4.54, 0.93, 0.62],
    [-3.76, 1, 0.89],
    [-3.23, 1, 1],
    [0, 1, 1],
    [3.25, 1, 1],
    [3.87, 0.98, 0.92],
    [4.45, 0.9, 0.72],
    [4.84, 0.63, 0.42],
    [5.1, 0, 0],
  ];
  const skin: [number, number, T.Material][] = [
    [0.59, 2.14, p.ivory],
    [-0.59, 2.14, p.ivory],
    [-0.93, 1.89, p.glass],
    [-1.07, 0.98, p.ivory],
    [-1.08, 0.66, p.orange],
    [-0.88, 0.28, p.ink],
    [0.88, 0.28, p.orange],
    [1.08, 0.66, p.ivory],
    [1.07, 0.98, p.glass],
    [0.93, 1.89, p.ivory],
  ];
  skin.forEach(([, , paint], j) => {
    panel(car, paint, stations.length - 1, (i, side) => {
      const [x, breadth, rise] = stations[i];
      const [z, y] = skin[(j + side) % skin.length];
      const a = x / radius;
      const r = radius + breadth * z;
      return [
        r * Math.sin(a),
        0.96 + (y - 0.96) * rise,
        r * Math.cos(a) - radius,
      ];
    });
  });
  function section(x: number) {
    const a = x / radius;
    const node = group(
      car,
      radius * Math.sin(a),
      0,
      radius * (Math.cos(a) - 1),
    );
    node.rotation.y = a;
    return node;
  }
  for (const sign of [-1, 1]) {
    const bogie = section(sign * 2.75);
    box(bogie, p.ink, 0, 0.23, 0, 1.28, 0.42, 1.43);
    box(bogie, p.orange, 0, 0.16, -0.73, 0.76, 0.12, 0.07);
    const lamp = section(sign * 4.6);
    box(lamp, sign < 0 ? p.white : p.orange, 0, 0.91, -0.9, 0.39, 0.14, 0.19);
  }
  for (const x of [-3.21, -1.78, -0.34, 1.09, 2.52]) {
    const rib = section(x);
    box(rib, p.ivory, 0, 1.42, -1, 0.098, 0.97, 0.14).rotation.x = 0.15;
  }
  box(car, p.orange, 0, 2.14, 0, 3.92, 0.16, 0.94);
  for (const x of [-0.53, -0.24, 0.05])
    box(car, p.orange, x, 0.84, -1.09, 0.15, 0.32, 0.05).rotation.z = -0.43;
  bake(car, "compact");
}

export function skyway(scene: T.Scene, land: T.Group, palette: Paints) {
  viaduct(land, palette);
  const car = group(scene);
  shuttle(car, palette);
  let a = Math.PI + 0.71;
  car.rotation.order = "YXZ";
  function place() {
    car.position.set(radius * Math.sin(a), railHeight(a), radius * Math.cos(a));
    car.rotation.y = a;
    // Differentiate the grade, independent of frame rate or a paused clock.
    car.rotation.z = railGrade(a);
  }
  place();
  return (dt: number, reduce: boolean, passengerAngle?: number) => {
    car.visible = passengerAngle === undefined;
    if (passengerAngle !== undefined) {
      a = ((passengerAngle % turn) + turn) % turn;
      place();
      return;
    }
    if (reduce || dt <= 0) return;
    a -= dt * 0.066;
    if (a < 0) a += turn;
    place();
  };
}
