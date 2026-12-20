import * as T from "three";
import { rigidSphere } from "./float-xyz";
import { foundryProbe } from "./foundry-light";
import {
  archiveSource,
  assemblyRadius,
  type ArchiveKit,
} from "./archive-loader";
import { disposeScene } from "./parts";
import type { StationSound } from "./sound";
import type { Entry } from "./zones";

// Compile against the final hall lighting before both worlds have to
// share a frame. The scratch group only borrows leaf references for
// traversal. Never reparent meshes or render a hidden second scene.
function preparePrograms(
  hall: T.Scene,
  camera: T.Camera,
  entering: () => boolean,
) {
  const pending: T.Mesh[] = [];
  const bounds = new Set<T.BufferGeometry>();
  const seen = new Set<T.Material>();
  const instances = new Set<T.Material>();
  const batch = new T.Group();
  const canvases: T.CanvasTexture[] = [];
  function collect(root: T.Object3D, primeMaps = false) {
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      // Material reuse does not imply geometry reuse. Warm local bounds
      // only, never the changing extents of an entire instance batch.
      if (
        !o.geometry.boundingSphere &&
        !(o instanceof T.InstancedMesh && o.boundingSphere)
      )
        bounds.add(o.geometry);
      const known = o instanceof T.InstancedMesh ? instances : seen;
      let fresh = false;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (known.has(m)) continue;
        fresh = true;
        known.add(m);
        if (
          primeMaps &&
          o.visible &&
          (m instanceof T.MeshBasicMaterial ||
            m instanceof T.MeshStandardMaterial) &&
          m.map instanceof T.CanvasTexture
        )
          canvases.push(m.map);
      }
      if (fresh) pending.push(o);
    });
  }
  function compile(renderer: T.WebGLRenderer) {
    // Three otherwise scans the entire hall on the first shared frame.
    // Let a large welded section take a slot of its own.
    let vertices = 0;
    for (const geometry of bounds) {
      if (!geometry.boundingSphere) {
        const count = geometry.attributes.position.count;
        if (vertices && vertices + count > 6144) break;
        rigidSphere(geometry);
        vertices += count;
      }
      bounds.delete(geometry);
    }
    // While walking past the well, leave these maps on the CPU. Once F
    // commits to the flight, prime one atlas or visible label per frame.
    // The moving book is painted later, after an article is selected.
    if (entering() && canvases.length) renderer.initTexture(canvases.pop()!);
    if (!pending.length) return;
    for (let i = 0; i < 4 && pending.length; i++)
      batch.children.push(pending.pop()!);
    const tone = renderer.toneMapping;
    try {
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.compile(batch, camera, hall);
    } finally {
      renderer.toneMapping = tone;
      batch.children.length = 0;
    }
  }
  return {
    collect,
    compile,
    get pending() {
      return (
        pending.length > 0 ||
        (entering() && canvases.length > 0) ||
        bounds.size > 0
      );
    },
  };
}
export function archivePlan(
  sound: StationSound,
  entries: () => Entry[],
  wake: () => void,
) {
  const hall = new T.Scene();
  const camera = new T.PerspectiveCamera(39, 1, 0.1, 200);
  let ready: ReturnType<ArchiveKit["archive"]> | undefined;
  let selection: number | undefined;
  const onEnter: ((index: number) => void)[] = [];
  function* build(kit: ArchiveKit) {
    ready = yield* kit.assembleArchive(
      hall,
      camera,
      sound,
      (i) => entries()[i],
      wake,
      () => entries().length,
      (load) => {
        if (selection !== undefined) load(selection);
        else onEnter.push(load);
      },
      programs.collect,
    );
    programs.collect(hall);
  }
  let work: ReturnType<typeof build> | undefined;
  let map: T.WebGLRenderTarget | undefined;
  const programs = preparePrograms(hall, camera, () => selection !== undefined);
  function light(renderer: T.WebGLRenderer) {
    if (map) return;
    const gen = new T.PMREMGenerator(renderer),
      probe = foundryProbe();
    try {
      map = gen.fromEquirectangular(probe);
    } finally {
      probe.dispose();
      gen.dispose();
    }
    hall.environment = map.texture;
    hall.environmentIntensity = 1.05;
    hall.add(new T.HemisphereLight(0xfff7ef, 0x8597ac, 0.55));
  }
  function warm(renderer: T.WebGLRenderer) {
    if (!map) {
      light(renderer);
      return false;
    }
    programs.compile(renderer);
    return !!ready && !programs.pending;
  }
  return {
    hall,
    camera,
    light,
    warm,
    get warmed() {
      return !!ready && !programs.pending;
    },
    get ready() {
      return ready;
    },
    advance(kit: ArchiveKit) {
      // A prepared plan can be taken straight from idle. Keep texture
      // loading and address canvases off the input handler in that case.
      if (selection !== undefined && onEnter.length) {
        for (const load of onEnter) load(selection);
        onEnter.length = 0;
      }
      work ??= build(kit);
      return work.next().done;
    },
    enter(index: number) {
      selection = index;
    },
    dispose() {
      onEnter.length = 0;
      work?.return();
      disposeScene(hall);
      map?.dispose();
    },
  };
}
type Defer = (run: (spare: boolean) => void) => () => void;
const atRest: Defer = (run) => {
  const id = requestIdleCallback((slot) => {
    // Give input priority. The next ambient paint can offer another
    // slot, with no timer forcing a job into a busy frame.
    run(slot.timeRemaining() >= 12);
  });
  return () => cancelIdleCallback(id);
};

export function archiveStandby(
  sound: StationSound,
  entries: () => Entry[],
  wake: () => void,
  idle: () => boolean,
  source: Pick<typeof archiveSource, "current"> = archiveSource,
  defer: Defer = atRest,
  renderer?: T.WebGLRenderer,
) {
  let plan: ReturnType<typeof archivePlan> | undefined;
  let pending: (() => void) | undefined;
  let visited = false;
  let generation = 0;
  function cancel() {
    if (!pending) return;
    generation++;
    pending();
    pending = undefined;
  }
  function release() {
    cancel();
    plan?.dispose();
    plan = undefined;
    visited = false;
  }
  function queue(kit: ArchiveKit) {
    const ticket = generation;
    pending = defer((spare) => {
      if (ticket !== generation) return;
      pending = undefined;
      if (!spare || !idle()) return;
      try {
        plan ??= archivePlan(sound, entries, wake);
        if (!plan.ready) {
          if (!plan.advance(kit) || renderer) queue(kit);
        } else if (renderer && !plan.warm(renderer)) queue(kit);
      } catch {
        // Never hand a closed generator to F. Retry only on entry or a new visit.
        release();
        visited = true;
      }
    });
  }
  return {
    approach(
      point: { x: number; z: number },
      resting: boolean,
      island: boolean,
    ) {
      const r2 = point.x * point.x + point.z * point.z;
      // Evict before the island streams start. A small dead band avoids
      // discarding a partially built hall on a single step backwards.
      if (island || r2 >= 7.6 ** 2) return release();
      if (!resting || r2 > assemblyRadius ** 2) return cancel();
      if (
        visited ||
        pending ||
        (plan?.ready && (!renderer || plan.warmed)) ||
        !source.current
      )
        return;
      queue(source.current);
    },
    take() {
      cancel();
      visited = true;
      const next = plan;
      plan = undefined;
      return next;
    },
    dispose: release,
  };
}
