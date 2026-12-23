const assert = require("node:assert/strict");
module.exports = async function checkpoints(t, browser, base) {
  for (const phone of [false, true]) {
    const p = await browser.newPage({
      viewport: phone
        ? { width: 390, height: 844 }
        : { width: 1360, height: 800 },
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: phone ? "reduce" : "no-preference",
    });
    t.after(() => p.close());
    p.setDefaultTimeout(14500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (/WebGLProgram|Shader Error|INVALID_OPERATION|THREE\./.test(m.text()))
        errors.push(m.text().slice(-400));
    });
    const snap = async (name) => {
      if (process.env.STATION_SCREENSHOTS)
        await p.screenshot({
          path: "waypoint-" + (phone ? "phone-" : "desk-") + name + ".png",
        });
    };
    const act = async (loc) => (phone ? loc.tap() : loc.click());
    await p.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    const radar = p.locator(".st-compass span");
    await p.waitForFunction(
      () => document.querySelector(".st-compass span")?.style.transform,
    );
    const atlas = p.locator(".st-atlas[open]");
    const show = async () => {
      if (phone) await p.locator(".st-atlas-key").tap();
      else await p.keyboard.press("m");
      await atlas.waitFor();
      await p.waitForFunction(() => {
        const field = document.querySelector(".at-field"),
          paper = document.querySelector(".at-paper");
        return (
          field &&
          paper &&
          Math.abs(
            paper.clientWidth -
              Math.min(field.clientWidth, field.clientHeight) * 1.12,
          ) < 1
        );
      });
    };
    await show();
    // The old labels covered the piano, chess table and the lookout on
    // the lab island. Check actual painted labels and hit targets too.
    const verifyButtons = async () => {
      const report = await atlas.evaluate((el) => {
        const buttons = [...el.querySelectorAll(".at-pin, .at-spot")];
        const problems = [];
        for (const button of buttons) {
          const r = button.getBoundingClientRect();
          const name = button.getAttribute("aria-label");
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (!button.contains(hit)) problems.push(name + " is covered");
          const span = button.querySelector("span");
          if (!span?.offsetWidth) continue;
          const label = span.getBoundingClientRect();
          const tools = el.querySelectorAll(".at-zoom button, .at-journal, .at-layer");
          for (const other of [...buttons, ...tools]) {
            if (other === button) continue;
            const b = other.getBoundingClientRect();
            if (label.left < b.right && label.right > b.left &&
                label.top < b.bottom && label.bottom > b.top)
              problems.push(name + " covers " + other.getAttribute("aria-label"));
          }
        }
        return { count: buttons.length, problems };
      });
      assert.equal(report.count, 12);
      assert.deepEqual(report.problems, []);
    };
    await verifyButtons();
    if (!phone) {
      for (const [width, height] of [[980, 652], [1360, 800]]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(() => {
          const field = document.querySelector(".at-field");
          const layout = document.querySelector(".at-paper");
          return Math.abs(layout.clientWidth - 1.12 * Math.min(field.clientWidth, field.clientHeight)) < 1;
        });
        await verifyButtons();
      }
    }
    const paper = p.locator(".at-paper");
    const scale = 0.38 / 101;
    const position = async (x, z) => {
      const b = await paper.boundingBox();
      return {
        x: b.x + b.width * (0.5 + scale * x),
        y: b.y + b.height * (0.5 + scale * z),
      };
    };
    const pick = async (x, z) => {
      const target = await position(x, z);
      if (phone) await p.touchscreen.tap(target.x, target.y);
      else await p.mouse.click(target.x, target.y);
    };
    const pin = p.locator(".at-waypoint");
    async function verify(x, z) {
      await pin.waitFor();
      const target = await position(x, z);
      const r = await pin.boundingBox();
      assert.ok(
        Math.hypot(r.x + r.width / 2 - target.x, r.y + 40 - target.y) < 1.9,
        "marker anchor " + JSON.stringify({ phone, x, z, target, r }),
      );
      assert.equal(await p.locator(".at-pin[aria-pressed=true]").count(), 0);
      assert.equal(await atlas.locator("h2").textContent(), "Mốc tự đặt");
    }
    await pick(28, -19);
    await verify(28, -19);
    await snap("map");
    await act(p.getByRole("button", { name: "Xóa mốc" }));
    await pin.waitFor({ state: "detached" });
    if (!phone) {
      assert.ok(
        await atlas.evaluate((el) => el.contains(document.activeElement)),
        "removing a pin must retain map keyboard control",
      );
      await p.keyboard.press("Shift+ArrowRight");
      await verify(1, 11);
      await p.keyboard.press("ArrowRight");
      await pin.waitFor({ state: "detached" });
      await p.keyboard.press("=");
      const a = await position(-6, 8);
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move(a.x + 58, a.y - 22, { steps: 4 });
      await p.mouse.up();
      assert.equal(await pin.count(), 0, "panning placed a point");
    } else {
      const session = await p.context().newCDPSession(p);
      const touch = (type, ...points) =>
        session.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: points.map(([x, y, id]) => ({ x, y, id })),
        });
      const a = await position(-6, -6),
        b = await position(6, -6);
      await touch("touchStart", [a.x, a.y, 1], [b.x, b.y, 2]);
      await touch("touchMove", [a.x - 18, a.y, 1], [b.x + 18, b.y, 2]);
      await touch("touchEnd");
      await session.detach();
      assert.equal(await pin.count(), 0, "pinching placed a point");
    }
    await p.waitForFunction(
      () => !document.querySelector(".at-zoom button:nth-child(2)").disabled,
    );
    // Both fingers send pointermove. Let the second anchored zoom reach
    // layout before measuring the exact coordinates for the next tap.
    await paper.evaluate(
      (el) =>
        new Promise((resolve) => {
          let last = "";
          const stable = () => {
            const bounds = el.getBoundingClientRect();
            const key = [bounds.width, bounds.x, bounds.y].join(",");
            if (last === key) resolve();
            else {
              last = key;
              requestAnimationFrame(stable);
            }
          };
          requestAnimationFrame(stable);
        }),
    );
    const zoomed = await paper.boundingBox();
    await pick(-26.5, -18);
    await pin.waitFor();
    await p.evaluate(() => new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    ));
    assert.equal(
      (await paper.boundingBox()).width,
      zoomed.width,
      "changing the map tray after a pinch must not reset zoom",
    );
    await verify(-26.5, -18);
    const poly = await atlas
      .locator(".at-route polyline")
      .first()
      .getAttribute("points");
    assert.ok(
      poly.split(" ").length > 2,
      "the path must detour around the core",
    );
    if (phone) await p.locator(".at-guide").tap();
    else await p.keyboard.press("f");
    const track = p.locator(".st-guidance");
    await track.getByText("Mốc tự đặt").waitFor();
    await p
      .locator(".st-compass polyline[points]")
      .waitFor({ state: "attached" });
    await snap("tracking");
    await show();
    await verify(-26.5, -18);
    await act(p.locator(".at-jump"));
    await track.waitFor({ state: "detached" });
    // The React travel panel unmounts before the render loop applies
    // the landing to the radar. Read only once that same loop has erased
    // the previous polyline, not on the last approach frame.
    await p
      .locator(".st-compass polyline[points]")
      .waitFor({ state: "detached" });
    const pose = async () =>
      radar.evaluate((e) => {
        const m = new DOMMatrix(getComputedStyle(e).transform);
        return [m.m41 / 2, m.m42 / 2, Math.atan2(-m.b, m.a)];
      });
    let [x, z] = await pose();
    assert.ok(
      Math.hypot(x + 26.5, z + 18) < 0.28,
      "teleport to dropped marker " + JSON.stringify({ x, z, phone }),
    );
    await show();
    await act(atlas.locator(".at-pin").filter({ hasText: "Phòng tác giả" }));
    if (phone) await p.locator(".at-jump").tap();
    else await p.keyboard.press("f");
    // On software WebGL a long bridge crossing can take much longer
    // than a UI transition because simulation steps are bounded.
    await p.locator('.st-interact[aria-label="Phòng tác giả"]').waitFor({
      timeout: phone ? 14500 : 100000,
    });
    await track.waitFor({ state: "detached" });
    const yaw = Math.atan2(53, -36);
    await p.waitForFunction((expected) => {
      const m = new DOMMatrix(
        getComputedStyle(document.querySelector(".st-compass span")).transform,
      );
      return Math.abs(Math.atan2(-m.b, m.a) - expected) < 0.008;
    }, yaw);
    const [ex, ez] = await pose();
    // Pavilion radius after the island expansion plus the landing pad.
    const doorway = 3.8 * 2.05 + 1.16;
    assert.ok(
      Math.hypot(
        ex + 53 - doorway * Math.sin(yaw),
        ez - 36 - doorway * Math.cos(yaw),
      ) < 0.21,
      "aligned to actual door",
    );
    await snap("arrival");
    if (!phone) {
      await p.keyboard.press("r");
      await show();
      await pick(31, 21);
      await verify(31, 21);
      // A pointer event can be rounded to a whole CSS pixel. Measure
      // arrival against the actual point selected on the chart.
      const [tx, tz] = await atlas.locator(".at-route polyline").first().evaluate(
        (line, unit) => {
          const end = line.points[line.points.numberOfItems - 1];
          return [(end.x / 1000 - 0.5) / unit, (end.y / 1000 - 0.5) / unit];
        },
        scale,
      );
      assert.ok(Math.hypot(tx - 31, tz - 21) * scale * (await paper.boundingBox()).width < 1.5);
      await p.keyboard.press("f");
      await track.waitFor();
      await p.waitForFunction(() => {
        const v = document.querySelector(".st-guidance span+span")?.textContent;
        return v && parseInt(v, 10) < 10;
      }, null, { timeout: 65000 });
      await snap("signal");
      await track.waitFor({ state: "detached" });
      const [a, b] = await pose();
      assert.ok(
        Math.hypot(a - tx, b - tz) < 0.14,
        "walking reaches the selected patch of ground " + JSON.stringify({ a, b, tx, tz }),
      );
      assert.equal(await p.locator(".st-compass polyline[points]").count(), 0);
    } else {
      await show();
      await pick(28, -19);
      for (const [width, height] of [
        [320, 480],
        [480, 320],
        [568, 320],
        [844, 390],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(
          ([w, h]) => {
            const a = document.querySelector(".at-field"),
              b = document.querySelector(".at-paper");
            return (
              innerWidth === w &&
              innerHeight === h &&
              Math.abs(
                b.clientWidth - 1.12 * Math.min(a.clientWidth, a.clientHeight),
              ) < 1
            );
          },
          [width, height],
        );
        await verify(28, -19);
        await verifyButtons();
        for (const name of [".at-jump", ".at-guide", ".at-close", ".at-fave"]) {
          assert.ok(
            await atlas.locator(name).evaluate((el) => {
              const b = el.getBoundingClientRect();
              return (
                b.x >= 0 &&
                b.right <= innerWidth + 0.5 &&
                b.bottom <= innerHeight + 0.5 &&
                el.contains(
                  document.elementFromPoint(
                    b.x + b.width / 2,
                    b.y + b.height / 2,
                  ),
                )
              );
            }),
            name + " out of reach at " + width + "x" + height,
          );
        }
        await snap("map-" + width);
      }
    }
    assert.deepEqual(errors, []);
    await p.close();
  }
};
