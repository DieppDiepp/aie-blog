const assert = require("node:assert/strict");

// Exercise the gap between a working WebGL context and the first real
// draw. A canvas in the DOM and a positioned compass are both too early.
module.exports = async function walkEntry(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 820, height: 480 },
    reducedMotion: "reduce",
  });
  const errors = [], pictures = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (/^\/station\/[12]-\d+\.webp$/.test(path)) pictures.push(path);
  });
  let release;
  const gate = new Promise((resume) => { release = resume; });
  try {
    await page.route("**/*", async (route) => {
      const url = route.request().url();
      if (!url.startsWith(base)) return route.abort();
      // Hold hydration on the cold visit to see what the server painted.
      if (/\/chunks\/app\/page-[^/]+\.js/.test(url)) await gate;
      await route.continue();
    });
    await page.addInitScript(() => {
      const snapshots = (window.entrySamples = []);
      function sample(when) {
        const sky = document.querySelector("[data-walk-entry]");
        const label = sky?.querySelector(".ov-arrival");
        const art = sky?.querySelector(".ov-art");
        const front = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        snapshots.push({
          when,
          cover: !!sky && sky.contains(front),
          status: !!label?.getClientRects().length,
          art: art && getComputedStyle(art, "::after").backgroundImage,
        });
      }
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type !== "webgl2" || !this.matches(".st-world > canvas"))
          return get.call(this, type, ...args);
        sample("initializing");
        const gl = get.call(this, type, ...args);
        if (!gl) return gl;
        // Both floor variants should link once. Replacing the unfinished
        // worker canvases must not invalidate their program keys.
        const floors = (window.floorPrograms = []);
        const source = gl.shaderSource;
        gl.shaderSource = function (shader, code) {
          if (code.includes("float courtFinish("))
            floors.push(code.includes("#define STATION_COURT") ? "court" : "islands");
          return source.call(this, shader, code);
        };
        // Ignore probe and shadow passes drawn into texture buffers.
        const draw = gl.drawElements;
        gl.drawElements = function (...args) {
          if (this.getParameter(this.FRAMEBUFFER_BINDING) === null) {
            sample("drawing");
            this.drawElements = draw;
          }
          return draw.apply(this, args);
        };
        return gl;
      };
    });
    await page.goto(base + "#walk", { waitUntil: "commit" });
    await page.locator(".ov-art").waitFor();
    if (await page.evaluate(() => matchMedia("(scripting: enabled)").matches)) {
      await page.locator(".ov-sky:target .ov-arrival").waitFor({ timeout: 5000 });
      assert.equal(await page.locator(".ov-bottom").isVisible(), false);
    }
    release();
    for (const width of [1672, 900]) {
      if (width === 900) {
        pictures.length = 0;
        await page.setViewportSize({ width: 390, height: 812 });
        await page.reload({ waitUntil: "commit" });
      }
      await page.locator(".st-world[data-painted] > canvas").waitFor({ timeout: 45000 });
      assert.equal(await page.locator("[data-walk-entry]").isVisible(), false);
      assert.ok(await page.locator(".st-camera").isVisible());
      assert.ok(await page.locator(".st-tune-key").isVisible());
      assert.deepEqual(await page.evaluate(() => window.floorPrograms.sort()), [
        "court",
        "islands",
      ]);
      const samples = await page.evaluate(() => window.entrySamples);
      assert.deepEqual(samples.map((s) => s.when), ["initializing", "drawing"]);
      const path = "/station/1-" + width + ".webp";
      for (const frame of samples) {
        assert.ok(frame.cover && frame.status, JSON.stringify(frame));
        assert.ok(frame.art.includes(path), frame.art);
      }
      assert.ok(pictures.every((p) => p === path), pictures.join(" "));
    }
    await page.evaluate(() => { location.hash = "#home"; });
    await page.locator(".ov-intro").waitFor();
    assert.equal(await page.locator(".ov-arrival").isVisible(), false);
    assert.equal(await page.locator(".st-world").count(), 0);

    // Re-enter from the overview while all further chunks are held.
    // The menu must stay usable even before the dynamic HUD CSS arrives.
    await page.reload({ waitUntil: "networkidle" });
    let resumeWalk;
    const hold = new Promise((resume) => { resumeWalk = resume; });
    await page.route("**/*.js*", async (route) => {
      await hold;
      await route.continue();
    });
    try {
      await page.evaluate(() => { location.hash = "walk"; });
      await page.locator("[data-walk-entry] .ov-arrival").waitFor();
      await page.locator(".st-loading").waitFor({ state: "attached" });
      for (const width of [320, 390, 844]) {
        await page.setViewportSize({ width, height: 740 });
        const menu = await page.locator(".st-top .st-menu").boundingBox();
        assert.ok(menu && menu.x + menu.width <= width, "menu clipped at " + width);
        assert.ok(await page.locator(".st-sound").isVisible());
        assert.equal(await page.locator(".st-tune-key").isVisible(), false);
        assert.equal(await page.locator(".st-camera").isVisible(), false);
      }
      await page.evaluate(() => { location.hash = "home"; });
      await page.locator(".ov-intro").waitFor();
    } finally {
      resumeWalk();
    }
    assert.deepEqual(errors, []);
  } finally {
    release();
    await page.close();
  }
};
