const assert = require("node:assert/strict");
module.exports = async function options(t, b, base) {
  const errors = [];
  async function open(phone) {
    const p = await b.newPage({
      viewport: phone
        ? { width: 390, height: 844 }
        : { width: 1360, height: 820 },
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: "reduce",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(14000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (/INVALID_OPERATION|WebGLProgram|Shader Error/.test(m.text()))
        errors.push(m.text());
    });
    await p.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    // Sample actual WebGL calls, including the animated characters. Keep a
    // guard against losing frustum clipping or replacing it with one draw
    // per small patch. Use the unmodified spawn pose before any input.
    await p.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype,
        clear = gl.clear;
      window.frameStats = { draws: 0, triangles: 0 };
      gl.clear = function (mask) {
        if (this.canvas.closest?.(".st-world") && mask & this.COLOR_BUFFER_BIT)
          window.frameStats = { draws: 0, triangles: 0 };
        return clear.call(this, mask);
      };
      for (const method of [
        "drawElements",
        "drawElementsInstanced",
        "drawArrays",
        "drawArraysInstanced",
      ]) {
        const draw = gl[method];
        gl[method] = function (...args) {
          if (
            this.canvas.closest?.(".st-world") &&
            args[0] === this.TRIANGLES
          ) {
            const count = method.startsWith("drawArrays") ? args[2] : args[1];
            const copies = method.endsWith("Instanced") ? args.at(-1) : 1;
            window.frameStats.triangles += (count * copies) / 3;
            window.frameStats.draws++;
          }
          return draw.apply(this, args);
        };
      }
    });
    await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await ready(p);
    const frame = await p.evaluate(() => window.frameStats);
    assert.ok(frame.draws > 20 && frame.draws <= 85, JSON.stringify(frame));
    assert.ok(
      frame.triangles > 30000 && frame.triangles < (phone ? 92500 : 138000),
      JSON.stringify(frame),
    );
    return p;
  }
  const ready = (p) =>
    p.waitForFunction(
      () => !!document.querySelector(".st-compass span")?.style.transform,
    );
  const snap = async (p, file) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "adjust-" + file + ".png" });
  };
  const pose = (p) =>
    p.locator(".st-compass span").evaluate((e) => e.style.transform);
  const settings = (p) => p.locator(".st-tune[open]");
  const persisted = (p) =>
    p.evaluate(() => JSON.parse(localStorage.getItem("aie.walk.options.v1")));
  const header = async (p) => {
    const issue = await p.evaluate(() => {
      for (const el of document.querySelectorAll(".st-top button,.st-logo")) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        if (
          r.x < 0 ||
          r.right > innerWidth + 0.5 ||
          !el.contains(
            document.elementFromPoint(
              r.x + 0.5 * r.width,
              r.y + 0.5 * r.height,
            ),
          )
        )
          return [innerWidth, el.outerHTML.slice(0, 110), r.x, r.right];
      }
      return null;
    });
    assert.equal(issue, null, JSON.stringify(issue));
  };
  const p = await open(false);
  await header(p);
  const d = settings(p);
  const k = p.keyboard;
  const original = await pose(p);
  await k.press("o");
  await d.waitFor();
  await d.getByRole("button", { name: "Trái", exact: true }).click();
  await d.getByRole("slider").press("ArrowRight");
  await d.getByRole("switch").nth(1).click();
  await d.getByRole("switch").last().click();
  await d.getByRole("button", { name: "Nhẹ", exact: true }).click();
  await snap(p, "desktop");
  await k.press("m");
  await k.press("w");
  await k.press("f");
  assert.equal(await pose(p), original);
  assert.equal(await p.locator(".st-atlas,.st-atlas-pending").count(), 0);
  await k.press("Escape");
  await d.waitFor({ state: "detached" });
  assert.equal(await persisted(p), null);
  assert.equal(await p.locator(".st-world").getAttribute("data-labels"), "on");
  await p.locator(".st-tune-key").click();
  await d.getByRole("button", { name: "Trái", exact: true }).click();
  await d.getByRole("slider").press("End");
  await d.getByRole("switch").last().click();
  await d.getByRole("button", { name: "Nhẹ", exact: true }).click();
  await d.getByText("Áp dụng").click();
  await d.waitFor({ state: "detached" });
  await p.waitForFunction(
    () => document.querySelector(".st-world canvas")?.width < 1200,
  );
  assert.equal(await p.locator(".st-marker:visible").count(), 0);
  assert.deepEqual(await persisted(p), {
    avatar: "male",
    sensitivity: 180,
    inverted: false,
    tap: true,
    labels: false,
    steady: false,
    framing: "left",
    quality: "light",
  });
  await p.reload({ waitUntil: "domcontentloaded" });
  await ready(p);
  assert.equal(await p.locator(".st-world").getAttribute("data-labels"), "off");
  assert.equal(await p.locator(".st-marker:visible").count(), 0);
  await snap(p, "shoulder");
  await p.mouse.click(650, 510);
  await p.waitForFunction(() => !!document.pointerLockElement);
  await k.down("w");
  await p.waitForFunction(
    (v) => document.querySelector(".st-compass span").style.transform !== v,
    original,
  );
  await k.press("o");
  await d.waitFor();
  await p.waitForFunction(() => !document.pointerLockElement);
  await k.up("w");
  const stopped = await pose(p);
  await d.getByText("Mặc định").click();
  await d.getByText("Áp dụng").click();
  await p.waitForFunction(() => !!document.pointerLockElement);
  await p.waitForTimeout(450);
  assert.equal(await pose(p), stopped);
  assert.equal((await persisted(p)).framing, "center");
  await k.down("d");
  await p.waitForFunction(
    (v) => document.querySelector(".st-compass span").style.transform !== v,
    stopped,
  );
  await k.press("Escape");
  await p.waitForFunction(() => !document.pointerLockElement);
  const atRelease = await pose(p);
  await p.waitForTimeout(470);
  assert.equal(await pose(p), atRelease);
  await k.up("d");
  await p.locator(".st-tune-key").click();
  await d.getByRole("button", { name: "Phải", exact: true }).click();
  await d.getByText("Áp dụng").click();
  await k.press("r");
  await p.locator(".st-marker").filter({ hasText: "Lõi tri thức" }).click();
  await p.locator(".st-interact").waitFor();
  const popup = await p.locator(".st-interact").boundingBox();
  assert.ok(popup.x + popup.width < 1360 * 0.56);
  await snap(p, "right");
  await p.close();
  const phone = await open(true);
  const panel = settings(phone);
  for (const [width, height] of [
    [320, 480],
    [568, 320],
    [390, 844],
    [412, 915],
    [520, 660],
    [700, 500],
    [1152, 730],
    [390, 844],
  ]) {
    await phone.setViewportSize({ width, height });
    await phone.waitForFunction(
      ([w, h]) => innerWidth === w && innerHeight === h,
      [width, height],
    );
    await phone.waitForTimeout(100);
    await header(phone);
    await phone.locator(".st-tune-key").tap();
    await panel.waitFor();
    await snap(phone, "mobile-" + width);
    assert.ok(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await panel.getByRole("switch").nth(2).tap();
    await panel.getByText("Áp dụng").tap();
    await panel.waitFor({ state: "detached" });
  }
  await phone.locator(".st-tune-key").tap();
  await panel.getByText("Mặc định").tap();
  await panel.getByRole("switch").nth(2).tap();
  await panel.getByText("Áp dụng").tap();
  assert.equal((await persisted(phone)).tap, false);
  const place = await pose(phone);
  await phone.touchscreen.tap(211, 390);
  await phone.waitForTimeout(650);
  assert.equal(await pose(phone), place);
  assert.equal(await phone.locator(".st-guidance").count(), 0);
  // Deliberate routing from a marker stays available when floor taps are disabled.
  await phone.locator(".st-marker").filter({ hasText: "Lõi tri thức" }).tap();
  await phone.locator(".st-interact").waitFor();
  await phone.locator(".st-interact button").first().tap();
  await phone.waitForSelector('.st-world[data-depth="slots"] .vault-slots');
  assert.ok(phone.url().endsWith("#walk"));
  assert.deepEqual(errors, []);
};
