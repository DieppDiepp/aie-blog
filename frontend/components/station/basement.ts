import * as T from "three";
import { archiveSource, type ArchiveKit } from "./archive-loader";
import { browseFrame } from "./rack-picker";
import { foundryProbe } from "./foundry-light";
import { disposeScene } from "./parts";
import { machineDepth, shaftFlight } from "./shaft-flight";
import type { Entry } from "./zones";
import type { StationSound } from "./sound";

// The collector lives directly beneath the plaza. Keep two lighting rigs
// and draw them through the same lens and depth buffer inside the shaft.
export function basement(
  renderer: T.WebGLRenderer,
  plaza: T.Scene,
  surface: T.PerspectiveCamera,
  sound: StationSound,
  entries: () => Entry[],
  wake: () => void,
  selection: number,
  source = archiveSource,
) {
  const hall = new T.Scene();
  const camera = new T.PerspectiveCamera(39, surface.aspect, 0.1, 200);
  const lens = surface.clone(),
    lower = camera.clone();
  let map: T.WebGLRenderTarget | undefined;
  let machine: ReturnType<ArchiveKit["archive"]> | null = null;
  let kit = source.current;
  let disposed = false,
    failed = false,
    skip = false,
    waiting = false;
  let progress = 0,
    direction = 1;
  if (!kit) {
    source.load().then(
      (ready) => {
        if (disposed || direction < 0) return;
        kit = ready;
        wake();
      },
      () => {
        if (disposed || direction < 0) return;
        failed = true;
        direction = -1;
        wake();
      },
    );
  }
  function* assemble() {
    const light = new T.PMREMGenerator(renderer);
    const probe = foundryProbe();
    try {
      map = light.fromEquirectangular(probe);
    } finally {
      probe.dispose();
      light.dispose();
    }
    hall.environment = map.texture;
    hall.environmentIntensity = 1.05;
    hall.add(new T.HemisphereLight(0xfff7ef, 0x8597ac, 0.55));
    yield;
    const ready = yield* kit!.assembleArchive(
      hall,
      camera,
      sound,
      (i) => entries()[i],
      wake,
      () => entries().length,
    );
    ready.beginBrowse(selection);
    machine = ready;
  }
  const construction = assemble();
  // Do at most one expensive assembly or a few small ones per approach
  // frame. Space, reduced motion and starting at the lip must always show
  // a fully built machine, even if there were no plaza frames at all.
  function assembleFrame(finish: boolean) {
    const deadline = performance.now() + 3;
    do {
      if (construction.next().done) return;
    } while (finish || performance.now() < deadline);
  }
  const path = shaftFlight(surface);
  const background = plaza.background;
  const tone = renderer.toneMapping,
    exposure = renderer.toneMappingExposure;
  // The second knot looks down from the deck and still leaves time for
  // staged assembly. Never point the lens into an unloaded shaft.
  const overlook = 3 / 16;
  function inWell() {
    return (
      lens.position.y < 1.85 &&
      Math.hypot(lens.position.x, lens.position.z) < 3.1
    );
  }
  function render(
    now: number,
    elapsed: number,
    reduce: boolean,
    beforePaint?: (ms: number, moving: boolean) => void,
  ) {
    if (camera.aspect !== surface.aspect) {
      camera.aspect = surface.aspect;
      camera.updateProjectionMatrix();
    }
    const pending = direction > 0 && !kit;
    if (reduce || skip) {
      if (!pending) progress = Number(direction > 0);
    } else {
      progress = T.MathUtils.clamp(
        progress +
          (direction * Math.min(80, elapsed)) / (direction > 0 ? 3300 : 2400),
        0,
        pending ? overlook : 1,
      );
    }
    waiting = pending && (reduce || skip || progress === overlook);
    if (!machine) {
      // Use the same endpoint (including portrait zoom) while the rack
      // is still being assembled. No partial hall reaches the renderer.
      browseFrame(camera);
      path(lens, camera, progress);
      if (kit) {
        if (lens.position.y <= -6.95 || inWell()) assembleFrame(true);
        else if (direction > 0 && progress > 0) assembleFrame(false);
      }
    }
    const stage = machine?.render(now, elapsed, reduce) ?? "rack";
    if (machine) path(lens, camera, progress);
    const above = !machine || lens.position.y > -6.95;
    const both = !!machine && above && inWell();
    // A buffer resize clears depth. Both halves of the shaft must use
    // the same resolution, including the final frame at the reader.
    beforePaint?.(
      elapsed,
      direction < 0 ||
        progress < 1 ||
        !machine ||
        machine.moving ||
        machine.view.lens.moving,
    );
    if (!above || both) {
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      lower.copy(lens);
      lower.position.y += machineDepth;
      renderer.render(hall, progress === 1 ? camera : lower);
    }
    if (above) {
      renderer.toneMapping = tone;
      renderer.toneMappingExposure = exposure;
      if (both) {
        renderer.autoClear = false;
        plaza.background = null;
      }
      try {
        renderer.render(plaza, lens);
      } finally {
        plaza.background = background;
        renderer.autoClear = true;
      }
    }
    return stage;
  }
  return {
    get machine() {
      return machine;
    },
    camera,
    render,
    get moving() {
      return direction < 0 ? progress > 0 : progress < 1;
    },
    get waiting() {
      return waiting;
    },
    get failed() {
      return failed;
    },
    get outside() {
      return direction < 0 && progress === 0;
    },
    ascend() {
      if (direction > 0) skip = false;
      direction = -1;
      if (machine) {
        machine.cycle.playing = false;
        machine.cycle.suspend();
      }
    },
    skip() {
      skip = true;
    },
    dispose() {
      disposed = true;
      renderer.toneMapping = tone;
      renderer.toneMappingExposure = exposure;
      construction.return();
      disposeScene(hall);
      map?.dispose();
    },
  };
}
