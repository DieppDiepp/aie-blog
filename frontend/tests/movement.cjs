const test = require("node:test");
const assert = require("node:assert/strict");
const {
  Walker,
  spawn,
  edge,
  resolve,
  RUN,
  SPRINT,
} = require("./.compiled/movement.js");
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
  assert.ok(w.speed <= RUN + 1e-5);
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

test("run, sprint and dash remain consistent across refresh rates", () => {
  for (const hz of [20, 30, 60, 90, 120, 144, 165]) {
    for (const pace of [RUN, SPRINT]) {
      const w = new Walker(spawn);
      w.keys.add("d");
      if (pace === SPRINT) w.keys.add("shift");
      for (let i = 0; i < hz; i++) w.step(1 / hz);
      assert.ok(Math.abs(w.pose.x - pace * (1 - 1 / 23)) < 0.001);
    }
    const w = new Walker(spawn);
    assert.equal(w.dash(), true);
    assert.equal(w.dash(), false);
    for (let i = 0; i < hz; i++) w.step(1 / hz);
    assert.ok(Math.abs(w.pose.z - (11 - 3.96 - RUN / 32)) < 0.001);
    assert.equal(w.active, "core");
    assert.equal(w.dash(), true);
    for (let i = 0; i < hz; i++) {
      w.step(1 / hz);
      valid(w.pose);
    }
    assert.equal(w.pose.z, 5.2);
  }
});
test("dash uses movement direction, cancels auto-route and stops on blur", () => {
  const w = new Walker({ ...spawn, yaw: Math.PI / 2 });
  w.approach("desk");
  w.keys.add("d");
  w.dash();
  w.step(0.09);
  assert.equal(w.goal, null);
  assert.ok(w.pose.z < 10 && Math.abs(w.pose.x) < 1e-6);
  w.stop();
  const saved = { ...w.pose };
  w.step(0.05);
  assert.deepEqual(w.pose, saved);
  assert.equal(w.dashing, false);
});
test("interaction remains steady at the edge of reach and clears on departure", () => {
  const w = new Walker(spawn);
  for (const [z, active] of [
    [8, undefined],
    [7.7, "core"],
    [8, "core"],
    [8.3, undefined],
  ]) {
    w.pose.z = z;
    w.step(1 / 60);
    assert.equal(w.active, active);
  }
});

const { landing, itinerary, origin, magnify } = require("./.compiled/atlas.js");
test("all map landings are reachable, face their buildings and allow F", () => {
  for (const target of zones) {
    const end = landing(target);
    valid(end);
    const c = new Walker(end);
    c.step(1 / 60);
    assert.equal(c.active, target.id);
    assert.ok(
      Math.abs(Math.atan2(end.x - target.x, end.z - target.z) - end.yaw) < 1e-6,
    );
    for (const start of [spawn, ...zones.map(landing)]) {
      const { length, points } = itinerary(start, target);
      assert.ok(Number.isFinite(length) && length >= 0);
      points.forEach(valid);
      const w = new Walker(start);
      w.walkTo(end);
      for (let i = 0; i < 240; i++) {
        w.step(1 / 30);
        valid(w.pose);
      }
      assert.equal(w.active, target.id);
      assert.ok(Math.hypot(w.pose.x - end.x, w.pose.z - end.z) < 0.2);
    }
  }
});
test("map zoom keeps the pointer anchored and resets within bounds", () => {
  const a = magnify(origin, 1.5, 70, -80, 800);
  assert.deepEqual(a, { x: -35, y: 40, zoom: 1.5 });
  assert.equal(magnify(a, 20, 0, 0, 800).zoom, 3.4);
  assert.deepEqual(magnify(a, 0.5, 70, -80, 800), origin);
});
test("holding right mouse maintains sprint after one dash, release returns to running", () => {
  const w = new Walker(spawn);
  w.keys.add("d");
  w.keys.add("rmb");
  w.dash();
  for (let i = 0; i < 40; i++) w.step(1 / 60);
  assert.ok(Math.abs(w.speed - SPRINT) < 0.01);
  w.keys.delete("rmb");
  for (let i = 0; i < 25; i++) w.step(1 / 60);
  assert.ok(Math.abs(w.speed - RUN) < 0.01);
});
