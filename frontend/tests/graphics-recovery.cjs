const assert = require("node:assert/strict");
module.exports = async function checkRecovery(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 720, height: 480 },
    reducedMotion: "reduce",
  });
  try {
    await page.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (
        (msg.type() === "error" || msg.type() === "warning") &&
        /WebGLProgram|program not valid|Shader Error|invalid mailbox|INVALID_(VALUE|OPERATION|FRAMEBUFFER_OPERATION)|Framebuffer is incomplete|not a shared image/i.test(
          msg.text(),
        )
      )
        errors.push(msg.text());
    });
    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, "requestPointerLock", {
        value: undefined,
      });
      const get = HTMLCanvasElement.prototype.getContext;
      window.requests = [];
      window.deny = 0;
      window.surfaces = [];
      sessionStorage.setItem(
        "aie.pose",
        // Face across the ship so both hull programs are visible.
        // A view out to sea correctly culls the northern atria.
        JSON.stringify({ x: -38, z: -26, yaw: -1.54, heading: -1.54 }),
      );
      // WebGL 2 can be available without renderable floating-point colours.
      // Exercise the second recovery in that configuration.
      window.compact = false;
      window.packedMaps = 0;
      const gl = WebGL2RenderingContext.prototype;
      // Capture the exact projection shared by the production materials.
      // SwiftShader accepts vertex comparisons that fail when ANGLE
      // translates them to HLSL SampleCmp on Windows. Inspect the actual
      // Three.js programs, including lazily loaded island companions.
      window.vertexComparisons = [];
      window.petShadows = 0;
      const source = gl.shaderSource;
      gl.shaderSource = function (shader, code) {
        const comparison = code.match(
          /\buniform\s+(?:\w+\s+)?sampler\w+Shadow\s+(\w+)/,
        );
        if (comparison) {
          if (
            this.getShaderParameter(shader, this.SHADER_TYPE) ===
            this.VERTEX_SHADER
          )
            window.vertexComparisons.push(comparison[1]);
          else if (comparison[1] === "shadeMap") window.petShadows++;
        }
        if (!window.dockGLSL) {
          const start = code.indexOf("float fitting(");
          const pose = code.indexOf("void dockPose(", start);
          const end = code.indexOf("void main()", pose);
          if (start >= 0 && pose > start && end > pose)
            window.dockGLSL = code.slice(start, end);
        }
        if (!window.workshopGLSL) {
          const start = code.indexOf("vec4 workshopLayers(");
          const end = code.indexOf("vec3 workshopWindow(", start);
          if (start >= 0 && end > start)
            window.workshopGLSL = code.slice(start, end);
        }
        if (!window.apronGLSL) {
          const start = code.indexOf("bool onApron(");
          const end = code.indexOf("float courtFinish(", start);
          if (start >= 0 && end > start) window.apronGLSL = code.slice(start, end);
        }
        if (!window.winterGLSL) {
          const start = code.indexOf("vec4 gardenPlanes(");
          const end = code.indexOf("vec3 winterGlass(", start);
          if (start >= 0 && end > start)
            window.winterGLSL = code.slice(start, end);
        }
        if (!window.chartGLSL) {
          const start = code.indexOf("vec4 chartPlanes(");
          const end = code.indexOf("vec3 compassGallery(", start);
          if (start >= 0 && end > start)
            window.chartGLSL = code.slice(start, end);
        }
        if (!window.panelGLSL) {
          const start = code.indexOf("vec2 panelCoordinates(");
          const end = code.indexOf("}", start);
          if (start >= 0 && end > start) window.panelGLSL = code.slice(start, end + 1);
        }
        if (!window.rushGLSL) {
          const start = code.indexOf("vec2 rushBlade(");
          const end = code.indexOf("}", start);
          if (start >= 0 && end > start) window.rushGLSL = code.slice(start, end + 1);
        }
        // Capture the page, petals and the pivot used by the rotating dials.
        if (!window.hillGLSL) {
          const start = code.indexOf("float pageTurn(");
          const end = code.indexOf("vec3 hillRotate(", start);
          const stop = code.indexOf("}", end);
          if (start >= 0 && end > start && stop > end)
            window.hillGLSL = code.slice(start, stop + 1);
        }
        // Extract the two actual unrolled directional-light blocks.
        // The lamp and patina must both survive shader composition.
        if (
          !window.wallSunGLSL && code.includes("uniform sampler2D strata;") &&
          code.includes("pointLight.color = roomTint") && code.includes("float plazaLight()")
        ) {
          const directions = code.split("getDirectionalLightInfo( directionalLight, directLight );");
          if (directions.length === 3)
            window.wallSunGLSL = directions.slice(1).map((s) => s.slice(0, s.indexOf("#endif") + 6));
        }
        if (code.includes("guide=courtFinish(map,")) {
          const shore = code.indexOf("float coveDepth(");
          const axis = code.indexOf("vec2 walkwayAxis(");
          const turf = code.indexOf("bool onTurf(");
          if (shore !== -1 && axis !== -1 && turf > axis)
            window.shoreGLSL =
              code.slice(shore, code.indexOf("float washCove(", shore)) +
              code.slice(axis, turf);
          const focus = code.indexOf("float springFocus(");
          const water = code.indexOf("vec3 springLight(", focus);
          if (focus >= 0 && water > focus)
            window.causticGLSL = code.slice(focus, water);
          const tint = code.indexOf("vec4 turfColor(", turf);
          if (turf >= 0 && tint > turf)
            window.turfGLSL = code.slice(turf, code.indexOf("}", tint) + 1);
          const rail = code.indexOf("float postAlignment(");
          const gallery = code.indexOf("vec3 galleryBounce(", rail);
          if (rail !== -1 && gallery > rail)
            window.railGLSL = code.slice(rail, gallery);
          const probe = code.indexOf("vec2 probeFace(");
          if (probe !== -1)
            window.probeGLSL = code.slice(probe, code.indexOf("#else", probe));
        }
        const seam = code.indexOf("float trainSeam(");
        if (seam !== -1 && !window.trainGLSL)
          window.trainGLSL = code.slice(seam, code.indexOf("void main()", seam));
        const trunk = code.indexOf("float trunkCoverage(");
        if (trunk !== -1 && !window.trunkGLSL)
          window.trunkGLSL = code.slice(trunk, code.indexOf("attribute vec3 twig;", trunk));
        const garden = code.indexOf("float gardenVisibility(");
        if (garden !== -1 && !window.gardenGLSL)
          window.gardenGLSL = code.slice(
            garden,
            code.indexOf("uniform vec3 gardenFocus;", garden),
          );
        const start = code.indexOf("vec2 skyProjection(");
        if (start !== -1 && !window.skyProjectionGLSL)
          window.skyProjectionGLSL = code.slice(
            start,
            code.indexOf("vec3 skyColor(", start),
          );
        return source.apply(this, arguments);
      };
      const extension = gl.getExtension;
      gl.getExtension = function (name) {
        if (window.compact && /color_buffer_(half_)?float/i.test(name))
          return null;
        return extension.call(this, name);
      };
      const storage = gl.texStorage2D;
      gl.texStorage2D = function (target, levels, format, width, height) {
        if (
          window.compact &&
          format === this.RGB9_E5 &&
          width === 336 &&
          height === 128
        )
          window.packedMaps++;
        return storage.apply(this, arguments);
      };
      window.block = true;
      HTMLCanvasElement.prototype.getContext = function (name, opts) {
        if (name === "webgl2" && this.closest(".st-world") && opts) {
          window.requests.push([opts.powerPreference, opts.antialias]);
          window.surfaces.push(this);
          if (window.deny > 0) {
            window.deny--;
            return null;
          }
          if (window.block || opts.powerPreference === "high-performance")
            return null;
        }
        return get.apply(this, arguments);
      };
    });
    await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    const retry = page.getByRole("button", { name: "Thử lại 3D" });
    await retry.waitFor({ timeout: 14000 });
    assert.match(
      await page.locator(".ov-intro [role=status]").innerText(),
      /WebGL 2/,
    );
    assert.deepEqual(await page.evaluate(() => window.requests), [
      ["high-performance", true],
      ["default", false],
      ["default", false],
    ]);
    assert.equal(await page.evaluate(() => new Set(window.surfaces).size), 2);
    await page.evaluate(() => {
      window.block = false;
      // Both options are refused on the first surface only.
      window.deny = 2;
    });
    const ready = async () => {
      await page.waitForFunction(
        () => !!document.querySelector(".st-compass span")?.style.transform,
        null,
        { timeout: 35000 },
      );
      assert.equal(new URL(page.url()).hash, "#walk");
      assert.equal(await page.locator(".st-world > canvas").count(), 1);
      return page
        .locator(".st-compass span")
        .first()
        .evaluate((el) => el.style.transform);
    };
    const resume = async () => {
      await retry.evaluate((button) => button.click());
      return ready();
    };
    const heading = await resume();
    await page.waitForFunction(
      () => window.petShadows > 0 || window.vertexComparisons.length > 0,
      null,
      { timeout: 25000 },
    );
    assert.deepEqual(
      await page.evaluate(() => window.vertexComparisons),
      [],
      "Direct3D 11 X4532: keep shadow comparisons out of vertex shaders",
    );
    assert.equal(await page.evaluate(() => window.requests.length), 6);
    // This actually invalidates the context and its GPU resources. Keep
    // denying WebGL for the first replacement, as during a GPU restart.
    await page.evaluate(() => {
      window.deny = 1;
      window.beforeLoss = document.querySelector(".st-world > canvas");
      window.beforeLoss
        .getContext("webgl2")
        .getExtension("WEBGL_lose_context")
        .loseContext();
    });
    await page.waitForFunction(() => !window.beforeLoss.isConnected);
    assert.equal(await ready(), heading);
    assert.deepEqual(await page.evaluate(() => window.requests.slice(6)), [
      ["default", false],
      ["default", false],
    ]);
    const pose = await page.evaluate(() =>
      JSON.parse(sessionStorage.getItem("aie.pose")),
    );
    assert.equal(pose.yaw, -1.54);
    assert.equal(pose.x, -38);
    assert.equal(pose.z, -26);
    // A second loss in quick succession must not start a retry loop.
    await page.evaluate(() =>
      document
        .querySelector(".st-world > canvas")
        .getContext("webgl2")
        .getExtension("WEBGL_lose_context")
        .loseContext(),
    );
    await retry.waitFor();
    assert.match(
      await page.locator(".ov-intro [role=status]").innerText(),
      /ngắt phiên/,
    );
    assert.equal(await page.locator('.ov-intro a[href="/blog"]').count(), 1);
    await page.evaluate(() => (window.compact = true));
    await resume();
    await page.waitForFunction(() => window.packedMaps > 0, null, {
      timeout: 15000,
    });
    await page.evaluate(require("./sky-projection.cjs"));
    await page.evaluate(
      require("./probe-sampling.cjs"),
      require("three").ShaderChunk.cube_uv_reflection_fragment,
    );
    assert.deepEqual(await page.evaluate(() => window.vertexComparisons), []);
    // Detached contexts should not occupy GPU slots. Leaving the walk
    // during a pending retry must cancel the request altogether.
    await page.evaluate(() => {
      window.lastGL = document
        .querySelector(".st-world > canvas")
        .getContext("webgl2");
      location.hash = "#home";
    });
    await page.waitForFunction(() => window.lastGL.isContextLost());
    await page.evaluate(() => {
      window.block = true;
      location.hash = "#walk";
    });
    await page.getByText("Đang kết nối lại đồ họa 3D…").waitFor();
    const count = await page.evaluate(() => {
      location.hash = "#home";
      return window.requests.length;
    });
    await page.waitForTimeout(1200);
    assert.equal(await page.evaluate(() => window.requests.length), count);
    assert.equal(await page.locator(".st-world > canvas").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
  await checkSeatedLoss(browser, base);
};

// Seated interactions dispose the walking controls and compile new shaders.
// Lose WebGL during the first draw, before the browser delivers the event.
async function checkSeatedLoss(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const errors = [];
  try {
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (r) =>
      r.request().url().startsWith(base) ? r.continue() : r.abort(),
    );
    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, "requestPointerLock", {
        value: undefined,
      });
      sessionStorage.setItem(
        "aie.pose",
        JSON.stringify({ x: -4.95, z: 15.2, yaw: 0.63, heading: 0.25 }),
      );
    });
    await page.goto(base + "#walk", { waitUntil: "domcontentloaded" });
    const seat = page.getByRole("button", { name: "Cầm quân trắng" });
    await seat.evaluate((button) => button.click());
    await page.locator(".st-world[data-chess] > canvas").evaluate((canvas) => {
      window.chessCanvas = canvas;
      canvas
        .getContext("webgl2")
        .getExtension("WEBGL_lose_context")
        .loseContext();
    });
    await page.waitForFunction(() => !window.chessCanvas.isConnected);
    await seat.waitFor({ timeout: 35000 });
    assert.equal(await page.locator(".st-world > canvas").count(), 1);
    assert.equal(await page.locator(".st-world[data-chess]").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
