const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  defaults,
  walkOptions,
  loadOptions,
  saveOptions,
  displayLimit,
  composeWalk,
} = require("./.compiled/walk-options");
test("walk preferences recover from damaged data and denied storage", (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  let json;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem() {
        return json;
      },
      setItem(k, v) {
        json = v;
      },
    },
  });
  for (json of [
    "null",
    "false",
    "{",
    "[]",
    '{"inverted":"true","framing":"x","sensitivity":false,"tap":1}',
  ])
    assert.deepEqual(loadOptions(), defaults);
  assert.deepEqual(walkOptions({ sensitivity: NaN }), defaults);
  assert.equal(walkOptions({ sensitivity: 250 }).sensitivity, 180);
  assert.equal(walkOptions({ sensitivity: -40 }).sensitivity, 40);
  const value = {
    ...defaults,

    sensitivity: 140,
    inverted: true,
    labels: false,
    tap: false,
    steady: true,
    quality: "light",
    framing: "left",
  };
  for (const avatar of ["male", "female"]) {
    json = JSON.stringify({ ...value, avatar });
    assert.deepEqual(
      loadOptions(),
      value,
      "discard the obsolete selection only",
    );
  }
  assert.ok(saveOptions(value));
  assert.deepEqual(loadOptions(), value);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("deny");
    },
  });
  assert.deepEqual(loadOptions(), defaults);
  assert.equal(saveOptions(value), false);
  assert.deepEqual(loadOptions(), value);
});
test("shoulder framing preserves camera position, picking and the centered default across rotations", () => {
  const camera = new T.PerspectiveCamera(53, 1, 0.1, 200);
  camera.position.set(0, 2, 7);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const ray = new T.Raycaster();
  for (const [w, h] of [
    [390, 844],
    [1360, 820],
    [568, 320],
  ]) {
    for (const frame of ["left", "right", "center"]) {
      composeWalk(camera, frame, w, h);
      const p = new T.Vector3(0, 1, 0);
      const q = p.clone().project(camera);
      assert.equal(
        Math.sign(q.x),
        frame === "left" ? -1 : frame === "right" ? 1 : 0,
      );
      assert.ok(Math.abs(q.x) < 0.3);
      ray.setFromCamera(new T.Vector2(q.x, q.y), camera);
      assert.ok(ray.ray.distanceToPoint(p) < 0.00001);
      assert.deepEqual(camera.position.toArray(), [0, 2, 7]);
    }
  }
  for (const touch of [true, false]) {
    const lite = displayLimit("light", touch),
      base = displayLimit("auto", touch),
      sharp = displayLimit("sharp", touch);
    assert.ok(lite.cap < base.cap && base.cap < sharp.cap);
    assert.ok(lite.pixels < base.pixels && base.pixels < sharp.pixels);
  }
});
