import * as T from "three";
import type { libraryCarousel } from "./library-carousel";
import { articlePath } from "./catalog";

type Reader = {
  readonly active: boolean;
  open: () => boolean;
  afterFrame: () => void;
};

// One owner for the gap between picking a cover and the gate locking.
// The walking renderer advances the mechanism, then calls afterFrame.
export function librarySession(
  shelf: ReturnType<typeof libraryCarousel>,
  surface: HTMLCanvasElement,
  reader: Reader,
  canAct: () => boolean,
  select: (index: number | null) => void,
  play: (cue: "pawl" | "retract" | "slide") => void,
) {
  const point = new T.Vector2();
  let queued = false;
  function sync() {
    shelf.sync();
    if (shelf.active) select(shelf.index);
  }
  function open(offset?: number) {
    if (!canAct() || !shelf.open(offset)) return false;
    queued = offset !== undefined;
    select(shelf.index);
    play("slide");
    return true;
  }
  function close() {
    if (reader.active || !shelf.active) return;
    queued = false;
    shelf.close();
    play("retract");
  }
  function step(delta: number) {
    if (reader.active || !canAct() || !shelf.advance(delta)) return;
    queued = false;
    select(shelf.index);
    play("pawl");
  }
  function read() {
    if (!shelf.active || reader.active || !canAct()) return;
    if (!shelf.ready) {
      queued = true;
      return;
    }
    queued = false;
    if (!reader.open() && shelf.entry)
      window.location.assign(articlePath(shelf.entry));
  }
  function pick(x: number, y: number) {
    if (!shelf.ready || reader.active || !canAct()) return;
    const r = surface.getBoundingClientRect();
    const delta = shelf.pick(
      point.set(
        (2 * (x - r.left)) / r.width - 1,
        1 - (2 * (y - r.top)) / r.height,
      ),
    );
    if (delta === 0) read();
    else if (delta !== undefined) step(delta);
  }
  function key(e: KeyboardEvent) {
    if (
      e.isComposing ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      reader.active ||
      (e.code === "Space" && e.target instanceof HTMLButtonElement) ||
      !/^(Escape|Space|Key[WASDCRFQ]|Arrow(Left|Right|Up|Down)|Bracket(Left|Right))$/.test(
        e.code,
      )
    )
      return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.repeat) return;
    if (e.code === "Escape") close();
    else if (e.code === "KeyF") read();
    else if (e.code.endsWith("Left")) step(-1);
    else if (e.code.endsWith("Right") || e.code === "KeyQ") step(1);
  }
  function afterFrame() {
    if (reader.active) {
      reader.afterFrame();
      if (!reader.active) sync();
    }
    if (!shelf.active) {
      queued = false;
      select(null);
      surface.focus({ preventScroll: true });
    } else if (queued && shelf.ready) read();
  }
  return { sync, open, close, step, read, pick, key, afterFrame };
}
export type WheelControls = ReturnType<typeof librarySession>;
