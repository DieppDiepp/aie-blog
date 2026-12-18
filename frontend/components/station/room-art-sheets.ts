import * as T from "three";
import type { Surface } from "./attention-desk";
import { paintRoom, paintStudy, tiles, type Interior } from "./room-paint";
export { tiles, type Interior };
// Update the same canvases and GPU textures on a word change. The atlas
// and the close-up must agree when the lens pulls back from the screen.
export function writeStudy(texture: T.Texture, row: number, detail?: Surface) {
  const c = (texture.image as HTMLCanvasElement)?.getContext?.("2d");
  if (!c) return;
  paintStudy(c, row, detail);
  texture.needsUpdate = true;
}
export function roomSheet(id: Interior, detail?: Surface, row = 0) {
  const canvas = document.createElement("canvas");
  const [, , width, height] = detail ? tiles[detail] : [0, 0, 1024, 1024];
  const scale = 1024 / width;
  canvas.width = 1024;
  canvas.height = height * scale;
  const c = canvas.getContext("2d")!;
  paintRoom(c, id, detail, row);
  return sheetTexture(canvas, detail);
}
export function sheetTexture(canvas: HTMLCanvasElement, detail?: Surface) {
  const [left, top, width, height] = detail
    ? tiles[detail]
    : [0, 0, 1024, 1024];
  const texture = new T.CanvasTexture(canvas);
  // Remap the existing atlas UVs to this single higher-resolution insert.
  texture.repeat.set(1024 / width, 1024 / height);
  texture.offset.set(-left / width, (top + height - 1024) / height);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
