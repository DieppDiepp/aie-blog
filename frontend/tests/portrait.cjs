const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { Walker, spawn } = require("./.compiled/movement.js");
const { explorer } = require("./.compiled/visitorModel.js");
const { animateVisitor } = require("./.compiled/visitor.js");
const { Glance } = require("./.compiled/visitor-glance.js");
const { Viewfinder } = require("./.compiled/viewfinder.js");
const { ModelStand } = require("./.compiled/model-stand.js");

const { CompanionMoments } = require("./.compiled/companion-moments");
const { RailContact } = require("./.compiled/rail-contact");
const { bridges } = require("./.compiled/archipelago");

// Probe the same finger rings and weighted cuff as coat.ts. A point
// along the forearm misses penetration by a curled finger or thumb.
function sampleHand(rig, i, visit) {
  const { finger, thumb } = require("./.compiled/hand-profile");
  const { forearm, s } = rig.limbs[i];
  forearm.updateWorldMatrix(true, false);
  const { position, tailoring } = forearm.children[0].geometry.attributes;
  const pose = rig.hands[i],
    p = new T.Vector3();
  function hinge(a, b, u, v, angle) {
    const x = p[a] - u,
      y = p[b] - v,
      cos = Math.cos(angle),
      sin = Math.sin(angle);
    p[a] = u + x * cos - y * sin;
    p[b] = v + x * sin + y * cos;
  }
  for (let n = 0; n < position.count; n++) {
    if (tailoring.getZ(n) !== 5) continue;
    const digit = tailoring.getY(n),
      weight = tailoring.getW(n) * 0.01;
    p.fromBufferAttribute(position, n);
    if (digit > 0) {
      const curl = rig.fingers[i].getComponent(digit - 1);
      const length = finger.crease * [0.77, 0.96, 1, 0.89][digit - 1];
      const crease = finger.baseY - Math.cos(0.27) * length;
      if (p.y < crease)
        hinge("x", "y", -s * Math.sin(0.27) * length, crease, -s * curl * 0.79);
      hinge("x", "y", 0, finger.baseY, -s * curl * 0.73);
      hinge(
        "y",
        "z",
        finger.baseY,
        finger.spacing * (digit - 1) + finger.outerZ,
        (2.5 - digit) * pose.z,
      );
    } else if (digit < 0) {
      hinge("y", "z", thumb.baseY, thumb.baseZ, 0.55 * pose.x - 0.72 * pose.z);
      hinge(
        "x",
        "z",
        -s * thumb.offset,
        thumb.baseZ,
        s * (0.9 * pose.x - 1.15 * pose.z),
      );
    }
    hinge("y", "z", -0.31, 0, pose.y * weight);
    hinge("x", "y", 0, -0.31, s * pose.w * weight);
    visit(p.applyMatrix4(forearm.matrixWorld), digit);
  }
}

function checkRail(rig, b, side, settled) {
  const { gripOffset, gripRadius, gripY } = require("./.compiled/rail-contact");
  for (let i = 0; i < 2; i++) {
    let closest = Infinity,
      palm = Infinity;
    sampleHand(rig, i, (p, digit) => {
      const across = p.x * b.z - p.z * b.x - side * (b.half + gripOffset);
      const clearance = Math.hypot(p.y - gripY, across) - gripRadius;
      closest = Math.min(closest, clearance);
      if (!digit) palm = Math.min(palm, clearance);
    });
    assert.ok(closest >= -0.002, "fingers below rail surface " + closest);
    if (settled) assert.ok(palm < 0.006, "detached palm " + palm);
  }
}

test("the hand sweeps over the rail before the inner lookout releases both wrists", () => {
  const rig = explorer(new T.Scene()),
    m = new CompanionMoments(),
    pose = animateVisitor(rig, m);
  m.enabled = true;
  const b = bridges[0],
    along = b.start + 12.7;
  for (const turn of [-0.77, 0, 0.77]) {
    const w = new Walker({
      ...spawn,
      x: b.x * along + b.z * b.half,
      z: b.z * along - b.x * b.half,
      heading: Math.atan2(b.z, -b.x) + turn,
    });
    let settled = 0;
    for (let n = 0; n <= 8 * 24; n++) {
      pose(w, (1000 * n) / 24, n ? 1 / 24 : 0, false);
      if (n === 48 && turn > 0) {
        // The body is facing the rail now. A spout 0.76 radians to
        // the left would be behind the original walking direction.
        const angle = Math.atan2(b.z, -b.x) - 0.76;
        m.whale.sighting = {
          position: new T.Vector3(
            w.pose.x + 20 * Math.sin(angle),
            9,
            w.pose.z + 20 * Math.cos(angle),
          ),
          since: 0.5,
          breath: true,
        };
      }
      if (n === 49 && turn > 0) {
        assert.equal(m.whale.cue, "breath");
        m.whale.sighting = undefined;
      }
      if (!m.quiet.lean) continue;
      assert.equal(m.clouds, 0);
      checkRail(rig, b, 1, m.quiet.lean === 1);
      if (m.quiet.lean === 1) settled++;
    }
    assert.ok(settled > 100 && m.volume.visible);
  }
});

test("the index knuckle tracks the closed lid without cutting through the face when the camera turns", () => {
  const rig = explorer(new T.Scene()),
    m = new CompanionMoments(),
    pose = animateVisitor(rig, m);
  m.enabled = true;
  const w = new Walker({ ...spawn, x: 0, z: 0, heading: 0, yaw: Math.PI });
  const face = rig.face.clone();
  face.matrixWorld.identity();
  const ray = new T.Raycaster();
  ray.ray.direction.set(0, 0, -1);
  const inverse = new T.Matrix4();
  let rubs = 0;
  for (let k = 0; k <= 20 * 24; k++) {
    const t = k / 24;
    w.pose.yaw = 3.1 * Math.sin(t * 4);
    pose(w, 1000 * t, k ? 1 / 24 : 0, false);
    if (t < 18.1) continue;
    rig.head.updateWorldMatrix(true, false);
    inverse.copy(rig.head.matrixWorld).invert();
    let knuckle = Infinity;
    sampleHand(rig, 0, (p, digit) => {
      p.applyMatrix4(inverse);
      if (p.z > 0.23 || Math.abs(p.x) > 0.126 || p.y < 0.032) return;
      ray.ray.origin.set(p.x, p.y, 0.5);
      const hit = ray.intersectObject(face, false)[0];
      if (!hit) return;
      const gap = p.z - hit.point.z;
      assert.ok(gap >= 0, "hand penetrates face " + t + " " + gap);
      if (digit === 4 && p.y > 0.104 && p.y < 0.15 && p.x < -0.04)
        knuckle = Math.min(knuckle, gap);
    });
    if (t >= 19.07 && t <= 19.6) {
      assert.ok(knuckle < 0.009, "lost eyelid contact " + knuckle);
      rubs++;
    }
  }
  assert.ok(rubs >= 12);
});

test("a passing whale draws the eyes while the hand keeps the fringe pinned", () => {
  const rig = explorer(new T.Scene()),
    m = new CompanionMoments(),
    pose = animateVisitor(rig, m);
  m.enabled = true;
  const w = new Walker({ ...spawn, x: 0, z: 0, heading: 0, yaw: Math.PI });
  const sight = {
    position: new T.Vector3(-18, 13, 20),
    since: 0.6,
    breath: false,
  };
  for (let i = 0; i <= 90; i++) {
    if (i === 51) m.whale.sighting = sight;
    pose(w, (1000 * i) / 60, i ? 1 / 60 : 0, false);
  }
  assert.equal(rig.fabric.uniforms.temple.value, 1);
  assert.ok(rig.gaze.x < -0.8 && rig.gaze.y > 0.6);
  const p = rig.head.worldToLocal(
    rig.limbs[1].forearm.localToWorld(new T.Vector3(0, -0.365, 0)),
  );
  assert.ok(Math.abs(p.x - 0.177) < 0.001 && Math.abs(p.z - 0.162) < 0.001);
  pose(w, 1500, 0, true);
  assert.equal(rig.fabric.uniforms.temple.value, 0);
  assert.equal(m.whale.active, false);
});

test("the outdoor rig follows the passing wind even when the local drape clock restarts", () => {
  const { Crosswind } = require("./.compiled/crosswind");
  const air = new Crosswind();
  const rig = explorer(new T.Scene()),
    m = new CompanionMoments(),
    pose = animateVisitor(rig, m, air);
  m.enabled = true;
  const w = new Walker({ ...spawn, heading: 0 });
  // A new visitor facing the usual opening direction during a lull.
  air.advance(2.5, false);
  const baseline = air.force.value.clone();
  air.advance(2, true);
  air.advance(0, false);
  assert.ok(air.force.value.equals(baseline));
  for (let i = 0; i <= 90; i++) {
    const dt = i ? 1 / 60 : 0;
    air.advance(dt, false);
    pose(w, (i * 1000) / 60, dt, false);
    assert.equal(m.quiet.hair, 0);
    assert.ok(air.force.value.length() <= 1);
    assert.ok(Math.abs(air.force.value.length() - air.strength) < 1e-12);
  }
  assert.ok(rig.flow.x !== 0);
});

test("wind catches either temple, then a long read leaves one hand supporting the journal through the yawn and rub", () => {
  for (const hz of [24, 60, 144]) {
    const rig = explorer(new T.Scene()),
      m = new CompanionMoments(),
      pose = animateVisitor(rig, m);
    m.enabled = true;
    const w = new Walker({ ...spawn, heading: hz === 60 ? Math.PI : 0 });
    const start = { ...w.pose };
    const palm = (i, d) =>
      rig.limbs[i].forearm.localToWorld(new T.Vector3(0, -d, 0));
    let min = Infinity,
      max = -Infinity,
      touches = 0;
    for (let i = 0; i <= hz * 21; i++) {
      const t = i / hz;
      pose(w, t * 1000, i ? 1 / hz : 0, false);
      if (m.quiet.hairCue) {
        touches++;
        assert.ok(t < 1.5 && m.quiet.hair >= 0.78);
      }
      if (t === 1.5) {
        assert.ok(m.quiet.hair > 0.95);
        const side = hz === 60 ? -1 : 1;
        assert.equal(rig.fabric.uniforms.temple.value, side);
        const p = rig.head.worldToLocal(palm(side > 0 ? 1 : 0, 0.365));
        assert.ok(
          Math.abs(p.x - side * 0.172) < 0.01 && p.y > 0.13 && p.y < 0.2,
        );
      }
      if (t === 8 || t === 20.5) {
        assert.ok(m.volume.visible);
        assert.equal(m.quiet.tired, 0);
        assert.equal(rig.fabric.uniforms.temple.value, 0);
      }
      if (t > 18.3 && t < 19.6) {
        assert.ok(m.volume.visible);
        assert.ok(
          palm(1, 0.394).distanceTo(
            m.volume.getWorldPosition(new T.Vector3()),
          ) < 0.065,
        );
        assert.equal(rig.gaze.z, 4);
        const p = rig.head.worldToLocal(palm(0, 0.38));
        if (t < 18.5) {
          assert.ok(rig.mood.w > 0.65);
          assert.ok(Math.abs(p.y - 0.058) < 0.01);
        }
        if (t > 19.1) {
          assert.ok(Math.abs(p.y - 0.132) < 0.012);
          min = Math.min(min, p.x);
          max = Math.max(max, p.x);
        }
      }
    }
    assert.equal(touches, 1);
    assert.ok(max - min > 0.01);
    assert.deepEqual(w.pose, start);
  }
});

