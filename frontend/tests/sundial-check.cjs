const assert = require("node:assert/strict");
module.exports = async function light(t, browser, base) {
  const errors = [];
  const open = async (mobile = false) => {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1360, height: 820 },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: mobile ? "reduce" : "no-preference",
    });
    t.after(() => page.close());
    page.setDefaultTimeout(16000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (
        /WebGLProgram|Shader Error|INVALID_OPERATION|INVALID_VALUE|INVALID_ENUM/i.test(
          m.text(),
        )
      )
        errors.push(m.text());
    });
    await page.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const weights = new WeakMap();
      const state = (window.exposure = {
        contexts: 0,
        samples: [],
        layers: [],
        uploads: 0,
        draws: 0,
      });
      const get = gl.getUniformLocation;
      gl.getUniformLocation = function (p, name) {
        const result = get.call(this, p, name);
        if (name === "skyWeights" && result) {
          const layer = [];
          state.layers.push(layer);
          weights.set(result, layer);
        }
        return result;
      };
      const contexts = new WeakSet();
      for (const name of [
        "uniform3f",
        "uniform3fv",
        "drawElements",
        "texImage2D",
        "texSubImage2D",
        "texStorage2D",
      ]) {
        const call = gl[name];
        gl[name] = function (...args) {
          if (this.canvas.closest?.(".st-world")) {
            if (!contexts.has(this)) {
              contexts.add(this);
              state.contexts++;
            }
            if (name.startsWith("uniform") && weights.has(args[0])) {
              const sample =
                name === "uniform3f" ? args.slice(1) : Array.from(args[1]);
              state.samples.push(sample);
              weights.get(args[0]).push(sample);
            }
            if (name.startsWith("tex")) state.uploads++;
            if (name === "drawElements") state.draws++;
          }
          return call.apply(this, args);
        };
      }
    });
    await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
    return page;
  };
  const take = async (p, name) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "dial-" + name + ".png" });
  };
  const phase = async (p, n) => {
    await p.waitForFunction(
      (i) => window.exposure.samples.at(-1)?.[i] === 1,
      n,
    );
  };
  const p = await open();
  const dial = p.locator(".st-sundial");
  await phase(p, 0);
  const start = await p.evaluate(() => window.exposure);
  await take(p, "day");
  await p.keyboard.press("c");
  await p.waitForFunction(() => !!document.pointerLockElement);
  await p.keyboard.press("t");
  await phase(p, 1);
  assert.equal(await dial.getAttribute("data-period"), "dusk");
  await take(p, "dusk");
  await p.keyboard.press("t");
  await phase(p, 2);
  await take(p, "night");
  const metrics = await p.evaluate(() => ({
    ...window.exposure,
    locked: !!document.pointerLockElement,
  }));
  assert.equal(metrics.contexts, 1);
  // Panorama, curved glazing and telescope use the same three daylight
  // weights. A missing or stale reflection would otherwise go unnoticed.
  const active = metrics.layers.filter((layer) => layer.length);
  assert.ok(active.length >= 3, "expected sky, glazing and objective");
  for (const layer of active) {
    for (const step of [0, 1, 2])
      assert.ok(
        layer.some((row) => row[step] === 1),
        "missing daylight phase " + step,
      );
    assert.deepEqual(layer.at(-1), [0, 0, 1]);
  }
  assert.ok(metrics.locked);
  assert.equal(
    metrics.uploads,
    start.uploads,
    "changing time must not upload new images",
  );
  assert.ok(
    metrics.samples.some(([, d]) => d > 0 && d < 1),
    "fade must have intermediate frames",
  );
  await p.keyboard.press("m");
  await p.locator(".st-atlas").waitFor();
  await p.keyboard.press("t");
  assert.equal(await dial.getAttribute("data-period"), "night");
  await p.keyboard.press("Escape");
  await p.locator(".st-atlas").waitFor({ state: "hidden" });
  await p.reload({ waitUntil: "domcontentloaded" });
  await phase(p, 2);
  assert.equal(await dial.getAttribute("data-period"), "night");
  await p.locator(".st-menu").click();
  await p.locator(".st-overlay").waitFor();
  await p.keyboard.press("t");
  assert.equal(await dial.getAttribute("data-period"), "night");
  await p.close();
  const phone = await open(true);
  await phase(phone, 0);
  const button = phone.locator(".st-sundial");
  await button.tap();
  await phase(phone, 1);
  await take(phone, "mobile-dusk");
  await button.tap();
  await phase(phone, 2);
  await take(phone, "mobile-night");
  const samples = await phone.evaluate(() => window.exposure.samples);
  assert.ok(
    samples.every((row) => row.every((n) => n === 0 || n === 1)),
    "no interpolation with reduced motion",
  );
  for (const [width, height] of [
    [320, 480],
    [375, 667],
    [405, 812],
    [411, 820],
    [568, 320],
    [844, 390],
  ]) {
    await phone.setViewportSize({ width, height });
    await phone.waitForFunction((size) => window.innerWidth === size, width);
    await phone.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
    const issue = await phone.evaluate(() => {
      const targets = [
        ...document.querySelectorAll(
          ".st-top .st-logo,.st-top .st-tools button",
        ),
      ];
      let edge = 0;
      for (const el of targets) {
        const r = el.getBoundingClientRect();
        if (
          r.left < edge ||
          r.right > innerWidth + 0.1 ||
          !el.contains(
            document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            ),
          )
        )
          return el.className;
        edge = r.right;
      }
      return null;
    });
    assert.equal(issue, null, width + " header collision " + issue);
    if (width === 320 || width === 844) await take(phone, "mobile-" + width);
  }
  await button.tap();
  await phase(phone, 0);
  assert.deepEqual(errors, []);
};
