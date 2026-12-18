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
      const core = l(".st-marker").filter({ hasText: "Giếng tri thức" });
      const box = await core.boundingBox();
      const pin = {
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        id: 3,
      };
      // Chromium dispatches a native click after both a short pan and
      // a long press on this button. Neither should take over steering.
      await touch("touchStart", pin);
      await p.waitForTimeout(520);
      await touch("touchEnd");
      await p.waitForTimeout(240);
      assert.equal(await pos(), initial);
      assert.equal(await l(".st-guidance").count(), 0);
      await touch("touchStart", pin);
      await touch("touchMove", { ...pin, x: pin.x + 10 });
      await touch("touchEnd");
      await p.waitForFunction(
        () =>
          !document
            .querySelector(".st-compass span")
            .style.transform.endsWith("rotate(0rad)"),
      );
      await p.waitForTimeout(280);
      assert.ok((await pos()).startsWith("translate(0px, 22px)"));
      assert.equal(await l(".st-guidance").count(), 0);
      await p.keyboard.press("r");
      await p.waitForFunction(
        (start) =>
          document.querySelector(".st-compass span").style.transform === start,
        initial,
      );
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
      await touch("touchStart", {
        ...center,
        x: center.x + 3,
        y: center.y - 2,
      });
      await p.waitForTimeout(450);
      assert.equal(await pos(), initial);
      await touch("touchEnd");
      // When the camera finger lands first, it remains the primary touch.
      // A second contact on another control still disqualifies the tap.
      await touch("touchStart", floor);
      await touch("touchStart", floor, center);
      await touch("touchEnd");
      await p.waitForTimeout(420);
      assert.ok(!(await plot()));
      assert.equal(await pos(), initial);
      await touch("touchStart", right);
      await l(".st-stick[data-steering]").waitFor();
      await p.waitForTimeout(400);
      await touch("touchStart", right, floor);
      await p.waitForTimeout(60);
      await touch("touchEnd");
      await p.waitForTimeout(600);
      assert.ok(!(await plot()));
      assert.notEqual(await pos(), initial);
      assert.equal(await l(".st-stick[data-steering]").count(), 0);
      await p.touchscreen.tap(210, 380);
      await p.waitForFunction(() =>
        document.querySelector(".st-compass polyline")?.getAttribute("points"),
      );
      await l(".st-guidance").waitFor();
      await p.touchscreen.tap(center.x, center.y);
      await l(".st-guidance").waitFor({ state: "detached" });
      await p.waitForTimeout(450);
      assert.ok(!(await plot()));
      const stopped = await pos();
      await p.waitForTimeout(480);
      assert.equal(await pos(), stopped);
      // Touch landing during manual movement cannot start an automatic walk
      // when the key is released just before the finger.
      await p.keyboard.down("d");
      await touch("touchStart", floor);
      await p.keyboard.up("d");
      await touch("touchEnd");
      await p.waitForTimeout(450);
      assert.ok(!(await plot()));
      await p.touchscreen.tap(210, 380);
      await l(".st-guidance").waitFor();
      // All three keys are dispatched before the next animation frame.
      await p.evaluate(() => {
        for (const [type, code, key] of [
          ["keydown", "KeyA", "a"],
          ["keydown", "KeyM", "m"],
          ["keyup", "KeyA", "a"],
        ]) {
          document.body.dispatchEvent(
            new KeyboardEvent(type, {
              code,
              key,
              bubbles: true,
              cancelable: true,
            }),
          );
        }
      });
      await l(".st-atlas[open]").waitFor();
      await p.keyboard.press("Escape");
      await l(".st-atlas").waitFor({ state: "detached" });
      await p.waitForTimeout(400);
      assert.ok(!(await plot()));
      const rest = await pos();
      await p.waitForTimeout(460);
      assert.equal(await pos(), rest);
    } else {
      const pos = () =>
        l(".st-compass span").evaluate((el) => el.style.transform);
      const before = await pos();
      // Even if a focused control takes the bubbling release event, the
      // walker's capture listener must receive the release.
      await p.evaluate(() =>
        document.addEventListener("keyup", (e) => e.stopPropagation(), {
          once: true,
        }),
      );
      await p.keyboard.down("d");
      await p.waitForFunction(
        (t) =>
          document.querySelector(".st-compass span")?.style.transform !== t,
        before,
      );
      await p.keyboard.up("d");
      await p.waitForTimeout(650);
      const atRest = await pos();
      await p.waitForTimeout(540);
      assert.equal(await pos(), atRest);
      assert.notEqual(atRest, before);
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => !document.pointerLockElement);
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
