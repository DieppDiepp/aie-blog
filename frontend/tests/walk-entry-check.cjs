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
          when, at: performance.now(),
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
        window.wallPrograms = 0;
        const source = gl.shaderSource;
        gl.shaderSource = function (shader, code) {
          if (code.includes("uniform bool brushedMetal;")) window.wallPrograms++;
          if (code.includes("float courtFinish("))
            floors.push(code.includes("#define STATION_COURT") ? "court" : "islands");
          return source.call(this, shader, code);
        };
        // Keep pipeline creation and large image uploads out of the
        // first on-screen draw sequence. Later streamed assets are fine.
        const surface = this.parentElement;
        const late = window.lateWork = [];
        let drawing = false;
        for (const op of ["linkProgram", "texSubImage2D"]) {
          const fn = gl[op];
          gl[op] = function (...args) {
            if (drawing && !surface.hasAttribute("data-painted")) {
              const image = args.at(-1);
              if (op === "linkProgram" || image?.width * image?.height >= 1024 ** 2)
                late.push(op);
            }
            return fn.apply(this, args);
          };
        }
        // Ignore probe and shadow passes drawn into texture buffers.
        const draw = gl.drawElements;
        gl.drawElements = function (...args) {
          if (this.getParameter(this.FRAMEBUFFER_BINDING) === null) {
            drawing = true;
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
        // Reproduce a reload with the world still streaming its near scenery.
        await page.waitForTimeout(5000);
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
      assert.equal(await page.evaluate(() => window.wallPrograms), 1);
      assert.deepEqual(await page.evaluate(() => window.lateWork), []);
      const { samples, fcp } = await page.evaluate(() => ({
        samples: window.entrySamples,
        fcp: performance.getEntriesByName("first-contentful-paint", "paint")[0]?.startTime,
      }));
      assert.deepEqual(samples.map((s) => s.when), ["initializing", "drawing"]);
      // Relative order matters here, not the absolute speed of the test GPU.
      const draw = samples[1].at;
      assert.ok(fcp > 0 && fcp <= draw, "cover must paint before WebGL " +
        JSON.stringify({ width, fcp, draw }));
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
  await walkPressure(browser, base);
  await bridgeHorizon(browser, base);
};

// Restore a steep view of the deck facing the library. The first few
// steps uncover the cliffs, terraces and trees almost simultaneously.
// Observe when the actual programs link, independent of driver speed.
async function bridgeHorizon(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 760, height: 442 },
    reducedMotion: "no-preference",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.route("**/*", (route) =>
      route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    await page.addInitScript(() => {
      const yaw = 0.974;
      sessionStorage.setItem("aie.pose", JSON.stringify({
        x: -6.43, z: -4.36, yaw, heading: Math.PI + yaw,
      }));
      const gl = WebGL2RenderingContext.prototype;
      const shaders = new WeakMap(), programs = new WeakMap();
      const markers = ["attribute vec2 bankSheet", "vec4 terraceWorld", "attribute float trunkFade"];
      const standards = new WeakSet();
      let active;
      const state = window.horizon = { sent: 0, links: [], standards: [] };
      for (const op of ["shaderSource", "attachShader", "linkProgram", "fenceSync",
                        "useProgram", "drawElementsInstanced"]) {
        const run = gl[op];
        gl[op] = function (a, b) {
          if (this.canvas.matches?.(".st-world > canvas")) {
            if (op === "shaderSource") {
              const marker = markers.findIndex((text) => b.includes(text));
              if (marker >= 0) shaders.set(a, marker);
              if (b.includes("float insignia(")) standards.add(a);
            }
            if (op === "attachShader" && standards.has(b)) standards.add(a);
            if (op === "useProgram") active = a;
            if (op === "drawElementsInstanced" && standards.has(active))
              state.standards.push([state.sent, this.isEnabled(this.BLEND)]);
            if (op === "attachShader" && shaders.has(b)) programs.set(a, shaders.get(b));
            if (op === "linkProgram" && programs.has(a))
              state.links.push([programs.get(a), state.sent]);
            if (op === "fenceSync") state.sent++;
          }
          return run.apply(this, arguments);
        };
      }
    });
    await page.goto(base + "#walk", { waitUntil: "commit" });
    await page.waitForFunction(() => window.horizon.sent >= 12, null, { timeout: 45000 });
    const from = await page.evaluate(() => {
      const pose = document.querySelector(".st-compass span").style.transform;
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", key: "w" }));
      return { pose, sent: window.horizon.sent };
    });
    await page.waitForFunction(({ pose, sent }) =>
      window.horizon.sent >= sent + 24 &&
      document.querySelector(".st-compass span").style.transform !== pose, from,
    );
    const { links, standards } = await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW", key: "w" }));
      return window.horizon;
    });
    assert.ok(standards.length > 0 && standards.every(([, blend]) => blend));
    assert.equal(new Set(standards.map(([frame]) => frame)).size, standards.length);
    assert.deepEqual(links.sort(), [[0, 1], [1, 1], [2, 1]]);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

