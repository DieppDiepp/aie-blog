const test = require("node:test");
const assert = require("node:assert/strict");
const {
  maxMarks,
  loadMarks,
  bearingFor,
  marksKey,
  updateMarks,
  markTitle,
} = require("./.compiled/map-marks.js");
const { perimeter } = require("./.compiled/deck-bounds.js");
const { bridges } = require("./.compiled/archipelago.js");
const { gardenPlan } = require("./.compiled/map-gardens.js");
const { radarScale, radarUnit } = require("./.compiled/wayfinding.js");
const { focusOnMap, toAtlas, landing } = require("./.compiled/atlas.js");
const { RouteCamera } = require("./.compiled/boom.js");
const { Walker, spawn } = require("./.compiled/movement.js");

test("mini-map trails and water follow the atlas within half a pixel on the largest chart", () => {
  const px = 1.16 * radarScale * radarUnit;
  const points = (s) =>
    Array.from(s.matchAll(/(-?\d+\.?\d*)[ ,](-?\d+\.?\d*)/g), (m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
  function compare(full, compact) {
    assert.ok(compact.length > 0);
    assert.equal(full.length, 2 * compact.length - 1);
    for (const [i, [x, z]] of full.entries()) {
      const a = compact[Math.floor(i / 2)];
      const b = compact[Math.ceil(i / 2)];
      const error = Math.hypot(x - (a[0] + b[0]) / 2, z - (a[1] + b[1]) / 2);
      assert.ok(error * px < 0.5, "projection error " + error * px);
    }
  }
  for (const b of bridges) {
    const atlas = gardenPlan(b, "atlas");
    const mini = gardenPlan(b, "radar");
    assert.equal(mini.start, atlas.start);
    const [ring, forks] = atlas.trail.split("Z");
    const [outline, paths] = mini.trail.split("Z");
    compare(points(ring), points(outline));
    const lake = points(atlas.shore);
    const pond = points(mini.shore);
    compare([...lake, lake[0]], [...pond, pond[0]]);
    const controls = points(forks);
    const copy = points(paths);
    assert.equal(controls.length, 6 * atlas.marks.length);
    assert.equal(controls.length, copy.length);
    for (const [i, [x, z]] of controls.entries())
      assert.ok(Math.hypot(x - copy[i][0], z - copy[i][1]) * px < 0.5);
    assert.ok(mini.trail.length + mini.shore.length < 600);
  }
});

function storage(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const items = new Map();
  const store = {
    getItem: (key) => items.get(key),
    setItem: (key, value) => items.set(key, value),
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: store,
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  return store;
}
const mark = (key = "garden", bearing = 315) => ({
  id: "pin",
  x: 3,
  z: -16,
  mark: { key, name: "Hiên phía bắc", stamp: 2, bearing },
});
test("atlas loads trusted coordinates only, deduplicates keys and strips route metadata", (t) => {
  const s = storage(t);
  const a = mark();
  s.setItem(
    marksKey,
    JSON.stringify([
      null,
      {},
      [],
      { ...a, x: "3" },
      { ...a, z: 0 },
      { ...a, x: perimeter + 1 },
      { ...a, mark: { ...a.mark, stamp: 4 } },
      mark("space key"),
      mark("one", -1),
      mark("two", 360),
      mark("five", 1.5),
      { ...a, mark: { ...a.mark, name: " ".repeat(4) } },
      { ...a, mark: { ...a.mark, name: "a".repeat(31) } },
      { ...a, host: { yaw: 0 }, grove: true, id: "core", site: "lab" },
      a,
    ]),
  );
  assert.deepEqual(loadMarks(), [a]);
  assert.equal(markTitle("   Góc   ảnh  "), "Góc ảnh");
  assert.equal(markTitle("a" + String.fromCharCode(8238) + "b"), "ab");
  s.setItem(marksKey, "junk");
  assert.deepEqual(loadMarks(), []);
  assert.equal(updateMarks(null, a).ok, true);
  assert.deepEqual(loadMarks(), [a]);
});
test("a saved mark at each outer shore stays on the chart and centres on small screens", (t) => {
  storage(t);
  for (const { site, radius } of bridges) {
    const point = {
      ...mark(site.id),
      x: site.x + Math.sign(site.x) * (radius - 0.6),
      z: site.z,
    };
    assert.ok(updateMarks(null, point).ok);
    assert.deepEqual(loadMarks()[0], point);
    for (const size of [320, 1120]) {
      const view = focusOnMap(point, 1, size);
      const offset = (a) => ((toAtlas(a) - 500) * size * view.zoom) / 1000;
      assert.ok(Math.abs(view.x + offset(point.x)) < 1e-6);
      assert.ok(Math.abs(view.y + offset(point.z)) < 1e-6);
      assert.ok(view.zoom <= 3.4);
    }
  }
});
test("editing one mark preserves another tab's additions, declines stale edits and respects the limit", (t) => {
  const s = storage(t);
  const a = mark();
  s.setItem("aie.atlas.saved", '["desk"]');
  assert.ok(updateMarks(null, a).ok);
  assert.ok(updateMarks(null, mark("sun")).ok);
  assert.ok(updateMarks(a, mark("garden", 90)).ok);
  assert.equal(updateMarks(a, null).ok, false);
  assert.equal(updateMarks(a, mark("garden", 270)).ok, false);
  assert.deepEqual(loadMarks(), [mark("sun"), mark("garden", 90)]);
  assert.ok(updateMarks(mark("garden", 90), null).ok);
  assert.equal(updateMarks(a, mark("garden", 20)).ok, false);
  for (let i = 1; i < maxMarks; i++)
    assert.ok(updateMarks(null, mark("a-" + i)).ok);
  assert.equal(updateMarks(null, mark("overflow")).ok, false);
  assert.equal(loadMarks().length, maxMarks);
  assert.ok(updateMarks(mark("sun"), mark("sun", 180)).ok);
  assert.equal(s.getItem("aie.atlas.saved"), '["desk"]');
});
test("denied storage and full disks never claim success or drop an existing mark", (t) => {
  const s = storage(t);
  assert.ok(updateMarks(null, mark()).ok);
  s.setItem = () => {
    throw Error("blocked");
  };
  assert.equal(updateMarks(mark(), null).ok, false);
  assert.deepEqual(loadMarks(), [mark()]);
  s.getItem = () => {
    throw Error("blocked");
  };
  assert.deepEqual(loadMarks(), []);
  assert.equal(updateMarks(null, mark("x")).ok, false);
});
test("teleport and guided walking respect saved bearings, reduced motion and manual camera ownership", () => {
  for (const degrees of [0, 1, 45, 90, 135, 180, 225, 270, 315, 359]) {
    const end = landing(mark("c", degrees));
    assert.equal(bearingFor(end.yaw), degrees);
    assert.equal(bearingFor(end.yaw + 8 * Math.PI), degrees);
    for (const reduced of [false, true]) {
      const w = new Walker(spawn);
      const camera = new RouteCamera();
      camera.begin(end);
      w.walkTo(end);
      for (let i = 0; i < 540; i++) {
        w.pose.yaw = camera.step(w, w.pose.yaw, 1 / 60, reduced);
        w.step(1 / 60);
      }
      assert.ok(Math.hypot(w.pose.x - end.x, w.pose.z - end.z) < 0.15);
      assert.equal(bearingFor(w.pose.yaw), reduced ? 0 : degrees);
      camera.begin(end);
      assert.equal(camera.release(), true);
      assert.equal(camera.release(), false);
      assert.equal(camera.step(w, 2.2, 1 / 60, false), 2.2);
    }
  }
});
