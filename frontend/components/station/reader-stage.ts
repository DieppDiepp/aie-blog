import * as T from "three";
import { foundryProbe } from "./foundry-light";
import type { CutawayModel } from "./cutaway-model";

// Standalone readers do not mount World. Acquire WebGL only after an
// explicit request, give the context back on close, and never run an
// idle render loop behind the article.
export type ReaderStage = ReturnType<typeof readerStage>;
export function readerStage(canvas: HTMLCanvasElement, lost: () => void) {
  const context = canvas.getContext("webgl2", {
    antialias: true,
    powerPreference: "low-power",
  });
  if (!context) return null;
  const renderer = new T.WebGLRenderer({ canvas, context });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  let light: T.WebGLRenderTarget | null = null;
  let source: CutawayModel | null = null;
  let frame = 0,
    previous = 0,
    disposed = false;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  function wake() {
    if (!disposed && !frame && source && !document.hidden)
      frame = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    frame = 0;
    if (!source || disposed || document.hidden) return;
    if (context!.isContextLost()) {
      lost();
      return;
    }
    const dt = previous ? Math.min((now - previous) / 1000, 0.1) : 1 / 60;
    previous = now;
    const width = Math.max(1, canvas.clientWidth),
      height = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(
      1.5,
      devicePixelRatio,
      Math.sqrt(1550000 / (width * height)),
    );
    if (
      canvas.width !== Math.floor(width * dpr) ||
      canvas.height !== Math.floor(height * dpr)
    )
      renderer.setDrawingBufferSize(width, height, dpr);
    const moving = source.advance(dt, motion.matches);
    renderer.render(source.scene, source.camera);
    if (moving) wake();
    else previous = 0;
  }
  function visible() {
    previous = 0;
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else wake();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    source = null;
    cancelAnimationFrame(frame);
    canvas.removeEventListener("webglcontextlost", lost);
    document.removeEventListener("visibilitychange", visible);
    motion.removeEventListener("change", wake);
    light?.dispose();
    renderer.dispose();
    if (!context!.isContextLost()) renderer.forceContextLoss();
  }
  try {
    if (context.getExtension("EXT_color_buffer_float")) {
      const gen = new T.PMREMGenerator(renderer);
      const env = foundryProbe();
      try {
        light = gen.fromEquirectangular(env);
      } finally {
        env.dispose();
        gen.dispose();
      }
    }
    canvas.addEventListener("webglcontextlost", lost);
    document.addEventListener("visibilitychange", visible);
    motion.addEventListener("change", wake);
    return {
      environment: light?.texture ?? null,
      wake,
      attach(model: CutawayModel) {
        source = model;
        wake();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
