const assert = require("node:assert/strict");
module.exports = async (t, browser, base) => {
  const errors = [];
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1360, height: 800 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: mobile ? "reduce" : "no-preference",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(11000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (
        m.type() === "error" &&
        /React|Hydration|setState|validateDOM|Maximum update|TypeError/.test(
          m.text(),
        )
      )
        errors.push(m.text().slice(0, 200));
    });
    await p.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    const l = (s) => p.locator(s),
      hit = async (s) => (mobile ? l(s).tap() : l(s).click()),
      k = p.keyboard;
    const shot = async (tag) => {
      if (process.env.STATION_SCREENSHOTS)
        await p.screenshot({
          path: "journal-" + (mobile ? "phone-" : "desktop-") + tag + ".png",
        });
    };
    const map = l(".st-atlas[open]"),
      book = l(".map-journal[open]"),
      name = l(".mj-name input"),
      radar = l(".st-compass span");
    const show = async () => {
      if (mobile) await hit(".st-atlas-key");
      else await k.press("m");
      await map.waitFor();
      await p.waitForFunction(() => {
        const a = document.querySelector(".at-field"),
          b = document.querySelector(".at-paper");
        return (
          a &&
          b &&
          Math.abs(
            b.clientWidth - 1.12 * Math.min(a.clientWidth, a.clientHeight),
          ) < 1
        );
      });
    };
    const journal = async () => {
      if (mobile) await hit(".at-journal");
      else await k.press("j");
      await book.waitFor();
    };
    const position = () =>
      radar.evaluate((e) => {
        const m = new DOMMatrix(e.style.transform);
        return [m.m41 / 2, m.m42 / 2, Math.atan2(-m.b, m.a)];
      });
    const fits = async (selectors) => {
      const issue = await p.evaluate((selectors) => {
        for (const el of document.querySelectorAll(selectors)) {
          const r = el.getBoundingClientRect(),
            other = document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            );
          if (
            !r.width ||
            r.x < -0.1 ||
            r.y < -0.1 ||
            r.bottom > innerHeight + 0.1 ||
            r.right > innerWidth + 0.1 ||
            !el.contains(other)
          )
            return [
              el.className,
              r.toJSON(),
              other?.outerHTML.slice(0, 70),
              innerWidth,
              innerHeight,
            ];
        }
      }, selectors);
      assert.ok(!issue, JSON.stringify(issue));
    };
    await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await p.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
    await show();
    if (!mobile) {
      const tree = await l(".at-grove").boundingBox();
      await p.mouse.move(tree.x + tree.width / 2, tree.y + tree.height / 2);
      await p.mouse.down();
      await p.mouse.move(tree.x + tree.width + 40, tree.y + tree.height / 2, {
        steps: 5,
      });
      await p.mouse.up();
      assert.equal(await l(".at-grove").getAttribute("aria-pressed"), "false");
      await hit(".at-zoom button:last-child");
    }
    await hit(".at-fave");
    await journal();
    await hit(".mj-add");
    if (!mobile) {
      await k.press("Escape");
      await l(".mj-add").waitFor();
      await k.press("Escape");
      await book.waitFor({ state: "detached" });
      assert.ok(await map.isVisible());
      await journal();
      await hit(".mj-add");
    }
    await name.fill("Bến tàu");
    await hit(".mj-submit");
    await book.waitFor({ state: "detached" });
    assert.equal(await l(".at-text h2").textContent(), "Bến tàu");
    const b = await l(".at-paper").boundingBox();
    const scale = 0.38 / 101;
    const pos = [
      b.x + b.width * (0.5 + 26.5 * scale),
      b.y + b.height * (0.5 - 18 * scale),
    ];
    if (mobile) await p.touchscreen.tap(...pos);
    else await p.mouse.click(...pos);
    await l(".at-waypoint").waitFor();
    await hit(".at-keep");
    const label = "Vườn phương Bắc";
    await name.fill("");
    const prefs = () =>
      p.evaluate(() => [
        localStorage.getItem("aie.muted"),
        localStorage.getItem("aie.music"),
      ]);
    const audio = await prefs();
    await k.type("fvgjmnbtx");
    assert.deepEqual(await prefs(), audio);
    assert.equal(await name.inputValue(), "fvgjmnbtx");
    await name.fill(label);
    await hit(".mj-choices button:nth-of-type(3)");
    await l(".mj-range input").focus();
    await k.press("Home");
    await k.press("ArrowRight");
    assert.equal(await l(".mj-range input").inputValue(), "1");
    await l(".mj-range input").fill("315");
    await shot("edit");
    if (mobile) {
      for (const [width, height] of [
        [320, 480],
        [480, 320],
        [568, 320],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(
          ([w, h]) => innerWidth === w && innerHeight === h,
          [width, height],
        );
        await shot("form-" + width);
        await fits(
          ".mj-choices button,.mj-submit,.mj-name input,.mj-close,.mj-range input",
        );
      }
    }
    await hit(".mj-submit");
    await book.waitFor({ state: "detached" });
    assert.equal(await l(".at-text h2").textContent(), label);
    await shot("selected");
    if (mobile) {
      for (const [width, height] of [
        [320, 480],
        [480, 320],
        [568, 320],
        [640, 360],
        [844, 390],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(
          ([w, h]) => innerWidth === w && innerHeight === h,
          [width, height],
        );
        await shot("selected-" + width);
        await fits(
          ".at-keep,.at-fave,.at-journal,.at-layer,.at-guide,.at-jump,.at-zoom button,.at-close",
        );
      }
    }
    await hit(".at-close");
    await p.waitForFunction(
      () => document.querySelectorAll(".radar-mark").length === 2,
    );
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
    await show();
    await journal();
    assert.equal(await l(".mj-item").count(), 2);
    assert.equal(await l(".mj-places button").count(), 1);
    await shot("list");
    await hit(".mj-item:first-of-type button:first-child");
    assert.equal(await l(".at-text h2").textContent(), label);
    await hit(".at-guide");
    await l(".st-guidance").getByText(label).waitFor();
    await show();
    await l(".at-stop").waitFor();
    const stopped = await position();
    await shot("stop");
    if (mobile) await hit(".at-stop");
    else await k.press("x");
    await map.waitFor({ state: "detached" });
    await l(".st-guidance").waitFor({ state: "detached" });
    await p.waitForTimeout(350);
    assert.deepEqual(await position(), stopped);
    await show();
    await hit(".at-note[aria-label='Chọn mốc " + label + "']");
    if (mobile) await hit(".at-jump");
    else {
      await k.press("f");
      await l(".st-guidance").waitFor();
      // Allow the real route to finish even when SwiftShader caps the
      // simulation step on each rendered frame.
      await l(".st-guidance").waitFor({ state: "detached", timeout: 65000 });
    }
    await map.waitFor({ state: "detached" });
    const stored = await p.evaluate(() =>
      JSON.parse(localStorage.getItem("aie.atlas.marks.v1")),
    );
    await p.waitForFunction((z) => {
      const m = new DOMMatrix(
        document.querySelector(".st-compass span").style.transform,
      );
      return (
        Math.abs(m.m42 / 2 - z) < 0.15 &&
        Math.abs(Math.atan2(-m.b, m.a) - Math.PI / 4) < 0.002
      );
    }, stored[0].z);
    const [x, z, yaw] = await position();
    assert.ok(
      Math.hypot(x - stored[0].x, z - stored[0].z) < (mobile ? 0.01 : 0.15) &&
        Math.abs(yaw - Math.PI / 4) < 0.002,
      JSON.stringify([x, z, yaw]),
    );
    await show();
    await journal();
    await hit(".mj-item:first-of-type button+button");
    await name.fill("Gió sớm");
    await hit(".mj-submit");
    assert.equal(await l(".at-text h2").textContent(), "Gió sớm");
    await hit(".at-keep");
    await hit(".mj-trash");
    await k.press("Escape");
    await l(".mj-trash").waitFor();
    await hit(".mj-trash");
    await hit(".mj-drop");
    await book.waitFor({ state: "detached" });
    assert.equal(await l(".at-note").count(), 1);
    assert.equal(await l(".at-text h2").textContent(), "Mốc tự đặt");
    if (!mobile) {
      await p.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, ...rest) {
          if (key === "aie.atlas.marks.v1") throw Error("unavailable");
          return original.call(this, key, ...rest);
        };
      });
      await hit(".at-keep");
      await hit(".mj-submit");
      await book.getByRole("alert").waitFor();
      assert.equal(await l(".at-note").count(), 1);
      await k.press("Escape");
    }
    await hit(".at-close");
    await p.waitForFunction(
      () => document.querySelectorAll(".radar-mark").length === 1,
    );
    await p.close();
  }
  assert.deepEqual(errors, []);
};
