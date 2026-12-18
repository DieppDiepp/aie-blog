import * as T from "three";
import { group, part, rigidTools } from "./parts";
import { atelierAtlas } from "./atelier-atlas";

type Point = [number, number, number];
type Furniture = Record<
  "ink" | "copper" | "brass" | "grey" | "lampGlass" | "cyan",
  T.Material
>;
type Kind = "desk" | "lab" | "plaza";
const half = Math.PI / 8;
const slope = Math.tan(half);
const floor = 0.414,
  ceil = 3.334;
// Dimensions are in metres along the local normal of a window bay. The
// lantern, bench and shelving have separate sight lines through the glass.
export function windows(map = atelierAtlas()) {
  const finish = new T.MeshBasicMaterial({
    map,
    alphaTest: 0.43,
    side: T.DoubleSide,
    vertexColors: true,
  });
  function panels(p: T.Group) {
    const pos: number[] = [],
      uv: number[] = [],
      colors: number[] = [],
      idx: number[] = [];
    function quad(
      a: Point,
      b: Point,
      c: Point,
      d: Point,
      col: number,
      row: number,
      value: number,
      flip = false,
    ) {
      const n = pos.length / 3;
      const x = col * 256,
        y = row * 384,
        h = row === 2 ? 256 : 384;
      const left = (x + (flip ? 251 : 5)) / 1536,
        right = (x + (flip ? 5 : 251)) / 1536;
      const bottom = 1 - (y + h - 5) / 1024,
        top = 1 - (y + 5) / 1024;
      pos.push(...a, ...b, ...c, ...d);
      uv.push(left, bottom, right, bottom, right, top, left, top);
      for (let i = 0; i < 4; i++) colors.push(value, value, value);
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    function build() {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute(
        "uv",
        new T.Uint16BufferAttribute(
          uv.map((u) => Math.round(u * 65535)),
          2,
          true,
        ),
      );
      g.setAttribute(
        "color",
        new T.Uint8BufferAttribute(
          colors.map((v) => Math.round(v * 255)),
          3,
          true,
        ),
      );
      g.setIndex(idx);
      return part(p, g, finish, 0, 0, 0);
    }
    return { quad, build };
  }
  function gallery(p: T.Group, id: Kind, m: Furniture) {
    // Ownership marks are per room, never share these across islands.
    const { box } = rigidTools();
    const shade = new T.CylinderGeometry(0.058, 0.205, 0.135, 10, 1, true);
    const bulb = new T.CylinderGeometry(0.189, 0.174, 0.043, 10);
    const kind = { desk: 0, lab: 1, plaza: 2 }[id];
    // The end bays are half-width to leave the entrance sector free.
    // Full-width bays align with the arches and their shared mullions.
    for (let j = 0; j < 8; j++) {
      const bay = group(p);
      bay.rotation.y = (j * 2 + 1) * half;
      bay.name = "window-bay";
      const { quad, build } = panels(bay);
      const back = 1.97,
        front = 2.933;
      const tile = kind + (j % 2) * 3;
      const dim = [0.69, 1, 0.76, 0.92, 0.89, 0.64, 0.96, 0.8][j];
      const left = j === 0 ? 0 : -slope,
        right = j === 7 ? 0 : slope;
      const l = left * back,
        r = right * back,
        L = left * front,
        R = right * front;
      quad(
        [l, floor, back],
        [r, floor, back],
        [r, ceil, back],
        [l, ceil, back],
        tile,
        0,
        dim,
        j % 3 === 1,
      );
      if (j !== 0 && j !== 7) {
        const z = 2.53 + 0.14 * Math.sin(j * 4.6);
        const side = j % 3 === 1 ? -1 : 1;
        const lamp = group(bay, side * (j % 2 ? 0.32 : -0.41), ceil, 2.61);
        const drop = j % 2 ? 0.84 : 0.66;
        box(lamp, m.ink, 0, -drop * 0.5, 0, 0.017, drop, 0.017);
        part(lamp, shade, id === "lab" ? m.ink : m.copper, 0, -drop - 0.067, 0);
        part(
          lamp,
          bulb,
          id === "lab" ? m.cyan : m.lampGlass,
          0,
          -drop - 0.156,
          0,
        );
        if (tile !== 5) {
          // Place the lip at row 266 of the furnishing tile. The free
          // space below it lets the chair and feet show from outside.
          const h = floor + ((ceil - floor) * (379 - 266)) / 374;
          const x = side * (j % 2 ? 0.066 : -0.037);
          box(
            bay,
            id === "lab" ? m.grey : m.copper,
            x,
            h - 0.046,
            z - 0.025,
            1.715,
            0.092,
            0.325,
          );
          box(bay, m.brass, x, h - 0.011, z + 0.141, 1.71, 0.022, 0.014);
        }
        quad(
          [-0.96, floor, z],
          [0.96, floor, z],
          [0.96, ceil, z],
          [-0.96, ceil, z],
          tile,
          1,
          dim,
          j % 3 === 1,
        );
      }
      // Adjacent bays share one partition and never fight over depth.
      for (const s of j === 0 ? [left, right] : [right]) {
        const a = s * back,
          b = s * front;
        quad(
          [a, floor, back],
          [b, floor, front],
          [b, ceil, front],
          [a, ceil, back],
          kind === 1 ? 5 : 4,
          2,
          dim * 0.79,
          true,
        );
      }
      for (const y of [floor, ceil]) {
        const roof = y === ceil;
        quad(
          [L, y, front],
          [R, y, front],
          [r, y, back],
          [l, y, back],
          (kind === 1 ? 2 : 0) + (roof ? 1 : 0),
          2,
          dim * (roof ? 0.74 : 1),
        );
      }
      build();
    }
  }
  function lookout(p: T.Group, r: number, y: number, sides: number) {
    const { quad, build } = panels(p);
    for (let i = 0; i < sides; i++) {
      const at = (j: number, h: number): Point => [
        r * Math.sin((j * 2 * Math.PI) / sides),
        y + h,
        r * Math.cos((j * 2 * Math.PI) / sides),
      ];
      quad(
        at(i, 0),
        at(i + 1, 0),
        at(i + 1, 1.59),
        at(i, 1.59),
        i % 6,
        0,
        [0.86, 0.28, 0.56, 1, 0.42][i % 5],
      );
    }
    build();
  }
  return { gallery, lookout, finish, panels };
}
export type WindowPanels = ReturnType<ReturnType<typeof windows>["panels"]>;
export type Outlook = ReturnType<typeof windows>["lookout"];