test("palms settle on the bridge rail on both edges, avoiding posts and releasing on movement", () => {
  const rig = explorer(new T.Scene()),
    m = new CompanionMoments(),
    pose = animateVisitor(rig, m);
  m.enabled = true;
  const w = new Walker({ ...spawn }),
    contact = new RailContact();
  for (const b of bridges)
    for (const side of [-1, 1]) {
      const heading = Math.atan2(side * b.z, -side * b.x) + side * 0.4;
      const at = (along, edge) => ({
        x: b.x * along + b.z * edge,
        z: b.z * along - b.x * edge,
        heading,
        yaw: 0,
      });
      assert.ok(!contact.find(at(b.start + 0.13, side * b.half)));
      assert.ok(!contact.find(at(b.start + 2, 0)));
      assert.ok(
        !contact.find({
          ...at(b.start + 2, side * b.half),
          heading: heading + Math.PI,
        }),
      );
      for (const offset of [0, 0.08, 0.16]) {
        w.pose = at(b.start + 2, side * (b.half - offset));
        const start = { ...w.pose };
        for (let i = 0; i <= 60; i++)
          pose(w, (1000 * i) / 24, i ? 1 / 24 : 0, false);
        assert.equal(m.quiet.lean, 1);
        checkRail(rig, b, side, true);
        assert.deepEqual(w.pose, start);
        w.stick.x = 1;
        for (let i = 61; i <= 67; i++) pose(w, (1000 * i) / 24, 1 / 24, false);
        assert.equal(m.quiet.lean, 0);
        w.stick.x = 0;
      }
    }
  for (let i = 68; i <= 140; i++) pose(w, (1000 * i) / 24, 1 / 24, true);
  assert.equal(m.quiet.lean, 0);
});

test("a walk from each bridge center reaches a usable rail, then gives way to the journal", () => {
  const rig = explorer(new T.Scene()),
    m = new CompanionMoments(),
    pose = animateVisitor(rig, m);
  m.enabled = true;
  for (const b of bridges) {
    const w = new Walker({
      x: b.x * (b.start + 2),
      z: b.z * (b.start + 2),
      heading: Math.atan2(b.x, b.z),
      yaw: 0,
    });
    w.stick.x = b.z;
    w.stick.z = -b.x;
    for (let i = 0; i < 24 * 10; i++) {
      if (i === 24) w.stick.x = w.stick.z = 0;
      w.step(1 / 24);
      pose(w, (i * 1000) / 24, 1 / 24, false);
      if (i === 24 * 4) assert.equal(m.quiet.lean, 1);
    }
    assert.equal(m.quiet.lean, 0);
    assert.ok(m.volume.visible);
  }
});

test("both eyelids close and reopen at idle and active frame rates without drifting", () => {
  for (const fps of [24, 30, 60, 144]) {
    const g = new Glance();
    const closures = [];
    let last = 0;
    for (let i = 1; i <= fps * 19; i++) {
      g.step(1 / fps, 0.5, true, false, false);
      const key = g.eyes.z;
      assert.ok(Number.isInteger(key) && key >= 0 && key <= 4);
      if (key === 4 && last !== 4) closures.push(i / fps);
      last = key;
    }
    assert.equal(closures.length, 5);
    for (const [i, time] of [2.41, 6.16, 11.28, 14.14, 18.69].entries()) {
      assert.ok(Math.abs(closures[i] - time) < 0.05);
    }
  }
});

test("eyes lead the head, give up fixation behind the player and reset on reduced motion", () => {
  const g = new Glance();
  const step = (angle, n) => {
    for (let i = 0; i < n; i++) g.step(1 / 60, angle, true, false, false);
  };
  step(0, 60);
  step(0.65, 4);
  assert.ok(g.eyes.x > 0.64 && g.yaw < 0.13);
  step(0.65, 60);
  assert.ok(g.eyes.x < 0.61 && g.yaw > 0.32);
  const turn = g.yaw;
  step(0.65 - 4 * Math.PI, 20);
  assert.ok(Math.abs(g.yaw - turn) < 0.001);
  step(-0.64, 56);
  assert.ok(g.eyes.x < -0.5 && g.yaw < -0.31);
  step(Math.PI, 120);
  assert.ok(Math.abs(g.eyes.x) < 1e-4 && Math.abs(g.yaw) < 1e-4);
  assert.equal(g.reply, 0);
  g.step(0.1, 0.75, true, true, true);
  assert.deepEqual(g.eyes.toArray(), [0, 0, 0]);
  assert.equal(g.yaw, 0);
});

test("the solo looks away on landing, blinks once and looks up before the hands open", () => {
  for (const fps of [12, 24, 60, 144]) {
    const rig = explorer(new T.Scene());
    const m = new (require("./.compiled/companion-moments").CompanionMoments)();
    m.enabled = m.solo = true;
    const pose = animateVisitor(rig, m);
    const w = new Walker({ ...spawn, yaw: 0, heading: 0 });
    pose(w, 0, 0, false);
    let closed = 0;
    for (let i = 1; i <= fps * 6; i++) {
      const t = i / fps;
      pose(w, t * 1000, 1 / fps, false);
      if (i === 4.5 * fps) {
        assert.ok(rig.gaze.x < -0.42 && rig.gaze.y < -0.4);
        assert.ok(rig.mood.x > 0.6 && rig.mood.w < 0.01 && rig.mood.z < 0.01);
      }
      if (t > 4.6 && t < 5 && rig.gaze.z === 4) closed++;
      if (i === fps * 5) {
        assert.ok(
          Math.abs(rig.gaze.x) < 0.02 &&
            Math.abs(rig.gaze.y) < 0.02 &&
            !rig.gaze.z,
        );
        assert.ok(m.waltz.clasp > 0.99);
        assert.ok(
          rig.limbs.every(({ forearm }) => Math.abs(forearm.rotation.z) > 0.75),
        );
      }
      if (i === 4.5 * fps || i === 4.75 * fps) {
        const gaze = rig.gaze.clone(),
          mood = rig.mood.clone();
        for (let k = 0; k < 10; k++) pose(w, t * 1000, 0, false);
        assert.deepEqual(rig.gaze, gaze);
        assert.deepEqual(rig.mood, mood);
      }
    }
    assert.ok(closed / fps > 0.04 && closed / fps < 0.11);
    assert.equal(m.waltz.clasp, 0);
    require("./.compiled/parts").disposeScene(rig.body.parent);
  }
});

test("a spoken remark or a nearby greeting can guide the resting gaze", () => {
  for (const speak of [true, false]) {
    const rig = explorer(new T.Scene()),
      pose = animateVisitor(rig);
    const w = new Walker({ ...spawn, yaw: 0, heading: 0 });
    for (let i = 1; i <= 596; i++) {
      if (i === 555) {
        if (speak)
          pose.reaction.voice = { line: "whale", progress: 0.2, mouth: 0.7 };
        else pose.notice({ x: w.pose.x + 1, z: w.pose.z + 1 });
      }
      pose(w, (1000 * i) / 60, 1 / 60, false);
    }
    assert.equal(rig.gaze.z, 0);
    if (speak) assert.ok(rig.gaze.y > 0.5 && rig.mood.w > 0.6);
    else assert.ok(rig.gaze.x > 0.56 && rig.mood.x > 0.85);
    pose(w, 10000, 0, true);
    assert.equal(rig.mood.length() + rig.gaze.length(), 0);
  }
});

test("a glance cues the guide without moving the walker or stepping the hem, and dancing cancels it", () => {
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig),
    walker = new Walker({ ...spawn });
  const saved = { ...walker.pose },
    version = rig.face.material.version;
  const sample = (frames, reduce = false) => {
    for (let i = 0; i < frames; i++) animate(walker, 0, 1 / 60, reduce);
  };
  sample(240);
  assert.ok(rig.gaze.x > 0.65 && rig.fabric.uniforms.guideLids.value === 0);
  sample(45);
  assert.ok(rig.head.rotation.y > 0.56 && rig.gaze.x > 0.7);
  assert.ok(
    rig.bot.rotation.y > 1.4 && rig.fabric.uniforms.guideLids.value > 0.94,
  );
  // Compare with a breeze at the same phase, without a head turn.
  const air = new (require("./.compiled/drape").Drape)();
  for (let i = 0; i < 285; i++)
    air.step(1 / 60, false, 0, 0, 0, 0, 0, 0, 0, 0, walker.pose.heading);
  assert.equal(rig.bend.w, air.twist);
  assert.deepEqual(walker.pose, saved);
  assert.equal(walker.speed, 0);
  assert.equal(walker.stride, 0);
  walker.danceStep();
  sample(24);
  assert.ok(Math.abs(rig.gaze.x) < 0.02 && rig.gaze.z === 0);
  assert.ok(rig.fabric.uniforms.guideLids.value === 0);
  assert.equal(rig.face.material.version, version);
  walker.pose = { ...spawn };
  sample(1);
  assert.equal(rig.head.rotation.y, 0.126);
  assert.deepEqual(rig.gaze.toArray(), [0, 0, 0]);
  sample(285, true);
  assert.deepEqual(rig.gaze.toArray(), [0, 0, 0]);
  assert.ok(rig.fabric.uniforms.guideLids.value === 0);
});

test("the companion banks in local space and settles without changing the visitor's heading", (t) => {
  const scene = new T.Scene();
  const rig = explorer(scene);
  const w = new Walker({ ...spawn });
  const moments = new CompanionMoments();
  const animate = animateVisitor(rig, moments);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const forward = new T.Vector3();
  const { guideLids, guideThrust } = rig.fabric.uniforms;
  const company = { lift: 1, reach: 0, tuck: 0, reply: 1 };
  moments.enabled = true;
  moments.company = company;
  let height;
  for (const hz of [30, 60, 144]) {
    for (const yaw of [0, Math.PI / 2, Math.PI, Math.PI * 4.5]) {
      w.pose = { ...spawn, yaw };
      const before = { ...w.pose };
      animate(w, 0, 0, false);
      rig.bot.getWorldDirection(forward);
      assert.ok(forward.y < -0.45, "the nod must not invert after an orbit");
      assert.equal(guideLids.value, 1);
      assert.ok(rig.bot.position.y > 2.5);
      const high = rig.bot.position.y;
      assert.deepEqual(w.pose, before);
      animate(w, 0, 0, true);
      assert.equal(guideLids.value, 0);
      assert.equal(guideThrust.value, 0);
      company.lift = company.reply = 0;
      let last = rig.bot.position.y;
      for (let frame = 0; frame < hz * 2; frame++) {
        animate(w, 0, 1 / hz, false);
        const y = rig.bot.position.y;
        if (frame + 1 === hz / 2) {
          height ??= y;
          assert.ok(Math.abs(height - y) < 1e-6);
          assert.ok(y < high && y > 1.557);
        }
        assert.ok(y <= last + 1e-6 && last - y < 7 / hz);
        last = y;
      }
      assert.equal(last, 1.557);
      company.lift = company.reply = 1;
      animate(w, 0, 1 / hz, false);
      assert.ok(guideThrust.value > 0.3 && guideThrust.value <= 1);
      moments.enabled = false;
      animate(w, 0, 1 / hz, false);
      assert.equal(rig.bot.position.y, 1.557);
      moments.enabled = true;
    }
  }
});

