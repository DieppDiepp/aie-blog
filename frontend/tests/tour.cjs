const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  Tour,
  stops,
  skyHarbour,
  railGrade,
  railHeight,
  railRadius,
} = require("./.compiled/tour.js");
const { landing } = require("./.compiled/atlas.js");
const { withinReach } = require("./.compiled/movement.js");
const { skyway } = require("./.compiled/skyway.js");
const { lit, group, disposeScene } = require("./.compiled/parts.js");

test("every scenic stop frames the correct pavilion and lands in F range", () => {
  const t = new Tour("lab", true);
  assert.equal(t.snapshot().playing, false);
  const frozen = t.snapshot();
  t.advance(25);
  assert.equal(t.snapshot(), frozen);
  const aim = new T.Vector3();
  for (let i = -1; i <= stops.length; i++) {
    t.select(i);
    const site = stops[(i + stops.length) % stops.length];
    assert.equal(stops[t.snapshot().index], site);
    assert.equal(t.angle, -site.angle);
    t.aim(aim);
    assert.deepEqual(aim.toArray(), [site.zone.x, site.height, site.zone.z]);
    assert.equal(withinReach(landing(site.zone)), site.id);
  }
});

function windowPosition(angle) {
  const r = railRadius - 1.14;
  return new T.Vector3(
    r * Math.sin(angle),
    railHeight(angle) + 1.57,
    r * Math.cos(angle),
  );
}

test("the ring line clears every shore, with its supports matching the floating gardens", () => {
  const { deckRadius } = require("./.compiled/deck-bounds");
  const { bridges } = require("./.compiled/archipelago");
  const { clearings } = require("./.compiled/terrain");
  assert.ok(railRadius > deckRadius + 3);
  for (let i = 0; i < 9; i++) {
    const { foot, radius, scale } = skyHarbour(i);
    assert.ok(foot > railRadius + 1.5);
    assert.ok(radius - 5.3 * scale > railRadius + 1.5);
    assert.ok(Math.abs(radius - foot - 4 * scale) < 1e-6);
  }
  const tour = new Tour("core", true);
  for (const b of bridges) {
    const i = stops.findIndex((s) => s.id === b.site.id);
    tour.select(i);
    const target = new T.Vector3();
    tour.aim(target);
    const eye = windowPosition(tour.angle);
    assert.ok(Math.hypot(b.site.x, b.site.z) + b.radius < railRadius - 8);
    assert.ok(eye.y > 13);
    const ray = new T.Line3(eye, target);
    for (const p of clearings(b)) {
      const v = new T.Vector3(p.x, p.height + 5, p.z);
      const near = ray.closestPointToPoint(v, true, new T.Vector3());
      assert.ok(
        Math.hypot(near.x - p.x, near.z - p.z) > p.radius + 2,
        b.site.id,
      );
    }
  }
});

test("passenger view and shuttle share one grade even when reduced motion is paused", () => {
  const scene = new T.Scene(),
    land = group(scene);
  const p = Object.fromEntries(
    ["ivory", "ink", "orange", "glass", "copper", "grey", "amber", "white"].map(
      (k) => [k, lit(0xffffff)],
    ),
  );
  const { skyLighting } = require("./.compiled/glazing.js");
  const sky = skyLighting(new T.Texture(), new T.Vector3(1, 0, 0));
  const move = skyway(scene, land, p, sky);
  const car = scene.children.find((node) => node !== land && node.isGroup);
  const shell = car.children.find((o) => o.material.name === "Skyway cabin");
  assert.equal(shell.material.uniforms.skyAtlas, sky.skyAtlas);
  assert.equal(shell.material.uniforms.skyWeights, sky.skyWeights);
  assert.equal(car.children.length, 4, "one merged draw per finish");
  assert.equal(car.children.filter((o) => o.material.vertexColors).length, 2);
  assert.ok(
    Object.values(p).every((m) => !m.vertexColors),
    "rail paints are shared with the deck",
  );
  for (const stop of stops) {
    const a = -stop.angle;
    move(0, true, a);
    assert.equal(car.visible, false);
    const expected = new T.Vector3(
      railRadius * Math.sin(a),
      railHeight(a),
      railRadius * Math.cos(a),
    );
    assert.ok(car.position.distanceTo(expected) < 1e-10);
    assert.ok(Math.abs(car.rotation.z - railGrade(a)) < 1e-10);
    move(0, true);
    assert.equal(car.visible, true);
    assert.ok(car.position.distanceTo(expected) < 1e-10);
  }
  disposeScene(scene);
});

test("one uninterrupted orbit, no discontinuity at the seam, independent of display refresh", () => {
  const final = [];
  for (const fps of [24, 60, 144]) {
    const t = new Tour("core", false);
    let bells = 0,
      updates = 0;
    const off = t.subscribe(() => updates++);
    const before = new T.Vector3(),
      after = new T.Vector3();
    for (let i = 0; i < fps * 55; i++) {
      const a = t.angle;
      t.aim(before);
      if (t.advance(1 / fps)) bells++;
      t.aim(after);
      const da = Math.atan2(Math.sin(a - t.angle), Math.cos(a - t.angle));
      assert.ok(da > 0 && da * fps < 0.19);
      // Absolute target speed scales with the distance between islands.
      // Bound both its normalized shift and the actual passenger pan.
      assert.ok((before.distanceTo(after) * fps) / railRadius < 0.11);
      before.sub(windowPosition(a));
      after.sub(windowPosition(t.angle));
      assert.ok(before.angleTo(after) * fps < 0.22);
      assert.ok(t.snapshot().progress >= 0 && t.snapshot().progress < 1);
    }
    assert.equal(bells, 5);
    assert.ok(updates <= 420, "HUD should not refresh every frame");
    final.push(t.angle);
    const saved = t.angle;
    t.toggle();
    t.advance(987);
    t.advance(NaN);
    t.select(1.5);
    assert.equal(t.angle, saved);
    off();
    const count = updates;
    t.toggle();
    t.advance(1000);
    assert.ok(Math.abs(t.angle - saved) < 0.02);
    assert.equal(updates, count);
  }
  assert.ok(Math.max(...final) - Math.min(...final) < 1e-9);
});
test("looking through the carriage window cannot move a stop or alter the walking lens", () => {
  const ride = new Tour("core", true);
  const state = ride.snapshot();
  ride.lens.change(30);
  ride.lens.step(0, true);
  assert.equal(ride.lens.value, 1.46);
  ride.pan(10000, -10000);
  assert.equal(ride.yaw, 0.83);
  assert.equal(ride.pitch, -0.38);
  ride.pan(NaN, NaN);
  assert.equal(ride.yaw, 0.83);
  assert.equal(ride.snapshot(), state);
  ride.select(1);
  assert.deepEqual([ride.lens.value, ride.yaw, ride.pitch], [1, 0, 0]);
});
