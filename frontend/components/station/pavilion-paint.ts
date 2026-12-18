import type { Interior } from "./room-paint";
import type { PaintRequest, PaintResult } from "./pavilion.worker";
import { acceptGlobes, globesReady } from "./astronomy/globes";
import { glassWidth, glassHeight } from "./lab-glass";
import { take } from "./scenery";
import { sheetTexture } from "./room-art-sheets";
import type { Texture } from "three";

// A visitor can reverse, dash to the door or jump to another island while
// the worker is starting. Never wait on it to enter or reuse a stale sheet.
export function requestSheet(
  id: Interior,
  launch: () => Worker,
  ready: (sheet?: Texture, glass?: Uint8Array) => void,
) {
  let worker: Worker;
  try {
    worker = launch();
  } catch {
    return;
  }
  let live = true;
  const timer = setTimeout(fallback, 1200);
  function cancel() {
    if (!live) return;
    live = false;
    clearTimeout(timer);
    worker.onmessage = worker.onmessageerror = worker.onerror = null;
    worker.terminate();
  }
  function fallback() {
    if (!live) return;
    cancel();
    ready();
  }
  worker.onerror = (e) => {
    e.preventDefault();
    fallback();
  };
  worker.onmessageerror = fallback;
  worker.onmessage = ({ data }: MessageEvent<PaintResult>) => {
    const image = data?.image;
    let sheet: Texture | undefined;
    try {
      if (!live) return;
      if (image?.width === 1024 && image.height === 1024) {
        // The study keeps drawing new attention rows into this exact canvas.
        sheet = sheetTexture(take(image, id === "desk"));
        if (id === "sky" && Array.isArray(data.maps)) acceptGlobes(data.maps);
      }
    } catch {
      // Some older engines expose OffscreenCanvas without bitmap transfer.
    } finally {
      image?.close?.();
    }
    cancel();
    const glass = data?.glass;
    ready(
      sheet,
      id === "lab" &&
        glass instanceof Uint8Array &&
        glass.length === glassWidth * glassHeight * 4
        ? glass
        : undefined,
    );
  };
  try {
    worker.postMessage({
      id,
      planets: id === "sky" && !globesReady(),
    } satisfies PaintRequest);
  } catch {
    cancel();
    return;
  }
  return cancel;
}
