const assert = require("node:assert/strict");
module.exports = async (t, b, base) => {
  const p = await b.newPage({
    viewport: { width: 970, height: 720 },
    reducedMotion: "no-preference",
  });
  t.after(() => p.close());
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
  await p.waitForFunction(
    () => document.querySelector(".st-compass span")?.style.transform,
  );
  const k = p.keyboard,
    w = (n) => p.waitForTimeout(n);
  // The compact layout hides the radar while a prompt is visible.
  // Its inline transform remains current even when computed style is none.
  const position = () =>
    p.locator(".st-compass span").evaluate((e) => {
      const a = new DOMMatrix(e.style.transform);
      return [a.m41 / 2, a.m42 / 2];
    });
  // Walker.step consumes at most 100 ms per display frame. A slow
  // software renderer can spend the entire wall-clock delay on one
  // frame. Give braking and the stillness check their full frame time.
  const frameTime = (ms) =>
    p.evaluate((remaining) => {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("no frame progress")), 12000);
        let last;
        function frame(now) {
          if (last !== undefined) remaining -= Math.min(now - last, 100);
          if (remaining <= 0) {
            clearTimeout(timer);
            resolve();
            return;
          }
          last = now;
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
    }, ms);
  const origin = await position();
  const settled = async (tag) => {
    await frameTime(760);
    const a = await position();
    await frameTime(350);
    const b = await position();
    assert.deepEqual(a, b, tag);
    assert.equal(await p.locator(".st-compass polyline[points]").count(), 0);
  };
  const press = async (key, time) => {
    await k.down(key);
    await w(time);
    await k.up(key);
  };
  // Keep the live key strip clear of the action buttons, especially
  // where individual hints disappear on narrower laptop screens.
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1360, 1331, 1161, 986, 851, 970]) {
    await p.setViewportSize({ width, height: 720 });
    await p.waitForFunction((w) => innerWidth === w, width);
    const gap = await p.evaluate(() => {
      const [left, hints, right] = [
        ".wc-actions",
        ".wc-help",
        ".wc-dash-pad",
      ].map((s) => document.querySelector(s).getBoundingClientRect());
      return Math.min(hints.left - left.right, right.left - hints.right);
    });
    assert.ok(gap > 4, "drive hint spacing at " + width + "px: " + gap);
  }
  // One keydown must carry the player from spawn into F range and
  // around the well, even if no keyboard repeat reaches the page.
  await k.down("w");
  await p.locator('.st-interact[aria-label="Giếng tri thức"]').waitFor();
  await p.waitForFunction(() => {
    const pos = new DOMMatrix(
      document.querySelector(".st-compass span").style.transform,
    );
    return pos.m42 <= 10.41 && Math.abs(pos.m41) > 2;
  });
  assert.equal(
    await p.locator(".st-world canvas").getAttribute("data-drive"),
    "w",
  );
  await k.up("w");
  const contact = await position();
  await press("s", 110);
  await settled("reverse off core");
  assert.ok((await position())[1] > contact[1]);
  await k.down("d");
  await w(210);
  await k.down("Alt");
  await k.up("d");
  await k.up("Alt");
  await settled("alt and D");
  await k.down("w");
  await w(150);
  await k.press("Space");
  await k.up("w");
  await settled("jump release");
  await k.down("s");
  await w(200);
  await k.press("m");
  await p.locator(".st-atlas[open]").waitFor();
  await k.up("s");
  const frozen = await position();
  await k.press("Escape");
  await p.locator(".st-atlas").waitFor({ state: "detached" });
  await settled("map stop");
  assert.deepEqual(await position(), frozen);
  await k.press("r");
  // A reset can land between two map paints.
  await p.waitForFunction(([x, z]) => {
    const m = new DOMMatrix(document.querySelector(".st-compass span").style.transform);
    return m.m41 === 2 * x && m.m42 === 2 * z;
  }, origin);
  await p.mouse.down({ button: "right" });
  await k.press("m");
  await p.locator(".st-atlas[open]").waitFor();
  await p.mouse.up({ button: "right" });
  const snapshot = await position();
  await k.press("Escape");
  await p.locator(".st-atlas").waitFor({ state: "detached" });
  await settled("interrupted dash");
  assert.deepEqual(await position(), snapshot);
  for (const dir of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
    await press(dir, 165);
    await settled(dir);
  }
  // The keyboard layout and Num Lock state can change during a stride.
  for (const [code, key, up] of [
    ["Numpad6", "ArrowRight", "6"],
    ["ArrowLeft", "ArrowLeft", "Unidentified"],
  ]) {
    const before = await position();
    await p.evaluate(
      ([code, key]) =>
        window.dispatchEvent(new KeyboardEvent("keydown", { code, key })),
      [code, key],
    );
    await w(230);
    await p.evaluate(
      ([code, key]) =>
        window.dispatchEvent(new KeyboardEvent("keyup", { code, key })),
      [code, up],
    );
    await settled(code);
    assert.notDeepEqual(await position(), before);
  }
  // Unknown codes must neither overwrite a second direction nor trap
  // movement when the physical identifier vanishes on release.
  for (const code of ["KeyD", "Unidentified"]) {
    await p.evaluate((code) => {
      for (const key of ["d", "s"])
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            code: code === "KeyD" && key === "s" ? "KeyS" : code,
            key,
          }),
        );
    }, code);
    await w(180);
    await p.evaluate(() => {
      for (const key of ["s", "d"])
        window.dispatchEvent(
          new KeyboardEvent("keyup", {
            code: key === "s" ? "" : "Unidentified",
            key,
          }),
        );
    });
    await settled("missing code " + code);
  }
  await k.down("d");
  await w(220);
  await k.press("Meta");
  await settled("shortcut swallowing keyup");
  await k.up("d");
  await k.press("r");
  const controls = p.locator(".st-world canvas");
  const driving = (keys) =>
    p.waitForFunction(
      (want) =>
        (document.querySelector(".st-world canvas")?.dataset.drive ?? "") ===
        want,
      keys,
    );
  // Hold the physical key through the interruption. A repeat must not
  // resurrect the stride if a window shortcut consumed the original up.
  for (const [key, stop, held] of [
    ["ArrowRight", "x", "d"],
    ["w", "Alt", "w"],
  ]) {
    await k.down(key);
    await driving(held);
    await k.down(stop);
    await driving("");
    const pos = await position();
    await k.up(stop);
    await k.down(key);
    await frameTime(400);
    assert.deepEqual(await position(), pos, stop);
    assert.equal(await controls.getAttribute("data-drive"), null);
    await k.up(key);
  }
  // A composition or system shortcut can consume keyup entirely. In
  // other cases neither the physical code nor the label survives.
  for (const kind of ["unknown", "compositionstart", "Control"]) {
    await k.down("d");
    await driving("d");
    if (kind === "Control") await k.press("Control");
    else
      await p.evaluate((kind) => {
        window.dispatchEvent(
          kind === "unknown"
            ? new KeyboardEvent("keyup", {
                key: "Unidentified",
                code: "Unidentified",
              })
            : new CompositionEvent("compositionstart"),
        );
      }, kind);
    await p.waitForFunction(
      () => !document.querySelector(".st-world canvas")?.dataset.drive,
      null,
      { timeout: 3000 },
    );
    await frameTime(300);
    const point = await position();
    await k.down("d");
    await frameTime(300);
    assert.deepEqual(await position(), point, kind);
    await k.up("d");
    if (kind === "compositionstart")
      await p.evaluate(() =>
        window.dispatchEvent(new CompositionEvent("compositionend")),
      );
  }
  // A *known* unrelated release must not stop the user.
  await k.down("w");
  await driving("w");
  await p.evaluate(() =>
    window.dispatchEvent(
      new KeyboardEvent("keyup", { code: "F8", key: "Unidentified" }),
    ),
  );
  await w(180);
  assert.equal(await controls.getAttribute("data-drive"), "w");
  await k.up("w");
  await driving("");
  await k.down("s");
  await driving("s");
  await p.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await driving("");
  const cached = await position();
  await k.up("s");
  await frameTime(360);
  assert.deepEqual(await position(), cached);
  assert.deepEqual(errors, []);
  await p.close();
};
