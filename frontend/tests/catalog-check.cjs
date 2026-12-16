const assert = require("node:assert/strict");

// Hold the public index until the scene is live. Delivery must not reset a
// walker's controls or restart the machine mid-extraction. No account writes.
module.exports = async function catalog(t, browser, base) {
  const errors = [];
  const story = {
    id: 731,
    author: "viet_anh",
    title: "Bộ nhớ đệm và giới hạn tốc độ",
    status: "published",
    updated: 2222222222222,
    minutes: 3,
  };
  const link = "/community/731";
  const data = [
    story,
    { ...story, id: 732, status: "pending", title: "Không được hiển thị" },
    story,
  ];
  for (const view of ["walk", "machine"]) {
    const p = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    t.after(() => p.close());
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(12000);
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    t.after(release);
    await p.route("**/api/studio/public", async (route) => {
      await gate;
      await route.fulfill({ json: data });
    });
    await p.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      window.worldContexts = 0;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (this.closest(".st-world") && kind === "webgl2")
          window.worldContexts++;
        return get.call(this, kind, ...args);
      };
    });
    await p.route("**/community/731", (r) =>
      r.fulfill({ contentType: "text/html", body: "<p>Article</p>" }),
    );
    await p.goto(base + "#" + view, { waitUntil: "domcontentloaded" });
    if (view === "walk") {
      await p.waitForFunction(
        () => document.querySelector(".st-compass span")?.style.transform,
      );
      await p.keyboard.press("c");
      await p.waitForFunction(() => !!document.pointerLockElement);
    } else {
      await p.locator(".st-dock a").waitFor();
      await p.waitForFunction(() => window.worldContexts > 0);
    }
    const count = await p.evaluate(() => window.worldContexts);
    const total =
      view === "machine"
        ? Number(
            (await p.locator(".st-extraction p b").textContent()).split("/")[1],
          )
        : 0;
    release();
    if (view === "machine") {
      await p
        .locator(".st-extraction p b")
        .filter({ hasText: "01 / " + String(total + 1).padStart(2, "0") })
        .waitFor();
      await p.keyboard.press("ArrowLeft");
      await p.locator(".st-dock a[href='/community/731']").waitFor();
      assert.equal(
        await p.locator(".st-extraction h2").textContent(),
        story.title,
      );
      await p.waitForFunction(
        () =>
          document.querySelector(".st-timeline input").value ===
          document.querySelector(".st-timeline input").max,
      );
      await p.keyboard.press("ArrowRight");
      await p.locator('.st-dock a[href^="/blog/"]').waitFor();
      assert.equal(await p.evaluate(() => window.worldContexts), count);
      await p.keyboard.press("Escape");
      await p.waitForURL("**/#core");
      const search = p.getByLabel("Tìm bài trong kho");
      await search.press("m");
      await search.press("f");
      assert.equal(await p.locator(".st-atlas,.st-world").count(), 0);
      await search.press("Escape");
      assert.equal(await search.inputValue(), "");
      await search.fill("bo nho dem");
      assert.equal(await p.locator(".rack-list a").count(), 1);
      const slot = await p.locator(".rack-list a span").innerText();
      assert.equal(Number(slot), total + 1);
      await search.press("ArrowDown");
      await p.keyboard.press("f");
      await p.waitForURL("**" + link);
      await p.goto(base + "#core", { waitUntil: "domcontentloaded" });
      await p.locator(".rack-list a[href='/community/731']").waitFor();
      assert.equal(
        await p.locator(".st-articles a[href='/community/731']").count(),
        1,
      );
      await p.keyboard.press("Escape");
    } else {
      // Alt releases the pointer. Opening the drawer must keep the same WebGL context.
      await p.keyboard.down("Alt");
      await p.locator(".st-menu").click();
      await p.keyboard.up("Alt");
      const search = p.getByLabel("Tìm bài viết");
      await search.fill("@VIET_ANH");
      await p.locator('.st-drawer a[href="/community/731"]').waitFor();
      assert.equal(await p.locator(".st-drawer .st-articles a").count(), 1);
      await search.fill("bo nho dem");
      assert.equal(await p.locator(".st-drawer .st-articles a").count(), 1);
      assert.equal(await p.evaluate(() => window.worldContexts), count);
      await search.press("Escape");
      await p.locator(".st-walking .st-back").click();
    }
    await p.locator(".ov-latest[href='/community/731']").waitFor();
    assert.equal(await p.locator(".ov-latest strong").innerText(), story.title);
    await p.close();
  }
  const library = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 320, height: 568 },
  });
  t.after(() => library.close());
  library.setDefaultTimeout(10000);
  library.on("pageerror", (e) => errors.push(e.message));
  let offline = true;
  await library.route("**/api/studio/public", (r) =>
    offline ? r.fulfill({ status: 503, json: {} }) : r.fulfill({ json: data }),
  );
  await library.addInitScript(() =>
    localStorage.setItem(
      "aie.library.saved.v1",
      JSON.stringify(["community:731", "community:732"]),
    ),
  );
  await library.goto(base + "blog", { waitUntil: "domcontentloaded" });
  await library.locator(".public-shelf button").waitFor();
  assert.ok((await library.locator(".shelf[href^='/blog/']").count()) >= 5);
  offline = false;
  await library.getByRole("button", { name: "Thử lại" }).tap();
  await library
    .locator(".shelf-switch button")
    .filter({ hasText: "Đã lưu (1)" })
    .tap();
  await library.locator(".public-shelf .shelf").waitFor();
  assert.deepEqual(
    await library
      .locator(".shelf")
      .evaluateAll((links) => links.map((l) => l.getAttribute("href"))),
    [link],
  );
  assert.ok(
    await library.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  // Exercise the narrowest layouts with a full index and no word boundaries.
  const mobile = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    viewport: { width: 320, height: 480 },
  });
  t.after(() => mobile.close());
  mobile.on("pageerror", (e) => errors.push(e.message));
  mobile.setDefaultTimeout(10000);
  await mobile.route("**/api/studio/public", (r) =>
    r.fulfill({
      json: Array.from({ length: 100 }, (_, i) => ({
        ...story,
        id: i + 1,
        author: "a".repeat(32),
        title: "Đ".repeat(180),
      })),
    }),
  );
  await mobile.goto(base + "#core", { waitUntil: "domcontentloaded" });
  await mobile
    .locator(".rack-list a[href='/community/100']")
    .waitFor({ state: "attached" });
  const filter = mobile.getByLabel("Tìm bài trong kho");
  await filter.fill("@aaa");
  assert.equal(await mobile.locator(".rack-list a").count(), 100);
  for (const [width, height] of [
    [320, 480],
    [320, 568],
    [480, 320],
    [390, 844],
    [844, 390],
  ]) {
    await mobile.setViewportSize({ width, height });
    const ok = await mobile.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
      const list = document.querySelector(".rack-list");
      const area = list.getBoundingClientRect();
      const actions = document
        .querySelector(".st-actions")
        .getBoundingClientRect();
      return (
        (area.bottom <= actions.top || area.left >= actions.right) &&
        area.top >= 0 &&
        area.right <= innerWidth + 1 &&
        area.bottom <= innerHeight + 1 &&
        [...list.querySelectorAll(".rack-filter,.st-articles,a")].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        )
      );
    });
    assert.ok(ok, "rack collision or overflow at " + width + "x" + height);
  }
  await filter.fill("no results");
  await mobile.locator(".rack-list [role=status]").waitFor();
  await filter.press("Enter");
  assert.equal(new URL(mobile.url()).hash, "#core");
  await filter.fill("@aaa");
  const first = await mobile
    .locator(".rack-list a")
    .first()
    .getAttribute("href");
  await mobile.route("**/community/*", (r) =>
    r.fulfill({ contentType: "text/html", body: "<p>Article</p>" }),
  );
  await filter.press("Enter");
  await mobile.waitForURL("**" + first);
  assert.deepEqual(errors, []);
};
