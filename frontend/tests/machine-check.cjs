const assert = require("node:assert/strict");

module.exports = async function checkMachine(t, browser, base) {
  const p = await browser.newPage({ viewport: { width: 1366, height: 820 } });
  t.after(() => p.close());
  p.setDefaultTimeout(12000);
  const errors = [];
  let skyReady = false;
  p.on("response", (res) => {
    if (res.url().endsWith("/station/cloud-deck.webp") && res.ok())
      skyReady = true;
  });
  p.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      /Shader Error|VALIDATE_STATUS/.test(msg.text())
    )
      errors.push(msg.text());
  });
  p.on("pageerror", (error) => errors.push(error.message));
  await p.addInitScript(() => {
    window.draws = 0;
    window.batches = new Set();
    window.frame = { calls: 0, triangles: 0 };
    const proto = WebGL2RenderingContext.prototype;
    const clear = proto.clear;
    proto.clear = function (mask) {
      if (this.canvas.closest(".st-world") && mask & this.COLOR_BUFFER_BIT)
        window.frame = { calls: 0, triangles: 0 };
      return clear.call(this, mask);
    };
    for (const method of [
      "drawArrays",
      "drawElements",
      "drawArraysInstanced",
      "drawElementsInstanced",
    ]) {
      const draw = proto[method];
      proto[method] = function (...args) {
        if (this.canvas.closest(".st-world")) {
          window.draws++;
          const instanced = method.endsWith("Instanced");
          const copies = instanced ? args.at(-1) : 1;
          if (instanced) window.batches.add(copies);
          window.frame.calls++;
          if (args[0] === this.TRIANGLES)
            window.frame.triangles +=
              (copies * (method.includes("Elements") ? args[1] : args[2])) / 3;
        }
        return draw.apply(this, args);
      };
    }
  });
  const take = async (name) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "archive-" + name + ".png" });
  };
  const slider = p.getByRole("slider", { name: "Tiến trình trích xuất" });
  const action = p.locator(".st-transport");
  const link = p.locator(".st-dock a");
  const waitAction = async (label) =>
    action.filter({ hasText: label }).waitFor();
  async function still() {
    await p.waitForTimeout(170);
    const start = await p.evaluate(() => window.draws);
    assert.ok(start > 0);
    await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => window.draws), start);
  }
  await p.goto(base + "#machine", { waitUntil: "domcontentloaded" });
  await slider.waitFor();
  await p.waitForFunction(() => window.draws > 0);
  await p.keyboard.press("Space");
  await waitAction("Tiếp tục");
  await still();
  await slider.press("Home");
  await p.waitForFunction(
    () =>
      document.querySelector(".st-timeline span").textContent === "Chọn ngăn",
  );
  await take("overview");
  assert.ok(
    await p.evaluate(() => window.batches.has(80)),
    "archive bays should share a draw call",
  );
  const first = await link.getAttribute("href");
  await slider.press("ArrowRight");
  assert.equal(await slider.inputValue(), "10");
  assert.equal(await link.getAttribute("href"), first);
  const bounds = await slider.boundingBox();
  await p.mouse.click(
    bounds.x + bounds.width * 0.57,
    bounds.y + bounds.height / 2,
  );
  await p.getByText("Kéo khay", { exact: true }).waitFor();
  await still();
  await take("slide");
  await action.click();
  await p.locator(".st-menu").click();
  await p.locator(".st-overlay").waitFor();
  const frozen = await slider.inputValue();
  await p.keyboard.press("r");
  await still();
  assert.equal(await slider.inputValue(), frozen);
  await p.keyboard.press("Escape");
  await waitAction("Xem lại");
  await still();
  await take("ready");
  assert.ok(skyReady, "the local cloud deck should load during extraction");
  // Count one fully opened frame, excluding the initial lighting passes.
  const { calls, triangles } = await p.evaluate(() => window.frame);
  assert.ok(calls > 0 && calls <= 116, "archive calls " + calls);
  assert.ok(
    triangles > 0 && triangles <= 170000,
    "archive triangles " + triangles,
  );
  // R must put the current plate back before the next selection is engraved.
  await p.keyboard.press("r");
  await p.getByText("Thu thẻ", { exact: true }).waitFor();
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowLeft");
  const second = await link.getAttribute("href");
  assert.notEqual(second, first);
  await waitAction("Xem lại");
  await take("second");
  await p.keyboard.press("Escape");
  await p.waitForURL("**/#core");
  await p.keyboard.press("f");
  await link.waitFor();
  assert.equal(await link.getAttribute("href"), second);
  await p.keyboard.press("f");
  await p.waitForURL("**" + second);
  assert.deepEqual(errors, []);

  const touch = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  t.after(() => touch.close());
  touch.setDefaultTimeout(12000);
  touch.on("pageerror", (error) => errors.push(error.message));
  await touch.route("**/api/studio/public", (r) => r.fulfill({ json: [] }));
  await touch.goto(base + "#core", { waitUntil: "domcontentloaded" });
  const shelf = touch.locator(".st-articles a");
  await shelf.first().waitFor();
  const hrefs = () =>
    shelf.evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  const articles = await hrefs();
  assert.ok(articles.length >= 5);
  await touch.getByRole("button", { name: /Mở kho 3D/ }).tap();
  const ready = touch.getByRole("button", { name: "Xem lại" });
  await ready.waitFor();
  const touchLink = touch.locator(".st-dock a");
  const next = touch.getByRole("button", { name: "Bài sau" });
  for (const [i, href] of articles.entries()) {
    if (i) await next.tap();
    await ready.waitFor();
    assert.equal(await touchLink.getAttribute("href"), href);
    assert.equal(
      await touch.locator(".st-timeline input").inputValue(),
      "3000",
    );
  }
  await next.tap();
  assert.equal(await touchLink.getAttribute("href"), first);
  await touch.getByRole("button", { name: "Bài trước" }).tap();
  assert.equal(await touchLink.getAttribute("href"), articles.at(-1));
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [568, 320],
  ]) {
    await touch.setViewportSize({ width, height });
    await touch.waitForFunction((w) => window.innerWidth === w, width);
    await touch.waitForTimeout(130);
    const boxes = await touch
      .locator(".st-extraction :is(button,h2,a,input)")
      .evaluateAll((nodes) =>
        nodes.map((n) => {
          const { x, y, right, bottom } = n.getBoundingClientRect();
          return { x, y, right, bottom };
        }),
      );
    for (const rect of boxes)
      assert.ok(
        rect.x >= 0 &&
          rect.y > 40 &&
          rect.right <= width &&
          rect.bottom <= height,
        JSON.stringify({ width, height, rect }),
      );
    if (process.env.STATION_SCREENSHOTS)
      await touch.screenshot({ path: "archive-" + width + ".png" });
  }
  await touch.getByRole("button", { name: "Xem lại" }).tap();
  await touch.getByRole("button", { name: "Tạm dừng" }).tap();
  await touch.getByRole("button", { name: "Tiếp tục" }).waitFor();
  await touch.locator(".st-world canvas").evaluate(require("./block-graphics.cjs"));
  await shelf.first().waitFor();
  assert.deepEqual(await hrefs(), articles);
  assert.deepEqual(errors, []);
};
