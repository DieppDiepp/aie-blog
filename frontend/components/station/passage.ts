import { rooms } from "./zones";
import type { Pavilion } from "./entry-lens";

// While the lens travels, decode the same responsive plate the room will
// mount. No dependency on the optional room chunk or on image load events.
export function passage(
  canvas: HTMLCanvasElement,
  id: Pavilion,
  cancel: () => void,
) {
  const world = canvas.parentElement!;
  const art = document.createElement("img");
  art.className = "st-passage";
  art.alt = "";
  art.fetchPriority = "high";
  const size = matchMedia("(max-width: 600px)").matches ? 900 : 1672;
  art.src = "/station/" + rooms[id].art + "-" + size + ".webp";
  world.appendChild(art);
  world.dataset.entering = id;
  world.inert = true;
  const started = performance.now();
  let skip = false;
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
      const t = skip
        ? 1
        : Math.min(
            1,
            Math.max(0, (now - started) / (id === "sky" ? 1190 : 1020)),
          );
      const x = Math.min(1, Math.max(0, (t - 0.59) / 0.41));
      const mix = x * x * (3 - 2 * x);
      art.style.opacity = String(art.complete && art.naturalWidth ? mix : 0);
      art.style.clipPath =
        id === "sky"
          ? "circle(" + (13 + 60 * mix) + "vmax at center)"
          : "inset(0 " + 34 * (1 - mix) + "%)";
      return t;
    },
    dispose() {
      window.removeEventListener("keydown", key, true);
      world.inert = false;
      delete world.dataset.entering;
      art.remove();
    },
  };
}
