import * as T from "three";
import { fixLocal } from "./parts";
import { packPosition } from "./plaza-batches";
import { deckY } from "./deck-bounds";
import { piano, byPiano } from "./piano-place";
import type { Walker } from "./movement";
import { hinge, legs, pianoOutline, seatZ } from "./piano-case";

// The curved case and the lid share one triangulation. Emit the whole
// distant instrument directly into one buffer, before concert code loads.
function silhouette() {
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = [];
  const ebony = 0x111727,
    gold = 0xe3a356;
  const color = new T.Color();
  const c = Math.cos(hinge.angle),
    s = Math.sin(hinge.angle);
  function vertex(x: number, y: number, z: number, lid = false) {
    if (lid) {
      const dx = x - hinge.x;
      x = hinge.x + dx * c - y * s;
      y = hinge.y + dx * s + y * c;
    }
    xyz.push(x, y, z);
    rgb.push(
      Math.round(color.r * 65535),
      Math.round(color.g * 65535),
      Math.round(color.b * 65535),
    );
    return xyz.length / 3 - 1;
  }
  function quad(a: number, b: number, d: number, e: number) {
    indices.push(a, b, d, a, d, e);
  }
  // Horizontal loops turn towards -Z so their front faces point up.
  function sides(start: number, n: number) {
    for (let i = 0; i < n; i++) {
      const a = start + i,
        b = start + ((i + 1) % n);
      quad(a, b, b + n, a + n);
    }
  }
  function block(
    paint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) {
    color.setHex(paint);
    const k = xyz.length / 3,
      cos = Math.cos(angle),
      sin = Math.sin(angle);
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 4; i++) {
        const u = (i === 0 || i === 3 ? -0.5 : 0.5) * w,
          v = (row - 0.5) * h;
        vertex(
          x + u * cos - v * sin,
          y + v * cos + u * sin,
          z + (i < 2 ? 0.5 : -0.5) * d,
        );
      }
    sides(k, 4);
    quad(k + 3, k + 2, k + 1, k);
    quad(k + 4, k + 5, k + 6, k + 7);
  }
  const rim = pianoOutline().getPoints(3).slice(0, -1).reverse();
  const faces = T.ShapeUtils.triangulateShape(rim, []);
  function plate(bottom: number, top: number, scale: number, lid: boolean) {
    const start = xyz.length / 3,
      n = rim.length;
    color.setHex(ebony);
    for (const y of [bottom, top])
      for (const p of rim) vertex(p.x * scale, y, p.y * scale, lid);
    if (lid) {
      // A single narrow brass binding reads from either side of the
      // hinge. Keep its colour out of the two dark lacquer faces.
      color.setHex(0xb37d46);
      const band = xyz.length / 3;
      for (const y of [bottom, top])
        for (const p of rim) vertex(p.x * scale, y, p.y * scale, true);
      sides(band, n);
    } else sides(start, n);
    const base = xyz.length / 3;
    // Separate copper face so the ebony sides don't interpolate its colour.
    if (!lid) {
      color.setHex(0xad6b3e);
      for (const p of rim) vertex(p.x, top, p.y);
    }
    const cap = lid ? start + n : base;
    for (const [a, b, d] of faces) {
      indices.push(start + a, start + b, start + d, cap + d, cap + b, cap + a);
    }
  }
  plate(0.646, 0.9, 1, false);
  plate(0.002, 0.041, 1.014, true);
  for (const [x, length] of [
    [0.64, 1.66],
    [0.09, 1.63],
    [-0.43, 0.886],
  ])
    block(gold, x, 0.926, length / 2 - 0.365, 0.054, 0.05, length);
  for (const [x, z] of legs) {
    block(ebony, x, 0.327, z, 0.111, 0.652, 0.111);
    block(gold, x, 0.116, z, 0.122, 0.049, 0.122);
  }
  block(gold, -0.406, 1.31, -0.097, 0.037, 0.946, 0.037, -0.407);
  block(ebony, 0, 0.731, -0.575, 1.537, 0.127, 0.26);
  block(0xfff7e8, 0, 0.8, -0.583, 1.227, 0.009, 0.176);
  block(ebony, 0, 0.87, -0.477, 1.487, 0.15, 0.026);
  block(gold, 0, 0.939, -0.496, 1.419, 0.011, 0.008);
  // Each octave resolves into a pair of dark groups from across the plaza.
  color.setHex(ebony);
  for (let i = 0; i < 7; i++) {
    const octave = 0.543 - i * 0.1652;
    for (const [dx, width] of [
      [0.035, 0.038],
      [0.13, 0.059],
    ]) {
      const x = octave - dx - width / 2;
      quad(
        vertex(x, 0.818, -0.495),
        vertex(x + width, 0.818, -0.495),
        vertex(x + width, 0.818, -0.592),
        vertex(x, 0.818, -0.592),
      );
    }
  }
  for (const side of [-1, 1]) {
    block(ebony, side * 0.695, 0.811, -0.584, 0.148, 0.086, 0.236);
    block(gold, side * 0.091, 0.38, -0.35, 0.038, 0.56, 0.04);
    for (const t of [-1, 1])
      block(ebony, side * 0.265, 0.201, seatZ + t * 0.118, 0.051, 0.386, 0.051);
  }
  block(ebony, 0, 0.419, seatZ, 0.67, 0.14, 0.357);
  // The plinth inlay is filtered in the lacquer pass. Spend the saved
  // rim vertices on the dial underneath the raised lid as well as above.
  color.setHex(0x17213a);
  const hub = vertex(0, 0.008, 0);
  for (let i = 0; i < 36; i++) {
    const a = (2 * Math.PI * i) / 36;
    const j = vertex(1.733 * Math.cos(a), 0.008, -1.733 * Math.sin(a));
    indices.push(hub, j, hub + 1 + ((i + 1) % 36));
  }
  color.setHex(gold);
  for (const bottom of [false, true]) {
    const start = xyz.length / 3;
    const y = bottom ? -0.002 : 0.045;
    for (let i = 0; i < 12; i++) {
      const a = (2 * Math.PI * i) / 12;
      const x = Math.cos(a), z = -Math.sin(a);
      const j = vertex(0.16 + 0.312 * x, y, 0.06 + 0.312 * z, true);
      vertex(0.16 + 0.354 * x, y, 0.06 + 0.354 * z, true);
      const k = start + 2 * ((i + 1) % 12);
      if (bottom) quad(j, k, k + 1, j + 1);
      else quad(j, j + 1, k + 1, k);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute("color", new T.Uint16BufferAttribute(rgb, 3, true));
  geo.setIndex(indices);
  return geo;
}

export function pianoVista(scene: T.Scene) {
  const root = new T.Mesh(
    silhouette(),
    new T.MeshStandardMaterial({
      flatShading: true,
      vertexColors: true,
      metalness: 0.27,
      roughness: 0.19,
    }),
  );
  root.name = "Concert silhouette";
  packPosition(root);
  root.position.x += piano.x;
  root.position.y += deckY;
  root.position.z += piano.z;
  fixLocal(root);
  scene.add(root);
  const centre = new T.Vector3(piano.x, deckY + 0.9, piano.z);
  const eye = new T.Vector3();
  let concert: T.Group | undefined;
  const margin = new T.Sphere(centre, 2.8);
  let inView = false;
  let read: (() => boolean) | undefined;
  let waiting = 0;
  return {
    caster: root,
    // A photo or flyover can approach independently of the player.
    // On foot, also anticipate the route or a sprint with the piano
    // behind the camera. Keep the lightweight case at the spawn point.
    nearby(walker?: Pick<Walker, "pose" | "velocity" | "waypoints">) {
      if (inView || !walker) return inView;
      const dx = walker.pose.x - piano.x,
        dz = walker.pose.z - piano.z;
      const r2 = dx * dx + dz * dz;
      if (r2 > 22 ** 2) return false;
      if (r2 <= 8.5 ** 2) return true;
      const goal = walker.waypoints.at(-1);
      if (goal && byPiano(goal)) return true;
      const x = dx + walker.velocity.x * 0.9,
        z = dz + walker.velocity.z * 0.9;
      return x * x + z * z <= 8.5 ** 2;
    },
    bind(full: T.Group, linked?: () => boolean) {
      read = linked;
      waiting = 0;
      root.visible = true;
      concert = full;
      full.traverse(fixLocal);
      full.visible = false;
    },
    cachePrograms(gpu: { readonly drained: boolean }) {
      if (!read) return false;
      if (gpu.drained && read()) read = undefined;
      return true;
    },
    view(camera: T.Camera, frustum: T.Frustum, height = Infinity) {
      // The flight and photography lenses can be nowhere near the walker.
      // Use projected size with hysteresis so zooming can recover the detail.
      eye.setFromMatrixPosition(camera.matrixWorld);
      // At 56 pixels per metre a white key spans 1.32 pixels. A small
      // walking buffer cannot resolve 88 keys across the plaza. Keep
      // the original angular limits for photos, the bench and high DPI.
      const range = T.MathUtils.clamp(height / 56, 8, 18);
      const reach =
        range * (concert?.visible ? 23 / 18 : 1) *
        0.5 * camera.projectionMatrix.elements[5];
      const distance = eye.distanceToSquared(centre);
      if (!concert) {
        inView =
          distance < (reach + 2.5) ** 2 && frustum.intersectsSphere(margin);
        return;
      }
      // Keep the complete silhouette until the play-ready meshes can
      // replace it together. Never gate a seat, photo or performance on
      // a fence. A busy or lost queue gets at most two turns per program.
      const show = distance < reach * reach;
      if (show && read && height !== Infinity && waiting++ < 6) return;
      if (show) read = undefined;
      concert.visible = show;
      root.visible = !show;
    },
  };
}
