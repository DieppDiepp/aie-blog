const assert = require("node:assert/strict");
module.exports = async function leaf(t, b, base) {
  for (const mobile of [false, true]) {
    const p = await b.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1360, height: 820 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: mobile ? "reduce" : "no-preference",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(10000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (/WebGLProgram|Shader Error|INVALID_OPERATION|THREE\./.test(m.text()))
        errors.push(m.text().slice(-350));
    });
    await p.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await p.addInitScript(() => {
      localStorage.setItem(
        "aie.reading.progress.v1",
        JSON.stringify({
          enabled: true,
          marks: [
            {
              slug: "hoc-docker-qua-du-an-web-that",
              percent: 34,
              block: 1,
              fraction: 0.12,
              fingerprint: 42,
              at: Date.now(),
            },
          ],
        }),
      );
      const gl = WebGL2RenderingContext.prototype;
      const draw = gl.drawElements;
      window.draws = 0;
      gl.drawElements = function (...args) {
        window.draws++;
        return draw.apply(this, args);
      };
    });
    const l = (s) => p.locator(s),
      key = (k) => p.keyboard.press(k),
      hit = (s) => (mobile ? l(s).tap() : l(s).click());
    const pose = () => l(".st-compass span").evaluate((e) => e.style.transform);
    const draws = () => p.evaluate(() => window.draws);
    const shot = async (name) => {
      if (process.env.STATION_SCREENSHOTS)
        await p.screenshot({ path: "leaf-" + name + ".png" });
    };
    await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await p.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
    if (mobile) await hit(".st-atlas-key");
    else await key("m");
    await hit(".at-grove");
    await hit(mobile ? ".at-jump" : ".at-guide");
    const prompt = '.st-interact[aria-label="Cây cổ thụ"]';
    await l(prompt).waitFor();
    await l(".st-guidance").waitFor({ state: "detached" });
    await p.waitForTimeout(450);
    await shot(mobile ? "point-touch" : "point");
    if (!mobile) {
      await key("c");
      await p.waitForFunction(() => !!document.pointerLockElement);
    }
    const open = async () => {
      if (mobile) await hit(prompt + " button:first-of-type");
      else await key("f");
      await l(".st-leaf[open]").waitFor();
      await p.waitForFunction(() => !document.pointerLockElement);
    };
    // Arrival precedes the last automatic camera turn. Wait for the
    // actual compass to settle after pointer lock, including on slow GPUs.
    if (!mobile) {
      await p.evaluate(async () => {
        const start = performance.now();
        let last = "",
          stable = 0,
          draws = window.draws;
        while (performance.now() - start < 8000) {
          await new Promise(requestAnimationFrame);
          if (draws === window.draws) continue;
          draws = window.draws;
          const pose =
            document.querySelector(".st-compass span")?.style.transform;
          stable = pose && pose === last ? stable + 1 : 0;
          if (stable >= 4) return;
          last = pose;
        }
        throw new Error("Grove approach camera did not settle");
      });
    }
    const state = await pose();
    await open();
    const title = () => l(".lf-copy h2").textContent();
    const first = await title();
    assert.match(await l(".lf-options a").getAttribute("href"), /^\/blog\//);
    await p.waitForTimeout(mobile ? 420 : 1800);
    await shot(mobile ? "touch" : "desk");
    const idle = await draws();
    for (const k of ["m", "w", "r", "v", "p"]) await key(k);
    await p.waitForTimeout(400);
    assert.equal(await draws(), idle, "no rendering after the leaf settles");
    assert.equal(await pose(), state);
    assert.equal(await l(".st-atlas,.st-photo,.st-tour").count(), 0);
    const r = await l(".lf-dial").boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await p.mouse.down();
    await p.mouse.move(r.x + r.width * 0.64, r.y + r.height / 2, { steps: 3 });
    await p.mouse.up();
    await p.waitForFunction((n) => window.draws > n, idle);
    await shot(mobile ? "rotate-touch" : "rotate");
    if (mobile) await hit(".lf-pages button:last-child");
    else await key("ArrowRight");
    assert.notEqual(await title(), first);
    if (mobile) {
      for (const [width, height] of [
        [320, 480],
        [480, 320],
        [568, 320],
        [844, 390],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction((w) => innerWidth === w, width);
        await p.waitForTimeout(300);
        await shot("phone-" + width);
        const bad = await l(".st-leaf").evaluate((d) =>
          Array.from(d.querySelectorAll("a,button"))
            .filter((b) => {
              const r = b.getBoundingClientRect();
              return (
                r.left < 0 ||
                r.right > innerWidth + 1 ||
                r.top < 0 ||
                r.bottom > innerHeight + 1 ||
                !b.contains(
                  document.elementFromPoint(
                    r.x + r.width / 2,
                    r.y + r.height / 2,
                  ),
                )
              );
            })
            .map((b) => [
              b.outerHTML.slice(0, 60),
              b.getBoundingClientRect().toJSON(),
            ]),
        );
        assert.deepEqual(bad, [], width + " controls");
      }
      await hit(".lf-close");
    } else await key("Escape");
    await l(".st-leaf").waitFor({ state: "detached" });
    if (!mobile) await p.waitForFunction(() => !!document.pointerLockElement);
    assert.equal(await pose(), state);
    await open();
    assert.equal(await title(), first);
    await key("ArrowLeft");
    assert.equal(await l(".lf-options a").textContent(), "Đọc tiếp");
    assert.equal(
      await l(".lf-options a").getAttribute("href"),
      "/blog/hoc-docker-qua-du-an-web-that#aie-read",
    );
    await key("ArrowRight");
    assert.equal(await title(), first);
    await key("q");
    const chosen = await title();
    assert.notEqual(chosen, first);
    if (mobile) await hit(".lf-send");
    else await key("f");
    await p.waitForURL("**/#machine");
    await l(".st-extraction h2").waitFor();
    assert.equal(await l(".st-extraction h2").textContent(), chosen);
    assert.deepEqual(errors, []);
    await p.close();
  }
};
