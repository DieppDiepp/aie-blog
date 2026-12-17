import * as T from "three";
import type { ArchiveShot } from "./archive-view";
import { boomHeight, boomLimit } from "./boom";

// A view through a second lens on the same scene. The gameplay camera,
// input sensitivity and avatar pose are not overwritten during composition.
export class Viewfinder {
  readonly camera: T.PerspectiveCamera;
  private pivot: T.Vector3;
  private reach: number;
  private azimuth: number;
  private elevation: number;
  private yaw: number;
  private pitch: number;
  subject = true;
  constructor(
    from: T.PerspectiveCamera,
    target: T.Vector3,
    reach: number,
    pitch: number,
  ) {
    this.camera = from.clone();
    this.pivot = target.clone();
    this.reach = reach;
    const v = from.position.clone().sub(target);
    this.azimuth = this.yaw = Math.atan2(v.x, v.z);
    this.elevation = this.pitch = pitch;
  }
  rotate(dx: number, dy: number) {
    if (!Number.isFinite(dx + dy)) return;
    this.yaw -= dx * 0.006;
    this.pitch = T.MathUtils.clamp(this.pitch + dy * 0.005, -0.18, 1.23);
  }
  zoom(factor: number) {
    if (Number.isFinite(factor) && factor > 0)
      this.camera.zoom = T.MathUtils.clamp(
        this.camera.zoom * factor,
        0.66,
        2.8,
      );
  }
  reset() {
    this.yaw = this.azimuth;
    this.pitch = this.elevation;
    this.camera.zoom = 1;
  }
  place(aspect: number) {
    const { camera, pivot, yaw, pitch, reach } = this;
    const ux = Math.sin(yaw),
      uz = Math.cos(yaw);
    const distance = boomLimit(pivot, ux, uz, reach * Math.cos(pitch));
    const rise = Math.max(
      0.42 - pivot.y,
      Math.sin(pitch) * Math.min(reach, 7.2),
    );
    camera.position
      .set(ux * distance, boomHeight(distance, reach, rise), uz * distance)
      .add(pivot);
    camera.lookAt(pivot);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return camera;
  }
}

export type PhotoSession = {
  view: Viewfinder | ArchiveShot;
  refresh: () => void;
  close: () => void;
  capture: (done: (image: Blob | null) => void) => void;
};
