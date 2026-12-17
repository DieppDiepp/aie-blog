// Run separately from the general Chrome suite to keep its timeout independent.
const { chromium } = require("playwright-core");
const test = require("node:test");
const assert = require("node:assert/strict");
const base =
  "http://127.0.0.1:" + Number(process.env.STATION_PORT || 3418) + "/";

test("pavilion camera journeys in Chrome", { timeout: 155000 }, async (t) => {
  const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  t.after(() => b.close());
  await t.test(
    "enter all four rooms, cancel during a shot and return to the same pose",
    async (t) => {
      const errors = [];
      for (const phone of [false, true]) {
        const p = await b.newPage({
          viewport: phone
            ? { width: 390, height: 844 }
            : { width: 1240, height: 740 },
          isMobile: phone,
          hasTouch: phone,
          reducedMotion: "no-preference",
        });
        t.after(() => p.close());
        p.setDefaultTimeout(9500);
        p.on("pageerror", (e) => {
          errors.push(e.message);
        });
        p.on("console", (m) => {
          if (/Shader Error|INVALID_|WebGLProgram|THREE\./.test(m.text()))
            errors.push(m.text().slice(0, 500));
        });
        await p.route("**/*", (r) =>
          r.request().url().startsWith(base) ? r.continue() : r.abort(),
        );
        await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
        const snap = async (id) =>
          process.env.STATION_SCREENSHOTS &&
          p.screenshot({
            path: "door-" + (phone ? "phone" : "desk") + "-" + id + ".png",
          });
        await p.waitForFunction(
          () => !!document.querySelector(".st-compass span")?.style.transform,
        );
        await p.evaluate(() => {
          window.walkSurface = document.querySelector(".st-world canvas");
        });
        for (const [id, name] of [
          ["desk", "Phòng tác giả"],
          ["sky", "Đài quan sát"],
          ["lab", "Phòng thí nghiệm"],
          ["plaza", "Quảng trường"],
        ]) {
          if (phone) await p.locator(".st-atlas-key").tap();
          else await p.keyboard.press("m");
          await p.locator(".at-pin").filter({ hasText: name }).first().click();
          await p.locator(".at-jump").click();
          const talk = p.locator('.st-interact[aria-label="' + name + '"]');
          await talk.waitFor();
          const use = () =>
            phone
              ? talk.locator("button").first().tap()
              : p.keyboard.press("f");
          const data = () =>
            p.locator(".st-compass span").evaluate((el) => el.style.transform);
          const before = await data();
          if (!phone && id === "desk") {
            await use();
            await p.waitForSelector(".st-world[data-entering]");
            await p.keyboard.press("Escape");
            await p.waitForTimeout(250);
            assert.equal(await data(), before);
            assert.ok(p.url().endsWith("#walk"));
          }
          await use();
          await p.waitForSelector('.st-world[data-entering="' + id + '"]');
          if (!phone) {
            await p.keyboard.press("f");
            await p.keyboard.press("m");
            await p.keyboard.press("p");
          }
          await p.waitForTimeout(450);
          await snap(id + "-near");
          await p.waitForURL("**/#" + id);
          await p.waitForTimeout(570);
          await snap(id);
          assert.equal(
            await p.locator(".station").getAttribute("data-arrival"),
            id,
          );
          assert.equal(
            await p.locator(".st-world,.st-atlas,.st-photo").count(),
            0,
          );
          assert.equal(
            await p.evaluate(
              () =>
                document.querySelector(".st-exhibit canvas") ===
                window.walkSurface,
            ),
            true,
          );
          assert.equal(await p.locator(".st-art,.st-passage").count(), 0);
          if (id === "desk") {
            const point = phone ? [235, 346] : [720, 308];
            const spin = p.locator(".st-spin");
            const beforeTurn = await spin.screenshot();
            await p.mouse.move(...point);
            await p.mouse.down();
            await p.mouse.move(point[0] - 60, point[1] + 20, { steps: 6 });
            await p.mouse.up();
            await p.waitForTimeout(130);
            assert.ok(p.url().endsWith("#desk"));
            assert.equal(
              await p.evaluate(() => !!document.pointerLockElement),
              false,
            );
            assert.notDeepEqual(await spin.screenshot(), beforeTurn);
          }
          if (id === "lab") {
            await p.keyboard.press("f");
            await p.waitForSelector(".lab-window[open]");
            await p.keyboard.press("Escape");
            await p.waitForSelector(".lab-window", { state: "detached" });
          }
          if (phone) await p.locator(".st-bottom .st-back").tap();
          else await p.keyboard.press("Escape");
          await p.waitForURL("**/#walk");
          await talk.waitFor();
          assert.equal(await data(), before);
        }
        await p.close();
      }
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "pick either journal leaf, use browser Back and recover the walk",
    async (t) => {
      const p = await b.newPage({
        viewport: { width: 1190, height: 734 },
        reducedMotion: "reduce",
      });
      t.after(() => p.close());
      p.setDefaultTimeout(11000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route("**/*", (r) =>
        r.request().url().startsWith(base) ? r.continue() : r.abort(),
      );
      await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
      await p.waitForFunction(
        () => !!document.querySelector(".st-compass span")?.style.transform,
      );
      await p.keyboard.press("m");
      await p.locator(".at-pin").filter({ hasText: "Phòng tác giả" }).click();
      await p.locator(".at-jump").click();
      const target = p.locator('.st-interact[aria-label="Phòng tác giả"]');
      await target.waitFor();
      await p.keyboard.press("f");
      await p.waitForSelector('[data-instrument="desk"] canvas');
      const pose = await p.evaluate(() => sessionStorage.getItem("aie.pose"));
      for (const [x, url] of [
        [696, "**/blog/*"],
        [495, "**/authors/nguyen"],
      ]) {
        await p.waitForSelector('[data-instrument="desk"] canvas');
        await p.waitForFunction(
          () => document.querySelector(".st-exhibit canvas")?.width > 300,
        );
        await p.mouse.click(x, 304);
        await p.waitForURL(url);
        await p.goBack({ waitUntil: "domcontentloaded" });
        await p.waitForURL("**/#desk");
        await p
          .locator(".st-bottom .st-back")
          .filter({ hasText: "Tiếp tục đi bộ" })
          .waitFor();
      }
      await p.keyboard.press("Escape");
      await p.waitForURL("**/#walk");
      await target.waitFor();
      assert.equal(
        await p.evaluate(() => sessionStorage.getItem("aie.pose")),
        pose,
      );
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "journal links and page picking on a narrow and rotated screen",
    async (t) => {
      const p = await b.newPage({
        viewport: { width: 1190, height: 734 },
        hasTouch: true,
        reducedMotion: "reduce",
      });
      t.after(() => p.close());
      p.setDefaultTimeout(15000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route("**/*", (r) =>
        r.request().url().startsWith(base) ? r.continue() : r.abort(),
      );
      await p.goto(base + "#desk", { waitUntil: "domcontentloaded" });
      await p.waitForSelector(".st-exhibit canvas");
      await p.evaluate(() => document.fonts.ready);
      for (const [width, height] of [
        [1600, 900],
        [1190, 734],
        [860, 614],
        [850, 616],
        [750, 465],
        [667, 375],
        [568, 320],
        [480, 320],
        [320, 480],
        [320, 640],
        [375, 640],
        [390, 844],
        [430, 932],
        [820, 1180],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(
          ([w, h]) => innerWidth === w && innerHeight === h,
          [width, height],
        );
        await p.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        const issue = await p.evaluate(() => {
          const bad = [];
          const all = [
            ...document.querySelectorAll(
              ".st-actions > *, .st-bottom .st-back, .st-exhibit-tools :is(button,a)",
            ),
          ];
          for (const el of all) {
            const { x, y, width, height, right, bottom } =
              el.getBoundingClientRect();
            if (el.matches(".st-journal-page") && width <= 1) continue;
            const top = document.elementFromPoint(
              x + width / 2,
              y + height / 2,
            );
            if (
              x < 0 ||
              y < 0 ||
              right > innerWidth + 0.1 ||
              bottom > innerHeight + 0.1 ||
              !el.contains(top)
            )
              bad.push([
                el.className,
                el.textContent,
                x,
                y,
                width,
                height,
                top?.className,
              ]);
          }
          return bad;
        });
        if (
          process.env.STATION_SCREENSHOTS &&
          (issue.length || [320, 390, 568, 1190].includes(width))
        )
          await p.screenshot({
            path: "device-" + width + "x" + height + ".png",
          });
        assert.deepEqual(
          issue,
          [],
          width + "x" + height + " " + JSON.stringify(issue),
        );
      }
      await p.setViewportSize({ width: 390, height: 844 });
      await p.waitForFunction(
        () => document.querySelector(".st-exhibit canvas")?.clientWidth === 390,
      );
      await p.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      await p.touchscreen.tap(246, 353);
      await p.waitForURL("**/blog/*");
      await p.goBack({ waitUntil: "domcontentloaded" });
      await p.waitForSelector(".st-exhibit canvas");
      await p.keyboard.press("Escape");
      await p.waitForURL("**/#home");
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "Space skips a shot and reduced motion goes straight to the room",
    async (t) => {
      const errors = [];
      for (const reducedMotion of ["reduce", "no-preference"]) {
        const p = await b.newPage({
          reducedMotion,
          viewport: { width: 1330, height: 770 },
        });
        t.after(() => p.close());
        p.setDefaultTimeout(9000);
        p.on("pageerror", (e) => errors.push(e.message));
        await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
        await p.waitForFunction(
          () => !!document.querySelector(".st-compass span")?.style.transform,
        );
        await p.keyboard.press("m");
        await p.locator(".at-pin").filter({ hasText: "Đài quan sát" }).click();
        await p.locator(".at-jump").click();
        await p.locator('.st-interact[aria-label="Đài quan sát"]').waitFor();
        await p.evaluate(() => {
          window.animations = 0;
          new MutationObserver((records) => {
            for (const r of records)
              if (r.attributeName === "data-entering") window.animations++;
          }).observe(document.body, {
            subtree: true,
            attributes: true,
            attributeFilter: ["data-entering"],
          });
        });
        await p.keyboard.press("f");
        if (reducedMotion === "no-preference") {
          await p.waitForFunction(
            () =>
              document.querySelector(".st-world")?.dataset.entering === "sky",
          );
          await p.keyboard.press("Space");
        }
        await p.waitForURL("**/#sky");
        assert.equal(
          await p.evaluate(() => window.animations > 0),
          reducedMotion === "no-preference",
        );
        assert.equal(await p.locator(".st-passage").count(), 0);
        await p.keyboard.press("Escape");
        await p.waitForURL("**/#walk");
        await p.locator('.st-interact[aria-label="Đài quan sát"]').waitFor();
        await p.keyboard.press("m");
        await p.waitForSelector(".st-atlas[open]");

        await p.close();
      }
      assert.deepEqual(errors, []);
    },
  );
});
