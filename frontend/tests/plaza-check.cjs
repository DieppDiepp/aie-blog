const assert = require("node:assert/strict");

module.exports = async function plaza(t, browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "no-preference",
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
    // Keep the original plaza camera for a comparable cold upload. The
    // author room is now a bridge and an island away from this viewpoint.
    const desk = sessionStorage.getItem("test.deskApproach");
    const yaw = desk ? Math.atan2(53, -36) : Math.atan2(14, 3);
    sessionStorage.setItem(
      "aie.pose",
      JSON.stringify({
        x: desk ? -53 + 11.65 * Math.sin(yaw) : -14 + 7.2 * Math.sin(yaw),
        z: desk ? 36 + 11.65 * Math.cos(yaw) : 7 + 7.2 * Math.cos(yaw),
        heading: Math.PI + yaw,
        yaw,
      }),
    );
    const gl = WebGL2RenderingContext.prototype;
    const create = gl.bufferData,
      change = gl.bufferSubData;
    // Follow the actual room program through the window and into the
    // studio. Counting only material objects misses shader variants.
    if (desk) {
      const source = gl.shaderSource, locate = gl.getUniformLocation, set = gl.uniform1f;
      const slots = new WeakSet();
      const usage = window.studio = { fragments: 0, paint: false, lift: false };
      gl.shaderSource = function (shader, code) {
        if (code.includes("uniform float lecternLift;")) usage.fragments++;
        return source.apply(this, arguments);
      };
      gl.getUniformLocation = function (program, name) {
        const loc = locate.apply(this, arguments);
        if (loc && name === "lecternLift") slots.add(loc);
        return loc;
      };
      gl.uniform1f = function (loc, value) {
        if (slots.has(loc)) {
          if (value < 0) usage.paint = true;
          else usage.lift = true;
        }
        return set.apply(this, arguments);
      };
    }
    window.uploaded = 0;
    window.gaps = [];
    // Three galleries × four sliding leaves. Culling can move the desk
    // to a different slot, so identify it by the centre of the inner pair.
    const capture = (data, start = 0, count = 0) => {
      if (!(data instanceof Float32Array) || data.length !== 192) return;
      const end = count ? start + count : data.length;
      for (let i = start; i + 64 <= end; i += 64) {
        const x = (data[i + 12] + data[i + 44]) / 2;
        const z = (data[i + 14] + data[i + 46]) / 2;
        if (x < -40 && z > 25 && data[i + 15] === 1 && data[i + 47] === 1)
          window.gaps.push(
            Math.hypot(data[i + 12] - data[i + 44], data[i + 14] - data[i + 46]),
          );
      }
    };
    gl.bufferData = function (...args) {
      const surface = this.canvas.closest?.(".st-world");
      if (surface) {
        // Freeze the counter at the first canvas paint. A faster runner
        // may stream another island before the test process reads it.
        if (!surface.hasAttribute("data-painted"))
          window.uploaded += typeof args[1] === "number" ? args[1] : args[1].byteLength;
        capture(args[1]);
      }
      return create.apply(this, args);
    };
    gl.bufferSubData = function (...args) {
      if (this.canvas.closest?.(".st-world"))
        capture(args[2], args[3], args[4]);
      return change.apply(this, args);
    };
  });
  await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () =>
      document.querySelector(".st-world[data-painted]") &&
      document.querySelector(".st-compass span")?.style.transform &&
      window.gaps.length,
  );
  const uploaded = await page.evaluate(() => window.uploaded);
  assert.ok(
    uploaded > 0 && uploaded < 3700000,
    "plaza geometry upload " + uploaded,
  );

  // Start the second visit just outside interaction range. F drives
  // the opening as the camera follows the traveller through the door.
  await page.evaluate(() => sessionStorage.setItem("test.deskApproach", "1"));
  await page.setViewportSize({ width: 880, height: 530 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".st-world[data-painted] > canvas").waitFor();
  const entrance = page.locator('.st-interact[aria-label="Phòng tác giả"]');
  assert.equal(await entrance.count(), 0);
  await page.keyboard.down("w");
  await entrance.waitFor();
  await page.keyboard.up("w");
  const closed = await page.evaluate(() => window.gaps.at(-1));
  assert.ok(Math.abs(closed - 0.5 * 2.05) < 0.001);
  await page.keyboard.press("f");
  const inside = page.locator(
    '.st-world[data-inside="desk"][data-entered="true"]',
  );
  await inside.waitFor({ timeout: 45000 });
  assert.deepEqual(await page.evaluate(() => window.studio), {
    fragments: 1, paint: true, lift: true,
  });
  const opening = await page.evaluate(() => window.gaps.slice());
  assert.ok(opening.some((d) => d > closed + 0.1 && d < 4.98));
  assert.ok(Math.abs(opening.at(-1) - 2.48 * 2.05) < 0.001);
  if (process.env.STATION_SCREENSHOTS)
    await page.screenshot({ path: "plaza-desk.png" });
  await page.keyboard.press("Escape");
  await page.locator('.st-world[data-inside="desk"]').waitFor({
    state: "detached",
    timeout: 45000,
  });
  await page.waitForFunction(
    (gap) => Math.abs(window.gaps.at(-1) - gap) < 0.001,
    closed,
  );
  await entrance.waitFor();
  await page.keyboard.down("s");
  await entrance.waitFor({ state: "detached" });
  await page.keyboard.up("s");
  assert.deepEqual(errors, []);
};
