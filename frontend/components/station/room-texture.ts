import * as T from "three";

// Receiving a worker atlas must not pull the room painter or its
// synchronous fallback into the outdoor bundle.
export function roomTexture(canvas: HTMLCanvasElement) {
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
