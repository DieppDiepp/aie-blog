// The lens is a multiplier on the desired boom, never on its collision limit.
// A wall can force the camera closer without changing the user's preference.
export const minZoom = 0.74;
export const maxZoom = 1.46;
// Only the walking boom may enter the closer full-body framing.
export const walkMaxZoom = 2.6;
export function walkReach(aspect: number, zoom: number) {
  return (aspect < 1 ? 7.55 : 6.95) / zoom;
}
export function walkFocus(reach: number) {
  return Math.max(0.96, Math.min(1.66, 0.308 * reach));
}

export class Lens {
  constructor(private readonly ceiling = maxZoom) {}
  zoom = 1;
  value = 1;
  change(factor: number) {
    if (Number.isFinite(factor) && factor > 0)
      this.zoom = Math.min(this.ceiling, Math.max(minZoom, this.zoom * factor));
  }
  get moving() {
    return this.value !== this.zoom;
  }
  step(dt: number, reduced: boolean) {
    this.value += (this.zoom - this.value) * (1 - Math.exp(-18 * dt));
    if (reduced || Math.abs(this.value - this.zoom) < 0.0005)
      this.value = this.zoom;
  }
  reset() {
    this.value = this.zoom = 1;
  }
}

export function wheelFactor(delta: number, unit: number) {
  const pixels = delta * (unit === 1 ? 32 : unit === 2 ? 280 : 1);
  return Math.exp(-Math.max(-280, Math.min(280, pixels)) * 0.00135);
}

type Tap = (x: number, y: number) => void;
type Contact = { x: number; y: number; tap: Tap };
// A two-finger gesture stays in pinch mode until BOTH fingers have left.
// Otherwise releasing one finger can fling the camera or start a walk.
export class OrbitGesture {
  private points = new Map<number, Contact>();
  private started = 0;
  private canTap = false;
  private tapRadius = 6;
  private startX = 0;
  private startY = 0;
  private pinching = false;
  private dragged = false;
  constructor(
    private rotate: (dx: number, dy: number) => void,
    private zoom: (factor: number) => void,
    private tap: Tap,
  ) {}
  suppressTap() {
    this.canTap = false;
  }
  begin(id: number, x: number, y: number, time = 0, tap = this.tap) {
    if (!this.points.size) {
      this.started = time;
      this.tapRadius = time ? 4 : 6;
      this.canTap = true;
      this.startX = x;
      this.startY = y;
      this.pinching = this.dragged = false;
    } else this.pinching = true;
    this.points.set(id, { x, y, tap });
  }
  move(id: number, x: number, y: number) {
    const old = this.points.get(id);
    if (!old) return;
    if (this.pinching) {
      if (this.points.size === 2) {
        for (const other of this.points.values()) {
          if (old === other) continue;
          const before = Math.hypot(old.x - other.x, old.y - other.y);
          const after = Math.hypot(x - other.x, y - other.y);
          if (Math.min(before, after) > 12) this.zoom(after / before);
        }
      }
    } else {
      if (
        !this.dragged &&
        Math.hypot(x - this.startX, y - this.startY) < this.tapRadius
      )
        return;
      this.dragged = true;
      this.rotate(x - old.x, y - old.y);
    }
    old.x = x;
    old.y = y;
  }
  end(id: number, x: number, y: number, time = 0) {
    const contact = this.points.get(id);
    if (!contact) return;
    this.points.delete(id);
    if (
      this.canTap &&
      time >= this.started &&
      time - this.started <= 320 &&
      !this.pinching &&
      !this.dragged &&
      Math.hypot(x - this.startX, y - this.startY) < this.tapRadius
    )
      contact.tap(this.startX, this.startY);
  }
  cancel(id?: number) {
    if (id === undefined) this.points.clear();
    else this.points.delete(id);
  }
}
