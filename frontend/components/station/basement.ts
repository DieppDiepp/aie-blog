import * as T from "three";
import { archive } from "./core";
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
) {
  const hall = new T.Scene();
  const camera = new T.PerspectiveCamera(39, surface.aspect, 0.1, 200);
  const lens = surface.clone(),
    lower = camera.clone();
  const light = new T.PMREMGenerator(renderer);
  const probe = foundryProbe(),
    map = light.fromEquirectangular(probe);
  probe.dispose();
  light.dispose();
  hall.environment = map.texture;
  hall.environmentIntensity = 1.05;
  hall.add(new T.HemisphereLight(0xfff7ef, 0x8597ac, 0.55));
  const machine = archive(
    hall,
    camera,
    sound,
    (i) => entries()[i],
    wake,
    () => entries().length,
  );
  const path = shaftFlight(surface);
  const background = plaza.background;
  const tone = renderer.toneMapping,
    exposure = renderer.toneMappingExposure;
  let progress = 0,
    direction = 1;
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
    const stage = machine.render(now, elapsed, reduce);
    progress = reduce
      ? Number(direction > 0)
      : T.MathUtils.clamp(
          progress +
            (direction * Math.min(80, elapsed)) / (direction > 0 ? 3300 : 2400),
          0,
          1,
        );
    path(lens, camera, progress);
    const inWell =
      lens.position.y < 1.85 &&
      Math.hypot(lens.position.x, lens.position.z) < 3.1;
    const above = lens.position.y > -6.95;
    const both = above && inWell;
    // A buffer resize clears depth. Both halves of the shaft must use
    // the same resolution, including the final frame at the reader.
    beforePaint?.(
      elapsed,
      direction < 0 ||
        progress < 1 ||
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
    machine,
    camera,
    render,
    get moving() {
      return direction < 0 ? progress > 0 : progress < 1;
    },
    get outside() {
      return direction < 0 && progress === 0;
    },
    ascend() {
      direction = -1;
      machine.cycle.playing = false;
      machine.cycle.suspend();
    },
    skip() {
      progress = direction < 0 ? 0 : 1;
    },
    dispose() {
      renderer.toneMapping = tone;
      renderer.toneMappingExposure = exposure;
      disposeScene(hall);
      map.dispose();
    },
  };
}
