import * as T from "three";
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
function* preparePrograms(
  hall: T.Scene,
  camera: T.Camera,
  renderer: T.WebGLRenderer,
) {
  const pending: T.Mesh[] = [];
  const seen = new Set<T.Material>();
  hall.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    let fresh = false;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!seen.has(m)) fresh = true;
      seen.add(m);
    }
    if (fresh) pending.push(o);
  });
  const batch = new T.Group();
  while (pending.length) {
    batch.children.length = 0;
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
    yield;
  }
}

export function archivePlan(
  sound: StationSound,
  entries: () => Entry[],
  wake: () => void,
) {
  const hall = new T.Scene();
  const camera = new T.PerspectiveCamera(39, 1, 0.1, 200);
  let ready: ReturnType<ArchiveKit["archive"]> | undefined;
  let entered = false;
  let panorama: (() => void) | undefined;
  function* build(kit: ArchiveKit) {
    ready = yield* kit.assembleArchive(
      hall,
      camera,
      sound,
      (i) => entries()[i],
      wake,
      () => entries().length,
      (load) => {
        if (entered) load();
        else panorama = load;
      },
    );
  }
  let work: ReturnType<typeof build> | undefined;
  let map: T.WebGLRenderTarget | undefined;
  let programs: ReturnType<typeof preparePrograms> | undefined;
  let warmed = false;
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
    if (warmed) return true;
    if (!map) {
      light(renderer);
      return false;
    }
    if (!ready) return false;
    programs ??= preparePrograms(hall, camera, renderer);
    warmed = !!programs.next().done;
    return warmed;
  }
  return {
    hall,
    camera,
    light,
    warm,
    get warmed() {
      return warmed;
    },
    get ready() {
      return ready;
    },
    advance(kit: ArchiveKit) {
      work ??= build(kit);
      return work.next().done;
    },
    enter() {
      entered = true;
      panorama?.();
      panorama = undefined;
    },
    dispose() {
      panorama = undefined;
      work?.return();
      programs?.return();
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
