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
    function submit(bits: number) {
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
    return { mesh, submit };
  }
  const far = batch(false);
  const silhouette = far.mesh.geometry;
  let aerial: T.BufferGeometry | undefined;
  let near: ReturnType<typeof batch> | undefined;
  let close = 0;
  function view(
    frustum: T.Frustum | null,
    at: Position,
    local: boolean,
    ready: boolean,
  ) {
    let lo = 0,
      hi = 0,
      within = 0;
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
        if (ready && (within & bit) !== 0) hi |= bit;
        else lo |= bit;
      }
    }
    close = within;
    far.submit(lo);
    near?.submit(hi);
  }
  return {
    view,
    // All three lenses share the same matrices and draw calls. Keep the
    // lightweight silhouettes available for shadows and immediate return.
    prepareFlight() {
      aerial = forestTree(bridge.site.id, variant, "aerial");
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
  let revision = 0;
  let lastX = NaN,
    lastZ = NaN,
    lastRegion = -1;
  const matrix = new T.Matrix4(),
    frustum = new T.Frustum();
  let ready = false;
  let current = -1,
    kit: Wildlife | undefined,
    pending = false,
    retryAfter = 0;
  let sunlight: MeadowSun | undefined;
  let inhabitants: import("./wildlife").Household | undefined;
  let decor: import("./woodland-decor").WoodlandDecor | undefined;
  function release() {
    job.clear();
    if (current >= 0) {
      for (const stand of groups[current].stands) stand.release();
      // Even a same-frame return to the same camera needs its far trees
      // restored until the new set of prototypes is ready.
      lastX = NaN;
    }
    current = -1;
    ready = false;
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
    const index = current,
      { bridge } = woods[index];
    job.build(module.woodlandDecor(bridge, wind, maps?.crosswind), (detail) => {
      decor = detail;
      lastX = NaN;
      scene.add(decor.mesh);
      wake();
      job.build(module.assemblePets(bridge, index, sunlight), (pets) => {
        inhabitants = pets;
        pets.advance(bridge.site, 0, true);
        scene.add(pets.root);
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
    view(camera: T.Camera, at: T.Vector3, touch?: Petting) {
      sight(camera, at);
      // Ambient animation and a breathing avatar leave the frustum and
      // the horizontal detail radii unchanged. Still refresh the fade above.
      matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      if (
        current === lastRegion &&
        at.x === lastX &&
        at.z === lastZ &&
        matrix.equals(lastMatrix)
      ) {
        // The animals can cross the edge of a stationary lens.
        inhabitants?.view(frustum, touch);
        return frustum;
      }
      revision++;
      lastMatrix.copy(matrix);
      lastX = at.x;
      lastZ = at.z;
      lastRegion = current;
      frustum.setFromProjectionMatrix(matrix);
      decor?.view(frustum);
      inhabitants?.view(frustum, touch);
      for (let i = 0; i < groups.length; i++) {
        const { bounds, stands } = groups[i];
        // Keep updating distance hysteresis on the occupied island, even
        // when looking out to sea. Clear stale far instances on a turn.
        const local = current === i;
        const lens = local || frustum.intersectsSphere(bounds) ? frustum : null;
        for (const stand of stands)
          stand.view(lens, at, local, ready && !airborne);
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
          (radius + (current === i ? 18 : 13)) ** 2,
      );
      if (index !== current) {
        release();
        current = index;
        if (index >= 0)
          job.build(treetops(index), () => {
            ready = true;
            lastX = NaN;
            if (kit) prepare(kit);
            wake();
          });
      }
      if (index === -1) return;
      if (!reduce) wind.value += dt;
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
      inhabitants?.advance(at, dt, reduce, greet);
    },
  };
}