test("the survey guide is sealed at the visor and bearings within its original mesh budget", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  assert.equal(rig.bot.children.length, 1);
  const mesh = rig.bot.children[0];
  assert.equal(mesh.material, rig.fabric);
  const { index, attributes } = mesh.geometry;
  const bytes = [index, ...Object.values(attributes)].reduce(
    (sum, a) => sum + a.array.byteLength,
    0,
  );
  assert.ok(bytes <= 24176 && index.count / 3 <= 996);
  const ray = new T.Raycaster(),
    aim = new T.Vector3();
  function surface(direction) {
    ray.set(direction, aim.copy(direction).negate());
    const [hit] = ray.intersectObject(mesh);
    // A missing seam exposes the far side. Pivots, the fin and the
    // optical dome must also stay inside the original shoulder envelope.
    assert.ok(hit && hit.distance < 0.83 && hit.distance > 0.68);
    return attributes.tailoring.getW(hit.face.a);
  }
  const dir = new T.Vector3();
  // Sweep a Fibonacci sphere so both smooth panels and narrow seams
  // are probed without concentrating samples at the top and bottom.
  const count = 480;
  for (let i = 0; i < count; i++) {
    const phi = Math.acos(1 - (2 * i + 1) / count);
    surface(dir.setFromSphericalCoords(1, phi, i * 2.39996));
  }
  for (const s of [-1, 1]) {
    assert.equal(surface(dir.set(0.17 * s, 0.04, 1).normalize()), 101);
    assert.equal(surface(dir.set(s, 0.05, 0.05).normalize()), 91);
    assert.equal(surface(dir.set(0.66 * s, 0.02, 1).normalize()), 92);
  }
  assert.equal(surface(dir.set(0.01, 1, 0.02).normalize()), 90);
  assert.equal(surface(dir.set(0.01, -1, 0.02).normalize()), 102);
  assert.equal(surface(dir.set(0.04, 0.08, -1).normalize()), 93);
});

test("the guide's plume follows acceleration and settles without streaming a new mesh", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig),
    walker = new Walker({ ...spawn, z: 20 });
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const { guideThrust } = rig.fabric.uniforms;
  const mesh = rig.bot.children[0];
  const geometry = mesh.geometry;
  function sample(frames, reduce = false) {
    for (let i = 0; i < frames; i++) {
      walker.step(1 / 60);
      const saved = { ...walker.pose };
      pose(walker, 0, 1 / 60, reduce);
      assert.deepEqual(walker.pose, saved);
      assert.ok(guideThrust.value >= 0 && guideThrust.value <= 1);
    }
    return guideThrust.value;
  }
  const rest = sample(1);
  walker.keys.add("w");
  const run = sample(20);
  walker.dash();
  const dash = sample(4);
  assert.ok(rest > 0 && run > rest && dash > run);
  assert.equal(sample(1, true), 0);
  walker.stop();
  walker.pose = { ...spawn };
  assert.equal(sample(1), rest);
  assert.equal(mesh.geometry, geometry);
  assert.equal(geometry.attributes.position.version, 0);
  assert.equal(geometry.index.version, 0);
});

test("deck shadows stay on the guide housing and leave both emissive finishes lit", () => {
  const { plazaSun } = require("./.compiled/sun-pass");
  const { fabric } = require("./.compiled/coat").coatMaterial();
  const floor = new T.MeshBasicMaterial();
  const sun = plazaSun(
    {},
    new T.Group(),
    floor,
    new T.Vector3(-16, 24, -9),
    false,
  );
  sun.receive(fabric, "coat");
  const shader = {
    vertexShader: fabric.vertexShader,
    fragmentShader: fabric.fragmentShader,
    uniforms: {},
  };
  fabric.onBeforeCompile(shader, {});
  const { fragmentShader } = shader;
  assert.match(
    fragmentShader,
    /if\(surface\.w<3\.5\)\s*\{\s*float blocked=plazaLight\(\)/,
  );
  assert.ok(
    fragmentShader.includes("surface.w==4.") &&
      fragmentShader.includes("surface.w==5."),
  );
  assert.equal(shader.uniforms.plazaDepth.value.isDepthTexture, true);
  fabric.dispose();
  floor.dispose();
});

test("the guide answers the last bow on the solo clock and releases on a dash", () => {
  const { CompanionMoments } = require("./.compiled/companion-moments");
  const scene = new T.Scene(),
    rig = explorer(scene);
  const lids = rig.fabric.uniforms.guideLids;
  const { position, tailoring } = rig.bot.children[0].geometry.attributes;
  const screen = new T.Box3();
  for (let i = 0; i < position.count; i++)
    if (tailoring.getW(i) === 101)
      screen.expandByPoint(new T.Vector3().fromBufferAttribute(position, i));
  // Both arcs and the longest open eyes stay inside the lit glass.
  for (const x of [-0.068, 0.068])
    for (const y of [-0.028, 0.036]) {
      assert.ok(screen.containsPoint(new T.Vector3(x, y, 0.22)));
    }
  for (const hz of [30, 120])
    for (const mode of ["full", "single", "interrupt", "reduced"]) {
      // Face the lens to isolate the bow from the rear idle glance.
      const w = new Walker({ ...spawn, x: 0, z: 10, yaw: spawn.heading });
      const moments = new CompanionMoments();
      const pose = animateVisitor(rig, moments);
      pose(w, 0, 0, false);
      const start = { ...w.pose };
      if (mode === "single") {
        for (let j = 0; j < 4; j++) {
          assert.ok(w.danceStep());
          w.dance.advance(4);
        }
      } else for (let j = 0; j < 4; j++) assert.ok(w.danceStep());
      assert.ok(w.danceStep());
      let peak = 0,
        cut = false;
      for (let i = 0; i < 9 * hz; i++) {
        w.step(1 / hz);
        pose(w, 0, 1 / hz, mode === "reduced");
        const time = w.dance.time;
        if (mode === "reduced" || (!cut && (time < 7.14 || time >= 8.32)))
          assert.equal(lids.value, 0);
        if (time > 7.63 && time < 7.69 && mode !== "reduced") {
          assert.ok(rig.bot.rotation.x > 0.3 && lids.value > 0.95);
          assert.ok(rig.bot.position.y < 1.65);
          peak++;
          if (mode === "interrupt") {
            assert.ok(w.dash());
            cut = true;
          }
        }
        if (cut && !moments.waltz.weight) assert.equal(lids.value, 0);
      }
      assert.equal(peak > 0, mode !== "reduced");
      assert.equal(cut, mode === "interrupt");
      assert.equal(lids.value, 0);
      if (!cut) assert.deepEqual(w.pose, start);
      assert.equal(position.version, 0);
    }
  require("./.compiled/parts").disposeScene(scene);
});

test("recognition, curiosity and a dancer’s smile blend on the painted face without moving the player", () => {
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig),
    w = new Walker({ ...spawn, x: 0, z: -7, heading: 0, yaw: 0 });
  const original = { ...w.pose };
  function sample(n, reduce = false) {
    for (let i = 0; i < n; i++) {
      w.step(1 / 60);
      animate(w, 0, 1 / 60, reduce);
    }
  }
  animate.notice({ x: 1, z: -5 });
  sample(26);
  assert.ok(rig.head.rotation.y > 0.19 && rig.gaze.x > 0.23);
  assert.ok(rig.mood.x > 0.87 && rig.mood.w > 0.29);
  sample(45);
  assert.ok(rig.mood.w < 0.02);
  animate.notice(null);
  sample(24);
  assert.ok(rig.mood.z < 0.01);
  animate.notice("core");
  sample(24);
  assert.ok(rig.mood.z > 0.85 && rig.gaze.y > 0.25);
  w.danceStep();
  sample(26);
  assert.ok(rig.mood.y < 0.05 && rig.mood.z < 0.03);
  sample(33);
  assert.ok(rig.mood.x > 0.17);
  assert.deepEqual(w.pose, original);
  rig.express("wink");
  assert.equal(rig.mood.length(), 0);
  sample(1, true);
  assert.equal(rig.mood.length() + rig.flow.length(), 0);
});
test("turning away from the chessboard releases the downward gaze", () => {
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig),
    w = new Walker({ ...spawn, x: -8.6, z: 11.4, heading: 0, yaw: 0 });
  animate.notice("chess");
  for (let i = 0; i < 40; i++) animate(w, 0, 1 / 60, false);
  assert.ok(rig.gaze.y < -0.39 && rig.head.rotation.x > 0.09);
  w.pose.heading = Math.PI;
  for (let i = 0; i < 90; i++) animate(w, 0, 1 / 60, false);
  assert.ok(Math.abs(rig.gaze.y) < 0.02 && rig.mood.z < 0.01);
});

test("the neutral silhouette has a 3:2 leg to back ratio in the plaza and the fitting room", () => {
  const { disposeScene } = require("./.compiled/parts");
  for (const mode of ["walk", "stand"]) {
    const scene = new T.Scene(),
      rig = explorer(scene, undefined, mode);
    const pose = animateVisitor(rig);
    pose(new Walker({ ...spawn, x: 0, z: 12, heading: 0 }), 0, 0, true);
    const point = new T.Vector3();
    const height = (y) => rig.torso.localToWorld(point.set(0, y, 0)).y;
    const hips = height(-0.05),
      shoulders = height(0.552);
    for (const { boot } of rig.limbs) {
      const ankle = boot.getWorldPosition(point).y;
      const ratio = (hips - ankle) / (shoulders - hips);
      assert.ok(Math.abs(ratio - 1.5) < 0.005, "leg/back " + ratio);
    }
    // Check the complete fitted front including the inset and brooch.
    const p = rig.torso.children.find((o) => o.isMesh).geometry.attributes.position;
    let front = 0;
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) > 0.39 && p.getY(i) < 0.45)
        front = Math.max(front, p.getZ(i));
    assert.ok(front > 0.19 && front < 0.198, "bodice depth " + front);
    const neck = rig.head.getWorldPosition(point).y - shoulders;
    assert.ok(neck > 0.042 && neck < 0.049, "collar " + neck);
    const face = rig.head.getWorldScale(point).y;
    assert.ok(face > 0.895 && face < 0.905, "portrait height scale " + face);
    disposeScene(scene);
  }
});

test("both sleeves gather above the braid and puff below the narrow shoulder line", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  animateVisitor(rig)(new Walker({ ...spawn }), 0, 0, true);
  for (const { arm, s } of rig.limbs) {
    const sleeve = arm.children.find((part) => part.isMesh);
    const { position, tailoring } = sleeve.geometry.attributes;
    const v = new T.Vector3();
    arm.updateMatrix();
    let peak = -Infinity,
      outside = -Infinity,
      shoulder = 0, depth = 0,
      span = 0;
    for (let i = 0; i < position.count; i++) {
      if (tailoring.getW(i) !== 112) continue;
      v.fromBufferAttribute(position, i).applyMatrix4(arm.matrix);
      const x = s * v.x;
      span = Math.max(span, x);
      peak = Math.max(peak, v.y);
      if (x > 0.265) outside = Math.max(outside, v.y);
      if (v.y >= 0.465) shoulder = Math.max(shoulder, x);
      depth = Math.max(depth, Math.abs(v.z));
    }
    // The cap meets the collar on the inside, falling away at the
    // deltoid before flaring just enough to cover the lower trim.
    assert.ok(peak > 0.54 && peak < 0.55);
    assert.ok(outside > 0.49 && outside < peak - 0.022);
    assert.ok(shoulder > 0.3 && shoulder < 0.32);
    assert.ok(span > 0.335 && span < 0.35);
    assert.ok(depth > 0.10 && depth < 0.11);
  }
});

test("the shorter upper sleeves overlap the elbow on both walk and display rigs", () => {
  const { disposeScene } = require("./.compiled/parts");
  for (const mode of ["walk", "stand"]) {
    const scene = new T.Scene(),
      rig = explorer(scene, undefined, mode);
    for (const { arm, forearm } of rig.limbs) {
      const upper = -forearm.position.y;
      assert.ok(upper >= 0.32 && upper <= 0.33);
      assert.equal(arm.scale.y, 1);
      assert.equal(forearm.scale.y, 1);
      // A little overlap hides the joint in a bend. The old sleeve cap
      // would stick out behind the shortened elbow at the keyboard.
      const sleeve = arm.children.find((o) => o.isMesh);
      const { position } = sleeve.geometry.attributes;
      let lowest = 0;
      for (let j = 0; j < position.count; j++)
        lowest = Math.min(lowest, position.getY(j));
      const overlap = -lowest - upper;
      assert.ok(overlap > 0.04 && overlap < 0.05);
    }
    disposeScene(scene);
  }
});

