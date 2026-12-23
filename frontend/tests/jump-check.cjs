const assert = require("node:assert/strict");
module.exports = async function jumpCheck(t, browser, base) {
  const errors = [];
  const open = async (phone) => {
    const p = await browser.newPage({
      viewport: phone
        ? { width: 390, height: 844 }
        : { width: 1366, height: 768 },
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: phone ? "reduce" : "no-preference",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(10000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    await p.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
    return p;
  };
  const p = await open(false);
  const airborne = ".wc-jump:disabled",
    grounded = ".wc-jump:enabled";
  const rise = async (p) => p.waitForSelector(airborne);
  const land = async (p) => p.waitForSelector(grounded);
  await p.keyboard.down("Space");
  await rise(p);
  await land(p);
  // A held key generates repeat events. It must not trigger a second jump.
  await p.keyboard.down("Space");
  await p.waitForTimeout(100);
  assert.equal(await p.locator(airborne).count(), 0);
  await p.keyboard.up("Space");
  await p.keyboard.press("Space");
  await rise(p);
  await p.keyboard.press("r");
  await land(p);
  const sound = p.locator(".st-sound");
  const label = await sound.getAttribute("aria-label");
  await sound.focus();
  await p.keyboard.press("Space");
  assert.notEqual(await sound.getAttribute("aria-label"), label);
  assert.equal(await p.locator(airborne).count(), 0);
  // Both transitions in a single task guarantee there is no RAF in between.
  // Reproduce a short directional tap on a slow frame.
  await p.keyboard.press("r");
  await p.waitForFunction(() =>
    document
      .querySelector(".st-compass span")
      .style.transform.startsWith("translate(0px, 22px)"),
  );
  await p.evaluate(() => {
    for (const type of ["keydown", "keyup"])
      window.dispatchEvent(
        new KeyboardEvent(type, {
          key: "d",
          code: "KeyD",
          bubbles: true,
          cancelable: true,
        }),
      );
  });
  await p.waitForFunction(
    () =>
      parseFloat(
        document
          .querySelector(".st-compass span")
          .style.transform.split("(")[1],
      ) > 0.1,
  );
  await p.close();

  const phone = await open(true);
  const button = phone.getByRole("button", { name: "Nhảy" });
  for (const [width, height] of [
    [320, 480],
    [320, 568],
    [480, 320],
    [844, 390],
    [390, 844],
  ]) {
    await phone.setViewportSize({ width, height });
    await phone.waitForFunction(
      // Chromium may report the new viewport one frame before 100svh
      // updates after rotation. Wait for the actual scene to resize.
      ([w, h]) =>
        innerWidth === w &&
        innerHeight === h &&
        document.querySelector(".st-world").clientHeight === h &&
        document.querySelector(".st-world").clientWidth === w,
      [width, height],
    );
    await phone.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    if (width === 480 || width === 844) {
      const core = phone
        .locator(".st-marker")
        .filter({ hasText: "Giếng tri thức" });
      await core.waitFor({ state: "visible" });
      const marker = await core.boundingBox();
      assert.ok(
        marker.y > 42 && marker.y + marker.height < height * 0.51,
        "landscape archive marker",
      );
    }
    const a = await button.boundingBox();
    const dashBox = await phone.locator(".st-dash").boundingBox();
    assert.equal(a.y, dashBox.y);
    assert.equal(a.height, dashBox.height);
    const stickBox = await phone.locator(".st-stick").boundingBox();
    const backBox = await phone.locator(".st-back").boundingBox();
    assert.ok(
      backBox.x >= stickBox.x + stickBox.width ||
        backBox.y + backBox.height <= stickBox.y,
      "return control overlaps steering at " + width,
    );
    assert.ok(
      a.width >= 44 &&
        a.height >= 44 &&
        a.x >= 0 &&
        a.y >= 0 &&
        a.y + a.height <= height &&
        a.x + a.width <= width,
    );
    for (const selector of [
      ".st-stick",
      ".st-dash",
      ".st-walking .st-back",
      ".st-radar",
    ]) {
      const b = await phone.locator(selector).boundingBox();
      assert.ok(
        !b ||
          a.x >= b.x + b.width ||
          b.x >= a.x + a.width ||
          a.y >= b.y + b.height ||
          b.y >= a.y + a.height,
        selector + " covers jump at " + width,
      );
    }
  }
  // Reduced motion holds the camera steady, but the label still needs
  // to clear the top of the head as it rises.
  const core = phone.locator(".st-marker").filter({ hasText: "Giếng tri thức" });
  const before = await core.boundingBox();
  await button.tap();
  await rise(phone);
  await phone.waitForFunction((start) => {
    const label = document.querySelector(".st-marker");
    return (
      label && label.getBoundingClientRect().y < start - 42 && !label.hidden
    );
  }, before.y);
  if (process.env.STATION_SCREENSHOTS)
    await phone.screenshot({ path: "jump-portrait.png" });
  await land(phone);
  await phone.waitForFunction(
    (start) =>
      Math.abs(
        document.querySelector(".st-marker").getBoundingClientRect().y - start,
      ) < 2,
    before.y,
  );
  const session = await phone.context().newCDPSession(phone);
  const touch = (type, touchPoints) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const center = async (selector, id) => {
    const b = await phone.locator(selector).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, id };
  };
  // Read the charge count, enabled state and paint in the same frame.
  // Extra locator round trips between taps can outlast the cooldown on
  // a slow renderer. Keep the snapshots until both presses have landed.
  const chargeState = (count) =>
    phone.waitForFunction((remaining) => {
      const button = document.querySelector(".st-dash");
      if (
        button?.dataset.charges !== String(remaining) ||
        button.disabled !== (remaining === 0) ||
        !button.offsetWidth ||
        getComputedStyle(button).visibility !== "visible"
      )
        return false;
      const dots = button.querySelector(".wc-charges");
      return {
        colors: ["::before", "::after"].map(
          (part) => getComputedStyle(dots, part).backgroundColor,
        ),
        ring: getComputedStyle(button.querySelector(".wc-ring")).opacity,
      };
    }, count);
  const fullState = await chargeState(2);
  const stick = await center(".st-stick", 1);
  const jump = await center(".wc-jump", 2);
  const dash = await center(".st-dash", 3);
  await touch("touchStart", [stick]);
  stick.x += 26;
  await touch("touchMove", [stick]);
  await touch("touchStart", [stick, jump]);
  await rise(phone);
  await touch("touchStart", [stick, jump, dash]);
  const halfState = await chargeState(1);
  await touch("touchEnd", [dash]);
  await touch("touchStart", [stick, jump, dash]);
  const emptyState = await chargeState(0);
  await touch("touchEnd", []);
  const states = [fullState, halfState, emptyState];
  const [full, half, empty] = await Promise.all(states.map((s) => s.jsonValue()));
  await Promise.all(states.map((s) => s.dispose()));
  assert.equal(full.colors[0], full.colors[1]);
  assert.equal(half.colors[0], full.colors[0]);
  assert.notEqual(half.colors[1], full.colors[1]);
  assert.deepEqual(empty.colors, [half.colors[1], half.colors[1]]);
  assert.equal(empty.ring, "1");
  await land(phone);
  await phone.waitForSelector(".st-dash:enabled");
  await phone.waitForFunction(
    () => !document.querySelector(".st-stick").style.getPropertyValue("--dx"),
  );
  // Start a fresh run down the wide southern promenade. Holding the
  // dash after cooldown should keep sprinting even if the thumb slips.
  await phone.keyboard.press("r");
  const pad = await center(".st-stick", 4);
  const boost = await center(".st-dash", 5);
  await touch("touchStart", [pad]);
  pad.x -= 38;
  pad.y += 20;
  await touch("touchMove", [pad]);
  await touch("touchStart", [pad, boost]);
  await phone.waitForSelector('.st-dash[data-charges="1"]:enabled');
  boost.x -= 82;
  boost.y -= 76;
  await touch("touchMove", [pad, boost]);
  await phone.waitForSelector(".st-dash[data-sprint]:enabled");
  if (process.env.STATION_SCREENSHOTS)
    await phone.screenshot({ path: "jump-boost.png" });
  await touch("touchCancel", []);
  await phone.waitForSelector(".st-dash[data-sprint]", { state: "detached" });
  await phone.waitForFunction(
    () => !document.querySelector(".st-stick").style.getPropertyValue("--dx"),
  );
  await phone.keyboard.press("r");
  await phone.locator(".st-dash").tap();
  await phone.waitForSelector(".st-dash:enabled");
  assert.equal(await phone.locator(".st-dash[data-sprint]").count(), 0);

  await session.detach();
  assert.deepEqual(errors, []);
};
