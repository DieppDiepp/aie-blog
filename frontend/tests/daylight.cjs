const assert = require("node:assert/strict");
const test = require("node:test");
const T = require("three");
const {
  Daylight,
  cyclePeriod,
  recallPeriod,
  rememberPeriod,
} = require("./.compiled/daylight.js");
const { lanterns } = require("./.compiled/lanterns.js");
const { disposeScene } = require("./.compiled/parts.js");

test("the plaza filters a compact outdoor probe with warm ground and a bright sky", () => {
  const { plazaProbe } = require("./.compiled/gloaming");
  const probe = plazaProbe();
  const { width, height, data } = probe.image;
  assert.equal(data.byteLength, 256 * 128 * 8);
  assert.equal(probe.mapping, T.EquirectangularReflectionMapping);
  assert.equal(probe.type, T.HalfFloatType);
  const sample = (x, y) =>
    [0, 1, 2].map((c) =>
      T.DataUtils.fromHalfFloat(data[(y * width + x) * 4 + c]),
    );
  const sky = sample(0, height - 1),
    floor = sample(0, 0);
  assert.ok(sky[2] > sky[0] && floor[0] > floor[2]);
  let max = 0;
  for (const v of data) {
    const f = T.DataUtils.fromHalfFloat(v);
    assert.ok(Number.isFinite(f) && f >= 0);
    max = Math.max(max, f);
  }
  assert.ok(max > 30 && max < 70);
  probe.dispose();
});
test("daylight morphs by wall time, is continuous on reversal, and sleeps after settling", () => {
  let trace = [];
  const time = new Daylight("day", (a, b) => trace.push([a, b]));
  assert.deepEqual(trace, [[0, 0]]);
  time.choose("dusk");
  time.advance(0.46, false);
  assert.deepEqual(trace.at(-1), [0.5, 0]);
  time.choose("night");
  time.advance(0, false);
  assert.deepEqual(trace.at(-1), [0.5, 0]);
  time.advance(0.46, false);
  assert.deepEqual(trace.at(-1), [0.25, 0.5]);
  time.advance(0.46, false);
  assert.deepEqual(trace.at(-1), [0, 1]);
  assert.equal(time.moving, false);
  const count = trace.length;
  time.choose("night");
  time.advance(1, false);
  assert.equal(trace.length, count);
  time.choose("day");
  time.advance(0, true);
  assert.deepEqual(trace.at(-1), [0, 0]);
  assert.equal(time.moving, false);
  for (const fps of [24, 60, 90, 144]) {
    const light = new Daylight("night", (a, b) => trace.push([a, b]));
    light.choose("day");
    for (let j = 0; j < fps; j++) light.advance(1 / fps, false);
    assert.equal(light.moving, false);
    assert.deepEqual(trace.at(-1), [0, 0]);
  }
  assert.ok(trace.every(([a, b]) => a >= 0 && b >= 0 && a + b <= 1.00000001));
});
test("cycle survives blocked or malformed storage without mutating unrelated settings", (t) => {
  const cached = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (cached) Object.defineProperty(globalThis, "localStorage", cached);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("denied");
    },
  });
  assert.equal(recallPeriod(), "day");
  assert.doesNotThrow(() => rememberPeriod("night"));
  const data = new Map([
    ["aie.plaza.light.v1", "toString"],
    ["aie.muted", "true"],
  ]);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) },
  });
  assert.equal(recallPeriod(), "day");
  for (const expected of ["dusk", "night", "day"]) {
    rememberPeriod(cyclePeriod(recallPeriod()));
    assert.equal(recallPeriod(), expected);
  }
  assert.equal(data.get("aie.muted"), "true");
});
test("the lit promenade has one batch, skips daytime, and releases its light map", () => {
  const scene = new T.Scene();
  const glow = lanterns(scene);
  const mesh = scene.children[0];
  assert.equal(scene.children.length, 1);
  const g = mesh.geometry;
  assert.ok(g.isInstancedBufferGeometry && g.instanceCount >= 24);
  const bytes = Object.values(g.attributes).reduce(
    (total, a) => total + a.array.byteLength,
    g.index.array.byteLength,
  );
  assert.ok(bytes < 4096);
  glow(0, 0);
  assert.equal(mesh.visible, false);
  glow(1, 0);
  assert.equal(mesh.visible, true);
  glow(0, 1);
  assert.equal(mesh.visible, true);
  glow.advance(0.1, false);
  const elapsed = mesh.material.uniforms.drift.value;
  assert.ok(elapsed > 0);
  glow.advance(0.18, true);
  assert.equal(mesh.material.uniforms.drift.value, elapsed);
  glow(0, 0);
  glow.advance(0.1, false);
  assert.equal(mesh.material.uniforms.drift.value, elapsed);
  let releases = 0;
  const map = new T.Texture();
  map.addEventListener("dispose", () => releases++);
  const material = new T.MeshStandardMaterial({ emissiveMap: map });
  scene.add(
    new T.Mesh(new T.PlaneGeometry(), material),
    new T.Mesh(new T.PlaneGeometry(), material),
  );
  disposeScene(scene);
  assert.equal(releases, 1);
});

const { Viewfinder } = require("./.compiled/viewfinder.js");
const { zones } = require("./.compiled/zones.js");
const { landing } = require("./.compiled/atlas.js");

test("photo orbit keeps the original lens and gameplay camera intact", () => {
  const camera = new T.PerspectiveCamera(53, 1.55, 0.1, 200);
  camera.position.set(0, 2, 17);
  camera.lookAt(0, 1.66, 10);
  const original = camera.clone();
  const target = new T.Vector3(0, 1.66, 10);
  const photo = new Viewfinder(camera, target, 6.95, 0.074);
  const start = photo.place(1.55).position.clone();
  photo.zoom(999);
  assert.equal(photo.camera.zoom, 2.8);
  photo.zoom(0.001);
  assert.equal(photo.camera.zoom, 0.66);
  photo.zoom(NaN);
  photo.rotate(Infinity, NaN);
  assert.deepEqual(photo.place(0.56).position, start);
  photo.rotate(100, 80);
  assert.ok(start.distanceTo(photo.place(2).position) > 1);
  assert.equal(photo.camera.aspect, 2);
  photo.reset();
  assert.equal(photo.camera.zoom, 1);
  assert.deepEqual(photo.place(1.55).position, start);
  assert.ok(original.position.equals(camera.position));
  assert.ok(original.quaternion.equals(camera.quaternion));
  assert.ok(original.projectionMatrix.equals(camera.projectionMatrix));
});
test("photographs from each arrival pad stay above the floor and clear of every exterior", () => {
  const camera = new T.PerspectiveCamera(53, 1.55, 0.1, 200);
  for (const zone of zones) {
    const { x, z } = landing(zone);
    camera.position.set(x, 2, z + 7);
    const photo = new Viewfinder(camera, new T.Vector3(x, 1.66, z), 7, 0.1);
    for (let i = 0; i < 144; i++) {
      photo.rotate((2 * Math.PI) / (72 * 0.006), i < 72 ? -100 : 100);
      const pos = photo.place(1.6).position;
      assert.ok(pos.y >= 0.419);
      assert.ok(
        Math.hypot(pos.x, pos.z) <
          require("./.compiled/deck-bounds.js").cameraEdge + 0.001,
      );
      for (const other of zones)
        assert.ok(
          Math.hypot(pos.x - other.x, pos.z - other.z) > other.radius - 0.121,
          zone.id + " / " + other.id,
        );
    }
  }
});
