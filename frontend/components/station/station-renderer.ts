import { WebGLRenderer } from "three";

// Negotiate before constructing Three so a rejected request cannot leave
// a second set of context listeners on this canvas.
export function stationContext(
  canvas: HTMLCanvasElement,
  walking: boolean,
  coarse: boolean,
) {
  const preferred: WebGLContextAttributes = {
    antialias: !walking || !coarse,
    powerPreference: walking ? "high-performance" : "low-power",
    alpha: true,
  };
  const basic: WebGLContextAttributes = {
    alpha: true,
    antialias: false,
    powerPreference: "default",
  };
  for (const options of [preferred, basic]) {
    try {
      const gl = canvas.getContext("webgl2", options);
      if (gl && !gl.isContextLost()) return gl;
    } catch (error) {
      if (options === basic) throw error;
    }
  }
  throw new Error("WebGL 2 unavailable");
}

export function createStationRenderer(
  canvas: HTMLCanvasElement,
  walking: boolean,
) {
  const context = stationContext(
    canvas,
    walking,
    matchMedia("(pointer:coarse)").matches,
  );
  const renderer = new WebGLRenderer({
    canvas,
    context,
    antialias: context.getContextAttributes()?.antialias,
  });
  renderer.setClearAlpha(1);
  return renderer;
}
