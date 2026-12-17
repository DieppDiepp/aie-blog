import * as T from "three";
import { Walker } from "./movement";
import { explorer } from "./visitorModel";
import { animateVisitor } from "./visitor";
import { disposeScene } from "./parts";
import type { Avatar } from "./walk-options";
import type { Expression } from "./portrait-face";

export type Action = "idle" | "run" | "jump" | "dash";
export type StageView = {
  avatar: Avatar;
  action: Action;
  paused: boolean;
  near: boolean;
  expression: Expression;
};
export type StageFrame = (renderer: T.WebGLRenderer, dt: number) => boolean;
export type StageHost = (render: StageFrame | null) => void;
const sampleTime = { idle: 0, run: 0.31, jump: 0.295, dash: 0.153 };

// Run the same rig and ground solver on an isolated strip of open deck.
// Translate the strip after each step. Retain the exact ankle travel, but
// never receive a handle to the real player's position, keys or route.
export class ModelStand {
  readonly root = new T.Group();
  private strip = new T.Group();
  private actor = new T.Group();
  private walker!: Walker;
  private rig: ReturnType<typeof explorer>;
  private pose: ReturnType<typeof animateVisitor>;
  private time = 0;
  private angle = -0.29;
  private mode: StageView;
  private focus = new T.Vector3();
  constructor(mode: StageView) {
    this.mode = mode;
    this.root.add(this.strip);
    this.strip.add(this.actor);
    this.rig = explorer(this.actor, mode.avatar);
    this.pose = animateVisitor(this.rig);
    this.restart();
  }
  apply(next: StageView) {
    const replace = this.mode.avatar !== next.avatar;
    const reset = replace || this.mode.action !== next.action;
    this.mode = next;
    if (replace) {
      disposeScene(this.actor);
      this.actor.clear();
      this.rig = explorer(this.actor, next.avatar);
      this.pose = animateVisitor(this.rig);
    }
    if (reset) this.restart();
    else this.rig.express(next.expression);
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
    this.rig.bot.visible = false;
    this.rig.express(expression);
    this.step(0);
    if (action === "run") w.stick.z = -1;
    if (action === "jump") w.jump();
    if (action === "dash") w.dash();
    // Reduced motion opens on a readable mid-action still. Only an
    // explicit press of Play starts a loop in that mode.
    if (paused) this.advance(sampleTime[action]);
  }
  private step(dt: number) {
    const w = this.walker;
    w.pose.z = this.rig.body.position.z = 10;
    w.pose.x = this.rig.body.position.x = 0;
    this.time += dt;
    w.step(dt);
    this.pose(w, this.time * 1000, dt, false);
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
    if (!paused && action !== "idle") {
      this.advance(Math.min(dt, 0.1));
      if (this.time > 1.55 && action !== "run") this.restart();
    }
    const jump = action === "jump";
    const centre = this.focus;
    if (near) {
      this.rig.head.localToWorld(centre.set(0, 0.025, 0.034));
    } else centre.set(0, jump ? 1.48 : 1.022, 0);
    const distance = near ? 3.1 : 5.8;
    const span = near ? 1.02 : jump ? 3.39 : 2.34;
    const visible =
      Math.max(
        span / Math.max(1, area.height),
        (near ? 0.74 : 1.48) / Math.max(1, area.width),
      ) * height;
    camera.position.copy(centre);
    camera.position.z += distance;
    camera.position.y += near ? 0.1 : 0.44;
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
    return !paused && action !== "idle";
  }
  dispose() {
    disposeScene(this.root);
  }
}
