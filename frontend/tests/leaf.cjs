const assert = require("node:assert/strict");
const test = require("node:test");
const T = require("three");
const { relic } = require("./.compiled/relic.js");
const { inGrove, grove, leafOrder } = require("./.compiled/grove.js");
const { landing } = require("./.compiled/atlas.js");
const { Walker, spawn } = require("./.compiled/movement.js");
test("grove is reachable on foot and keeps its own interaction band", () => {
  const w = new Walker(spawn);
  assert.ok(!inGrove(w.pose, false));
  const end = landing(grove);
  assert.ok(inGrove(end, false));
  w.walkTo(end);
  for (let i = 0; i < 500 && w.goal; i++) w.step(1 / 60);
  assert.equal(w.goal, null);
  assert.equal(w.active, undefined);
  assert.ok(inGrove(w.pose, false));
  assert.ok(inGrove({ x: 0, z: -22.3 }, false));
  assert.ok(!inGrove({ x: 0, z: -13.2 }, false));
  assert.ok(inGrove({ x: 0, z: -13.2 }, true));
});
test("leaves rotate by day within reading status and ignore disabled history", () => {
  const stories = ["a", "b", "c", "community:8"].map((slug) => ({
    slug,
    title: slug,
    minutes: 1,
  }));
  const log = {
    enabled: true,
    marks: [
      { slug: "b", percent: 100 },
      { slug: "a", percent: 38 },
      { slug: "unpublished", percent: 12 },
    ],
  };
  const today = new Date(2026, 11, 17, 1),
    later = new Date(2026, 11, 17, 23),
    tomorrow = new Date(2026, 11, 18, 1);
  const a = leafOrder(stories, log, today);
  assert.deepEqual(a, leafOrder(stories, log, later));
  assert.notEqual(a[0].entry, leafOrder(stories, log, tomorrow)[0].entry);
  assert.deepEqual(
    a.map((item) => item.percent),
    [undefined, undefined, 38, 100],
  );
  assert.equal(a[2].entry.slug, "a");
  assert.equal(a[3].entry.slug, "b");
  assert.equal(stories[0].slug, "a");
  assert.deepEqual(
    leafOrder(stories, { ...log, enabled: false }, today),
    leafOrder(stories, { enabled: true, marks: [] }, today),
  );
  assert.deepEqual(leafOrder([], log, today), []);
});
test("the full turn clears the dial and all parts fit the projected viewport", () => {
  const scene = new T.Scene(),
    model = relic(scene);
  const mount = scene.children[0],
    [leaf, dial] = mount.children;
  assert.ok(!mount.visible);
  assert.ok(leaf.children.length + dial.children.length <= 15);
  for (const [aspect, x, y, size] of [
    [1360 / 820, -0.48, 0, 0.68],
    [390 / 844, 0, 0.48, 0.32],
    [480 / 320, -0.48, 0.06, 0.68],
  ]) {
    model.place(x, y, size);
    model.choose(1, -1);
    assert.ok(model.moving);
    const lens = model.render(aspect, 0.01, true);
    assert.ok(!model.moving);
    for (let step = 0; step < 36; step++) {
      model.turn(Math.PI / 18);
      model.render(aspect, 0, false);
      scene.updateMatrixWorld(true);
      const a = new T.Box3().setFromObject(leaf, true),
        b = new T.Box3().setFromObject(dial, true);
      assert.ok(!a.isEmpty() && !b.isEmpty());
      const mid = dial.getWorldPosition(new T.Vector3()).project(lens);
      assert.ok(Math.abs(mid.x - x) < 1e-6 && Math.abs(mid.y - y) < 1e-6);
      const plane = dial.position.z + 0.09 * dial.scale.x;
      for (const mesh of leaf.children) {
        const position = mesh.geometry.getAttribute("position");
        const pt = new T.Vector3();
        for (let i = 0; i < position.count; i += 4) {
          pt.fromBufferAttribute(position, i).applyMatrix4(leaf.matrix);
          assert.ok(pt.z > plane, "leaf cut into the dial");
          pt.applyMatrix4(mount.matrixWorld).project(lens);
          assert.ok(Math.abs(pt.x) < 1 && Math.abs(pt.y) < 1);
        }
      }
    }
  }
  model.choose(2, 1);
  model.render(1, 0.1, false);
  assert.ok(model.moving);
  for (let i = 0; i < 8; i++) model.render(1, 0.1, false);
  assert.ok(!model.moving);
  model.hide();
  assert.equal(mount.visible, false);
});
