// Run with node tests/whale-browser.cjs against the local preview.
// Inspect the active WebGL program, not instance counts. The lamps and
// the clouds both use instanced quads in the same frame after sunset.
const { chromium } = require("playwright-core");
const test = require("node:test");
const assert = require("node:assert/strict");
const base =
  "http://127.0.0.1:" + Number(process.env.STATION_PORT || 3418) + "/";

test("cloud sea in Chrome", { timeout: 135000 }, async (t) => {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  for (const [name, phone, reduced, light] of [
    ["daylight", false, false, "day"],
    ["touch at night", true, false, "night"],
    ["reduced motion", true, true, "dusk"],
  ])
    await t.test(name, async (t) => {
      const page = await browser.newPage({
        viewport: phone
          ? { width: 390, height: 844 }
          : { width: 1280, height: 760 },
        isMobile: phone,
        hasTouch: phone,
        reducedMotion: reduced ? "reduce" : "no-preference",
      });
      t.after(() => page.close());
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (/Shader Error|INVALID_|WebGLProgram/.test(m.text()))
          errors.push(m.text().slice(-420));
      });
      await page.route("**/*", (r) =>
        r.request().url().startsWith(base) ? r.continue() : r.abort(),
      );
      await page.addInitScript((light) => {
        localStorage.setItem("aie.plaza.light.v1", light);
        sessionStorage.setItem(
          "aie.pose",
          JSON.stringify({ x: 0, z: 11, yaw: 0.44, heading: 0.44 + Math.PI }),
        );
        const gl = WebGL2RenderingContext.prototype;
        const lookup = gl.getUniformLocation,
          use = gl.useProgram,
          draw = gl.drawElementsInstanced,
          clear = gl.clear;
        const skies = new WeakSet(),
          whales = new WeakSet(),
          current = new WeakMap();
        const s = (window.skyTest = {
          clouds: 0,
          peak: 0,
          bank: 0,
          max: 0,
          animal: 0,
        });
        gl.getUniformLocation = function (program, key) {
          const loc = lookup.call(this, program, key);
          if (loc && key === "breach") skies.add(program);
          if (loc && key === "bankAngle") whales.add(program);
          return loc;
        };
        gl.useProgram = function (program) {
          current.set(this, program);
          return use.call(this, program);
        };
        gl.clear = function (mask) {
          if (
            this.canvas.closest?.(".st-world") &&
            mask & this.COLOR_BUFFER_BIT
          )
            s.clouds = 0;
          return clear.call(this, mask);
        };
        gl.drawElementsInstanced = function (...args) {
          if (skies.has(current.get(this))) {
            s.peak = Math.max(s.peak, ++s.clouds);
            const count = args.at(-1);
            s.bank = s.bank || count;
            s.max = Math.max(s.max, count);
          }
          return draw.apply(this, args);
        };
        const drawHull = gl.drawElements;
        gl.drawElements = function (...args) {
          if (whales.has(current.get(this))) s.animal++;
          return drawHull.apply(this, args);
        };
      }, light);
      await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.skyTest.bank > 0, null, {
        timeout: 17000,
      });
      await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
      await page.waitForTimeout(400);
      await page.clock.pauseAt(new Date("2026-01-01T12:00:04Z"));
      // Tick in short steps. The plaza deliberately caps long frames at 100 ms.
      for (let i = 0; i < 125; i++) await page.clock.fastForward(92);
      const stats = await page.evaluate(() => window.skyTest);
      assert.deepEqual(errors, []);
      assert.equal(stats.peak, 1);
      assert.equal(stats.animal > 0, !reduced, JSON.stringify(stats));
      assert.equal(stats.max > stats.bank, !reduced, JSON.stringify(stats));
    });
});
