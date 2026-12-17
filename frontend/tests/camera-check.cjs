const assert = require("node:assert/strict");

module.exports = async function cameraCheck(t, browser, base) {
  const errors = [];
  const take = async (p, name) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "camera-" + name + ".png" });
  };
  async function open(mobile = false) {
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1360, height: 820 },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: "reduce",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(14000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (
        /WebGLProgram|Shader Error|INVALID_OPERATION|INVALID_VALUE/.test(
          m.text(),
        )
      )
        errors.push(m.text());
    });
    await p.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await p.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const call = gl.drawElements;
      window.frames = 0;
      window.handles = 0;
      gl.drawElements = function (...args) {
        if (this.canvas.closest?.(".st-world")) window.frames++;
        return call.apply(this, args);
      };
      const create = URL.createObjectURL,
        revoke = URL.revokeObjectURL;
      URL.createObjectURL = function (blob) {
        if (blob.type === "image/png") window.handles++;
        return create.call(this, blob);
      };
      URL.revokeObjectURL = function (url) {
        window.handles--;
        return revoke.call(this, url);
      };
    });
    await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await p.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
    await p.evaluate(
      () => (window.mainCanvas = document.querySelector(".st-world canvas")),
    );
    return p;
  }
  const p = await open();
  const panel = p.locator(".st-photo[open]");
  const avatar = p.getByRole("button", { name: "Hiện nhân vật" });
  await p.keyboard.press("c");
  await p.waitForFunction(() => !!document.pointerLockElement);
  await p.keyboard.press("p");
  await panel.waitFor();
  await p.waitForFunction(() => !document.pointerLockElement);
  await p.locator(".st-radar").waitFor({ state: "hidden", timeout: 3500 });
  await take(p, "open");
  const start = await p.evaluate(() => window.frames);
  await p.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
      ),
  );
  assert.equal(
    await p.evaluate(() => window.frames),
    start,
    "idle composition should not draw",
  );
  await p.keyboard.press("m");
  await p.keyboard.press("w");
  assert.equal(await p.locator(".st-atlas").count(), 0);
  await p.locator(".ph-screen").click();
  await p.locator(".ph-foot").waitFor({ state: "hidden" });
  await p.locator(".ph-screen").click();
  await p.locator(".ph-foot").waitFor();
  await p.keyboard.press("t");
  await p.locator(".ph-light").filter({ hasText: "Hoàng hôn" }).waitFor();
  await p.getByRole("button", { name: "Lưới căn ảnh" }).click();
  await p.mouse.move(700, 370);
  await p.mouse.down();
  await p.mouse.move(595, 431, { steps: 4 });
  await p.mouse.up();
  await p.mouse.wheel(0, 130);
  await p.waitForFunction(
    () => document.querySelector(".ph-zoom output")?.textContent !== "100%",
  );
  await avatar.click();
  assert.equal(await avatar.getAttribute("aria-pressed"), "false");
  await take(p, "framed");
  const landscapeZoom = await p.locator(".ph-zoom output").textContent();
  await p.keyboard.press("g");
  const depth = p.getByRole("slider", { name: "Độ sâu máy ảnh" });
  await depth.waitFor();
  assert.equal(await avatar.count(), 0);
  await depth.focus();
  await p.keyboard.press("End");
  assert.equal(await depth.inputValue(), "100");
  await p.keyboard.press("ArrowLeft");
  assert.equal(await depth.inputValue(), "99");
  await p.keyboard.press("h");
  await depth.waitFor({ state: "hidden" });
  await p.keyboard.press("f");
  await p.locator(".ph-review img").waitFor();
  assert.equal(
    await p.locator(".ph-review a").getAttribute("download"),
    "AIE-well-dusk.png",
  );
  await p.keyboard.press("Escape");
  await depth.waitFor();
  await take(p, "shaft");
  assert.equal(await depth.inputValue(), "99");
  await p.keyboard.press("v");
  await depth.waitFor({ state: "detached" });
  await p.keyboard.press("g");
  assert.equal(await depth.inputValue(), "99");
  await p.getByRole("button", { name: "Đặt lại góc chụp" }).click();
  assert.equal(await depth.inputValue(), "0");
  await p.keyboard.press("g");
  assert.equal(await avatar.getAttribute("aria-pressed"), "false");
  assert.equal(await p.locator(".ph-zoom output").textContent(), landscapeZoom);
  await p.keyboard.press("f");
  const preview = p.locator(".ph-review img");
  await preview.waitFor();
  const details = await preview.evaluate(async (img) => {
    await img.decode();
    const r = await fetch(img.src);
    const canvas = document.querySelector(".st-world canvas");
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      expected: [canvas.width, canvas.height],
      type: r.headers.get("content-type"),
      bytes: (await r.blob()).size,
    };
  });
  assert.deepEqual([details.width, details.height], details.expected);
  assert.equal(details.type, "image/png");
  assert.ok(details.bytes > 25000);
  assert.equal(
    await p.locator(".ph-review a").getAttribute("download"),
    "AIE-dusk.png",
  );
  await take(p, "preview");
  await p.keyboard.press("Escape");
  await preview.waitFor({ state: "detached" });
  await p.waitForFunction(() => window.handles === 0);
  await p.getByRole("button", { name: "Đặt lại góc chụp" }).click();
  assert.equal(await p.locator(".ph-zoom output").textContent(), "100%");
  await p.keyboard.press("p");
  await panel.waitFor({ state: "detached" });
  await p.waitForFunction(() => !!document.pointerLockElement);
  assert.ok(
    await p.evaluate(
      () => window.mainCanvas === document.querySelector(".st-world canvas"),
    ),
  );
  await p.keyboard.press("m");
  await p.locator(".st-atlas").waitFor();
  await p.keyboard.press("p");
  assert.equal(await panel.count(), 0);
  await p.keyboard.press("Escape");
  await p.locator(".st-atlas").waitFor({ state: "hidden" });
  await p.waitForFunction(() => !!document.pointerLockElement);
  await p.keyboard.press("p");
  await panel.waitFor();
  await p.waitForFunction(() => !document.pointerLockElement);
  await p.evaluate(() => window.dispatchEvent(new Event("blur")));
  await p.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  await p.waitForFunction(
    () => document.querySelector(".st-world").dataset.look === "free",
  );
  assert.equal(await p.evaluate(() => !!document.pointerLockElement), false);
  // Composing a photograph freezes navigation, even if changing the sky
  // schedules another WebGL frame. Closing should resume the same trip.
  await p.keyboard.press("m");
  await p.locator(".at-pin").filter({ hasText: "Đài quan sát" }).click();
  await p.keyboard.press("f");
  await p.locator(".st-guidance").waitFor();
  await p.keyboard.press("p");
  await panel.waitFor();
  const track = () => p.locator(".st-compass polyline").getAttribute("points");
  const path = await track();
  assert.ok(path);
  await p.keyboard.press("h");
  await p.keyboard.press("t");
  await p.keyboard.press("f");
  await preview.waitFor();
  assert.equal(await track(), path);
  await p.keyboard.press("p");
  await panel.waitFor({ state: "detached" });
  await p.waitForFunction(
    (path) =>
      document.querySelector(".st-compass polyline")?.getAttribute("points") !==
      path,
    path,
  );
  await p.locator('.st-interact[aria-label="Đài quan sát"]').waitFor();
  await p.locator(".st-guidance").waitFor({ state: "detached" });
  await p.waitForFunction(() => window.handles === 0);
  await p.close();

  const phone = await open(true);
  const key = phone.getByRole("button", { name: "Máy ảnh", exact: true });
  await key.tap();
  const screen = phone.locator(".ph-screen");
  await screen.waitFor();
  // Wait for the modal styles as well as the markup. The header and
  // viewfinder both expose an independent lighting control.
  await phone.locator(".st-top").waitFor({ state: "hidden" });
  await phone.getByRole("button", { name: /Đổi ánh sáng/ }).tap();
  await phone.getByRole("button", { name: /Đổi ánh sáng/ }).tap();
  await phone.getByRole("button", { name: "Phóng to cảnh" }).tap();
  assert.equal(await phone.locator(".ph-zoom output").textContent(), "115%");
  for (const [width, height] of [
    [320, 480],
    [375, 667],
    [844, 390],
    [568, 320],
    [390, 844],
  ]) {
    await phone.setViewportSize({ width, height });
    await phone.waitForFunction((w) => innerWidth === w, width);
    await phone.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
    const blocked = await phone
      .locator(".st-photo button")
      .evaluateAll((nodes) =>
        nodes
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.left < 0 ||
              r.right > innerWidth + 0.01 ||
              r.top < 0 ||
              r.bottom > innerHeight + 0.01 ||
              !b.contains(
                document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ),
              )
            );
          })
          .map((b) => b.getAttribute("aria-label")),
      );
    assert.deepEqual(blocked, [], width + "px " + blocked);
    if (width === 320 || width === 390 || width === 568)
      await take(phone, "phone-" + width);
  }
  const well = phone.getByRole("button", { name: "Giếng lõi" });
  await well.tap();
  const trackDepth = phone.getByRole("slider", { name: "Độ sâu máy ảnh" });
  await trackDepth.tap();
  assert.ok(Number(await trackDepth.inputValue()) > 40);
  await take(phone, "well");
  await well.tap();
  assert.equal(await phone.locator(".ph-zoom output").textContent(), "115%");
  const portrait = phone.getByRole("button", { name: "Chân dung" });
  await portrait.tap();
  assert.equal(await phone.locator(".ph-zoom output").textContent(), "100%");
  await take(phone, "portrait");
  await phone.getByRole("button", { name: "Đổi biểu cảm · Tự nhiên" }).tap();
  await phone
    .getByRole("button", { name: "Đổi biểu cảm · Nháy mắt" })
    .waitFor();
  await portrait.tap();
  assert.equal(await phone.locator(".ph-zoom output").textContent(), "115%");
  await phone.getByRole("button", { name: "Chụp ảnh" }).tap();
  await phone.locator(".ph-review img").waitFor();
  await take(phone, "phone-preview");
  await phone.getByRole("button", { name: "Trở về" }).tap();
  await key.waitFor();
  await phone.waitForFunction(() => window.handles === 0);
  assert.ok(
    await phone.evaluate(
      () =>
        !document.pointerLockElement &&
        window.mainCanvas === document.querySelector(".st-world canvas"),
    ),
  );
  assert.deepEqual(errors, []);
};