test("the walk and portrait rigs keep a tapered palm and narrow rounded finger pads", () => {
  const { disposeScene } = require("./.compiled/parts");
  for (const mode of ["walk", "stand"]) {
    const scene = new T.Scene(),
      rig = explorer(scene, undefined, mode);
    for (const { forearm } of rig.limbs) {
      const { position, tailoring } = forearm.children[0].geometry.attributes;
      const palm = new T.Box3(),
        p = new T.Vector3();
      const fingers = Array.from({ length: 4 }, () => []);
      for (let i = 0; i < position.count; i++) {
        if (tailoring.getZ(i) !== 5) continue;
        const d = tailoring.getY(i);
        p.fromBufferAttribute(position, i);
        if (d === 0) palm.expandByPoint(p);
        else if (d > 0) fingers[d - 1].push(p.clone());
      }
      // The cloth gathers above the cuff instead of hugging the forearm.
      let cuff = 0, fullness = 0;
      for (let i = 0; i < position.count; i++) {
        if (tailoring.getW(i) !== 100 || tailoring.getZ(i) !== 0) continue;
        const width = Math.abs(position.getZ(i));
        if (position.getY(i) < -0.294) cuff = Math.max(cuff, width);
        else fullness = Math.max(fullness, width);
      }
      assert.ok(cuff > 0.05 && fullness > 1.55 * cuff && fullness < 0.1);
      const width = palm.max.z - palm.min.z;
      assert.ok(width > 0.09 && width < 0.103, "palm width " + width);
      const middle = new T.Box3().setFromPoints(fingers[2]);
      const reach = palm.min.y - middle.min.y;
      assert.ok(reach > 0.066 && reach < 0.075, "exposed middle finger " + reach);
      for (const points of fingers) {
        const root = new T.Box3().setFromPoints(points);
        const tip = new T.Box3().setFromPoints(
          points.filter((p) => p.y < root.min.y + 0.003),
        );
        const span = root.max.z - root.min.z;
        assert.ok(span < 0.025 && span > 0.019);
        assert.ok(!tip.isEmpty() && tip.max.z - tip.min.z < 0.65 * span);
        assert.ok(root.max.y - root.min.y > 3 * span);
      }
    }
    disposeScene(scene);
  }
});

test("hands flex independently, open into the dance and keep the piano contact pad steady", () => {
  const r = explorer(new T.Scene()),
    w = new Walker({ ...spawn }),
    step = animateVisitor(r);
  const poses = r.hands.map((p) => p.clone());
  for (let i = 0; i < 600; i++) step(w, (i * 1000) / 60, 1 / 60, false);
  assert.ok(!r.hands[1].equals(poses[1]));
  assert.ok(r.fingers[0].x > r.fingers[0].w && r.hands[1].z > r.hands[0].z);
  assert.equal(r.fabric.uniforms.fingers.value, r.fingers);
  for (const { forearm, s } of r.limbs) {
    const tags = forearm.children[0].geometry.attributes.tailoring;
    const digits = new Set();
    for (let i = 0; i < tags.count; i++)
      if (tags.getZ(i) === 5) {
        assert.equal(tags.getX(i), s);
        digits.add(tags.getY(i));
      }
    assert.deepEqual([...digits].sort(), [-1, 0, 1, 2, 3, 4]);
  }
  w.danceStep();
  for (let i = 0; i < 16; i++) {
    w.step(1 / 60);
    step(w, 0, 1 / 60, false);
  }
  assert.ok(r.fingers[0].x > r.fingers[0].w && r.hands.every((p) => p.z > 0));
  const saved = r.fingers.map((v) => v.clone());
  const sit = require("./.compiled/pianist").pianist(r, 0, 0);
  for (let i = 0; i < 8; i++) sit.step([45], 1 / 60, false);
  assert.ok(r.fingers[1].x < r.fingers[0].x);
  assert.equal(r.fingers[1].z, 0);
  sit.leave();
  assert.deepEqual(r.fingers, saved);
  require("./.compiled/parts").disposeScene(r.body.parent);
});

test("the first dance hold frames a folded hand and a trailing arm without turning the walker", (t) => {
  const rig = explorer(new T.Scene()), walker = new Walker({ ...spawn, heading: 0 });
  const pose = animateVisitor(rig, new CompanionMoments());
  t.after(() => require("./.compiled/parts").disposeScene(rig.body.parent));
  const here = { ...walker.pose };
  pose(walker, 0, 0, false);
  walker.danceStep();
  for (let i = 1; i <= 84; i++) {
    walker.step(1 / 60);
    pose(walker, (i * 1000) / 60, 1 / 60, false);
  }
  assert.ok(walker.dance.holdingPose);
  assert.deepEqual(walker.pose, here);
  const aim = new T.Vector3(), centre = rig.torso.getWorldPosition(new T.Vector3());
  assert.ok(rig.torso.getWorldDirection(aim).x > 0.64);
  assert.ok(rig.head.getWorldDirection(aim).z > 0.96);
  assert.ok(Math.abs(rig.skirt.getWorldDirection(aim).x) < 0.32);
  const palm = new T.Box3(), index = new T.Box3(), far = new T.Box3();
  sampleHand(rig, 0, (p, d) => {
    if (d === 0) palm.expandByPoint(p.sub(centre));
    if (d === 4) index.expandByPoint(p.sub(centre));
  });
  sampleHand(rig, 1, (p) => far.expandByPoint(p.sub(centre)));
  palm.getCenter(aim);
  assert.ok(Math.abs(aim.x) < 0.04 && aim.y > 0.3 && aim.y < 0.37 && aim.z > 0.2);
  assert.ok(index.max.x > aim.x + 0.05 && index.max.y > aim.y + 0.05);
  assert.ok(far.min.x > 0.35 && far.max.z < -0.28 && far.max.y < aim.y);
  const stand = new ModelStand({
    action: "waltz", near: true, paused: true, expression: "calm",
  });
  t.after(() => stand.dispose());
  const view = new T.PerspectiveCamera(25, 1, 0.05, 30);
  for (const [width, height] of [[600, 600], [350, 570]]) {
    stand.place(view, { x: 0, y: 0, width, height }, width, height, 0);
    for (const joint of [stand.rig.head, stand.rig.limbs[0].forearm]) {
      joint.localToWorld(aim.set(0, joint === stand.rig.head ? 0.16 : -0.38, 0));
      aim.project(view);
      assert.ok(Math.abs(aim.x) < 0.86 && Math.abs(aim.y) < 0.9);
    }
  }
});

test("both arms float at rest with independent wrist and finger motion", () => {
  const rig = explorer(new T.Scene()),
    w = new Walker({ ...spawn }),
    step = animateVisitor(rig);
  const samples = [[], []];
  for (let i = 0; i < 360; i++) {
    step(w, (i * 1000) / 60, 1 / 60, false);
    if (i < 60) continue;
    rig.limbs.forEach(({ arm, forearm }, j) => {
      const f = rig.fingers[j];
      samples[j].push([
        arm.rotation.x,
        forearm.rotation.x,
        forearm.rotation.y,
        rig.hands[j].w,
        f.x - f.y,
        f.y - f.z,
        f.z - f.w,
      ]);
    });
  }
  for (const frames of samples)
    for (const [k, threshold] of [
      0.1, 0.14, 0.42, 0.12, 0.05, 0.05, 0.05,
    ].entries()) {
      const v = frames.map((frame) => frame[k]);
      assert.ok(Math.max(...v) - Math.min(...v) > threshold, "joint " + k);
      for (let i = 1; i < v.length; i++)
        assert.ok(Math.abs(v[i] - v[i - 1]) < 0.04);
    }
  require("./.compiled/parts").disposeScene(rig.body.parent);
});

test("the carried journal resumes a live unfinished entry or uses the latest public issue", () => {
  const { pocketLeaf } = require("./.compiled/pocket-reading");
  const entries = [
    { slug: "docker", updated: 19 },
    { slug: "community:5", updated: 10 },
  ];
  const marks = [
    { slug: "community:9", percent: 21 },
    { slug: "docker", percent: 100 },
    { slug: "community:5", percent: 33 },
  ];
  assert.deepEqual(pocketLeaf(entries, { enabled: true, marks }), {
    entry: entries[1],
    number: 2,
    direction: 1,
  });
  assert.equal(
    pocketLeaf(entries, { enabled: false, marks }).entry,
    entries[0],
  );
  assert.equal(
    pocketLeaf(entries, { enabled: true, marks: [] }).entry,
    entries[0],
  );
  assert.equal(pocketLeaf([], { enabled: true, marks }), undefined);
});

test("the same book reaches the hands and releases the walk lens on desktop, portrait and landscape", () => {
  const { PocketReading } = require("./.compiled/pocket-reading");
  const { CompanionMoments } = require("./.compiled/companion-moments");
  const { composeWalk } = require("./.compiled/walk-options");
  const scene = new T.Scene(),
    rig = explorer(scene);
  const m = new CompanionMoments(),
    w = new Walker({ ...spawn, heading: 0 }),
    saved = { ...w.pose };
  m.enabled = true;
  const animate = animateVisitor(rig, m);
  const entry = { slug: "docker", title: "Docker" };
  let now = 0;
  for (const [width, height, fps, side] of [
    [1440, 900, 60, "center"],
    [390, 844, 30, "left"],
    [844, 390, 120, "right"],
  ]) {
    const view = new T.PerspectiveCamera(53, 1, 0.1, 300);
    composeWalk(view, side, width, height);
    view.position.set(w.pose.x + 1, 2.1, w.pose.z + 4);
    view.lookAt(w.pose.x, 1, w.pose.z);
    view.updateMatrixWorld();
    const projection = view.projectionMatrix.clone();
    const shot = new PocketReading(m, entry),
      page = { style: {} };
    let ready = 0,
      draws = 0,
      paperFrames = 0;
    const detach = shot.attach(page, () => ready++);
    for (let frame = 0; frame < 2 * fps; frame++) {
      if (shot.advance(1 / fps, false)) {
        animate(w, (now += 1000 / fps), 1 / fps, false);
        const zoom = shot.frame(view);
        draws++;
        if (shot.amount === 1) {
          const spine = m.volume
            .getWorldPosition(new T.Vector3())
            .project(zoom);
          assert.ok(Math.abs(spine.x) < 0.16 && Math.abs(spine.y) < 0.16);
        }
      }
      shot.unfold();
      if (page.style.transform) {
        assert.ok(m.volume.visible && m.reading > 0.99);
        assert.doesNotMatch(page.style.transform, /NaN|Infinity/);
        paperFrames++;
      }
    }
    assert.ok(draws < fps * 0.7 && paperFrames > fps * 0.3);
    assert.equal(ready, 1);
    assert.equal(page.style.transform, "");
    assert.equal(page.style.visibility, "visible");
    assert.equal(shot.moving, false);
    assert.equal(shot.close(), true);
    assert.equal(shot.close(), false);
    for (let i = 0; i < fps + 2 && !shot.finished; i++) {
      if (shot.advance(1 / fps, false)) {
        animate(w, (now += 1000 / fps), 1 / fps, false);
        shot.frame(view);
      }
      shot.unfold();
    }
    assert.equal(page.style.visibility, "hidden");
    assert.equal(shot.finished, true);
    assert.equal(shot.frame(view), view);
    assert.ok(view.projectionMatrix.equals(projection));
    assert.equal(m.pocket, undefined);
    assert.equal(m.volume.visible, false);
    assert.deepEqual(w.pose, saved);
    detach();
  }
  assert.equal(
    rig.body.children.filter((o) => o.name === "Pocket journal").length,
    1,
  );
  require("./.compiled/parts").disposeScene(scene);
});

