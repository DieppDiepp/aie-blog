import * as T from "three";
import { instanceUpdates } from "./instance-updates";
import { preparation, schedule, type Schedule } from "./idle";
import { deckY } from "./deck-bounds";
import { woods } from "./woodland";
import { branchLight, type GroveMaps } from "./branch-light";
import { forestTree, treeProfile } from "./forest-art";
import { gardenSight } from "./island-gardens";
import { terrainHeight } from "./terrain";
import { disposeScene } from "./parts";
import type { Position } from "./movement";
import type { MeadowSun } from "./pet-shadows";
import type { Petting } from "./pet-models";

type Habitat = (typeof woods)[number];
type Wildlife = typeof import("./wildlife");

// Project each nearby root once for the entire tree. The footprint
// includes the bark and a widening corridor for the traveller's shoulders.
// Keep 8 cm of hysteresis at the outer edge when the camera settles.
export function blocksTraveller(
  eye: T.Vector3,
  arm: T.Vector3,
  tree: { x: number; y: number; z: number; scale: number },
  screened: boolean,
) {
  const span2 = arm.x * arm.x + arm.z * arm.z;
  if (span2 < 0.04 || span2 > 144) return false;
  const dx = eye.x - tree.x,
    dz = eye.z - tree.z;
  const t = Math.max(0, (dx * arm.x + dz * arm.z) / span2);
  if (t >= 1) return false;
  const h = eye.y - tree.y - t * arm.y;
  if (h < 0 || h > 7.2 * tree.scale) return false;
  const r = 0.29 + 0.36 * tree.scale + 0.15 * t + (screened ? 0.08 : 0);
  return (dx - t * arm.x) ** 2 + (dz - t * arm.z) ** 2 < r * r;
}

type SightLine = { eye: T.Vector3; arm: T.Vector3; dt: number };

