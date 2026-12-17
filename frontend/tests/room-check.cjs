const assert = require("node:assert/strict");
module.exports = async function room(t, browser, base) {
  const p = await browser.newPage({
    viewport: { width: 1360, height: 800 },
    reducedMotion: "reduce",
    hasTouch: true,
  });
  t.after(() => p.close());
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  // Exercise the lightweight, illustrated author desk when WebGL is unavailable.
  await p.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith("webgl") ? null : get.call(this, type, ...args);
    };
  });
  await p.goto(base + "#desk", { waitUntil: "domcontentloaded" });
  await p.locator(".author-room .desk-source").waitFor();
  await p.evaluate(() => document.fonts.ready);
  assert.equal(
    await p
      .locator(".studio-light")
      .evaluate((e) => e.getAnimations({ subtree: true }).length),
    0,
  );
  for (const [width, height] of [
    [1360, 800],
    [1920, 1080],
    [2560, 1080],
    [1024, 768],
    [820, 1180],
    [390, 844],
    [320, 640],
    [320, 480],
    [375, 520],
    [667, 375],
    [844, 390],
    [568, 320],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForFunction(
      ([w, h]) =>
        innerWidth === w &&
        innerHeight === h &&
        document.querySelector(".station").offsetHeight === h,
      [width, height],
    );
    await p.locator(".author-plate img").evaluate((el) => el.decode());
    // A touch viewport may keep the previous visual scale for one frame.
    await p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const issue = await p.evaluate(() => {
      const box = (e) => e.getBoundingClientRect();
      const pins = [...document.querySelectorAll(".desk-hotspots > *")].filter(
        (e) => e.offsetWidth,
      );
      if (pins.length < 2) return "missing pin";
      const rects = [];
      for (const target of [
        ...pins,
        document.querySelector(".st-back"),
        ...document.querySelectorAll(".st-actions a"),
      ]) {
        const { x, y, width, height, right, bottom } = box(target);
        if (target.matches(".st-actions a")) {
          const range = document.createRange();
          range.selectNodeContents(target);
          // Fallback fonts for arrows may have a slightly different baseline.
          const tops = Array.from(range.getClientRects(), (rect) => rect.top);
          if (
            Math.max(...tops) - Math.min(...tops) >
            parseFloat(getComputedStyle(target).fontSize) / 2
          )
            return "wrapped action " + target.textContent;
        }
        if (
          x < 0 ||
          right > innerWidth ||
          y < 0 ||
          bottom > innerHeight ||
          !target.contains(
            document.elementFromPoint(x + width / 2, y + height / 2),
          )
        )
          return "blocked " + target.className + " at " + x + "," + y;
        if (
          rects.some(
            (r) =>
              r.left < right && r.right > x && r.top < bottom && r.bottom > y,
          )
        )
          return "intersection " + target.className;
        rects.push(box(target));
      }
      return null;
    });
    if (
      process.env.STATION_SCREENSHOTS &&
      (issue || [1360, 390, 320, 667].includes(width))
    )
      await p.screenshot({ path: "room-" + width + "-" + height + ".png" });
    assert.equal(issue, null, width + "x" + height + ": " + issue);
  }
  await p.setViewportSize({ width: 1360, height: 800 });
  await p.keyboard.press("m");
  await p.locator(".st-atlas").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".st-atlas").waitFor({ state: "hidden" });
  await p.locator(".desk-rack").focus();
  await p.keyboard.press("f");
  await p.waitForURL("**/#machine");
  await p.goBack({ waitUntil: "domcontentloaded" });
  await p.locator(".author-room .desk-source").waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator(".desk-source").tap();
  await p.waitForURL("**/projects");
  assert.deepEqual(errors, []);
};
