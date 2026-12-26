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

// Borrow only visible leaves and active index groups, never the lights
// attached to a mesh. Detached rooms don't have world coordinates yet.
function visibleBatch(
  root: T.Object3D,
  camera: T.Camera,
  frustum?: T.Frustum,
) {
  const batch = new T.Group();
  root.traverseVisible((mesh) => {
    if (
      !(
        mesh instanceof T.Mesh ||
        mesh instanceof T.Points ||
        mesh instanceof T.Line
      ) ||
      mesh.children.length ||
      !mesh.layers.test(camera.layers) ||
      !mesh.geometry.drawRange.count ||
      (mesh instanceof T.InstancedMesh && !mesh.count) ||
      (frustum && mesh.frustumCulled && !frustum.intersectsObject(mesh))
    )
      return;

    const slots = mesh.material;
    if (!Array.isArray(slots)) {
      if (slots.visible) batch.children.push(mesh);
      return;
    }
    // An empty group list on a material array means nothing is drawn.
    // A vertical view may show only the sails, without the adjacent hull.
    const { groups, drawRange }: T.BufferGeometry = mesh.geometry;
    const active = slots.filter(
      (slot, index) =>
        slot.visible &&
        groups.some(
          (g) =>
            g.materialIndex === index &&
            g.count > 0 &&
            g.start < drawRange.start + drawRange.count &&
            g.start + g.count > drawRange.start,
        ),
    );
    if (!active.length) return;
    // Keep instancing and vertex layout intact. A temporary view also
    // avoids swapping the live material array during shader callbacks.
    batch.children.push(
      active.length === slots.length
        ? mesh
        : Object.assign(Object.create(mesh), { material: active }),
    );
  });
  return batch;
}

// Queue the room's links with the actual outdoor lights while the
// visitor is on the bridge. Let a normal outdoor fence cover the links.
// Canvas uploads between draws can stall all the opaque work ahead of
// them. Spread the atlas and visible pages over separate, drained frames.
export function primePavilion(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  room: T.Group,
) {
  if (!renderer.compile || renderer.getContext().isContextLost()) return;
  const prints: T.CanvasTexture[] = [];
  const batch = visibleBatch(room, camera);
  const read = linkBatch(renderer, scene, camera, batch, prints);
  if (!prints.length) return read ? { read } : undefined;

  let next = 0;
  return {
    read,
    upload() {
      if (renderer.getContext().isContextLost()) return true;
      renderer.initTexture(prints[next++]);
      return next === prints.length;
    },
  };
}

// When the camera is pressed against the well, the first frame can be
// almost vertical. As the boom extends, the whole far shore becomes
// visible in two or three frames. Link its permanent, already-built
// meshes as a batch before Three starts drawing the bridge. A zero
// instance count or empty index groups here are temporary culling state.
export function primeHorizon(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  leaves: T.Object3D[],
) {
  if (!renderer.compile || renderer.getContext().isContextLost()) return;
  const batch = new T.Group();
  for (const mesh of leaves) {
    if (
      mesh instanceof T.Mesh &&
      !mesh.children.length &&
      mesh.layers.test(camera.layers)
    )
      batch.children.push(mesh);
  }
  return linkBatch(renderer, scene, camera, batch);
}

function linkBatch(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  batch: T.Group,
  prints?: T.CanvasTexture[],
) {
  if (!batch.children.length) return;
  const programs = renderer.info.programs;
  const first = programs?.length;
  const materials = renderer.compile(batch, camera, scene);
  // A room can reuse all the current shaders and still have new images.
  // Use exactly the material slots selected by visibleBatch. The blank
  // verso and any inactive covers stay on the CPU until they are needed.
  if (prints) {
    for (const material of materials) {
      const map = "map" in material && material.map;
      if (map instanceof T.CanvasTexture && map.version && !prints.includes(map))
        prints.push(map);
    }
  }
  if (!programs || first === undefined || first === programs.length) return;
  const parallel = "KHR_parallel_shader_compile";
  const extension = renderer.extensions.has(parallel)
    ? renderer.extensions.get(parallel)
    : null;
  const gl = renderer.getContext();
  // Three appends new links to the list. Snapshot the references because
  // disposing any material can move the last program into its place.
  const links = programs.slice(first);
  let index = 0;
  return () => {
    const link = links[index];
    if (gl.isContextLost() || !programs.includes(link)) return true;
    if (extension) {
      if (!gl.getProgramParameter(link.program, extension.COMPLETION_STATUS_KHR))
        return false;
    }
    // The outdoor queue is clear. Let Three cache just one ready link's
    // uniforms and attributes before the next frame starts submitting.
    link.getUniforms();
    return ++index === links.length;
  };
}

// A first shader lookup or a large canvas upload between opaque draws
// can force the browser to wait for all the draws ahead of it. Queue
// links together, upload ready images once, then let Three cache the
// uniforms before submitting the scene. No extra scene or render pass.
export function primeFirstView(scene: T.Scene, camera: T.Camera) {
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (...args) {
    before.apply(this, args);
    const [renderer, , lens] = args;
    if (lens !== camera || renderer.getRenderTarget()) return;
    scene.onBeforeRender = before;
    if (renderer.getContext().isContextLost()) return;
    const frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const batch = visibleBatch(scene, camera, frustum);
    if (!batch.children.length) return;
    const materials = renderer.compile(batch, camera, scene);
    const maps = new Set<T.Texture>();
    function include(value: unknown) {
      if (
        !(value instanceof T.Texture) ||
        !value.version ||
        value.isRenderTargetTexture
      )
        return;
      const image = value.image;
      if (
        image instanceof HTMLCanvasElement ||
        (image instanceof HTMLImageElement &&
          image.complete &&
          image.naturalWidth)
      )
        maps.add(value);
    }
    for (const material of materials) {
      if ("map" in material) include(material.map);
      if (material instanceof T.ShaderMaterial)
        for (const uniform of Object.values(material.uniforms))
          include(uniform.value);
    }
    for (const map of maps) renderer.initTexture(map);
    // Include the floor programs linked by primeLand before this pass.
    renderer.info.programs?.forEach((program) => program.getUniforms());
  };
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
