import * as T from "three";
import { closedCylinder } from "./closed-cylinder";
import type { Panel } from "./room-detail";
import { roomSectors } from "./room-sectors";
import { part } from "./parts";
import { tileInset } from "./room-layout";
import { tiles } from "./room-art-sheets";

// Furniture is stationary. Transform a few reusable indexed tools straight
// into the final room buffers instead of cloning a mesh per key, book or bolt.
type Tool = T.BufferGeometry;
type Tile = keyof typeof tiles;
type Finish = "paint" | "metal" | "light" | "print";

type Slide = { start: number; count: number; rise: number };
type Stamp = { tool: Tool; transform: T.Matrix4; hex: number; tile?: Tile };

// A book has 24 vertices for its hard edges, but only eight different
// corners and six normals. Map each channel to its first identical sample.
// These small moulds live only on the CPU and never belong to a visit.
function firstSamples(a: T.BufferAttribute | T.InterleavedBufferAttribute) {
  const samples = new Uint16Array(a.count);
  for (let i = 0; i < a.count; i++) {
    let j = 0;
    while (
      j < i &&
      (a.getX(j) !== a.getX(i) ||
        a.getY(j) !== a.getY(i) ||
        a.getZ(j) !== a.getZ(i))
    )
      j++;
    samples[i] = j;
  }
  return samples;
}

function makeTools() {
  const cube = new T.BoxGeometry(),
    tube = closedCylinder(1, 1, 1, 12),
    cone = closedCylinder(0.31, 1, 1, 16),
    globe = new T.SphereGeometry(1, 14, 9),
    bead = new T.IcosahedronGeometry(1),
    leaf = new T.OctahedronGeometry(),
    plane = new T.PlaneGeometry(),
    hoop = new T.TorusGeometry(1, 0.014, 4, 40),
    disc = new T.CircleGeometry(1, 64);
  const repeats = new Map<Tool, { point: Uint16Array; normal: Uint16Array }>();
  for (const tool of [cube, leaf, plane, tube, bead]) {
    repeats.set(tool, {
      point: firstSamples(tool.attributes.position),
      normal: firstSamples(tool.attributes.normal),
    });
  }
  return { cube, tube, cone, globe, bead, leaf, plane, hoop, disc, repeats };
}
let moulds: ReturnType<typeof makeTools> | undefined;
function tools() {
  return (moulds ??= makeTools());
}

function stock() {
  return { vertices: 0, indices: 0, stamps: [] as Stamp[] };
}
// Count first, then fill the final GPU arrays in a single pass. The desk
// has hundreds of pieces. Growing five JS arrays and copying them into
// typed arrays made entering a new island trigger garbage collection.
function* stamp(data: ReturnType<typeof stock>, finish: Finish, slide?: Slide) {
  const sectors = finish === "print" ? undefined : roomSectors();
  const slots =
    sectors &&
    data.stamps.map(({ tool, transform }) =>
      sectors.reserve(
        transform,
        tool.index?.count ?? tool.attributes.position.count,
      ),
    );
  sectors?.allocate();
  const { vertices, indices } = data;
  const pos = new Float32Array(vertices * 3);
  const normal =
    finish === "paint" || finish === "metal"
      ? new Int16Array(vertices * 3)
      : undefined;
  const uv = finish === "print" ? new Float32Array(vertices * 2) : undefined;
  const colors = uv ? undefined : new Uint16Array(vertices * 3);
  const index =
    vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const { repeats } = tools();
  const palette = new Map<number, T.Color>();
  const nm = new T.Matrix3(),
    v = new T.Vector3();
  let vertex = 0,
    face = 0,
    boundary = 2048;
  for (let k = 0; k < data.stamps.length; k++) {
    const { tool, transform, hex, tile } = data.stamps[k];
    const span = slots?.[k];
    if (span) face = span.end;
    const { position: p, normal: n, uv: u } = tool.attributes;
    if (normal) nm.getNormalMatrix(transform);
    let color = palette.get(hex);
    if (!color) {
      color = new T.Color(hex);
      palette.set(hex, color);
    }
    const r = Math.round(color.r * 65535),
      g = Math.round(color.g * 65535),
      b = Math.round(color.b * 65535);
    const start = vertex;
    const reuse = repeats.get(tool);
    for (let i = 0; i < p.count; i++, vertex++) {
      const j = vertex * 3;
      if (reuse && reuse.point[i] !== i) {
        const source = (start + reuse.point[i]) * 3;
        pos[j] = pos[source];
        pos[j + 1] = pos[source + 1];
        pos[j + 2] = pos[source + 2];
      } else {
        v.fromBufferAttribute(p, i).applyMatrix4(transform);
        if (span) {
          span.box.expandByPoint(v);
          if (slide && j >= slide.start && j < slide.start + slide.count)
            span.box.max.y = Math.max(span.box.max.y, v.y + slide.rise);
        }
        pos[j] = v.x;
        pos[j + 1] = v.y;
        pos[j + 2] = v.z;
      }
      if (normal) {
        if (reuse && reuse.normal[i] !== i) {
          const source = (start + reuse.normal[i]) * 3;
          normal[j] = normal[source];
          normal[j + 1] = normal[source + 1];
          normal[j + 2] = normal[source + 2];
        } else {
          v.fromBufferAttribute(n, i).applyNormalMatrix(nm);
          normal[j] = Math.round(v.x * 32767);
          normal[j + 1] = Math.round(v.y * 32767);
          normal[j + 2] = Math.round(v.z * 32767);
        }
      }
      if (colors) {
        colors[j] = r;
        colors[j + 1] = g;
        colors[j + 2] = b;
      } else if (uv && tile) {
        const [left, top, width, height] = tiles[tile];
        uv[vertex * 2] =
          (left + tileInset + u.getX(i) * (width - 2 * tileInset)) / 1024;
        uv[vertex * 2 + 1] =
          1 -
          (top + tileInset + (1 - u.getY(i)) * (height - 2 * tileInset)) / 1024;
      }
    }
    const idx = tool.index;
    for (let j = 0; j < (idx?.count ?? p.count); j++)
      index[face++] = start + (idx ? idx.getX(j) : j);
    if (span) span.end = face;
    // Stop between complete objects, never midway through an index range.
    if (vertex >= boundary) {
      boundary = vertex + 2048;
      yield;
    }
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute("position", new T.BufferAttribute(pos, 3));
  if (colors)
    geom.setAttribute("color", new T.BufferAttribute(colors, 3, true));
  if (normal)
    geom.setAttribute("normal", new T.BufferAttribute(normal, 3, true));
  if (uv) geom.setAttribute("uv", new T.BufferAttribute(uv, 2));
  geom.setIndex(new T.BufferAttribute(index, 1));
  return { g: geom, sectors };
}
// The moving lab batches stay in Float32. Keep the same tight sphere as
// the static furniture even when the display is raised before first paint.
// Only the small, unpartitioned print batch has no sector bounds.
function liftBounds(g: T.BufferGeometry, { start, count, rise }: Slide) {
  if (!g.boundingBox) g.computeBoundingBox();
  const box = g.boundingBox!;
  const p = g.attributes.position.array;
  for (let i = start + 1; i < start + count; i += 3)
    box.max.y = Math.max(box.max.y, Math.fround(p[i] + rise));
  const center = box.getCenter(new T.Vector3());
  let radius2 = 0;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i] - center.x,
      y = p[i + 1] - center.y,
      z = p[i + 2] - center.z;
    radius2 = Math.max(radius2, x * x + y * y + z * z);
    if (i >= start && i < start + count) {
      const raised = Math.fround(p[i + 1] + rise) - center.y;
      radius2 = Math.max(radius2, x * x + raised * raised + z * z);
    }
  }
  g.boundingSphere = new T.Sphere(center, Math.sqrt(radius2) + 1e-7);
}

