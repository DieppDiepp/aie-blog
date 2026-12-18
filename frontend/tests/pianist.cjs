const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  grandPiano,
  keyX,
  sharp,
  deck,
  seatZ,
} = require("./.compiled/grand-piano");
const { pianist } = require("./.compiled/pianist");
const { explorer } = require("./.compiled/visitorModel");
const { animateVisitor } = require("./.compiled/visitor");
const { Walker, spawn } = require("./.compiled/movement");
const { disposeScene } = require("./.compiled/parts");

test("the grand fits its plinth and plays 88 individually hinged keys in one instanced draw", () => {
  const scene = new T.Scene();
  const piano = grandPiano(scene, 5, 13);
  const { root } = piano;
  const keys = root.getObjectByName("Concert keys");
  assert.equal(keys.count, 88);
  assert.equal(root.children.length, 3);
  let naturals = 0;
  const p = new T.Vector3();
  for (const m of root.children) {
    if (m === keys) continue;
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      assert.ok(Math.hypot(p.x, p.z) < 1.75 && p.y < 2);
    }
  }
  const matrix = new T.Matrix4();
  function key(n) {
    keys.getMatrixAt(n - 21, matrix);
    return p.set(0, 0, -1).applyMatrix4(matrix);
  }
  for (let m = 21; m <= 108; m++) {
    assert.ok(Math.abs(key(m).x - keyX(m)) < 1e-6);
    if (m > 21) assert.ok(keyX(m - 1) > keyX(m));
    if (!sharp(m)) naturals++;
  }
  assert.equal(naturals, 52);
  const white = key(60).y,
    black = key(61).y;
  piano.play([60, 61], 1 / 60, false);
  assert.ok(key(60).y < white && key(61).y < black);
  assert.equal(key(62).y, white);
  piano.play([], 1 / 120, false);
  assert.ok(key(60).y < white);
  piano.play([], 1, true);
  assert.equal(key(60).y, white);
  assert.equal(key(61).y, black);
  const version = keys.instanceMatrix.version;
  piano.play([], 1, false);
  assert.equal(keys.instanceMatrix.version, version);
  disposeScene(scene);
});

test("seated hands follow the bass and treble, boots stay planted and leaving gives the walking rig back", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    w = new Walker({ ...spawn });
  const pose = animateVisitor(rig),
    sit = pianist(rig, 5, 13);
  const hip = rig.torso,
    p = new T.Vector3();
  function sample(notes, seated, reduce = false) {
    pose(w, 0, 1 / 60, reduce);
    rig.body.position.set(5, deck, 13 + seatZ);
    rig.body.rotation.y = 0;
    sit.step(notes, 1 / 60, reduce, seated);
    scene.updateMatrixWorld(true);
  }
  sample([], 0);
  const original = hip.position.clone(),
    scale = rig.skirt.scale.y;
  for (let i = 0; i <= 60; i++) {
    sample([48, 72], i / 60);
    for (const { boot } of rig.limbs) {
      const min = new T.Box3().setFromObject(boot, true).min.y;
      assert.ok(
        Math.abs(min - deck) < 0.022,
        "boot height " + min + " at " + i,
      );
    }
  }
  assert.ok(hip.position.y < 0.65);
  for (const notes of [
    [48, 72],
    [41, 73],
    [53, 69],
  ]) {
    for (let i = 0; i < 30; i++) sample(notes, 1);
    for (const { forearm, s } of rig.limbs) {
      const n = notes[s > 0 ? 0 : 1];
      forearm.localToWorld(p.set(0, -0.45, 0.025));
      assert.ok(Math.abs(p.x - 5 - keyX(n)) < 0.03);
      assert.ok(Math.abs(p.z - 13 + (sharp(n) ? 0.57 : 0.63)) < 0.025);
      assert.ok(p.y > 0.71 && p.y < 0.81);
      assert.ok(forearm.matrixWorld.determinant() > 0);
    }
  }
  for (let i = 60; i >= 0; i--) sample([], i / 60);
  sit.leave();
  assert.equal(rig.skirt.scale.y, scale);
  assert.ok(hip.position.distanceTo(original) < 1e-5);
  for (const { forearm } of rig.limbs) assert.ok(forearm.matrixAutoUpdate);
  sample([21, 108], 1, true);
  for (const { forearm } of rig.limbs)
    assert.ok(forearm.matrixWorld.elements.every(Number.isFinite));
  sit.leave();
  disposeScene(scene);
});
