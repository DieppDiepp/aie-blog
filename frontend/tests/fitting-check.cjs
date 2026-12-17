const assert = require("node:assert/strict");
module.exports = async function fitting(t, browser, base) {
  const p = await browser.newPage({
    viewport: { width: 1360, height: 820 },
    reducedMotion: "reduce",
    hasTouch: true,
  });
  t.after(() => p.close());
  const errors = [];
  p.setDefaultTimeout(16000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (
      /WebGLProgram|Shader Error|INVALID_OPERATION|INVALID_VALUE|mergeGeometries/.test(
        m.text(),
      )
    )
      errors.push(m.text().slice(0, 320));
  });
  await p.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  await p.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const clear = gl.clear;
    const canvases = new Set();
    window.paints = 0;
    window.displays = 0;
    gl.clear = function (...args) {
      if (this.canvas.closest?.(".ft-room,.st-world")) {
        window.paints++;
        canvases.add(this.canvas);
        window.displays = canvases.size;
      }
      return clear.apply(this, args);
    };
  });
  const button = (name, root = p) =>
    root.getByRole("button", { name, exact: true });
  const scene = p.locator('.ft-room[open][data-state="ready"]');
  const action = (name) => button(name, scene);
  const saved = () =>
    p.evaluate(() => localStorage.getItem("aie.walk.options.v1"));
  const settle = () =>
    p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
        ),
    );
  const shot = async (id) => {
    await settle();
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "stand-" + id + ".png" });
  };
  await p.goto(base, { waitUntil: "domcontentloaded" });
  await button("Xem nhân vật 3D").waitFor();
  const initial = await saved();
  assert.equal(await p.evaluate(() => window.displays), 0);
  await button("Xem nhân vật 3D").click();
  await scene.waitFor();
  await p.waitForFunction(() => window.paints > 0);
  await shot("home");
  assert.equal(
    await scene.getByRole("button", { name: /^(Chọn )?(Nam|Nữ)$/ }).count(),
    0,
  );
  await action("Cận cảnh").click();
  await shot("face");
  await action("Đổi biểu cảm · Tự nhiên").click();
  await action("Đổi biểu cảm · Nháy mắt").waitFor();
  await p.keyboard.press("ArrowLeft");
  await p.keyboard.press("m");
  await p.keyboard.press("f");
  assert.equal(await p.locator(".st-world,.st-atlas").count(), 0);
  assert.equal(await saved(), initial);
  await action("Toàn thân").click();
  await action("Chạy").tap();
  await shot("run");
  const still = await p.evaluate(() => window.paints);
  await settle();
  assert.equal(await p.evaluate(() => window.paints), still);
  await action("Phát chuyển động").tap();
  await p.waitForFunction((n) => window.paints > n + 3, still);
  await action("Tạm dừng chuyển động").tap();
  await action("Lướt").tap();
  await shot("dash");
  await action("Nhảy").tap();
  await shot("jump");
  await action("Đứng").tap();
  const area = await scene.locator(".ft-space").boundingBox();
  const x = area.x + area.width / 2,
    y = area.y + area.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 188, y, { steps: 4 });
  await p.mouse.up();
  await shot("turn");
  for (const [width, height] of [
    [320, 480],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [900, 600],
    [1360, 820],
  ]) {
    await p.setViewportSize({ width, height });
    await shot(width);
    const missed = await scene.locator("button").evaluateAll((buttons) =>
      buttons
        .filter((b) => {
          const r = b.getBoundingClientRect();
          return (
            r.left < -0.1 ||
            r.top < -0.1 ||
            r.right > innerWidth + 0.1 ||
            r.bottom > innerHeight + 0.1 ||
            !b.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            )
          );
        })
        .map((b) => b.getAttribute("aria-label") || b.textContent),
    );
    assert.deepEqual(missed, [], width + "px " + missed);
  }
  await action("Đóng xem trước").click();
  await scene.waitFor({ state: "detached" });
  assert.equal(await saved(), initial);
  // A lost home context must still allow closing the preview.
  await button("Xem nhân vật 3D").click();
  await scene.waitFor();
  await scene.locator("canvas").dispatchEvent("webglcontextlost");
  await p.locator('.ft-room[data-state="failed"] [role="status"]').waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".ft-room").waitFor({ state: "detached" });
  assert.equal(await saved(), initial);
  await p.locator(".ov-intro .st-main").click();
  const ready = () =>
    p.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
  await ready();
  const pose = () =>
    p.locator(".st-compass span").evaluate((el) => el.style.transform);
  const before = await pose();
  const preferences = await saved();
  const displays = await p.evaluate(() => window.displays);
  await p.keyboard.press("o");
  const tune = p.locator(".st-tune[open]");
  await button("Xem nhân vật 3D", tune).tap();
  await scene.waitFor();
  await action("Cận cảnh").tap();
  await shot("shared");
  assert.equal(await p.locator(".ft-room canvas").count(), 0);
  await action("Đổi biểu cảm · Tự nhiên").tap();
  await p.keyboard.press("Escape");
  await scene.waitFor({ state: "detached" });
  await tune.waitFor();
  await button("Xem nhân vật 3D", tune).click();
  await action("Cận cảnh").waitFor();
  await action("Đổi biểu cảm · Tự nhiên").waitFor();
  await action("Đóng xem trước").click();
  await scene.waitFor({ state: "detached" });
  await tune.waitFor();
  assert.equal(await saved(), preferences);
  await p.keyboard.press("Escape");
  await tune.waitFor({ state: "detached" });
  await p.locator('.st-world[data-avatar="female"]').waitFor();
  assert.equal(await pose(), before);
  assert.equal(await p.evaluate(() => window.displays), displays);
  assert.equal(await saved(), preferences);
  assert.deepEqual(errors, []);
};
