const assert = require("node:assert/strict");
module.exports = async (t, browser, base) => {
  for (const mobile of [true, false]) {
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1360, height: 820 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: "reduce",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(9500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await p.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
    const snap = async (name) => {
      if (process.env.STATION_SCREENSHOTS)
        await p.screenshot({
          path: "rail-" + name + (mobile ? "-touch" : "") + ".png",
        });
    };
    const l = (s) => p.locator(s),
      hit = (s) => (mobile ? l(s).tap() : l(s).click());
    if (mobile) {
      const c = await p.context().newCDPSession(p);
      const touch = (type, ...touchPoints) =>
        c.send("Input.dispatchTouchEvent", { type, touchPoints });
      const plot = () => l(".st-compass polyline").getAttribute("points");
      const pos = () =>
        l(".st-compass span").evaluate((e) => e.style.transform);
      const initial = await pos(),
        floor = { x: 195, y: 390, id: 2 };
      await touch("touchStart", floor);
      await p.waitForTimeout(1100);
      await touch("touchEnd");
      await p.waitForTimeout(450);
      assert.equal(await pos(), initial);
      assert.ok(!(await plot()));
      const pad = await l(".st-stick").boundingBox();
      const center = {
          x: pad.x + pad.width / 2,
          y: pad.y + pad.height / 2,
          id: 1,
        },
        right = { ...center, x: center.x + 29 };
      await touch("touchStart", right);
      await p.waitForTimeout(400);
      await touch("touchStart", right, floor);
      await p.waitForTimeout(60);
      await touch("touchEnd");
      await p.waitForTimeout(600);
      assert.ok(!(await plot()));
      assert.notEqual(await pos(), initial);
      await p.touchscreen.tap(210, 380);
      await p.waitForFunction(() =>
        document.querySelector(".st-compass polyline")?.getAttribute("points"),
      );
      await p.touchscreen.tap(center.x, center.y);
      await p.waitForTimeout(450);
      assert.ok(!(await plot()));
    } else {
      for (const state of ["off", "on"]) {
        await p.keyboard.press("b");
        await p.waitForFunction(
          (s) => localStorage.getItem("aie.music") === s,
          state,
        );
        assert.equal(
          await l(".st-score").getAttribute("aria-pressed"),
          String(state === "on"),
        );
      }
    }
    await hit(".st-atlas-key");
    await snap("grove-map");
    await hit(".at-grove");
    await l(".at-grove[aria-pressed=true]").waitFor();
    await hit(".at-jump");
    await l(".st-atlas[open]").waitFor({ state: "hidden" });
    await p.waitForTimeout(750);
    await snap("grove");
    assert.deepEqual(errors, []);
    await p.close();
  }
};
