import { paint, sheets, type Sheet } from "./paint-sheets";
import { bakeOcclusion, type Surface } from "./occlusion";
import { barkPixels } from "./bark-paint";
import { stonePixels } from "./stone-paint";

export type SceneryPacket =
  | { id: Sheet; image: ImageBitmap }
  | { id: "stone"; pixels: Uint8Array }
  | { id: "bark"; pixels: Uint8Array }
  | { id: "occlusion"; colors: Uint8Array[] };

// The main thread queues the merged land while the sheets are painting.
// Return only RGB bytes. No Three objects or GPU resources cross threads.
self.onmessage = ({ data }: MessageEvent<Surface[]>) => {
  const colors = bakeOcclusion(data);
  self.postMessage({ id: "occlusion", colors } satisfies SceneryPacket, {
    transfer: colors.map((c) => c.buffer as ArrayBuffer),
  });
};

// Publish each sheet as soon as it is painted. If a device runs out of
// time on the last sheet, the first five are still usable. The stone
// buffer ends the texture stream and preserves all four data channels.
for (const id of sheets) {
  const source = paint(id);
  if (!(source instanceof OffscreenCanvas))
    throw new Error("OffscreenCanvas unavailable");
  const image = source.transferToImageBitmap();
  self.postMessage({ id, image } satisfies SceneryPacket, {
    transfer: [image],
  });
}
// The trunk and branches share a single repeating colour and relief map.
const wood = barkPixels();
self.postMessage({ id: "bark", pixels: wood } satisfies SceneryPacket, {
  transfer: [wood.buffer],
});
const pixels = stonePixels();
self.postMessage({ id: "stone", pixels } satisfies SceneryPacket, {
  transfer: [pixels.buffer],
});
