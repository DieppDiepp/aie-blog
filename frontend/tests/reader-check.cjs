const assert = require("node:assert/strict");

// Block the media CDN so these tests also exercise the local, static reading
// path. The photographs/diagrams in the article body remain external.
module.exports = async function checkReader(t, browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  t.after(() => page.close());
  page.setDefaultTimeout(15000);
  const errors = [];

  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(base)) return route.continue();
    return route.abort();
  });
  async function visit(path) {
    const response = await page.goto(new URL(path, base).href, {
      waitUntil: "domcontentloaded",
      timeout: 40000,
    });
    assert.equal(response.status(), 200);
    await page.waitForSelector("main h1");
    await page.evaluate(() => document.fonts.ready);
  }
  await visit("blog");
  const posts = await page
    .locator('.library a.shelf[href^="/blog/"]')
    .evaluateAll((links) => links.map((link) => link.href));
  const docker = posts.find((link) =>
    link.endsWith("/hoc-docker-qua-du-an-web-that"),
  );
  assert.ok(posts.length >= 5 && docker);
  for (const url of posts) {
    await visit(url);
    const state = await page.evaluate(() => {
      const entries = [...document.querySelectorAll("#read-sections a")];
      return {
        count: entries.length,
        broken: entries
          .filter((a) => !document.getElementById(a.dataset.id))
          .map((a) => a.dataset.id),
        split: entries
          .filter((a) => {
            const label = a.querySelector("span");
            return (
              label.clientHeight >
              parseFloat(getComputedStyle(label).lineHeight) + 3
            );
          })
          .map((a) => a.dataset.id),
        mismatches: entries
          .filter((a) => {
            const number = document
              .getElementById(a.dataset.id)
              ?.textContent.match(/^(\d+)\./);
            return (
              number &&
              a.querySelector("span").textContent !== number[1].padStart(2, "0")
            );
          })
          .map((a) => a.dataset.id),
        mainText: document.querySelector(".read-prose")?.textContent.length,
        plate: !!document.querySelector(
          ".read-book,.read-plate svg,.read-graphic img",
        ),
      };
    });
    assert.ok(state.count > 1 && state.mainText > 500 && state.plate, url);
    assert.deepEqual(state.broken, [], url);
    assert.deepEqual(state.split, [], url);
    assert.deepEqual(state.mismatches, [], url);
  }
  await visit(docker);
  const save = page.locator(".read-bookmark");
  await save.click();
  await page.waitForSelector('.read-bookmark[aria-pressed="true"]');
  await page.locator(".read-library").click();
  await page.waitForURL("**/blog");
  const saved = page.locator(".shelf-switch button").last();
  await saved.click();
  assert.deepEqual(
    await page
      .locator(".library a.shelf")
      .evaluateAll((list) => list.map((item) => item.href)),
    [docker],
  );
  await page.locator(".library a.shelf").first().click();
  await page.waitForURL(docker);
  await page.waitForSelector('.read-bookmark[aria-pressed="true"]');
  await save.click();
  await page.waitForSelector('.read-bookmark[aria-pressed="false"]');

  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    // Wait for the resized viewport and web fonts before measuring wrapped text.
    await page.waitForFunction((w) => innerWidth === w, width);
    await page.evaluate(async () => {
      window.scrollTo(0, 0);
      await document.fonts.ready;
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
    });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    const toc = page.locator(".read-outline");
    const button = toc.locator("button");
    if (width <= 390) {
      await button.click();
      await page.keyboard.press("Escape");
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      await button.click();
    }
    const item = toc
      .locator("a[data-id]")
      .nth(width === 320 ? 3 : width === 390 ? 2 : 1);
    const id = await item.getAttribute("data-id");
    await item.click();
    await page.waitForFunction(
      (id) =>
        location.hash === "#" + id &&
        document.querySelector('.read-outline [aria-current="location"]')
          ?.dataset.id === id,
      id,
    );
    const position = await page.evaluate((id) => {
      const heading = document.getElementById(id);
      const bar = document
        .querySelector(".reading-bar")
        .getBoundingClientRect();
      const toc = document.querySelector(".read-outline");
      const boundary =
        innerWidth <= 980 ? toc.getBoundingClientRect().bottom : bar.bottom;
      return {
        top: heading.getBoundingClientRect().top,
        boundary,
        progress: toc.querySelector(".read-meter span").style.transform,
      };
    }, id);
    assert.ok(
      position.top >= position.boundary - 2 &&
        position.top < position.boundary + 50,
      JSON.stringify(position),
    );
    assert.notEqual(position.progress, "scaleX(0)");
    if (width <= 390)
      assert.equal(await button.getAttribute("aria-expanded"), "false");
  }
  await page.evaluate(() =>
    localStorage.setItem("aie.library.saved.v1", "invalid-json"),
  );
  await visit("blog");
  await saved.click();
  await page.waitForSelector(".shelf-empty");
  // A user who blocks storage should still get a readable article and a
  // truthful save failure rather than an apparently successful bookmark.
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("disabled", "SecurityError");
      },
    });
  });
  await visit(docker);
  await save.click();
  await page.waitForSelector(".read-save-error");
  assert.equal(await save.getAttribute("aria-pressed"), "false");
  assert.deepEqual(errors, []);
  assert.equal(await page.locator("canvas").count(), 0);
};
