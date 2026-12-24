import * as T from "three";
import { atlasOptions } from "./paint-paper";
import { closeSheet, type LaunchScenery } from "./scenery-start";
import type { SceneryPacket } from "./scenery.worker";
import type { Surface } from "./occlusion";
import { barkPixels, barkSize } from "./bark-paint";
import { barkTexture } from "./wood";
import { limestone } from "./limestone";
import { stoneSize, stonePixels } from "./stone-paint";
import { paint, sizes, type Sheet } from "./paint-sheets";

function texture(id: Sheet, image?: HTMLCanvasElement | OffscreenCanvas) {
  const map = new T.CanvasTexture(image);
  map.colorSpace = T.SRGBColorSpace;
  if (id !== "sky") map.anisotropy = 4;
  return map;
}
export const localSheet = (id: Sheet) => texture(id, paint(id));
export type LoadSheet = typeof localSheet;
type ReceiveShade = (colors?: Uint8Array[]) => void;
export type Scenery = {
  load: LoadSheet;
  stone: T.DataTexture;
  bark: T.DataTexture;
  shade?: (surfaces: Surface[], receive: ReceiveShade) => boolean;
};

// Keep a canvas for WebGL's Y flip and context recovery. A bitmaprenderer
// can retain a shared GPU image owned by the painter. Once the worker exits,
// ANGLE may reject that image during the first upload. Draw once into a
// main-thread canvas while the worker's bitmap is still alive.
export function take(image: ImageBitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d", atlasOptions)!.drawImage(image, 0, 0);
  return canvas;
}

export function prepareScenery(launch: LaunchScenery, wake: () => void) {
  let worker: Worker;
  let held: SceneryPacket[] = [];
  try {
    const source = launch();
    if (!source) return;
    if ("packets" in source) {
      worker = source.worker;
      held = source.packets;
    } else worker = source;
  } catch {
    return;
  }
  let pending = true;
  let receiveShade: ReceiveShade | undefined;
  let stoneReady = false;
  let pixels: Uint8Array | undefined;
  const stallMs = 200;
  let deadline = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const maps = new Map<Sheet, T.CanvasTexture>();
  // The last 2048px sheet includes four islands and their shadows. A
  // software painter can spend an entire stall interval on this sheet
  // alone. Grant one extra interval only once all the other requested
  // sheets have arrived, even if sceneryStart held them before wait().
  function grace() {
    const deck = maps.get("deck");
    if (!deck || deck.image || maps.size < 2) return stallMs;
    for (const map of maps.values())
      if (map !== deck && !map.image) return stallMs;
    return 2 * stallMs;
  }
  // Only newly usable work extends the grace period, never past the cap.
  function progress() {
    if (timer === undefined) return;
    const remaining = deadline - performance.now();
    if (remaining <= 0) return;
    clearTimeout(timer);
    timer = setTimeout(finish, Math.min(grace(), remaining));
  }
  const stone = limestone(null);
  const bark = barkTexture(null);
  function dispose() {
    if (!pending) return;
    pending = false;
    receiveShade = undefined;
    clearTimeout(timer);
    worker.onmessage = null;
    worker.onerror = worker.onmessageerror = null;
    worker.terminate();
  }
  function finish() {
    if (!pending) return;
    const fallback = receiveShade;
    dispose();
    fallback?.();
    // Only the requested and still missing sheets need a synchronous draw.
    for (const [id, map] of maps) {
      if (map.image) continue;
      map.image = paint(id);
      map.needsUpdate = true;
    }
    bark.image.data ??= barkPixels();
    bark.needsUpdate = true;
    stone.image.data = pixels ?? stonePixels();
    stone.needsUpdate = true;
    wake();
  }
  function deliver(data: SceneryPacket) {
    if (!pending) {
      closeSheet(data);
      return;
    }
    if (data?.id === "bark") {
      if (
        !bark.image.data &&
        data.pixels instanceof Uint8Array &&
        data.pixels.length === 4 * barkSize * barkSize
      ) {
        bark.image.data = data.pixels;
        progress();
      }
      return;
    }
    if (data?.id === "stone") {
      if (pixels) return;
      stoneReady = true;
      if (
        data.pixels instanceof Uint8Array &&
        data.pixels.length === 4 * stoneSize * stoneSize
      )
        pixels = data.pixels;
      if (!receiveShade) finish();
      else if (pixels) progress();
      return;
    }
    if (data?.id === "occlusion") {
      const receive = receiveShade;
      receiveShade = undefined;
      receive?.(data.colors);
      if (stoneReady) finish();
      return;
    }
    const image = data?.image;
    const map = maps.get(data?.id);
    try {
      if (!map || map.image) return;
      const [w, h] = sizes[data.id];
      if (image?.width === w && image.height === h) {
        map.image = take(image);
        map.needsUpdate = true;
        progress();
      }
    } catch {
      // A failed bitmap transfer is painted locally at the barrier.
    } finally {
      image?.close?.();
    }
  }
  // Let the synchronous build register all requested maps and its shadow
  // receiver first. Replay before the next worker event, including a
  // possible occlusion result. A discarded mount still closes each bitmap.
  if (held.length)
    queueMicrotask(() => {
      held.forEach(deliver);
      held.length = 0;
    });
  worker.onmessage = ({ data }: MessageEvent<SceneryPacket>) => deliver(data);
  worker.onerror = (e) => {
    e.preventDefault();
    finish();
  };
  worker.onmessageerror = () => finish();
  return {
    stone,
    bark,
    shade(surfaces: Surface[], receive: ReceiveShade) {
      if (!pending || receiveShade) return false;
      try {
        // Structured clone keeps the live buffers available for sorting,
        // context restoration and a local fallback if this worker fails.
        worker.postMessage(surfaces);
        receiveShade = receive;
        return true;
      } catch {
        return false;
      }
    },
    load(id: Sheet) {
      if (!pending) return localSheet(id);
      let map = maps.get(id);
      if (!map) {
        map = texture(id);
        maps.set(id, map);
      }
      return map;
    },
    // Start the grace period only once the CPU has finished assembling
    // the plaza. A blocked worker must never leave a blank station.
    wait(prime?: () => void) {
      if (pending && timer === undefined) {
        deadline = performance.now() + 3 * stallMs;
        timer = setTimeout(finish, grace());
        // Only on the first visible wait, inside the existing deadline.
        // A worker that already finished needs no speculative work.
        prime?.();
      }
      return pending;
    },
    dispose,
  };
}
