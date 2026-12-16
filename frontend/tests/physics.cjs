const test = require("node:test");
const assert = require("node:assert/strict");
const {
  gravity,
  flight,
  sample,
  layout,
  point,
} = require("./.compiled/physics.js");
function near(a, b) {
  assert.ok(Math.abs(a - b) < 1e-8, a + " != " + b);
}
test("an educational ball toss starts and ends at ground; the apex has zero vertical velocity", () => {
  const f = flight(45, 20);
  near(f.distance, 400 / 9.81);
  near(f.height, 100 / 9.81);
  assert.equal(gravity, 9.81);
  for (const a of [10, 25, 38, 45, 65, 80]) {
    const f = flight(a, 35),
      mid = sample(f, f.duration / 2);
    near(mid.vy, 0);
    near(mid.x, f.distance / 2);
    near(mid.y, f.height);
    near(sample(f, -1).x, 0);
    near(sample(f, f.duration + 1).x, f.distance);
    assert.equal(sample(f, f.duration + 1).y, 0);
    near(f.distance, flight(90 - a, 35).distance);
    for (const rate of [30, 60, 120]) {
      for (let frame = 0; frame <= rate * 2; frame++) {
        const t = (frame / (rate * 2)) * f.duration,
          p = sample(f, t);
        near(p.y, sample(f, f.duration - t).y);
        near(p.vy ** 2 + f.vx ** 2 + 2 * gravity * p.y, f.speed ** 2);
      }
    }
  }
});
test("comparison keeps a common origin and uniform scale at every slider limit", () => {
  for (const a of [10, 38, 80])
    for (const v of [10, 35])
      for (const b of [10, 45, 80])
        for (const w of [10, 35]) {
          const f = flight(a, v),
            other = flight(b, w),
            fit = layout(f, other);
          assert.deepEqual(layout(other, f), fit);
          assert.deepEqual(point(f, fit, 0), point(other, fit, 0));
          for (const q of [f, other]) {
            const end = point(q, fit, q.duration),
              top = point(q, fit, q.duration / 2);
            assert.ok(
              fit.left >= -5.600001 && end.x <= 5.600001 && top.y <= 4.700001,
            );
            near((end.x - fit.left) / q.distance, top.y / q.height);
          }
        }
});
