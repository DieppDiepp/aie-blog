const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { cloudWhale } = require("./.compiled/cloud-whale.js");
test("a single distant whale surfaces intermittently, stays outside the deck and pauses for reduced motion", () => {
  const scene = new T.Scene();
  const advance = cloudWhale(scene, {
    skyWeights: { value: new T.Vector3(1, 0, 0) },
  });
  assert.equal(scene.children.length, 1);
  const [w] = scene.children;
  assert.ok(w.geometry.index.count / 3 < 1200);
  assert.equal(w.visible, false);
  advance(9, true);
  advance(4, false);
  assert.equal(w.visible, false);
  advance(8.5, false);
  assert.ok(w.visible && w.position.y > 16);
  const first = w.position.clone();
  advance(42, true);
  assert.equal(w.visible, false);
  advance(0, false);
  assert.deepEqual(w.position, first);
  advance(10, false);
  assert.equal(w.visible, false);
  advance(77, false);
  assert.ok(w.visible && w.position.distanceTo(first) > 90);
  for (let i = 0; i < 900; i++) {
    advance(0.1, false);
    if (w.visible) assert.ok(Math.hypot(w.position.x, w.position.z) > 70);
  }
});
