import { MathUtils, Vector4, Vector3, type Euler } from "three";
import type { Position, Walker } from "./movement";
import { piano } from "./piano-place";
import { table } from "./chess-place";
import { zones, type Room } from "./zones";
import { elderRadius } from "./deck-bounds";

type Subject = Position | Room | "chess" | "piano" | "grove" | null;
const tree = { x: 0, z: -elderRadius };
const { smoothstep, clamp, lerp } = MathUtils;

// Use the same target selected for F. Looking back over the shoulder
// shouldn't re-trigger a greeting or affect the player's bearing.
export class Reactions {
  private target?: Position;
  voice = 0;
  private rest = 0;
  private person = false;
  private elevation = 0;
  private age = 0;
  private attention = 0;
  private bearing = 0;
  private tilt = 0;
  private nod = 0;
  private turn = 0;
  private pitch = 0;
  constructor(private readonly mood: Vector4) {}
  notice(subject: Subject) {
    this.target =
      typeof subject !== "string"
        ? (subject ?? undefined)
        : subject === "grove"
          ? tree
          : subject === "piano"
            ? piano
            : subject === "chess"
              ? table
              : zones.find((z) => z.id === subject);
    this.person = !!subject && typeof subject !== "string";
    this.elevation = this.person
      ? 0
      : subject === "chess" || subject === "piano"
        ? -0.55
        : subject === "grove" || subject === "sky"
          ? 0.65
          : subject === "core"
            ? 0.36
            : 0.17;
    this.age = 0;
  }
  clear() {
    this.rest = 0;
    this.age = 0;
    this.attention =
      this.bearing =
      this.nod =
      this.tilt =
      this.turn =
      this.pitch =
        0;
    this.mood.set(0, 0, 0, 0);
  }
  step(
    w: Walker,
    dt: number,
    reduced: boolean,
    eyes: Vector3,
    head: Euler,
    reply: number,
  ) {
    if (reduced) {
      this.clear();
      return;
    }
    const m = this.mood,
      s = w.sword;
    const ease = (rate: number) => 1 - Math.exp(-rate * Math.min(0.1, dt));
    const { x, z, heading } = w.pose;
    const canLook = !s.busy && !w.airborne && !w.dashing;
    let amount = 0;
    if (this.target && canLook) {
      const angle = Math.atan2(this.target.x - x, this.target.z - z) - heading;
      const rel = Math.atan2(Math.sin(angle), Math.cos(angle));
      const weight =
        (1 - smoothstep(Math.abs(rel), 1.1, 2.04)) *
        (1 - smoothstep(w.speed, 1, 7));
      if (weight > 0.1) this.age += dt;
      amount = weight * (1 - 0.67 * smoothstep(this.age, 1.12, 2.6));
      this.bearing = lerp(this.bearing, clamp(rel, -1, 1), ease(19));
      this.tilt = lerp(this.tilt, this.elevation, ease(15));
    }
    this.attention = lerp(this.attention, amount, ease(canLook ? 11 : 25));
    const cue = this.attention;
    const greeting = this.target && this.person ? cue : 0;
    const wonder = this.target && !this.person ? cue : 0;
    this.turn = lerp(this.turn, this.bearing * cue * 0.47, ease(9));
    this.pitch = lerp(this.pitch, -this.tilt * cue * 0.34, ease(10));
    this.nod = lerp(
      this.nod,
      greeting *
        smoothstep(this.age, 0.12, 0.34) *
        (1 - smoothstep(this.age, 0.34, 0.69)),
      ease(17),
    );
    head.y += this.turn - 0.55 * cue * head.y;
    head.x += this.pitch + this.nod * 0.116;
    head.z += 0.071 * cue - 0.052 * reply;
    eyes.x = lerp(eyes.x, clamp(1.62 * (this.bearing - this.turn), -1, 1), cue);
    eyes.y = lerp(eyes.y, this.tilt, cue);
    // Smile on recognition, raise the brows in discovery, then soften
    // again. A cut starts with concentration and ends with a quiet smile.
    const attack = s.move
      ? 0.64 + 0.36 * Math.sin(Math.PI * s.phase)
      : s.drawn * 0.37;
    const focus = Math.max(
      attack,
      w.dashing ? 0.88 : Math.min(0.35, w.speed * 0.046),
    );
    // Smile just after catching the viewer's eye. On the second breath
    // soften the eyelids and look up before the wrist begins to rise.
    this.rest = canLook && w.speed < 0.1 ? this.rest + Math.min(0.1, dt) : 0;
    const t = this.rest % 17.4;
    const easeIn = smoothstep(t, 0.65, 1.8) * (1 - smoothstep(t, 2.35, 3.65));
    const lift = smoothstep(t, 8.15, 9.35) * (1 - smoothstep(t, 10.3, 11.8));
    const alone = (1 - cue) * (1 - focus);
    const speech = this.voice * (1 - focus);
    const delight =
      (1 - focus) *
      Math.max(
        alone * (0.46 * easeIn + 0.52 * lift),
        0.23 * speech,
        greeting,
        0.76 * reply,
        0.31 * wonder,
        s.holdingPose ? 0.71 : 0,
      );
    const surprise = Math.max(
      wonder * (1 - smoothstep(this.age, 0.48, 1.44)),
      w.airborne ? 0.52 : 0,
      0.39 * alone * lift,
      0.19 * speech,
    );
    const opening = clamp(
      0.75 * surprise + 0.66 * this.nod + 0.46 * reply,
      0,
      1,
    );
    head.x += 0.021 * alone * (easeIn - lift) + 0.019 * speech;
    head.z -= 0.035 * alone * easeIn;
    eyes.y += alone * lift * 0.25;
    const k = ease(12);
    m.set(
      lerp(m.x, delight, k),
      lerp(m.y, focus, k),
      lerp(m.z, surprise, k),
      lerp(
        m.w,
        Math.max(opening, 0.94 * speech),
        this.voice ? ease(33) : ease(18),
      ),
    );
  }
}
