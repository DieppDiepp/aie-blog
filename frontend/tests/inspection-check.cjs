const assert = require("node:assert/strict");
module.exports = async function inspection(t, browser, base) {
  const errors = [];
  async function open(phone) {
    const p = await browser.newPage({
      viewport: phone
        ? { width: 390, height: 844 }
        : { width: 1360, height: 800 },
      reducedMotion: "reduce",
      isMobile: phone,
      hasTouch: phone,
    });
    t.after(() => p.close());
    p.setDefaultTimeout(10500);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (
        m.type() === "error" &&
        /WebGLProgram|Shader Error|INVALID_OPERATION/.test(m.text())
      )
        errors.push(m.text());
    });
    await p.route("**/api/studio/public", (r) => r.fulfill({ json: [] }));
    await p.goto(base + "#machine", { waitUntil: "domcontentloaded" });
    await p.getByRole("button", { name: "Xem lại", exact: true }).waitFor();
    await p.evaluate(() => document.fonts.ready);
    return p;
  }
  // A quick reader can open search while the WebGL bundle is in flight.
  // Hold lazy chunks until the modal is already in the DOM at mount.
  const cold = await browser.newPage({ reducedMotion: "reduce" });
  cold.setDefaultTimeout(12000);
  t.after(() => cold.close());
  cold.on("pageerror", (err) => errors.push(err.message));
  await cold.goto(base + "#core", { waitUntil: "domcontentloaded" });
  const enter = cold.getByRole("button", { name: /Mở kho 3D/ });
  await enter.waitFor();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await cold.route("**/*.js*", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await enter.click();
    await cold.locator(".st-loading").waitFor();
    await cold.keyboard.press("/");
    await cold.locator(".st-overlay[open]").waitFor();
  } finally {
    release();
  }
  const progress = cold.locator(".st-timeline input");
  await progress.waitFor({ state: "attached" });
  await cold.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
  });
  assert.equal(
    await progress.inputValue(),
    "0",
    "the machine rendered behind search",
  );
  await cold.keyboard.press("Escape");
  await cold.getByRole("button", { name: "Xem lại", exact: true }).waitFor();
  await cold.close();
  const p = await open(false);
  const scene = await p.locator(".st-world canvas").elementHandle();
  const value = async (expected) =>
    p.waitForFunction(
      (expected) =>
        document.querySelector(".archive-view span").textContent === expected,
      expected,
    );
  const link = p.locator(".st-dock a");
  const first = await link.getAttribute("href");
  await p.mouse.move(650, 345);
  await p.waitForSelector("canvas[data-card]");
  await p.mouse.down();
  await p.mouse.move(763, 405, { steps: 3 });
  await p.mouse.up();
  assert.ok(p.url().endsWith("#machine"), "rotating the card must not open it");
  await p.mouse.wheel(0, -280);
  await value("146%");
  await p.keyboard.press("0");
  await value("100%");
  await p.keyboard.press("-");
  await value("87%");
  await p.keyboard.press("m");
  await p.locator(".st-atlas[open]").waitFor();
  await p.keyboard.press("=");
  await value("87%");
  await p.keyboard.press("m");
  await p.locator(".st-atlas").waitFor({ state: "detached" });
  await p.keyboard.press("/");
  await p.locator(".st-drawer [aria-current]").waitFor();
  const search = p.getByLabel("Tìm bài viết");
  await search.fill("MINIO");
  const result = p.locator(".st-drawer .st-articles a");
  assert.equal(await result.count(), 1);
  const next = await result.getAttribute("href");
  assert.notEqual(next, first);
  if (process.env.STATION_SCREENSHOTS)
    await p.screenshot({ path: "archive-choice.png" });
  await search.press("ArrowDown");
  await p.keyboard.press("f");
  await p.locator(".st-overlay").waitFor({ state: "detached" });
  await p.waitForFunction(
    (href) =>
      document.querySelector(".st-dock a").getAttribute("href") === href,
    next,
  );
  assert.ok(
    await scene.evaluate(
      (el) => el === document.querySelector(".st-world canvas"),
    ),
    "changing slot recreated WebGL",
  );
  await value("87%");
  await p.getByRole("button", { name: "Đặt lại góc nhìn" }).click();
  await value("100%");
  const slider = p.locator(".st-timeline input");
  await slider.press("Home");
  await p
    .locator(".st-timeline span")
    .filter({ hasText: "Chọn ngăn" })
    .waitFor();
  await p.mouse.click(650, 345);
  assert.ok(p.url().endsWith("#machine"));
  await slider.press("End");
  await p.getByRole("button", { name: "Xem lại", exact: true }).waitFor();
  await p.mouse.move(660, 345);
  await p.waitForSelector("canvas[data-card]");
  const world = await p.locator(".st-world > canvas").elementHandle();
  const page = ".paper-window[data-vault] .paper-frame[data-readable]";
  await p.mouse.click(660, 345);
  await p.waitForURL("**" + next);
  await p.locator(page + " .paper-copy").waitFor();
  assert.equal(await world.evaluate((el) => el.isConnected), true);
  await p.goBack();
  await p.waitForURL("**#machine");
  await p.locator(".paper-window").waitFor({ state: "detached" });
  assert.equal(await p.locator(".st-dock a").getAttribute("href"), next);
  await p.goForward();
  await p.locator(page).waitFor();
  await p.getByRole("button", { name: "Đặt thẻ về máy" }).click();
  await p.waitForURL("**#machine");
  await p.locator(".paper-window").waitFor({ state: "detached" });
  assert.equal(await world.evaluate((el) => el.isConnected), true);
  await p.close();

  const phone = await open(true);
  for (const [width, height] of [
    [320, 480],
    [320, 568],
    [568, 320],
    [667, 375],
    [768, 1024],
    [390, 844],
  ]) {
    await phone.setViewportSize({ width, height });
    await phone.waitForFunction(
      ([w, h]) =>
        innerWidth === w &&
        innerHeight === h &&
        document.querySelector(".st-world").clientHeight === h,
      [width, height],
    );
    await phone.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const issue = await phone.evaluate(() => {
      const title = document
        .querySelector(".st-extraction h2")
        .getBoundingClientRect();
      if (title.width < Math.min(150, innerWidth * 0.34))
        return "title too narrow " + title.width;
      for (const e of document.querySelectorAll(
        ".st-top button,.st-logo,.archive-view button,.st-extraction :is(input,button,a)",
      )) {
        const r = e.getBoundingClientRect();
        if (
          r.left < 0 ||
          r.top < 0 ||
          r.right > innerWidth + 0.5 ||
          r.bottom > innerHeight + 0.5 ||
          !e.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        )
          return e.outerHTML.slice(0, 120);
      }
      return null;
    });
    if (process.env.STATION_SCREENSHOTS)
      await phone.screenshot({
        path: "inspect-" + width + "-" + height + ".png",
      });
    assert.equal(issue, null, width + "x" + height + " " + issue);
  }
  const session = await phone.context().newCDPSession(phone);
  const touches = (type, ...points) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y, id]) => ({ x, y, id })),
    });
  await touches("touchStart", [136, 335, 1], [254, 335, 2]);
  await touches("touchMove", [75, 335, 1], [315, 335, 2]);
  await touches("touchEnd");
  await phone
    .locator(".archive-view span")
    .filter({ hasText: "146%" })
    .waitFor();
  await session.detach();
  await phone.getByRole("button", { name: "Đặt lại góc nhìn" }).tap();
  await phone.locator(".st-menu").tap();
  await phone.locator(".st-drawer .st-articles a").nth(1).tap();
  const second = await phone.locator(".st-dock a").getAttribute("href");
  assert.notEqual(second, first);
  await phone.touchscreen.tap(195, 320);
  await phone.waitForURL("**" + second);
  await phone.locator(page).waitFor();
  await phone.getByRole("button", { name: "Đặt thẻ về máy" }).tap();
  await phone.waitForURL("**#machine");
  await phone.locator(".paper-window").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
};
