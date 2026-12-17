const assert = require("node:assert/strict");
module.exports = async function avatar(t, browser, base) {
  const p = await browser.newPage({
    viewport: { width: 1360, height: 820 },
    reducedMotion: "reduce",
  });
  t.after(() => p.close());
  p.setDefaultTimeout(16000);
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  p.on("console", (m) => {
    if (/WebGLProgram|Shader Error|INVALID_OPERATION/.test(m.text()))
      errors.push(m.text());
  });
  await p.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  await p.goto(base, { waitUntil: "domcontentloaded" });
  const shot = async (name) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "profile-" + name + ".png" });
  };
  const btn = (name) => p.getByRole("button", { name, exact: true });
  const selected = (id) =>
    p.locator('.st-world[data-avatar="' + id + '"]').waitFor();
  const pose = () =>
    p.locator(".st-compass span").evaluate((el) => el.style.transform);
  const ready = () =>
    p.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
  await btn("Nữ").waitFor();
  await p.evaluate(() => document.fonts.ready);
  await btn("Nữ").click();
  for (const [width, height] of [
    [320, 480],
    [390, 844],
    [568, 320],
    [844, 390],
    [1360, 820],
  ]) {
    await p.setViewportSize({ width, height });
    await shot("entry-" + width);
    assert.ok(
      await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            ".avatar-picker button,.ft-open,.st-actions button,.st-pin",
          ),
        ].every((el) => {
          const b = el.getBoundingClientRect();
          return (
            b.left >= 0 &&
            b.right <= innerWidth &&
            el.contains(
              document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
            )
          );
        }),
      ),
      String(width),
    );
  }
  assert.equal(await btn("Nữ").getAttribute("aria-pressed"), "true");
  await p.locator(".ov-intro .st-main").click();
  await ready();
  await selected("female");
  await shot("start");
  const start = await pose();
  await p.keyboard.press("p");
  const portrait = btn("Chân dung");
  await portrait.click();
  assert.equal(await portrait.getAttribute("aria-pressed"), "true");
  assert.equal(await btn("Hiện nhân vật").count(), 0);
  await btn("Đổi biểu cảm · Tự nhiên").click();
  await btn("Đổi biểu cảm · Nháy mắt").waitFor();
  await p.keyboard.press("h");
  await p.locator(".ph-foot").waitFor({ state: "hidden" });
  await shot("wink");
  await p.keyboard.press("e");
  await shot("smile");
  await p.keyboard.press("e");
  await shot("portrait");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("=");
  await p.keyboard.press("f");
  await p.locator(".ph-review img").evaluate((img) => img.decode());
  assert.match(
    await p.locator(".ph-review a").getAttribute("download"),
    /^AIE-portrait-.*\.png$/,
  );
  await p.keyboard.press("Escape");
  await portrait.waitFor();
  await p.keyboard.press("v");
  assert.equal(await p.locator(".ph-zoom output").textContent(), "100%");
  assert.ok(await btn("Hiện nhân vật").isEnabled());
  await p.keyboard.press("v");
  assert.equal(await p.locator(".ph-zoom output").textContent(), "113%");
  await p.keyboard.press("Escape");
  await ready();
  assert.equal(await pose(), start);
  await p.keyboard.press("o");
  await btn("Nam").click();
  await selected("male");
  await p.keyboard.press("Escape");
  await selected("female");
  assert.equal(await pose(), start);
  await p.keyboard.press("o");
  await btn("Nam").click();
  await btn("Áp dụng").click();
  await selected("male");
  assert.equal(await pose(), start);
  await p.keyboard.press("p");
  await portrait.waitFor();
  await p.keyboard.press("v");
  await p.keyboard.press("h");
  await p.locator(".ph-foot").waitFor({ state: "hidden" });
  await shot("portrait-male");
  await p.keyboard.press("p");
  await ready();
  await p.reload({ waitUntil: "domcontentloaded" });
  await ready();
  await selected("male");
  assert.equal(await p.locator(".wc-help").getByText("Shift").count(), 0);
  await p.keyboard.down("Shift");
  await p.keyboard.down("w");
  await p.waitForFunction(
    (val) => document.querySelector(".st-compass span").style.transform !== val,
    start,
  );
  assert.equal(await p.locator(".st-dash[data-sprint]").count(), 0);
  await p.keyboard.up("Shift");
  await p.keyboard.up("w");
  await p.keyboard.press("x");
  assert.deepEqual(errors, []);
};
