import * as T from "three";
import { Walker } from "./movement";
import { explorer } from "./visitorModel";
import { swordTrail } from "./sword-trail";
import { CompanionMoments } from "./companion-moments";
import { animateVisitor } from "./visitor";
import { batchOutfit } from "./outfit";
import { disposeScene } from "./parts";
import type { Expression } from "./portrait-face";

export type Action = "idle" | "run" | "jump" | "dash" | "dance" | "waltz";
export type StageView = {
  action: Action;
  paused: boolean;
  near: boolean;
  zoom?: number;
  expression: Expression;
};
// Both displays use the rAF timestamp and a delay in milliseconds.
// Zero follows the display, Infinity parks until the next invalidation.
export type StageFrame = (renderer: T.WebGLRenderer, now: number) => number;
export type StageHost = (render: StageFrame | null) => void;
const sampleTime = {
  idle: 0,
  run: 0.31,
  jump: 0.295,
  dash: 0.153,
  dance: 0.52,
  waltz: 3.98,
};

// Run the same rig and ground solver on an isolated strip of open deck.
// Translate the strip after each step. Retain the exact ankle travel, but
// never receive a handle to the real player's position, keys or route.
export class ModelStand {
  readonly root = new T.Group();
  private strip = new T.Group();
  private actor = new T.Group();
  private walker!: Walker;
  private rig: ReturnType<typeof explorer>;
  private trail: ReturnType<typeof swordTrail>;
  private pose: ReturnType<typeof animateVisitor>;
  private readonly moments = new CompanionMoments();
  private time = 0;
  private nextDance = 0;
  private angle = -0.29;
  private mode: StageView;
  private focus = new T.Vector3();
  constructor(mode: StageView, wake?: () => void) {
    this.mode = mode;
    this.root.add(this.strip);
    this.strip.add(this.actor);
    this.rig = explorer(this.actor, wake, "stand");
    // Use the walking shader here too. The camera can orbit the whole
    // platform, so bind the current joint matrices at render time.
    batchOutfit(this.actor, this.rig.body, this.rig.fabric, "stand");
    this.moments.solo = true;
    this.pose = animateVisitor(this.rig, this.moments);
    this.trail = swordTrail(this.actor, this.rig.blade);
    this.restart();
  }
  apply(next: StageView) {
    const reset = this.mode.action !== next.action;
    const changed = this.mode.expression !== next.expression;
    this.mode = next;
    if (reset) this.restart();
    else if (changed) this.rig.express(next.expression);
  }
  turn(dx: number) {
    if (Number.isFinite(dx)) this.angle += dx;
    this.root.rotation.y = this.angle;
  }
  private restart() {
    this.time = 0;
    const w = (this.walker = new Walker({
      x: 0,
      z: 10,
      heading: 0,
      yaw: Math.PI,
    }));
    const { action, expression, paused } = this.mode;
    this.root.rotation.y = this.angle;
    this.rig.express(expression);
    this.moments.enabled = action === "waltz";
    this.step(0);
    if (action === "run") w.stick.z = -1;
    if (action === "jump") w.jump();
    if (action === "dash") w.dash();
    if (action === "dance") this.beginDance();
    // Reduced motion opens on a readable mid-action still. Only an
    // explicit press of Play starts a loop in that mode.
    if (paused) this.advance(sampleTime[action]);
  }
  private beginDance() {
    this.nextDance = this.time + 4.35;
    for (let i = 0; i < 5; i++) this.walker.sword.press();
  }
  private step(dt: number) {
    const w = this.walker;
    w.pose.z = this.rig.body.position.z = 10;
    w.pose.x = this.rig.body.position.x = 0;
    this.time += dt;
    w.step(dt);
    this.pose(w, this.time * 1000, dt, false, -this.angle);
    this.trail(w, dt, false);
    if (this.mode.expression !== "calm") {
      this.rig.gaze.set(0, 0, 0);
      this.rig.mood.set(0, 0, 0, 0);
    }
    this.strip.position.set(-w.pose.x, 0.078, -w.pose.z);
  }
  private advance(duration: number) {
    while (duration > 1e-8) {
      const h = Math.min(duration, 1 / 60);
      this.step(h);
      duration -= h;
    }
  }
  place(
    camera: T.PerspectiveCamera,
    area: DOMRectReadOnly,
    width: number,
    height: number,
    dt: number,
  ) {
    const { near, action, paused } = this.mode;
    const live = !paused;
    const dance = action === "dance";
    if (live) {
      this.advance(Math.min(dt, 0.1));
      // Queue the next phrase on the same rig. Restarting the actor
      // here would reset breathing, eye movement and the cloth springs.
      if (dance && this.time >= this.nextDance && !this.walker.sword.busy)
        this.beginDance();
      if (this.time > 1.55 && (action === "jump" || action === "dash"))
        this.restart();
    }
    const jump = action === "jump";
    const focusHeight = dance ? 1.26 : jump ? 1.48 : 0.97;
    const centre = this.focus;
    // Interpolate in visible metres so a pinch can travel from the
    // plinth to the face without a cut, even on a jumping pose.
    const zoom = this.mode.zoom ?? (near ? 3 : 1);
    const framing = Math.min(1, 1.5 * (1 - 1 / zoom));
    const mix = (a: number, b: number) => T.MathUtils.lerp(a, b, framing);
    if (framing) {
      this.rig.head.localToWorld(centre.set(0, 0.148, 0.028));
      centre.multiplyScalar(framing);
      centre.y += focusHeight * (1 - framing);
    } else centre.set(0, focusHeight, 0);
    const distance = mix(dance ? 7.8 : 5.8, 3.1);
    // Include the tip throughout the turn, even side-on on a phone.
    const span = mix(dance ? 3.36 : jump ? 3.39 : 2.34, 0.754);
    const visible =
      (Math.max(
        span / Math.max(1, area.height),
        mix(dance ? 3.8 : action === "waltz" ? 2.26 : 1.48, 0.57) /
          Math.max(1, area.width),
      ) *
        height) /
      Math.max(1, zoom / 3);
    camera.position.copy(centre);
    camera.position.z += distance;
    camera.position.y += mix(0.44, 0.1);
    camera.lookAt(centre);
    camera.fov =
      2 * T.MathUtils.radToDeg(Math.atan((0.5 * visible) / distance));
    camera.setViewOffset(
      width,
      height,
      (width - area.width) * 0.5 - area.x,
      (height - area.height) * 0.5 - area.y,
      width,
      height,
    );
    camera.updateMatrixWorld();
    return live;
  }
  dispose() {
    disposeScene(this.root);
  }
}
