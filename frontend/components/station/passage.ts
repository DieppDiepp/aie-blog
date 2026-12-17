import type { Pavilion } from "./entry-lens";

// The same scene, renderer, and instrument continue after the shot settles.
export function passage(
  canvas: HTMLCanvasElement,
  id: Pavilion,
  cancel: () => void,
  opening?: RoomAction,
  duration = 1650,
) {
  const world = canvas.parentElement!;
  if (opening) world.dataset.opening = opening;
  else world.dataset.entering = id;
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
      return Math.max(0, Math.min(1, skip ? 1 : (now - start) / duration));
    },
    dispose() {
      window.removeEventListener("keydown", key, true);
      world.inert = false;
      if (opening) delete world.dataset.opening;
      else delete world.dataset.entering;
    },
  };
}

// Capture input only until the final frame. The destination owns input
// immediately even when the router resolves in this same frame.
export type RoomAction = "main" | "article" | "return";
export type OpenInstrument = (
  room: Pavilion,
  action: RoomAction,
  commit: () => void,
  topic?: number,
) => boolean;
export function contentShot(
  canvas: HTMLCanvasElement,
  id: Pavilion,
  action: RoomAction,
  commit: () => void,
  release: () => void,
) {
  const world = canvas.parentElement!;
  const source = location.href;
  const duration =
    action === "return"
      ? 860
      : action === "article"
        ? 1040
        : id === "sky"
          ? 890
          : 760;
  const flight = passage(canvas, id, release, action, duration);
  let committed = false;
  let timer = 0;
  return {
    action,
    step: flight.step,
    finish() {
      if (committed) return;
      committed = true;
      flight.dispose();
      if (source !== location.href || document.hidden || !canvas.isConnected) {
        release();
        return;
      }
      // Hold this pose during a slow route change, with a bounded lifetime
      // so a failed request can never block the room.
      world.dataset.presenting = action;
      timer = window.setTimeout(release, 1500);
      commit();
    },
    dispose() {
      if (!committed) flight.dispose();
      clearTimeout(timer);
      delete world.dataset.presenting;
    },
  };
}
