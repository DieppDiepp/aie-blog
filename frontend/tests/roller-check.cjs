const assert = require("node:assert/strict");
module.exports = async (t, b, base) => {
  const errors = [];
  const make = async (mobile) => {
    const p = await b.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 752 },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: mobile ? "reduce" : "no-preference",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (
        /Shader Error|INVALID_|THREE\.WebGL|Hydration|Maximum update|cannot be a descendant/.test(
          m.text(),
        )
      )
        errors.push(m.text().slice(0, 200));
    });
    await p.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await p.addInitScript(() => {
      const print = CanvasRenderingContext2D.prototype.fillText;
      window.ink = [];
      CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        if (this.canvas.width === 768 && this.canvas.height === 1040)
          window.ink.push(text);
        return print.call(this, text, ...args);
      };
    });
    return p;
  };
  const p = await make(false);
  await p.goto(base + "#desk", { waitUntil: "domcontentloaded" });
  await p.waitForFunction(
    () =>
      document.querySelector(".st-exhibit canvas")?.width > 300 &&
      document.querySelector(".paper-proof .paper-copy p"),
  );
  await p.evaluate(
    () => (window.press = document.querySelector(".st-exhibit canvas")),
  );
  const link = p.locator(".st-journal-page");
  const title = await link.getAttribute("title");
  const original = await link.getAttribute("href");
  await link.click();
  await p.waitForSelector(".st-exhibit[data-opening=article]");
  await p.waitForFunction(() => window.ink.includes("Docker"));
  const desk = p.locator(".paper-window[open][data-mode='3d']");
  await desk.locator(".paper-copy h2").first().waitFor();
  assert.equal(await desk.locator("h1").textContent(), title);
  assert.equal(await desk.locator(".paper-web").getAttribute("href"), original);
  const url = p.url();
  assert.ok(url.endsWith("#desk/read/" + original.split("/").pop()));
  assert.ok((await desk.locator("pre").count()) > 1);
  assert.equal(await desk.locator("canvas").count(), 0);
  await p.keyboard.press("m");
  await p.keyboard.press("f");
  assert.equal(await p.locator(".st-atlas").count(), 0);
  await desk.locator(".read-bookmark").click();
  assert.equal(
    await desk.locator(".read-bookmark").getAttribute("aria-pressed"),
    "true",
  );
  if (process.env.STATION_SCREENSHOTS)
    await p.screenshot({ path: "roller-ready.png" });
  await p.keyboard.press("]");
  await p.waitForFunction(() =>
    document
      .querySelector(".paper-layout nav [aria-current]")
      ?.innerText.startsWith("1."),
  );
  const track = desk.locator(".paper-track");
  const rect = await track.boundingBox();
  await p.mouse.click(rect.x + rect.width / 2, rect.y + 0.69 * rect.height);
  await p.waitForFunction(
    () =>
      parseInt(document.querySelector(".paper-tools output").textContent) > 60,
  );
  await p.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("aie.reading.progress.v1") || "{}")
        .marks?.[0]?.percent > 50,
  );
  const same = () =>
    p.evaluate(
      () => window.press === document.querySelector(".st-exhibit canvas"),
    );
  assert.ok(await same());
  await p.keyboard.press("Escape");
  await p.waitForURL("**/#desk");
  await p.waitForTimeout(640);
  await p.keyboard.press("f");
  await p.waitForSelector(".book-window[open]");
  await p.keyboard.press("]");
  const row = p.locator(".book-window .book-scroll a").first();
  await row.waitFor();
  await p.waitForTimeout(560);
  await row.click();
  await p.waitForSelector(".st-exhibit[data-binding]");
  await p.waitForSelector(".st-exhibit[data-binding]", { state: "detached" });
  await desk.locator(".paper-resume").filter({ hasText: "Đọc tiếp" }).click();
  await p.waitForFunction(
    () =>
      parseInt(document.querySelector(".paper-tools output").textContent) > 45,
  );
  await p.goBack();
  await p.waitForSelector(".book-window[open]");
  await p.waitForSelector(".st-exhibit[data-binding]", { state: "detached" });
  assert.match(
    await p.locator(".book-window nav [aria-pressed=true]").textContent(),
    /Bài viết/,
  );
  assert.ok(await same());
  await p.close();

  const q = await make(true);
  const panel = q.locator(".paper-window[open]");
  await q.goto(url, { waitUntil: "domcontentloaded" });
  await panel.locator(".paper-copy h2").first().waitFor();
  await q.waitForSelector(".paper-window[data-mode='3d']");
  await q.evaluate(
    () => (window.sheet = document.querySelector(".st-exhibit canvas")),
  );
  for (const [width, height] of [
    [320, 480],
    [568, 320],
    [844, 390],
    [390, 844],
  ]) {
    await q.setViewportSize({ width, height });
    await q.waitForFunction(
      ([w, h]) => innerWidth === w && innerHeight === h,
      [width, height],
    );
    await q.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    const fit = await q.evaluate(() => {
      const body = document.querySelector(".paper-scroll");
      return (
        body.clientWidth + 1 >= body.scrollWidth &&
        body.clientHeight > 95 &&
        Array.from(
          document.querySelectorAll(".paper-tools button,.paper-web"),
        ).every((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.x >= 0 &&
            r.right < innerWidth &&
            el.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            )
          );
        })
      );
    });
    if (process.env.STATION_SCREENSHOTS)
      await q.screenshot({ path: "roller-" + width + ".png" });
    assert.ok(fit, width + "x" + height);
  }
  await panel.locator(".paper-index-key").tap();
  await panel.locator("nav button").nth(2).tap();
  await q.waitForFunction(() =>
    document
      .querySelector(".paper-layout nav [aria-current]")
      ?.innerText.startsWith("2."),
  );
  await panel.locator(".paper-close").tap();
  await q.waitForURL("**/#desk");
  const slugs = new Set();
  for (let i = 0; i < 5; i++) {
    const l = q.locator(".st-journal-page");
    const href = await l.getAttribute("href");
    slugs.add(href);
    await l.tap();
    await panel.locator(".paper-copy h2").first().waitFor();
    assert.equal(await panel.locator(".paper-web").getAttribute("href"), href);
    assert.equal(await q.locator(".st-exhibit[data-opening]").count(), 0);
    assert.ok((await panel.locator(".paper-copy").textContent()).length > 3000);
    assert.equal(
      (await panel.locator(".paper-copy h2").count()) + 1,
      await panel.locator("nav button").count(),
    );
    await q.goBack();
    await q.waitForURL("**/#desk");
    await q.locator(".st-leaves button").last().tap();
  }
  assert.equal(slugs.size, 5);
  assert.ok(
    await q.evaluate(
      () => window.sheet === document.querySelector(".st-exhibit canvas"),
    ),
  );
  await q.close();
  const r = await make(true);
  await r.route("**/api/journal/*", (route) =>
    route.fulfill({ status: 503, body: "offline" }),
  );
  await r.goto(url, { waitUntil: "domcontentloaded" });
  await r.waitForSelector(".paper-window [role=alert]");
  assert.equal(
    await r.locator(".paper-window [role=alert] a").getAttribute("href"),
    original,
  );
  await r.unroute("**/api/journal/*");
  await r.locator(".paper-window [role=alert] button").tap();
  await r.waitForSelector(".paper-window .paper-copy h2");
  await r.close();
  assert.deepEqual(errors, []);
};
