import { MathUtils, type PerspectiveCamera } from "three";
import { Lens } from "./lens";

// Optical zoom rather than dollying through the arch, arm or glass. Keep
// the user's inspection angle separate from the extraction timeline.
export class ArchiveView {
  readonly lens = new Lens();
  private orbit = 0;
  private elevation = 0;
  rotate(dx: number, dy: number) {
    if (!Number.isFinite(dx + dy)) return;
    this.orbit = MathUtils.clamp(this.orbit - dx * 0.0055, -1, 1);
    this.elevation = MathUtils.clamp(this.elevation + dy * 0.0055, -1, 1);
  }
  reset() {
    this.orbit = this.elevation = 0;
    this.lens.reset();
  }
  frame(
    camera: PerspectiveCamera,
    display: number,
    elapsed: number,
    reduce: boolean,
  ) {
    // No frame clock runs when the drawer rests. Start a new gesture with
    // one ordinary step, even if the previous frame was several minutes ago.
    this.lens.step(Math.min(Math.max(0, elapsed), 33) / 1000, reduce);
    const zoom = this.lens.value;
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    const wide = MathUtils.smoothstep(camera.aspect, 0.55, 1.5);
    const yaw = 0.14 + 0.48 * wide;
    const angle = yaw - this.orbit * 0.54;
    // Taller windows need a longer boom. The card sits just above centre
    // to leave space for the title and controls on a phone.
    const range = 4.68 + Math.max(0, 1 - camera.aspect) * 5.65;
    const inspect = MathUtils.smoothstep(zoom, 1, 1.46);
    camera.position.set(
      MathUtils.lerp(
        -4.5 + this.orbit * 3.6,
        -Math.sin(angle) * range,
        display,
      ),
      MathUtils.lerp(
        1.54 + this.elevation * 4,
        0.6 + this.elevation * 1.55,
        display,
      ),
      MathUtils.lerp(23, 7.54 + Math.cos(angle) * range, display),
    );
    camera.lookAt(
      0.15 * display * wide * (1 - inspect),
      (-0.26 - (1 - wide) * 0.31) * (1 - inspect * 0.64),
      display * 7.54,
    );
    return yaw;
  }
}
