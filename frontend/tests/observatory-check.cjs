const assert = require("node:assert/strict");

module.exports = async function checkObservatory(t, browser, base) {
  const p = await browser.newPage({
    viewport: { width: 1320, height: 830 },
    reducedMotion: "reduce",
    hasTouch: true,
  });
  t.after(() => p.close());
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("console", (m) => {
    if (/GL_INVALID|Shader Error|WebGLProgram/.test(m.text()))
      errors.push(m.text().slice(0, 250));
  });
  p.on("pageerror", (error) => errors.push(error.message));
  await p.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  await p.goto(base + "#sky", { waitUntil: "domcontentloaded" });
  await p.locator('.st-actions a[href="/graph"]').waitFor();
  await p.locator(".st-menu").click();
  await p.getByLabel("Tìm bài viết").press("f");
  assert.ok(p.url().endsWith("#sky"));
  await p.keyboard.press("Escape");
  await p.getByLabel("Tìm bài viết").waitFor({ state: "detached" });
  await p.waitForFunction(
    () => document.querySelector(".st-exhibit canvas")?.width > 300,
  );
  await p.evaluate(() => {
    window.telescopeCanvas = document.querySelector(".st-exhibit canvas");
  });
  // The ringed planet can be picked on the actual telescope before the
  // labels exist. The no-motion preview holds it at this bearing.
  await p.mouse.click(783, 252);
  await p.waitForURL("**/#sky/machine-learning");
  await p.waitForSelector('.obs-window[open] .observatory[data-mode="3d"]');
  await p.waitForSelector(
    '.obs-labels [data-id="machine-learning"][aria-pressed=true]',
  );
  await p.keyboard.press("Escape");
  await p.waitForURL("**/#sky");
  await p.waitForSelector(".obs-window", { state: "detached" });
  await p.keyboard.press("f");
  await p.waitForURL("**/#sky/he-thong");
  await p.waitForSelector('.observatory[data-mode="3d"]');
  const markers = p.locator(".obs-labels button");
  const topics = await markers.evaluateAll((els) =>
    els.map((el) => el.dataset.id),
  );
  assert.ok(topics.length >= 6);
  async function selected(id) {
    await p.waitForFunction((id) => {
      const current = document.querySelector(
        '.obs-labels button[aria-pressed="true"]',
      );
      if (!current) return false;
      const box = document.querySelector(".obs-plate").getBoundingClientRect();
      const bounds = current.getBoundingClientRect();
      return (
        Math.abs(bounds.x + bounds.width / 2 - box.x - box.width / 2) < 1 &&
        Math.abs(bounds.y + bounds.height / 2 - box.y - box.height * 0.7775) <
          1 &&
        current.dataset.id === id &&
        Math.abs(parseFloat(current.style.left) - 50) < 0.01 &&
        parseFloat(current.style.top) > 75
      );
    }, id);
    assert.equal(
      await p.locator(".obs-topic").getAttribute("href"),
      "/topics/" + id,
    );
  }
  const links = async (selector) =>
    p.locator(selector).evaluateAll((els) => els.map((el) => el.href));
  await selected("he-thong");
  const posts = await links(".obs-posts a");
  assert.ok(posts.length >= 5);
  assert.deepEqual(await links(".obs-moons a"), posts.slice(0, 8));
  await p.locator(".obs-posts a").first().hover();
  assert.equal(
    await p.locator(".obs-moons a").first().getAttribute("data-hot"),
    "true",
  );
  if (process.env.STATION_SCREENSHOTS)
    await p.screenshot({ path: "observatory.png" });
  await p.keyboard.press("ArrowLeft");
  await selected(topics.at(-1));
  await p.keyboard.press("ArrowRight");
  await selected(topics[0]);
  await p.keyboard.press("n");
  await p.getByLabel("Bật âm thanh").waitFor();
  // A drag originating on a planet must not activate its click target on release.
  const box = await p.locator(".obs-plate").boundingBox();
  const x = box.x + box.width * 0.5,
    y = box.y + box.height * 0.7775;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x - box.width * 0.25, y, { steps: 5 });
  await p.mouse.up();
  await selected(topics[1]);
  assert.ok(p.url().endsWith("#sky/" + topics[1]));
  assert.ok(
    await p.evaluate(
      () =>
        window.telescopeCanvas === document.querySelector(".st-exhibit canvas"),
    ),
  );
  assert.equal(await p.locator(".obs-window canvas").count(), 0);
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.waitForSelector('.obs-window[open] .observatory[data-mode="3d"]');
  await selected(topics[1]);
  // Direct /graph links keep working without loading the walk.
  await p.goto(base + "graph#" + topics[1], { waitUntil: "domcontentloaded" });
  await selected(topics[1]);
  await p.getByLabel("Bật âm thanh").waitFor();
  await p.waitForSelector('.observatory[data-mode="3d"]');
  await p.locator(".obs-plate canvas").dispatchEvent("webglcontextlost");
  await p.waitForSelector('.observatory[data-mode="flat"]');
  await p.evaluate(() => document.fonts.ready);
  for (const width of [390, 320, 870]) {
    await p.setViewportSize({ width, height: 800 });
    for (const id of topics) {
      await p.locator('.obs-labels button[data-id="' + id + '"]').tap();
      await selected(id);
      const bad = await p.evaluate(() => {
        const labels = Array.from(
          document.querySelectorAll(".obs-labels span"),
        ).map((el) => el.getBoundingClientRect());
        const check = [
          ...document.querySelectorAll(".obs-labels button,.obs-controls,h1"),
        ].map((el) => el.getBoundingClientRect());
        const overlap = (a, b) =>
          a.left < b.right &&
          a.right > b.left &&
          a.top < b.bottom &&
          a.bottom > b.top;
        return (
          document.documentElement.scrollWidth > innerWidth ||
          labels.some(
            (r, i) =>
              r.left < 0 ||
              r.right > innerWidth ||
              check.some((b) => overlap(r, b)) ||
              labels.some((b, j) => i !== j && overlap(r, b)),
          )
        );
      });
      assert.equal(bad, false, "label overlap at " + width + " for " + id);
    }
  }
  await p.locator('[data-id="he-thong"]').tap();
  await selected("he-thong");
  assert.deepEqual(await links(".obs-posts a"), posts);
  await p.keyboard.press("Escape");
  await p.waitForURL("**/#sky");
  await p.locator('.st-actions a[href="/graph"]').waitFor();
  assert.deepEqual(errors, []);
};
