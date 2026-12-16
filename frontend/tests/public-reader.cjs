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
  assert.deepEqual(errors, []);
};
