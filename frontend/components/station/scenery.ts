import * as T from "three";
import { paint, sheets, sizes, type Sheet } from "./paint-sheets";

function texture(id: Sheet, image?: HTMLCanvasElement | OffscreenCanvas) {
  const map = new T.CanvasTexture(image);
  map.colorSpace = T.SRGBColorSpace;
  if (id !== "sky") map.anisotropy = 4;
  return map;
}
export const localSheet = (id: Sheet) => texture(id, paint(id));
export type LoadSheet = typeof localSheet;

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
  function dispose() {
    if (!pending) return;
    pending = false;
    clearTimeout(timer);
    worker.onmessage = null;
    worker.onerror = worker.onmessageerror = null;
    worker.terminate();
  }
  function finish(images?: ImageBitmap[]) {
    if (!pending) return;
    dispose();
    try {
      sheets.forEach((id, i) => {
        const map = maps.get(id);
        if (!map) return;
        const image = images?.[i],
          [w, h] = sizes[id];
        if (image && image.width === w && image.height === h) {
          try {
            map.image = take(image);
          } catch {
            map.image = paint(id);
          }
        } else map.image = paint(id);
        map.needsUpdate = true;
      });
    } finally {
      images?.forEach((image) => image?.close?.());
    }
    wake();
  }
  worker.onmessage = (event: MessageEvent<ImageBitmap[]>) =>
    finish(Array.isArray(event.data) ? event.data : undefined);
  worker.onerror = (e) => {
    e.preventDefault();
    finish();
  };
  worker.onmessageerror = () => finish();
  return {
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
