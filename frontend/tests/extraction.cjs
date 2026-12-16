const assert = require("node:assert/strict");
const test = require("node:test");
const { Vector3 } = require("three");
const { Extraction, poseAt, duration } = require("./.compiled/extraction.js");
const { armLength, armSolver } = require("./.compiled/arm.js");

test("rack locks before withdrawal, carriage stops before covers deploy", () => {
  let previous = poseAt(0);
  for (let ms = 0; ms <= duration; ms += 5) {
    const p = poseAt(ms);
    assert.ok(p.tray >= previous.tray && p.card >= previous.card);
    if (p.shutter > 0) assert.equal(p.rack, 0);
    if (p.covers > 0) {
      assert.equal(p.pull, 1);
      assert.ok(Math.abs(p.card - p.tray) < 1e-7);
    }
    assert.ok(p.card <= p.tray + 1e-7);
    previous = p;
  }
  assert.equal(previous.covers, 1);
  assert.equal(previous.stage, "ready");
});

test("arm links keep constant length and a common hinge axis across the stroke", () => {
  const solve = armSolver();
  const elbow = new Vector3(),
    shoulder = new Vector3();
  const wrist = new Vector3(),
    link = new Vector3();
  for (let ms = 0; ms <= duration; ms += 7) {
    const n = solve(shoulder, elbow, wrist, poseAt(ms).tray);
    assert.ok(Math.abs(n.length() - 1) < 1e-9);
    for (const end of [shoulder, wrist]) {
      link.subVectors(end, elbow);
      assert.ok(Math.abs(link.length() - armLength) < 1e-9);
      assert.ok(Math.abs(link.dot(n)) < 1e-9);
    }
  }
});
test("pressing next repeatedly retracts once and engraves only the latest selection", () => {
  const c = new Extraction();
  c.select(1, true);
  assert.equal(c.playing, false);
  assert.equal(c.time, duration);
  c.select(2);
  c.tick(200);
  c.tick(450);
  assert.equal(c.returning, true);
  assert.equal(c.index, 1);
  const halfway = c.time;
  c.select(4);
  c.tick(460);
  assert.equal(c.time, halfway);
  c.tick(910);
  assert.equal(c.index, 4);
  assert.equal(c.returning, false);
  assert.ok(c.time > 0 && c.time < 100);
  c.tick(4000);
  assert.equal(c.time, duration);
  assert.equal(c.playing, false);
  c.toggle();
  assert.equal(c.returning, true);
  c.seek(1000);
  assert.equal(c.returning, false);
  assert.equal(c.playing, false);
});

test("seeking, pause and background suspension do not accumulate stale time", () => {
  for (const hz of [30, 60, 144]) {
    const c = new Extraction();
    c.select(3);
    for (let i = 0; i <= hz; i++) c.tick((i * 1000) / hz);
    assert.ok(Math.abs(c.time - 1000) < 1e-7);
    c.toggle();
    c.tick(12000);
    assert.ok(Math.abs(c.time - 1000) < 1e-7);
    c.toggle();
    c.tick(12100);
    c.suspend();
    c.tick(60000);
    c.tick(60150);
    assert.ok(Math.abs(c.time - 1150) < 1e-7);
    c.seek(-5);
    assert.equal(c.time, 0);
    c.seek(duration * 2);
    assert.equal(c.time, duration);
  }
});

const { ArchiveView } = require("./.compiled/archive-view.js");
const { rigidCopies } = require("./.compiled/rig.js");
const { foundryProbe } = require("./.compiled/foundry-light.js");
const T = require("three");
test("archive inspection stays facing the glass, bounded and reversible on every aspect", () => {
  for (const aspect of [320 / 844, 390 / 844, 1, 16 / 9, 21 / 9]) {
    const c = new T.PerspectiveCamera(39, aspect, 0.1, 200);
    const view = new ArchiveView();
    view.frame(c, 1, 0, true);
    const initial = c.position.clone();
    for (const [dx, dy] of [
      [0, 0],
      [3000, -4000],
      [-6000, 8000],
      [0, NaN],
    ]) {
      view.rotate(dx, dy);
      view.lens.change(20);
      const yaw = view.frame(c, 1, 50000, true);
      c.updateMatrixWorld();
      const centre = new T.Vector3(0, 0, 7.54);
      const normal = new T.Vector3(0, 0, 1).applyAxisAngle(
        new T.Vector3(0, 1, 0),
        -yaw * 0.58,
      );
      assert.ok(c.position.clone().sub(centre).normalize().dot(normal) > 0.49);
      const ndc = centre.project(c);
      assert.ok(Math.abs(ndc.x) < 0.15 && Math.abs(ndc.y) < 0.5 && ndc.z < 1);
      assert.equal(c.zoom, 1.46);
    }
    view.reset();
    view.frame(c, 1, 16, false);
    assert.equal(c.zoom, 1);
    assert.ok(c.position.equals(initial));
    assert.equal(view.lens.moving, false);
  }
});
test("moving hub batches submit one geometry per material and follow every rigid transform", () => {
  const scene = new T.Scene();
  const rig = rigidCopies(scene, 3, (model) => {
    const mat = new T.MeshStandardMaterial();
    for (let i = 0; i < 2; i++) model.add(new T.Mesh(new T.BoxGeometry(), mat));
  });
  assert.equal(scene.children.length, 1);
  const mesh = scene.children[0];
  assert.equal(mesh.count, 3);
  const m = new T.Matrix4();
  for (let frame = 0; frame < 10; frame++) {
    rig.pivots.forEach((o, i) => {
      o.position.set(3 + i, Math.sin(frame), 7);
      o.rotation.z = i + frame;
      o.scale.z = 1.3;
    });
    rig.update();
    rig.pivots.forEach((o, i) => {
      mesh.getMatrixAt(i, m);
      assert.ok(
        m.elements.every((v, j) => Math.abs(v - o.matrix.elements[j]) < 1e-6),
      );
    });
  }
});
test("the local HDR light probe has finite half-float values and a bounded upload", () => {
  const texture = foundryProbe();
  const data = texture.image.data;
  assert.ok(data.byteLength <= 1024 * 1024);
  let peak = 0;
  for (const channel of data) {
    const value = T.DataUtils.fromHalfFloat(channel);
    assert.ok(value >= 0 && Number.isFinite(value));
    peak = Math.max(peak, value);
  }
  assert.ok(peak > 2);
  texture.dispose();
});

test("carousel switches between identical closed sectors without snapping on rapid input", () => {
  const {
    align,
    reserved,
    perQuadrant,
    quadrants,
    bays,
  } = require("./.compiled/extraction.js");
  assert.equal(bays, 32);
  for (const y of [-2.42, 0, 2.42])
    for (let i = 0; i < bays; i++) {
      assert.equal(reserved(i, y), reserved(i + perQuadrant, y));
    }
  assert.equal(poseAt(0).rack * quadrants, Math.PI * 2);
  assert.equal(poseAt(align).rack, 0);
  const cycle = new Extraction();
  cycle.select(0);
  cycle.tick(0);
  cycle.tick(310);
  const before = poseAt(cycle.time);
  cycle.select(2);
  cycle.select(4);
  assert.deepEqual(poseAt(cycle.time), before);
  assert.equal(cycle.index, 4);
  for (let ms = 0; ms < align + 310; ms += 3) {
    const frame = poseAt(ms);
    // The folded book extends 0.6m along its local X before it pivots.
    if (frame.shutter < 0.7)
      assert.ok(frame.card + 0.6 < 4.365 - 0.24 * frame.shutter - 0.045);
  }
});
