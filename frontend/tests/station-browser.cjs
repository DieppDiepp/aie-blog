// Run against the local standalone server. Chrome includes WebGL via SwiftShader
// for headless CI. This checks the actual input and sound APIs, not mock UI state.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const test = require("node:test");
const port = Number(process.env.STATION_PORT || 3418);
const base = "http://127.0.0.1:" + port + "/";

async function open(browser, options = {}, fallback = false) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript((fallback) => {
    if (fallback) HTMLElement.prototype.requestPointerLock = undefined;
    // Observe real waveforms without changing system volume.
    window.peaks = [];
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (dest instanceof AudioDestinationNode) {
        const meter = this.context.createAnalyser();
        const samples = new Float32Array(meter.fftSize);
        connect.call(this, meter);
        const timer = setInterval(() => {
          if (meter.context.state === "closed") return clearInterval(timer);
          meter.getFloatTimeDomainData(samples);
          if (samples.some((v) => Math.abs(v) > 0.001))
            window.peaks.push(performance.now());
        }, 16);
      }
      return connect.call(this, dest, ...rest);
    };
  }, fallback);
  await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => !!document.querySelector(".st-compass span")?.style.transform,
  );
  return { page, errors };
}
async function lock(page, enabled) {
  await page.waitForFunction(
    (enabled) =>
      !!document.pointerLockElement === enabled &&
      document.querySelector(".st-world")?.dataset.look ===
        (enabled ? "locked" : "free"),
    enabled,
  );
}
async function screenshot(page, name) {
  if (process.env.STATION_SCREENSHOTS)
    await page.screenshot({ path: name + ".png" });
}

test("station interactions in Chrome", { timeout: 150000 }, async (t) => {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  await t.test(
    "lost WebGL context restores clickable map and preserves all article links",
    async (t) => {
      const { page: p, errors } = await open(browser);
      t.after(() => p.close());
      await p.keyboard.press("c");
      await lock(p, true);
      await p.locator("canvas").dispatchEvent("webglcontextlost");
      await p.waitForSelector('.st-bottom [role="status"]');
      assert.equal(
        await p.evaluate(() => !!document.pointerLockElement),
        false,
      );
      await p.locator(".st-pin").filter({ hasText: "Lõi tri thức" }).click();
      await p.waitForURL("**/#core");
      const links = await p
        .locator(".st-articles a")
        .evaluateAll((anchors) => anchors.map((a) => a.href));
      assert.ok(links.length >= 5);
      for (const link of links) {
        assert.equal(new URL(link).origin, new URL(base).origin);
        const reply = await p.request.get(link);
        assert.equal(reply.status(), 200, link);
      }
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "left dash, real pointer lock, Alt, sound, keyboard interaction, release on visit",
    async (t) => {
      const { page: p, errors } = await open(browser, {
        viewport: { width: 1230, height: 760 },
      });
      t.after(() => p.close());
      await p.mouse.click(608, 475);
      await lock(p, true);
      await p.waitForSelector(".st-interact");
      await p.waitForFunction(() => window.peaks.length > 0);
      await p.waitForSelector(".st-dash:enabled");
      await screenshot(p, "desktop");
      await p.mouse.move(728, 475, { steps: 4 });
      await p.waitForFunction(
        () =>
          !document
            .querySelector(".st-compass span")
            .style.transform.endsWith("rotate(0rad)"),
      );
      await p.keyboard.down("Alt");
      await lock(p, false);
      await p.locator(".st-sound").click();
      await p.waitForSelector('[aria-label="Bật âm thanh"]');
      await p.keyboard.up("Alt");
      await lock(p, true);
      await p.waitForTimeout(220);
      await p.evaluate(() => (window.peaks.length = 0));
      await p.keyboard.press("q");
      await p.waitForSelector(
        ".st-interact button:nth-of-type(2)[aria-pressed=true]",
      );
      await p.waitForTimeout(220);
      assert.equal(await p.evaluate(() => window.peaks.length), 0);
      await p.keyboard.press("m");
      await p.waitForSelector('[aria-label="Tắt âm thanh"]');
      await p.keyboard.press("f");
      await p.waitForURL("**/#machine");
      await p.waitForSelector(".st-dock a");
      await lock(p, false);
      await p.locator(".st-control").last().click();
      await p.evaluate(() => (window.peaks.length = 0));
      await p.waitForFunction(() => window.peaks.length > 2);
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "WASD, Esc stays in walk, Alt + click enters room without recapturing cursor",
    async (t) => {
      const { page: p, errors } = await open(browser);
      t.after(() => p.close());
      await p.keyboard.down("w");
      await lock(p, true);
      await p.waitForSelector(".st-interact");
      await p.keyboard.up("w");
      await p.keyboard.press("Escape");
      await lock(p, false);
      assert.ok(p.url().endsWith("#walk"));
      await p.keyboard.press("c");
      await lock(p, true);
      await p.keyboard.down("Alt");
      await lock(p, false);
      await p.locator(".st-interact button").first().click();
      await p.waitForURL("**/#core");
      await p.keyboard.up("Alt");
      assert.equal(
        await p.evaluate(() => !!document.pointerLockElement),
        false,
      );
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "embedded fallback, focus loss cancels Alt restore, saved mute, E opens primary",
    async (t) => {
      const { page: p, errors } = await open(browser, {}, true);
      t.after(() => p.close());
      await p.keyboard.press("m");
      await p.waitForSelector('[aria-label="Bật âm thanh"]');
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.waitForSelector('[aria-label="Bật âm thanh"]');
      await p.waitForFunction(
        () => !!document.querySelector(".st-compass span")?.style.transform,
      );
      await p.mouse.click(640, 480);
      await p.waitForSelector("[data-look=bounded]");
      await p.waitForSelector(".st-interact");
      await p.keyboard.down("Alt");
      await lock(p, false);
      await p.evaluate(() => window.dispatchEvent(new Event("blur")));
      await p.keyboard.up("Alt");
      await lock(p, false);
      await p.keyboard.press("e");
      await p.waitForURL("**/#core");
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "touch popup stays clear of character, radar and joystick after rotation",
    async (t) => {
      const { page: p, errors } = await open(browser, {
        viewport: { width: 390, height: 819 },
        hasTouch: true,
        isMobile: true,
      });
      t.after(() => p.close());
      await p.locator(".st-dash").tap();
      await p.waitForSelector(".st-interact");
      await p.waitForSelector(".st-dash:enabled");
      for (const [width, height] of [
        [390, 819],
        [320, 568],
        [819, 390],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction((width) => innerWidth === width, width);
        const box = await p.locator(".st-interact").boundingBox();
        assert.ok(
          box.x >= 0 &&
            box.y >= 0 &&
            box.x + box.width <= width &&
            box.y + box.height <= height,
        );
        assert.ok(
          box.y + box.height < height * 0.44 || box.x > width * 0.55,
          "popup obstructs character at " + width,
        );
        for (const target of [
          ".st-radar",
          ".st-stick",
          ".st-dash",
          ".st-top",
        ]) {
          const r = await p.locator(target).boundingBox();
          assert.ok(
            !r ||
              box.x >= r.x + r.width ||
              box.x + box.width <= r.x ||
              box.y >= r.y + r.height ||
              box.y + box.height <= r.y,
            target + " overlaps popup at " + width,
          );
        }
        await screenshot(p, "touch-" + width);
      }
      await p.locator(".st-interact button").first().tap();
      await p.waitForURL("**/#core");
      assert.deepEqual(errors, []);
    },
  );
});
