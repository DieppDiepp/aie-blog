const assert = require("node:assert/strict");
module.exports = async function checkTour(t, browser, base) {
  const errors = [];
  const labels = [
    "Lõi tri thức",
    "Phòng tác giả",
    "Quảng trường",
    "Đài quan sát",
    "Phòng thí nghiệm",
  ];
  const ids = ["core", "desk", "plaza", "sky", "lab"];
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1360, height: 820 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: mobile ? "reduce" : "no-preference",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(11500);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (
        /WebGLProgram|Shader Error|INVALID_OPERATION|INVALID_VALUE/.test(
          m.text(),
        )
      )
        errors.push(m.text().slice(-300));
    });
    await p.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await p.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const draw = gl.drawElements;
      window.draws = 0;
      gl.drawElements = function (...args) {
        if (this.canvas.closest?.(".st-world")) window.draws++;
        return draw.apply(this, args);
      };
    });
    const l = (s) => p.locator(s);
    const tap = async (s) => (mobile ? l(s).tap() : l(s).click());
    const snap = async (name) => {
      if (process.env.STATION_SCREENSHOTS) {
        await p.evaluate(
          () =>
            new Promise((done) =>
              requestAnimationFrame(() => requestAnimationFrame(done)),
            ),
        );
        await p.screenshot({
          path: "rail-" + (mobile ? "touch-" : "desktop-") + name + ".png",
        });
      }
    };
    const panel = l(".st-tour[open]");
    const press = (key) => p.keyboard.press(key);
    const selected = (id) =>
      l('.tour-stop[data-id="' + id + '"][aria-pressed=true]').waitFor();
    async function fits() {
      const bad = await panel.evaluate((el) => {
        const controls = Array.from(el.querySelectorAll("button"));
        return controls
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.left < 0 ||
              r.right > innerWidth + 0.5 ||
              r.top < 0 ||
              r.bottom > innerHeight + 0.5 ||
              !b.contains(
                document.elementFromPoint(
                  r.x + r.width / 2,
                  r.y + r.height / 2,
                ),
              )
            );
          })
          .map((b) => b.className);
      });
      assert.deepEqual(bad, []);
    }
    const first = async () =>
      p.waitForFunction(
        () => !!document.querySelector(".st-compass span")?.style.transform,
      );
    await p.goto(base + (mobile ? "" : "#walk"), {
      waitUntil: "domcontentloaded",
    });
    if (!mobile) {
      await first();
      await p.evaluate(() => {
        window.surface = document.querySelector(".st-world canvas");
      });
      await press("m");
    } else {
      await tap(".ov-chart");
    }
    await l(".st-atlas[open]").waitFor();
    await tap('.at-pin[aria-label="Đài quan sát"]');
    await snap("atlas");
    if (mobile) await tap(".at-ride");
    else await press("v");
    await panel.waitFor();
    await selected("sky");
    await p.waitForFunction(() => window.draws > 0);
    assert.equal(await l(".st-atlas").count(), 0);
    assert.equal(
      await l(".tour-play").getAttribute("aria-pressed"),
      String(!mobile),
    );
    if (mobile)
      await p.evaluate(() => {
        window.surface = document.querySelector(".st-world canvas");
      });
    else await press("Space");
    await l(".tour-play[aria-pressed=false]").waitFor();
    await fits();
    await snap("sky");
    await p.waitForTimeout(170);
    const still = await p.evaluate(() => window.draws);
    await p.waitForTimeout(210);
    assert.equal(
      await p.evaluate(() => window.draws),
      still,
      "a paused tour should cost no frames",
    );
    await press("m");
    await press("p");
    await press("w");
    await press("r");
    assert.equal(await l(".st-atlas,.st-photo").count(), 0);
    await press("ArrowRight");
    await selected("lab");
    await press("ArrowRight");
    await selected("core");
    await press("ArrowLeft");
    await selected("lab");
    for (let j = 0; j < ids.length; j++) {
      const prev = await p.evaluate(() => window.draws);
      await tap('.tour-stop[data-id="' + ids[j] + '"]');
      await selected(ids[j]);
      await p.waitForFunction((n) => window.draws > n, prev);
      assert.ok(
        (await l(".tour-land").getAttribute("aria-label")).includes(labels[j]),
      );
      await snap(ids[j]);
    }
    if (mobile) {
      for (const [width, height] of [
        [320, 480],
        [568, 320],
        [844, 390],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(
          ([w, h]) => innerWidth === w && innerHeight === h,
          [width, height],
        );
        await fits();
        await snap("size-" + width);
      }
    }
    const before = await p.evaluate(() => window.draws);
    if (mobile) await tap(".tour-light");
    else await press("t");
    await p.waitForFunction((n) => window.draws > n, before);
    await p.waitForFunction(
      () => localStorage.getItem("aie.plaza.light.v1") === "dusk",
    );
    if (!mobile) await p.waitForTimeout(1700);
    await snap("dusk");
    await tap(".tour-light");
    await p.waitForFunction(
      () => localStorage.getItem("aie.plaza.light.v1") === "night",
    );
    if (!mobile) await p.waitForTimeout(1500);
    await tap(".tour-stop[data-id=core]");
    await snap("night");
    await tap(".tour-play");
    await l(".tour-play[aria-pressed=true]").waitFor();
    const progress = () =>
      l(".tour-play circle").last().getAttribute("stroke-dashoffset");
    const at = await progress();
    await p.waitForFunction(
      (x) =>
        Array.from(document.querySelectorAll(".tour-play circle"))
          .at(-1)
          .getAttribute("stroke-dashoffset") !== x,
      at,
    );
    await tap(".tour-play");
    await tap(".tour-stop[data-id=desk]");
    if (mobile) await tap(".tour-land");
    else await press("f");
    await panel.waitFor({ state: "detached" });
    await first();
    await l('.st-interact[aria-label="Phòng tác giả"]').waitFor();
    const pose = await l(".st-compass span").evaluate((m) => m.style.transform);
    await snap("land");
    if (mobile) {
      await tap(".st-atlas-key");
      await tap(".at-ride");
    } else await press("v");
    await selected("desk");
    await tap(".tour-stop[data-id=sky]");
    if (mobile) await tap(".tour-close");
    else await press("Escape");
    await panel.waitFor({ state: "detached" });
    await l('.st-interact[aria-label="Phòng tác giả"]').waitFor();
    assert.equal(
      await l(".st-compass span").evaluate((m) => m.style.transform),
      pose,
    );
    assert.ok(
      await p.evaluate(
        () => window.surface === document.querySelector(".st-world canvas"),
      ),
    );
    if (!mobile) {
      await press("f");
      await p.waitForSelector(
        '.st-world[data-inside="desk"][data-entered="true"]',
      );
      await press("f");
      await p.waitForURL("**/#desk");
    }
    await p.close();
  }
  assert.deepEqual(errors, []);
};
