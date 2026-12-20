import * as T from "three";
import { latestArticle } from "./catalog";
import type { Entry } from "./zones";
import type { ReadingLog } from "./reading-data";
import type { CompanionMoments } from "./companion-moments";

// Only resolve saved ids against the live feed. Never open an unpublished
// community story or use a saved id as a URL.
export function pocketLeaf(entries: Entry[], log: ReadingLog) {
  const mark =
    log.enabled &&
    log.marks.find(
      (m) => m.percent < 100 && entries.some((e) => e.slug === m.slug),
    );
  const entry =
    (mark && entries.find((e) => e.slug === mark.slug)) ||
    latestArticle(entries);
  if (!entry) return;
  return { entry, number: entries.indexOf(entry) + 1, direction: 1 as const };
}

const lift = 0.64,
  duration = 1;
const smooth = T.MathUtils.smootherstep;

// One reversible timeline. Lift the same book the traveller uses at rest,
// move a copy of the walking lens, then unfold the text from the spine.
// Once the hands settle only the paper moves. No extra scene or render loop.
export class PocketReading {
  private readonly lens = new T.PerspectiveCamera();
  private readonly spine = new T.Vector3();
  private readonly initial: number;
  private page?: HTMLElement;
  private ready?: () => void;
  private time = 0;
  private reduced = false;
  private returning = false;
  amount = 0;
  constructor(
    private moments: CompanionMoments,
    readonly entry: Entry,
  ) {
    this.initial = moments.reading;
    this.amount = this.initial;
    moments.pocket = this;
  }
  attach(page: HTMLElement, ready: () => void) {
    this.page = page;
    this.ready = ready;
    page.style.visibility = "hidden";
    if (this.time === duration) this.unfold();
    return () => {
      this.page = undefined;
      this.ready = undefined;
    };
  }
  close() {
    if (this.returning) return false;
    this.returning = true;
    return true;
  }
  get readable() {
    return this.time === duration && !this.returning;
  }
  get finished() {
    return this.returning && this.time === 0;
  }
  get moving() {
    return this.returning ? !this.finished : this.time < duration;
  }
  advance(dt: number, reduce: boolean) {
    const previous = this.time;
    this.reduced = reduce;
    const delta = reduce ? duration : T.MathUtils.clamp(dt, 0, 0.075);
    this.time = T.MathUtils.clamp(
      previous + (this.returning ? -delta : delta),
      0,
      duration,
    );
    const progress = smooth(this.time, 0.05, lift);
    this.amount = this.initial + (1 - this.initial) * progress;
    if (this.finished) this.moments.pocket = undefined;
    // Cross the boundary in either direction, even after a dropped frame.
    return (
      previous < lift || this.time < lift || (reduce && previous !== this.time)
    );
  }
  frame(camera: T.PerspectiveCamera) {
    if (this.reduced || !this.time) return camera;
    const view = this.lens.copy(camera, false);
    const book = this.moments.volume;
    const point = this.spine;
    if (book?.visible) book.getWorldPosition(point).project(camera);
    else point.set(0, 0, 0);
    // Very close camera settings can put the spine behind the near plane.
    // Fall back to a centred page rather than steer toward an invalid point.
    if (
      !(
        Math.abs(point.z) <= 1 &&
        Math.abs(point.x) < 2 &&
        Math.abs(point.y) < 2
      )
    ) {
      point.set(0, 0, 0);
      return camera;
    }
    const t = smooth(this.time, 0.12, lift);
    // Crop around the projected spine without overwriting the player's
    // field of view, off-axis framing, heading or collision-safe boom.
    const scale = 1 + 0.52 * t;
    const m = view.projectionMatrix.elements;
    m[0] *= scale;
    m[5] *= scale;
    m[8] = m[8] * scale + point.x * scale * t * 0.84;
    m[9] = m[9] * scale + point.y * scale * t * 0.84;
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    point.multiplyScalar(scale * (1 - t * 0.84));
    return view;
  }
  unfold() {
    const page = this.page;
    if (!page) return;
    const t = smooth(this.time, lift, duration);
    page.style.visibility = t > 0 ? "visible" : "hidden";
    page.style.pointerEvents = t === 1 ? "" : "none";
    if (t === 1) {
      page.style.transform = "";
      if (!this.returning) this.ready?.();
      this.ready = undefined;
      return;
    }
    if (!t) return;
    const back = 1 - t;
    const x = T.MathUtils.clamp(this.spine.x, -0.92, 0.92) * 50 * back;
    const y = -T.MathUtils.clamp(this.spine.y, -0.92, 0.92) * 50 * back;
    page.style.transform =
      "translate(-50%,-50%) translate(" +
      x +
      "vw," +
      y +
      "dvh) perspective(1200px) rotateX(" +
      32 * back +
      "deg) scale(" +
      (0.075 + 0.925 * t) +
      ")";
  }
}
