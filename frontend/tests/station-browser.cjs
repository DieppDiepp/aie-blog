// Run against the local standalone server. Chrome includes WebGL via SwiftShader
// for headless CI. This checks the actual input and sound APIs, not mock UI state.
const { launchStationBrowser } = require("./station-chrome.cjs");
const assert = require("node:assert/strict");
const test = require("node:test");
const port = Number(process.env.STATION_PORT || 3418);
const base = "http://127.0.0.1:" + port + "/";

async function open(browser, options = {}, fallback = false) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript((fallback) => {
    if (fallback) HTMLElement.prototype.requestPointerLock = undefined;
    // Observe real waveforms without changing system volume.
    window.peaks = [];
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (dest instanceof AudioDestinationNode) {
        const meter = this.context.createAnalyser();
        const samples = new Float32Array(meter.fftSize);
        connect.call(this, meter);
        const timer = setInterval(() => {
          if (meter.context.state === "closed") return clearInterval(timer);
          meter.getFloatTimeDomainData(samples);
          if (samples.some((v) => Math.abs(v) > 0.001))
            window.peaks.push(performance.now());
        }, 16);
      }
      return connect.call(this, dest, ...rest);
    };
  }, fallback);
  await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => !!document.querySelector(".st-compass span")?.style.transform,
  );
  return { page, errors };
}
async function lock(page, enabled) {
  await page.waitForFunction(
    (enabled) =>
      !!document.pointerLockElement === enabled &&
      document.querySelector(".st-world")?.dataset.look ===
        (enabled ? "locked" : "free"),
    enabled,
  );
}
// Keep the original DOM reference. A second WebGL scene may render under
// the plaza, but descending and extracting must never remount its canvas.
async function followShaft(p) {
  const canvas = await p.locator(".st-world > canvas").elementHandle();
  const walk = p.url();
  assert.equal(new URL(walk).hash, "#walk");
  return async (depth) => {
    await p.locator('.st-world[data-depth="' + depth + '"]').waitFor();
    assert.equal(p.url(), walk);
    assert.ok(
      await canvas.evaluate(
        (node) =>
          node.isConnected &&
          node === document.querySelector(".st-world > canvas"),
      ),
      "canvas replaced at " + depth,
    );
  };
}
async function screenshot(page, name) {
  if (process.env.STATION_SCREENSHOTS)
    await page.screenshot({ path: name + ".png" });
}

