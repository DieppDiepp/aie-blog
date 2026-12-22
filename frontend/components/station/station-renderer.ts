import { WebGLRenderer } from "three";

export class StationContextError extends Error {}

// Negotiate before constructing Three so a rejected request cannot leave
// a second set of context listeners on this canvas.
export function stationContext(
  canvas: HTMLCanvasElement,
  walking: boolean,
  coarse: boolean,
  basicOnly = false,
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
  for (const options of basicOnly ? [basic] : [preferred, basic]) {
    try {
      const gl = canvas.getContext("webgl2", options);
      if (gl && !gl.isContextLost() && gl.getContextAttributes()) return gl;
    } catch (error) {
      if (options === basic)
        throw new StationContextError("WebGL 2 request failed", {
          cause: error,
        });
    }
  }
  throw new StationContextError("WebGL 2 unavailable");
}

export function createStationRenderer(
  canvas: HTMLCanvasElement,
  walking: boolean,
  basicOnly = false,
) {
  const context = stationContext(
    canvas,
    walking,
    matchMedia("(pointer:coarse)").matches,
    basicOnly,
  );
  try {
    const renderer = new WebGLRenderer({
      canvas,
      context,
      antialias: context.getContextAttributes()?.antialias,
    });
    renderer.setClearAlpha(1);
    return renderer;
  } catch (error) {
    if (context.isContextLost())
      throw new StationContextError("WebGL 2 lost during initialization", {
        cause: error,
      });
    context.getExtension("WEBGL_lose_context")?.loseContext();
    throw error;
  }
}
