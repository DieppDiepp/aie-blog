const assert = require("node:assert/strict");
module.exports = async function checkLab(t, browser, base) {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 800 },
    hasTouch: true,
  });
  t.after(() => p.close());
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.message));
  let losingContext = false;
  p.on("console", (msg) => {
    if (losingContext && msg.text() === "THREE.WebGLRenderer: Context Lost.")
      return;
    if (/GL_INVALID|Shader Error|WebGLProgram|THREE\./.test(msg.text()))
      errors.push(msg.text().slice(0, 260));
  });
  p.setDefaultTimeout(12000);
  await p.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  // Count actual GPU submissions, not React state. A paused lab must go idle.
  await p.addInitScript(() => {
    window.labDraws = 0;
    const proto = WebGL2RenderingContext.prototype;
    window.plateCopies = 0;
    const copy = proto.copyTexSubImage2D;
    proto.copyTexSubImage2D = function (...args) {
      if (this.canvas === window.stationSurface) window.plateCopies++;
      return copy.apply(this, args);
    };
    const draw = proto.drawElements;
    proto.drawElements = function (...args) {
      if (
        this.canvas === window.stationSurface &&
        document.querySelector(".lab-window[open]")
      )
        window.labDraws++;
      return draw.apply(this, args);
    };
  });
  await p.goto(base + "#lab", { waitUntil: "domcontentloaded" });
  const entry = p
    .locator(".st-actions .st-main")
    .filter({ hasText: "Thử Physics QA" });
  await entry.waitFor();
  await p.waitForFunction(
    () => document.querySelector(".st-exhibit canvas")?.width > 300,
  );
  await p.evaluate(
    () =>
      (window.stationSurface = document.querySelector(".st-exhibit canvas")),
  );
  await p.keyboard.press("f");
  const lab = p.locator(".lab-window[open]");
  await lab.waitFor();
  await p.waitForSelector('.lab-stage[data-mode="3d"]');
  const range = lab.getByLabel("Thời điểm", { exact: true });
  const angle = lab.getByLabel("Góc ném", { exact: true });
  const speed = lab.getByLabel("Vận tốc ban đầu", { exact: true });
  const read = () => lab.locator(".lab-telemetry b").allTextContents();
  const results = () => lab.locator(".lab-results b").allTextContents();
  const selected = lab.locator(".lab-stage");
  const running = async (value) => {
    await p.waitForSelector('.lab-player[data-playing="' + value + '"]');
  };
  assert.equal(
    await lab
      .locator(".lab-run")
      .evaluate((el) => document.activeElement === el),
    true,
  );
  assert.deepEqual(await results(), ["61,82 m", "12,07 m", "3,14 s"]);
  await p.keyboard.press("n");
  await lab.getByLabel("Bật âm thanh").waitFor();
  await p.keyboard.press("f");
  await running(true);
  await p.waitForFunction(
    () => +document.querySelector(".lab-player input").value > 10,
  );
  await p.keyboard.press("f");
  await running(false);
  assert.ok(+(await range.inputValue()) > 0);
  await lab.getByLabel("Đến đỉnh quỹ đạo").click();
  assert.equal(await range.inputValue(), "500");
  assert.deepEqual(await read(), ["1,57", "30,91", "12,07"]);
  assert.equal(await lab.locator("canvas").count(), 0);
  assert.ok(
    await p.evaluate(
      () =>
        window.stationSurface === document.querySelector(".st-exhibit canvas"),
    ),
  );
  const rect = await lab.locator(".lab-drag").boundingBox();
  const start = await selected.getAttribute("data-angle");
  await p.mouse.move(rect.x + rect.width * 0.42, rect.y + rect.height * 0.5);
  await p.mouse.down();
  await p.mouse.move(rect.x + rect.width * 0.65, rect.y + rect.height * 0.5, {
    steps: 4,
  });
  await p.mouse.up();
  assert.notEqual(await selected.getAttribute("data-angle"), start);
  await lab.getByLabel("Đặt lại góc nhìn").click();
  assert.equal(await selected.getAttribute("data-angle"), start);
  const [before, after] = await p.evaluate(async () => {
    const next = () => new Promise(requestAnimationFrame);
    await next();
    await next();
    const initial = window.labDraws;
    await next();
    await next();
    await next();
    return [initial, window.labDraws];
  });
  assert.ok(before > 0);
  assert.equal(
    await p.evaluate(() => window.plateCopies),
    1,
    "simulation and drag reuse the same background",
  );
  assert.equal(after, before, "paused lab should not redraw");
  await lab.locator(".lab-pin").click();
  await lab.locator(".lab-pair").click();
  assert.equal(await range.inputValue(), "0");
  assert.equal(await angle.inputValue(), "52");
  assert.deepEqual(await results(), ["61,82 m", "19,78 m", "4,02 s"]);
  await lab.getByLabel("Đến đỉnh quỹ đạo").click();
  if (process.env.STATION_SCREENSHOTS)
    await p.screenshot({ path: "lab-compare.png" });
  await lab.getByText("Xem đồ thị").click();
  assert.equal(
    await lab.locator(".lab-plot path[stroke='#54e1cc']").count(),
    1,
  );
  assert.deepEqual(await read(), ["2,01", "30,91", "19,78"]);
  await range.press("End");
  assert.deepEqual(await read(), ["4,02", "61,82", "0,00"]);
  await lab.getByText("Xem bàn 3D").click();
  await lab.getByLabel("Phát chậm").click();
  await p.keyboard.press("f");
  await running(true);
  await p.evaluate(() => window.dispatchEvent(new Event("blur")));
  await running(false);
  await speed.press("Home");
  await angle.press("Home");
  assert.equal(await range.inputValue(), "0");
  assert.deepEqual(await results(), ["3,49 m", "0,15 m", "0,35 s"]);
  await p.keyboard.press("f");
  await lab.getByText("Ném lại", { exact: false }).waitFor();
  assert.equal(await range.inputValue(), "1000");

  await lab.getByRole("button", { name: "Đặt lại", exact: true }).click();
  assert.equal(
    await lab.locator(".lab-pin").getAttribute("aria-pressed"),
    "false",
  );
  assert.deepEqual(await results(), ["61,82 m", "12,07 m", "3,14 s"]);
  await p.keyboard.press("Escape");
  await lab.waitFor({ state: "detached" });
  assert.ok(p.url().endsWith("#lab"));
  await p.setViewportSize({ width: 390, height: 844 });
  await entry.tap();
  await p.waitForSelector('.lab-stage[data-mode="3d"]');
  await lab.getByLabel("Bật âm thanh").tap();
  assert.equal(
    await p.evaluate(() => localStorage.getItem("aie.muted")),
    "false",
  );
  await lab.getByLabel("Đến đỉnh quỹ đạo").tap();
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [667, 375],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForFunction((width) => innerWidth === width, width);
    const visible = await lab.evaluate((dialog) => {
      const shell = dialog.querySelector(".lab-shell");
      const boxes = [
        ".lab-close",
        ".lab-drag",
        ".lab-run",
        ".lab-player input",
      ].map((s) => dialog.querySelector(s).getBoundingClientRect());
      return (
        shell.scrollWidth <= shell.clientWidth + 1 &&
        document.querySelector(".st-exhibit canvas") ===
          window.stationSurface &&
        ["top", "left", "width", "height"].every(
          (k) =>
            Math.abs(
              boxes[1][k] -
                document.querySelector(".st-lab-view").getBoundingClientRect()[
                  k
                ],
            ) < 1,
        ) &&
        boxes.every(
          (b) =>
            b.top >= 0 &&
            b.bottom <= innerHeight &&
            b.left >= 0 &&
            b.right <= innerWidth,
        ) &&
        boxes[1].bottom <= boxes[3].top + 1
      );
    });
    assert.ok(visible, "player and drag surface must fit at " + width);
  }
  const previous = await read();
  losingContext = true;
  await p.locator(".st-exhibit canvas").evaluate(require("./block-graphics.cjs"));
  await lab.getByText(/Không có WebGL/).waitFor();
  assert.deepEqual(await read(), previous);
  assert.equal(await lab.locator(".lab-plot").count(), 1);
  await lab.getByLabel("Đóng thí nghiệm").tap();
  await lab.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
};
