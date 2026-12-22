// For fallback tests, keep the GPU unavailable across replacement canvases.
module.exports = function blockGraphics(canvas) {
  const gl = canvas.getContext("webgl2");
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    if (kind === "webgl2" && this !== canvas) return null;
    return get.call(this, kind, ...args);
  };
  gl.getExtension("WEBGL_lose_context").loseContext();
};