function canopy(
  scene: T.Scene,
  { bridge, trees }: Habitat,
  variant: number,
  paint: T.MeshLambertMaterial,
  island: T.Sphere,
) {
  const centerPoint = new T.Vector3();
  const stand = trees
    .filter((t) => t.variant === variant)
    .map(({ x, z, angle, scale }) => {
      const y = deckY + terrainHeight(x, z);
      const center = y + 5.1 * scale;
      island.radius = Math.max(
        island.radius,
        island.center.distanceTo(centerPoint.set(x, center, z)) + 6.95 * scale,
      );
      return {
        x,
        z,
        y,
        cover: 0,
        center,
        scale,
        matrix: new T.Matrix4()
          .makeRotationY(angle)
          .scale(new T.Vector3(scale, scale, scale))
          .setPosition(x, y, z),
      };
    });
  // Project the same four horizontal disks once per lens plane for
  // the entire stand. Rotation about the trunk cannot change a disk's
  // support. Offsets are relative to the original 6.95 m culling sphere.
  const { lower, upper, radius, height, tip } = treeProfile(
    bridge.site.id,
    variant,
  );
  const extent = new Float64Array(6);
  function project(planes: T.Plane[]) {
    for (let i = 0; i < 6; i++) {
      const { x, y, z } = planes[i].normal;
      const horizontal = Math.sqrt(x * x + z * z);
      const band = y > 0 ? upper : lower;
      const end =
        y > 0 ? tip * horizontal + height * y : 1.9 * horizontal - 0.65 * y;
      extent[i] = Math.min(
        6.95,
        Math.max(end, radius * horizontal + band * y) - 5.1 * y,
      );
    }
  }
  function batch(close: boolean) {
    const mesh = new T.InstancedMesh(
      forestTree(bridge.site.id, variant, close),
      paint,
      stand.length,
    );
    mesh.name = (close ? "Canopy " : "Treeline ") + bridge.site.id;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 10;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    mesh.count = 0;
    // A turn often changes only one of 26 trees. Keep survivors in
    // their slots and fill holes with newcomers or the last survivor.
    const slots = new Uint8Array(stand.length).fill(255);
    const update = instanceUpdates(mesh.instanceMatrix);
    let visible = 0;
    function assign(bits: number) {
      if (visible === bits) return;
      let added = bits & ~visible;
      visible = bits;
      mesh.visible = !!bits;
      if (!bits) {
        mesh.count = 0;
        return;
      }
      let first = stand.length,
        last = -1;
      for (let i = 0; i < mesh.count || added; i++) {
        if (i < mesh.count && bits & (1 << slots[i])) continue;
        let tree: number;
        if (added) {
          tree = 31 - Math.clz32(added & -added);
          added &= added - 1;
          if (i === mesh.count) mesh.count++;
        } else {
          do {
            mesh.count--;
          } while (mesh.count > i && !(bits & (1 << slots[mesh.count])));
          if (mesh.count === i) break;
          tree = slots[mesh.count];
        }
        if (slots[i] === tree) continue;
        slots[i] = tree;
        mesh.setMatrixAt(i, stand[tree].matrix);
        first = Math.min(first, i);
        last = i;
      }
      update(first, last);
    }
    // One normalized byte per slot. A tree keeps its fade across slot
    // compaction and near/far swaps. Never modify its transform or shadow.
    const fade = new T.InstancedBufferAttribute(
      new Uint8Array(stand.length),
      1,
      true,
    );
    fade.setUsage(T.DynamicDrawUsage);
    mesh.geometry.setAttribute("trunkFade", fade);
    function submit(bits: number, changed: number) {
      if (visible === bits && !(changed & bits)) return;
      assign(bits);
      let dirty = false;
      for (let i = 0; i < mesh.count; i++) {
        const value = Math.round(stand[slots[i]].cover * 255);
        if (fade.array[i] !== value) {
          fade.array[i] = value;
          dirty = true;
        }
      }
      if (dirty) fade.needsUpdate = true;
    }
    return { mesh, submit };
  }
  const far = batch(false);
  const silhouette = far.mesh.geometry;
  let aerial: T.BufferGeometry | undefined;
  let near: ReturnType<typeof batch> | undefined;
  // Each bit identifies the same tree in all three detail levels.
  // Keep the frustum result separate from the transient camera cutaway.
  // Finish only the pending stems on a still frame, then stop all uploads.
  let lo = 0, hi = 0, close = 0;
  let blocked = 0, hidden = 0, changing = 0;
  function settle(dt: number) {
    const changed = changing;
    for (let bits = changed; bits; bits &= bits - 1) {
      const bit = bits & -bits;
      const tree = stand[31 - Math.clz32(bit)];
      tree.cover = blocked & bit
        ? Math.min(1, tree.cover + dt / 0.09)
        : Math.max(0, tree.cover - dt / 0.15);
      if (tree.cover === 1) hidden |= bit;
      else hidden &= ~bit;
      if (tree.cover === 1 || tree.cover === 0) changing &= ~bit;
    }
    far.submit(lo & ~hidden, changed);
    near?.submit(hi & ~hidden, changed);
  }
  function view(
    frustum: T.Frustum | null,
    at: Position,
    local: boolean,
    ready: boolean,
    line: SightLine | null,
  ) {
    lo = hi = 0;
    let within = 0, next = 0;
    if (frustum) {
      const planes = frustum.planes;
      project(planes);
      trees: for (let i = 0; i < stand.length; i++) {
        const tree = stand[i],
          bit = 1 << i;
        if (
          local &&
          (tree.x - at.x) ** 2 + (tree.z - at.z) ** 2 <
            (close & bit ? 22 : 17) ** 2
        )
          within |= bit;
        for (let k = 0; k < 6; k++) {
          const { normal, constant } = planes[k];
          if (
            normal.x * tree.x +
              normal.y * tree.center +
              normal.z * tree.z +
              constant <
            -extent[k] * tree.scale
          )
            continue trees;
        }
        if (
          line &&
          (within & bit) &&
          blocksTraveller(line.eye, line.arm, tree, !!(blocked & bit))
        )
          next |= bit;
        if (ready && (within & bit) !== 0) hi |= bit;
        else lo |= bit;
      }
    }
    close = within;
    changing |= next ^ blocked;
    blocked = next;
    settle(line?.dt ?? 1);
  }
  return {
    silhouette: far.mesh,
    view,
    resume(dt: number) {
      if (changing) settle(dt);
    },
    // All three lenses share the same matrices and draw calls. Keep the
    // lightweight silhouettes available for shadows and immediate return.
    prepareFlight() {
      aerial = forestTree(bridge.site.id, variant, "aerial");
      aerial.setAttribute(
        "trunkFade",
        new T.InstancedBufferAttribute(new Uint8Array(stand.length), 1, true),
      );
    },
    fly() {
      if (aerial) far.mesh.geometry = aerial;
    },
    land() {
      far.mesh.geometry = silhouette;
      aerial?.dispose();
      aerial = undefined;
    },
    // The walking lens owns far.count and its visible prefix. Shadows
    // borrow only the geometry and always use the full stationary stand.
    caster(material: T.ShaderMaterial) {
      const proxy = new T.InstancedMesh(silhouette, material, stand.length);
      for (let i = 0; i < stand.length; i++)
        proxy.setMatrixAt(i, stand[i].matrix);
      proxy.frustumCulled = false;
      return proxy;
    },
    prepare() {
      near = batch(true);
    },
    release() {
      if (!near) return;
      near.mesh.removeFromParent();
      near.mesh.geometry.dispose();
      near.mesh.dispose();
      near = undefined;
    },
  };
}

