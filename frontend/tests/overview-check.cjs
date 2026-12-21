const assert = require("node:assert/strict");

module.exports = async function overview(t, browser, base) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => p.close());
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(12000);
  const capture = async (page, label) => {
    if (process.env.STATION_SCREENSHOTS)
      await page.screenshot({ path: "overview-" + label + ".png" });
  };
  await p.addInitScript(() => {
    sessionStorage.setItem("aie.pose", '{"x":null,"z":"bad"}');
    window.webgl = 0;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (name, ...rest) {
      if (name === "webgl2" || name === "webgl") window.webgl++;
      return original.call(this, name, ...rest);
    };
  });
  // Keep this check dedicated to the static archive, independent of real submissions.
  await p.route("**/api/studio/public", (r) => r.fulfill({ json: [] }));
  await p.goto(base, { waitUntil: "domcontentloaded" });
  await p.locator(".ov-intro").waitFor();
  await p.evaluate(() => document.fonts.ready);
  const check = async (page) => {
    const issues = await page.evaluate(() => {
      const top = document
        .querySelector(".st-top")
        .getBoundingClientRect().bottom;
      const buttons = [...document.querySelectorAll(".st-pin")];
      const icons = [];
      const failures = [];
      if (buttons.length !== 5) failures.push("expected five pins");
      for (const button of buttons) {
        const r = button.getBoundingClientRect();
        const icon = button.querySelector(".ov-sign").getBoundingClientRect();
        const hit = document.elementFromPoint(
          icon.x + icon.width / 2,
          icon.y + icon.height / 2,
        );
        if (
          !button.contains(hit) ||
          r.left < 0 ||
          r.top < top - 1 ||
          r.right > innerWidth + 0.1 ||
          r.bottom > innerHeight
        )
          failures.push(button.dataset.site + " clipped or covered");
        for (const other of icons)
          if (
            other.right > icon.left &&
            other.left < icon.right &&
            other.bottom > icon.top &&
            other.top < icon.bottom
          )
            failures.push("overlapping room labels");
        icons.push(icon);
      }
      for (const el of document.querySelectorAll(
        ".ov-intro h1, .ov-intro .st-actions > *",
      )) {
        const r = el.getBoundingClientRect();
        if (
          r.left < 0 ||
          r.top < 0 ||
          r.right > innerWidth ||
          r.bottom > innerHeight
        )
          failures.push("intro outside viewport");
      }
      if (document.documentElement.scrollHeight > innerHeight)
        failures.push("page overflow");
      return failures;
    });
    assert.deepEqual(
      issues,
      [],
      JSON.stringify(page.viewportSize()) + " " + issues.join(", "),
    );
  };
  await check(p);
  await capture(p, "desktop");
  await require("./overview-lens.cjs")(p);
  await p.setViewportSize({ width: 900, height: 501 });
  await require("./overview-lens.cjs")(p);
  await p.setViewportSize({ width: 1440, height: 900 });
  assert.equal(await p.evaluate(() => window.webgl), 0);
  const latest = await p.locator(".ov-latest").getAttribute("href");
  const drawer = p.locator(".st-overlay[open]");
  await p.locator(".st-menu").click();
  await drawer.waitFor();
  const search = p.getByLabel("Tìm bài viết");
  await p.waitForFunction(() => document.activeElement?.type === "search");
  const links = drawer.locator(".st-articles a");
  assert.ok((await links.count()) >= 5);
  assert.equal(await links.last().getAttribute("href"), latest);
  await capture(p, "library");
  const ordinal = await links
    .filter({ hasText: "đưa website ra Internet" })
    .locator("span")
    .innerText();
  await search.fill("  dUa website ra INternet  ");
  assert.equal(await links.count(), 1);
  assert.equal(await links.locator("span").innerText(), ordinal);
  await search.fill("absent phrase");
  await drawer.getByText("Không tìm thấy bài viết.").waitFor();
  await search.press("m");
  await search.press("f");
  assert.equal(await p.locator(".st-atlas,.st-world").count(), 0);
  await search.press("Escape");
  await drawer.waitFor({ state: "detached" });
  assert.ok(
    await p.locator(".st-menu").evaluate((el) => el === document.activeElement),
  );
  await p.keyboard.press("ArrowRight");
  await p.waitForSelector('.st-pin[data-site="core"]:focus');
  await p.keyboard.press("ArrowRight");
  await p.waitForSelector('.st-pin[data-site="sky"]:focus');
  await p.keyboard.press("m");
  await p.locator(".st-atlas[open]").waitFor();
  await p.getByRole("heading", { name: "Đài quan sát" }).waitFor();
  assert.equal(await p.evaluate(() => window.webgl), 0);
  await p.keyboard.press("Escape");
  await p.locator(".st-atlas").waitFor({ state: "detached" });
  await p.locator('.st-pin[data-site="lab"]').focus();
  await p.keyboard.press("f");
  await p.waitForURL("**/#lab");
  await p.keyboard.press("m");
  await p
    .locator(".at-text h2")
    .filter({ hasText: "Phòng thí nghiệm" })
    .waitFor();
  await p.locator(".at-pin").filter({ hasText: "Đài quan sát" }).click();
  await p.keyboard.press("f");
  await p.waitForURL("**/#walk");
  await p.locator(".st-guidance").filter({ hasText: "Đài quan sát" }).waitFor();
  await p.waitForSelector('.st-interact[aria-label="Đài quan sát"]');
  await p.keyboard.press("f");
  const interior = '.st-world[data-inside="sky"][data-entered="true"]';
  await p.waitForSelector(interior);
  await p.keyboard.press("f");
  await p.waitForURL("**/#sky");
  await p.keyboard.press("Escape");
  await p.waitForURL("**/#walk");
  await p.waitForSelector(interior);
  await p.keyboard.press("Escape");
  await p.waitForSelector(".st-world:not([data-inside])");
  await p.waitForSelector('.st-interact[aria-label="Đài quan sát"]');
  assert.deepEqual(errors, []);
  await p.close();

  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  t.after(() => phone.close());
  phone.setDefaultTimeout(12000);
  phone.on("pageerror", (e) => errors.push(e.message));
  await phone.goto(base, { waitUntil: "domcontentloaded" });
  await phone.locator(".ov-intro").waitFor();
  await phone.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [390, 844],
    [320, 480],
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
    [800, 600],
    [1280, 501],
    [1920, 720],
  ]) {
    await phone.setViewportSize({ width, height });
    // On rotation Chromium can update innerWidth before it resolves svh.
    await phone.waitForFunction(
      ([w, h]) => {
        const box = document.querySelector(".station").getBoundingClientRect();
        return (
          innerWidth === w &&
          innerHeight === h &&
          box.width === w &&
          box.height === h
        );
      },
      [width, height],
    );
    await phone.evaluate(() => document.fonts.ready);
    await check(phone);
    await require("./overview-lens.cjs")(phone);
    await capture(phone, width + "x" + height);
  }
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.locator('.st-pin[data-site="desk"]').tap();
  await phone.waitForURL("**/#desk");
  await phone.locator(".st-bottom .st-back").tap();
  await phone.waitForURL("**/#home");
  await phone.locator(".ov-chart").tap();
  await phone.locator(".at-pin").filter({ hasText: "Phòng tác giả" }).tap();
  await phone.locator(".at-jump").tap();
  await phone.waitForURL("**/#walk");
  await phone.waitForSelector('.st-interact[aria-label="Phòng tác giả"]');
  assert.equal(await phone.locator(".st-guidance").count(), 0);
  await phone.locator(".st-menu").tap();
  await phone.locator(".st-overlay[open]").waitFor();
  await capture(phone, "drawer");
  await phone.locator(".st-close").tap();
  await phone.locator(".st-overlay").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
};