test("cancelling pickup never presents the page, reduced motion reads and returns in one frame", () => {
  const { PocketReading } = require("./.compiled/pocket-reading");
  const m = new (require("./.compiled/companion-moments").CompanionMoments)();
  const scene = new T.Scene(),
    rig = explorer(scene),
    w = new Walker({ ...spawn });
  const animate = animateVisitor(rig, m);
  const camera = new T.PerspectiveCamera();
  const page = { style: {} };
  const entry = { slug: "docker", title: "Docker" };
  const shot = new PocketReading(m, entry);
  let ready = 0;
  shot.attach(page, () => ready++);
  for (let k = 0; k < 11; k++) shot.advance(0.07, false);
  shot.unfold();
  assert.ok(page.style.transform);
  shot.close();
  for (let k = 0; k < 11; k++) {
    shot.advance(0.07, false);
    shot.unfold();
  }
  assert.equal(ready, 0);
  assert.equal(m.pocket, undefined);
  const behind = new PocketReading(m, entry);
  for (let k = 0; k < 10; k++) behind.advance(0.075, false);
  animate(w, 0, 0.05, false);
  camera.updateMatrixWorld();
  assert.equal(
    behind.frame(camera),
    camera,
    "A spine behind the lens cannot pull the camera off-axis",
  );
  behind.close();
  behind.advance(0, true);
  animate(w, 0, 0, true);
  const quick = new PocketReading(m, entry);
  quick.advance(0, true);
  animate(w, 0, 0, true);
  assert.ok(m.volume.visible);
  assert.equal(quick.frame(camera), camera);
  quick.attach(page, () => ready++);
  assert.equal(ready, 1);
  assert.equal(quick.moving, false);
  quick.close();
  quick.advance(0, true);
  animate(w, 1, 0, true);
  quick.unfold();
  assert.ok(quick.finished && !m.volume.visible && !m.pocket);
  require("./.compiled/parts").disposeScene(scene);
});

test("the pocket edition prints the selected blog entry only once per change", (t) => {
  const text = [];
  const canvas = { getContext: () => ctx };
  const ctx = new Proxy(
    {
      canvas,
      createLinearGradient: () => ({ addColorStop() {} }),
      measureText: (s) => ({ width: s.length * 10 }),
      fillText: (s) => text.push(s),
    },
    { get: (obj, key) => obj[key] ?? (() => {}) },
  );
  const original = global.document;
  t.after(() => {
    if (original === undefined) delete global.document;
    else global.document = original;
  });
  global.document = { createElement: () => canvas };
  const book = require("./.compiled/pocket-journal").journal();
  const entry = {
    slug: "one",
    title: "Chuyện trên mây",
    summary: "Đọc về Docker",
    minutes: 5,
  };
  const blank = book.material.map.version;
  const stale = { ...entry, title: "Old selection" };
  for (let i = 0; i < 3; i++) assert.equal(book.prepare(stale), false);
  assert.equal(book.material.map.version, blank);
  book.open(entry);
  const first = book.material.map.version;
  assert.equal(first, blank + 1);
  assert.ok(!text.includes(stale.title));
  const { index, attributes, boundingSphere } = book.geometry;
  const bytes = [index, ...Object.values(attributes)]
    .reduce((sum, a) => sum + a.array.byteLength, 0);
  assert.ok(bytes <= 1232 && index.count === 84);
  assert.ok(attributes.uv.normalized && attributes.color.normalized);
  assert.ok(boundingSphere && boundingSphere.radius < 0.23);
  assert.deepEqual([canvas.width, canvas.height], [512, 768]);
  assert.ok(
    ["AI ENGINEER BLOG", entry.title, entry.summary, "5 phút đọc"].every((s) =>
      text.includes(s),
    ),
  );
  book.open(entry);
  assert.equal(book.material.map.version, first);
  text.length = 0;
  book.open({ ...entry, title: "Bài mới" });
  assert.ok(!text.includes("ENGINEER"));
  assert.ok(
    text.includes("Bài mới") && book.material.map.version === first + 1,
  );
  assert.equal(
    book.geometry.attributes.uv.count,
    book.geometry.attributes.position.count,
  );
  require("./.compiled/parts").disposeScene(book);
});

test("only an uninterrupted free walk can anticipate the automatic reading", () => {
  const { CompanionMoments } = require("./.compiled/companion-moments");
  const w = new Walker({ ...spawn });
  const m = new CompanionMoments();
  const wait = (reduce = false) => {
    for (let i = 0; i < 69; i++) m.step(w, 0.1, true, reduce);
    return m.preparingJournal;
  };
  assert.equal(wait(), false);
  m.enabled = true;
  assert.equal(wait(true), false);
  m.solo = true;
  assert.equal(wait(), false);
  m.solo = false;
  w.pose = { ...w.pose };
  assert.equal(wait(), true);
  m.pocket = { entry: { title: "New issue" }, amount: 0.5 };
  assert.equal(m.preparingJournal, false);
  assert.equal(wait(), false);
  m.pocket = undefined;
  m.welcome = 1;
  assert.equal(wait(), false);
  assert.equal(m.volume, undefined);
});

test("eight quiet seconds reveal the carried blog instead of a dance gesture, even at the rail", () => {
  const { CompanionMoments } = require("./.compiled/companion-moments");
  for (const z of [10, 21]) {
    const scene = new T.Scene(),
      rig = explorer(scene),
      m = new CompanionMoments();
    m.enabled = true;
    const w = new Walker({ ...spawn, x: 0, z, heading: 0 });
    const pose = animateVisitor(rig, m);
    let opens = 0;
    m.article = () => {
      opens++;
      return { slug: "intro", title: "AI Engineer Blog" };
    };
    for (const hz of [12, 24, 60, 144]) {
      w.pose = { ...w.pose };
      pose(w, 0, 0, false);
      opens = 0;
      let first;
      for (let i = 1; i <= hz * 13; i++) {
        if (i === hz * 8 && z === 10)
          pose.reaction.voice = { line: "signal", progress: 0.4, mouth: 0.72 };
        if (i === hz * 10) pose.reaction.voice = undefined;
        pose(w, (i * 1000) / hz, 1 / hz, false);
        if (i === hz * 9 && z === 10) assert.ok(rig.mood.w > 0.6);
        if (m.volume?.visible) first ??= i / hz;
        assert.equal(m.waltz.clasp, 0);
        assert.ok(!m.clouds || !m.reading);
        if (i >= 9 * hz)
          assert.ok(m.volume.visible && m.reading > 0.99 && rig.gaze.y < -0.8);
      }
      assert.ok(Math.abs(first - 8) < 0.1, String(first));
      assert.equal(opens, 1);
    }
    require("./.compiled/parts").disposeScene(scene);
  }
});

test("quiet moments are local to free walking, release on dance input, and sleep on reduced motion", () => {
  const scene = new T.Scene(),
    rig = explorer(scene);
  const m = new (require("./.compiled/companion-moments").CompanionMoments)();
  const w = new Walker({ ...spawn, x: 0, z: 21, heading: 0 }),
    saved = { ...w.pose },
    step = animateVisitor(rig, m);
  const tick = (n, reduced = false) => {
    for (let i = 0; i < n; i++) step(w, i * 50, 0.05, reduced);
  };
  m.enabled = true;
  tick(121);
  assert.ok(m.clouds > 0.99 && rig.head.rotation.x < -0.24);
  assert.equal(scene.getObjectByName("Pocket journal"), undefined);
  tick(200);
  const book = scene.getObjectByName("Pocket journal");
  assert.ok(book.visible && m.reading > 0.99);
  assert.ok(
    rig.head.rotation.x < 0.2 && rig.gaze.y < -0.8 && book.position.y > 1.36,
  );
  const grips = rig.hands.map((h) => h.clone());
  tick(29);
  assert.ok(rig.hands.every((h, i) => !h.equals(grips[i])));
  for (const limb of rig.limbs) {
    const palm = limb.forearm.localToWorld(new T.Vector3(0, -0.394, 0));
    assert.ok(book.getWorldPosition(new T.Vector3()).distanceTo(palm) < 0.155);
  }
  assert.deepEqual(w.pose, saved);
  w.danceStep();
  tick(5);
  assert.equal(book.visible, false);
  assert.equal(m.reading, 0);
  w.pose = { ...spawn };
  m.welcome = 1;
  tick(2, true);
  assert.equal(m.pet, 0);
  assert.ok(!book.visible);
  require("./.compiled/parts").disposeScene(scene);
});

test("the portrait tapers gradually from the cheekbones to the chin at the fitted head scale", () => {
  const rig = explorer(new T.Group());
  const face = rig.face;
  const scale = face.getWorldScale(new T.Vector3());
  const pos = face.geometry.attributes.position;
  const widths = new Map();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    widths.set(
      y,
      Math.max(widths.get(y) ?? 0, Math.abs(pos.getX(i)) * scale.x),
    );
  }
  const rows = [...widths].sort(([a], [b]) => a - b);
  const chin = rows[0][0];
  function halfWidth(y) {
    const i = rows.findIndex(([h]) => h >= y);
    const [lo, a] = rows[i - 1],
      [hi, b] = rows[i];
    return T.MathUtils.lerp(a, b, (y - lo) / (hi - lo));
  }
  const cheek = halfWidth(0.14);
  const jaw = halfWidth(0.06);
  assert.ok(jaw > cheek * 0.54 && jaw < cheek * 0.59);
  const base = halfWidth(0.036);
  assert.ok(base > cheek * 0.228 && base < cheek * 0.238);
  // The edge should turn continuously as it approaches the cheek,
  // without a straight V below the lip or a square corner at the jaw.
  let tangent = 0;
  for (let i = 1; rows[i][0] < 0.1; i++) {
    const [y, w] = rows[i],
      [prevY, prevW] = rows[i - 1];
    const angle = Math.atan2((y - prevY) * scale.y, w - prevW);
    assert.ok(angle > tangent && angle - tangent < 0.32, "jaw at " + y);
    tangent = angle;
  }
  assert.ok(cheek < 1.04 * (0.14 - chin) * scale.y);
  for (let i = 1; rows[i][0] < 0.14; i++)
    assert.ok(rows[i][1] > rows[i - 1][1]);
  require("./.compiled/parts").disposeScene(rig.body.parent);
});

test("neutral face thirds match and the tip projects beyond bridge and upper lip", (t) => {
  const { faceSurface } = require("./.compiled/portrait-face");
  const face = faceSurface("female");
  t.after(() => face.dispose());
  const { position, uv } = face.attributes;
  const midline = [];
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(uv.getX(i) - 0.5) > 1e-6) continue;
    midline.push({
      y: position.getY(i),
      z: position.getZ(i),
      atlas: 512 * (1 - uv.getY(i)),
    });
  }
  const chin = midline[0],
    base = midline.find((p) => Math.abs(p.atlas - 344) < 0.01),
    brow = midline.find((p) => Math.abs(p.atlas - 200) < 0.01),
    hairline = midline.find((p) => Math.abs(p.y - 0.242) < 1e-6);
  assert.ok(base && brow && hairline);
  const lower = base.y - chin.y;
  assert.ok(Math.abs(brow.y - base.y - lower) < 1e-6);
  assert.ok(Math.abs(hairline.y - brow.y - lower) < 1e-6);
  const tip = midline.reduce((a, b) => (a.z > b.z ? a : b));
  assert.ok(tip.y > base.y && tip.y < base.y + 0.01);
  assert.ok(tip.z - brow.z > 0.012 && tip.z - brow.z < 0.019);
  assert.ok(tip.z - base.z > 0.014 && tip.z - base.z < 0.02);
});

