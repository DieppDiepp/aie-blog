import type { Group } from "three";
import { pavilionScale } from "./zones";

// Keep the sill, furniture and traveller on a single plane as the shell grows.
export const roomFloor = 0.42;
export const domeRadius = 3.45;
export function pavilionHeight(height: number) {
  return roomFloor + (height - roomFloor) * pavilionScale;
}
export function scaleShell(group: Group) {
  group.position.y += pavilionHeight(0);
  group.scale.setScalar(pavilionScale);
}
