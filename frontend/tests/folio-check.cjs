const assert = require("node:assert/strict");
// No accounts or stories are created by this check.
module.exports = async function folio(
  t,
  browser,
  base,
  id = process.env.STATION_PUBLIC_POST_ID,
) {
  const p = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  t.after(() => p.close());
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  const visit = async (path) => {
    const r = await p.goto(base + path, { waitUntil: "domcontentloaded" });
    assert.equal(r.status(), 200);
    await p.locator(".fo-front").waitFor();
    await p.evaluate(() => document.fonts.ready);
  };
  const take = async (name) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "folio-" + name + ".png" });
  };
  async function fits() {
    for (const [width, height] of [
      [320, 480],
      [844, 390],
      [1024, 768],
      [1280, 600],
      [920, 460],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height });
      const size = await p.evaluate(() =>
        Math.max(
          document.documentElement.scrollWidth,
          document.querySelector(".folio").scrollWidth,
        ),
      );
      const visible = await p.locator(".fo-front").evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        return [...el.querySelectorAll("h1,.fo-top,.fo-caption")].every((e) => {
          const rect = e.getBoundingClientRect();
          return (
            rect.left >= bounds.left - 1 &&
            rect.right <= bounds.right + 1 &&
            rect.bottom <= bounds.bottom + 1
          );
        });
      });
      assert.ok(visible, p.url() + " clips the title at " + width);
      assert.ok(
        size <= width + 1,
        p.url() + " overflows at " + width + " by " + (size - width),
      );
    }
  }
  // The frontend-only CI job runs the standalone server without FastAPI.
  // Expect a retry link in that case, never a misleading empty directory.
  const api = await p.request.get(base + "api/studio/public");
  const directory =
    api.ok() || id
      ? p.locator("div.fo-count")
      : p.getByRole("link", { name: "Thử lại" });
  await visit("authors");
  await directory.waitFor();
  if (!api.ok()) {
    assert.equal(await p.locator(".fo-list").count(), 0);
    assert.match(await directory.getAttribute("href"), /^\/authors\?/);
  }
  const main = p.locator('.fo-profile[href="/authors/nguyen"]');
  await main.waitFor();
  await take("directory");
  await fits();
  await take("mobile");
  await p.setViewportSize({ width: 1360, height: 820 });
  const long = p
    .locator(".fo-list a")
    .filter({ hasText: /@[a-z0-9_]{32}/ })
    .first();
  if (await long.count()) {
    await long.click();
    await p.locator("h1.fo-handle").waitFor();
    await fits();
    await p.setViewportSize({ width: 1360, height: 820 });
    await visit("authors");
    await directory.waitFor();
  }
  if (await p.locator('.fo-pager a[href*="page=2"]').count()) {
    const first = await p
      .locator(".fo-list a")
      .evaluateAll((as) => as.map((a) => a.href));
    assert.equal(first.length, 20);
    await p.locator('.fo-pager a[href*="page=2"]').click();
    await p.waitForURL(/page=2/);
    await p.locator(".fo-pager").getByText("Trước", { exact: false }).waitFor();
    const second = await p
      .locator(".fo-list a")
      .evaluateAll((as) => as.map((a) => a.href));
    assert.ok(second.length && second.every((url) => !first.includes(url)));
  }
  const search = p.getByLabel("Tìm cộng tác viên");
  await search.fill("không hợp lệ!");
  await search.press("Enter");
  await p
    .locator(".fo-note")
    .filter({ hasText: /Tìm bằng/ })
    .waitFor();
  await p.getByRole("link", { name: "Xóa tìm kiếm" }).click();
  await directory.waitFor();
  assert.equal(await search.inputValue(), "");
  if (id) {
    assert.match(id, /^[1-9]\d*$/);
    const r = await p.request.get(base + "api/studio/public/" + id);
    assert.equal(r.status(), 200);
    const raw = await r.json();
    const handle = "@" + raw.author;
    const url = "/authors/studio/" + raw.author;
    await search.fill(handle.toUpperCase());
    await search.press("Enter");
    await p.locator("div.fo-count").filter({ hasText: handle }).waitFor();
    await p.locator('.fo-list a[href="' + url + '"]').click();
    await p.locator("h1.fo-handle").waitFor();
    assert.equal(await p.locator("h1.fo-handle").textContent(), handle);
    await take("studio");
    await fits();
    await take("studio-mobile");
    const article = p.locator('.fo-register a[href="/community/' + id + '"]');
    for (let n = 0; n < 5 && !(await article.count()); n++) {
      const next = p.locator(".fo-pager a").filter({ hasText: "Tiếp" });
      if (!(await next.count())) break;
      await next.click();
      await p.waitForURL(new RegExp("page=" + (n + 2) + "(?:#|$)"));
    }
    await article.click();
    const byline = p.locator('a[rel="author"][href="' + url + '"]');
    await byline.waitFor();
    assert.equal(await byline.innerText(), handle);
    await byline.click();
    await p.locator("h1.fo-handle").waitFor();
    await p.setViewportSize({ width: 1360, height: 820 });
    await visit("authors");
  }
  await main.click();
  await p.locator(".fo-register").waitFor();
  assert.ok((await p.locator('.fo-register a[href^="/blog/"]').count()) >= 5);
  assert.ok((await p.locator('.fo-work a[href^="/projects#"]').count()) >= 2);
  await take("nguyen");
  await fits();
  await take("nguyen-mobile");
  await p.route("**/projects/**/cover.*", (route) => route.abort());
  const record = p.locator('.fo-work a[href^="/projects#project-"]').last();
  const href = await record.getAttribute("href");
  const title = await record.locator("h3").textContent();
  await record.click();
  await p.waitForURL(base + href.slice(1));
  const article = p.locator(href.slice(href.indexOf("#")));
  await article.waitFor();
  assert.equal(await article.locator("h3").textContent(), title);
  assert.equal(await article.locator("dd").count(), 3);
  assert.equal(
    await article.locator('a[rel="author"]').getAttribute("href"),
    "/authors/nguyen",
  );
  assert.equal(await p.locator(".bench-cover img").count(), 0);
  await article.locator("summary").click();
  await article.getByRole("status").waitFor();
  await article.locator("summary").click();
  await visit("projects");
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await take("projects-mobile");
  await fits();
  await p.setViewportSize({ width: 1360, height: 820 });
  await take("projects");
  const field = p.locator(".bench-fields a").last();
  const anchor = await field.getAttribute("href");
  await field.click();
  await p.waitForURL(base + "projects" + anchor);
  await p.waitForFunction((selector) => {
    const rect = document.querySelector(selector).getBoundingClientRect();
    return (
      rect.top >= document.querySelector(".reader-bar").offsetHeight &&
      rect.bottom <= innerHeight
    );
  }, anchor);
  assert.equal(await p.locator(".fo-button").getAttribute("href"), "/#lab");
  assert.deepEqual(errors, []);
};