export function furnishing(atlas: T.Texture) {
  const panels: Panel[] = [];
  const pieces = {
    paint: stock(),
    metal: stock(),
    light: stock(),
    print: stock(),
  };
  const { cube, tube, cone, globe, bead, leaf, plane, hoop, disc } = tools();
  const position = new T.Vector3(),
    scale = new T.Vector3(),
    rot = new T.Euler(),
    q = new T.Quaternion(),
    transform = new T.Matrix4();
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
    const stock = pieces[finish];
    transform
      .compose(
        position.set(x, y, z),
        q.setFromEuler(rot.set(rx, ry, rz, "YXZ")),
        scale.set(w, h, d),
      )
      .premultiply(parent);
    stock.vertices += tool.attributes.position.count;
    stock.indices += tool.index?.count ?? tool.attributes.position.count;
    stock.stamps.push({ tool, transform: transform.clone(), hex, tile });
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
    const face = pieces.print.indices / 3;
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
  const slides = new Map<Finish, Slide>();
  function slide(rise: number, draw: () => void) {
    const finishes = Object.keys(pieces) as Finish[];
    const starts = finishes.map((f) => pieces[f].vertices * 3);
    draw();
    for (const [i, f] of finishes.entries()) {
      const count = pieces[f].vertices * 3 - starts[i];
      if (count) slides.set(f, { start: starts[i], count, rise });
    }
  }
  function* build(name: string) {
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
      if (!data.indices) continue;
      const { g, sectors } = yield* stamp(data, finish, slides.get(finish));
      const mesh = part(result, g, materials[finish], 0, 0, 0);
      mesh.name = finish;
      // Print, lights and the moving instrument are in front of most
      // metal fittings and painted panels. Fill their depth first so the
      // shaded surfaces behind the screen can fail the depth test early.
      // Preserve the relative order of flush metal and painted edges.
      if (finish === "metal" || finish === "paint") mesh.renderOrder = 1;
      sectors?.install(mesh, result);
      const slide = slides.get(finish);
      if (slide) {
        mesh.userData.slide = slide;
        (g.attributes.position as T.BufferAttribute).setUsage(
          T.DynamicDrawUsage,
        );
        liftBounds(g, slide);
      }
      if (finish === "print") {
        mesh.userData.panels = panels;
        // The small printed floor and screens keep stable face indices.
        if (!slide) g.computeBoundingSphere();
      }
    }
    return result;
  }
  return {
    floor,
    setScale(factor: number) {
      parent.makeScale(factor, factor, factor);
    },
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
