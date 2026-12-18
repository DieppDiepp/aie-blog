import * as T from "three";
import {
  archiveSource,
  assemblyRadius,
  type ArchiveKit,
} from "./archive-loader";
import { disposeScene } from "./parts";
import type { StationSound } from "./sound";
import type { Entry } from "./zones";

// An unlit, detached hall has no WebGL resources. The first frame after
// F adds its own light probe and chooses the current book and lens.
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
  return {
    hall,
    camera,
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
      disposeScene(hall);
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
        if (!plan.advance(kit)) queue(kit);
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
      if (visited || pending || plan?.ready || !source.current) return;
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
