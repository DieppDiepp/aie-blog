import type { Pavilion } from "./entry-lens";

// The same scene, renderer, and instrument continue after the shot settles.
export function passage(
  canvas: HTMLCanvasElement,
  id: Pavilion,
  cancel: () => void,
) {
  const world = canvas.parentElement!;
  world.dataset.entering = id;
  world.inert = true;
  let skip = false;
  const start = performance.now();
  function key(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.code === "Escape") cancel();
    else if (event.code === "Space" && !event.repeat) skip = true;
  }
  window.addEventListener("keydown", key, true);
  return {
    step(now: number) {
      return Math.max(0, Math.min(1, skip ? 1 : (now - start) / 1650));
    },
    dispose() {
      window.removeEventListener("keydown", key, true);
      world.inert = false;
      delete world.dataset.entering;
    },
  };
}
