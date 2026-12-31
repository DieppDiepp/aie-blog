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

test("rapid pans and train motion share the walking frame limit without slowing the route or dropping the last drag", () => {
  const { TourClock } = require("./.compiled/cadence");
  for (const hz of [60, 90, 120, 144, 240]) {
    for (const quality of ["auto", "light", "sharp"]) {
      for (const train of [false, true]) {
        const clock = new TourClock(),
          camera = new Tour("desk", false, !train);
        const duration = 10,
          step = 1000 / hz;
        const reference = new Tour("desk", false, !train);
        for (let i = 0; i < hz * duration; i++) reference.advance(1 / hz);
        const count = hz * duration;
        let paints = 0,
          seconds = 0;
        for (let i = 0; i <= count; i++) {
          if (!train) {
            camera.pan(5, 0);
            clock.adjust();
          }
          const dt = clock.tick(
            i * step,
            i ? step : 0,
            quality,
            !i,
            train,
            train ? 0 : 24,
          );
          if (!train) assert.equal(clock.interval, 0);
          if (dt < 0) {
            assert.equal(clock.wait, 0);
            continue;
          }
          camera.advance(dt);
          paints++;
          seconds += dt;
        }
        if (quality === "sharp") assert.equal(paints, count + 1);
        if (quality === "auto") {
          const rate = hz <= 90 ? hz : hz === 240 ? 80 : hz / 2;
          assert.equal(paints, duration * rate + 1);
        }
        if (quality === "light") assert.ok(paints <= duration * 53 + 1);
        assert.ok(Math.abs(seconds - duration) < 0.04);
        assert.ok(Math.abs(camera.angle - reference.angle) < 0.01);
        if (!train)
          assert.ok(Math.abs(camera.yaw - (count + 1) * 5 * 0.0031) < 1e-8);
      }
    }
  }
});
test("the last camera change survives a skipped frame and returns to a sharp, quiet view", () => {
  const { TourClock } = require("./.compiled/cadence");
  const clock = new TourClock();
  for (const rate of [0, 12, 24]) {
    clock.reset();
    assert.equal(clock.tick(0, 0, "auto", true, false, rate), 0);
    clock.adjust();
    assert.ok(clock.tick(1000, 1000, "auto", false, false, rate) >= 0);
    assert.equal(clock.interval, 0);
    clock.adjust();
    assert.equal(clock.tick(1006, 6, "auto", false, false, rate), -1);
    assert.equal(clock.wait, 0);
    // No further input comes in. Repaint at the next eligible refresh.
    assert.equal(
      clock.tick(1012, 6, "auto", false, false, rate),
      rate ? 0.012 : 0,
    );
    assert.equal(clock.moving, true);
    assert.ok(clock.wait > 0 && clock.wait <= 151);
    assert.ok(clock.tick(1170, 158, "auto", false, false, rate) >= 0);
    assert.equal(clock.moving, false);
    assert.equal(clock.interval, 0);
    if (!rate) assert.equal(clock.wait, Infinity);
    else assert.ok(clock.wait > 0 && clock.wait <= 1000 / rate + 1e-8);
  }
});
test("a resize bypasses the tour limit, and a blurred train or zoom parks until focus", () => {
  const { TourClock } = require("./.compiled/cadence");
  const clock = new TourClock();
  assert.equal(clock.tick(0, 0, "auto", true, true, 0), 0);
  assert.equal(clock.tick(4, 4, "auto", false, true, 0), -1);
  assert.equal(clock.tick(8, 4, "auto", true, true, 0), 0.008);
  assert.equal(clock.tick(24, 16, "auto", false, true, 0), 0.016);
  assert.equal(clock.interval, 16);
  assert.equal(clock.tick(40, 16, "auto", false, false, 0), 0);
  assert.equal(clock.wait, Infinity);
  assert.equal(clock.tick(8000, 7960, "auto", true, true, 0), 0);
  assert.equal(clock.interval, 0);
  assert.equal(clock.wait, 0);
  clock.reset();
  assert.equal(clock.tick(24000, 16000, "auto", true, false, 24), 0);
  assert.equal(clock.interval, 0);
});
test("the scenic flight loops above all five landmarks, independent of frame budget, without ticket updates", () => {
  for (const fps of [12, 24, 60]) {
    const flight = new Tour("core", false, true);
    const eye = new T.Vector3(),
      aim = new T.Vector3(),
      dir = new T.Vector3();
    flight.eye(eye);
    const start = eye.clone(),
      previous = eye.clone();
    const last = new T.Vector3();
    flight.aim(last);
    last.sub(eye);
    const unsubscribe = flight.subscribe(() =>
      assert.fail("AFK should not animate the HUD"),
    );
    let arrivals = 0;
    for (let i = 1; i <= 180 * fps; i++) {
      if (flight.advance(1 / fps)) arrivals++;
      flight.eye(eye);
      flight.aim(aim);
      dir.subVectors(aim, eye);
      assert.ok(eye.y >= 26 && eye.y <= 48);
      assert.ok(eye.y > railHeight(flight.angle) + 6);
      assert.ok(dir.length() > 35 && dir.length() < 150);
      assert.ok(previous.distanceTo(eye) * fps < 8, "camera speed");
      assert.ok(last.angleTo(dir) * fps < 0.09, "camera pan");
      previous.copy(eye);
      last.copy(dir);
    }
    unsubscribe();
    assert.ok(eye.distanceTo(start) < 1e-7);
    assert.ok(aim.distanceTo(new T.Vector3(0, stops[0].height, 0)) < 1e-7);
    assert.ok(arrivals === 4 || arrivals === 5, "last frame can round down");
    for (const [i, stop] of stops.entries()) {
      flight.select(i);
      flight.eye(eye);
      flight.aim(aim);
      assert.deepEqual(aim.toArray(), [stop.zone.x, stop.height, stop.zone.z]);
      assert.ok(Math.hypot(eye.x, eye.z) > railRadius - 9);
    }
  }
});

