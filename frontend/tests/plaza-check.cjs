const assert = require("node:assert/strict");

// Start just outside the writing room. Observe the real buffer used by the
// four leaves of each doorway, without exposing the scene to the page.
module.exports = async function plaza(t, browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  t.after(() => page.close());
  page.setDefaultTimeout(14000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (/WebGLProgram|Shader Error|INVALID_OPERATION/.test(msg.text()))
      errors.push(msg.text());
  });
  await page.addInitScript(() => {
    const yaw = Math.atan2(14, 3);
    sessionStorage.setItem(
      "aie.pose",
      JSON.stringify({
        x: -14 + 7.2 * Math.sin(yaw),
        z: 7 + 7.2 * Math.cos(yaw),
        heading: Math.PI + yaw,
        yaw,
      }),
    );
    const gl = WebGL2RenderingContext.prototype;
    const create = gl.bufferData,
      change = gl.bufferSubData;
    window.uploaded = 0;
    window.panels = [];
    // Three pavilions × four panels × 16 matrix elements.
    const capture = (data) => {
      if (
        data instanceof Float32Array &&
        data.length === 192 &&
        data[15] === 1 &&
        data[191] === 1
      )
        window.panels.push(Array.from(data));
    };
    gl.bufferData = function (...args) {
      if (this.canvas.closest?.(".st-world")) {
        window.uploaded += args[1]?.byteLength ?? 0;
        capture(args[1]);
      }
      return create.apply(this, args);
    };
    gl.bufferSubData = function (...args) {
      if (this.canvas.closest?.(".st-world")) capture(args[2]);
      return change.apply(this, args);
    };
  });
  await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () =>
      document.querySelector(".st-compass span")?.style.transform &&
      window.panels.length,
  );
  const uploaded = await page.evaluate(() => window.uploaded);
  assert.ok(
    uploaded > 0 && uploaded < 3700000,
    "plaza geometry upload " + uploaded,
  );
  const entrance = page.locator('.st-interact[aria-label="Phòng tác giả"]');
  assert.equal(await entrance.count(), 0);
  await page.keyboard.down("w");
  await entrance.waitFor();
  await page.keyboard.up("w");
  await page.waitForFunction(() =>
    window.panels.some((data) => {
      // The desk is the second doorway mounted from the zone list.
      const i = 4 * 16 + 12;
      return (
        Math.hypot(data[i] - data[i + 32], data[i + 2] - data[i + 34]) > 2.47
      );
    }),
  );
  if (process.env.STATION_SCREENSHOTS)
    await page.screenshot({ path: "plaza-desk.png" });
  await page.keyboard.down("s");
  await entrance.waitFor({ state: "detached" });
  await page.keyboard.up("s");
  await page.waitForFunction(() => {
    const data = window.panels.at(-1),
      i = 4 * 16 + 12;
    return (
      Math.hypot(data[i] - data[i + 32], data[i + 2] - data[i + 34]) < 0.501
    );
  });
  assert.deepEqual(errors, []);
};
