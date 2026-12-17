const assert = require("node:assert/strict");
module.exports = async function readingModels(t, browser, base) {
  const errors = [];
  const docker = "hoc-docker-qua-du-an-web-that";
  const pages = [
    [docker, "Docker Compose", 5],
    ["cloudflare-tunnel-gan-domain-cho-vps", "Cloudflare Tunnel", 5],
    ["deploy-website-len-vps-github-actions", "GitHub Actions", 4],
    ["object-storage-minio-vs-cloudflare-r2", "Object storage", 5],
    ["domain-dns-tls-cho-nguoi-moi", "Từ tên miền đến HTTPS", 4],
  ];
  async function create(phone) {
    const p = await browser.newPage({
      viewport: phone
        ? { width: 390, height: 844 }
        : { width: 1360, height: 820 },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: phone ? "reduce" : "no-preference",
    });
    t.after(() => p.close());
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (
        m.type() === "error" &&
        /Shader Error|INVALID_OPERATION|WebGLProgram/.test(m.text())
      )
        errors.push(m.text());
    });
    p.setDefaultTimeout(11500);
    await p.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await p.addInitScript(() => {
      window.readerContexts = window.readerDraws = 0;
      const make = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (kind === "webgl2") {
          window.readerContexts++;
          if (location.search.includes("flat")) return null;
        }
        return make.call(this, kind, ...args);
      };
      const proto = WebGL2RenderingContext.prototype;
      const draw = proto.drawElements;
      proto.drawElements = function (...args) {
        if (this.canvas.matches(".reader-model-stage")) window.readerDraws++;
        return draw.apply(this, args);
      };
    });
    return p;
  }
  async function visit(p, slug) {
    await p.goto(base + "blog/" + slug, { waitUntil: "domcontentloaded" });
    await p.locator(".read-bookmark:enabled").waitFor();
    await p.evaluate(() => document.fonts.ready);
    assert.equal(
      await p.evaluate(() => window.readerContexts),
      0,
      "reader acquired WebGL on load",
    );
    assert.equal(await p.locator("canvas").count(), 0);
    assert.equal(await p.locator(".read-prose h2 .model-pin").count(), 3);
  }
  async function fits(p) {
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    const issue = await p.evaluate(() => {
      for (const n of document.querySelectorAll(
        ".st-cutaway :is(button,a,.bench-port)",
      )) {
        const r = n.getBoundingClientRect();
        if (!r.width && n.disabled) continue;
        if (
          !r.width ||
          r.x < -0.5 ||
          r.right > innerWidth + 0.5 ||
          r.top < -0.5 ||
          r.bottom > innerHeight + 0.5 ||
          !n.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        )
          return [
            n.outerHTML.slice(0, 88),
            r.toJSON(),
            innerWidth,
            innerHeight,
          ];
      }
      return null;
    });
    assert.equal(issue, null, JSON.stringify(issue));
  }
  async function shot(p, name) {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "reader-model-" + name + ".png" });
  }
  const p = await create(false);
  await visit(p, docker);
  await shot(p, "cover");
  await p.keyboard.press("i");
  const dialog = p.locator(".st-cutaway[open]");
  const ready = p.locator(".st-cutaway[data-status=ready]");
  await ready.waitFor();
  await p.waitForFunction(() => window.readerDraws > 0);
  await fits(p);
  await p.locator(".flow-start").click();
  await p.locator(".flow-play[aria-label='Tạm dừng']").waitFor();
  await p.keyboard.press("Space");
  await p.locator(".flow-play[aria-label='Tiếp tục']").waitFor();
  await p.keyboard.press("Space");
  await p
    .locator(".flow-steps [aria-current=step]")
    .filter({ hasText: "02" })
    .waitFor();
  await p.keyboard.press("Space");
  await p.locator(".flow-play[aria-label='Tiếp tục']").waitFor();
  await p.locator(".flow-head[transform]").waitFor({ state: "attached" });
  await p.waitForFunction(() => {
    if (window.readerDraws !== window.last) {
      window.last = window.readerDraws;
      window.still = performance.now();
    }
    return performance.now() - window.still > 220;
  });
  const count = await p.evaluate(() => window.readerDraws);
  await shot(p, "flow");
  await p.waitForTimeout(130);
  assert.equal(
    await p.evaluate(() => window.readerDraws),
    count,
    "paused flow must sleep",
  );
  assert.equal(await p.locator(".bench-notes h3").textContent(), "Gọi API");
  const href = await p.locator(".bench-notes a").getAttribute("href");
  assert.match(href, /^#4-cong-va-mang/);
  await p.keyboard.press("f");
  await dialog.waitFor({ state: "detached" });
  await p.waitForFunction(
    (hash) =>
      location.hash === hash &&
      document.activeElement?.closest("h2")?.id === hash.slice(1),
    href,
  );
  assert.equal(await p.locator("canvas").count(), 0);
  const y = await p.evaluate(() => scrollY);
  assert.ok(y > 0);
  await p.keyboard.press("i");
  await ready.waitFor();
  assert.equal(await p.locator(".bench-notes h3").textContent(), "FastAPI");
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.ok(
    Math.abs((await p.evaluate(() => scrollY)) - y) < 2,
    "dismissal moved the reading position",
  );
  await p
    .locator('.read-prose h2[id="' + href.slice(1) + '"] .model-pin')
    .click();
  await ready.waitFor();
  assert.equal(await p.locator(".bench-notes h3").textContent(), "FastAPI");
  await p.locator(".reader-model-stage").dispatchEvent("webglcontextlost");
  await p.locator(".flow-schematic").waitFor();
  await p.keyboard.press("ArrowRight");
  assert.equal(await p.locator(".bench-notes h3").textContent(), "PostgreSQL");
  await p.keyboard.press("i");
  await dialog.waitFor({ state: "detached" });
  await p.close();

  const q = await create(true);
  for (const [slug, name, length] of pages) {
    await visit(q, slug);
    if (slug === docker) await shot(q, "cover-phone");
    await q.locator(".model-cover").tap();
    await q.locator(".st-cutaway[data-status=ready]").waitFor();
    assert.equal(await q.locator("#bench-name").textContent(), name);
    await q.locator(".flow-start").tap();
    const steps = q.locator(".flow-steps button:not(.flow-play)");
    assert.equal(await steps.count(), length);
    assert.equal(
      await q.locator(".flow-play").getAttribute("aria-label"),
      "Tiếp tục",
    );
    for (let i = 0; i < length; i++) {
      await steps.nth(i).tap();
      assert.equal(await steps.nth(i).getAttribute("aria-current"), "step");
      const anchor = await q.locator(".bench-notes a").getAttribute("href");
      assert.equal(
        await q
          .locator('.read-prose h2[id="' + anchor.slice(1) + '"] .model-pin')
          .count(),
        1,
      );
      await fits(q);
    }
    await q.locator(".flow-play[aria-label='Xem lại']").tap();
    await steps.nth(1).tap();
    if (slug === docker) {
      for (const [width, height] of [
        [320, 480],
        [568, 320],
        [390, 844],
      ]) {
        await q.setViewportSize({ width, height });
        await q.waitForFunction(
          ([w, h]) => innerWidth === w && innerHeight === h,
          [width, height],
        );
        await fits(q);
        await shot(q, "phone-" + width);
      }
    }
    await q.locator(".flow-start").tap();
    await q.locator(".bench-parts").waitFor();
    await q.locator(".st-cutaway header button").tap();
    await q.locator(".st-cutaway").waitFor({ state: "detached" });
    assert.equal(await q.locator("canvas").count(), 0);
  }
  await visit(q, docker + "?flat");
  await q.locator(".model-cover").tap();
  await q.locator(".flow-schematic").waitFor();
  await q.locator(".flow-nodes button").last().tap();
  assert.equal(await q.locator(".bench-notes h3").textContent(), "PostgreSQL");
  await q.locator(".flow-start").tap();
  await q.locator(".flow-steps button").nth(3).tap();
  await fits(q);
  await shot(q, "fallback");
  await q.locator(".bench-notes a").tap();
  await q.waitForFunction(() => location.hash.startsWith("#3-docker-"));
  assert.equal(await q.locator("canvas").count(), 0);
  assert.deepEqual(errors, []);
};
