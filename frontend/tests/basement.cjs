const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { basement } = require("./.compiled/basement");
const { archive } = require("./.compiled/core");
const { disposeScene } = require("./.compiled/parts");

function setup(t, aspect = 1.6, inside = false) {
  const state = { maps: 0, released: 0, surface: 0, underground: 0 };
  let time = 0;
  // Each construction step consumes the frame budget, regardless of CPU speed.
  t.mock.method(performance, "now", () => (time += 5));
  t.mock.method(T.TextureLoader.prototype, "load", () => new T.Texture());
  t.mock.method(T.PMREMGenerator.prototype, "fromEquirectangular", () => {
    state.maps++;
    return {
      texture: new T.Texture(),
      dispose() {
        state.released++;
      },
    };
  });
  t.mock.method(T.PMREMGenerator.prototype, "dispose", () => {});
  const document = global.document;
  t.after(() => {
    if (document) global.document = document;
    else delete global.document;
  });
  const ink = new Proxy(
    {
      measureText: (s) => ({ width: s.length * 15 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    { get: (o, k) => o[k] ?? (() => {}) },
  );
  global.document = { createElement: () => ({ getContext: () => ink }) };
  const plaza = new T.Scene(),
    surface = new T.PerspectiveCamera(60, aspect, 0.1, 200);
  surface.position.set(2, 1.8, 10);
  if (inside) surface.position.set(0, 1.7, 2.3);
  surface.lookAt(0, 1.8, 0);
  surface.updateMatrixWorld();
  const entries = Array.from({ length: 5 }, (_, i) => ({
    title: "Station " + i,
    date: "2026-09-04",
    tags: ["CPU"],
    slug: "item-" + i,
    description: "Test",
  }));
  const sound = { play() {}, silence() {} };
  const renderer = {
    toneMapping: T.NoToneMapping,
    toneMappingExposure: 1,
    autoClear: true,
    compile() {},
    render(scene, camera) {
      if (scene === plaza) {
        state.surface++;
        return;
      }
      assert.ok(room.machine?.browsing, "partial hall reached the lens");
      assert.ok(scene.getObjectByName("Archive addresses"));
      state.hall = scene;
      state.underground++;
      scene.updateMatrixWorld();
      scene.onBeforeRender(this, scene, camera);
    },
  };
  const room = basement(
    renderer,
    plaza,
    surface,
    sound,
    () => entries,
    () => {},
    3,
  );
  return { room, state, renderer, entries, sound, surface };
}

test("F gives the deck its first frame before assembly and Escape releases a partially built vault", (t) => {
  const { room, state } = setup(t);
  assert.equal(room.machine, null);
  room.render(0, 0, false);
  assert.equal(state.maps, 0);
  assert.equal(state.surface, 1);
  for (let i = 1; i <= 9; i++) room.render(i * 16, 16, false);
  assert.equal(state.maps, 1);
  assert.equal(room.machine, null);
  room.ascend();
  for (let i = 10; i < 22 && !room.outside; i++) room.render(i * 16, 16, false);
  assert.ok(room.outside);
  assert.equal(room.machine, null);
  assert.equal(state.underground, 0);
  room.dispose();
  assert.equal(state.released, 1);
});

test("portrait descent finishes before the lip and matches every geometry buffer of the direct archive", (t) => {
  const { room, state, entries, sound, renderer } = setup(t, 0.47);
  for (let i = 0; i < 220; i++) {
    room.render(i * 16, i ? 16 : 0, false);
    if (room.machine) break;
  }
  assert.equal(state.underground, 0);
  assert.equal(room.machine.focused, 3);
  for (let i = 1; i <= 220 && room.moving; i++)
    room.render(500 + i * 16, 16, false);
  assert.ok(!room.moving && state.underground > 0);
  const direct = new T.Scene(),
    camera = new T.PerspectiveCamera(39, 0.47, 0.1, 200);
  const machine = archive(
    direct,
    camera,
    sound,
    (i) => entries[i],
    () => {},
    () => entries.length,
  );
  machine.beginBrowse(3);
  machine.render(0, 0, false);
  direct.updateMatrixWorld();
  direct.onBeforeRender(renderer, direct, camera);
  assert.ok(camera.position.distanceTo(room.camera.position) < 1e-6);
  assert.equal(camera.zoom, room.camera.zoom);
  function buffers(scene) {
    const all = [];
    scene.traverse((o) => {
      if (o.isMesh)
        for (const a of [
          ...Object.values(o.geometry.attributes),
          o.geometry.index,
        ])
          if (a) all.push(a.array);
    });
    return all;
  }
  assert.deepEqual(buffers(state.hall), buffers(direct));
  disposeScene(direct);
  room.ascend();
  room.skip();
  room.render(5000, 0, false);
  assert.ok(room.outside);
  room.dispose();
  assert.equal(renderer.toneMapping, T.NoToneMapping);
  assert.equal(renderer.toneMappingExposure, 1);
  assert.equal(state.released, 1);
});

for (const mode of ["skip", "reduced motion", "starting over the well"]) {
  test(
    mode + " exposes a complete rack in the first underground frame",
    (t) => {
      const { room, state } = setup(t, 1.6, mode === "starting over the well");
      if (mode === "skip") room.skip();
      room.render(0, 0, mode === "reduced motion");
      assert.equal(state.underground, 1);
      assert.equal(room.machine.focused, 3);
      assert.equal(state.maps, 1);
      room.dispose();
      assert.equal(state.released, 1);
    },
  );
}