// Stall only the outdoor fences. The simulation should sample W down and
// up while the last submitted view is still on screen. No timing threshold
// depends on the speed of the particular GPU running the test.
async function walkPressure(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.route("**/*", (route) =>
      route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, "requestPointerLock", {
        value: undefined,
      });
      const gl = WebGL2RenderingContext.prototype;
      const fence = gl.fenceSync, poll = gl.clientWaitSync, free = gl.deleteSync;
      const draw = gl.drawElements;
      const pending = new Set();
      const state = window.pressure = {
        sent: 0, peak: 0, draws: 0, blocked: [], armed: false,
      };
      gl.drawElements = function (...args) {
        if (this.canvas.matches?.(".st-world > canvas")) state.draws++;
        return draw.apply(this, args);
      };
      gl.fenceSync = function (...args) {
        const token = fence.apply(this, args);
        if (token && this.canvas.matches?.(".st-world > canvas")) {
          pending.add(token);
          state.sent++;
          state.peak = Math.max(state.peak, pending.size);
        }
        return token;
      };
      gl.deleteSync = function (token) {
        pending.delete(token);
        return free.call(this, token);
      };
      gl.clientWaitSync = function (token, flags, timeout) {
        if (pending.has(token)) {
          if (timeout || flags) throw Error("blocking WebGL wait");
          if (state.armed && state.blocked.length < 12) {
            state.blocked.push({
              submitted: state.sent, draws: state.draws, pending: pending.size,
              held: this.canvas.dataset.drive || "",
              radar: document.querySelector(".st-compass span").style.transform,
            });
            const n = state.blocked.length;
            if (n === 1 || n === 7)
              queueMicrotask(() => window.dispatchEvent(
                new KeyboardEvent(n === 1 ? "keydown" : "keyup", {
                  code: "KeyW", key: "w",
                }),
              ));
            return this.TIMEOUT_EXPIRED;
          }
        }
        return poll.call(this, token, flags, timeout);
      };
    });
    await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.pressure.sent >= 4, null, {
      timeout: 45000,
    });
    const origin = await page.evaluate(() => {
      window.pressure.armed = true;
      return document.querySelector(".st-compass span").style.transform;
    });
    await page.waitForFunction(() => {
      const { blocked, sent } = window.pressure;
      return blocked.length === 12 && sent > blocked.at(-1).submitted;
    });
    const { blocked, peak } = await page.evaluate(() => window.pressure);
    assert.equal(peak, 2);
    // A slow startup may already have reserved a slot. The synthetic W
    // can fill that one slot. No frame may pass two unsignalled fences.
    const first = blocked[0];
    assert.ok(first.pending === 1 || first.pending === 2);
    assert.equal(blocked.at(-1).submitted - first.submitted, 2 - first.pending);
    const full = blocked.filter((s) => s.pending === 2);
    assert.ok(full.length >= 6);
    assert.equal(new Set(full.map((s) => s.submitted)).size, 1);
    assert.equal(new Set(full.map((s) => s.draws)).size, 1);
    assert.ok(blocked.some((s) => s.held === "w"));
    assert.equal(blocked.at(-1).held, "");
    assert.notEqual(blocked.at(-1).radar, origin, "live position froze with GPU");
    await page.waitForFunction((from) =>
      document.querySelector(".st-compass span").style.transform !== from, origin,
    );
    await page.reload({ waitUntil: "commit" });
    await page.locator(".st-world[data-painted] > canvas").waitFor({ timeout: 45000 });
    await page.waitForFunction(() => window.pressure.sent >= 3);
    assert.equal(await page.locator("[data-walk-entry]").isVisible(), false);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
