import { MathUtils } from "three";
import type { Walker } from "./movement";
import type { explorer } from "./visitorModel";
import type { WhaleSight } from "./cloud-whale";

const { clamp, lerp, smootherstep: smooth } = MathUtils;

// The approaching breath reserves a pause in the ambient monologue.
// A cue exists for this frame only, never in a queue behind another view.
export type WhaleCue = "rising" | "breath";

export class WhaleGlance {
  sighting?: WhaleSight;
  cue?: WhaleCue;
  private eyes = 0;
  private chin = 0;
  private yaw = 0;
  private pitch = 0;

  get active() {
    return !!(this.cue || this.eyes || this.chin);
  }
  reset() {
    this.eyes = this.chin = this.yaw = this.pitch = 0;
    this.cue = undefined;
  }

  follow(
    rig: ReturnType<typeof explorer>,
    walker: Walker,
    dt: number,
    still: boolean,
    holdingHair = 0,
  ) {
    this.cue = undefined;
    const sight = this.sighting;
    if (!sight && !this.chin && !this.eyes) return;
    const { head, torso, gaze, mood } = rig;
    const { x, z } = walker.pose;
    // She can turn towards the railing without steering the walker.
    const heading = rig.body.rotation.y;
    let focus = 0;
    if (sight && still) {
      const dx = sight.position.x - x,
        dz = sight.position.z - z;
      const angle = Math.atan2(dx, dz) - heading;
      const facing = Math.atan2(Math.sin(angle), Math.cos(angle));
      // Ignore a breach behind her. Ease out near the edge rather than
      // turning the character or steering the camera to chase it.
      const front = 1 - smooth(Math.abs(facing), 0.85, 1.42);
      if (front > 0.45) {
        if (sight.breath) this.cue = "breath";
        else if (sight.since < 0) this.cue = "rising";
      }
      const t = sight.since;
      focus = front * smooth(t, -0.24, 0.04) * (1 - smooth(t, 3.05, 3.68));
      if (focus > 0) {
        this.yaw = clamp(facing, -1, 1);
        const height = sight.position.y - rig.body.position.y - 1.62;
        this.pitch = clamp(Math.atan2(height, Math.hypot(dx, dz)), -0.06, 0.48);
      }
    }
    if (!focus && !this.eyes && !this.chin) return;
    const step = clamp(dt, 0, 0.1);
    this.eyes = lerp(this.eyes, focus, 1 - Math.exp(-26 * step));
    this.chin = lerp(
      this.chin,
      this.eyes,
      1 - Math.exp(-(still ? 9 : 24) * step),
    );
    if (!focus && this.chin + this.eyes < 0.0001) {
      this.reset();
      return;
    }
    // Briefly glance over the journal, then let the eyes find the page
    // before lowering the chin. Preserve blinks, lips, wrists and book.
    const target = 0.62 * this.yaw - torso.rotation.y;
    const lift = -0.76 * this.pitch - torso.rotation.x;
    // Keep the eyes tracking a breach while the palm rests at the temple.
    const turn = this.chin * (1 - holdingHair);
    head.rotation.set(
      lerp(head.rotation.x, lift, turn),
      lerp(head.rotation.y, target, turn),
      lerp(head.rotation.z, -0.053, turn),
    );
    gaze.x = lerp(
      gaze.x,
      clamp(1.9 * (this.yaw - torso.rotation.y - head.rotation.y), -1, 1),
      this.eyes,
    );
    gaze.y = lerp(gaze.y, clamp(0.24 + 1.4 * this.pitch, 0, 0.85), this.eyes);
    mood.x = lerp(mood.x, Math.max(mood.x, 0.69), this.chin);
    mood.z = Math.max(mood.z, 0.72 * this.eyes * (1 - 0.55 * this.chin));
  }
}