test("the aerial view opens over the traveller's island, even away from its entrance", () => {
  const { scenicStart } = require("./.compiled/tour");
  for (const { id, zone } of stops) {
    assert.equal(scenicStart({ x: zone.x + 11, z: zone.z - 17 }), id);
  }
});
test("scenic idle starts only after a continuous quiet minute and a half", () => {
  const { ScenicIdle } = require("./.compiled/tour");
  const clock = new ScenicIdle();
  let now = 0;
  function almost() {
    for (let i = 0; i < 180; i++) {
      assert.equal(clock.ready(now, true), false);
      now += 500;
    }
  }
  almost();
  clock.reset(); // input
  almost();
  assert.equal(clock.ready(now, false), false); // held key, active walk or overlay
  almost();
  now += 300000; // sleep
  almost();
  assert.equal(clock.ready(now, true), true);
  assert.equal(clock.ready(now, false), false);
  assert.equal(clock.ready(now + 100, true), false);
});

test("scenic frames park without focus or with motion reduction, then resume without a jump", () => {
  const { scenicRate } = require("./.compiled/tour");
  const { PreviewClock } = require("./.compiled/cadence");
  const clock = new PreviewClock();
  const still = new Tour("sky", true, true);
  const angle = still.angle;
  still.advance(180);
  assert.equal(angle, still.angle);
  assert.equal(scenicRate(still.snapshot().playing, true, false), 0);
  assert.equal(scenicRate(true, false, false), 0);
  for (const light of [false, true]) {
    clock.reset();
    const rate = scenicRate(true, true, light);
    assert.equal(rate, light ? 12 : 24);
    let painted = 0;
    for (let i = 0; i < 1440; i++)
      if (clock.tick((i * 1000) / 144, false, false, rate) >= 0) painted++;
    assert.equal(painted, rate * 10);
    assert.equal(clock.tick(10001, false, false, 0), -1);
    assert.equal(clock.wait, Infinity);
    assert.equal(clock.tick(50000, true, false, rate), 0);
  }
});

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
  assert.equal(car.children.length, 1, "all six cabin finishes share one draw");
  assert.equal(shell.material.fog, true);
  const { attributes, index } = shell.geometry;
  const { position, normal, finish } = attributes;
  const bytes = Object.values(attributes).reduce(
    (n, attr) => n + attr.array.byteLength,
    index.array.byteLength,
  );
  assert.ok(bytes <= 24000, "cabin mesh " + bytes);
  assert.ok(position.isFloat16BufferAttribute);
  shell.geometry.computeBoundingBox();
  const { min, max } = shell.geometry.boundingBox;
  assert.ok(Math.abs(min.x + 5.3) < 0.01 && Math.abs(max.x - 5.1) < 0.01);
  assert.ok(max.y > 2.26 && max.y < 2.36 && min.y < 0);
  assert.equal(index.count, 2724, "retain the windows, wheels, vents and lamps");
  assert.equal(finish.itemSize, 1);
  assert.ok(finish.array instanceof Uint8Array);
  assert.equal(finish.count, position.count);
  assert.equal(normal.count, position.count);
  assert.ok(normal.array instanceof Int16Array && normal.normalized);
  assert.equal(attributes.uv, undefined);
  assert.deepEqual([...new Set(finish.array)].sort(), [0, 1, 2, 3, 4, 5]);
  for (let i = 0; i < index.count; i += 3) {
    const id = finish.getX(index.getX(i));
    assert.equal(finish.getX(index.getX(i + 1)), id);
    assert.equal(finish.getX(index.getX(i + 2)), id);
  }
  const paint = shell.material.uniforms.livery.value;
  ["ivory", "ink", "orange", "white", "amber"].forEach((key, i) =>
    assert.equal(paint[i], p[key].color),
  );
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
test("the cinematic camera accepts repeated swipes without treating drags or pinches as exit taps", () => {
  const { OrbitGesture } = require("./.compiled/lens");
  const shot = new Tour("core", false, true);
  let exits = 0;
  const pan = new OrbitGesture(
    (x, y) => shot.pan(x, y),
    (k) => shot.lens.change(k),
    () => exits++,
  );
  for (let n = 0; n < 20; n++) {
    pan.begin(1, 10, 100, 12);
    pan.move(1, 330, 100);
    pan.end(1, 330, 100, 230);
  }
  assert.ok(shot.yaw > Math.PI * 6);
  pan.begin(1, 10, 100, 301);
  pan.begin(2, 210, 100, 302);
  pan.move(2, 310, 100);
  pan.end(2, 310, 100, 440);
  pan.end(1, 10, 100, 451);
  assert.equal(exits, 0);
  assert.ok(shot.lens.zoom > 1);
  shot.center();
  assert.equal(shot.yaw, 0);
  pan.begin(3, 90, 90, 500);
  pan.end(3, 90, 90, 610);
  assert.equal(exits, 1);
});

test("looking through the carriage window cannot move a stop or alter the walking lens", () => {
  const ride = new Tour("core", true);
  const state = ride.snapshot();
  ride.lens.change(30);
  ride.lens.step(0, true);
  assert.equal(ride.lens.value, 1.46);
  ride.pan(10000, -10000);
  assert.ok(ride.yaw > 3 * Math.PI * 2);
  assert.equal(ride.tilt(-0.2), -1.49);
  const angle = ride.yaw;
  ride.pan(NaN, NaN);
  assert.equal(ride.yaw, angle);
  ride.pan(-20000, 10000);
  assert.ok(Math.abs(ride.yaw + angle) < 1e-9);
  assert.ok(ride.tilt(-0.18) < Math.PI / 2);
  assert.equal(ride.snapshot(), state);
  ride.select(1);
  assert.deepEqual([ride.lens.value, ride.yaw, ride.pitch], [1, 0, 0]);
});
