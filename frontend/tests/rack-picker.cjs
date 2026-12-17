const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  address,
  RackDial,
  rackPicker,
  transfer,
  browseFrame,
} = require("./.compiled/rack-picker.js");
const { reserved, perQuadrant, align } = require("./.compiled/extraction.js");
const { ArchiveView } = require("./.compiled/archive-view.js");

test("archive detents skip the cable column and the closed loading gate in both directions", () => {
  const dial = new RackDial();
  for (let i = -50; i <= 50; i++) {
    const slot = address(i);
    assert.ok(slot > address(i - 1));
    assert.equal(address(i + 6), slot + perQuadrant);
    assert.equal(
      reserved(((slot % perQuadrant) + perQuadrant) % perQuadrant, 0),
      false,
    );
    dial.focus(i);
    assert.equal(dial.current, i);
    for (const d of [1, -1]) {
      const previous = dial.yaw;
      dial.stepSlot(d);
      for (let n = 0; n < 60 && dial.moving; n++) dial.advance(16.67, false);
      assert.equal(dial.moving, false);
      assert.ok(Math.abs(previous - dial.yaw) < 0.4);
      assert.equal(dial.current, d > 0 ? i + 1 : i);
    }
  }
  dial.focus(0);
  dial.turn(-110);
  assert.equal(dial.current, 1);
  dial.turn(NaN);
  dial.advance(50, true);
  dial.advance(50, true);
  assert.equal(dial.position, address(1));
  dial.stepSlot(-1);
  dial.advance(1, true);
  assert.equal(dial.position, address(0));
});

function rack(t) {
  // No renderer or DOM input. Only the label painter needs a canvas.
  const old = global.document;
  t.after(() => {
    if (old === undefined) delete global.document;
    else global.document = old;
  });
  const noop = () => {};
  const brush = new Proxy(
    { createLinearGradient: () => ({ addColorStop: noop }) },
    { get: (o, k) => o[k] ?? noop },
  );
  global.document = { createElement: () => ({ getContext: () => brush }) };
  const entries = Array.from({ length: 5 }, (_, i) => ({
    slug: "entry-" + i,
    title: "Bài thứ " + i,
    minutes: 3,
  }));
  const scene = new T.Scene();
  const picker = rackPicker(
    scene,
    (i) => entries[i],
    () => entries.length,
  );
  const plates = scene.getObjectByName("Archive addresses").children;
  return { entries, picker, plates };
}

test("desktop and portrait lenses pick the real five bays, including index zero and an off-centre transfer", (t) => {
  const { picker, plates } = rack(t);
  const ray = new T.Raycaster();
  for (const aspect of [320 / 844, 390 / 844, 1360 / 820]) {
    const camera = new T.PerspectiveCamera(39, aspect, 0.1, 200);
    const view = new ArchiveView();
    for (let i = 0; i < 5; i++) {
      picker.begin(0);
      picker.draw(0, 0, false, false);
      browseFrame(camera);
      const found = new Map();
      for (const p of plates.filter((p) => p.visible)) {
        const aim = p.position.clone().project(camera);
        assert.ok(Math.abs(aim.x) < 0.93 && Math.abs(aim.y) < 0.5);
        ray.setFromCamera(aim, camera);
        found.set(picker.pick(ray), p);
      }
      assert.deepEqual([...found.keys()].sort(), [0, 1, 2, 3, 4]);
      ray.setFromCamera(new T.Vector2(0, 0), camera);
      assert.equal(picker.pick(ray), 0);
      ray.setFromCamera(new T.Vector2(0, 0.96), camera);
      assert.equal(picker.pick(ray), undefined);
      const selected = found.get(i);
      picker.select(i, false);
      assert.equal(picker.pick(ray), undefined);
      for (let ms = 0; ms < align; ms += 10) {
        picker.draw(ms, 16, false, false);
        view.frame(camera, 0, 16, true, 1);
        picker.frame(camera, 1, ms);
        const onScreen = selected.position.clone().project(camera);
        assert.ok(selected.visible);
        assert.ok(Math.abs(onScreen.x) < 0.96 && Math.abs(onScreen.y) < 0.65);
        assert.ok(onScreen.z < 1 && onScreen.z > 0);
      }
      picker.draw(align, 16, false, false);
      assert.equal(selected.parent.visible, false);
      assert.equal(transfer(align).fold, 0);
      assert.ok(Math.abs(picker.rotation(align)) < 1e-9);
    }
  }
});

test("browse supports late public posts, frozen views, and instant selection with bounded plate allocation", (t) => {
  const { picker, entries, plates } = rack(t);
  picker.begin(4);
  picker.draw(0, 0, true, false);
  const versions = plates.map((p) => p.material.map.version);
  picker.draw(0, 16, true, false);
  assert.deepEqual(
    plates.map((p) => p.material.map.version),
    versions,
  );
  entries.push(
    ...Array.from({ length: 100 }, (_, i) => ({
      slug: "community:" + i,
      title: "Bài mới",
      minutes: null,
    })),
  );
  picker.dial.stepSlot(1);
  picker.draw(0, 16, true, true);
  assert.equal(picker.focused(), 4);
  picker.draw(0, 16, true, false);
  assert.equal(picker.focused(), 5);
  assert.equal(plates.length, 9);
  picker.select(5, true);
  picker.draw(3000, 16, true, false);
  assert.equal(picker.browsing, false);
  assert.equal(picker.carrying, false);
  assert.equal(plates[0].parent.visible, false);
});
test("return to slots retraces the transfer and stays there, including a side pick and reduced motion", (t) => {
  const { picker, plates } = rack(t);
  const lens = new T.PerspectiveCamera(39, 390 / 844, 0.1, 200);
  const view = new ArchiveView();
  function sample(ms) {
    picker.draw(ms, 0, false, false);
    view.frame(lens, 0, 0, true, 1);
    picker.frame(lens, 1, ms);
    const plate = plates.find((p) => p.visible);
    return [
      ...lens.position.toArray(),
      ...lens.quaternion.toArray(),
      lens.zoom,
      picker.rotation(ms),
      ...plate.position.toArray(),
      plate.scale.x,
    ];
  }
  picker.begin(0);
  assert.equal(picker.rewinding, false);
  picker.select(4, false);
  const out = sample(420);
  picker.draw(3000, 0, false, false);
  picker.rewind(4);
  assert.ok(picker.rewinding && picker.browsing);
  assert.equal(picker.focused(), 4);
  let time = 3000;
  for (let i = 0; i < 32; i++) time = picker.rewindTime(time, 20, false);
  assert.equal(time, 696);
  time = picker.rewindTime(time, (time - 420) / 3.6, false);
  assert.deepEqual(sample(time), out);
  while (picker.rewinding) time = picker.rewindTime(time, 16, false);
  assert.equal(time, 0);
  for (let i = 0; i < 100; i++) picker.draw(time, 16, false, false);
  assert.equal(picker.focused(), 4);
  assert.equal(picker.dial.moving, false);
  assert.equal(picker.carrying, false);
  assert.equal(picker.browsing, true);
  picker.select(1, true);
  picker.rewind(1);
  assert.equal(picker.rewindTime(3000, 0, true), 0);
  picker.draw(0, 0, true, false);
  assert.equal(picker.focused(), 1);
  assert.equal(picker.rewinding, false);
  assert.equal(picker.carrying, false);
  assert.equal(picker.dial.moving, false);
});