test("the slimmer temples preserve the space between the pupils", (t) => {
  const { faceSurface } = require("./.compiled/portrait-face");
  const face = faceSurface("female");
  t.after(() => face.dispose());
  const { position, uv } = face.attributes;
  const row = [];
  for (let i = 0; i < position.count; i++)
    if (Math.abs(position.getY(i) - 0.136) < 1e-6)
      row.push([uv.getX(i), position.getX(i)]);
  for (const side of [-1, 1]) {
    const temple = Math.max(...row.map(([, x]) => side * x));
    assert.ok(temple > 0.112 && temple < 0.115);
    const centre = 0.5 + (side * 0.923) / 6;
    const pupil = row.find(([u]) => Math.abs(u - centre) < 1e-5);
    assert.ok(pupil && Math.abs(pupil[1] - side * 0.0605) < 1e-5);
  }
});

test("the crown rises above the temples in a shallow continuous arc", (t) => {
  const { hairstyle } = require("./.compiled/hairstyle");
  const cap = new T.Mesh(hairstyle());
  t.after(() => require("./.compiled/parts").disposeScene(cap));
  // Sample just behind the part, clear of the free curl and the pins.
  const ray = new T.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  function top(x) {
    ray.ray.origin.set(x, 0.39, -0.042);
    const hit = ray.intersectObject(cap)[0];
    assert.ok(hit, "gap in crown at " + x);
    return hit.point.y;
  }
  const peak = top(0);
  assert.ok(peak > 0.348 && peak < 0.357);
  cap.geometry.computeBoundingBox();
  const loop = cap.geometry.boundingBox.max.y;
  assert.ok(loop > 0.474 && loop < 0.486 && loop - peak > 0.116);
  for (const s of [-1, 1]) {
    const inner = top(s * 0.06),
      outer = top(s * 0.12);
    assert.ok(peak - inner > 0.006 && peak - inner < 0.016);
    assert.ok(inner - outer > 0.032 && inner - outer < 0.048);
    assert.ok(top(s * 0.15) > 0.258);
  }
});

function portraitCanvas(t, extras = {}) {
  const images = [];
  for (const [name, value] of Object.entries({
    document: Object.assign(new EventTarget(), {
      createElement: () => ({ getContext: () => ctx }),
    }),
    ...extras,
    Image: class {
      constructor() {
        images.push(this);
        this.naturalWidth = 1774;
        this.naturalHeight = 887;
      }
    },
    Path2D: class {},
  })) {
    const previous = Object.getOwnPropertyDescriptor(global, name);
    Object.defineProperty(global, name, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(global, name, previous);
      else delete global[name];
    });
  }
  const noop = () => {},
    gradient = () => ({ addColorStop: noop });
  let tiles = 0;
  const ctx = new Proxy(
    {
      createRadialGradient: gradient,
      createLinearGradient: gradient,
      drawImage: () => tiles++,
    },
    { get: (target, key) => target[key] ?? noop },
  );
  return { images, tiles: () => tiles };
}

test("the fitting preview sleeps between poses and wakes immediately for input and focus", (t) => {
  const { mountStand } = require("./.compiled/fitting-stage");
  portraitCanvas(t, {
    window: new EventTarget(),
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  let focused = true,
    paint,
    wakes = 0,
    paints = 0,
    reads = 0;
  document.hasFocus = () => focused;
  const view = {
    action: "idle",
    near: false,
    paused: false,
    expression: "calm",
  };
  const area = {
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 354, height: 520 }),
  };
  const renderer = {
    domElement: {
      get clientWidth() {
        reads++;
        return 390;
      },
      clientHeight: 844,
    },
    render() {
      paints++;
    },
  };
  const stage = mountStand(area, null, view, (fn) => {
    paint = fn;
    wakes++;
  });
  const frame = (now) => paint(renderer, now);
  assert.equal(frame(0), 50);
  assert.equal(frame(15), 35);
  assert.equal(reads, 1);
  stage.rotate(0.13);
  assert.equal(frame(16), 50);
  stage.update({ ...view, near: true });
  assert.ok(Math.abs(frame(17) - 1000 / 24) < 1e-6);
  assert.equal(paints, 3);
  focused = false;
  window.dispatchEvent(new Event("blur"));
  assert.equal(frame(60), Infinity);
  assert.equal(paints, 3);
  focused = true;
  window.dispatchEvent(new Event("focus"));
  assert.equal(wakes, 4);
  assert.ok(frame(4000) > 40);
  stage.update({ ...view, action: "run" });
  assert.equal(frame(4001), 0);
  stage.update({ ...view, paused: true });
  assert.equal(frame(4002), Infinity);
  assert.equal(paints, 6);
  stage.dispose();
  window.dispatchEvent(new Event("focus"));
  assert.equal(paint, null);
});
test("the portrait scales its design sheet once across asynchronous iris and lid repaints", (t) => {
  const { images } = portraitCanvas(t);
  const scales = [];
  const make = document.createElement;
  document.createElement = () => {
    const sheet = make();
    const brush = sheet.getContext();
    let depth = 0;
    brush.save = () => depth++;
    brush.restore = () => depth--;
    brush.scale = (x, y) => {
      if (!depth) scales.push([x, y]);
    };
    return sheet;
  };
  const { face, express } = require("./.compiled/portrait-face").portraitFace(
    "female",
  );
  const map = face.material.map;
  express("wink");
  images[0].onload();
  express("smile");
  express("calm");
  assert.deepEqual(scales, [[2, 2]]);
  assert.equal(map.image.getContext().imageSmoothingQuality, "high");
  assert.equal(face.material.map, map);
  require("./.compiled/parts").disposeScene(face);
});

test("the iris sheet can arrive during a wink and a closed preview releases both art textures", (t) => {
  const { images, tiles } = portraitCanvas(t);
  let wakes = 0;
  const scene = new T.Scene(),
    rig = explorer(scene, () => wakes++);
  const eye = images.find((img) => img.src.endsWith("eye.webp"));
  const silk = images.find((img) => img.src.endsWith("silk.webp"));
  assert.equal(rig.fabric.uniforms.printed.value, false);
  rig.express("wink");
  const map = rig.face.material.map;
  assert.deepEqual([map.image.width, map.image.height], [1024, 1536]);
  assert.equal(map.anisotropy, 4);
  const version = map.version;
  eye.onload();
  assert.equal(map.version, version + 1);
  assert.equal(tiles(), 2);
  rig.express("wink");
  assert.equal(map.version, version + 1);
  rig.express("calm");
  assert.equal(tiles(), 2);
  assert.equal(map.version, version + 1);
  silk.onload();
  const cloth = rig.fabric.uniforms.silkMap.value;
  assert.equal(cloth.image, silk);
  assert.equal(cloth.anisotropy, 4);
  assert.equal(rig.fabric.uniforms.printed.value, true);
  assert.equal(wakes, 2);
  let released = 0;
  cloth.addEventListener("dispose", () => released++);
  require("./.compiled/parts").disposeScene(scene);
  assert.equal(eye.onload, null);
  assert.equal(silk.onload, null);
  assert.equal(released, 1);
  const late = new T.Scene();
  explorer(late, () => wakes++);
  require("./.compiled/parts").disposeScene(late);
  assert.ok(images.every((img) => img.onload === null));
});

test("manual expressions stay independent on the same live face and silk sources", (t) => {
  const { images, tiles } = portraitCanvas(t);
  const { disposeScene } = require("./.compiled/parts");
  function visit(mode) {
    const scene = new T.Scene();
    const rig = explorer(scene, undefined, mode);
    const shader = {
      uniforms: {},
      vertexShader: T.ShaderLib.basic.vertexShader,
      fragmentShader: T.ShaderLib.basic.fragmentShader,
    };
    rig.face.material.onBeforeCompile(shader, {});
    return {
      rig,
      map: rig.face.material.map,
      pose: shader.uniforms.portraitPose,
      cloth: () => rig.fabric.uniforms.silkMap.value,
      close: () => disposeScene(scene),
    };
  }
  const walk = visit("walk"),
    stand = visit("stand");
  assert.notEqual(walk.map, stand.map);
  assert.equal(walk.map.source, stand.map.source);
  stand.rig.express("wink");
  assert.equal(walk.pose.value, 0);
  assert.equal(stand.pose.value, 1);
  assert.equal(images.length, 2);
  for (const image of images) image.onload();
  assert.equal(tiles(), 2);
  assert.equal(walk.cloth().source, stand.cloth().source);
  const initial = [walk.map.source.version, walk.cloth().source.version];
  walk.close();
  for (const [selection, expected] of [
    ["smile", 2],
    ["calm", 0],
    ["wink", 1],
  ]) {
    stand.rig.express(selection);
    assert.equal(stand.pose.value, expected);
    const next = visit("stand");
    assert.equal(next.pose.value, 0);
    assert.equal(next.map.source, stand.map.source);
    assert.equal(next.cloth().source, stand.cloth().source);
    assert.deepEqual(
      [next.map.source.version, next.cloth().source.version],
      initial,
    );
    next.close();
  }
  assert.equal(tiles(), 2);
  stand.close();
  const cold = visit("walk");
  assert.notEqual(cold.map.source, stand.map.source);
  assert.equal(images.length, 4);
  cold.close();
  assert.ok(images.every((image) => image.onload === null));
});

test("the long panels fall from the hips without a hooked front or a buckled back", (t) => {
  const skirt = require("./.compiled/evening-skirt").eveningSkirt();
  t.after(() => skirt.dispose());
  const { position: p, tailoring: a } = skirt.attributes;
  for (const side of [-1, 1]) {
    for (const seam of [1, 100]) {
      const line = [];
      for (let i = 0; i < p.count; i++) {
        if (a.getY(i) > -25 || a.getX(i) !== seam || side * p.getX(i) <= 0)
          continue;
        line.push([-p.getY(i), p.getZ(i)]);
      }
      line.sort(([a], [b]) => a - b);
      assert.ok(line.length >= 8);
      const [hip, top] = line[0], [hem, bottom] = line.at(-1);
      const sweep = bottom - top;
      if (seam === 1) assert.ok(sweep >= 0 && sweep < 0.038, "front sweep " + sweep);
      else assert.ok(sweep < -0.12 && sweep > -0.18, "back sweep " + sweep);
      for (const [depth, z] of line) {
        const drop = top + (sweep * (depth - hip)) / (hem - hip);
        assert.ok(Math.abs(drop - z) < 0.004, "seam deviation " + (z - drop));
      }
    }
  }
});

test("both gold borders fall straight below the front opening", (t) => {
  const skirt = require("./.compiled/evening-skirt").eveningSkirt();
  t.after(() => skirt.dispose());
  const { position: p, tailoring: a } = skirt.attributes;
  for (const s of [-1, 1]) {
    const seam = [];
    for (let i = 0; i < p.count; i++)
      if (a.getX(i) === 1 && a.getY(i) <= -42 && s * p.getX(i) > 0)
        seam.push([-p.getY(i), s * p.getX(i)]);
    seam.sort(([a], [b]) => a - b);
    assert.ok(seam.length >= 7);
    const [top, start] = seam[0], [hem, end] = seam.at(-1);
    assert.ok(end > 0.19 && end - start < 0.03 && start < end);
    for (const [y, x] of seam) {
      const line = start + (end - start) * (y - top) / (hem - top);
      assert.ok(Math.abs(x - line) < 0.002, "gold border deviated at " + y);
    }
  }
});

test("the split trains reach below the knees and the painted panels have matching reverse seams", () => {
  const g = require("./.compiled/evening-skirt").eveningSkirt();
  const { position: p, tailoring: a } = g.attributes;
  const seams = new Map();
  let low = 0;
  for (let i = 0; i < p.count; i++) {
    if (a.getY(i) >= 0) continue;
    low = Math.min(low, p.getY(i));
    const key = [p.getX(i), p.getY(i), p.getZ(i), a.getY(i), a.getW(i)].join(
      "/",
    );
    seams.set(key, (seams.get(key) ?? 0) + a.getX(i));
    if (p.getY(i) < -0.46 && p.getZ(i) > 0)
      assert.ok(Math.abs(p.getX(i)) > 0.15);
  }
  assert.ok(low < -0.73 && seams.size > 300);
  assert.ok([...seams.values()].every((v) => v === 0));
  g.dispose();
});

