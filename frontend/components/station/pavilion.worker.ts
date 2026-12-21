import { paintRoom, type Interior } from "./room-paint";
import { atlasOptions } from "./paint-paper";
import { etchGlass } from "./lab-glass";
import { paintPlanet, globeCount } from "./astronomy/planet-paint";

export type PaintRequest = { id: Interior; planets: boolean };
export type PaintResult = {
  image: ImageBitmap;
  maps?: Uint8Array[];
  glass?: Uint8Array;
};

// Only the island we're approaching gets a sheet. Keep Three out of
// this worker and transfer the pixels without cloning them on the UI thread.
self.onmessage = ({ data: { id, planets } }: MessageEvent<PaintRequest>) => {
  const canvas = new OffscreenCanvas(1024, 1024);
  paintRoom(canvas.getContext("2d", atlasOptions)!, id);
  const maps =
    id === "sky" && planets
      ? Array.from({ length: globeCount }, (_, i) => paintPlanet(i))
      : undefined;
  const glass = id === "lab" ? etchGlass() : undefined;
  const image = canvas.transferToImageBitmap();
  self.postMessage({ image, maps, glass } satisfies PaintResult, {
    transfer: [
      image,
      ...(glass ? [glass.buffer] : []),
      ...(maps?.map((m) => m.buffer) ?? []),
    ],
  });
};
