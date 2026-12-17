const assert = require("node:assert/strict");
module.exports = async function testCutaways(t, browser, base) {
  const errors = [];
  async function open(phone) {
    const p = await browser.newPage({
      viewport: phone
        ? { width: 390, height: 844 }
        : { width: 1366, height: 820 },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: phone ? "reduce" : "no-preference",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (
        m.type() === "error" &&
        /Shader Error|WebGLProgram|INVALID_OPERATION/.test(m.text())
      )
        errors.push(m.text());
    });
    await p.addInitScript(() => {
      window.draws = 0;
      const proto = WebGL2RenderingContext.prototype;
      const draw = proto.drawElements;
      proto.drawElements = function (...args) {
        if (this.canvas.closest(".st-world")) window.draws++;
        return draw.apply(this, args);
      };
    });
    await p.route("**/api/studio/public", (r) => r.fulfill({ json: [] }));
    await p.goto(base + "#machine", { waitUntil: "domcontentloaded" });
    await p.locator(".bench-key").waitFor();
    await p.waitForFunction(() => window.draws > 0);
    await p.evaluate(() => document.fonts.ready);
    return p;
  }
  async function shot(p, name) {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "cutaway-" + name + ".png" });
  }
  async function settled(p) {
    await p.waitForFunction(() => {
      if (!document.querySelector(".st-cutaway[data-status=ready]"))
        return false;
      if (window.lastDraws !== window.draws) {
        window.lastDraws = window.draws;
        window.stillSince = performance.now();
      }
      return performance.now() - window.stillSince > 200;
    });
  }
  async function fits(p) {
    const issue = await p.evaluate(() => {
      const dlg = document.querySelector(".st-cutaway");
      const elements = dlg.querySelectorAll("button,a,.bench-port");
      for (const el of elements) {
        const r = el.getBoundingClientRect();
        if (
          r.x < -0.5 ||
          r.y < -0.5 ||
          r.right > innerWidth + 0.5 ||
          r.bottom > innerHeight + 0.5 ||
          !el.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        )
          return [
            el.outerHTML.slice(0, 100),
            r.toJSON(),
            innerWidth,
            innerHeight,
          ];
      }
      return null;
    });
    assert.equal(issue, null, JSON.stringify(issue));
  }
  const page = await open(false);
  const dialog = page.locator(".st-cutaway");
  const bar = page.locator(".st-timeline input");
  await page.keyboard.press("i");
  await dialog.waitFor();
  const time = await bar.inputValue();
  await settled(page);
  await shot(page, "desktop");
  await fits(page);
  const before = await page.evaluate(() => window.draws);
  await page.waitForTimeout(180);
  assert.equal(await page.evaluate(() => window.draws), before);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("m");
  await page.keyboard.press("/");
  assert.equal(
    await page.locator(".st-overlay,.st-atlas,.st-atlas-pending").count(),
    0,
  );
  assert.equal(await dialog.locator("h3").textContent(), "FastAPI");
  await page.keyboard.press("Space");
  await page.locator(".bench-tools button[aria-pressed=false]").waitFor();
  const box = await page.locator(".bench-port").boundingBox();
  const x = box.x + box.width * 0.5,
    y = box.y + box.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 150, y + 30, { steps: 5 });
  await page.mouse.up();
  await settled(page);
  assert.ok((await page.evaluate(() => window.draws)) > before);
  assert.equal(await dialog.locator("h3").textContent(), "FastAPI");
  assert.equal(await bar.inputValue(), time);
  await shot(page, "rotated");
  await page.locator(".flow-start").click();
  await page.keyboard.press("ArrowRight");
  await page.locator(".flow-head[transform]").waitFor({ state: "attached" });
  assert.equal(await page.locator(".bench-notes h3").textContent(), "Gọi API");
  assert.equal(await page.locator("canvas").count(), 1);
  assert.equal(await bar.inputValue(), time);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await page.locator(".st-transport").filter({ hasText: "Xem lại" }).waitFor();
  await page.locator(".bench-key").click();
  await settled(page);
  await page.mouse.click(x, y + box.height * 0.18);
  assert.equal(await dialog.locator("h3").textContent(), "Next.js");
  await page.mouse.click(x, y - box.height * 0.26);
  assert.equal(await dialog.locator("h3").textContent(), "PostgreSQL");
  const path = await dialog.locator("a").getAttribute("href");
  await page.keyboard.press("f");
  await page.waitForURL("**" + path);
  await page.locator('[id="' + path.split("#")[1] + '"]').waitFor();
  await page.waitForFunction(() => {
    const heading = document.getElementById(location.hash.slice(1));
    if (!heading) return false;
    const rect = heading.getBoundingClientRect();
    return rect.top >= 0 && rect.top < innerHeight;
  });
  await page.close();
  const phone = await open(true);
  const visited = new Set();
  for (let i = 0; i < 5; i++) {
    const path = await phone.locator(".st-dock a").getAttribute("href");
    visited.add(path);
    await phone.locator(".bench-key").tap();
    await settled(phone);
    await fits(phone);
    const part = phone.locator(".bench-parts button");
    await part.nth(i % 3).tap();
    await phone.waitForTimeout(80);
    await shot(phone, "mobile-" + i);
    for (let j = 0; j < 3; j++) {
      await part.nth(j).tap();
      assert.equal(await part.nth(j).getAttribute("aria-pressed"), "true");
      assert.ok(
        (await phone.locator(".bench-notes a").getAttribute("href")).startsWith(
          path + "#",
        ),
      );
    }
    if (!i) {
      const area = await phone.locator(".bench-port").boundingBox();
      await phone.touchscreen.tap(
        area.x + area.width * 0.5,
        area.y + area.height * 0.67,
      );
      assert.equal(
        await phone.locator(".bench-notes h3").textContent(),
        "Next.js",
      );
      const cdp = await phone.context().newCDPSession(phone);
      const stroke = (type, touchPoints) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      const start = await phone.evaluate(() => window.draws);
      await stroke("touchStart", [{ x: 175, y: 260 }]);
      await stroke("touchMove", [{ x: 275, y: 290 }]);
      await stroke("touchEnd", []);
      await phone.waitForFunction((n) => window.draws > n, start);
      await cdp.detach();
      assert.equal(
        await phone.locator(".bench-notes h3").textContent(),
        "Next.js",
      );
      await phone.locator(".bench-tools button").last().tap();
      await part.last().tap();
    }
    if (!i)
      for (const [width, height] of [
        [320, 480],
        [568, 320],
        [768, 1024],
        [390, 844],
      ]) {
        await phone.setViewportSize({ width, height });
        await phone.waitForFunction(
          ([w, h]) => innerWidth === w && innerHeight === h,
          [width, height],
        );
        await phone.waitForTimeout(140);
        await shot(phone, "size-" + width);
        await fits(phone);
      }
    await phone.locator(".st-cutaway header button").tap();
    assert.equal(await phone.locator(".st-dock a").getAttribute("href"), path);
    if (i < 4) await phone.locator('[aria-label="Bài sau"]').tap();
  }
  assert.equal(visited.size, 5);
  assert.deepEqual(errors, []);
};
