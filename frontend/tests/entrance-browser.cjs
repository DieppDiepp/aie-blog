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
          if (phone) await p.locator(".st-back").first().tap();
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
