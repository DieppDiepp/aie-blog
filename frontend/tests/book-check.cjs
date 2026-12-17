const assert = require("node:assert/strict");
module.exports = async (t, b, base) => {
  const errors = [];
  for (const mode of ["desktop", "mobile", "fallback"]) {
    const phone = mode !== "desktop";
    const p = await b.newPage({
      viewport: phone
        ? { width: 390, height: 844 }
        : { width: 1280, height: 752 },
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: phone ? "reduce" : "no-preference",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(14000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (
        mode === "fallback" &&
        m.text().includes("Error creating WebGL context")
      )
        return;
      if (/Shader Error|INVALID_|THREE\.WebGL|Hydration/.test(m.text()))
        errors.push(m.text().slice(0, 200));
    });
    await p.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await p.addInitScript((block) => {
      const get = HTMLCanvasElement.prototype.getContext;
      window.surfaces = new Set();
      window.prints = [];
      const write = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (word, ...args) {
        if (this.canvas.width === 768 && this.canvas.height === 1040)
          window.prints.push(word);
        return write.call(this, word, ...args);
      };
      HTMLCanvasElement.prototype.getContext = function (name, ...args) {
        if (name.includes("webgl")) {
          if (block) return null;
          window.surfaces.add(this);
        }
        return get.call(this, name, ...args);
      };
    }, mode === "fallback");
    const book = p.locator(".book-window[open]"),
      pose = () =>
        p.evaluate(
          () =>
            window.surfaces.size === 1 &&
            window.surfaces.has(document.querySelector(".st-exhibit canvas")),
        ),
      link = () => p.locator(".st-journal-page").getAttribute("href");
    const fit = async () => {
      const ok = await p.evaluate(() => {
        const inView = (el) => {
          const r = el.getBoundingClientRect();
          return (
            r.x >= 0 &&
            r.y >= 0 &&
            r.right <= innerWidth + 0.5 &&
            r.bottom <= innerHeight + 0.5 &&
            r.width > 0 &&
            r.height > 0
          );
        };
        const page = document.querySelector(".book-window .book-frame"),
          body = document.querySelector(".book-scroll");
        return (
          inView(page) &&
          body.clientHeight > 48 &&
          body.scrollWidth <= body.clientWidth + 1 &&
          Array.from(
            document.querySelectorAll(".book-tools button, .book-ink footer a"),
          ).every((el) => {
            const r = el.getBoundingClientRect();
            return (
              inView(el) &&
              el.contains(
                document.elementFromPoint(
                  r.x + r.width / 2,
                  r.y + r.height / 2,
                ),
              )
            );
          })
        );
      });
      assert.ok(ok, mode + " " + JSON.stringify(p.viewportSize()));
    };
    await p.goto(base + (phone ? "#desk/nguyen" : "#desk"), {
      waitUntil: "domcontentloaded",
    });
    if (mode === "fallback") {
      await book.waitFor();
      await p.waitForSelector(".st-art", { state: "attached" });
      assert.equal(await book.getAttribute("data-mode"), "paper");
      await book.locator("nav button").nth(1).tap();
      assert.ok((await book.locator(".book-scroll a").count()) >= 5);
      await book.locator(".book-exit").tap();
      await p.waitForURL("**/#desk");
      await p.close();
      continue;
    }
    await p.waitForFunction(
      () => document.querySelector(".st-exhibit canvas")?.width > 300,
    );
    if (!phone) {
      await p.waitForSelector(".book-proof .book-ink", { state: "attached" });
      await p.keyboard.press("]");
      await p.keyboard.press("f");
      await p.waitForSelector(".st-exhibit[data-opening=main]");
      await p.keyboard.press("Escape");
      await p.waitForSelector(".st-exhibit[data-opening]", {
        state: "detached",
      });
      await p.keyboard.press("f");
    }
    await p.waitForSelector(".book-window[open][data-mode='3d']");
    const before = await link();
    await p.waitForURL("**/#desk/nguyen");
    await p.evaluate(() => document.fonts.ready);
    assert.ok(await pose());
    assert.match(await book.locator("h2").textContent(), /Lương Đắc Nguyên/);
    assert.equal(
      await book.locator("footer a").getAttribute("href"),
      "/authors/nguyen",
    );
    await fit();
    if (phone) {
      for (const [width, height] of [
        [320, 480],
        [568, 320],
        [844, 390],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(
          ([w, h]) => innerWidth === w && innerHeight === h,
          [width, height],
        );
        await p.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        await fit();
      }
      await book.locator("nav button").nth(1).tap();
      assert.equal(await p.locator(".st-exhibit[data-opening]").count(), 0);
    } else {
      assert.ok(
        await p.evaluate(() => window.prints.includes("Lương")),
        "Ink present in the incoming sheet",
      );
      const initial = await p.locator(".st-exhibit canvas").screenshot();
      await book.locator(".book-dial").click();
      await p.waitForFunction(
        () =>
          document.querySelector(".book-window .book-frame").style.clipPath ===
          "",
      );
      await p.waitForTimeout(120);
      assert.notDeepEqual(
        await p.locator(".st-exhibit canvas").screenshot(),
        initial,
      );
    }
    const urls = await book
      .locator(".book-scroll a")
      .evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    assert.ok(
      urls.length >= 5 &&
        urls.includes(before) &&
        urls.every((u) => u.startsWith("/blog/")),
    );
    await p.keyboard.press("m");
    await p.keyboard.press("f");
    await p.keyboard.press("]");
    assert.equal(await p.locator(".st-atlas").count(), 0);
    assert.equal(await link(), before);
    assert.match(
      await book.locator(".book-scroll a").first().getAttribute("href"),
      /^\/projects#project-/,
    );
    await p.keyboard.press("ArrowLeft");
    await p.keyboard.press("ArrowRight");
    await p.waitForFunction(
      () =>
        document.querySelector(".book-window .book-frame").style.clipPath ===
        "",
    );
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "book-" + mode + ".png" });
    await p.evaluate(() => {
      window.prints = [];
    });
    if (phone) await book.locator(".book-exit").tap();
    else await p.keyboard.press("Escape");
    await p.waitForURL("**/#desk");
    await book.waitFor({ state: "detached" });
    if (!phone) {
      assert.ok(
        await p.evaluate(() => window.prints.includes("Physics")),
        "Ink present on return to the desk",
      );
      await p.goForward();
      await book.waitFor();
      assert.equal(
        await book
          .locator("nav button[aria-pressed=true]")
          .innerText()
          .then((s) => s.includes("Dự án")),
        true,
      );
      await p.goBack();
      await book.waitFor({ state: "detached" });
    }
    assert.equal(await link(), before);
    assert.ok(await pose());
    await p.close();
  }
  assert.deepEqual(errors, []);
};
