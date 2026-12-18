import * as T from "three";
import type { SceneryPacket } from "./scenery.worker";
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
export type Scenery = { load: LoadSheet; stone: T.DataTexture };

// WebGL ignores UNPACK_FLIP_Y_WEBGL on a raw ImageBitmap. Transfer its
// backing store to a canvas instead so UV orientation, colour space and
// context restoration match the synchronous path.
export function take(image: ImageBitmap, mutable = false) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const receiver = !mutable && canvas.getContext("bitmaprenderer");
  if (receiver) receiver.transferFromImageBitmap(image);
  else canvas.getContext("2d")!.drawImage(image, 0, 0);
  return canvas;
}

export function prepareScenery(launch: () => Worker, wake: () => void) {
  let worker: Worker;
  try {
    worker = launch();
  } catch {
    return;
  }
  let pending = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const maps = new Map<Sheet, T.CanvasTexture>();
  const stone = limestone(null);
  function dispose() {
    if (!pending) return;
    pending = false;
    clearTimeout(timer);
    worker.onmessage = null;
    worker.onerror = worker.onmessageerror = null;
    worker.terminate();
  }
  function finish(pixels?: Uint8Array) {
    if (!pending) return;
    dispose();
    // Only the requested and still missing sheets need a synchronous draw.
    for (const [id, map] of maps) {
      if (map.image) continue;
      map.image = paint(id);
      map.needsUpdate = true;
    }
    stone.image.data =
      pixels instanceof Uint8Array &&
      pixels.length === 4 * stoneSize * stoneSize
        ? pixels
        : stonePixels();
    stone.needsUpdate = true;
    wake();
  }
  worker.onmessage = ({ data }: MessageEvent<SceneryPacket>) => {
    if (data?.id === "stone") return finish(data.pixels);
    const image = data?.image;
    const map = maps.get(data?.id);
    try {
      if (!pending || !map || map.image) return;
      const [w, h] = sizes[data.id];
      if (image?.width === w && image.height === h) {
        map.image = take(image);
        map.needsUpdate = true;
      }
    } catch {
      // A failed bitmap transfer is painted locally at the barrier.
    } finally {
      image?.close?.();
    }
  };
  worker.onerror = (e) => {
    e.preventDefault();
    finish();
  };
  worker.onmessageerror = () => finish();
  return {
    stone,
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
    wait() {
      if (pending && timer === undefined)
        timer = setTimeout(() => finish(), 200);
      return pending;
    },
    dispose,
  };
}
