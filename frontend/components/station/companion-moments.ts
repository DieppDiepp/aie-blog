import * as T from "three";
import { QuietGestures } from "./quiet-gestures";
import { WhaleGlance } from "./whale-glance";
import { Waltz } from "./waltz";
import { journal } from "./pocket-journal";
import type { Entry } from "./zones";
import type { explorer } from "./visitorModel";
import type { Walker } from "./movement";
import { centralReach, perimeter } from "./deck-bounds";

const { smootherstep: smooth, lerp } = T.MathUtils;
type Rig = ReturnType<typeof explorer>;

// Free walking can trigger spontaneous moments. The fitting room may
// also request the solo alone. Neither path steers the walker or lens.
export class CompanionMoments {
  readonly waltz = new Waltz();
  readonly quiet = new QuietGestures();
  readonly whale = new WhaleGlance();
  solo = false;
  private age = 0;
  private manual = false;
  private yielding = false;
  private clock = 0;
  private last?: Walker["pose"];
  private book?: ReturnType<typeof journal>;
  private readonly palm = new T.Vector3();
  private readonly other = new T.Vector3();
  pocket?: { entry: Entry; amount: number };
  get volume() {
    return this.book;
  }
  // Only the walking clock can anticipate a first issue. The fitting
  // room, a manual pickup and reduced motion never start speculative work.
  get preparingJournal() {
    return !this.solo && !this.pocket && this.age >= 6.5 && this.age < 8;
  }
  carryJournal(rig: Rig) {
    if (!this.book) {
      this.book = journal();
      this.book.visible = false;
      rig.body.add(this.book);
    }
    return this.book;
  }
  reading = 0;
  clouds = 0;
  pet = 0;
  stroke = 0;
  article?: () => Entry | undefined;
  enabled = false;
  welcome = 0;
  company?: Readonly<{
    lift: number;
    reach: number;
    tuck: number;
    reply: number;
  }>;
  step(
    w: Walker,
    dt: number,
    eligible: boolean,
    reduce: boolean,
    turn = 0,
    lead = 0,
    speaking = false,
    wind = 0,
  ) {
    const manual = w.dance.busy;
    const delta = T.MathUtils.clamp(dt, 0, 0.1);
    const moved = this.last !== w.pose;
    this.last = w.pose;
    if (this.pocket) {
      this.quiet.clear();
      this.age = 0;
      this.manual = this.yielding = false;
      if (reduce) this.waltz.step(-1, 0, true);
      else this.waltz.release(delta, turn, lead);
      this.reading = this.pocket.amount;
      const release = reduce ? 1 : delta / 0.2;
      this.pet = Math.max(0, this.pet - release);
      this.clouds = Math.max(0, this.clouds - release);
      this.stroke = 0;
      return;
    }
    if (moved || (!manual && (reduce || !this.enabled))) {
      this.quiet.clear();
      // No spontaneous gestures indoors, but a manually triggered
      // turn still gets to land. Never carry it across a teleport.
      this.yielding =
        !moved &&
        !reduce &&
        (this.manual || this.yielding) &&
        this.waltz.weight > 0;
      this.manual = false;
      if (this.yielding) this.waltz.release(delta, turn, lead);
      else this.waltz.step(-1, 0, true);
      this.clock =
        this.age =
        this.reading =
        this.clouds =
        this.pet =
        this.stroke =
          0;
      if (this.book) this.book.visible = false;
      if (!manual) return;
    }
    const active = !manual && eligible && !w.goal && !w.stick.x && !w.stick.z;
    this.clock += delta;
    const pet = active ? this.welcome : 0;
    // The first voice line can start at exactly eight seconds. Keep
    // reading through speech. After the book closes, a spoken cue can
    // still interrupt the solo and reset it before the next turn.
    const interrupt = speaking && this.age % 31 >= 21.25;
    this.age = active && !pet && !interrupt ? this.age + delta : 0;
    const t = this.age % 31;
    this.quiet.step(
      w,
      t,
      delta,
      wind,
      active && !pet && !this.solo && !reduce,
      speaking,
    );
    const radius = Math.hypot(w.pose.x, w.pose.z);
    const edge =
      radius > perimeter - 4 || Math.abs(radius - centralReach) < 3.2;
    if (this.solo) {
      this.waltz.step(this.age % 9, delta, false);
      return;
    }
    // One phrase after the journal, on alternate cycles. Leave room
    // for the first spoken line and keep clear of the lookout ledge.
    // Let an automatic spin unwind before the first requested gesture.
    if (manual && !this.manual) this.yielding = this.waltz.weight > 0;
    this.manual = manual;
    if (manual && this.yielding) {
      this.waltz.step(-1, delta, reduce);
      this.yielding = this.waltz.weight > 0;
    } else if (manual) {
      this.waltz.step(w.dance.time, delta, false, w.dance.weight, reduce);
    } else if (active && !edge && !pet && !speaking) {
      this.waltz.step((this.age % 62) - 22, delta, false);
    } else {
      this.waltz.release(delta, turn, lead);
    }
    const release = delta / 0.2;
    // Bring both hands up together. The cover appears at 6% of the
    // reach, eight seconds into a quiet spell, including at the rail.
    const page = smooth(t, 7.75, 8.95) * (1 - smooth(t, 20, 21.25));
    // The inner end of a bridge also belongs to the cloud lookout.
    // Keep both arms with the rail until the last fingertip lifts.
    const sky =
      edge && !this.quiet.lean
        ? smooth(t, 4.1, 5.4) * (1 - smooth(t, 6.55, 7.55))
        : 0;
    this.reading = Math.max(this.reading - release, page);
    this.clouds = Math.max(this.clouds - release, sky);
    this.pet = Math.max(this.pet - release, pet);
    this.stroke = this.pet * Math.sin(this.clock * 4.8);
  }
  pose(rig: Rig) {
    this.waltz.pose(rig);
    const { head, torso, limbs, gaze, mood } = rig;
    const read = this.reading,
      pet = this.pet,
      sky = this.clouds;
    if (this.book && read <= 0.06) this.book.visible = false;
    if (!read && !pet && !sky) return this.quiet.pose(rig, this.age % 31);
    const amount = Math.max(read, sky, pet);
    // Brace over planted feet. A shifting shoulder would move the palm
    // away from the cat with each idle weight transfer.
    torso.rotation.y *= 1 - pet;
    torso.rotation.z *= 1 - pet;
    head.rotation.x = lerp(
      head.rotation.x,
      0.14 + 0.015 * Math.sin(this.age * 1.48),
      read,
    );
    head.rotation.x = lerp(head.rotation.x, -0.31, sky);
    head.rotation.x = lerp(head.rotation.x, 0.26, pet);
    head.rotation.y = lerp(head.rotation.y, 0.22, pet);
    gaze.y = lerp(gaze.y, sky * 0.66 - read * 0.94 - pet * 0.51, amount);
    gaze.x = lerp(
      gaze.x,
      read * 0.38 * Math.sin(this.age * 3.6) + 0.34 * pet,
      amount,
    );
    mood.x = lerp(mood.x, 0.52 + 0.19 * pet, amount);
    // The shoulders carry the book together, then the fingers change
    // grip one hand at a time as the gaze returns to the page.
    const breath = this.age * 1.64;
    const t = this.age % 31;
    const shift = smooth(t, 15.45, 16.2) * (1 - smooth(t, 16.55, 17.42));
    const trail = Math.cos(this.clock * 4.8);
    for (let i = 0; i < 2; i++) {
      const { arm, forearm, s } = limbs[i];
      const turn = Math.sin(breath - 0.85 * s);
      const adjust =
        s > 0 ? shift : smooth(t, 16.4, 17.2) * (1 - smooth(t, 17.6, 18.45));
      arm.rotation.x = lerp(
        arm.rotation.x,
        -0.64 + 0.04 * Math.sin(breath) + 0.04 * adjust,
        read,
      );
      arm.rotation.z = lerp(arm.rotation.z, -s * (0.065 + 0.018 * turn), read);
      forearm.rotation.x = lerp(
        forearm.rotation.x,
        -1.69 - 0.048 * Math.sin(breath - 0.78) - 0.077 * adjust,
        read,
      );
      forearm.rotation.y = lerp(
        forearm.rotation.y,
        s * (0.94 + 0.11 * turn + 0.21 * adjust),
        read,
      );
      forearm.rotation.z = lerp(
        forearm.rotation.z,
        -s * (0.23 - 0.035 * turn),
        read,
      );
      arm.rotation.z = lerp(arm.rotation.z, s * (0.94 + 0.09 * turn), sky);
      arm.rotation.x = lerp(arm.rotation.x, -0.26 + 0.12 * turn, sky);
      forearm.rotation.x = lerp(
        forearm.rotation.x,
        -0.37 - 0.15 * Math.sin(breath - 0.85 * s - 0.8),
        sky,
      );
      forearm.rotation.y = lerp(
        forearm.rotation.y,
        s * (0.37 + 0.31 * turn),
        sky,
      );
      if (s > 0) {
        // Transfer the spine to the supporting hand before lifting the
        // other. Lower the book outside the elbow's sweep.
        arm.rotation.z += 0.34 * this.quiet.tired;
        forearm.rotation.x += 0.69 * this.quiet.tired;
        arm.rotation.x = lerp(arm.rotation.x, -1.14 + 0.097 * this.stroke, pet);
        arm.rotation.z = lerp(arm.rotation.z, 0.2, pet);
        forearm.rotation.x = lerp(
          forearm.rotation.x,
          -0.7 - 0.136 * this.stroke,
          pet,
        );
        forearm.rotation.y = lerp(
          forearm.rotation.y,
          -0.34 + 0.15 * trail,
          pet,
        );
      } else {
        // Meet the near pleat before lowering the hand down the lap.
        const brace = smooth(pet, 0, 0.82);
        arm.rotation.x = lerp(
          arm.rotation.x,
          -0.46 - 0.2 * pet + 0.026 * trail,
          brace,
        );
        arm.rotation.z = lerp(arm.rotation.z, 0.19, brace);
        forearm.rotation.x = lerp(
          forearm.rotation.x,
          -1.47 + 0.47 * pet - 0.04 * trail,
          brace,
        );
        forearm.rotation.y = lerp(
          forearm.rotation.y,
          -1.16 + 0.1 * this.stroke,
          brace,
        );
      }
      const hand = rig.hands[i],
        digits = rig.fingers[i];
      const stroke = s > 0 ? this.stroke : -0.42 * this.stroke;
      const float = sky * Math.sin(breath - 1.2 - s * 0.85);
      const thumb = read * adjust;
      hand.z =
        lerp(hand.z, 0.102 - 0.058 * read, amount) +
        0.063 * thumb +
        0.02 * float +
        0.018 * stroke;
      hand.y =
        lerp(hand.y, 0.12 * sky, amount) -
        0.056 * stroke +
        0.094 * float -
        0.08 * thumb;
      hand.w =
        hand.w * (1 - amount) +
        0.075 * stroke +
        0.11 * float +
        0.067 * read * turn;
      hand.x =
        lerp(hand.x, -0.1, amount) +
        0.105 * stroke +
        0.1 * float -
        0.12 * thumb;
      digits.multiplyScalar(1 - 0.91 * amount);
      digits.x +=
        0.18 * read + 0.18 * sky + 0.17 * pet + 0.13 * stroke + 0.13 * float;
      digits.y +=
        0.13 * read +
        0.11 * sky +
        0.1 * pet +
        0.1 * stroke +
        0.1 * float -
        0.04 * thumb;
      digits.z +=
        0.08 * read +
        0.045 * pet +
        0.068 * stroke +
        0.07 * float -
        0.13 * thumb;
      digits.w +=
        0.045 * read - 0.062 * sky - 0.072 * pet + 0.04 * stroke - 0.2 * thumb;
    }
    if (read > 0.06) {
      const book = this.carryJournal(rig);
      // The reading log can change while the cover is still hidden.
      if (this.pocket || !book.visible)
        book.open(this.pocket?.entry ?? this.article?.());
      book.visible = true;
      book.material.color.copy(rig.face.material.color);
      // Follow both wrists in the traveller's frame. Do not inherit
      // the nonuniform sleeve scale or the bob of the walking camera.
      torso.updateMatrix();
      for (let i = 0; i < 2; i++) {
        const { arm, forearm } = limbs[i];
        arm.updateMatrix();
        forearm.updateMatrix();
        (i ? this.palm : this.other)
          .set(0, -0.394, 0)
          .applyMatrix4(forearm.matrix)
          .applyMatrix4(arm.matrix)
          .applyMatrix4(torso.matrix);
      }
      book.position.lerpVectors(this.palm, this.other, 0.5);
      // Seat the lower outer corners in the palms and keep the printed
      // side above the fingertips as one wrist rolls ahead of the other.
      book.rotation.set(
        -0.79,
        Math.atan2(this.other.z - this.palm.z, this.palm.x - this.other.x),
        Math.atan2(this.palm.y - this.other.y, this.palm.x - this.other.x),
        "YXZ",
      );
      book.translateY(0.025);
      book.translateZ(0.05);
      const shiftBook = this.quiet.tired;
      if (shiftBook) {
        book.position.lerp(this.palm, shiftBook);
        book.position.x -= 0.033 * shiftBook;
        book.position.y += 0.021 * shiftBook;
        book.position.z += 0.04 * shiftBook;
        book.rotation.set(
          lerp(book.rotation.x, -0.48, shiftBook),
          lerp(book.rotation.y, -0.22, shiftBook),
          lerp(book.rotation.z, -0.19, shiftBook),
          "YXZ",
        );
      }
      const size = smooth(read, 0.06, 0.88);
      book.scale.set(size * size, size, size);
    }
    this.quiet.pose(rig, t);
  }
}
