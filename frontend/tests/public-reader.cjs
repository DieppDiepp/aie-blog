const assert = require("node:assert/strict");

// Read-only integration probe for a local deployment with at least one
// published Markdown article. Nothing is written to the server.
module.exports = async function publicReader(t, browser, base, id) {
  assert.match(id, /^[1-9]\d*$/);
  const p = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  t.after(() => p.close());
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (route) =>
    route.request().url().startsWith(base) ? route.continue() : route.abort(),
  );
  const take = async (name) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "press-" + name + ".png" });
  };
  const href = "/community/" + id;
  const result = await p.request.get(base + "api/studio/public/" + id);
  assert.equal(result.status(), 200);
  const item = await result.json();
  assert.equal(item.status, "published");
  await p.goto(base + "#core", { waitUntil: "domcontentloaded" });
  const card = p.locator('.st-articles a[href="' + href + '"]');
  await card.waitFor();
  const search = p.getByLabel("Tìm bài trong kho");
  await search.fill("@" + item.author);
  await card.scrollIntoViewIfNeeded();
  await take("rack");
  await card.click();
  await p.waitForURL("**/#machine");
  const read = p.locator(".st-dock a");
  await read.waitFor();
  assert.equal(await read.getAttribute("href"), href);
  assert.ok(
    (await p.locator(".st-extraction p").innerText()).includes(
      "@" + item.author,
    ),
  );
  await p.getByRole("button", { name: "Xem lại", exact: true }).waitFor();
  await take("extracted");
  await p.keyboard.press("Escape");
  await p.waitForURL("**/#core");
  await p.locator('.rack-list a[href="' + href + '"]:focus').waitFor();
  assert.equal(await search.inputValue(), "@" + item.author);
  await p.keyboard.press("f");
  await read.waitFor();
  assert.equal(await read.getAttribute("href"), href);
  await p.keyboard.press("f");
  await p.waitForURL(base + "community/" + id);
  await p.locator(".press-page h1").waitFor();
  assert.equal(await p.locator(".press-page h1").textContent(), item.title);
  assert.ok(
    (await p.locator(".read-meta").textContent()).includes("@" + item.author),
  );
  assert.equal(await p.locator(".read-plate svg").count(), 1);
  assert.equal(
    await p
      .locator(".community :is(img,script,input,iframe,[data-ignored])")
      .count(),
    0,
  );
  const sections = p.locator(".community :is(h2,h3)[id]");
  const ids = await sections.evaluateAll((nodes) =>
    nodes.filter((n) => n.textContent.trim()).map((n) => n.id),
  );
  assert.equal(new Set(ids).size, ids.length);
  if (ids.length > 1) {
    await p.waitForFunction(
      (n) => document.querySelectorAll("#read-sections a").length === n,
      ids.length,
    );
    assert.deepEqual(
      await p
        .locator("#read-sections a")
        .evaluateAll((nodes) => nodes.map((n) => n.dataset.id)),
      ids,
    );
  }
  for (const [width, height] of [
    [1360, 820],
    [390, 844],
    [320, 568],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo(0, 0);
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
    await take("reader-" + width);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "reader overflow " + width,
    );
    if (width === 390 && ids.length > 1) {
      await p.locator(".read-outline button").click();
      await p.locator("#read-sections a").last().click();
      await p.waitForFunction((key) => location.hash === "#" + key, ids.at(-1));
    }
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator(".read-bookmark").click();
  await p.waitForSelector('.read-bookmark[aria-pressed="true"]');
  await p.locator(".read-library").click();
  await p.waitForURL(base + "blog");
  const saved = p
    .locator(".shelf-switch button")
    .filter({ hasText: "Đã lưu (1)" });
  await saved.click();
  await p.locator(".public-shelf a.shelf").waitFor();
  await take("saved");
  assert.deepEqual(
    await p
      .locator("a.shelf")
      .evaluateAll((links) => links.map((a) => a.getAttribute("href"))),
    [href],
  );
  await p.locator("a.shelf").click();
  await p.waitForSelector('.read-bookmark[aria-pressed="true"]');
  await p.locator(".read-bookmark").click();
  await p.waitForSelector('.read-bookmark[aria-pressed="false"]');
  // A fresh visitor can resume a public contribution, including a position
  // within a list or table nested inside the Markdown wrapper.
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  t.after(() => phone.close());
  phone.setDefaultTimeout(10000);
  phone.on("pageerror", (e) => errors.push(e.message));
  await phone.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  const visit = async (path) => {
    await phone.goto(new URL(path, base).href, {
      waitUntil: "domcontentloaded",
    });
    await phone.locator("main").waitFor();
    await phone.evaluate(() => document.fonts.ready);
  };
  await visit(href);
  await phone.locator(".read-bookmark:enabled").waitFor();
  const long = await phone.evaluate(() => {
    const box = document.querySelector(".community").getBoundingClientRect();
    if (box.height < innerHeight * 1.5) return false;
    scrollBy({
      top: box.top + 0.26 * (box.height - innerHeight),
      behavior: "instant",
    });
    return true;
  });
  if (long) {
    const handle = await phone.waitForFunction((slug) => {
      const row = JSON.parse(localStorage.getItem("aie.reading.progress.v1"))
        ?.marks[0];
      return row?.slug === slug && row;
    }, "community:" + id);
    const mark = await handle.jsonValue();
    assert.ok(mark.percent > 0 && mark.percent < 100);
    await visit("/blog");
    await phone
      .locator('.shelf-resume[href="' + href + '#aie-read"]')
      .waitFor();
    await phone.getByRole("button", { name: "Đang đọc", exact: true }).tap();
    await phone.locator('.public-shelf a[href="' + href + '#aie-read"]').tap();
    await phone.locator(".press-page .read-place").waitFor();
    await phone.waitForFunction((mark) => {
      const blocks = document.querySelector(".community").children;
      const current = blocks[mark.block].getBoundingClientRect();
      const end =
        blocks[mark.block + 1]?.getBoundingClientRect().top ?? current.bottom;
      const line = parseFloat(
        getComputedStyle(document.documentElement).scrollPaddingTop,
      );
      return (
        Math.abs(current.top + (end - current.top) * mark.fraction - line) < 3
      );
    }, mark);
    if (ids.length) {
      await visit("/blog");
      await visit(href + "#" + ids[0]);
      await phone.locator(".read-place").waitFor();
      assert.equal(await phone.evaluate(() => location.hash), "#" + ids[0]);
    }
  }
  assert.deepEqual(errors, []);
};
