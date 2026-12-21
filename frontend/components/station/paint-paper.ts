// Keep the one-time path and gradient work off the WebGL command queue.
// In particular, the cloud stamps and their destination must use the same
// backing. Reading accelerated stamps into a software panorama serializes
// the two painters. This hint only applies to textures, never the viewport.
export const atlasOptions: CanvasRenderingContext2DSettings = {
  willReadFrequently: true,
};

export type Brush =
  | CanvasRenderingContext2D
  | OffscreenCanvasRenderingContext2D;

// The same instructions run in the worker and on the local fallback.
export function paper(width: number, height: number): Brush {
  if (typeof document === "undefined") {
    return new OffscreenCanvas(width, height).getContext("2d", atlasOptions)!;
  }
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = height;
  return sheet.getContext("2d", atlasOptions)!;
}
