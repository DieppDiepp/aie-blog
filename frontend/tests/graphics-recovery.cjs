const assert = require("node:assert/strict");
module.exports = async function checkRecovery(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 720, height: 480 },
    reducedMotion: "reduce",
  });
  try {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (
        (msg.type() === "error" || msg.type() === "warning") &&
        /WebGLProgram|program not valid|Shader Error|invalid mailbox|WebGL: INVALID_(VALUE|OPERATION)|not a shared image/i.test(
          msg.text(),
        )
      )
        errors.push(msg.text());
    });
    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, "requestPointerLock", {
        value: undefined,
      });
      const get = HTMLCanvasElement.prototype.getContext;
      window.requests = [];
      window.block = true;
      HTMLCanvasElement.prototype.getContext = function (name, opts) {
        if (name === "webgl2" && this.closest(".st-world") && opts) {
          window.requests.push([opts.powerPreference, opts.antialias]);
          if (window.block || opts.powerPreference === "high-performance")
            return null;
        }
        return get.apply(this, arguments);
      };
    });
    await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    const retry = page.getByRole("button", { name: "Thử lại 3D" });
    await retry.waitFor({ timeout: 14000 });
    assert.match(
      await page.locator(".ov-intro [role=status]").innerText(),
      /WebGL 2/,
    );
    assert.deepEqual(await page.evaluate(() => window.requests.slice(0, 2)), [
      ["high-performance", true],
      ["default", false],
    ]);
    await page.evaluate(() => (window.block = false));
    const resume = async () => {
      await retry.evaluate((button) => button.click());
      await page.waitForFunction(
        () => !!document.querySelector(".st-compass span")?.style.transform,
        null,
        { timeout: 35000 },
      );
      assert.equal(new URL(page.url()).hash, "#walk");
      assert.equal(await page.locator(".st-world > canvas").count(), 1);
    };
    await resume();
    await page.evaluate(() =>
      document
        .querySelector(".st-world > canvas")
        .dispatchEvent(new Event("webglcontextlost")),
    );
    await retry.waitFor();
    assert.match(
      await page.locator(".ov-intro [role=status]").innerText(),
      /ngắt phiên/,
    );
    assert.equal(await page.locator('.ov-intro a[href="/blog"]').count(), 1);
    await resume();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
};
