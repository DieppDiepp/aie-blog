import { paint, sheets } from "./paint-sheets";

// A single transferable packet keeps the first shadow pass and the visible
// scene in sync. Do not link Three or the application to this worker.
const images = sheets.map((id) => {
  const source = paint(id);
  if (!(source instanceof OffscreenCanvas))
    throw new Error("OffscreenCanvas unavailable");
  return source.transferToImageBitmap();
});
self.postMessage(images, { transfer: images });
