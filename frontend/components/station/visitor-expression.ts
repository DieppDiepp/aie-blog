import { MathUtils, Vector4, Vector3, type Euler } from "three";
import { lidFrame } from "./visitor-glance";
import type { RestPose } from "./visitor-rest";
import type { Line, Phrase } from "./aside";
import type { Position, Walker } from "./movement";
import { piano } from "./piano-place";
import { table } from "./chess-place";
import { zones, type Room } from "./zones";
import { elderRadius } from "./deck-bounds";

type Subject = Position | Room | "chess" | "piano" | "grove" | null;
const tree = { x: 0, z: -elderRadius };
const { smoothstep, clamp, lerp } = MathUtils;

// The turn of thought in each recording, as a fraction of its duration.
// Eyes find the subject of the first clause, then shift ahead of the
// chin for the answer. Positive elevations look above the horizon.
type Delivery = {
  turn: number;
  from: number;
  to: number;
  tilt: number;
  brow: number;
  smile: number;
};
// prettier-ignore
const readings: Record<Line, Delivery> = {
  signal: { turn: 0.48, from: 0.33, to: 0.02, tilt: -0.083, brow: 0.68, smile: 0.74 },
  core:   { turn: 0.54, from: -0.55, to: -0.23, tilt: 0.075, brow: 0.66, smile: 0.23 },
  sky:    { turn: 0.39, from: 0.28, to: 0.81, tilt: -0.078, brow: 0.42, smile: 0.32 },
  lab:    { turn: 0.3, from: -0.29, to: 0.23, tilt: 0.053, brow: 0.36, smile: 0.66 },
  desk:   { turn: 0.54, from: -0.52, to: 0.14, tilt: 0.105, brow: 0.39, smile: 0.45 },
  plaza:  { turn: 0.62, from: -0.39, to: -0.11, tilt: -0.071, brow: 0.27, smile: 0.65 },
  grove:  { turn: 0.39, from: 0.12, to: 0.77, tilt: 0.091, brow: 0.53, smile: 0.61 },
  chess:  { turn: 0.71, from: -0.62, to: -0.07, tilt: -0.11, brow: 0.26, smile: 0.42 },
  whale:  { turn: 0.29, from: 0.88, to: 0.47, tilt: -0.069, brow: 0.93, smile: 0.78 },
  wind:   { turn: 0.46, from: 0.24, to: -0.33, tilt: 0.114, brow: 0.47, smile: 0.49 },
  orbit:  { turn: 0.44, from: 0.78, to: 0.49, tilt: 0.092, brow: 0.59, smile: 0.2 },
  dance:  { turn: 0.35, from: -0.18, to: 0.52, tilt: -0.053, brow: 0.43, smile: 0.72 },
  piano:  { turn: 0.61, from: -0.51, to: 0.16, tilt: -0.096, brow: 0.37, smile: 0.73 },
};

// Use the same target selected for F. Looking back over the shoulder
// shouldn't re-trigger a greeting or affect the player's bearing.
export class Reactions {
  private target?: Position;
  voice?: Readonly<Phrase>;
  private sight = 0;
  private chin = 0;
  private lean = 0;
  // Layered poses write to mood.x after this pass. Keep the underlying
  // smile independent of how many frames the pose was sampled for.
  private smile = 0;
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
    this.sight = this.chin = this.lean = 0;
    this.smile = 0;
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
    rest?: RestPose,
    free = 1,
  ) {
    if (reduced) {
      this.clear();
      return;
    }
    const m = this.mood;
    const ease = (rate: number) => 1 - Math.exp(-rate * Math.min(0.1, dt));
    const { x, z, heading } = w.pose;
    const canLook = !w.dance.busy && !w.airborne && !w.dashing;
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
    const focus = w.dashing ? 0.88 : Math.min(0.35, w.speed * 0.046);
    // A tap can interrupt the hands for a fraction of a second. Read
    // their phase directly so the expression resumes with the gesture.
    const t = rest?.cycle ?? 0;
    const easeIn = smoothstep(t, 0.65, 1.8) * (1 - smoothstep(t, 2.35, 3.65));
    // The audio clock drives the two clauses, never the frame counter.
    // Filter the head separately so it won't bob to every syllable.
    const voice = this.voice;
    let look = 0,
      lean = 0,
      smile = 0,
      brow = 0,
      speaking = 0;
    if (voice && canLook) {
      const p = voice.progress,
        d = readings[voice.line];
      const weight =
        (1 - smoothstep(w.speed, 0.1, 3)) *
        smoothstep(p, 0, 0.09) *
        (1 - smoothstep(p, 0.84, 1));
      speaking = weight;
      const answer = smoothstep(p, d.turn - 0.07, d.turn + 0.09);
      look = weight * lerp(d.from, d.to, answer);
      lean = weight * d.tilt * answer;
      smile = weight * d.smile * (0.26 + 0.74 * answer);
      brow = weight * d.brow * (1 - 0.57 * answer);
    }
    if (voice || this.sight || this.chin || this.lean) {
      const rate = canLook ? 9 : 24;
      this.sight = lerp(this.sight, look, ease(24));
      this.chin = lerp(this.chin, this.sight, ease(rate));
      this.lean = lerp(this.lean, lean, ease(rate));
      if (
        !voice &&
        Math.abs(this.chin) + Math.abs(this.sight) + Math.abs(this.lean) <
          0.0001
      )
        this.sight = this.chin = this.lean = 0;
      head.x -= 0.21 * this.chin;
      head.z += this.lean;
    }
    const alone = (1 - cue) * (1 - focus);
    // Break eye contact before the knees bend. Meet the lens again on
    // the way up while the hands are still clasped behind the waist.
    const shy = (rest?.clasp ?? 0) * free * alone * (1 - speaking);
    const dip = rest?.dip ?? 0;
    if (shy > 0) {
      const away =
        smoothstep(t, 8.68, 9.11) * (1 - smoothstep(t, 10.04, 10.49));
      eyes.x = lerp(eyes.x, -0.52, shy * away);
      eyes.y = lerp(eyes.y, -0.47 - 0.15 * dip, shy * away);
      eyes.z = Math.max(eyes.z, Math.round(shy * lidFrame(t - 9.79)));
    }
    const delight =
      (1 - focus) *
      Math.max(
        alone * 0.46 * easeIn,
        shy * (0.46 + 0.25 * dip),
        smile,
        greeting,
        0.76 * reply,
        0.31 * wonder,
        w.dance.weight * 0.55,
      );
    const surprise = Math.max(
      wonder * (1 - smoothstep(this.age, 0.48, 1.44)),
      w.airborne ? 0.52 : 0,
      brow,
    );
    const opening = clamp(
      0.75 * surprise + 0.66 * this.nod + 0.46 * reply,
      0,
      1,
    );
    head.x += 0.021 * alone * easeIn;
    head.z -= 0.035 * alone * easeIn;
    eyes.y = clamp(
      eyes.y * (1 - Math.abs(this.sight)) + 0.8 * this.sight,
      -1,
      1,
    );
    const k = ease(12);
    this.smile = lerp(this.smile, delight, k);
    m.set(
      this.smile,
      lerp(m.y, focus, k),
      lerp(m.z, surprise, k),
      lerp(
        m.w,
        voice ? 0.94 * voice.mouth * (1 - 0.38 * focus) : opening,
        voice ? ease(60) : ease(18),
      ),
    );
  }
}
