import { MathUtils, type PerspectiveCamera } from "three";
import type { poseAt } from "./extraction";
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
  snapshot(time: number) {
    const shot = new ArchiveShot(Math.round(time / 10) * 10);
    shot.orbit = this.orbit;
    shot.elevation = this.elevation;
    shot.lens.value = shot.lens.zoom = this.lens.value;
    return shot;
  }
  frame(
    camera: PerspectiveCamera,
    display: number,
    elapsed: number,
    reduce: boolean,
    dolly = display,
    feed?: Pick<ReturnType<typeof poseAt>, "gripView" | "driveView" | "tray">,
  ) {
    // No frame clock runs when the drawer rests. Start a new gesture with
    // one ordinary step, even if the previous frame was several minutes ago.
    this.lens.step(Math.min(Math.max(0, elapsed), 33) / 1000, reduce);
    const zoom = this.lens.value;
    // The gallery behind the viewer limits the opening camera radius.
    // Widen the field on tall phones instead of backing through the wall.
    const fit = MathUtils.clamp(camera.aspect * 1.44, 0.54, 0.855);
    const wide = MathUtils.smoothstep(camera.aspect, 0.55, 1.5);
    // Rise just enough to see both forks take the hinge, then follow the
    // carriage out. The temporary framing leaves the user's zoom untouched.
    const stroke = feed?.gripView ?? 0;
    const portrait = MathUtils.smoothstep(camera.aspect, 0.36, 0.48);
    const detail = MathUtils.lerp(0.2 + 0.13 * portrait, 0.76, wide);
    const optical =
      zoom * MathUtils.lerp(fit, 1, dolly) * (1 + detail * stroke);
    if (camera.zoom !== optical) {
      camera.zoom = optical;
      camera.updateProjectionMatrix();
    }
    const yaw = 0.14 + 0.48 * wide;
    const angle = yaw - this.orbit * 0.54;
    // Taller windows need a longer boom. The card sits just above centre
    // to leave space for the title and controls on a phone.
    const range = 4.68 + Math.max(0, 1 - camera.aspect) * 5.65;
    const inspect = MathUtils.smoothstep(zoom, 1, 1.46);
    // A low establishing shot reveals the crown and the taper beneath
    // the carousel. Track the rails before turning to face the open book.
    const intro = 0.306 - this.orbit * 0.194;
    // Ease below the lip after the jaws release and make room for the
    // folding stays before coming back up to meet the opening cover.
    const reveal = feed?.driveView ?? 0;
    const boom = range + 0.96 + 0.95 * reveal;
    const tracking = angle - 0.28 * wide + (0.14 + 0.095 * wide) * reveal;
    const x = MathUtils.lerp(
      -23.4 * Math.sin(intro),
      -Math.sin(tracking) * boom,
      dolly,
    );
    const z = MathUtils.lerp(
      23.4 * Math.cos(intro),
      6.46 + Math.cos(tracking) * boom,
      dolly,
    );
    const y = MathUtils.lerp(
      -4.54 + this.elevation * 3,
      -0.39 + this.elevation * 1.74,
      dolly,
    );
    camera.position.set(
      MathUtils.lerp(x, -Math.sin(angle) * range, display),
      MathUtils.lerp(y, 0.6 + this.elevation * 1.55, display) +
        1.26 * stroke -
        1.69 * reveal,
      MathUtils.lerp(z, 7.54 + Math.cos(angle) * range, display),
    );
    const focus = (-0.26 - (1 - wide) * 0.31) * (1 - inspect * 0.64);
    camera.lookAt(
      0.15 * display * wide * (1 - inspect),
      MathUtils.lerp(-0.47 - (1 - wide) * 0.86, focus, dolly) +
        stroke * 0.073 -
        0.38 * reveal,
      MathUtils.lerp(6.46 * dolly, 7.54, display) +
        stroke * ((feed?.tray ?? 6.58) - 6.58),
    );
    return yaw;
  }
}

// Composition has an independent clock and framing. The arm and book
// still use the same pose solver and the same WebGL scene.
export class ArchiveShot extends ArchiveView {
  constructor(public time: number) {
    super();
  }
  zoom(factor: number) {
    this.lens.change(factor);
  }
}
