import * as T from "three";
import type { explorer } from "./visitorModel";
import type { Walker } from "./movement";
import { centralReach, perimeter } from "./deck-bounds";

const { smootherstep: smooth, lerp } = T.MathUtils;
type Rig = ReturnType<typeof explorer>;

// A two-page spread in one small, unlit draw. The dark binding, gold
// corners, cream folios and lines of ink are visible even at walking zoom.
function journal() {
  const pos: number[] = [],
    rgb: number[] = [];
  const ink = new T.Color();
  function panel(
    s: number,
    x: number,
    z: number,
    w: number,
    h: number,
    y: number,
    color: number,
  ) {
    ink.setHex(color);
    for (const k of [0, 1, 2, 2, 1, 3]) {
      const u = x + (k % 2) * w;
      pos.push(s * u, y + 0.27 * u, z + (k >> 1) * h);
      rgb.push(ink.r, ink.g, ink.b);
    }
  }
  for (const side of [-1, 1]) {
    panel(side, 0, -0.116, 0.156, 0.232, 0, 0x203254);
    panel(side, 0, -0.113, 0.152, 0.226, 0.002, 0xe5b86c);
    panel(side, 0, -0.109, 0.146, 0.218, 0.005, 0xffefcb);
    panel(side, 0.024, 0.069, 0.069, 0.013, 0.006, 0x986747);
    for (let i = 0; i < 9; i++)
      panel(
        side,
        0.024,
        0.047 - 0.015 * i,
        0.103 - 0.011 * ((i * i + 2) % 5),
        0.004,
        0.006,
        0x756169,
      );
    panel(side, 0.007, -0.14, 0.012, 0.069, 0.007, 0xb44532);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  const book = new T.Mesh(
    g,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  book.name = "Pocket journal";
  return book;
}

// Only the free walk owns these actions. Never change the collision
// capsule, navigation bearing or lens. No wall-clock timers while paused.
export class CompanionMoments {
  private age = 0;
  private clock = 0;
  private last?: Walker["pose"];
  private book?: ReturnType<typeof journal>;
  private readonly palm = new T.Vector3();
  private readonly other = new T.Vector3();
  reading = 0;
  clouds = 0;
  pet = 0;
  stroke = 0;
  enabled = false;
  welcome = 0;
  step(w: Walker, dt: number, eligible: boolean, reduce: boolean) {
    const reset = reduce || !this.enabled || this.last !== w.pose;
    this.last = w.pose;
    const delta = T.MathUtils.clamp(dt, 0, 0.1);
    if (reset) {
      this.clock =
        this.age =
        this.reading =
        this.clouds =
        this.pet =
        this.stroke =
          0;
      if (this.book) this.book.visible = false;
      return;
    }
    const active = eligible && !w.goal && !w.stick.x && !w.stick.z;
    this.clock += delta;
    const pet = active ? this.welcome : 0;
    this.age = active && !pet ? this.age + delta : 0;
    const t = this.age % 31;
    const radius = Math.hypot(w.pose.x, w.pose.z);
    const edge =
      radius > perimeter - 4 || Math.abs(radius - centralReach) < 3.2;
    const release = delta / 0.2;
    const page = smooth(t, 13, 14.3) * (1 - smooth(t, 20, 21.25));
    const sky = smooth(t, 4.8, 6.4) * (1 - smooth(t, 10, 11.6));
    this.reading = Math.max(this.reading - release, page);
    this.clouds = Math.max(this.clouds - release, edge ? sky : 0);
    this.pet = Math.max(this.pet - release, pet);
    this.stroke = this.pet * Math.sin(this.clock * 4.8);
  }
  pose(rig: Rig) {
    const { head, torso, limbs, gaze, mood } = rig;
    const read = this.reading,
      pet = this.pet,
      sky = this.clouds;
    if (this.book) this.book.visible = false;
    if (!read && !pet && !sky) return;
    const amount = Math.max(read, sky, pet);
    // Brace over planted feet. A shifting shoulder would move the palm
    // away from the cat with each idle weight transfer.
    torso.rotation.y *= 1 - pet;
    torso.rotation.z *= 1 - pet;
    head.rotation.x = lerp(head.rotation.x, 0.44, read);
    head.rotation.x = lerp(head.rotation.x, -0.31, sky);
    head.rotation.x = lerp(head.rotation.x, 0.26, pet);
    head.rotation.y = lerp(head.rotation.y, 0.22, pet);
    gaze.y = lerp(gaze.y, sky * 0.66 - read * 0.76 - pet * 0.51, amount);
    gaze.x = lerp(
      gaze.x,
      read * 0.38 * Math.sin(this.age * 3.6) + 0.34 * pet,
      amount,
    );
    mood.x = lerp(mood.x, 0.52 + 0.19 * pet, amount);
    for (let i = 0; i < 2; i++) {
      const { arm, forearm, s } = limbs[i];
      arm.rotation.x = lerp(arm.rotation.x, -0.43, read);
      arm.rotation.z = lerp(arm.rotation.z, -s * 0.065, read);
      forearm.rotation.x = lerp(forearm.rotation.x, -1.51, read);
      forearm.rotation.y = lerp(forearm.rotation.y, 0.94 * s, read);
      forearm.rotation.z = lerp(forearm.rotation.z, -s * 0.23, read);
      arm.rotation.z = lerp(arm.rotation.z, s * 0.94, sky);
      arm.rotation.x = lerp(arm.rotation.x, -0.26, sky);
      forearm.rotation.x = lerp(forearm.rotation.x, -0.37, sky);
      if (s > 0) {
        arm.rotation.x = lerp(arm.rotation.x, -1.1 + 0.097 * this.stroke, pet);
        arm.rotation.z = lerp(arm.rotation.z, 0.2, pet);
        forearm.rotation.x = lerp(
          forearm.rotation.x,
          -0.7 - 0.136 * this.stroke,
          pet,
        );
        forearm.rotation.y = lerp(forearm.rotation.y, -0.34, pet);
      }
      const hand = rig.hands[i],
        digits = rig.fingers[i];
      const open = Math.max(sky, read, s > 0 ? pet : 0);
      hand.z = lerp(hand.z, 0.102 - 0.058 * read, open);
      hand.y = lerp(hand.y, 0.12 * sky - 0.048 * this.stroke, open);
      hand.w *= 1 - open;
      hand.x = lerp(hand.x, -0.1, open);
      digits.multiplyScalar(1 - 0.91 * open);
      digits.x += 0.18 * read;
      digits.y += 0.13 * read;
      digits.z += 0.08 * read;
    }
    if (read > 0.06) {
      if (!this.book) {
        this.book = journal();
        rig.body.add(this.book);
      }
      const book = this.book;
      book.visible = true;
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
      book.position.y += 0.012;
      book.rotation.set(
        -0.55,
        torso.rotation.y,
        0.032 * Math.sin(this.age * 2),
        "YXZ",
      );
      const size = smooth(read, 0.06, 0.88);
      book.scale.set(size * size, size, size);
    }
  }
}