test("both hands clear the pleated skirt through idle breathing, shifts and the behind-the-back clasp", () => {
  const rig = explorer(new T.Scene());
  const m = new (require("./.compiled/companion-moments").CompanionMoments)();
  const step = animateVisitor(rig, m);
  const w = new Walker({ ...spawn });
  const ray = new T.Raycaster(),
    point = new T.Vector3(),
    radial = new T.Vector3(),
    origin = new T.Vector3();
  const skirt = rig.skirt.children[0];
  skirt.material.side = T.DoubleSide;
  const idleSamples = [
    0,
    Math.PI / 0.0052,
    1500,
    (3 * Math.PI) / 0.0052,
    3150,
    4500,
    6700,
    8700,
    8850,
    9150,
    10000,
    10700,
    11300,
    11350,
    14800,
    15700,
  ];
  const danceSamples = [
    4200, 4250, 4280, 4300, 4330, 4380, 4580, 5000, 5300, 5400, 5450, 5500,
    5600,
  ];
  for (const samples of [idleSamples, danceSamples]) {
    let elapsed = 0;
    m.enabled = m.solo = samples === danceSamples;
    w.pose = { ...spawn };
    step(w, 0, 0, false);
    for (const t of samples) {
      do {
        const dt = Math.min(50, t - elapsed);
        elapsed += dt;
        step(w, elapsed, dt * 0.001, false);
      } while (elapsed < t);
      rig.body.updateMatrixWorld(true);
      for (const { forearm } of rig.limbs) {
        const glove = forearm.children[0],
          pos = glove.geometry.attributes.position;
        let samples = 0;
        for (let i = 0; i < pos.count; i++) {
          if (pos.getY(i) > -0.27) continue;
          point.fromBufferAttribute(pos, i).applyMatrix4(glove.matrixWorld);
          rig.skirt.getWorldPosition(radial);
          radial.y = point.y;
          radial.sub(point).normalize();
          // Cast from outside both layers so even an embedded fingertip is detected.
          ray.set(origin.copy(point).addScaledVector(radial, -0.35), radial);
          const hit = ray.intersectObject(skirt)[0];
          if (!hit) continue;
          samples++;
          assert.ok(
            hit.distance > 0.355,
            "hand clearance " + (hit.distance - 0.35),
          );
        }
        if (!samples) {
          // A raised glove can miss every horizontal ray only when it clears the waist.
          const fingertips = new T.Box3().setFromObject(glove, true).min.y;
          const waist = new T.Box3().setFromObject(skirt, true).max.y;
          assert.ok(
            fingertips > waist,
            `missing skirt intersection at ${t} ms`,
          );
        }
      }
    }
  }
  require("./.compiled/parts").disposeScene(rig.body.parent);
});

test("the collar stays bare below the cheek wisps and both upper sleeves retain their gold bands", () => {
  const { batchOutfit } = require("./.compiled/outfit");
  for (const mode of ["walk", "stand"]) {
    const scene = new T.Scene(),
      rig = explorer(scene, undefined, mode);
    const { geometry } = batchOutfit(scene, rig.body, rig.fabric, mode);
    const { position: p, tailoring: a } = geometry.attributes;
    const sides = new Set(),
      bands = new Set();
    for (let i = 0; i < a.count; i++) {
      if (a.getZ(i) === 0 && a.getW(i) === 94) bands.add(a.getX(i));
      if (a.getZ(i) !== 1 || p.getZ(i) < 0.09) continue;
      assert.ok(p.getY(i) > 0.034 || Math.abs(p.getX(i)) > 0.119);
      if (p.getY(i) < 0.12 && Math.abs(p.getX(i)) < 0.09)
        sides.add(Math.sign(p.getX(i)));
    }
    assert.deepEqual(sides, new Set([-1, 1]));
    assert.deepEqual(bands, new Set([-1, 1]));
    require("./.compiled/parts").disposeScene(scene);
  }
});

test("the fringe keeps its roots, independent tips and eye clearance after batching", () => {
  const { batchOutfit } = require("./.compiled/outfit");
  const scene = new T.Scene(),
    rig = explorer(scene);
  const batch = batchOutfit(scene, rig.body, rig.fabric);
  const {
    attributes: { position, tailoring },
    index,
  } = batch.geometry;
  // Recover only the fringe in local head space. Both the root (-1)
  // and tip (-101) have to survive the signed byte conversion.
  const roots = new Set(),
    tips = new Set(),
    strands = [];
  const fringe = (i) => tailoring.getZ(i) === 1 && tailoring.getY(i) < 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    if (![a, b, c].some(fringe)) continue;
    assert.ok([a, b, c].every(fringe));
    strands.push(a, b, c);
  }
  const g = new T.BufferGeometry(),
    p = new T.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  g.setAttribute("position", p);
  g.setIndex(strands);
  const vertices = new Set(strands);
  for (const i of vertices) {
    const length = -tailoring.getY(i) - 1;
    assert.ok(length >= 0 && length <= 100);
    if (!length) {
      assert.ok(position.getY(i) > 0.3);
      roots.add(tailoring.getW(i));
    }
    if (length === 100) tips.add(tailoring.getW(i));
  }
  assert.deepEqual(tips, roots);
  assert.ok(tips.size >= 16);
  // Track the long diagonal lock separately from each temple sweep.
  // Its end sits just under the right iris, away from the nose.
  let curl = Infinity, left = Infinity, right = Infinity;
  for (const i of vertices) {
    const x = position.getX(i), y = position.getY(i);
    if (position.getZ(i) < 0.11 || Math.abs(x) > 0.145) continue;
    if (x < -0.1) left = Math.min(left, y);
    else if (x > 0.1) right = Math.min(right, y);
    else curl = Math.min(curl, y);
  }
  assert.ok(curl > 0.097 && curl < 0.104, "centre curl " + curl);
  const sweep = [...vertices].filter((i) => position.getZ(i) > 0.14);
  assert.ok(sweep.some((i) => tailoring.getY(i) === -101 &&
    position.getX(i) > 0.07 &&
    position.getX(i) < 0.093 && position.getY(i) < 0.105));
  assert.ok(sweep.some((i) => Math.abs(position.getX(i)) < 0.013 &&
    position.getY(i) < 0.136 && position.getY(i) > 0.117));
  assert.ok(left > 0.112 && left < 0.121, "left sweep " + left);
  assert.ok(right > 0.109 && right < 0.118, "right sweep " + right);
  const locks = new T.Mesh(g, rig.fabric),
    face = new T.Mesh(rig.face.geometry, rig.face.material);
  const ray = new T.Raycaster();
  // Stress the entire lower fringe with a uniform displacement slightly
  // larger than the measured motion of the lock over the bridge.
  for (const x of [-0.004, 0, 0.004])
    for (const y of [-0.004, 0.004]) {
      for (const i of vertices) {
        const loose = tailoring.getY(i) < -23;
        p.setXYZ(
          i,
          position.getX(i) + (loose ? x : 0),
          position.getY(i) + (loose ? y : 0),
          position.getZ(i),
        );
      }
      g.computeBoundingSphere();
      for (const offset of [-0.72, 0, 0.72])
        for (const side of [-1, 0, 1]) {
          const target = new T.Vector3(
            side * 0.055,
            side ? 0.135 : 0.108,
            side ? 0.124 : 0.148,
          );
          const start = target.clone().add(new T.Vector3(offset, 0, 1));
          ray.set(start, target.sub(start).normalize());
          assert.equal(
            ray.intersectObjects([face, locks])[0]?.object === face,
            true,
            JSON.stringify({ x, y, side, offset }),
          );
        }
    }
  g.dispose();
  require("./.compiled/parts").disposeScene(scene);
});

test("the sweeping fringe leaves both pupil centres visible from the front and shallow side angles", () => {
  const rig = explorer(new T.Group());
  rig.head.updateWorldMatrix(true, true);
  for (const x of [-0.05, 0.05]) {
    for (const y of [0.134, 0.14]) {
      for (const offset of [-0.4, -0.2, 0, 0.2, 0.4]) {
        const target = new T.Vector3(x, y, 0.119);
        const start = rig.head.localToWorld(
          target.clone().add(new T.Vector3(offset, 0, 1)),
        );
        const direction = rig.head.localToWorld(target).sub(start).normalize();
        const hit = new T.Raycaster(start, direction).intersectObject(
          rig.head,
        )[0];
        assert.equal(
          hit?.object === rig.face,
          true,
          JSON.stringify({ x, y, offset }),
        );
      }
    }
  }
  require("./.compiled/parts").disposeScene(rig.body.parent);
});
test("the fringe clears the nose and the far iris stays readable in both three-quarter views", () => {
  const rig = explorer(new T.Group());
  const { head, face } = rig;
  head.updateWorldMatrix(true, true);
  function visible(x, y, z, offset) {
    const target = new T.Vector3(x, y, z);
    const start = head.localToWorld(
      target.clone().add(new T.Vector3(offset, 0, 1)),
    );
    const dir = head.localToWorld(target).sub(start).normalize();
    const hit = new T.Raycaster(start, dir).intersectObject(head)[0];
    assert.equal(hit?.object === face, true, JSON.stringify({ x, y, offset }));
    return hit.uv;
  }
  // A high side view used to hide one side of the nose behind the curl.
  for (const side of [-1, 1]) {
    for (const [y, z] of [
      [0.106, 0.142],
      [0.11, 0.1465],
      [0.114, 0.145],
    ]) {
      const target = head.localToWorld(new T.Vector3(0, y, z));
      const start = head.localToWorld(new T.Vector3(side, y + 0.16, z + 0.06));
      const dir = target.clone().sub(start).normalize();
      const hit = new T.Raycaster(start, dir).intersectObject(head)[0];
      assert.equal(hit?.object === face, true, "fringe at " + y);
      assert.ok(hit.point.distanceTo(target) < 0.005);
    }
  }
  for (const offset of [-0.72, -0.38, 0, 0.38, 0.72]) {
    const nose = visible(0, 0.108, 0.148, offset);
    assert.ok(Math.abs(nose.x - 0.5) < 0.01);
    for (const side of [-1, 1]) {
      const pupil = visible(side * 0.055, 0.135, 0.124, offset);
      // Centre of the painted iris, within the pupil at neutral gaze.
      assert.ok(Math.abs(Math.abs(pupil.x - 0.5) * 512 - 70) < 7);
      assert.ok(Math.abs((1 - pupil.y) * 512 - 277) < 4);
    }
  }
  require("./.compiled/parts").disposeScene(rig.body.parent);
});

