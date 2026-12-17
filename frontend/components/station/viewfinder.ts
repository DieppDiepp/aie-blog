import * as T from "three";
import type { ArchiveShot } from "./archive-view";
import { boomHeight, boomLimit } from "./boom";
import type { Expression } from "./portrait-face";

type Subject = { body: T.Group; head: T.Group };

// Pick a clear sightline once. Turn the sitter instead of sweeping the lens
// through a wall, even when the original camera was looking down from above.
function sightline(at: T.Vector3, yaw: number) {
  for (let i = 0; i <= 24; i++) {
    const a = yaw + (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI) / 12;
    if (boomLimit(at, Math.sin(a), Math.cos(a), 2.25) >= 2.24) return a;
  }
  return Math.atan2(-at.x, -at.z);
}

class PortraitLens {
  expression: Expression = "calm";
  readonly camera = new T.PerspectiveCamera(26, 1, 0.045, 200);
  readonly sitter: T.Group;
  private readonly focus: T.Vector3;
  private readonly yaw: number;
  private turn = -0.22;
  private pitch = 0.065;
  constructor({ body, head }: Subject, azimuth: number) {
    // A pose snapshot shares the original meshes' buffers, texture and light
    // uniforms. No second renderer or new animation loop. Never dispose it.
    this.sitter = body.clone();
    this.focus = body.worldToLocal(
      head.localToWorld(new T.Vector3(0, 0.117, 0.035)),
    );
    this.yaw = sightline(body.position, azimuth);
  }
  rotate(dx: number, dy: number) {
    this.turn += dx * 0.009;
    this.pitch = T.MathUtils.clamp(this.pitch + dy * 0.004, -0.24, 0.46);
  }
  reset() {
    this.turn = -0.22;
    this.pitch = 0.065;
    this.camera.zoom = 1;
  }
  place(aspect: number) {
    const { sitter, camera, yaw, pitch } = this;
    // clone() reconstructs Euler angles from the stored quaternion.
    // A heading of π can come back as (π, 0, π), so replace all axes.
    sitter.rotation.set(0, yaw + this.turn, 0);
    const point = sitter.localToWorld(this.focus.clone());
    point.y -= 0.056;
    const ux = Math.sin(yaw),
      uz = Math.cos(yaw);
    const reach = boomLimit(point, ux, uz, 1.82);
    camera.position
      .set(ux * reach, Math.tan(pitch) * reach, uz * reach)
      .add(point);
    camera.lookAt(point);
    camera.aspect = aspect;
    // Match head size vertically on desktop and across the short edge on phones.
    const halfHeight = Math.max(0.425, 0.302 / aspect);
    camera.fov =
      2 *
      T.MathUtils.radToDeg(Math.atan((halfHeight * Math.cos(pitch)) / reach));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return camera;
  }
}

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
  private closeUp?: PortraitLens;
  private inPortrait = false;
  get portrait() {
    return this.inPortrait ? this.closeUp : undefined;
  }
  get magnification() {
    return (this.portrait?.camera ?? this.camera).zoom;
  }
  togglePortrait() {
    if (!this.model) return;
    this.closeUp ??= new PortraitLens(this.model, this.azimuth);
    this.inPortrait = !this.inPortrait;
  }
  constructor(
    from: T.PerspectiveCamera,
    target: T.Vector3,
    reach: number,
    pitch: number,
    private readonly model?: Subject,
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
    if (this.portrait) return this.portrait.rotate(dx, dy);
    this.yaw -= dx * 0.006;
    this.pitch = T.MathUtils.clamp(this.pitch + dy * 0.005, -0.18, 1.23);
  }
  zoom(factor: number) {
    const camera = this.portrait?.camera ?? this.camera;
    if (Number.isFinite(factor) && factor > 0)
      camera.zoom = T.MathUtils.clamp(
        camera.zoom * factor,
        0.66,
        this.portrait ? 1.75 : 2.8,
      );
  }
  reset() {
    if (this.portrait) return this.portrait.reset();
    this.yaw = this.azimuth;
    this.pitch = this.elevation;
    this.camera.zoom = 1;
  }
  place(aspect: number) {
    if (this.portrait) return this.portrait.place(aspect);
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
