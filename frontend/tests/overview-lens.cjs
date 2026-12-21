const assert = require("node:assert/strict");

module.exports = async function checkLens(page) {
  for (const site of ["desk", "lab", "sky", "plaza", "core"]) {
    const pin = page.locator('.st-pin[data-site="' + site + '"]');
    await pin.evaluate((node) => node.focus({ preventScroll: true }));
    const scope = page.locator('.ov-optics[data-target="' + site + '"]');
    await scope.waitFor();
    assert.equal(await scope.locator("path").count(), 3);
    const result = await scope.evaluate((node) => {
      const lens = node.querySelector(".ov-loupe");
      const cs = getComputedStyle(lens);
      const r = lens.getBoundingClientRect();
      return {
        passive: cs.pointerEvents === "none",
        accessible: node.getAttribute("aria-hidden") === "true",
        visible: r.width > 0,
        inside:
          r.left >= 0 &&
          r.right <= innerWidth &&
          r.top >= 0 &&
          r.bottom <= innerHeight,
        animated: node.getAnimations({ subtree: true }).length,
        reduce: matchMedia("(prefers-reduced-motion: reduce)").matches,
      };
    });
    assert.ok(result.passive && result.accessible && result.inside, site);
    if (page.viewportSize().width === 1440) assert.ok(result.visible);
    if (result.reduce) assert.equal(result.animated, 0);
    await pin.evaluate((node) => node.blur());
    await scope.waitFor({ state: "detached" });
  }
};
