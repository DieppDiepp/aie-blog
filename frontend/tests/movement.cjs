const test = require("node:test");
const assert = require("node:assert/strict");
const { Walker, spawn, edge, resolve } = require("./.compiled/movement.js");
const { zones } = require("./.compiled/zones.js");
const { route } = require("./.compiled/path.js");
function valid({ x, z }) {
  assert.ok(Math.hypot(x, z) <= edge + 1e-6);
  for (const zone of zones)
    assert.ok(Math.hypot(x - zone.x, z - zone.z) >= zone.radius - 1e-6);
}
test("wall contact, movement at 30/60/120 Hz and sprint", () => {
  for (const rate of [30, 60, 120]) {
    const w = new Walker(spawn);
    w.keys.add("w");
    w.keys.add("shift");
    for (let i = 0; i < rate * 3; i++) {
      w.step(1 / rate);
      valid(w.pose);
    }
    assert.equal(w.active, "core");
    assert.equal(w.pose.z, 5.2);
    w.stop();
    w.step(1);
    assert.equal(w.speed, 0);
  }
});
test("camera-relative steering and diagonal speed", () => {
  const w = new Walker({ ...spawn, yaw: Math.PI / 2 });
  w.keys.add("w");
  for (let i = 0; i < 60; i++) w.step(1 / 60);
  assert.ok(w.pose.x < -4 && Math.abs(w.pose.z - 11) < 0.01);
  w.keys.add("a");
  w.step(0.01);
  assert.ok(w.speed <= 4.50001);
});
test("route around the core and manual override", () => {
  const w = new Walker(spawn);
  assert.ok(route(w.pose, { x: 0, z: -10 }).length > 1);
  w.walkTo({ x: 0, z: -10 });
  for (let i = 0; i < 750; i++) {
    w.step(1 / 60);
    valid(w.pose);
  }
  assert.ok(Math.abs(w.pose.z + 10) < 0.2);
  w.walkTo(spawn);
  w.stick.x = 1;
  w.step(0.03);
  assert.equal(w.goal, null);
});
test("every zone reachable from every other zone", () => {
  for (const a of zones)
    for (const b of zones) {
      const w = new Walker({ ...spawn, x: a.x * 0.7, z: a.z * 0.7 });
      w.approach(b.id);
      for (let i = 0; i < 420; i++) {
        w.step(1 / 30);
        valid(w.pose);
      }
      assert.equal(w.active, b.id, a.id + " -> " + b.id);
    }
});
test("collision at centers and deck perimeter", () => {
  for (const z of [...zones, { x: 100, z: 200 }]) {
    const p = { x: z.x, z: z.z };
    resolve(p);
    valid(p);
  }
});
