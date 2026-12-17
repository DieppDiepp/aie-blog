const assert = require("node:assert/strict");
module.exports = async function crew(t, browser, base) {
  for (const phone of [false, true]) {
    const page = await browser.newPage({
      viewport: phone
        ? { width: 390, height: 844 }
        : { width: 1360, height: 820 },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: phone ? "reduce" : "no-preference",
    });
    t.after(() => page.close());
    const errors = [];
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (/WebGLProgram|Shader Error|INVALID_OPERATION|THREE\./.test(m.text()))
        errors.push(m.text().slice(-350));
    });
    await page.addInitScript(() => {
      const draw = WebGL2RenderingContext.prototype.drawElements;
      window.stationDraws = 0;
      WebGL2RenderingContext.prototype.drawElements = function (...args) {
        window.stationDraws++;
        return draw.apply(this, args);
      };
    });
    const loc = (s) => page.locator(s);
    const press = (k) => page.keyboard.press(k);
    const snap = async (name) => {
      if (process.env.STATION_SCREENSHOTS)
        await page.screenshot({
          path: "crew-" + (phone ? "phone-" : "desk-") + name + ".png",
        });
    };
    const click = async (item) => (phone ? item.tap() : item.click());
    const talk = loc(".st-talk[open]");
    const read = talk.locator(".ct-read");
    const intro = talk.locator("#ct-line");
    const atlas = loc(".st-atlas[open]");
    const prompt = loc(".st-interact");
    const pose = () =>
      loc(".st-compass span").evaluate((el) => el.style.transform);
    const no = async (element) => element.waitFor({ state: "detached" });
    const map = async () => {
      if (phone) await click(loc(".st-atlas-key"));
      else await press("m");
      await atlas.waitFor();
    };
    const untilHost = async (name) => {
      await no(atlas);
      await no(loc(".st-guidance"));
      await page.locator('.st-interact[aria-label^="' + name + '"]').waitFor();
    };
    const enter = async () => {
      if (phone) await click(prompt.getByText("Trò chuyện"));
      else await press("f");
      await talk.waitFor();
      await page.waitForFunction(() => !document.pointerLockElement);
    };
    const visitorStory = "Dữ liệu từ vườn mây · " + "ghi chép ".repeat(15);
    await page.route("**/api/studio/public", (r) =>
      r.fulfill({
        json: [
          {
            slug: "ignore",
            title: visitorStory,
            id: 618,
            status: "published",
            author: "guest_writer",
            updated: 60,
            minutes: 10,
          },
          {
            title: "Một bài có cùng tiêu đề",
            id: 512,
            status: "published",
            author: "guest_writer",
            updated: 54,
            minutes: 8,
          },
          {
            title: "Không xuất hiện",
            id: 999,
            status: "draft",
            author: "guest_writer",
            updated: 64,
            minutes: 6,
          },
        ],
      }),
    );
    await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => !!document.querySelector(".st-compass span")?.style.transform,
    );
    await snap("spawn");
    if (!phone) {
      const bubble = page.getByRole("button", { name: /Đến gặp Mai/ });
      await bubble.click();
      await untilHost("Mai");
      await snap("approach");
      await press("c");
      await page.waitForFunction(() => !!document.pointerLockElement);
      await page.mouse.wheel(0, 94);
      await prompt
        .locator("button:nth-of-type(2)[aria-pressed=true]")
        .waitFor();
      await press("q");
      await enter();
      await talk.getByText("Thủ thư").waitFor();
      await page.waitForTimeout(310);
      await snap("mai");
      assert.equal(
        await read.getAttribute("href"),
        "/blog/hoc-docker-qua-du-an-web-that",
      );
      const docker = await intro.textContent();
      await press("q");
      assert.equal(
        await read.getAttribute("href"),
        "/blog/domain-dns-tls-cho-nguoi-moi",
      );
      assert.notEqual(await intro.textContent(), docker);
      await press("ArrowUp");
      assert.equal(await intro.textContent(), docker);
      const before = await pose();
      const paints = await page.evaluate(() => window.stationDraws);
      await press("m");
      await press("p");
      await press("r");
      await press("w");
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => window.stationDraws), paints);
      assert.ok(paints > 0);
      assert.equal(await pose(), before);
      assert.equal(await loc(".st-atlas,.st-photo").count(), 0);
      await press("Escape");
      await no(talk);
      await page.waitForFunction(() => !!document.pointerLockElement);
      await press("q");
      await press("f");
      await page.locator('.st-interact[aria-label="Quảng trường"]').waitFor();
      await no(loc(".st-guidance"));
      await press("r");
      await no(prompt);
    }
    await map();
    if (phone) await click(loc(".at-layer"));
    else await press("g");
    await loc(".at-person").first().waitFor();
    assert.equal(await loc(".at-person").count(), 3);
    if (!phone) {
      await press("g");
      await loc(".at-pin:not(.at-person)").first().waitFor();
      await press("g");
      await loc(".at-person").first().waitFor();
      assert.ok(
        await atlas.evaluate((a) => a.contains(document.activeElement)),
      );
    }
    await snap("atlas");
    if (phone) await click(loc(".at-person").filter({ hasText: "An" }));
    else await press("ArrowLeft");
    assert.match(await atlas.locator("h2").textContent(), /^An/);
    if (phone) await click(loc(".at-jump"));
    else await press("f");
    await untilHost("An");
    await enter();
    await page.waitForTimeout(285);
    await snap("an");
    assert.equal(await talk.locator("label").count(), 3);
    assert.equal(
      await talk.locator("label span").nth(1).textContent(),
      visitorStory.trim(),
    );
    if (phone) {
      const oldDraws = await page.evaluate(() => window.stationDraws);
      await page.setViewportSize({ width: 320, height: 480 });
      await page.waitForFunction(() => innerWidth === 320);
      await page.waitForFunction((n) => window.stationDraws > n, oldDraws);
      await snap("an-320");
      assert.ok(
        await talk.evaluate(
          (d) =>
            d.scrollWidth <= d.clientWidth + 1 &&
            d.scrollHeight <= d.clientHeight + 1,
        ),
        "only long suggestions should scroll",
      );
      assert.ok(
        await talk
          .locator(".ct-options")
          .evaluate((e) => e.scrollHeight > e.clientHeight),
      );
      assert.ok(
        await talk.locator("label").evaluateAll((labels) =>
          labels.every((label) => {
            const box = label.getBoundingClientRect();
            const title = label.querySelector("span").getBoundingClientRect();
            return (
              title.top >= box.top &&
              title.bottom <= box.bottom &&
              title.left >= box.left &&
              title.right <= box.right
            );
          }),
        ),
        "long titles must stay inside their own selectable row",
      );
      await click(talk.locator("label").last());
      assert.ok(await talk.locator("label input").last().isChecked());
      assert.equal(await read.getAttribute("href"), "/community/512");
      assert.match(await intro.textContent(), /@guest_writer/);
      await page.setViewportSize({ width: 390, height: 844 });
    }
    assert.match(
      await talk.locator(".ct-picks label").first().textContent(),
      /MinIO/i,
    );
    if (phone) await click(talk.locator(".ct-heading button"));
    else await press("Escape");
    await no(talk);
    await map();
    assert.match(await atlas.locator("h2").textContent(), /^An/);
    await click(loc(".at-person").filter({ hasText: "Khoa" }));
    await click(loc(".at-jump"));
    await untilHost("Khoa");
    await snap("khoa-close");
    await enter();
    assert.equal(await talk.locator("label").count(), 2);
    if (phone) await click(talk.locator("label").last());
    else await press("ArrowDown");
    const title = await talk.locator("label:has(:checked) span").textContent();
    assert.match(title, /Cloudflare Tunnel/i);
    assert.equal(
      await read.getAttribute("href"),
      "/blog/cloudflare-tunnel-gan-domain-cho-vps",
    );
    assert.match(await intro.textContent(), /mở cổng/);
    if (phone) {
      for (const [width, height] of [
        [320, 480],
        [568, 320],
        [844, 390],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction((w) => innerWidth === w, width);
        await page.waitForTimeout(150);
        await snap("khoa-" + width);
        assert.ok(
          await talk.evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
        );
        assert.ok(await talk.locator(".ct-send").isVisible());
        assert.ok(
          await read.evaluate((a) => {
            const b = a.getBoundingClientRect();
            return (
              b.width >= 44 &&
              b.height >= 44 &&
              b.left >= 0 &&
              b.right <= innerWidth &&
              b.bottom <= innerHeight &&
              a.scrollWidth <= a.clientWidth + 1
            );
          }),
          "direct reading stays reachable at width " + width,
        );
      }
      await click(talk.locator(".ct-send"));
    } else {
      await snap("khoa");
      await press("f");
    }
    await page.waitForURL("**/#machine");
    await loc(".st-extraction h2").waitFor();
    assert.equal(await loc(".st-extraction h2").textContent(), title);
    await press("Escape");
    await page.waitForURL("**/#core");
    await press("Escape");
    await page.waitForURL("**/#walk");
    await untilHost("Khoa");
    await enter();
    assert.equal(
      await read.getAttribute("href"),
      "/blog/deploy-website-len-vps-github-actions",
    );
    if (phone) await read.tap();
    else {
      await read.focus();
      await press("Enter");
    }
    await page.waitForURL(
      (url) => url.pathname === "/blog/deploy-website-len-vps-github-actions",
      { waitUntil: "domcontentloaded" },
    );
    await page
      .getByRole("heading", { level: 1, name: /GitHub Actions/ })
      .first()
      .waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  }
};
