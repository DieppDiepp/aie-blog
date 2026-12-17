const assert = require("node:assert/strict");
module.exports = async function archivePhoto(t, browser, base) {
  const errors = [];
  for (const phone of [false, true]) {
    const viewport = phone
      ? { width: 390, height: 844 }
      : { width: 1366, height: 820 };
    const p = await browser.newPage({
      viewport,
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: "reduce",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(12000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/api/studio/public", (r) => r.fulfill({ json: [] }));
    await p.goto(base + "#machine", { waitUntil: "domcontentloaded" });
    await p.getByRole("button", { name: "Xem lại", exact: true }).waitFor();
    const slider = p.locator(".st-timeline input");
    const href = await p.locator(".st-dock a").getAttribute("href");
    const scene = await p.locator(".st-world canvas").elementHandle();
    if (phone) await p.locator(".st-camera").tap();
    else {
      await slider.press("Home");
      await p.keyboard.press("p");
    }
    const film = p.locator(".st-photo[open] .ph-film input");
    await film.waitFor();
    const original = phone ? "3000" : "0";
    assert.equal(await film.inputValue(), original);
    await p.keyboard.press("m");
    assert.equal(await p.locator(".st-atlas[open]").count(), 0);
    for (const [width, height] of phone
      ? [
          [320, 480],
          [568, 320],
          [667, 375],
          [390, 844],
        ]
      : [[1366, 820]]) {
      if (phone) await p.setViewportSize({ width, height });
      await p.waitForFunction(
        ([w, h]) => innerWidth === w && innerHeight === h,
        [width, height],
      );
      const bad = await p.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
        for (const el of document.querySelectorAll(
          ".st-photo :is(button,input)",
        )) {
          const r = el.getBoundingClientRect();
          if (
            r.x < 0 ||
            r.y < 0 ||
            r.right > innerWidth + 1 ||
            r.bottom > innerHeight + 1 ||
            !el.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            )
          )
            return el.outerHTML.slice(0, 110);
        }
        return null;
      });
      if (process.env.STATION_SCREENSHOTS)
        await p.screenshot({ path: "archive-lens-" + width + ".png" });
      assert.equal(bad, null, width + "x" + height + " " + bad);
    }
    if (phone) await p.locator(".ph-film button").nth(1).tap();
    else await p.keyboard.press("2");
    assert.equal(await film.inputValue(), "1740");
    await film.press("ArrowLeft");
    assert.equal(await film.inputValue(), "1730");
    await p.keyboard.press("3");
    assert.equal(await film.inputValue(), "2470");
    await p.keyboard.press("=");
    assert.notEqual(await p.locator(".ph-zoom output").textContent(), "100%");
    if (phone) await p.locator(".ph-tools button").last().tap();
    await p.keyboard.press("h");
    await film.waitFor({ state: "hidden" });
    await p.keyboard.press("4");
    if (phone) {
      await p.touchscreen.tap(195, 345);
      await p.locator(".ph-shutter").tap();
    } else await p.keyboard.press("f");
    const review = p.locator(".ph-review img");
    await review.waitFor();
    assert.equal(
      await p.locator(".ph-review a").getAttribute("download"),
      "AIE-extraction-3000.png",
    );
    assert.ok(
      await review.evaluate(async (img) => {
        await img.decode();
        const c = document.createElement("canvas");
        c.width = 32;
        c.height = 32;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, 32, 32);
        return (
          img.naturalWidth >= 300 &&
          new Set(ctx.getImageData(0, 0, 32, 32).data).size > 50
        );
      }),
    );
    await p.keyboard.press("Escape");
    await film.waitFor();
    assert.equal(await film.inputValue(), "3000");
    await p.keyboard.press("p");
    await p.locator(".st-photo").waitFor({ state: "detached" });
    assert.equal(await slider.inputValue(), original);
    assert.equal(await p.locator(".archive-view span").textContent(), "100%");
    assert.ok(
      await scene.evaluate(
        (el) => el === document.querySelector(".st-world canvas"),
      ),
    );
    if (!phone) {
      // Interrupt a live extraction as well as the two paused endpoints.
      await p.locator(".st-transport").click();
      await p.waitForFunction(
        () => Number(document.querySelector(".st-timeline input").value) > 0,
      );
      await p.keyboard.press("p");
      await film.waitFor();
      const pausedAt = await slider.inputValue();
      assert.equal(await film.inputValue(), pausedAt);
      assert.ok(Number(pausedAt) < 3000);
      await p.keyboard.press("4");
      await p.keyboard.press("i");
      await p.keyboard.press("/");
      await p.evaluate(async () => {
        for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
      });
      assert.equal(await p.locator(".st-cutaway,.st-overlay").count(), 0);
      assert.equal(await slider.inputValue(), pausedAt);
      await p.keyboard.press("p");
      await p.waitForFunction(
        (time) =>
          Number(document.querySelector(".st-timeline input").value) > time,
        Number(pausedAt),
      );
      await slider.press("End");
    }
    await p.getByRole("button", { name: "Xem lại", exact: true }).waitFor();
    await p.keyboard.press("f");
    await p.waitForURL("**" + href);
    await p.close();
  }
  assert.deepEqual(errors, []);
};
