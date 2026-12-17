const assert = require("node:assert/strict");
module.exports = async function reading(t, browser, base) {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 820 },
    reducedMotion: "reduce",
  });
  t.after(() => context.close());
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(10500);
  await p.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  const url = "blog/hoc-docker-qua-du-an-web-that";
  const key = "aie.reading.progress.v1";
  const loc = (s) => p.locator(s);
  const snap = async (n) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "place-" + n + ".png" });
  };
  async function visit(path) {
    await p.goto(base + path, { waitUntil: "domcontentloaded" });
    await p.waitForSelector("main");
    await p.evaluate(() => document.fonts.ready);
  }
  async function size(width, height) {
    await p.setViewportSize({ width, height });
    await p.waitForFunction(
      ([w, h]) => innerWidth === w && innerHeight === h,
      [width, height],
    );
    await p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
  }
  const data = () =>
    p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), key);
  const type = loc(".reading-type"),
    panel = loc(".type-panel[open]");
  const action = (name) => panel.getByRole("button", { name, exact: true });
  // Locator.click can scroll a sticky header to the middle of the viewport
  // to clear scroll-padding-top, artificially changing the reading position.
  async function tapBar(control) {
    const box = await control.boundingBox();
    assert.ok(box && box.y >= 0 && box.y < 90);
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  const ready = () => loc(".read-bookmark:enabled").waitFor();
  const measure = () =>
    p.evaluate(() => {
      const nodes = Array.from(
        document.querySelector(".read-prose").children,
      ).filter((e) => !e.matches("style,script,link,template"));
      const index = Math.floor(nodes.length / 3);
      const line =
        parseFloat(
          getComputedStyle(document.documentElement).scrollPaddingTop,
        ) || 112;
      const y = nodes[index].getBoundingClientRect().top;
      const next = nodes[index + 1].getBoundingClientRect().top;
      return { index, dy: y + (next - y) * 0.37 - line };
    });
  async function scrollToBlock() {
    const { dy } = await measure();
    await p.evaluate(
      (d) => window.scrollBy({ top: d, behavior: "instant" }),
      dy,
    );
  }
  const aligned = async () => {
    await p.waitForFunction(() => {
      const els = Array.from(
        document.querySelector(".read-prose").children,
      ).filter((e) => !e.matches("style,script,link,template"));
      const i = Math.floor(els.length / 3);
      const line =
        parseFloat(
          getComputedStyle(document.documentElement).scrollPaddingTop,
        ) || 112;
      return (
        Math.abs(
          els[i].getBoundingClientRect().top * 0.63 +
            els[i + 1].getBoundingClientRect().top * 0.37 -
            line,
        ) < 4
      );
    });
  };
  await visit(url);
  await ready();
  assert.equal(await data(), null);
  await tapBar(type);
  await action("Đêm").click();
  await action("Xong").click();
  await snap("night");
  await scrollToBlock();
  await aligned();
  await p.waitForFunction(
    (k) => JSON.parse(localStorage.getItem(k) || "null")?.marks?.length === 1,
    key,
  );
  const saved = (await data()).marks[0];
  assert.equal(saved.block, (await measure()).index);
  assert.ok(saved.percent > 0 && saved.percent < 100);
  assert.ok(Math.abs(saved.fraction - 0.37) < 0.06);
  await tapBar(type);
  for (let i = 0; i < 3; i++) await action("Tăng cỡ chữ").click();
  await action("Rộng").click();
  await action("Không chân").click();
  await snap("panel");
  assert.equal(await action("Tăng cỡ chữ").isDisabled(), true);
  await p.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  await aligned();
  const paragraph = await loc(".read-prose p")
    .first()
    .evaluate((el) => {
      const s = getComputedStyle(el);
      return [parseFloat(s.fontSize), parseFloat(s.lineHeight), s.fontFamily];
    });
  assert.ok(
    paragraph[0] > 26 && paragraph[1] > 50 && /Archivo/.test(paragraph[2]),
    JSON.stringify(paragraph),
  );
  await p.waitForFunction(
    ([k, at]) => JSON.parse(localStorage.getItem(k)).marks[0]?.at > at,
    [key, saved.at],
  );
  await visit(url);
  await loc('.reading-type[data-theme="night"][data-size="130"]').waitFor();
  await loc(".read-place").waitFor();
  assert.equal(await p.evaluate(() => window.scrollY), 0);
  await loc(".read-place button").first().click();
  await aligned();
  await tapBar(loc(".read-bookmark"));
  await loc(".read-bookmark[aria-pressed=true]").waitFor();
  await tapBar(loc(".read-library"));
  await loc(".shelf-resume").waitFor();
  await snap("shelf");
  assert.equal(
    await loc(".shelf-resume").getAttribute("href"),
    "/" + url + "#aie-read",
  );
  assert.equal(await loc(".reading-type").count(), 0);
  await loc(".shelf-switch button").nth(1).click();
  assert.equal(await loc(".library .shelf").count(), 1);
  await loc(".shelf-switch button").first().click();
  for (const [w, h] of [
    [320, 480],
    [390, 844],
    [568, 320],
  ]) {
    await size(w, h);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "library width " + w,
    );
    await snap("library-" + w);
  }
  await size(390, 844);
  await loc(".shelf-resume").click();
  await ready();
  await aligned();
  assert.equal(await p.evaluate(() => location.hash), "");
  await snap("resumed");
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await p.keyboard.press("Home");
  await tapBar(type);
  for (const [w, h] of [
    [390, 844],
    [320, 568],
    [568, 320],
    [1360, 820],
  ]) {
    await size(w, h);
    assert.ok(
      await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      "settings clipped " + w,
    );
    assert.ok(
      await loc(".reading-bar").evaluate(
        (el) => el.scrollWidth <= innerWidth + 1,
      ),
      "toolbar width " + w,
    );
    await snap("type-" + w);
  }
  await action("Trắng").click();
  await action("Xong").click();
  await snap("white");
  await tapBar(type);
  await action("Đặt lại").click();
  await p.mouse.click(8, 300);
  await panel.waitFor({ state: "detached" });
  assert.equal(await type.getAttribute("data-theme"), "paper");
  assert.equal(await type.getAttribute("data-size"), "100");
  await visit("");
  await loc(".ov-latest[href$='#aie-read']").waitFor();
  await loc(".ov-latest").click();
  await ready();
  await aligned();
  await p.keyboard.press("End");
  await p.waitForFunction(
    (k) => JSON.parse(localStorage.getItem(k))?.marks[0]?.percent === 100,
    key,
  );
  await visit("blog");
  await loc(".shelf .shelf-progress[data-percent='100']").waitFor();
  assert.equal(await loc(".shelf-resume").count(), 0);
  await loc(".history-open").click();
  await snap("history");
  await loc(".history-tracking").uncheck();
  await loc(".history-forget").click();
  assert.deepEqual(await data(), { enabled: false, marks: [] });
  await p.keyboard.press("Escape");
  await visit(url);
  await ready();
  await scrollToBlock();
  await p.waitForTimeout(620);
  assert.deepEqual(await data(), { enabled: false, marks: [] });
  await visit("blog");
  await loc(".history-open").click();
  await loc(".history-tracking").check();
  await p.keyboard.press("Escape");
  await visit(url);
  await ready();
  await scrollToBlock();
  await p.waitForFunction(
    (k) => JSON.parse(localStorage.getItem(k)).marks.length === 1,
    key,
  );
  const other = await p.context().newPage();
  await other.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  await other.goto(base + "blog", { waitUntil: "domcontentloaded" });
  await other.locator(".shelf-resume").waitFor();
  await other.locator(".history-open").click();
  other.once("dialog", (d) => d.accept());
  await other.locator(".history-clear").click();
  await other.locator(".history-clear:disabled").waitFor();
  await other.close();
  assert.equal((await data()).marks.length, 0);
  assert.equal(
    await loc(".read-bookmark").getAttribute("aria-pressed"),
    "true",
  );
  assert.deepEqual(errors, []);
  await p.close();
  // Real touch controls, blocked storage, failed lazy image and successful retry.
  const phone = await browser.newPage({
    viewport: { width: 375, height: 790 },
    hasTouch: true,
    isMobile: true,
  });
  t.after(() => phone.close());
  phone.setDefaultTimeout(9000);
  phone.on("pageerror", (e) => errors.push(e.message));
  let offline = true;
  await phone.route("**/*", (r) => {
    if (r.request().url().startsWith(base)) return r.continue();
    if (
      !offline &&
      r.request().resourceType() === "image" &&
      r.request().url().includes(".svg")
    )
      return r.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 560"><rect x="220" y="140" width="460" height="280" fill="#272e3e"/></svg>',
      });
    return r.abort();
  });
  await phone.addInitScript(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith("aie.reading.") || k.startsWith("aie:reading-"))
        throw new DOMException("Unavailable", "QuotaExceededError");
      return save.call(this, k, v);
    };
  });
  await phone.goto(base + url, { waitUntil: "domcontentloaded" });
  await phone.locator(".read-bookmark:enabled").waitFor();
  await phone.locator(".reading-type").tap();
  await phone.getByRole("button", { name: "Đêm", exact: true }).tap();
  await phone.locator(".type-panel [role=status]").waitFor();
  await phone.getByRole("button", { name: "Xong", exact: true }).tap();
  const button = phone.locator(".diagram-open").first();
  await button.scrollIntoViewIfNeeded();
  await button.locator(".diagram-offline").waitFor();
  const height = await button.evaluate((b) => b.offsetHeight);
  offline = false;
  await button.tap();
  await button.locator("img").evaluate((img) => img.decode());
  assert.ok(
    Math.abs((await button.evaluate((b) => b.offsetHeight)) - height) <= 1,
    "diagram changed the reading position",
  );
  await button.tap();
  const viewer = phone.locator(".diagram-view[open]");
  await viewer.locator("img").evaluate((img) => img.decode());
  await viewer.getByRole("button", { name: "Phóng to" }).tap();
  assert.ok(
    await viewer
      .locator(".diagram-pan")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
  );
  assert.equal(
    await phone.evaluate(() => document.documentElement.scrollWidth),
    375,
  );
  await viewer.getByRole("button", { name: /Đóng/ }).tap();
  await viewer.waitFor({ state: "detached" });
  await phone.goto(base + "blog", { waitUntil: "domcontentloaded" });
  await phone.locator(".history-open:enabled").tap();
  await phone.locator(".history-tracking").tap();
  await phone.locator(".shelf-history [role=alert]").waitFor();
  assert.equal(await phone.locator(".history-tracking").isChecked(), true);
  assert.deepEqual(errors, []);
};
