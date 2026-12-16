const assert = require("node:assert/strict");
const test = require("node:test");
const { Vector3 } = require("three");
const { Extraction, poseAt, duration } = require("./.compiled/extraction.js");
const { armLength, armSolver } = require("./.compiled/arm.js");

test("rack locks before withdrawal, carriage stops before covers deploy", () => {
  let previous = poseAt(0, 0);
  for (let ms = 0; ms <= duration; ms += 5) {
    const p = poseAt(ms, 0);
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
    const n = solve(shoulder, elbow, wrist, poseAt(ms, 2).tray);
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