test("the closer walk lens keeps the whole standing figure visible through wall compression", () => {
  const {
    Lens,
    walkReach,
    walkFocus,
    walkMaxZoom,
  } = require("./.compiled/lens.js");
  const { frameBoom } = require("./.compiled/boom.js");
  const rig = explorer(new T.Scene()),
    w = new Walker({ ...spawn, x: 0, z: 12, heading: 0 });
  animateVisitor(rig)(w, 0, 0, true);
  rig.body.updateMatrixWorld(true);
  const lens = new Lens(walkMaxZoom);
  lens.change(100);
  lens.step(0, true);
  assert.equal(lens.value, 2.6);
  const p = new T.Vector3();
  for (const aspect of [16 / 9, 390 / 844]) {
    const reach = walkReach(aspect, lens.value),
      c = new T.PerspectiveCamera(53, aspect, 0.05, 300);
    const target = new T.Vector3(0, walkFocus(reach), 12);
    for (const pitch of [-0.26, 0.147, 0.5, 1.18])
      for (const yaw of [0, 1.4, Math.PI])
        for (const compression of [0.1, 0.55, 0.75, 1]) {
          frameBoom(
            c,
            target,
            Math.sin(yaw),
            Math.cos(yaw),
            reach * Math.cos(pitch) * compression,
            reach,
            pitch,
          );
          c.updateMatrixWorld();
          rig.body.traverseVisible((mesh) => {
            if (!mesh.isMesh) return;
            const pos = mesh.geometry.attributes.position;
            for (let i = 0; i < pos.count; i++) {
              p.fromBufferAttribute(pos, i)
                .applyMatrix4(mesh.matrixWorld)
                .project(c);
              assert.ok(
                Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1,
              );
            }
          });
        }
  }
});

test("manual fitting zoom enlarges the face continuously on phone and desktop while paused", () => {
  const mode = {
    action: "idle",
    near: false,
    paused: true,
    expression: "calm",
  };
  const stand = new ModelStand(mode),
    c = new T.PerspectiveCamera();
  for (const [width, height] of [
    [380, 760],
    [1200, 820],
  ]) {
    let previous = 0;
    for (const zoom of [1, 1.5, 2, 2.9, 3, 3.1, 4, 5]) {
      stand.apply({ ...mode, near: zoom > 1, zoom });
      assert.equal(
        stand.place(c, { x: 0, y: 0, width, height }, width, height, 0),
        false,
      );
      const [a, b] = [-0.05, 0.05].map((x) =>
        stand.rig.head.localToWorld(new T.Vector3(x, 0.14, 0.119)).project(c),
      );
      for (const p of [a, b])
        assert.ok(Math.abs(p.x) < 0.7 && Math.abs(p.y) < 0.92);
      assert.ok(b.x - a.x > previous);
      previous = b.x - a.x;
    }
  }
  stand.dispose();
});

test("live close-ups fit the jaw, lifted curl and both sidelocks in the stand at every angle, and freeze on pause", () => {
  const mode = {
    action: "idle",
    near: true,
    paused: false,
    expression: "calm",
  };
  const stand = new ModelStand(mode);
  const point = new T.Vector3(),
    camera = new T.PerspectiveCamera(25, 1, 0.05, 30);
  const surface = stand.rig.face;
  const batch = stand.rig.body.getObjectByName("Traveller tailoring");
  const headView = new T.Matrix4();
  const { plazaSun } = require("./.compiled/sun-pass.js");
  const floor = new T.MeshBasicMaterial();
  const pass = plazaSun(
    {},
    new T.Group(),
    floor,
    new T.Vector3(-16, 24, -9),
    true,
  );
  pass.receive(surface.material, "person");
  const shader = {
    uniforms: {},
    vertexShader: T.ShaderLib.basic.vertexShader,
    fragmentShader: T.ShaderLib.basic.fragmentShader,
  };
  surface.material.onBeforeCompile(shader, {});
  assert.equal(shader.uniforms.eyes.value, stand.rig.gaze);
  assert.equal(shader.uniforms.mood.value, stand.rig.mood);
  assert.ok(shader.uniforms.plazaDepth.value.isDepthTexture);
  assert.ok(shader.fragmentShader.includes("plazaLight()"));
  floor.dispose();
  assert.ok(!shader.fragmentShader.includes("#include <map_fragment>"));
  assert.ok(shader.fragmentShader.includes("#include <opaque_fragment>"));
  const layouts = [
    [1360, 820, { x: 435, y: 65, width: 667, height: 607 }],
    [390, 844, { x: 20, y: 84, width: 350, height: 570 }],
    [568, 320, { x: 170, y: 6, width: 301, height: 243 }],
  ];
  for (const action of ["idle", "run", "dash", "jump"]) {
    stand.apply({ ...mode, action });
    for (const [width, height, area] of layouts) {
      for (let i = 0; i < 18; i++) {
        stand.turn(Math.PI / 9);
        assert.equal(stand.place(camera, area, width, height, 1 / 24), true);
        stand.root.updateMatrixWorld(true);
        batch.onBeforeRender(null, stand.root, camera);
        headView.multiplyMatrices(
          camera.matrixWorldInverse,
          stand.rig.head.matrixWorld,
        );
        const joint = stand.rig.fabric.uniforms.outfitView.value.findIndex(
          (m) => m.equals(headView),
        );
        assert.ok(joint >= 0);
        for (const mesh of [surface, batch]) {
          const { position: pos, stitch } = mesh.geometry.attributes;
          let tested = 0;
          for (let j = 0; j < pos.count; j++) {
            if (stitch && stitch.getX(j) !== joint) continue;
            tested++;
            point.fromBufferAttribute(pos, j);
            if (stitch)
              point
                .applyMatrix4(headView)
                .applyMatrix4(camera.projectionMatrix);
            else point.applyMatrix4(mesh.matrixWorld).project(camera);
            const x = ((point.x + 1) * width) / 2 - area.x,
              y = ((1 - point.y) * height) / 2 - area.y;
            assert.ok(x > 0 && x < area.width && y > 0 && y < area.height);
          }
          assert.ok(tested > 0);
        }
      }
    }
  }
  const [w, h, area] = layouts[1];
  stand.apply(mode);
  for (let i = 0; i < 59; i++) stand.place(camera, area, w, h, 1 / 24);
  const paused = stand.rig.gaze.clone();
  assert.equal(paused.z, 4);
  stand.apply({ ...mode, paused: true });
  assert.equal(stand.place(camera, area, w, h, 0.1), false);
  assert.deepEqual(stand.rig.gaze, paused);
  stand.apply({ ...mode, expression: "wink" });
  for (let i = 0; i < 96; i++) {
    stand.place(camera, area, w, h, 1 / 24);
    assert.deepEqual(stand.rig.gaze.toArray(), [0, 0, 0]);
  }
  stand.apply({ ...mode, near: false });
  const previous = stand.rig.flow.clone();
  assert.equal(stand.place(camera, area, w, h, 0.1), true);
  assert.ok(stand.rig.flow.clone().sub(previous).length() > 0.001);
  stand.apply({ ...mode, near: false, paused: true });
  previous.copy(stand.rig.flow);
  assert.equal(stand.place(camera, area, w, h, 0.1), false);
  assert.deepEqual(stand.rig.flow, previous);
  stand.dispose();
});

test("the frozen portrait keeps the batched hair and coat on the same head at every zoom", () => {
  const { visitor } = require("./.compiled/visitor.js");
  const scene = new T.Scene(),
    actor = visitor(scene, new T.Vector3(-16, 24, -9));
  const w = new Walker({ ...spawn, x: 0, z: 12, heading: Math.PI });
  actor(w, 0, 0, true);
  scene.updateMatrixWorld(true);
  const c = new T.PerspectiveCamera(53, 1.5, 0.05, 300);
  c.position.set(0, 2, 19);
  c.updateMatrixWorld();
  const source = actor.body.getObjectByName("Traveller tailoring");
  source.onBeforeRender(null, scene, c);
  const view = new Viewfinder(c, new T.Vector3(0, 1, 12), 7, 0.147, actor);
  view.togglePortrait();
  const sitter = view.portrait.sitter;
  const clone = sitter.getObjectByName(source.name);
  const coat = sitter.children[actor.body.children.indexOf(actor.head.parent)];
  assert.equal(clone.geometry, source.geometry);
  const { outfitView, outfitNormal } = actor.fabric.uniforms;
  const expectCoat = (camera, torso) => {
    const modelView = new T.Matrix4().multiplyMatrices(
      camera.matrixWorldInverse,
      torso.matrixWorld,
    );
    assert.ok(
      modelView.elements.every(
        (n, i) => Math.abs(n - outfitView.value[0].elements[i]) < 1e-6,
      ),
    );
    const normal = new T.Matrix3().getNormalMatrix(modelView);
    assert.ok(
      normal.elements.every(
        (n, i) => Math.abs(n - outfitNormal.value[0].elements[i]) < 1e-6,
      ),
    );
  };
  for (const aspect of [1.55, 390 / 844]) {
    view.reset();
    for (const factor of [1, 1.75, 2]) {
      view.zoom(factor);
      view.rotate(53, 8);
      const camera = view.place(aspect);
      sitter.updateMatrixWorld(true);
      clone.onBeforeRender(null, scene, camera);
      expectCoat(camera, coat);
    }
  }
  source.onBeforeRender(null, scene, c);
  expectCoat(c, actor.head.parent);
  require("./.compiled/parts").disposeScene(scene);
});

test("a portrait follows the lens from the captured head angle without inheriting a blink", () => {
  const rig = explorer(new T.Group());
  rig.body.position.set(0, -0.069, 12);
  rig.body.rotation.y = Math.PI;
  rig.torso.position.y = 1;
  rig.head.rotation.y = 0.51;
  const camera = new T.PerspectiveCamera(53, 1.5, 0.1, 200);
  camera.position.set(0, 2, 19);
  const finder = new Viewfinder(
    camera,
    new T.Vector3(0, 1.66, 12),
    7,
    0.1,
    rig,
  );
  finder.togglePortrait();
  const aim = () => {
    finder.place(390 / 844);
    finder.portrait.aimEyes(rig.gaze);
    return rig.gaze.x;
  };
  rig.gaze.z = 4;
  assert.ok(aim() < -0.32);
  assert.equal(rig.gaze.z, 0);
  finder.rotate(-78, 0);
  assert.ok(aim() > 0.56);
  finder.rotate(430, 0);
  assert.equal(Math.abs(aim()), 0);
  assert.equal(rig.head.rotation.y, 0.51);
  assert.equal(rig.body.rotation.y, Math.PI);
  rig.express("calm");
  assert.deepEqual(rig.gaze.toArray(), [0, 0, 0]);
});

test("both palms follow the recital and chess rail mitres, and W releases the pose", () => {
  const { stageRails, gripOffset } = require("./.compiled/rail-contact");
  const rig = explorer(new T.Scene()), moments = new CompanionMoments();
  const pose = animateVisitor(rig, moments), contact = new RailContact();
  moments.enabled = true;
  for (const rail of stageRails) {
    for (const { a, b, nx, nz } of rail) {
      const heading = Math.atan2(nx, nz);
      const standing = (t, gap) => ({
        x: a.x + (b.x - a.x) * t - gap * nx,
        z: a.z + (b.z - a.z) * t - gap * nz,
        heading: heading + 0.32,
        yaw: heading,
      });
      assert.ok(!contact.find(standing(0.05, 0.39)), "too close to post");
      assert.ok(!contact.find(standing(0.5, 0.47)), "too far from rail");
      assert.ok(!contact.find({ ...standing(0.5, 0.4), heading: heading + Math.PI }));
      const w = new Walker(standing(0.5, 0.38));
      assert.ok(contact.find(w.pose));
      assert.ok(Math.abs(contact.gap - 0.38) < 1e-6);
      assert.ok(Math.abs(contact.turn + 0.32) < 1e-6);
      for (let i = 0; i <= 60; i++)
        pose(w, (1000 * i) / 24, i ? 1 / 24 : 0, false);
      assert.equal(moments.quiet.lean, 1);
      checkRail(rig, { x: -nz, z: nx, half: a.x * nx + a.z * nz - gripOffset }, 1, true);
      const before = { ...w.pose };
      w.keys.add("w", 2500);
      for (let i = 61; i <= 68; i++) {
        w.step(1 / 24);
        pose(w, (1000 * i) / 24, 1 / 24, false);
      }
      assert.equal(moments.quiet.lean, 0);
      assert.ok(Math.hypot(w.pose.x - before.x, w.pose.z - before.z) > 0.5);
    }
  }
});
