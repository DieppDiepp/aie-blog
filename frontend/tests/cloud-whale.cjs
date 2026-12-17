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

const { cloudSea } = require("./.compiled/cloud-sea.js");
const {
  passage,
  vent,
  duration,
  firstDelay,
  period,
  blowTime,
} = require("./.compiled/whale-path.js");
const { disposeScene } = require("./.compiled/parts.js");

test("the spine follows the tangent through the crest and the paired jets leave the back in the same frame", () => {
  for (let i = 0; i <= 100; i++) {
    const t = i / 100,
      p = passage(t);
    const a = passage(t - 0.00001),
      b = passage(t + 0.00001);
    assert.ok(Math.abs(p.pitch - Math.atan2(b.y - a.y, b.x - a.x)) < 1e-8);
    assert.ok(p.bend > 0 && p.bend < 0.04);
  }
  for (const s of [blowTime, blowTime + 0.425, blowTime + 0.85]) {
    const t = s / duration;
    const left = new T.Vector3(...vent(t, -1)),
      right = new T.Vector3(...vent(t, 1));
    assert.ok(Math.abs(left.distanceTo(right) - 0.58) < 1e-6);
    const p = passage(t);
    assert.ok(left.y > p.y + 2 && left.x > p.x + 3);
  }
  assert.ok(passage(0).y < -16 && passage(1).y < -16);
});

function horizon() {
  const scene = new T.Scene();
  const sky = { skyWeights: { value: new T.Vector3(1, 0, 0) } };
  let ready,
    wakes = 0,
    calls = 0;
  const sea = cloudSea(scene, sky, () => wakes++, {
    load(path, done) {
      assert.equal(path, "/station/nimbus.webp");
      ready = done;
    },
  });
  const advance = cloudWhale(scene, sky, sea, () => calls++);
  const [clouds, whale] = scene.children;
  return {
    scene,
    sky,
    clouds,
    whale,
    advance,
    ready,
    get calls() {
      return calls;
    },
    get wakes() {
      return wakes;
    },
  };
}
test("one cloud draw, no new uploads per pass, a single breath, still in reduced motion", () => {
  const h = horizon();
  const { geometry: g, material: m } = h.clouds;
  assert.equal(h.clouds.visible, false);
  const map = new T.Texture();
  let lost = 0;
  map.addEventListener("dispose", () => lost++);
  h.ready(map);
  assert.equal(h.wakes, 1);
  assert.equal(h.clouds.visible, true);
  assert.equal(m.uniforms.skyWeights, h.sky.skyWeights);
  const banks = g.instanceCount;
  const emitters = g.attributes.origin.count;
  assert.ok(banks >= 30 && emitters > banks && emitters <= 200);
  const { origin, flow } = g.attributes;
  for (let i = banks; i < emitters; i++) {
    assert.ok(origin.getW(i) > 0 && origin.getW(i) + flow.getW(i) < duration);
  }
  const versions = Object.values(g.attributes).map((a) => a.version);
  h.advance(firstDelay + blowTime - 0.04, false);
  assert.equal(g.instanceCount, emitters);
  assert.equal(h.calls, 0);
  const drift = m.uniforms.drift.value;
  h.advance(period * 3, true);
  assert.equal(g.instanceCount, banks);
  assert.equal(m.uniforms.drift.value, drift);
  assert.equal(h.whale.visible, false);
  assert.equal(h.calls, 0);
  h.advance(0.085, false);
  assert.equal(h.calls, 1);
  assert.equal(h.whale.visible, true);
  assert.equal(g.instanceCount, emitters);
  for (let i = 0; i < 1200; i++) h.advance(0.1, false);
  assert.equal(h.calls, 2);
  assert.equal(g.instanceCount, banks);
  assert.deepEqual(
    Object.values(g.attributes).map((a) => a.version),
    versions,
  );
  disposeScene(h.scene);
  assert.equal(lost, 1);
});
test("a late cloud texture cannot revive a disposed plaza", () => {
  const h = horizon();
  disposeScene(h.scene);
  let lost = 0;
  const map = new T.Texture();
  map.addEventListener("dispose", () => lost++);
  h.ready(map);
  assert.equal(lost, 1);
  assert.equal(h.wakes, 0);
  assert.equal(h.clouds.visible, false);
});
