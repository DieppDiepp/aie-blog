// Run separately from the general Chrome suite to keep its timeout independent.
const { launchStationBrowser } = require("./station-chrome.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const base =
  "http://127.0.0.1:" + Number(process.env.STATION_PORT || 3418) + "/";

// The walk and the indoor floor share the URL and renderer. A room prompt
// inside the door can have the same accessible name as the exterior prompt.
async function inside(page, id) {
  await page.waitForSelector(
    '.st-world[data-inside="' + id + '"][data-entered="true"]',
  );
  assert.ok(page.url().endsWith("#walk"));
  await page.locator(".room-actions button").first().waitFor();
}
async function leaveRoom(page, id, phone) {
  await inside(page, id);
  if (phone) await page.locator(".room-back").tap();
  else await page.keyboard.press("Escape");
  await page.waitForSelector(".st-world:not([data-inside])");
}

test("pavilion camera journeys in Chrome", { timeout: 285000 }, async (t) => {
  const b = await launchStationBrowser();
  t.after(() => b.close());
  await t.test(
    "unroll the published posts on the same sheet, scrub, restore and retry",
    async (t) => require("./roller-check.cjs")(t, b, base),
  );
  await t.test(
    "turn the physical author's register without replacing the journal",
    async (t) => require("./book-check.cjs")(t, b, base),
  );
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
            await p.waitForSelector(
              '.st-world[data-inside="desk"][data-entered="false"]',
            );
            await p.keyboard.press("Escape");
            await p.waitForSelector(".st-world:not([data-inside])");
            await talk.waitFor();
            assert.equal(await data(), before);
            assert.ok(p.url().endsWith("#walk"));
          }
          await use();
          await inside(p, id);
          assert.ok(
            await p.evaluate(
              () =>
                window.walkSurface ===
                document.querySelector(".st-world canvas"),
            ),
          );
          assert.equal(await p.locator(".st-exhibit,.st-passage").count(), 0);
          await snap(id + "-inside");
          const deploy = () =>
            phone
              ? p.locator(".room-actions button").first().tap()
              : p.keyboard.press("f");
          if (!phone && id === "desk") {
            await deploy();
            await p.waitForSelector('.st-world[data-entering="desk"]');
            await p.keyboard.press("Escape");
            await p.waitForSelector(".st-world[data-entering]", {
              state: "detached",
            });
            await inside(p, id);
          }
          await deploy();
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
            await p.waitForSelector(".st-exhibit[data-opening=main]");
            await p.waitForSelector(".lab-window[open]");
            await p.keyboard.press("Escape");
            await p.waitForSelector(".lab-window", { state: "detached" });
          }
          if (phone) await p.locator(".st-bottom .st-back").tap();
          else await p.keyboard.press("Escape");
          await p.waitForSelector(".st-exhibit[data-opening=return]");
          await p.waitForURL("**/#walk");
          await leaveRoom(p, id, phone);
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
      await inside(p, "desk");
      await p.keyboard.press("f");
      await p.waitForSelector('[data-instrument="desk"] canvas');
      const pose = await p.evaluate(() => sessionStorage.getItem("aie.pose"));
      for (const [x, url] of [
        [696, "**/#desk/read/*"],
        [495, "**/#desk/nguyen"],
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
      await leaveRoom(p, "desk", false);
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
      await p.waitForURL("**/#desk/read/*");
      await p.goBack({ waitUntil: "domcontentloaded" });
      await p.waitForSelector(".st-exhibit canvas");
      await p.keyboard.press("Escape");
      await p.waitForURL("**/#home");
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "turn pages, cancel the close-up and resume the chosen article after Back",
    async (t) => {
      const p = await b.newPage({
        viewport: { width: 1190, height: 734 },
        reducedMotion: "no-preference",
      });
      t.after(() => p.close());
      p.setDefaultTimeout(13000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route("**/*", (r) =>
        r.request().url().startsWith(base) ? r.continue() : r.abort(),
      );
      const ready = () =>
        p.waitForFunction(
          () => document.querySelector(".st-exhibit canvas")?.width > 400,
        );
      await p.goto(base + "#desk", { waitUntil: "domcontentloaded" });
      await ready();
      const href = () => p.locator(".st-journal-page").getAttribute("href");
      const first = await href();
      await p.getByRole("button", { name: "Trang sau", exact: true }).click();
      const second = await href();
      assert.ok(second && first && second !== first);
      await p.keyboard.press("]");
      assert.notEqual(await href(), second);
      await p.keyboard.press("[");
      assert.equal(await href(), second);
      await p.waitForTimeout(760);
      await p.mouse.click(689, 305);
      const shot = ".st-exhibit[data-opening=article]";
      await p.waitForSelector(shot);
      await p.keyboard.press("f");
      await p.keyboard.press("m");
      await p.keyboard.press("Escape");
      await p.waitForSelector(shot, { state: "detached" });
      await p.waitForTimeout(870);
      assert.equal(await p.locator(".st-atlas[open]").count(), 0);
      assert.ok(p.url().endsWith("#desk"));
      await p.locator(".st-journal-page").click();
      await p.waitForSelector(shot);
      await p.keyboard.press("Space");
      await p.waitForURL("**/#desk/read/" + second.split("/").pop());
      await p.goBack({ waitUntil: "domcontentloaded" });
      await ready();
      assert.equal(await href(), second);
      await p.goto(base + "#sky", { waitUntil: "domcontentloaded" });
      await p.waitForSelector(".st-exhibit[data-instrument=sky] canvas");
      await ready();
      await p.keyboard.press("f");
      await p.waitForSelector(".st-exhibit[data-opening=main]");
      await p.waitForURL("**/#sky/he-thong");
      await p.waitForSelector('.obs-window[open] .observatory[data-mode="3d"]');
      assert.equal(await p.locator(".obs-window canvas").count(), 0);
      await p.keyboard.press("Escape");
      await p.waitForURL("**/#sky");
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "touch through five original posts and leave a close-up before it can redirect the next room",
    async (t) => {
      const p = await b.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: "no-preference",
      });
      t.after(() => p.close());
      p.setDefaultTimeout(15000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route("**/*", (r) =>
        r.request().url().startsWith(base) ? r.continue() : r.abort(),
      );
      await p.goto(base + "#desk", { waitUntil: "domcontentloaded" });
      const ready = () =>
        p.waitForFunction(
          () => document.querySelector(".st-exhibit canvas")?.width > 300,
        );
      await ready();
      const href = () => p.locator(".st-journal-page").getAttribute("href");
      let urls = [];
      for (let i = 0; i < 5; i++) {
        const link = await href();
        urls.push(link);
        await p.locator(".st-leaves button").last().tap();
      }
      assert.equal(new Set(urls).size, 5);
      await p.locator(".st-leaves button").first().tap();
      assert.equal(await href(), urls[4]);
      await p.waitForTimeout(800);
      if (process.env.STATION_SCREENSHOTS)
        await p.screenshot({ path: "door-phone-last-page.png" });
      await p.touchscreen.tap(246, 353);
      await p.waitForSelector(".st-exhibit[data-opening=article]");
      await p.evaluate(() => (location.hash = "lab"));
      await p.waitForSelector(".st-exhibit[data-instrument=lab]");
      await p.waitForTimeout(1200);
      assert.ok(p.url().endsWith("#lab"));
      await p.touchscreen.tap(195, 385);
      await p.waitForSelector(".st-exhibit[data-opening=main]");
      await p.waitForSelector('.lab-window[open] .lab-stage[data-mode="3d"]');
      await p.keyboard.press("Escape");
      await p.waitForSelector(".lab-window", { state: "detached" });
      await p.goBack({ waitUntil: "domcontentloaded" });
      await p.waitForSelector(".st-exhibit[data-instrument=desk]");
      assert.equal(await href(), urls[4]);
      await p.waitForTimeout(800);
      await p.touchscreen.tap(246, 353);
      await p.waitForSelector(".st-exhibit[data-opening=article]");
      await p.waitForURL("**/#desk/read/" + urls[4].split("/").pop());
      await p.goBack({ waitUntil: "domcontentloaded" });
      await ready();
      assert.equal(await href(), urls[4]);
      await p.emulateMedia({ reducedMotion: "reduce" });
      await p.locator(".st-leaves button").first().tap();
      await p.locator(".st-journal-page").tap();
      await p.waitForURL("**/#desk/read/" + urls[3].split("/").pop());
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "reuse the plaza canvas for five lab visits, free every backdrop and support WebGL-free devices",
    async (t) => {
      for (const webgl of [false, true]) {
        const p = await b.newPage({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          reducedMotion: "reduce",
        });
        t.after(() => p.close());
        const errors = [];
        p.on("pageerror", (e) => errors.push(e.message));
        p.setDefaultTimeout(12000);
        await p.route("**/*", (r) =>
          r.request().url().startsWith(base) ? r.continue() : r.abort(),
        );
        await p.addInitScript((webgl) => {
          const get = HTMLCanvasElement.prototype.getContext;
          // Track actual WebGL contexts and unique backing textures in Chrome.
          window.glSurfaces = new Set();
          window.counts = [0, 0];
          HTMLCanvasElement.prototype.getContext = function (name, ...args) {
            if (name.includes("webgl")) {
              if (!webgl) return null;
              window.glSurfaces.add(this);
            }
            return get.call(this, name, ...args);
          };
          const proto = WebGL2RenderingContext.prototype,
            copy = proto.copyTexSubImage2D,
            del = proto.deleteTexture,
            used = new Set();
          proto.copyTexSubImage2D = function (...args) {
            const actual = this.getParameter(this.TEXTURE_BINDING_2D);
            if (actual && this.canvas.closest(".st-exhibit")) {
              window.counts[0]++;
              used.add(actual);
            }
            return copy.apply(this, args);
          };
          proto.deleteTexture = function (tex) {
            if (used.delete(tex)) window.counts[1]++;
            return del.call(this, tex);
          };
        }, webgl);
        await p.goto(base + "#lab", { waitUntil: "domcontentloaded" });
        await p.waitForSelector(".st-actions .st-main");
        if (webgl)
          await p.waitForFunction(
            () => document.querySelector(".st-exhibit canvas")?.width > 300,
          );
        else await p.waitForSelector(".st-art");

        for (let i = 0; i < (webgl ? 5 : 1); i++) {
          await p.keyboard.press("f");
          await p.waitForSelector(
            webgl ? ".lab-stage[data-mode='3d']" : ".lab-stage[data-mode='2d']",
          );
          assert.equal(await p.locator(".st-exhibit[data-opening]").count(), 0);
          await p.getByLabel("Đến đỉnh quỹ đạo").tap();
          assert.ok(
            (await p.locator(".lab-telemetry").textContent()).includes("12,07"),
          );
          if (webgl)
            await p.waitForFunction((n) => window.counts[0] >= n, i + 1);
          if (i === 0 && process.env.STATION_SCREENSHOTS)
            await p.screenshot({
              path: "dock-mobile-" + (webgl ? "3d" : "fallback") + ".png",
            });
          await p.keyboard.press("Escape");
          await p.waitForSelector(".lab-window", { state: "detached" });
          if (webgl)
            await p.waitForFunction((n) => window.counts[1] >= n, i + 1);
        }
        const data = await p.evaluate(() => ({
          size: window.glSurfaces.size,
          copies: window.counts,
        }));

        assert.equal(data.size, webgl ? 1 : 0);
        assert.deepEqual(data.copies, webgl ? [5, 5] : [0, 0]);
        assert.deepEqual(errors, []);
        await p.close();
      }
    },
  );
  await t.test(
    "touch the telescope, cancel, browse topics and return from a post to the same landing",
    async (t) => {
      const p = await b.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        reducedMotion: "no-preference",
      });
      t.after(() => p.close());
      p.setDefaultTimeout(14000);
      const errors = [];
      p.on("pageerror", (e) => {
        errors.push(e.message);
      });
      p.on("console", (m) => {
        if (/GL_INVALID|WebGLProgram|Shader Error/.test(m.text()))
          errors.push(m.text().slice(0, 250));
      });
      await p.route("**/*", (r) =>
        r.request().url().startsWith(base) ? r.continue() : r.abort(),
      );
      const snap = async (n) =>
        process.env.STATION_SCREENSHOTS &&
        p.screenshot({ path: "roomgraph-" + n + ".png" });
      await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
      await p.waitForFunction(
        () => !!document.querySelector(".st-compass span")?.style.transform,
      );
      await p.locator(".st-atlas-key").tap();
      await p
        .locator(".at-pin")
        .filter({ hasText: "Đài quan sát" })
        .first()
        .tap();
      await p.locator(".at-jump").tap();
      const talk = p.locator('.st-interact[aria-label="Đài quan sát"]');
      await talk.waitFor();
      const pose = await p
        .locator(".st-compass span")
        .evaluate((el) => el.style.transform);
      await p.evaluate(
        () => (window.skyHost = document.querySelector(".st-world canvas")),
      );
      await talk.locator("button").first().tap();
      await inside(p, "sky");
      await p.locator(".room-actions button").first().tap();
      await p.waitForURL("**/#sky");
      await p.locator(".st-main").tap();
      await p.waitForSelector(".st-exhibit[data-opening=main]");
      await p.keyboard.press("Escape");
      await p.waitForTimeout(960);
      assert.equal(await p.locator(".obs-window").count(), 0);
      assert.ok(p.url().endsWith("#sky"));
      await p.locator(".st-main").tap();
      const ready = () =>
        p.waitForSelector('.obs-window[open] .observatory[data-mode="3d"]');
      await ready();
      await p.waitForTimeout(490);
      await snap("sky");
      await p.locator(".obs-labels button[data-id=toan]").tap();
      await p.waitForURL("**/#sky/toan");
      await p.waitForTimeout(720);
      await snap("math");
      await p.goBack();
      await p.waitForURL("**/#sky");
      await p.waitForSelector(".obs-window", { state: "detached" });
      assert.ok(
        await p.evaluate(
          () => window.skyHost === document.querySelector(".st-exhibit canvas"),
        ),
      );
      await p.goForward();
      await ready();
      await p.waitForURL("**/#sky/toan");
      await p.locator(".obs-labels button[data-id=he-thong]").tap();
      await p.waitForURL("**/#sky/he-thong");
      await p.locator(".obs-posts a").first().tap();
      await p.waitForURL("**/blog/*");
      await p.goBack({ waitUntil: "domcontentloaded" });
      await ready();
      await p.locator(".obs-close").tap();
      await p.waitForURL("**/#sky");
      await p
        .locator(".st-bottom .st-back")
        .filter({ hasText: "Tiếp tục đi bộ" })
        .tap();
      // Returning from an actual blog URL may have reloaded the whole
      // station. Only a preserved room needs the final walk back outside.
      await p.waitForURL("**/#walk");
      await p.waitForSelector(".st-world .st-interact");
      if (await p.locator(".st-world[data-inside]").count())
        await leaveRoom(p, "sky", true);
      await talk.waitFor();
      assert.equal(
        await p
          .locator(".st-compass span")
          .evaluate((el) => el.style.transform),
        pose,
      );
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
          await p.waitForSelector(
            '.st-world[data-inside="sky"][data-entered="false"]',
          );
          await p.keyboard.press("Space");
        }
        await inside(p, "sky");
        assert.equal(await p.evaluate(() => window.animations), 0);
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
        await leaveRoom(p, "sky", false);
        await p.locator('.st-interact[aria-label="Đài quan sát"]').waitFor();
        await p.keyboard.press("m");
        await p.waitForSelector(".st-atlas[open]");

        await p.close();
      }
      assert.deepEqual(errors, []);
    },
  );
});
