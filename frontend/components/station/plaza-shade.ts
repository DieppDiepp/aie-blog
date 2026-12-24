import * as T from "three";
import type { Scenery } from "./scenery";
import { bakeOcclusion, type Surface } from "./occlusion";

// Ask the driver for the expensive deck and masonry programs while the
// worker paints. Use the final light rig and both material slots on the
// split court. The temporary group only borrows leaves for traversal.
export function primeLand(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  land: T.Group,
) {
  const batch = new T.Group();
  const opaque = (m: T.Material) =>
    m instanceof T.MeshStandardMaterial &&
    m.visible &&
    !m.transparent &&
    !m.userData.deferUntilVisible;
  for (const mesh of land.children) {
    if (
      !(mesh instanceof T.Mesh) ||
      !mesh.visible ||
      !mesh.layers.test(camera.layers) ||
      mesh.children.length
    )
      continue;
    const paint = mesh.material;
    const slots = Array.isArray(paint) ? paint : [paint];
    if (slots.length && slots.every(opaque)) batch.children.push(mesh);
  }
  if (!batch.children.length) return;
  // compile queues program links without a draw, texture upload or poll.
  // The next frame may be parked until the last worker message.
  renderer.compile(batch, camera, scene);
  renderer.getContext().flush();
}

// Called immediately after the compact bake. Each finish has a contiguous
// float position buffer and, on the lit surfaces, packed signed normals.
export function shadeStructure(
  land: T.Group,
  exclude: T.Material[],
  finish?: (mat: T.MeshStandardMaterial, source: T.Material) => void,
  submit?: Scenery["shade"],
) {
  const surfaces: Surface[] = [];
  const receivers: T.BufferGeometry[] = [];
  for (const mesh of land.children) {
    if (
      !(mesh instanceof T.Mesh) ||
      !(mesh.material instanceof T.MeshStandardMaterial) ||
      mesh.material.transparent ||
      mesh.material.map
    )
      continue;
    const geo: T.BufferGeometry = mesh.geometry;
    const { position, normal, color } = geo.attributes;
    const surface: Surface = {
      position: position.array as Float32Array,
      index: geo.index?.array as Surface["index"],
    };
    surfaces.push(surface);
    if (exclude.includes(mesh.material) || color || !normal) continue;
    surface.normal = normal.array as Surface["normal"];
    receivers.push(geo);
    // The moving train also uses the palette, with no per-vertex tint.
    const original = mesh.material;
    mesh.material = original.clone();
    finish?.(mesh.material, original);
    mesh.material.vertexColors = true;
  }
  let ready = false;
  let compact: (() => void) | undefined;
  function install(result?: Uint8Array[]) {
    if (ready) return;
    const valid =
      Array.isArray(result) &&
      result.length === receivers.length &&
      receivers.every(
        (g, i) =>
          result[i] instanceof Uint8Array &&
          result[i].length === 3 * g.attributes.position.count,
      );
    const colors = valid ? result : bakeOcclusion(surfaces);
    receivers.forEach((geo, i) =>
      geo.setAttribute("color", new T.BufferAttribute(colors[i], 3, true)),
    );
    // Drop the uncompressed geometry as soon as the last fallback ends.
    surfaces.length = receivers.length = 0;
    ready = true;
    compact?.();
    compact = undefined;
  }
  if (!submit?.(surfaces, install)) install();
  // Retain the original vertex order until its baked tints have arrived.
  return (done: () => void) => {
    if (ready) done();
    else compact = done;
  };
}
