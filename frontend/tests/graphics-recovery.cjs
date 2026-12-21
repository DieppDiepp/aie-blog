const assert = require("node:assert/strict");
module.exports = async function checkRecovery(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 720, height: 480 },
    reducedMotion: "reduce",
  });
  try {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (
        (msg.type() === "error" || msg.type() === "warning") &&
        /WebGLProgram|program not valid|Shader Error|invalid mailbox|INVALID_(VALUE|OPERATION|FRAMEBUFFER_OPERATION)|Framebuffer is incomplete|not a shared image/i.test(
          msg.text(),
        )
      )
        errors.push(msg.text());
    });
    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, "requestPointerLock", {
        value: undefined,
      });
      const get = HTMLCanvasElement.prototype.getContext;
      window.requests = [];
      // WebGL 2 can be available without renderable floating-point colours.
      // Exercise the second recovery in that configuration.
      window.compact = false;
      window.packedMaps = 0;
      const gl = WebGL2RenderingContext.prototype;
      // Capture the exact projection shared by the production materials.
      const source = gl.shaderSource;
      gl.shaderSource = function (shader, code) {
        const start = code.indexOf("vec2 skyProjection(");
        if (start !== -1 && !window.skyProjectionGLSL)
          window.skyProjectionGLSL = code.slice(
            start,
            code.indexOf("vec3 skyColor(", start),
          );
        return source.apply(this, arguments);
      };
      const extension = gl.getExtension;
      gl.getExtension = function (name) {
        if (window.compact && /color_buffer_(half_)?float/i.test(name))
          return null;
        return extension.call(this, name);
      };
      const storage = gl.texStorage2D;
      gl.texStorage2D = function (target, levels, format, width, height) {
        if (
          window.compact &&
          format === this.RGB9_E5 &&
          width === 336 &&
          height === 128
        )
          window.packedMaps++;
        return storage.apply(this, arguments);
      };
      window.block = true;
      HTMLCanvasElement.prototype.getContext = function (name, opts) {
        if (name === "webgl2" && this.closest(".st-world") && opts) {
          window.requests.push([opts.powerPreference, opts.antialias]);
          if (window.block || opts.powerPreference === "high-performance")
            return null;
        }
        return get.apply(this, arguments);
      };
    });
    await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    const retry = page.getByRole("button", { name: "Thử lại 3D" });
    await retry.waitFor({ timeout: 14000 });
    assert.match(
      await page.locator(".ov-intro [role=status]").innerText(),
      /WebGL 2/,
    );
    assert.deepEqual(await page.evaluate(() => window.requests.slice(0, 2)), [
      ["high-performance", true],
      ["default", false],
    ]);
    await page.evaluate(() => (window.block = false));
    const resume = async () => {
      await retry.evaluate((button) => button.click());
      await page.waitForFunction(
        () => !!document.querySelector(".st-compass span")?.style.transform,
        null,
        { timeout: 35000 },
      );
      assert.equal(new URL(page.url()).hash, "#walk");
      assert.equal(await page.locator(".st-world > canvas").count(), 1);
    };
    await resume();
    await page.evaluate(() =>
      document
        .querySelector(".st-world > canvas")
        .dispatchEvent(new Event("webglcontextlost")),
    );
    await retry.waitFor();
    assert.match(
      await page.locator(".ov-intro [role=status]").innerText(),
      /ngắt phiên/,
    );
    assert.equal(await page.locator('.ov-intro a[href="/blog"]').count(), 1);
    await page.evaluate(() => (window.compact = true));
    await resume();
    await page.waitForFunction(() => window.packedMaps > 0, null, {
      timeout: 15000,
    });
    await page.evaluate(require("./sky-projection.cjs"));
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
};
