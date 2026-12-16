import { bindLook, type Look } from "./look";
import * as T from "three";
import type { plaza } from "./plaza";

// Keep input bounded to the mounted world. Controls can be replaced without
// changing simulation rules, camera collision or the rendering loop.
export function bindInput(
  el: HTMLCanvasElement,
  pad: HTMLDivElement | null,
  city: ReturnType<typeof plaza> | null,
  camera: T.PerspectiveCamera,
  actions: {
    onFailure: () => void;
    visit: () => void;
    atlas: () => void;
    dash: () => void;
    cycle: () => void;
    look: (mode: Look) => void;
    flip: (delta: number) => void;
    playback: (replay: boolean) => void;
    rotate: (dx: number) => void;
    cancel: () => void;
  },
) {
  const look = city ? bindLook(el, city.rotate, actions.look) : null;
  let down = false,
    px = 0,
    py = 0,
    lastX = 0,
    lastY = 0;
  const projector = new T.Vector3(),
    ray = new T.Raycaster(),
    floor = new T.Plane(new T.Vector3(0, 1, 0), 0);
  function control(e: KeyboardEvent) {
    if (e.code.startsWith("Key")) return e.code.slice(3).toLowerCase();
    return e.key.toLowerCase();
  }
  function press(e: KeyboardEvent) {
    if (e.defaultPrevented) return;
    if (
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      document.querySelector(".st-overlay,.st-atlas")
    )
      return;
    const key = control(e);
    // Preserve native keyboard seeking on the extraction timeline.
    if (
      !city &&
      e.target instanceof HTMLInputElement &&
      e.target.type === "range" &&
      key.startsWith("arrow")
    )
      return;
    if (key.startsWith("arrow")) e.preventDefault();
    if (e.repeat) return;
    if (city) {
      if (key === "f") actions.visit();
      if (key === "m") {
        e.preventDefault();
        actions.atlas();
      }
      if (key === "q") actions.cycle();
      if (key === "x" && city.walker.goal) actions.cancel();
      if (key === "c") look?.toggle();
      if (key === "r") {
        city.reset();
        actions.cancel();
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
          "shift",
        ].includes(key)
      ) {
        if (key !== "shift") look?.startMoving();
        city.walker.keys.add(key);
      }
    } else if (key === "r") actions.playback(true);
    else if (e.code === "Space") {
      if (e.target instanceof Element && e.target.closest("button,a")) return;
      e.preventDefault();
      actions.playback(false);
    } else if (key === "arrowleft" || key === "arrowright")
      actions.flip(key === "arrowright" ? 1 : -1);
  }
  const release = (e: KeyboardEvent) => city?.walker.keys.delete(control(e));
  let lastScroll = -Infinity;
  function wheel(e: WheelEvent) {
    if (
      !city?.walker.active ||
      e.ctrlKey ||
      !e.deltaY ||
      document.querySelector(".st-overlay,.st-atlas")
    )
      return;
    e.preventDefault();
    if (e.timeStamp - lastScroll > 140) actions.cycle();
    lastScroll = e.timeStamp;
  }
  function mouse(e: MouseEvent) {
    if (
      !city ||
      look?.pointing ||
      e.altKey ||
      (e.button !== 0 && e.button !== 2)
    )
      return;
    e.preventDefault();
    look?.enter();
    if (e.button === 2) {
      city.walker.keys.add("rmb");
      actions.dash();
    }
  }
  function buttonUp(e: MouseEvent) {
    if (e.button === 2) city?.walker.keys.delete("rmb");
  }
  function menu(e: MouseEvent) {
    if (!e.altKey && !look?.pointing) e.preventDefault();
  }
  const blur = () => {
    look?.pause();
    city?.walker.stop();
    center();
    down = false;
  };
  function pointer(e: PointerEvent) {
    if (city && e.pointerType === "mouse") return;
    if (city) e.preventDefault(); // suppress touch-generated mouse dashes
    el.setPointerCapture(e.pointerId);
    down = true;
    lastX = px = e.clientX;
    lastY = py = e.clientY;
  }
  function drag(e: PointerEvent) {
    if (!down) return;
    if (city) city.rotate(e.clientX - lastX, e.clientY - lastY);
    else actions.rotate(e.clientX - lastX);
    lastX = e.clientX;
    lastY = e.clientY;
  }
  function up(e: PointerEvent) {
    if (down && city && Math.hypot(e.clientX - px, e.clientY - py) < 7) {
      const box = el.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          ((px - box.x) / box.width) * 2 - 1,
          1 - ((py - box.y) / box.height) * 2,
        ),
        camera,
      );
      if (ray.ray.intersectPlane(floor, projector)) {
        actions.cancel();
        city.steer(projector.x, projector.z);
      }
    }
    down = false;
  }

  function stick(e: PointerEvent) {
    if (!pad || !city) return;
    if (e.type === "pointerdown") pad.setPointerCapture(e.pointerId);
    if (!pad.hasPointerCapture(e.pointerId)) return;
    const rect = pad.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2,
      z = e.clientY - rect.top - rect.height / 2;
    const norm = Math.max(31, Math.hypot(x, z));
    city.walker.stick = { x: x / norm, z: z / norm };
    pad.style.setProperty("--dx", (x / norm) * 31 + "px");
    pad.style.setProperty("--dz", (z / norm) * 31 + "px");
  }
  function center() {
    if (city) city.walker.stick = { x: 0, z: 0 };
    pad?.style.removeProperty("--dx");
    pad?.style.removeProperty("--dz");
  }
  pad?.addEventListener("pointerdown", stick);
  pad?.addEventListener("pointermove", stick);
  pad?.addEventListener("lostpointercapture", center);
  window.addEventListener("keydown", press);
  window.addEventListener("keyup", release);
  window.addEventListener("blur", blur);
  if (city) {
    el.addEventListener("mousedown", mouse);
    el.addEventListener("contextmenu", menu);
    window.addEventListener("mouseup", buttonUp);
    window.addEventListener("wheel", wheel, { passive: false });
  }
  el.addEventListener("pointerdown", pointer);
  el.addEventListener("pointermove", drag);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", blur);
  el.addEventListener("webglcontextlost", actions.onFailure);
  return {
    pause: blur,
    suspend() {
      const captured = !!look?.captured;
      look?.pause();
      city?.walker.keys.clear();
      center();
      down = false;
      return captured;
    },
    restore() {
      if (document.hasFocus()) look?.enter();
    },
    dispose() {
      look?.destroy();
      el.removeEventListener("mousedown", mouse);
      el.removeEventListener("contextmenu", menu);
      window.removeEventListener("mouseup", buttonUp);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", press);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", blur);
      el.removeEventListener("pointerdown", pointer);
      el.removeEventListener("pointermove", drag);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", blur);
      el.removeEventListener("webglcontextlost", actions.onFailure);
      pad?.removeEventListener("pointerdown", stick);
      pad?.removeEventListener("pointermove", stick);
      pad?.removeEventListener("lostpointercapture", center);
    },
  };
}
