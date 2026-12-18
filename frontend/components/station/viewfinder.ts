import * as T from "three";
import type { ArchiveShot } from "./archive-view";
import { boomLimit, frameBoom } from "./boom";
import type { Expression } from "./portrait-face";

type Subject = {
  body: T.Group;
  head: T.Group;
  fitPortrait?: (sitter: T.Group) => void;
};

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
  readonly camera = new T.PerspectiveCamera(26, 1, 0.045, 280);
  readonly sitter: T.Group;
  private readonly focus: T.Vector3;
  private readonly yaw: number;
  private readonly headSpace = new T.Matrix4();
  private turn = -0.22;
  private pitch = 0.065;
  constructor({ body, head, fitPortrait }: Subject, azimuth: number) {
    // A pose snapshot shares the original meshes' buffers, texture and light
    // uniforms. No second renderer or new animation loop. Never dispose it.
    this.sitter = body.clone();
    fitPortrait?.(this.sitter);
    this.focus = body.worldToLocal(
      head.localToWorld(new T.Vector3(0, 0.117, 0.035)),
    );
    this.headSpace.copy(head.matrixWorld).invert().multiply(body.matrixWorld);
    this.yaw = sightline(body.position, azimuth);
  }
  // Express the portrait lens in the frozen head's frame, even if the
  // sitter was already looking sideways when the photograph was opened.
  // Release fixation in profile and always capture with open lids.
  aimEyes(gaze: T.Vector3) {
    this.sitter
      .worldToLocal(gaze.copy(this.camera.position))
      .applyMatrix4(this.headSpace);
    const x = gaze.x,
      y = gaze.y - 0.14,
      z = gaze.z - 0.12;
    const front = T.MathUtils.smootherstep(
      z / Math.max(0.001, Math.hypot(x, y, z)),
      0.17,
      0.76,
    );
    gaze.set(
      T.MathUtils.clamp(Math.atan2(x, z) * 1.77, -1, 1) * front,
      T.MathUtils.clamp(Math.atan2(y, Math.hypot(x, z)) * 2.34, -1, 1) * front,
      0,
    );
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
    // Shift the optical centre up towards the eyes as the shoulders
    // leave the frame, without moving the camera through the sitter.
    point.y += T.MathUtils.lerp(
      -0.056,
      0.024,
      T.MathUtils.smoothstep(camera.zoom, 1, 2.4),
    );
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

// The inspection camera rides between the inner lip (2.8 m) and the
// rotating armature (1.73 m). Turn only across the front half of the well
// to avoid the three rear pylons. The walking boom stays on its own track.
class WellLens {
  readonly camera = new T.PerspectiveCamera(54, 1, 0.045, 280);
  private yaw = -0.61;
  descent = 0;
  rotate(dx: number, dy: number) {
    this.yaw = T.MathUtils.clamp(this.yaw - dx * 0.006, -1.51, 1.51);
    this.descend(this.descent + dy / 360);
  }
  descend(value: number) {
    if (Number.isFinite(value)) this.descent = T.MathUtils.clamp(value, 0, 1);
  }
  reset() {
    this.yaw = -0.61;
    this.descent = 0;
    this.camera.zoom = 1;
  }
  place(aspect: number) {
    const { camera, descent: t, yaw } = this;
    const r = 7.65 - 5.19 * T.MathUtils.smoothstep(t, 0, 0.46);
    const y =
      4.42 +
      1.2 * Math.sin(Math.PI * T.MathUtils.smoothstep(t, 0, 0.56)) -
      8.02 * T.MathUtils.smoothstep(t, 0.29, 1.12);
    const aim = 1.52 - 4.78 * T.MathUtils.smoothstep(t, 0, 0.89);
    camera.position.set(r * Math.sin(yaw), y, r * Math.cos(yaw));
    camera.lookAt(0, aim, 0);
    camera.aspect = aspect;
    // Open the lens in the narrower lower gallery.
    const wide = T.MathUtils.smoothstep(t, 0.26, 0.83);
    camera.fov = T.MathUtils.clamp(
      (57 + wide * 32) / Math.min(1, Math.sqrt(aspect)),
      57,
      82 + wide * 20,
    );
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
  private closeWell?: WellLens;
  private mode: "walk" | "portrait" | "well" = "walk";
  get well() {
    return this.mode === "well" ? this.closeWell : undefined;
  }
  toggleWell() {
    this.closeWell ??= new WellLens();
    this.mode = this.mode === "well" ? "walk" : "well";
  }
  get portrait() {
    return this.mode === "portrait" ? this.closeUp : undefined;
  }
  get magnification() {
    return (this.portrait?.camera ?? this.well?.camera ?? this.camera).zoom;
  }
  togglePortrait() {
    if (!this.model) return;
    this.closeUp ??= new PortraitLens(this.model, this.azimuth);
    this.mode = this.mode === "portrait" ? "walk" : "portrait";
  }
  constructor(
    from: T.PerspectiveCamera,
    target: T.Vector3,
    reach: number,
    pitch: number,
    private readonly model?: Subject,
    walkingYaw?: number,
    private readonly openingArm = Infinity,
  ) {
    this.camera = from.clone();
    this.pivot = target.clone();
    this.reach = reach;
    const v = from.position.clone().sub(target);
    this.azimuth = this.yaw = walkingYaw ?? Math.atan2(v.x, v.z);
    this.elevation = this.pitch = pitch;
    if (Number.isFinite(openingArm)) {
      const limit = boomLimit(
        target,
        Math.sin(this.yaw),
        Math.cos(this.yaw),
        reach * Math.cos(pitch),
      );
      if (openingArm >= limit - 1e-6) this.openingArm = Infinity;
    }
  }
  rotate(dx: number, dy: number) {
    if (!Number.isFinite(dx + dy)) return;
    if (this.well) return this.well.rotate(dx, dy);
    if (this.portrait) return this.portrait.rotate(dx, dy);
    this.yaw -= dx * 0.006;
    this.pitch = T.MathUtils.clamp(this.pitch + dy * 0.005, -0.26, 1.23);
  }
  zoom(factor: number) {
    const camera = this.portrait?.camera ?? this.well?.camera ?? this.camera;
    if (Number.isFinite(factor) && factor > 0)
      camera.zoom = T.MathUtils.clamp(
        camera.zoom * factor,
        0.66,
        this.portrait ? 2.4 : 2.8,
      );
  }
  reset() {
    if (this.well) return this.well.reset();
    if (this.portrait) return this.portrait.reset();
    this.yaw = this.azimuth;
    this.pitch = this.elevation;
    this.camera.zoom = 1;
  }
  place(aspect: number) {
    if (this.well) return this.well.place(aspect);
    if (this.portrait) return this.portrait.place(aspect);
    const { camera, pivot, yaw, pitch, reach } = this;
    const ux = Math.sin(yaw),
      uz = Math.cos(yaw);
    const limit = boomLimit(pivot, ux, uz, reach * Math.cos(pitch));
    // P can freeze a sprint while the walking camera is still easing out
    // of a collision. Start exactly there. Release the remaining extension
    // as the photographer orbits, always respecting the current wall.
    const turn = Math.hypot(yaw - this.azimuth, pitch - this.elevation);
    const distance =
      this.openingArm < limit
        ? T.MathUtils.lerp(
            this.openingArm,
            limit,
            T.MathUtils.smoothstep(turn, 0, 0.6),
          )
        : limit;
    camera.aspect = aspect;
    frameBoom(camera, pivot, ux, uz, distance, reach, pitch);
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
