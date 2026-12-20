// Only the walking scene owns the pointer. Browsers require a user gesture
// before locking it. Embedded browsers may only offer window-bounded look.
export type Look = "free" | "locked" | "bounded";

export function bindLook(
  el: HTMLCanvasElement,
  rotate: (dx: number, dy: number) => void,
  changed: (mode: Look) => void,
  interrupted: () => void,
) {
  let mode: Look = "free";
  let altHeld = false,
    restoreLook = false;
  let requested = false,
    firstMove = true,
    disposed = false;
  function setMode(next: Look) {
    if (mode === next || disposed) return;
    mode = next;
    changed(next);
  }
  function lockChanged() {
    if (document.pointerLockElement === el) {
      if (!requested) document.exitPointerLock();
      else setMode("locked");
    } else if (mode === "locked") {
      interrupted();
      requested = false;
      setMode("free");
    }
  }
  function denied() {
    if (requested && document.pointerLockElement !== el) setMode("bounded");
  }
  function enter() {
    if (altHeld) return;
    firstMove = false;
    if (requested || disposed) return;
    requested = true;
    el.focus({ preventScroll: true });
    try {
      // Older implementations only signal failure through pointerlockerror.
      el.requestPointerLock()?.catch(denied);
    } catch {
      denied();
    }
  }
  function leave() {
    requested = false;
    if (document.pointerLockElement === el) document.exitPointerLock();
    setMode("free");
  }
  function move(e: MouseEvent) {
    if (mode === "free" || (mode === "bounded" && e.target !== el)) return;
    if (e.movementX || e.movementY) rotate(e.movementX, e.movementY);
  }
  function altDown(e: KeyboardEvent) {
    if (
      e.key !== "Alt" ||
      e.ctrlKey ||
      e.metaKey ||
      document.querySelector(
        ".paper-window,.st-exhibit,.st-overlay,.st-tune,.st-tour,.st-leaf,.st-photo,.st-talk,.st-atlas",
      )
    )
      return;
    e.preventDefault();
    if (altHeld) return;
    altHeld = true;
    restoreLook = requested;
    // Some window managers consume key releases during Alt shortcuts.
    // Keep a planned trip but do not replay a held direction on return.
    interrupted();
    leave();
  }
  function altUp(e: KeyboardEvent) {
    if (e.key !== "Alt" || !altHeld) return;
    e.preventDefault();
    altHeld = false;
    if (
      restoreLook &&
      document.hasFocus() &&
      !document.querySelector(
        ".paper-window,.st-exhibit,.st-overlay,.st-tune,.st-tour,.st-leaf,.st-photo,.st-talk,.st-atlas",
      )
    )
      enter();
    restoreLook = false;
  }
  function pause() {
    altHeld = restoreLook = false;
    leave();
  }
  function escape(e: KeyboardEvent) {
    if ((!requested && !altHeld) || e.key !== "Escape") return;
    // Let Esc release the mouse without also navigating out of the plaza.
    e.stopPropagation();
    interrupted();
    pause();
  }
  document.addEventListener("pointerlockchange", lockChanged);
  document.addEventListener("pointerlockerror", denied);
  document.addEventListener("mousemove", move);
  window.addEventListener("keydown", escape, true);
  window.addEventListener("keydown", altDown);
  window.addEventListener("keyup", altUp);
  return {
    enter,
    pause,
    get captured() {
      return requested || restoreLook;
    },
    get pointing() {
      return altHeld;
    },
    toggle() {
      if (requested) leave();
      else enter();
    },
    startMoving() {
      if (firstMove && matchMedia("(any-pointer:fine)").matches) enter();
    },
    destroy() {
      disposed = true;
      leave();
      document.removeEventListener("pointerlockchange", lockChanged);
      document.removeEventListener("pointerlockerror", denied);
      document.removeEventListener("mousemove", move);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("keydown", altDown);
      window.removeEventListener("keyup", altUp);
    },
  };
}
