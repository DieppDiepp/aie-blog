const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { Walker, spawn, SPRINT, RUN } = require("./.compiled/movement.js");
const { cycleLength, supportFraction } = require("./.compiled/gait.js");
const { explorer } = require("./.compiled/visitorModel.js");
const { animateVisitor } = require("./.compiled/visitor.js");
const { zones } = require("./.compiled/zones.js");
const { clearShoulder } = require("./.compiled/companion.js");

// Sample the real boot mesh, including its angled treads. An ankle at the
// right height alone doesn't prove the toe is clear of the deck.
function sole(boot) {
  const mesh = boot.children[0],
    pos = mesh.geometry.attributes.position;
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld.elements;
  let y = Infinity;
  for (let i = 0; i < pos.count; i++)
    y = Math.min(
      y,
      m[1] * pos.getX(i) + m[5] * pos.getY(i) + m[9] * pos.getZ(i) + m[13],
    );
  return y + 0.078;
}

function steady(animate, speed, reduce) {
  const w = new Walker({ ...spawn, x: 7.5, z: -11, heading: 0 });
  w.stick.z = Math.min(speed / RUN, 1);
  if (speed === SPRINT) w.keys.add("shift");
  w.velocity.z = speed;
  for (let i = 0; i < 9; i++) {
    w.step(0.1);
    animate(w, 0, 0.1, reduce);
  }
  return w;
}

test("the support ankle stays planted and the boot rolls clear of the deck at walking, running and sprint speeds", () => {
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig),
    point = new T.Vector3();
  for (const reduce of [false, true])
    for (const speed of [0.4, 0.7, 1.2, 1.6, 2.5, 3.2, 4, 6, RUN, SPRINT]) {
      const w = steady(animate, speed, reduce);
      const length = cycleLength(speed),
        support = supportFraction(speed);
      // More samples at slow speeds, still within the maximum physics tick.
      const count = Math.ceil((length / speed) * 120);
      const dt = length / speed / count;
      assert.ok(length > 0 && length < 4 && support >= 0.2 && support <= 0.57);
      w.stride = 0;
      const z = w.pose.z;
      const boot = rig.limbs.find((l) => l.s === 1).boot;
      let strike;
      for (let i = 0; i <= count; i++) {
        if (i) w.step(dt);
        animate(w, 0, dt, reduce);
        const y = sole(boot);
        assert.ok(y >= 0, "clipped deck at " + speed);
        if (i / count <= support) {
          const ankle = boot.getWorldPosition(point).z;
          strike ??= ankle;
          assert.ok(Math.abs(ankle - strike) < 0.005, "sliding at " + speed);
          assert.ok(y < 0.018, "floating at " + speed);
        }
      }
      assert.ok(Math.abs(w.pose.z - z - length) < 1e-6);
      assert.ok(Math.abs(w.stride - 2 * Math.PI) < 1e-6);
    }
});

test("braking settles both boots without scraping backwards or resuming the stride", () => {
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig),
    point = new T.Vector3();
  for (const speed of [1.2, 4, RUN, SPRINT])
    for (let i = 0; i < 24; i++) {
      const w = steady(animate, speed, false);
      w.stride = (i * Math.PI) / 24;
      animate(w, 0, 0.016, false);
      w.stick.z = 0;
      w.keys.clear();
      const previous = rig.limbs.map(({ boot }) => ({
        y: sole(boot),
        z: boot.getWorldPosition(point).z,
      }));
      for (let j = 0; j < 24; j++) {
        w.step(1 / 60);
        animate(w, 0, 1 / 60, false);
        rig.limbs.forEach(({ boot }, k) => {
          const p = previous[k],
            y = sole(boot),
            z = boot.getWorldPosition(point).z;
          assert.ok(y >= 0);
          if (y < 0.02 && p.y < 0.02) assert.ok(Math.abs(z - p.z) < 0.025);
          if (j >= 18) {
            assert.ok(y < 0.012);
            assert.ok(Math.abs(z - p.z) < 0.0001);
          }
          p.y = y;
          p.z = z;
        });
      }
      assert.equal(w.speed, 0);
    }
});

test("a teleport clears the prior running and dash pose on the very first frame", () => {
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig);
  const w = steady(animate, RUN, false);
  w.dash();
  w.step(0.1);
  animate(w, 0, 0.1, false);
  w.stop();
  w.pose = { ...spawn };
  animate(w, 0, 0, false);
  assert.equal(rig.torso.position.y, 1.004);
  assert.ok(rig.limbs.every(({ boot }) => sole(boot) < 0.01));
});

test("the drone clears every facade continuously through a full orbit without moving the traveller", () => {
  for (const zone of zones)
    for (const height of [0, 1.08])
      for (const offset of [0, 0.25, 0.6, 1.5]) {
        const p = Object.freeze({
          x: zone.x + zone.radius + offset,
          z: zone.z,
        });
        const prev = new T.Vector3();
        for (let i = 0; i <= 720; i++) {
          const yaw = (i * Math.PI) / 360;
          const bot = new T.Vector3(
            p.x - 0.756 * Math.cos(yaw),
            1.557 + height * 0.46,
            p.z + 0.756 * Math.sin(yaw),
          );
          const start = bot.clone();
          clearShoulder(bot, p, height);
          assert.ok(Math.hypot(bot.x - zone.x, bot.z - zone.z) >= zone.radius);
          if (Math.hypot(bot.x - p.x, bot.z - p.z) < 0.36)
            assert.ok(bot.y >= 2.38 + height);
          if (i) assert.ok(bot.distanceTo(prev) < 0.06, zone.id + " " + i);
          if (offset === 1.5) assert.deepEqual(bot, start);
          prev.copy(bot);
        }
      }
});
