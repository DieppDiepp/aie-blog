const assert = require("node:assert/strict");

module.exports = async function lensCheck(t, browser, base) {
  const errors = [];
  const shot = async (p, name) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "orbit-" + name + ".png" });
  };
  async function open(mobile) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 },
      reducedMotion: "reduce",
      isMobile: mobile,
      hasTouch: mobile,
    });
    t.after(() => page.close());
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (
        msg.type() === "error" &&
        /WebGLProgram|Shader Error|INVALID_OPERATION/i.test(msg.text())
      )
        errors.push(msg.text());
    });
    page.setDefaultTimeout(12000);
    await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
    return page;
  }
  const p = await open(false);
  const core = p.locator(".st-marker").filter({ hasText: "Giếng tri thức" });
  const zoom = p.locator(".wc-lens");
  await core.waitFor();
  const original = await core.boundingBox();
  await shot(p, "start");
  await p.mouse.move(720, 560);
  await p.mouse.wheel(0, -280);
  await p.waitForFunction(
    () => document.querySelector(".wc-lens").value === "146%",
  );
  await p.waitForFunction(
    (y) =>
      Math.abs(
        document.querySelector(".st-marker").getBoundingClientRect().top - y,
      ) > 5,
    original.y,
  );
  await shot(p, "close");
  await p.keyboard.press("r");
  await zoom.waitFor({ state: "hidden" });
  await p.waitForFunction(
    (y) =>
      Math.abs(
        document.querySelector(".st-marker").getBoundingClientRect().top - y,
      ) < 1,
    original.y,
  );
  await p.keyboard.down("Alt");
  await p.mouse.wheel(0, 280);
  await p.keyboard.up("Alt");
  await p.waitForTimeout(100);
  assert.equal(await zoom.isVisible(), false);
  await p.keyboard.press("-");
  await zoom.waitFor();
  assert.equal(await zoom.innerText(), "87%");
  await p.keyboard.press("r");
  await p.locator(".st-dash").click();
  await p.waitForSelector(".st-interact");
  await p.mouse.move(600, 480);
  await p.mouse.wheel(0, 110);
  await p.waitForSelector(
    ".st-interact button:nth-of-type(2)[aria-pressed=true]",
  );
  assert.equal(await zoom.isVisible(), false);
  await p.keyboard.press("r");
  await p.locator(".st-interact").waitFor({ state: "detached" });
  await p.close();

  const phone = await open(true);
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
  ]) {
    await phone.setViewportSize({ width, height });
    await phone.waitForFunction(
      ([w, h]) => innerWidth === w && innerHeight === h,
      [width, height],
    );
    await phone
      .locator(".st-marker")
      .filter({ hasText: "Giếng tri thức" })
      .waitFor();
    // The viewport updates before ResizeObserver and the next projected
    // frame. A visible label may still be from the preceding orientation.
    await phone.waitForFunction(
      ([width, height]) => {
        const marker = document
          .querySelector(".st-marker")
          .getBoundingClientRect();
        const canvas = document.querySelector(".st-world canvas");
        return (
          canvas.clientWidth === width &&
          canvas.clientHeight === height &&
          canvas.width === width &&
          canvas.height === height &&
          Math.abs(marker.left + marker.width / 2 - width / 2) < 1.5
        );
      },
      [width, height],
    );
    await phone.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const top = await phone.locator(".st-top").boundingBox();
    const radar = await phone.locator(".st-radar").boundingBox();
    const marker = await phone.locator(".st-marker").first().boundingBox();
    assert.ok(
      top.y + top.height <= radar.y,
      "radar should be below the header",
    );
    assert.ok(
      marker.x + marker.width <= radar.x || marker.y >= radar.y + radar.height,
      "core marker hidden behind radar",
    );
    assert.ok(
      marker.y + marker.height < height * 0.45,
      "core marker obscures player " +
        JSON.stringify({ marker, width, height }),
    );
  }
  const session = await phone.context().newCDPSession(phone);
  const touches = (type, ...points) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y, id]) => ({ x, y, id })),
    });
  const compass = phone.locator(".st-compass span");
  const pose = () => compass.evaluate((el) => el.style.transform);
  const initial = await pose();
  await shot(phone, "phone");
  await touches("touchStart", [126, 472, 1], [264, 472, 2]);
  await touches("touchMove", [71, 472, 1], [319, 472, 2]);
  await touches("touchEnd");
  await phone.waitForFunction(
    () => document.querySelector(".wc-lens").value === "146%",
  );
  await shot(phone, "pinch");
  await phone.waitForTimeout(220);
  assert.equal(await pose(), initial);
  assert.equal(await phone.locator(".st-compass polyline[points]").count(), 0);
  // Pan with the right thumb while the left one controls the stick.
  const stick = await phone.locator(".st-stick").boundingBox();
  const x = Math.round(stick.x + stick.width / 2),
    y = Math.round(stick.y + stick.height / 2);
  await touches("touchStart", [x, y, 1]);
  await touches("touchMove", [x, y - 30, 1]);
  await touches("touchStart", [x, y - 30, 1], [268, 410, 2]);
  await touches("touchMove", [x, y - 30, 1], [208, 425, 2]);
  await phone.waitForFunction((initial) => {
    const next = document.querySelector(".st-compass span").style.transform;
    return (
      next.split("rotate")[0] !== initial.split("rotate")[0] &&
      !next.endsWith("rotate(0rad)")
    );
  }, initial);
  await touches("touchEnd");
  await phone.waitForFunction(
    () => !document.querySelector(".st-stick").style.getPropertyValue("--dz"),
  );
  await phone.keyboard.press("r");
  await phone.waitForFunction(
    (initial) =>
      document.querySelector(".st-compass span").style.transform === initial,
    initial,
  );
  await touches("touchStart", [150, 620, 1]);
  await touches("touchEnd");
  await phone.waitForFunction(
    (initial) =>
      document.querySelector(".st-compass span").style.transform !== initial,
    initial,
  );
  await session.detach();
  assert.deepEqual(errors, []);
};