// SwiftShader renders the full 3D world on the runner CPU. Share one
// production build across runners, with each scenario executed exactly once.
const shard = process.env.STATION_SHARD ?? "1/1";
assert.match(shard, /^[1-9]\d*\/[1-9]\d*$/);
const [part, count] = shard.split("/").map(Number);
assert.ok(part <= count && Number.isSafeInteger(count));
test("station interactions in Chrome " + shard, async (suite) => {
  const browser = await launchStationBrowser();
  suite.after(() => browser.close());
  let index = 0;
  const t = {
    test(name, run) {
      if (index++ % count === part - 1) return suite.test(name, run);
    },
  };
  await t.test("direct walk keeps its sky until the first visible 3D draw", async () =>
    require("./walk-entry-check.cjs")(browser, base),
  );
  await t.test("WebGL initialization and recovery", async () =>
    require("./graphics-recovery.cjs")(browser, base),
  );
  await t.test(
    "Keep the heroine and her portrait with legacy character preferences",
    async (t) => require("./avatar-check.cjs")(t, browser, base),
  );
  await t.test(
    "Inspect expressions and poses without changing walk settings",
    async (t) => require("./fitting-check.cjs")(t, browser, base),
  );
  await t.test(
    "personal map marks, travel, bearings and stopping while the chart is open",
    async (t) => require("./journal-check.cjs")(t, browser, base),
  );
  await t.test(
    "photograph an extraction without changing the selected article or playback",
    async (t) => require("./archive-photo-check.cjs")(t, browser, base),
  );
  await t.test("walk settings and camera preview", async (t) =>
    require("./walk-options-check.cjs")(t, browser, base),
  );
  await t.test(
    "interactive models inside the reader, simulated flows and 2D fallback",
    async (t) => require("./reader-model-check.cjs")(t, browser, base),
  );
  await t.test("interactive article models", async (t) =>
    require("./cutaway-check.cjs")(t, browser, base),
  );
  await t.test(
    "walk, brake, reverse off a wall and interrupt a dash with the map",
    async (t) => {
      await require("./steering-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "collect a leaf, rotate the specimen and send the selected post to the archive",
    async (t) => {
      await require("./leaf-check.cjs")(t, browser, base);
    },
  );

  await t.test(
    "touch release, joystick cancellation, score and tree waypoint",
    async (t) => {
      await require("./grove-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "sky train, pause, five stops, controls, land and resume on desktop and touch",
    async (t) => {
      await require("./tour-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "reading preferences, paragraph resume and local history controls",
    async (t) => {
      await require("./reading-place-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "crew meetups, conversations and handoff to the archive",
    async (t) => {
      await require("./crew-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "overview, library, map transfer and room shortcuts",
    async (t) => {
      await require("./overview-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "archive extraction, scrubbing, quiet GPU, selection and touch",
    async (t) => {
      await require("./machine-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "Archive card, pinch, map and live selection reuse the active scene",
    async (t) => {
      await require("./inspection-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "custom waypoints, pan and pinch, aligned entrance camera",
    async (t) => {
      await require("./waypoint-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "camera zoom, contextual wheel and simultaneous touch controls",
    async (t) => {
      await require("./lens-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "published article index, late arrival during WebGL and offline library",
    async (t) => {
      await require("./catalog-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "plaza geometry budget and automatic pavilion doors",
    async (t) => {
      await require("./plaza-check.cjs")(t, browser, base);
    },
  );
  await t.test("Space, landing and touch actions while steering", async (t) => {
    await require("./jump-check.cjs")(t, browser, base);
  });
  await t.test(
    "sun dial, scene continuity, touch and reduced motion",
    async (t) => {
      await require("./sundial-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "photo mode, PNG export, freeze and control restoration",
    async (t) => {
      await require("./camera-check.cjs")(t, browser, base);
    },
  );
  const published = process.env.STATION_PUBLIC_POST_ID;
  await t.test(
    "author directory, search and separate Studio and editorial profiles",
    async (t) => {
      await require("./folio-check.cjs")(t, browser, base, published);
    },
  );
  if (published)
    await t.test("published Markdown reader and saved library", async (t) => {
      await require("./public-reader.cjs")(t, browser, base, published);
    });
  for (const mobile of [false, true]) {
    await t.test(
      "route guidance, radar and cancel on " + (mobile ? "touch" : "desktop"),
      async (t) => {
        const { page: p, errors } = await open(
          browser,
          mobile
            ? {
                viewport: { width: 360, height: 780 },
                hasTouch: true,
                isMobile: true,
                reducedMotion: "reduce",
              }
            : { viewport: { width: 1280, height: 800 } },
        );
        t.after(() => p.close());
        const radar = await p.locator(".st-radar").boundingBox();
        const chart = await p.locator(".st-compass").boundingBox();
        const atlas = await p.locator(".st-atlas-key").boundingBox();
        const caption = await p.locator(".st-atlas-label").boundingBox();
        assert.ok(Math.abs(chart.width - chart.height) < 0.01);
        assert.ok(Math.abs(chart.width - (mobile ? 100 : 116)) < 0.01);
        assert.ok(Math.abs(chart.width + 2 - atlas.width) < 0.01);
        assert.ok(Math.abs(chart.y + chart.height - caption.y) < 0.01);
        assert.ok(caption.height >= (mobile ? 40 : 36));
        assert.equal(
          await p.locator(".st-radar button[aria-haspopup=dialog]").count(),
          1,
        );
        assert.equal(await p.locator(".st-atlas-key .st-compass").count(), 1);
        const controls = await p.evaluate((touch) => {
          const names = [".st-atlas-key", ".st-dash", ".st-sound"];
          if (touch) names.push(".wc-jump", ".wc-cinema");
          return names.map((name) => {
            const el = document.querySelector(name);
            const style = getComputedStyle(el);
            return [style.backgroundColor, style.borderRadius, style.borderColor];
          });
        }, mobile);
        for (const surface of controls)
          assert.deepEqual(surface, controls[0], "inconsistent walking controls");
        const labels = p.locator(".st-marker:visible");
        assert.ok((await labels.count()) > 0);
        for (const marker of await labels.all()) {
          const box = await marker.boundingBox();
          assert.ok(
            box.x + box.width <= radar.x || box.y >= radar.y + radar.height,
            "overlap with radar: " + (await marker.textContent()),
          );
        }
        // Saved marks just outside all four doors used to be painted
        // underneath large landmark badges. Simulate a second tab saving.
        await p.evaluate(() => {
          const key = "aie.atlas.marks.v1";
          const marks = [-1, 1].flatMap((u) =>
            [-1, 1].map((v) => ({
              x: 45.6 * u,
              z: 31 * v,
              mark: {
                key: "door-" + u + "-" + v,
                stamp: u + 1 + (v + 1) / 2,
                name: "Cửa vào",
                bearing: 0,
              },
            })),
          );
          localStorage.setItem(key, JSON.stringify(marks));
          window.dispatchEvent(new StorageEvent("storage", { key }));
        });
        const marks = p.locator(".st-compass .radar-mark");
        await marks.nth(3).waitFor({ state: "attached" });
        const visible = await marks.evaluateAll((nodes) =>
          nodes.map((mark) => {
            const b = mark.getBoundingClientRect();
            const stack = document.elementsFromPoint(
              b.x + b.width / 2,
              b.y + b.height / 2,
            );
            return stack.find((el) => el instanceof SVGGraphicsElement) === mark;
          }),
        );
        assert.deepEqual(visible, [true, true, true, true], "hidden door pin");
        const pin = p.locator(".at-pin").filter({ hasText: "Đài quan sát" });
        if (mobile) {
          await p.locator(".st-atlas-label").tap();
          await pin.tap();
          await p.locator(".at-guide").tap();
        } else {
          await p.keyboard.press("m");
          await pin.click();
          await p.keyboard.press("f");
        }
        const tracking = p.locator(".st-guidance");
        await p.waitForSelector(".st-compass polyline[points]", {
          state: "attached",
        });
        await tracking.getByText(/\d+ m/).waitFor();
        assert.match(await tracking.innerText(), /Đài quan sát/);
        await tracking.getByText("Đang tự chạy").waitFor();
        await p.waitForFunction(() => {
          const style = document.querySelector(".st-guidance")?.style;
          return (
            style?.getPropertyValue("--course").endsWith("deg") &&
            Number(style.getPropertyValue("--progress")) > 0
          );
        });
        // Project the moving end of the SVG path to CSS pixels. The
        // separate heading overlay must stay on it as the player advances.
        const offset = await p.locator(".st-compass").evaluate((chart) => {
          const line = chart.querySelector("polyline");
          const point = line.points[0].matrixTransform(line.getScreenCTM());
          const arrow = chart
            .querySelector(".st-sight span")
            .getBoundingClientRect();
          return Math.hypot(point.x - arrow.x, point.y - arrow.y);
        });
        assert.ok(offset < 1, "route displaced from player by " + offset + "px");
        assert.equal(await p.locator(".st-interact").count(), 0);
        const panel = await tracking.boundingBox();
        assert.ok(
          panel.x + panel.width <= radar.x || panel.y >= radar.y + radar.height,
        );
        await screenshot(p, mobile ? "nav-touch" : "nav-route");
        if (mobile) {
          // A wide saved name must leave the chart and stop action usable
          // even between the narrow phone and tablet breakpoints.
          await p.setViewportSize({ width: 480, height: 640 });
          const clear = await tracking.evaluate((guide) => {
            const name = guide.querySelector("span");
            const label = name.textContent;
            try {
              name.textContent = "W".repeat(30);
              const stop = guide.querySelector("kbd").getBoundingClientRect();
              const map = document.querySelector(".st-radar").getBoundingClientRect();
              const box = guide.getBoundingClientRect();
              return stop.right <= box.right && box.right < map.left;
            } finally {
              name.textContent = label;
            }
          });
          assert.ok(clear, "saved name crowds the stop key or mini-map");
          await tracking.tap();
        } else await p.keyboard.press("x");
        await tracking.waitFor({ state: "detached" });
        await p.waitForSelector(".st-compass polyline[points]", {
          state: "detached",
        });
        assert.ok(p.url().endsWith("#walk"));
        assert.deepEqual(errors, []);
      },
    );
  }

  await t.test(
    "physics lab playback, shared scale, touch layout and WebGL fallback",
    async (t) => {
      await require("./lab-check.cjs")(t, browser, base);
    },
  );
  await t.test("observatory projection, navigation and fallback", async (t) => {
    await require("./observatory-check.cjs")(t, browser, base);
  });
  await t.test(
    "Author room device controls stay on screen at every crop",
    async (t) => {
      await require("./room-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "Restore unsaved work without overwriting a newer draft",
    async (t) => {
      await require("./recovery-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "Studio split preview, heading offsets and mobile return to source",
    async (t) => {
      await require("./proof-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "Studio drafting, conflict recovery and review on mobile",
    async (t) => {
      await require("./studio-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "reader navigation, responsive outline and local bookmarks",
    async (t) => {
      await require("./reader-check.cjs")(t, browser, base);
    },
  );
  await t.test(
    "atlas releases mouse, bookmarks locations, resumes travel and handles F and Esc",
    async (t) => {
      const { page: p, errors } = await open(browser);
      t.after(() => p.close());
      await p.keyboard.press("c");
      await lock(p, true);
      await p.keyboard.press("m");
      await p.waitForSelector(".st-atlas[open]");
      await lock(p, false);
      await p.locator(".at-pin").filter({ hasText: "Đài quan sát" }).click();
      await p.locator(".at-fave").click();
      await p.locator(".at-jump").click();
      await lock(p, true);
      await p.waitForSelector('.st-interact[aria-label="Đài quan sát"]');
      assert.equal(
        await p.locator(".st-interact kbd").first().textContent(),
        "F",
      );
      await p.keyboard.press("m");
      await p.waitForSelector('.at-fave[aria-pressed="true"]');
      await p.keyboard.press("Escape");
      await p.waitForSelector(".st-atlas", { state: "detached" });
      assert.ok(p.url().endsWith("#walk"));
      await p.keyboard.press("m");
      await p.locator(".at-pin").filter({ hasText: "Phòng tác giả" }).click();
      await p.keyboard.press("f");
      await p.waitForSelector('.st-interact[aria-label="Phòng tác giả"]');
      await p.keyboard.press("e");
      assert.ok(p.url().endsWith("#walk"));
      const inside = p.locator(
        '.st-world[data-inside="desk"][data-entered="true"]',
      );
      await p.keyboard.press("f");
      await inside.waitFor();
      assert.ok(p.url().endsWith("#walk"));
      await inside.locator(".room-actions button").first().waitFor();
      // Stop a desk shot without letting a repeated F or M take over.
      await p.keyboard.press("f");
      await p.waitForFunction(
        () => !!document.querySelector('.st-world[data-entering="desk"]'),
      );
      await p.keyboard.press("m");
      await p.keyboard.press("f");
      await p.keyboard.press("Escape");
      await p.waitForFunction(
        () => !document.querySelector(".st-world[data-entering]"),
      );
      assert.ok(p.url().endsWith("#walk"));
      assert.equal(await p.locator(".st-atlas,.st-passage").count(), 0);
      await inside.waitFor();
      // The room controls and pointer release must not wait for decoration
      // chunks. Hold all new chunks until the player has gone back to walking.
      let release;
      const waiting = new Promise((resolve) => {
        release = resolve;
      });
      const pause = async (route) => {
        await waiting;
        await route.continue();
      };
      const chunks = "**/_next/static/chunks/**";
      await p.route(chunks, pause);
      try {
        await p.keyboard.press("f");
        await p.waitForURL("**/#desk");
        await p.locator(".st-bottom .st-main").waitFor({ timeout: 4000 });
        assert.equal(await p.locator(".st-world").count(), 0);
        await p.waitForFunction(() => !document.pointerLockElement);
        await p.keyboard.press("Escape");
        await p.waitForURL("**/#walk");
      } finally {
        release();
      }
      await inside.waitFor();
      await p.keyboard.press("Escape");
      await p.locator(".st-world[data-inside]").waitFor({ state: "detached" });
      await p.waitForSelector('.st-interact[aria-label="Phòng tác giả"]');
      assert.deepEqual(errors, []);
    },
  );
  await t.test("touch map zoom, reset and teleport", async (t) => {
    const { page: p, errors } = await open(browser, {
      viewport: { width: 390, height: 819 },
      hasTouch: true,
      isMobile: true,
    });
    t.after(() => p.close());
    await p.locator(".st-atlas-key").tap();
    const paper = p.locator(".at-paper");
    await paper.waitFor();
    await p.waitForFunction(
      () => document.querySelector(".at-paper").clientWidth < 500,
    );
    const initial = (await paper.boundingBox()).width;
    await p.getByLabel("Phóng to").tap();
    assert.ok((await paper.boundingBox()).width > initial);
    await p.getByLabel("Xem toàn bản đồ").tap();
    await p.locator(".at-pin").filter({ hasText: "Phòng thí nghiệm" }).tap();
    await p.locator(".at-jump").tap();
    await p.waitForSelector('.st-interact[aria-label="Phòng thí nghiệm"]');
    await p.locator(".st-atlas-key").tap();
    await p.locator(".at-close").tap();
    await lock(p, false);
    assert.deepEqual(errors, []);
  });
  await t.test(
    "lost WebGL context restores clickable map and preserves all article links",
    async (t) => {
      const { page: p, errors } = await open(browser);
      t.after(() => p.close());
      await p.keyboard.press("c");
      await lock(p, true);
      await p.locator(".st-world > canvas").evaluate(require("./block-graphics.cjs"));
      await p.waitForSelector('.st-bottom [role="status"]');
      assert.equal(
        await p.evaluate(() => !!document.pointerLockElement),
        false,
      );
      await p.locator(".st-pin").filter({ hasText: "Lõi tri thức" }).click();
      await p.waitForURL("**/#core");
      const links = await p
        .locator(".st-articles a")
        .evaluateAll((anchors) => anchors.map((a) => a.href));
      assert.ok(links.length >= 5);
      for (const link of links) {
        assert.equal(new URL(link).origin, new URL(base).origin);
        const reply = await p.request.get(link);
        assert.equal(reply.status(), 200, link);
      }
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "right dash, real pointer lock, Alt, sound, keyboard interaction, release on visit",
    async (t) => {
      const { page: p, errors } = await open(browser, {
        viewport: { width: 1230, height: 760 },
      });
      t.after(() => p.close());
      const dancer = p.locator(".st-world canvas").first();
      await p.mouse.click(608, 475);
      await lock(p, true);
      const phase = (selector) =>
        p.waitForFunction(
          (s) => !!document.querySelector(s),
          ".st-world canvas" + selector,
        );
      await phase('[data-dance="1"]');
      await phase(":not([data-dance])");
      await p.mouse.down();
      await p.mouse.up();
      await phase('[data-dance="2"]');
      assert.equal(await p.locator(".st-dash").isDisabled(), false);
      await p.mouse.click(608, 475, { button: "right" });
      await lock(p, true);
      await p.waitForSelector(".st-interact");
      await p.waitForFunction(() => window.peaks.length > 0);
      await p.waitForSelector(".st-dash:enabled");
      await screenshot(p, "desktop");
      await p.mouse.move(728, 475, { steps: 4 });
      await p.waitForFunction(
        () =>
          !document
            .querySelector(".st-compass span")
            .style.transform.endsWith("rotate(0rad)"),
      );
      await p.keyboard.down("Alt");
      await lock(p, false);
      await phase(":not([data-dance])");
      await p.mouse.click(520, 500);
      await p.locator(".st-sound").click();
      await p.waitForSelector('[aria-label="Bật âm thanh"]');
      assert.equal(await dancer.getAttribute("data-dance"), null);
      await p.keyboard.up("Alt");
      await lock(p, true);
      await p.waitForTimeout(220);
      await p.evaluate(() => (window.peaks.length = 0));
      await p.keyboard.press("q");
      await p.waitForSelector(
        ".st-interact button:nth-of-type(2)[aria-pressed=true]",
      );
      await p.waitForTimeout(220);
      assert.equal(await p.evaluate(() => window.peaks.length), 0);
      await p.keyboard.press("n");
      await p.waitForSelector('[aria-label="Tắt âm thanh"]');
      const depth = await followShaft(p);
      await p.keyboard.press("f");
      await depth("flight");
      await lock(p, false);
      await depth("slots");
      const list = p.locator('.st-overlay .st-drawer[data-machine="true"]');
      await list.waitFor();
      const article = list.locator(".st-articles a").nth(1);
      const href = await article.getAttribute("href");
      await article.click();
      await list.waitFor({ state: "detached" });
      await depth("book");
      await p.waitForSelector(".st-dock a");
      assert.equal(await p.locator(".st-dock a").getAttribute("href"), href);
      await lock(p, false);
      await p.keyboard.press("r");
      await p.evaluate(() => (window.peaks.length = 0));
      await p.waitForFunction(() => window.peaks.length > 2);
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "WASD, Esc stays in walk, Alt + click descends without recapturing cursor",
    async (t) => {
      const { page: p, errors } = await open(browser);
      t.after(() => p.close());
      await p.keyboard.down("w");
      await lock(p, true);
      await p.waitForSelector(".st-interact");
      await p.keyboard.up("w");
      await p.keyboard.press("Escape");
      await lock(p, false);
      assert.ok(p.url().endsWith("#walk"));
      await p.keyboard.press("c");
      await lock(p, true);
      await p.keyboard.down("Alt");
      await lock(p, false);
      const depth = await followShaft(p);
      await p.locator(".st-interact button").first().click();
      await p.keyboard.up("Alt");
      await depth("slots");
      assert.equal(
        await p.evaluate(() => !!document.pointerLockElement),
        false,
      );
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "embedded fallback, saved mute and same-canvas descent, extraction and ascent at #walk",
    async (t) => {
      const { page: p, errors } = await open(browser, {}, true);
      t.after(() => p.close());
      await p.keyboard.press("n");
      await p.waitForSelector('[aria-label="Bật âm thanh"]');
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.waitForSelector('[aria-label="Bật âm thanh"]');
      await p.waitForFunction(
        () => !!document.querySelector(".st-compass span")?.style.transform,
      );
      await p.mouse.click(640, 480, { button: "right" });
      await p.waitForSelector("[data-look=bounded]");
      await p.waitForSelector(".st-interact");
      await p.keyboard.down("Alt");
      await lock(p, false);
      await p.evaluate(() => window.dispatchEvent(new Event("blur")));
      await p.keyboard.up("Alt");
      await lock(p, false);
      const depth = await followShaft(p);
      await p.keyboard.press("f");
      await depth("flight");
      await depth("slots");
      const title = p.locator(".vault-slots h2");
      const first = await title.innerText();
      await p.keyboard.press("ArrowRight");
      await p.waitForFunction(
        (old) => document.querySelector(".vault-slots h2")?.innerText !== old,
        first,
      );
      const selected = await title.innerText();
      await p.keyboard.press("f");
      await depth("book");
      assert.equal(await p.locator(".st-extraction h2").innerText(), selected);
      await p.locator(".st-dock a").waitFor();
      await p.locator(".st-transport").filter({ hasText: "Xem lại" }).waitFor();
      await depth("book");
      await p.keyboard.press("Escape");
      await depth("deck");
      await p.waitForSelector('.st-interact[aria-label="Giếng tri thức"]');
      assert.deepEqual(errors, []);
    },
  );
  await t.test(
    "touch popup stays clear of character, radar and joystick after rotation",
    async (t) => {
      const { page: p, errors } = await open(browser, {
        viewport: { width: 390, height: 819 },
        hasTouch: true,
        isMobile: true,
      });
      t.after(() => p.close());
      await p.locator(".st-dash").tap();
      await p.waitForSelector(".st-interact");
      await p.waitForSelector(".st-dash:enabled");
      for (const [width, height] of [
        [390, 819],
        [320, 568],
        [320, 480],
        [480, 320],
        [568, 320],
        [667, 375],
        [812, 381],
        [932, 501],
        [819, 390],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(
          ([w, h]) =>
            document.querySelector(".st-world").clientHeight === h &&
            document.querySelector(".st-world").clientWidth === w,
          [width, height],
        );
        await p.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        // Rotating or nearing a doorway used to replace the map
        // with just its label. Keep one projected, tappable chart.
        const plate = await p.locator(".st-compass").boundingBox();
        const button = await p.locator(".st-atlas-key").boundingBox();
        assert.ok(plate && plate.width >= 85);
        assert.ok(Math.abs(plate.height - plate.width) < 0.01);
        assert.ok(Math.abs(plate.width + 2 - button.width) < 0.01);
        const aligned = await p.locator(".st-compass").evaluate((chart) => {
          const { x, y, width } = chart.getBoundingClientRect();
          const plate = chart.querySelector("svg").getBoundingClientRect();
          const sight = chart.querySelector(".st-sight").getBoundingClientRect();
          return [plate, sight].every(
            (b) =>
              Math.max(
                Math.abs(b.x - x),
                Math.abs(b.y - y),
                Math.abs(b.width - width),
                Math.abs(b.height - width),
              ) < 0.1,
          );
        });
        assert.ok(aligned, "marker and chart are at different scales");
        if (height <= 500 || (width >= 571 && height <= 660)) {
          const key = await p.locator(".st-atlas-label").boundingBox();
          assert.ok(
            Math.abs(key.x + key.width / 2 - plate.x - plate.width / 2) < 1 &&
              key.y >= plate.y + plate.height * 0.75,
            "compact caption covers a building key at " + width,
          );
        }
        for (const target of [".st-top", ".wc-help", ".st-dash"]) {
          const r = await p.locator(target).boundingBox();
          assert.ok(
            r.y + r.height <= button.y || r.y >= button.y + button.height,
            "chart overlays " + target + " at " + width,
          );
        }
        const box = await p.locator(".st-interact").boundingBox();
        assert.ok(
          box.x >= 0 &&
            box.y >= 0 &&
            box.x + box.width <= width &&
            box.y + box.height <= height,
        );
        assert.ok(
          box.y + box.height < height * 0.31 ||
            box.x > width * 0.55 ||
            box.x + box.width < width * 0.45,
          "popup obstructs character at " + width,
        );
        for (const target of [
          ".st-radar",
          ".st-stick",
          ".st-dash",
          ".wc-jump",
          ".st-top",
        ]) {
          const r = await p.locator(target).boundingBox();
          assert.ok(
            !r ||
              box.x >= r.x + r.width ||
              box.x + box.width <= r.x ||
              box.y >= r.y + r.height ||
              box.y + box.height <= r.y,
            target + " overlaps popup at " + width,
          );
        }
        await screenshot(p, "touch-" + width);
      }
      await p.locator(".st-compass").tap();
      await p.locator(".st-atlas[open]").waitFor();
      await p.keyboard.press("Escape");
      await p.locator(".st-atlas").waitFor({ state: "hidden" });
      const depth = await followShaft(p);
      await p.locator(".st-interact button").first().tap();
      await depth("slots");
      await p.locator(".vault-slots button.st-main").tap();
      await depth("book");
      await p.locator(".st-dock a").waitFor();
      assert.deepEqual(errors, []);
    },
  );
});
