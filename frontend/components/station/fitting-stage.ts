import * as T from "three";
import {
  ModelStand,
  type StageFrame,
  type StageHost,
  type StageView,
} from "./model-stand";
import { FrameQueue, PreviewClock } from "./cadence";
import { disposeScene } from "./parts";
import { portraitRatio } from "./walk-options";

// One static, square engraving. Its edges extend into the deep blue
// background on landscape displays without stretching the graduations.
function engraving() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1536;
  const c = canvas.getContext("2d")!;
  c.translate(768, 768);
  const tau = 2 * Math.PI;
  const wash = c.createRadialGradient(0, 10, 7, 0, 0, 764);
  ["#509092", "#24556b", "#133349", "#0c2034", "#081727"].forEach((col, i) =>
    wash.addColorStop(i / 4, col),
  );
  c.fillStyle = wash;
  c.fillRect(-768, -768, 1536, 1536);
  let seed = 1403;
  const random = () =>
    (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  function line(x: number, y: number, X: number, Y: number) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.stroke();
  }
  for (let i = 0; i < 1050; i++) {
    const x = (random() - 0.5) * 1430,
      y = (random() - 0.5) * 1280;
    const r = 0.35 + random() ** 6 * 1.68;
    c.fillStyle = i % 4 ? "#d7efff" : "#ffe3a4";
    c.globalAlpha =
      Math.min(1, Math.max(0, (752 - Math.hypot(x, y)) * 0.009)) *
      (0.25 + 0.65 * random());
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
    if (i % 37 === 0) {
      c.strokeStyle = "#ffebb9";
      line(x - 5, y, x + 5, y);
      line(x, y - 6, x, y + 6);
    }
  }
  c.globalAlpha = 1;
  function circle(r: number, ink: string, width = 1) {
    c.lineWidth = width;
    c.strokeStyle = ink;
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.stroke();
  }
  circle(246, "#94baba3f");
  circle(354, "#ffe3af97", 1.45);
  circle(360, "#c7ad734f");
  circle(387, "#ffdda460");
  circle(491, "#90bac13a");
  c.setLineDash([3, 9]);
  circle(293, "#c9ffff4d");
  circle(470, "#b4c6dd5f");
  c.setLineDash([]);
  for (let j = 0; j < 180; j++) {
    c.save();
    c.rotate((j * tau) / 180);
    c.strokeStyle = j % 15 ? "#ffdc9d70" : "#ffdc9d";
    c.lineWidth = j % 15 ? 1 : 2;
    line(361, 0, j % 15 === 0 ? 395 : j % 5 === 0 ? 380 : 368, 0);
    if (j % 15 === 0) {
      c.save();
      c.translate(410, 0);
      c.rotate(Math.PI / 4);
      c.strokeRect(-6, -6, 12, 12);
      c.fillStyle = "#ffe0a8";
      c.fillRect(-2, -2, 4, 4);
      c.restore();
    }
    c.restore();
  }
  for (const angle of [-0.39, 0.62]) {
    c.save();
    c.rotate(angle);
    c.strokeStyle = "#f3d8b142";
    c.lineWidth = 1.2;
    c.beginPath();
    c.ellipse(0, 0, 605, 202, 0, 0, tau);
    c.stroke();
    const x = Math.cos(angle * 2.75) * 605,
      y = Math.sin(angle * 2.75) * 202;
    c.translate(x, y);
    circle(14, "#ffe4b267");
    circle(7, "#ffdb96");
    c.fillStyle = "#ffdc92";
    c.fill();
    c.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshBasicMaterial({
    map,
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
  });
  const plate = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  plate.renderOrder = -2;
  return plate;
}

function plinth() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 768;
  const c = canvas.getContext("2d")!;
  c.translate(384, 384);
  const g = c.createRadialGradient(0, 0, 2, 0, 0, 384);
  g.addColorStop(0, "#041225fa");
  g.addColorStop(0.31, "#0d2d41ea");
  g.addColorStop(0.73, "#22475abe");
  g.addColorStop(1, "#17304b00");
  c.fillStyle = g;
  c.fillRect(-384, -384, 768, 768);
  for (const r of [260, 282, 286, 320]) {
    c.beginPath();
    c.strokeStyle = r === 282 ? "#ffdd91" : "#cfdfdf7d";
    c.lineWidth = r === 282 ? 4 : 2;
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
  }
  for (let i = 0; i < 48; i++) {
    c.rotate(Math.PI / 24);
    c.fillStyle = i % 4 ? "#ffffff66" : "#fff6d3";
    c.fillRect(290, 0, i % 4 ? 7 : 20, 3);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const disk = new T.Mesh(
    new T.PlaneGeometry(2.25, 2.25),
    new T.MeshBasicMaterial({
      map,
      toneMapped: false,
      transparent: true,
      depthWrite: false,
    }),
  );
  disk.rotation.x = -Math.PI / 2;
  return disk;
}

