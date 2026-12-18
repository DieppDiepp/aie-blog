import { paint, sheets, type Sheet } from "./paint-sheets";
import { stonePixels } from "./stone-paint";

export type SceneryPacket =
  | { id: Sheet; image: ImageBitmap }
  | { id: "stone"; pixels: Uint8Array };

// Publish each sheet as soon as it is painted. If a device runs out of
// time on the last sheet, the first five are still usable. The stone
// buffer ends the ordered stream and preserves all four data channels.
for (const id of sheets) {
  const source = paint(id);
  if (!(source instanceof OffscreenCanvas))
    throw new Error("OffscreenCanvas unavailable");
  const image = source.transferToImageBitmap();
  self.postMessage({ id, image } satisfies SceneryPacket, {
    transfer: [image],
  });
}
const pixels = stonePixels();
self.postMessage({ id: "stone", pixels } satisfies SceneryPacket, {
  transfer: [pixels.buffer],
});
