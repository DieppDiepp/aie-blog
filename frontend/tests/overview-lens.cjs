const assert = require("node:assert/strict");

module.exports = async function checkLens(page) {
  for (const site of ["desk", "lab", "sky", "plaza", "core"]) {
    const pin = page.locator('.st-pin[data-site="' + site + '"]');
    await pin.evaluate((node) => node.focus({ preventScroll: true }));
    // The two high-contrast palettes invert. A colour tween would make
    // them indistinguishable midway through keyboard navigation.
    const fading = await pin
      .locator(".ov-sign")
      .evaluate((label) =>
        label
          .getAnimations()
          .some((animation) =>
            ["background-color", "color"].includes(
              animation.transitionProperty,
            ),
          ),
      );
    assert.equal(fading, false, site + " fades its text into the sign");
    const scope = page.locator('.ov-optics[data-target="' + site + '"]');
    await scope.waitFor();
    assert.equal(await scope.locator("path").count(), 3);
    const { width, height } = page.viewportSize();
    const magnify = width > 700 && height > 500 && width * 11 > height * 10;
    const result = await scope.evaluate((node) => {
      const animations = node.getAnimations({ subtree: true });
      animations.forEach((animation) => animation.finish());
      const site = node.dataset.target;
      const route = node.querySelector("path");
      function miss(distance, id) {
        const dot = document
          .querySelector('.st-pin[data-site="' + id + '"] i')
          .getBoundingClientRect();
        const p = route
          .getPointAtLength(distance)
          .matrixTransform(route.getScreenCTM());
        return Math.hypot(
          p.x - dot.x - dot.width / 2,
          p.y - dot.y - dot.height / 2,
        );
      }
      const lens = node.querySelector(".ov-loupe");
      const art = node.parentElement.querySelector(".ov-art");
      const cs = getComputedStyle(lens);
      const r = lens.getBoundingClientRect();
      const collisions = [];
      if (r.width) {
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        for (const el of document.querySelectorAll(
          ".st-top,.ov-sign,.st-pin i,.ov-avatar,.ov-intro h1,.ov-intro .st-actions,.ov-reading",
        )) {
          const box = el.getBoundingClientRect();
          if (!box.width || !box.height) continue;
          const dx = Math.max(box.left - x, x - box.right, 0);
          const dy = Math.max(box.top - y, y - box.bottom, 0);
          // Include the eight-pixel outer ring.
          if (Math.hypot(dx, dy) < r.width / 2 + 8)
            collisions.push(el.parentElement.dataset.site ?? el.className);
        }
      }
      return {
        collisions,
        error:
          site === "core"
            ? 0
            : Math.max(miss(0, "core"), miss(route.getTotalLength(), site)),
        passive: cs.pointerEvents === "none",
        accessible: node.getAttribute("aria-hidden") === "true",
        visible: r.width > 0 && cs.visibility === "visible",
        shared:
          cs.backgroundImage ===
            getComputedStyle(art, "::after").backgroundImage &&
          cs.backgroundImage !== "none",
        inside:
          r.left >= 0 &&
          r.right <= innerWidth &&
          r.top >= 0 &&
          r.bottom <= innerHeight,
        animated: animations.length,
        reduce: matchMedia("(prefers-reduced-motion: reduce)").matches,
      };
    });
    assert.ok(result.passive && result.accessible && result.inside, site);
    assert.ok(
      result.error < 2,
      site + " route missed by " + result.error + "px",
    );
    assert.deepEqual(result.collisions, [], site + " obscures a control");
    assert.equal(result.visible, magnify, site);
    assert.ok(result.shared, site + " uses a different cover");
    if (result.reduce) assert.equal(result.animated, 0);
    await pin.evaluate((node) => node.blur());
    await scope.waitFor({ state: "detached" });
  }
};
