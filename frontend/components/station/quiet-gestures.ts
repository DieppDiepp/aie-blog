import * as T from "three";
import type { explorer } from "./visitorModel";
import type { Walker } from "./movement";
import { PalmReach } from "./palm-reach";
import { RailContact, gripY, gripRadius, gripOffset } from "./rail-contact";

type Rig = ReturnType<typeof explorer>;
const { smootherstep: smooth, lerp } = T.MathUtils;

// Only the free-walk idle owns these gestures. The book follows the
// normal two-hand hold before the free hand lifts to cover the yawn.
export class QuietGestures {
  private reach = new PalmReach();
  private rail = new RailContact();
  private inverse = new T.Quaternion();
  private curl = new T.Vector4();
  private gust = 0;
  private side = 0;
  private wait = 0;
  private pageTime = 0;
  lean = 0;
  hair = 0;
  hairCue = false;
  tired = 0;
  // Signed pressure reaches the temple only in the last part of
  // the approach, then lifts before the wrist swings back down.
  get temple() {
    return this.hair > 0.78 ? this.side * smooth(this.hair, 0.78, 1) : 0;
  }
  clear() {
    this.hairCue = false;
    this.pageTime =
      this.gust =
      this.side =
      this.wait =
      this.lean =
      this.hair =
      this.tired =
        0;
  }
  step(
    w: Walker,
    t: number,
    dt: number,
    wind: number,
    active: boolean,
    speaking: boolean,
  ) {
    const release = dt / 0.19;
    this.wait = Math.max(0, this.wait - dt);
    const atRail = active && t > 0.24 && t < 7.6 && this.rail.find(w.pose);
    this.lean = Math.max(
      this.lean - release,
      atRail ? smooth(t, 0.55, 1.72) * (1 - smooth(t, 6.45, 7.56)) : 0,
    );
    const free = active && !atRail && t >= 0.36 && t < 7.67;
    if (dt > 0 && free && !this.wait && t < 5.18 && Math.abs(wind) > 0.69) {
      this.side = Math.sign(wind);
      this.gust = 0;
      this.wait = 8;
    }
    this.gust += dt;
    const hold =
      free && this.side
        ? smooth(this.gust, 0, 0.91) * (1 - smooth(this.gust, 1.44, 2.41))
        : 0;
    // One frame as the wrist reaches the temple. Never replay a missed
    // cue when speech, photo mode or a competing gesture ends.
    this.hairCue = dt > 0 && !speaking && this.hair < 0.78 && hold >= 0.78;
    this.hair = Math.max(this.hair - release, hold);
    if (active) this.pageTime = t;
    const tired =
      active && !speaking
        ? smooth(t, 17.65, 18.29) * (1 - smooth(t, 19.63, 20.26))
        : 0;
    this.tired = Math.max(this.tired - release, tired);
  }
  pose(rig: Rig, t: number) {
    const { lean, reach, hair, tired } = this;
    if (!lean && !hair && !tired) return;
    const { torso, body, head, gaze, mood, limbs, hands, fingers } = rig;
    if (lean) {
      body.rotation.y += this.rail.turn * lean;
      // Shift weight farther over the rail if the shoes stopped short.
      const setback = this.rail.gap - gripOffset;
      const bend = 0.49 + 1.3 * setback;
      torso.rotation.set(
        lerp(torso.rotation.x, bend, lean),
        torso.rotation.y * (1 - lean),
        torso.rotation.z * (1 - lean),
      );
      head.rotation.set(
        lerp(head.rotation.x, -bend - 0.096 + 0.031 * Math.sin(t * 1.6), lean),
        lerp(head.rotation.y, 0.17 * Math.sin(t * 0.88), lean),
        lerp(head.rotation.z, -0.052, lean),
      );
      gaze.y = lerp(gaze.y, 0.22, lean);
      gaze.x = lerp(gaze.x, 0.28 * Math.sin(t * 0.88 + 0.4), lean);
      // Lift the wrist over the rail on the way in and out. Solve for
      // the heel of the hand, then roll the fingers over the far edge.
      // Finish the reach before shifting the last bit of weight.
      const lift = 4 * lean * (1 - lean),
        brace = smooth(lean, 0, 0.91);
      const wrist = 1.355 - 0.92 * setback;
      this.inverse.copy(torso.quaternion).invert();
      for (let i = 0; i < limbs.length; i++) {
        const limb = limbs[i],
          s = limb.s;
        reach.target
          .set(
            s * 0.192,
            (gripY + gripRadius + 0.013 + 0.164 * lift - body.position.y) /
              body.scale.y,
            this.rail.gap - 0.008 - 0.06 * lift,
          )
          .sub(torso.position)
          .applyQuaternion(this.inverse)
          .divide(torso.scale);
        reach.pole.set(s * 0.4, -1, -0.38);
        reach.place(limb, brace, -s * 1.48, 0.335);
        hands[i].lerp(this.curl.set(-0.07, 0.13, 0.064, wrist), brace);
        fingers[i].lerp(this.curl.set(0.79, 0.71, 0.64, 0.52), brace);
      }
      return;
    }
    const side = hair ? this.side : -1;
    const i = limbs[0].s === side ? 0 : 1;
    const amount = hair || tired;
    const page = this.pageTime;
    const rub = tired ? smooth(page, 18.62, 19.06) : 0;
    if (tired) {
      const yawn =
        smooth(page, 17.92, 18.29) * (1 - smooth(page, 18.52, 18.99));
      const rubBeat = Math.sin((page - 19.04) * 17) * rub;
      mood.w = lerp(mood.w, 0.79 * yawn, tired);
      mood.x = lerp(mood.x, 0.12 + 0.27 * rub, tired);
      gaze.z = Math.max(gaze.z, Math.round(4 * smooth(tired, 0.24, 0.94)));
      // Let the reader turn away from the guide before her fingers
      // arrive. The hand closes as it travels up to the eyelid.
      head.rotation.set(
        head.rotation.x + tired * (-0.21 * yawn + 0.079 * rub),
        lerp(head.rotation.y, 0.06 - 0.092 * rub, tired),
        lerp(head.rotation.z, side * (0.054 + 0.046 * rub), tired),
      );
      reach.target.set(
        side * lerp(0.026, 0.064 + 0.009 * rubBeat, rub),
        lerp(0.058, 0.132 + 0.006 * rubBeat, rub),
        // Clear the nose on the way up, then follow the curve of the
        // cheek under the closed lid instead of cutting through it.
        0.194 + 0.005 * rub + 0.032 * rub * (1 - rub) - 0.003 * rubBeat,
      );
    } else {
      head.rotation.set(
        head.rotation.x,
        lerp(head.rotation.y, side * 0.132, hair),
        lerp(head.rotation.z, -side * 0.108, hair),
      );
      gaze.x = lerp(gaze.x, side * 0.45, hair);
      reach.target.set(
        side * (0.177 + 0.03 * (1 - hair)),
        0.176 + 0.016 * Math.cos(3 * this.gust),
        0.162,
      );
    }
    reach.target
      .multiply(head.scale)
      .applyQuaternion(head.quaternion)
      .add(head.position);
    reach.pole.set(side * (hair ? 0.62 : 0.68), -1, 0.46);
    reach.place(
      limbs[i],
      amount,
      side * (hair ? 0.74 : 0.79 + 0.17 * rub),
      hair ? 0.365 : 0.38,
    );
    hands[i].lerp(
      hair
        ? this.curl.set(0.16, -0.21, 0.091, 0.15)
        : this.curl.set(0.23, 0.03, 0.078 - 0.03 * rub, 0.018),
      amount,
    );
    const curl = hair ? 0.09 : 0.18 + rub * 0.72;
    fingers[i].lerp(
      this.curl.set(curl + 0.12, curl + 0.06, curl, curl - 0.05),
      amount,
    );
  }
}