export function forest(
  scene: T.Scene,
  wake: () => void,
  defer: Schedule = schedule,
  maps?: GroveMaps,
  prime?: (leaves: T.Object3D[]) => (() => boolean) | undefined,
) {
  const job = preparation(defer);
  const paint = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const sight = gardenSight(paint),
    wind = new T.Uniform(0);
  if (maps) branchLight(paint, maps, wind);
  const groups = woods.map((h) => {
    const { x, z } = h.bridge.site;
    // Anchor each broad test at canopy height. Every tree contributes
    // its full culling sphere including the crown above a hill.
    const bounds = new T.Sphere(new T.Vector3(x, 7, z), 0);
    const stands = [0, 1, 2].map((v) => canopy(scene, h, v, paint, bounds));
    return { bounds, stands };
  });
  // Camera flights must not move the wildlife streaming origin or cancel
  // a walking build. Swap the whole forest once, including on a still shot.
  const flightJob = preparation(defer);
  let flying = false;
  let airborne = false;
  function* prepareFlight() {
    for (const group of groups)
      for (const stand of group.stands) {
        stand.prepareFlight();
        yield;
      }
  }
  function land() {
    if (!flying) return;
    flightJob.clear();
    for (const group of groups) for (const stand of group.stands) stand.land();
    flying = airborne = false;
    lastX = NaN;
  }
  const lastMatrix = new T.Matrix4();
  const line: SightLine = { eye: new T.Vector3(), arm: new T.Vector3(), dt: 1 };
  let step = 0;
  let revision = 0;
  let lastX = NaN,
    lastY = NaN,
    lastZ = NaN,
    lastRegion = -1;
  const matrix = new T.Matrix4(),
    frustum = new T.Frustum();
  // Only the bridge has a lead-in. A teleport directly to the island
  // attaches each finished batch immediately, without an extra fence.
  const reveal = 14.35;
  const approach = prime ? 17 : reveal;
  let ready = false;
  let prepared = -1;
  let linked = false;
  let read: (() => boolean) | undefined;
  let current = -1,
    kit: Wildlife | undefined,
    pending = false,
    retryAfter = 0;
  let sunlight: MeadowSun | undefined;
  let inhabitants: import("./wildlife").Household | undefined;
  let decor: import("./woodland-decor").WoodlandDecor | undefined;
  function release() {
    job.clear();
    if (prepared >= 0) {
      for (const stand of groups[prepared].stands) stand.release();
      // Even a same-frame return to the same camera needs its far trees
      // restored until the new set of prototypes is ready.
      lastX = NaN;
    }
    prepared = current = -1;
    linked = ready = false;
    read = undefined;
    if (decor) {
      decor.mesh.removeFromParent();
      disposeScene(decor.mesh);
      decor = undefined;
    }
    if (inhabitants) {
      inhabitants.root.removeFromParent();
      disposeScene(inhabitants.root);
      inhabitants = undefined;
    }
  }
  // Build the three prototypes on the bridge, outside the camera callback.
  // Keep every instance on its distant mesh until all variants can swap
  // together. The same idle queue then handles the optional wildlife kit.
  function* treetops(index: number) {
    for (const [i, stand] of groups[index].stands.entries()) {
      if (i) yield;
      stand.prepare();
    }
  }
  function prepare(module: Wildlife) {
    if (!ready) return;
    const index = prepared,
      { bridge } = woods[index];
    job.build(module.woodlandDecor(bridge, wind, maps?.crosswind), (detail) => {
      decor = detail;
      lastX = NaN;
      if (current >= 0) scene.add(decor.mesh);
      wake();
      job.build(module.assemblePets(bridge, index, sunlight), (pets) => {
        inhabitants = pets;
        pets.advance(bridge.site, 0, true);
        if (current >= 0) scene.add(pets.root);
        wake();
      });
    });
  }
  return {
    dispose() {
      land();
      release();
    },
    land,
    fly(dt: number, reduce: boolean) {
      if (!reduce) wind.value += dt;
      if (flying) return;
      flying = true;
      lastX = NaN; // Even the first still panorama restores any hidden trees.
      flightJob.build(prepareFlight(), () => {
        for (const group of groups)
          for (const stand of group.stands) stand.fly();
        airborne = true;
        lastX = NaN;
        wake();
      });
    },
    wind,
    light(sun: MeadowSun) {
      sunlight = sun;
    },
    // All distant stands share one finish and the same instance layout.
    treeline: groups[0].stands[0].silhouette,
    get revision() {
      return revision;
    },
    cast(material: T.ShaderMaterial) {
      return groups.flatMap(({ stands }) =>
        stands.map((stand) => stand.caster(material)),
      );
    },
    get local() {
      return current;
    },
    // Borrow only the finished prop, animal and contact meshes. Link
    // them outside the scene and let each drained frame resolve one
    // program. Never hold up a visible batch waiting for a driver.
    cachePrograms(gpu: { readonly hasFrame: boolean; readonly drained: boolean }) {
      if (!prime || current >= 0 || !inhabitants || !decor || !gpu.hasFrame)
        return false;
      if (!linked) {
        linked = true;
        read = prime([decor.mesh, ...inhabitants.root.children]);
        return true;
      }
      if (!read) return false;
      if (gpu.drained && read()) read = undefined;
      return true;
    },
    view(camera: T.Camera, at: T.Vector3, touch?: Petting) {
      sight(camera, at);
      const dt = step;
      step = 0; // Consume each walking tick at most once across render passes.
      // Away from the islands only horizontal movement affects the tree
      // batches. Nearby, a jump can also take the sight line above a stem.
      matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      if (
        current === lastRegion &&
        at.x === lastX &&
        (current < 0 || at.y === lastY) &&
        at.z === lastZ &&
        matrix.equals(lastMatrix)
      ) {
        if (current >= 0 && dt > 0)
          for (const stand of groups[current].stands) stand.resume(dt);
        // The animals can cross the edge of a stationary lens.
        if (current >= 0) inhabitants?.view(frustum, touch);
        return frustum;
      }
      revision++;
      lastMatrix.copy(matrix);
      lastX = at.x;
      lastY = at.y;
      lastZ = at.z;
      const sameIsland = current === lastRegion;
      lastRegion = current;
      const { eye, arm } = line;
      // An island change or a photo cut without a walking tick is instant.
      line.dt = sameIsland && dt > 0 ? dt : 1;
      eye.setFromMatrixPosition(camera.matrixWorld);
      arm.subVectors(eye, at);
      const m = camera.matrixWorld.elements;
      const depth = m[8] * arm.x + m[9] * arm.y + m[10] * arm.z;
      const walking = !flying && depth > 0.1 && depth < 12;
      frustum.setFromProjectionMatrix(matrix);
      if (current >= 0) {
        decor?.view(frustum);
        inhabitants?.view(frustum, touch);
      }
      for (let i = 0; i < groups.length; i++) {
        const { bounds, stands } = groups[i];
        // Keep updating distance hysteresis on the occupied island, even
        // when looking out to sea. Clear stale far instances on a turn.
        const local = current === i;
        const lens = local || frustum.intersectsSphere(bounds) ? frustum : null;
        for (const stand of stands)
          stand.view(
            lens,
            at,
            local,
            ready && !airborne,
            local && walking ? line : null,
          );
      }
      return frustum;
    },
    get welcome() {
      return inhabitants?.welcome ?? 0;
    },
    advance(at: Position, dt: number, reduce: boolean, greet?: number) {
      const index = woods.findIndex(
        ({ bridge: { site, radius } }, i) =>
          (site.x - at.x) ** 2 + (site.z - at.z) ** 2 <
          (radius + (prepared === i ? 18 : approach)) ** 2,
      );
      if (index !== prepared) {
        release();
        prepared = index;
        if (index >= 0)
          job.build(treetops(index), () => {
            ready = true;
            lastX = NaN;
            if (kit) prepare(kit);
            wake();
          });
      }
      if (index === -1) return;
      // Show the verge just before the next band of near trees enters
      // the lens. A turn during preparation still costs no animal poses
      // or extra meadow draws. Keep the wider 18 m exit for U-turns.
      if (current < 0) {
        const { site, radius } = woods[index].bridge;
        const distance2 = (site.x - at.x) ** 2 + (site.z - at.z) ** 2;
        if (distance2 < (radius + reveal) ** 2) {
          current = index;
          read = undefined;
          if (decor) scene.add(decor.mesh);
          if (inhabitants) scene.add(inhabitants.root);
        }
      }
      if (current >= 0) {
        step = reduce || dt <= 0 ? 1 : dt;
        if (!reduce) wind.value += dt;
      }
      if (!kit) {
        if (!pending && Date.now() >= retryAfter) {
          pending = true;
          import("./wildlife")
            .then(
              (module) => {
                kit = module;
                prepare(module);
              },
              () => {
                retryAfter = Date.now() + 10000;
              },
            )
            .finally(() => {
              pending = false;
            });
        }
        return;
      }
      if (current >= 0) inhabitants?.advance(at, dt, reduce, greet);
    },
  };
}