// The home page has no WebGL context until the preview opens. In the
// plaza, borrow the existing display and its visibility/resize loop.
function ownDisplay(canvas: HTMLCanvasElement) {
  const gl = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "low-power",
  });
  gl.toneMapping = T.NeutralToneMapping;
  gl.toneMappingExposure = 1.03;
  let draw: StageFrame | null = null;
  const frames = new FrameQueue((now) => {
    if (draw) frames.defer(now, draw(gl, now));
  }, window);
  function fit(w: number, h: number) {
    const scale = portraitRatio(w, h, devicePixelRatio);
    if (
      canvas.width !== Math.floor(w * scale) ||
      canvas.height !== Math.floor(h * scale)
    )
      gl.setDrawingBufferSize(w, h, scale);
  }
  const host: StageHost = (fn) => {
    draw = fn;
    if (fn) frames.request();
  };
  return {
    host,
    fit,
    dispose() {
      frames.dispose();
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}
export function mountStand(
  area: HTMLElement,
  canvas: HTMLCanvasElement | null,
  view: StageView,
  shared?: StageHost,
) {
  const own = shared ? null : ownDisplay(canvas!);
  const host = shared ?? own!.host;
  const scene = new T.Scene();
  scene.background = new T.Color(0x081727);
  const sky = engraving();
  const camera = new T.PerspectiveCamera(25, 1, 0.05, 30);
  const stand = new ModelStand(view, () => refresh());
  scene.add(sky, plinth(), stand.root);
  let bounds = area.getBoundingClientRect();
  const clock = new PreviewClock();
  let focused = document.hasFocus(),
    dirty = true;
  const refresh = () => {
    dirty = true;
    host(draw);
  };
  const draw: StageFrame = (renderer, now) => {
    // Let idle fabric settle at 20 Hz. Preserve the faster beat for
    // close-up blinks. Direct manipulation always wins over a deadline.
    const live = !view.paused && focused;
    const close = (view.zoom ?? (view.near ? 3 : 1)) >= 2;
    const dt = clock.tick(
      now,
      dirty,
      live && view.action !== "idle",
      live ? (close ? 24 : 20) : 0,
    );
    if (dt < 0) return clock.wait;
    const width = renderer.domElement.clientWidth,
      height = renderer.domElement.clientHeight;
    if (!width || !height) return Infinity;
    own?.fit(width, height);
    stand.place(camera, bounds, width, height, dt);
    dirty = false;
    // Centre the engraving on the optical axis, at a constant screen size.
    const size =
      (10 * Math.tan((camera.fov * Math.PI) / 360) * bounds.height * 1.65) /
      height;
    sky.quaternion.copy(camera.quaternion);
    sky.position
      .set(0, 0, -10)
      .applyQuaternion(camera.quaternion)
      .add(camera.position);
    sky.scale.set(size, size, 1);
    renderer.render(scene, camera);
    return clock.wait;
  };
  const resize = () => {
    bounds = area.getBoundingClientRect();
    refresh();
  };
  const visibility = () => {
    focused = !document.hidden && document.hasFocus();
    if (focused) {
      clock.reset();
      refresh();
    }
  };
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("blur", visibility);
  window.addEventListener("focus", visibility);
  const observer = new ResizeObserver(resize);
  observer.observe(area);
  window.addEventListener("resize", resize);
  host(draw);
  return {
    update(next: StageView) {
      view = next;
      stand.apply(next);
      refresh();
    },
    rotate(dx: number) {
      stand.turn(dx);
      refresh();
    },
    dispose() {
      observer.disconnect();
      window.removeEventListener("blur", visibility);
      window.removeEventListener("focus", visibility);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", resize);
      host(null);
      disposeScene(scene);
      own?.dispose();
    },
  };
}
