// The same drawing instructions run in a worker and on platforms without
// OffscreenCanvas. Neither path needs a WebGL context.
export type Brush =
  | CanvasRenderingContext2D
  | OffscreenCanvasRenderingContext2D;
export function paper(width: number, height: number): Brush {
  if (typeof document === "undefined") {
    return new OffscreenCanvas(width, height).getContext("2d")!;
  }
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = height;
  return sheet.getContext("2d")!;
}
