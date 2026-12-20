import { pickWalk, stickAxis } from "./touch";
import type { Waypoint } from "./atlas";
import { OrbitGesture, wheelFactor } from "./lens";
import { bindLook, type Look } from "./look";
import * as T from "three";
import type { plaza } from "./plaza";

// Keep input bounded to the mounted world. Controls can be replaced without
// changing simulation rules, camera collision or the rendering loop.
export function bindInput(
  el: HTMLCanvasElement,
  pad: HTMLDivElement | null,
  dashButton: HTMLButtonElement | null,
  city: ReturnType<typeof plaza> | null,
  camera: T.PerspectiveCamera,
  actions: {
    activity?: () => void;
    zoom: (factor: number) => void;
    onFailure: () => void;
    study: () => void;
    tune: () => void;
    visit: () => void;
    hasChoices: () => boolean;
    atlas: () => void;
    ride: () => void;
    scenic: () => void;
    journal: () => void;
    photo: () => void;
    dance: () => void;
    dash: () => void;
    jump: () => void;
    cycle: () => void;
    look: (mode: Look) => void;
    flip: (delta: number) => void;
    playback: (replay: boolean) => void;
    rotate: (dx: number, dy: number) => void;
    inspect: (ray: T.Raycaster, read: boolean) => boolean;
    furniture?: (
      point: T.Vector2,
      intent: "hover" | "click" | "tap",
    ) => boolean;
    reset: () => void;
    cancel: () => void;
    steer: (point: Waypoint) => void;
  },
) {
  function releaseManual() {
    pressed.clear();
    city?.walker.suspendControls();
    center();
    releaseSprint();
    gesture.cancel();
  }
  function rotate(dx: number, dy: number) {
    if (!city) return actions.rotate(dx, dy);
    city.rotate(dx, dy);
    actions.activity?.();
  }
  const look = city ? bindLook(el, rotate, actions.look, releaseManual) : null;
  let stickPointer: number | null = null;
  const ray = new T.Raycaster();
  // A numpad key can change meaning between down and up. Keep the
  // accepted direction by physical key.
  const pressed = new Map<string, string>();
  const physical = (e: KeyboardEvent) =>
    e.code === "Unidentified" ? "" : e.code;
  function control(e: KeyboardEvent) {
    if (e.code.startsWith("Key")) return e.code.slice(3).toLowerCase();
    return e.key.toLowerCase();
  }
  // Input methods and OS shortcuts can take ownership of the keyboard
  // without blurring the page. Don't synthesize a tap or drop an
  // independent mouse/touch sprint when the keyboard is interrupted.
  function releaseKeyboard() {
    if (!city || !pressed.size) return;
    for (const key of pressed.values()) city.walker.keys.delete(key);
    pressed.clear();
    city.walker.keys.cancelTaps();
    actions.activity?.();
  }
  function press(e: KeyboardEvent) {
    if (
      e.key === "Meta" ||
      e.metaKey ||
      e.key === "Control" ||
      e.ctrlKey ||
      e.isComposing
    )
      releaseKeyboard();
    if (e.defaultPrevented || e.isComposing) return;
    if (
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      document.querySelector(
        ".paper-window,.st-world[data-reading],.library-wheel,.st-exhibit,.st-overlay,.st-tune,.st-cutaway,.st-tour,.st-leaf,.st-photo,.st-talk,.st-atlas,.st-atlas-pending",
      )
    )
      return;
    const key = control(e);
    // Preserve native keyboard seeking on the extraction timeline.
    if (
      e.target instanceof HTMLInputElement &&
      e.target.type === "range" &&
      key.startsWith("arrow")
    )
      return;
    if (city && e.code === "Space") {
      // Native buttons and links keep their Space semantics in cursor mode.
      if (
        !look?.captured &&
        e.target instanceof Element &&
        e.target.closest("button,a,input,select,textarea,[contenteditable]")
      )
        return;
      e.preventDefault();
      if (!e.repeat) actions.jump();
      return;
    }
    if (key.startsWith("arrow")) e.preventDefault();
    if (e.repeat) return;
    if (city) {
      if (key === "o") {
        e.preventDefault();
        actions.tune();
        return;
      }
      if (key === "+" || key === "=" || key === "-") {
        e.preventDefault();
        actions.zoom(key === "-" ? 1 / 1.15 : 1.15);
      }
      if (key === "j") {
        if (
          e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable]")
        )
          return;
        e.preventDefault();
        actions.journal();
        return;
      }
      if (key === "h") {
        e.preventDefault();
        actions.scenic();
        return;
      }
      if (key === "v") {
        e.preventDefault();
        actions.ride();
      }
      if (key === "p") {
        e.preventDefault();
        actions.photo();
      }
      if (key === "f") actions.visit();
      if (key === "m") {
        e.preventDefault();
        actions.atlas();
      }
      if (key === "q") actions.cycle();
      if (key === "x") {
        // Always accept an explicit stop, including a lost keyup or dash.
        actions.cancel();
        releaseManual();
      }
      if (key === "c") look?.toggle();
      if (key === "r") {
        actions.reset();
      }
      if (
        [
          "w",
          "a",
          "s",
          "d",
          "arrowup",
          "arrowdown",
          "arrowleft",
          "arrowright",
        ].includes(key)
      ) {
        pressed.set(physical(e) || key, key);
        gesture.suppressTap();
        // Take over now, even if a modal opens before the next physics step.
        if (city.walker.goal) actions.cancel();
        look?.startMoving();
        city.walker.keys.add(key, e.timeStamp);
        actions.activity?.();
      }
    } else if (key === "+" || key === "=" || key === "-" || key === "0") {
      e.preventDefault();
      if (key === "0") actions.reset();
      else actions.zoom(key === "-" ? 1 / 1.15 : 1.15);
    } else if (key === "p") {
      e.preventDefault();
      actions.photo();
    } else if (key === "i") {
      if (!e.repeat) actions.study();
    } else if (key === "r") actions.playback(true);
    else if (e.code === "Space") {
      if (e.target instanceof Element && e.target.closest("button,a")) return;
      e.preventDefault();
      actions.playback(false);
    } else if (key === "arrowleft" || key === "arrowright")
      actions.flip(key === "arrowright" ? 1 : -1);
  }
  function release(e: KeyboardEvent) {
    const code = physical(e);
    const label = control(e);
    if (!code && (!label || label === "unidentified" || label === "process")) {
      releaseKeyboard();
      return;
    }
    const key = pressed.get(code) || label;
    if (!pressed.delete(code)) {
      // Virtual keyboards may omit the physical code on just one event.
      // Prefer a known key and only fall back to its original label when
      // the browser has lost that identity.
      if (code) {
        if (!pressed.delete(label)) return;
      } else {
        for (const [id, held] of pressed)
          if (held === label) pressed.delete(id);
      }
    }
    for (const other of pressed.values()) if (other === key) return;
    if (!city?.walker.keys.has(key)) return;
    city.walker.keys.delete(key, e.timeStamp);
    // Releasing just one of two opposing keys can restart a parked view.
    actions.activity?.();
  }
  let lastScroll = -Infinity;
  function wheel(e: WheelEvent) {
    if (
      (!city && e.target !== el) ||
      e.metaKey ||
      e.altKey ||
      look?.pointing ||
      e.ctrlKey ||
      !e.deltaY ||
      document.querySelector(
        ".paper-window,.st-world[data-reading],.library-wheel,.st-exhibit,.st-overlay,.st-tune,.st-cutaway,.st-tour,.st-leaf,.st-photo,.st-talk,.st-atlas,.st-atlas-pending",
      )
    )
      return;
    e.preventDefault();
    if (!actions.hasChoices()) {
      actions.zoom(wheelFactor(e.deltaY, e.deltaMode));
      return;
    }
    if (e.timeStamp - lastScroll > 140) actions.cycle();
    lastScroll = e.timeStamp;
  }
  function mouse(e: MouseEvent) {
    if (
      city &&
      e.button === 0 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.defaultPrevented &&
      el.parentElement?.dataset?.inside &&
      (!look?.captured || look.pointing) &&
      actions.furniture?.(pointAt(e.clientX, e.clientY), "click")
    ) {
      e.preventDefault();
      return;
    }
    if (
      !city ||
      look?.pointing ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.defaultPrevented ||
      (e.button !== 0 && e.button !== 2)
    )
      return;
    e.preventDefault();
    look?.enter();
    if (e.button === 2) {
      city.walker.keys.add("rmb");
      actions.dash();
    } else actions.dance();
  }
  function buttonUp(e: MouseEvent) {
    if (e.button === 2) city?.walker.keys.delete("rmb");
  }
  function menu(e: MouseEvent) {
    if (!e.altKey && !look?.pointing) e.preventDefault();
  }
  const pointerPoint = new T.Vector2();
  function pointAt(px: number, py: number) {
    const box = el.getBoundingClientRect();
    pointerPoint.set(
      ((px - box.x) / box.width) * 2 - 1,
      1 - ((py - box.y) / box.height) * 2,
    );
    return pointerPoint;
  }
  function aim(px: number, py: number) {
    ray.setFromCamera(pointAt(px, py), camera);
    return ray;
  }
  const gesture = new OrbitGesture(rotate, actions.zoom, (px, py) => {
    if (city && el.parentElement?.dataset?.inside) {
      // The indoor lens and floor differ from the deck. Never cast a
      // second ray through the building when a room tap misses.
      if (stickPointer === null && !city.walker.keys.size)
        actions.furniture?.(pointAt(px, py), "tap");
      return;
    }
    aim(px, py);
    if (!city) {
      actions.inspect(ray, true);
      return;
    }
    if (!city.acceptTap() || stickPointer !== null || city.walker.keys.size)
      return;
    const point = pickWalk(ray.ray.origin, ray.ray.direction, city.walker.pose);
    if (point) actions.steer(point);
    else if (city.walker.goal) actions.cancel();
  });
  // The button becomes disabled during cooldown. Capture on the pad
  // so the finger can slide off the button or outlive the burst.
  let sprintFinger: number | null = null;
  const dashPad = dashButton?.parentElement;
  function hold(e: PointerEvent) {
    if (
      !city ||
      !dashPad ||
      sprintFinger !== null ||
      e.pointerType === "mouse" ||
      dashButton?.disabled
    )
      return;
    dashPad.setPointerCapture(e.pointerId);
    sprintFinger = e.pointerId;
    gesture.suppressTap();
    city.walker.keys.add("touchSprint");
  }
  function releaseSprint(e?: PointerEvent) {
    if (e && sprintFinger !== e.pointerId) return;
    sprintFinger = null;
    city?.walker.keys.delete("touchSprint");
  }
  const blur = () => {
    look?.pause();
    releaseManual();
    city?.walker.stop();
  };
  // A second finger can land on another control (jump, camera, etc.),
  // so the canvas itself might only receive one of the two contacts.
  function sharedTouch(e: PointerEvent) {
    if (city && e.pointerType === "touch" && !e.isPrimary)
      gesture.suppressTap();
  }
  // A projected label is also part of the touch surface. The browser
  // can dispatch a click even after a pan or long press. Capture to the
  // canvas like a floor touch and let the same recognizer decide once.
  const markers = city
    ? el
        .closest(".st-world,.st-exhibit")
        ?.querySelectorAll<HTMLButtonElement>(".st-marker,.st-speech")
    : null;
  function labelClick(e: MouseEvent) {
    if (
      e.detail &&
      e instanceof PointerEvent &&
      (e.pointerType === "touch" || e.pointerType === "pen")
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function pointer(e: PointerEvent) {
    if (e.pointerType === "mouse" && (city || e.button !== 0)) return;
    if (city) e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const label =
      e.currentTarget instanceof HTMLButtonElement ? e.currentTarget : null;
    gesture.begin(
      e.pointerId,
      e.clientX,
      e.clientY,
      city ? e.timeStamp : 0,
      label
        ? () => {
            if (!label.hidden && label.isConnected) label.click();
          }
        : undefined,
    );
    if (
      city &&
      (!e.isPrimary || stickPointer !== null || city.walker.keys.size)
    )
      gesture.suppressTap();
  }
  let hoverTime = -Infinity;
  function drag(e: PointerEvent) {
    if (
      city &&
      e.pointerType === "mouse" &&
      !e.buttons &&
      el.parentElement?.dataset?.inside
    ) {
      // Limit mesh picking on high-polling mice. Activation always samples afresh.
      if (e.timeStamp - hoverTime < 32) return;
      hoverTime = e.timeStamp;
      if (!look?.captured || look.pointing)
        el.toggleAttribute(
          "data-detail",
          !!actions.furniture?.(pointAt(e.clientX, e.clientY), "hover"),
        );
      return;
    }
    if (!city && e.pointerType === "mouse" && !e.buttons) {
      if (e.timeStamp - hoverTime < 32) return;
      hoverTime = e.timeStamp;
      el.toggleAttribute(
        "data-card",
        actions.inspect(aim(e.clientX, e.clientY), false),
      );
      return;
    }
    gesture.move(e.pointerId, e.clientX, e.clientY);
  }
  function up(e: PointerEvent) {
    gesture.end(e.pointerId, e.clientX, e.clientY, city ? e.timeStamp : 0);
  }
  function lost(e: PointerEvent) {
    gesture.cancel(e.pointerId);
  }
  function stick(e: PointerEvent) {
    if (!pad || !city) return;
    if (e.type === "pointerdown" && stickPointer === null) {
      pad.setPointerCapture(e.pointerId);
      stickPointer = e.pointerId;
      gesture.suppressTap();
      if (city.walker.goal) actions.cancel();
    }
    if (stickPointer !== e.pointerId || !pad.hasPointerCapture(e.pointerId))
      return;
    const rect = pad.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2,
      z = e.clientY - rect.top - rect.height / 2;
    const norm = Math.max(31, Math.hypot(x, z));
    stickAxis(x, z, city.walker.stick);
    actions.activity?.();
    const steering = !!(city.walker.stick.x || city.walker.stick.z);
    pad.toggleAttribute("data-steering", steering);
    if (steering) pad.style.setProperty("--bearing", Math.atan2(x, -z) + "rad");
    pad.style.setProperty("--dx", (x / norm) * 31 + "px");
    pad.style.setProperty("--dz", (z / norm) * 31 + "px");
  }
  function center(event?: PointerEvent) {
    if (event && event.pointerId !== stickPointer) return;
    stickPointer = null;
    if (city) city.walker.stick = { x: 0, z: 0 };
    if (event) actions.activity?.();
    pad?.removeAttribute("data-steering");
    pad?.style.removeProperty("--bearing");
    pad?.style.removeProperty("--dx");
    pad?.style.removeProperty("--dz");
  }
  dashButton?.addEventListener("pointerdown", hold);
  dashPad?.addEventListener("lostpointercapture", releaseSprint);
  dashPad?.addEventListener("pointerup", releaseSprint);
  dashPad?.addEventListener("pointercancel", releaseSprint);
  pad?.addEventListener("pointerdown", stick);
  pad?.addEventListener("pointermove", stick);
  pad?.addEventListener("pointerup", center);
  pad?.addEventListener("pointercancel", center);
  pad?.addEventListener("lostpointercapture", center);
  window.addEventListener("pointerdown", sharedTouch, true);
  window.addEventListener("keydown", press);
  window.addEventListener("compositionstart", releaseKeyboard, true);
  window.addEventListener("keyup", release, true);
  window.addEventListener("blur", blur);
  window.addEventListener("pagehide", blur);
  markers?.forEach((button) => {
    button.addEventListener("pointerdown", pointer);
    button.addEventListener("click", labelClick);
    button.addEventListener("contextmenu", menu);
  });
  if (city) {
    el.addEventListener("mousedown", mouse);
    el.addEventListener("contextmenu", menu);
    window.addEventListener("mouseup", buttonUp, true);
  }
  window.addEventListener("wheel", wheel, { passive: false });
  el.addEventListener("pointerdown", pointer);
  el.addEventListener("pointermove", drag);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", lost);
  el.addEventListener("lostpointercapture", lost);
  el.addEventListener("webglcontextlost", actions.onFailure);
  return {
    pause: blur,
    suspend() {
      const captured = !!look?.captured;
      look?.pause();
      releaseManual();
      return captured;
    },
    restore() {
      if (document.hasFocus()) look?.enter();
    },
    dispose() {
      look?.destroy();
      el.removeEventListener("mousedown", mouse);
      el.removeEventListener("contextmenu", menu);
      window.removeEventListener("mouseup", buttonUp, true);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("pointerdown", sharedTouch, true);
      window.removeEventListener("keydown", press);
      window.removeEventListener("compositionstart", releaseKeyboard, true);
      window.removeEventListener("keyup", release, true);
      window.removeEventListener("blur", blur);
      window.removeEventListener("pagehide", blur);
      markers?.forEach((button) => {
        button.removeEventListener("pointerdown", pointer);
        button.removeEventListener("click", labelClick);
        button.removeEventListener("contextmenu", menu);
      });
      el.removeEventListener("pointerdown", pointer);
      el.removeEventListener("pointermove", drag);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", lost);
      el.removeEventListener("lostpointercapture", lost);
      el.removeEventListener("webglcontextlost", actions.onFailure);
      dashButton?.removeEventListener("pointerdown", hold);
      dashPad?.removeEventListener("lostpointercapture", releaseSprint);
      dashPad?.removeEventListener("pointerup", releaseSprint);
      dashPad?.removeEventListener("pointercancel", releaseSprint);
      pad?.removeEventListener("pointerdown", stick);
      pad?.removeEventListener("pointermove", stick);
      pad?.removeEventListener("pointerup", center);
      pad?.removeEventListener("pointercancel", center);
      pad?.removeEventListener("lostpointercapture", center);
    },
  };
}
