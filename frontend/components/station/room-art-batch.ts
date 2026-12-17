import * as T from "three";
import type { Panel } from "./room-detail";
import { part } from "./parts";
import { tiles } from "./room-art-sheets";

// Furniture is stationary. Transform a few reusable indexed tools straight
// into the final room buffers instead of cloning a mesh per key, book or bolt.
type Tool = T.BufferGeometry;
type Tile = keyof typeof tiles;
type Finish = "paint" | "metal" | "light" | "print";

function stock() {
  return {
    position: [] as number[],
    normal: [] as number[],
    color: [] as number[],
    index: [] as number[],
    uv: [] as number[],
  };
}
export function furnishing(atlas: T.Texture) {
  const panels: Panel[] = [];
  const pieces = {
    paint: stock(),
    metal: stock(),
    light: stock(),
    print: stock(),
  };
  const cube = new T.BoxGeometry(),
    tube = new T.CylinderGeometry(1, 1, 1, 12),
    cone = new T.CylinderGeometry(0.31, 1, 1, 16),
    globe = new T.SphereGeometry(1, 14, 9),
    bead = new T.IcosahedronGeometry(1),
    leaf = new T.OctahedronGeometry(),
    plane = new T.PlaneGeometry(),
    hoop = new T.TorusGeometry(1, 0.014, 4, 40),
    disc = new T.CircleGeometry(1, 64);
  const position = new T.Vector3(),
    scale = new T.Vector3(),
    rot = new T.Euler(),
    q = new T.Quaternion(),
    transform = new T.Matrix4(),
    normal = new T.Matrix3(),
    color = new T.Color(),
    v = new T.Vector3();
  let parent = new T.Matrix4();
  function frame(
    x: number,
    y: number,
    z: number,
    yaw: number,
    draw: () => void,
  ) {
    const previous = parent;
    parent = new T.Matrix4()
      .makeRotationY(yaw)
      .setPosition(x, y, z)
      .premultiply(previous);
    draw();
    parent = previous;
  }
  function cast(
    tool: Tool,
    finish: Finish,
    hex: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
    tile?: Tile,
  ) {
    const stock = pieces[finish],
      offset = stock.position.length / 3;
    const p = tool.attributes.position,
      n = tool.attributes.normal,
      u = tool.attributes.uv;
    const lit = finish === "paint" || finish === "metal";
    transform
      .compose(
        position.set(x, y, z),
        q.setFromEuler(rot.set(rx, ry, rz, "YXZ")),
        scale.set(w, h, d),
      )
      .premultiply(parent);
    if (lit) normal.getNormalMatrix(transform);
    color.setHex(hex);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(transform);
      stock.position.push(v.x, v.y, v.z);
      if (lit) {
        v.fromBufferAttribute(n, i).applyNormalMatrix(normal);
        stock.normal.push(
          Math.round(v.x * 32767),
          Math.round(v.y * 32767),
          Math.round(v.z * 32767),
        );
      }
      if (tile) {
        const [left, top, width, height] = tiles[tile];
        stock.uv.push(
          (left + 3 + u.getX(i) * (width - 6)) / 1024,
          1 - (top + 3 + (1 - u.getY(i)) * (height - 6)) / 1024,
        );
      } else
        stock.color.push(
          Math.round(color.r * 65535),
          Math.round(color.g * 65535),
          Math.round(color.b * 65535),
        );
    }
    const idx = tool.index;
    for (let j = 0; j < (idx?.count ?? p.count); j++)
      stock.index.push(offset + (idx ? idx.getX(j) : j));
  }
  function block(finish: Exclude<Finish, "print">) {
    return (
      hex: number,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => cast(cube, finish, hex, x, y, z, w, h, d, rx, ry, rz);
  }
  function panel(
    tile: Tile,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const face = pieces.print.index.length / 3;
    cast(plane, "print", 0, x, y, z, w, h, 1, rx, ry, rz, tile);
    if (
      tile === "code" ||
      tile === "board" ||
      tile === "graph" ||
      tile === "notes"
    )
      panels.push({ face, tile, transform: transform.clone() });
  }
  function floor(r: number) {
    cast(disc, "print", 0, 0, 0, 0, r, r, 1, -Math.PI / 2, 0, 0, "floor");
  }
  function drum(
    hex: number,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    cast(tube, "metal", hex, x, y, z, r, h, r, rx, ry, rz);
  }
  function sphere(
    hex: number,
    x: number,
    y: number,
    z: number,
    r: number,
    lights = false,
  ) {
    cast(
      r < 0.02 ? bead : globe,
      lights ? "light" : "paint",
      hex,
      x,
      y,
      z,
      r,
      r,
      r,
    );
  }
  function ring(
    hex: number,
    x: number,
    y: number,
    z: number,
    r: number,
    rx = Math.PI / 2,
    ry = 0,
    rz = 0,
  ) {
    cast(hoop, "metal", hex, x, y, z, r, r, r, rx, ry, rz);
  }
  // A display can share its surroundings' four draw calls. Mark only the
  // contiguous vertices that move with its mounting plate.
  const slides = new Map<Finish, { start: number; count: number }>();
  function slide(draw: () => void) {
    const finishes = Object.keys(pieces) as Finish[];
    const starts = finishes.map((f) => pieces[f].position.length);
    draw();
    for (const [i, f] of finishes.entries()) {
      const count = pieces[f].position.length - starts[i];
      if (count) slides.set(f, { start: starts[i], count });
    }
  }
  function build(name: string) {
    const result = new T.Group();
    result.name = name;
    const materials = {
      paint: new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.56,
        metalness: 0.11,
        emissive: 0x1c1210,
      }),
      metal: new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.31,
        metalness: 0.54,
        emissive: 0x170b05,
      }),
      light: new T.MeshBasicMaterial({ vertexColors: true }),
      print: new T.MeshBasicMaterial({ map: atlas }),
    };
    for (const finish of Object.keys(pieces) as Finish[]) {
      const data = pieces[finish];
      if (!data.index.length) continue;
      const g = new T.BufferGeometry();
      g.setAttribute(
        "position",
        new T.Float32BufferAttribute(data.position, 3),
      );
      if (data.color.length)
        g.setAttribute(
          "color",
          new T.Uint16BufferAttribute(data.color, 3, true),
        );
      if (data.normal.length)
        g.setAttribute(
          "normal",
          new T.Int16BufferAttribute(data.normal, 3, true),
        );
      if (data.uv.length)
        g.setAttribute("uv", new T.Float32BufferAttribute(data.uv, 2));
      g.setIndex(data.index);
      const mesh = part(result, g, materials[finish], 0, 0, 0);
      mesh.name = finish;
      if (slides.has(finish)) {
        mesh.userData.slide = slides.get(finish);
        (g.attributes.position as T.BufferAttribute).setUsage(
          T.DynamicDrawUsage,
        );
      }
      if (finish === "print") mesh.userData.panels = panels;
    }
    return result;
  }
  return {
    floor,
    frame,
    slide,
    panel,
    drum,
    sphere,
    ring,
    cast,
    leaf,
    plane,
    cone,
    build,
    box: block("paint"),
    metal: block("metal"),
    glow: block("light"),
  };
}
