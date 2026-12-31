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
function sole(boot, pad) {
  const mesh = boot.children[0],
    pos = mesh.geometry.attributes.position;
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld.elements;
  let y = Infinity;
  let lowest = 0;
  for (let i = 0; i < pos.count; i++) {
    const h =
      m[1] * pos.getX(i) + m[5] * pos.getY(i) + m[9] * pos.getZ(i) + m[13];
    if (h < y) {
      y = h;
      lowest = i;
    }
  }
  if (pad) pad.fromBufferAttribute(pos, lowest);
  return y + 0.078;
}

test("the base walk commits each joint rotation once after blending the pose", (t) => {
  const rig = explorer(new T.Scene()),
    pose = animateVisitor(rig),
    walker = new Walker({ ...spawn });
  const joints = [
    rig.head,
    rig.torso,
    rig.sash,
    rig.tails,
    ...rig.limbs.flatMap(({ thigh, calf, boot, arm, forearm }) => [
      thigh,
      calf,
      boot,
      arm,
      forearm,
    ]),
  ];
  const writes = joints.map(({ quaternion }) =>
    t.mock.method(quaternion, "setFromEuler"),
  );
  for (let i = 0; i < 24; i++) {
    if (i === 6) walker.keys.add("d");
    if (i === 17) walker.keys.clear();
    walker.step(1 / 60);
    pose(walker, (i * 1000) / 60, 1 / 60, false);
    for (const [j, write] of writes.entries()) {
      assert.ok(write.mock.callCount() <= 1, "intermediate pose on joint " + j);
      write.mock.resetCalls();
      const joint = joints[j];
      assert.ok(
        joint.quaternion.angleTo(
          new T.Quaternion().setFromEuler(joint.rotation),
        ) < 1e-6,
      );
    }
  }
});

test("walking outfit sends one set of rigid transforms for the actual lens and retains the unscaled pose at each joint", () => {
  const { batchOutfit } = require("./.compiled/outfit.js");
  const scene = new T.Scene(),
    rig = explorer(scene),
    animate = animateVisitor(rig),
    w = new Walker({ ...spawn });
  const pieces = [];
  scene.traverse((o) => {
    if (o.material === rig.fabric)
      pieces.push({ joint: o.parent, g: o.geometry });
  });
  const batch = batchOutfit(scene, rig.body, rig.fabric);
  const g = batch.geometry,
    { stitch, tailoring } = g.attributes;
  const count = pieces.length;
  assert.equal(count, rig.fabric.defines.OUTFIT_PARTS);
  assert.ok(g.attributes.position.normalized);
  assert.ok(g.attributes.position.array instanceof Int16Array);
  assert.ok(g.index.array instanceof Uint16Array);
  const total = [g.index, ...Object.values(g.attributes)].reduce(
    (sum, a) => sum + a.array.byteLength,
    0,
  );
  assert.ok(g.attributes.color.normalized);
  assert.ok(g.attributes.color.array instanceof Uint8Array);
  assert.match(rig.fabric.vertexShader, /pigment=color\*color;/);
  assert.ok(total <= 308000, "outfit bytes " + total);
  const visible = [];
  scene.traverse((o) => {
    if (o.material === rig.fabric) visible.push(o);
  });
  assert.equal(visible.length, 1);
  assert.equal(visible[0], batch);
  assert.ok(!("blade" in rig) && rig.face.parent);
  // Build the expected order from the actual surfaces, independently
  // of the bake metadata. Keep every triangle and its winding intact.
  const bow = [],
    rest = [];
  const swatch = new T.Color();
  const display = (x) =>
    Math.round(255 * swatch.setRGB(x, 0, 0).convertLinearToSRGB().r);
  let first = 0;
  for (const [j, { g: source }] of pieces.entries()) {
    for (let k = 0; k < source.index.count; k++) {
      const index = source.index.getX(k);
      const isBow =
        pieces[j].joint === rig.pony &&
        source.attributes.tailoring.getZ(index) === 0;
      (isBow ? bow : rest).push(index + first);
    }
    for (let k = 0; k < source.attributes.position.count; k++) {
      assert.equal(stitch.getX(first + k), j);
      for (let axis = 0; axis < 3; axis++) {
        const raw = source.attributes.position.getComponent(k, axis);
        const decoded = g.attributes.position.getComponent(first + k, axis);
        assert.ok(Math.abs(raw - decoded) <= 0.5 / 32767);
        // Loose side locks use sign(p.x) to choose which side opens.
        if (!axis && tailoring.getZ(first + k) === 1)
          assert.equal(Math.sign(decoded), Math.sign(raw));
        assert.equal(
          g.attributes.normal.getComponent(first + k, axis),
          source.attributes.normal.getComponent(k, axis),
        );
        const paint = source.attributes.color.getComponent(k, axis);
        const pigment = g.attributes.color.getComponent(first + k, axis) ** 2;
        // No surface, including the darkest satin, may move more than
        // one display level per channel when the joint palette is packed.
        assert.ok(Math.abs(paint - pigment) <= 1 / 255);
        assert.ok(Math.abs(display(paint) - display(pigment)) <= 1);
      }
      for (let flag = 0; flag < 4; flag++)
        assert.equal(
          tailoring.getComponent(first + k, flag),
          source.attributes.tailoring?.getComponent(k, flag) ?? 0,
        );
    }
    first += source.attributes.position.count;
  }
  assert.ok(bow.length > 0 && bow.length % 3 === 0);
  assert.deepEqual(g.index.array, new Uint16Array(bow.concat(rest)));
  const view = new T.PerspectiveCamera(48, 0.64, 0.1, 150);
  const { outfitView, outfitNormal } = rig.fabric.uniforms;
  const ambient = new T.Matrix4(),
    normal = new T.Matrix3();
  const sphere = new T.Sphere(),
    p = new T.Vector3();
  for (let i = 0; i < 130; i++) {
    if (i === 2) w.keys.add("d");
    if (i === 17) w.jump();
    if (i === 46) w.dash();
    if (i === 70) {
      w.keys.clear();
      w.danceStep();
    }
    w.step(1 / 60);
    animate(w, (i * 1000) / 60, 1 / 60, false);
    scene.updateMatrixWorld();
    view.position.set(5 * Math.sin(i), i % 7, 4 * Math.cos(i));
    view.lookAt(rig.body.position);
    view.updateMatrixWorld();
    batch.onBeforeRender(null, scene, view);
    sphere.copy(g.boundingSphere).applyMatrix4(batch.matrixWorld);
    for (const [j, { joint, g: original }] of pieces.entries()) {
      ambient.multiplyMatrices(view.matrixWorldInverse, joint.matrixWorld);
      assert.ok(ambient.equals(outfitView.value[j]));
      assert.ok(normal.getNormalMatrix(ambient).equals(outfitNormal.value[j]));
      for (let k = 0; k < original.attributes.position.count; k += 41)
        assert.ok(
          sphere.containsPoint(
            p
              .fromBufferAttribute(original.attributes.position, k)
              .applyMatrix4(joint.matrixWorld),
          ),
        );
    }
  }
  assert.equal(stitch.version, 0);
  assert.equal(g.index.version, 0);
});
test("outfit bands reuse vertices without changing a face, joint or shading sample", (t) => {
  const { batchOutfit } = require("./.compiled/outfit");
  const { disposeScene } = require("./.compiled/parts");
  function build(mode) {
    const scene = new T.Scene();
    t.after(() => disposeScene(scene));
    const rig = explorer(scene, undefined, mode);
    return batchOutfit(scene, rig.body, rig.fabric, mode).geometry;
  }
  // Sort whole triangles, preserving winding, repeats and the provoking vertex.
  function faces(index) {
    const triangles = [];
    for (let i = 0; i < index.length; i += 3)
      triangles.push(index.subarray(i, i + 3).join());
    return triangles.sort();
  }
  // FIFO is a model of short-range index reuse, not a GPU timing test.
  function misses(index, size) {
    const cache = new Set();
    let count = 0;
    for (const v of index) {
      if (cache.has(v)) continue;
      if (cache.size === size) cache.delete(cache.values().next().value);
      cache.add(v);
      count++;
    }
    return count;
  }
  const modes = ["walk", "stand"];
  const packed = modes.map(build);
  t.mock.method(require("./.compiled/stitch-bands"), "stitchBands", () => {});
  t.mock.method(require("./.compiled/float-xyz"), "surfaceNormals", (geo) =>
    geo.computeVertexNormals(),
  );
  for (const [i, mode] of modes.entries()) {
    const actual = packed[i],
      reference = build(mode);
    for (const [key, value] of Object.entries(reference.attributes))
      assert.deepEqual(actual.attributes[key].array, value.array, key);
    const before = reference.index.array,
      after = actual.index.array;
    assert.deepEqual(faces(after), faces(before));
    for (const size of [12, 16, 24, 32]) {
      const ratio = misses(after, size) / misses(before, size);
      assert.ok(
        ratio < (size === 16 ? 0.9 : 1),
        mode + " cache " + size + " ratio " + ratio,
      );
    }
  }
});

test("oversized joint accessories leave the unbatched outfit and shader intact", () => {
  const { batchOutfit } = require("./.compiled/outfit");
  const scene = new T.Scene(),
    rig = explorer(scene);
  const original = scene.getObjectsByProperty("material", rig.fabric);
  const first = original[0].geometry;
  first.attributes.position.setX(0, 1.01);
  assert.equal(batchOutfit(scene, rig.body, rig.fabric), undefined);
  assert.equal(rig.fabric.defines.OUTFIT_PARTS, undefined);
  assert.equal(rig.fabric.uniforms.outfitView, undefined);
  assert.deepEqual(
    scene.getObjectsByProperty("material", rig.fabric),
    original,
  );
  for (const o of original) assert.ok(!o.geometry.attributes.stitch);
});
function steady(animate, speed, reduce) {
  // A full sprint plus one stride fits on the central promenade.
  const w = new Walker({ ...spawn, x: 0, z: -20.9, heading: 0 });
  w.stick.z = Math.min(speed / RUN, 1);
  if (speed === SPRINT) w.keys.add("rmb");
  w.velocity.z = speed;
  for (let i = 0; i < 9; i++) {
    w.step(0.1);
    animate(w, 0, 0.1, reduce);
  }
  return w;
}

test("resting feet close without overlap and reopen without snapping on a quick restart", () => {
  const rig = explorer(new T.Scene()),
    step = animateVisitor(rig),
    w = new Walker({ ...spawn, x: 0, z: 12, heading: 0 });
  step(w, 0, 0, true);
  rig.body.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(rig.body, true);
  assert.ok(box.max.y > 1.824 && box.max.y < 1.837, "crown " + box.max.y);
  for (const part of ["thigh", "calf", "boot"]) {
    const [l, r] = rig.limbs.map((l) =>
      new T.Box3().setFromObject(l[part].children[0], true),
    );
    const gap = r.min.x - l.max.x;
    assert.ok(gap > 0 && gap < 0.017, part + " clearance " + gap);
  }
  const { Footstep } = require("./.compiled/gait.js");
  const foot = new Footstep(1);
  for (const moving of [true, false, true, false]) {
    const last = foot.gathered;
    foot.step(0, 2, moving, 0, 0);
    assert.equal(foot.gathered, last);
    foot.step(0, 2, moving, 0, 0.064);
    assert.ok(moving ? foot.gathered < last : foot.gathered > last);
  }
  foot.step(0, 2, false, 0, 0.25);
  assert.equal(foot.gathered, 1);
  foot.step(0, 2, true, 0, 0.12);
  assert.equal(foot.gathered, 0);
});

test("idle weight transfers keep both feet gathered on the deck at ambient and active rates", () => {
  const rig = explorer(new T.Scene()),
    pose = animateVisitor(rig);
  const joint = new T.Vector3();
  for (const hz of [12, 24, 60, 144]) {
    const w = new Walker({ ...spawn, x: 0, z: 12, heading: 0, yaw: Math.PI });
    const original = { ...w.pose };
    pose(w, 0, 0, false);
    const start = rig.limbs.map(({ boot }) =>
      boot.getWorldPosition(new T.Vector3()),
    );
    let min = 0,
      max = 0;
    const palm = new T.Vector3();
    for (let i = 1; i <= hz * 18; i++) {
      w.step(1 / hz);
      pose(w, (i * 1000) / hz, 1 / hz, false);
      const x = rig.torso.position.x;
      min = Math.min(min, x);
      max = Math.max(max, x);
      for (const { forearm } of rig.limbs) {
        forearm.localToWorld(palm.set(0, -0.375, 0.003));
        rig.torso.worldToLocal(palm);
        assert.ok(Math.abs(palm.x) < 0.435 && palm.y < -0.12 && palm.z < 0.17);
      }
      rig.limbs.forEach(({ boot }, k) => {
        assert.ok(boot.getWorldPosition(joint).distanceTo(start[k]) < 0.0015);
        if (i % 6 === 0) {
          const contact = sole(boot);
          assert.ok(contact >= 0 && contact < 0.011);
        }
      });
    }
    assert.ok(min < -0.034 && max > 0.036);
    assert.deepEqual(w.pose, original);
    assert.equal(w.stride, 0);
    assert.equal(w.locomotionActive, false);
    pose(w, 18000, 0, true);
    assert.equal(rig.torso.position.x, 0);
    for (const { forearm } of rig.limbs) assert.equal(forearm.rotation.y, 0);
  }
});

test("idle weight transfer freezes with the preview and releases before the first dance figure", () => {
  const { RestPose } = require("./.compiled/visitor-rest");
  for (const hz of [12, 24, 60, 144]) {
    const idle = new RestPose();
    for (let i = 0; i < hz * 10; i++) idle.step(1 / hz, true, false);
    assert.ok(idle.amount > 0.99);
    const before = { ...idle };
    idle.step(0, true, false);
    assert.deepEqual({ ...idle }, before);
    idle.step(1 / hz, false, false);
    assert.ok(idle.amount > 0 && idle.amount < before.amount);
    const partial = idle.amount;
    idle.step(1 / hz, true, false);
    assert.ok(idle.amount > partial && idle.amount <= before.amount);
    for (let i = 0; i < Math.ceil(0.2 * hz); i++)
      idle.step(1 / hz, false, false);
    assert.deepEqual(idle, new RestPose());
  }
});

test("a third click lands with both palms behind the waist and a fourth opens the arms", () => {
  const { CompanionMoments } = require("./.compiled/companion-moments");
  const rig = explorer(new T.Scene());
  const m = new CompanionMoments();
  m.enabled = true;
  const pose = animateVisitor(rig, m);
  const palms = [new T.Vector3(), new T.Vector3()];
  for (const hz of [12, 24, 60, 144]) {
    const w = new Walker({ ...spawn, heading: 0, yaw: 0 });
    pose(w, 0, 0, false);
    for (let j = 0; j < 3; j++) assert.ok(w.danceStep());
    let held = 0,
      opened = false,
      deck;
    for (let i = 1; i <= hz * 8; i++) {
      w.step(1 / hz);
      pose(w, (1000 * i) / hz, 1 / hz, false);
      if (w.dance.move === 3 && w.dance.holdingPose) {
        held++;
        assert.equal(m.waltz.clasp, 1);
        assert.ok(m.waltz.sink > 0.04 && rig.torso.position.y < 0.965);
        assert.ok(rig.head.rotation.z < -0.17 && rig.mood.x > 0.67);
        assert.ok(rig.gaze.y < -0.45 && rig.gaze.z === 0);
        for (const [j, { forearm, boot }] of rig.limbs.entries()) {
          const p = palms[j];
          rig.torso.worldToLocal(forearm.localToWorld(p.set(0, -0.375, 0.003)));
          assert.ok(
            Math.abs(p.x) < 0.025 && p.z < -0.26 && Math.abs(p.y) < 0.06,
          );
          const contact = sole(boot);
          assert.ok(contact >= -0.001 && contact < 0.012);
        }
        const gap = palms[0].distanceTo(palms[1]);
        assert.ok(gap > 0.02 && gap < 0.055);
        const feet = rig.limbs.map((l) =>
          l.boot.getWorldPosition(new T.Vector3()),
        );
        if (!deck) deck = feet;
        else assert.ok(feet.every((p, j) => p.distanceTo(deck[j]) < 0.0015));
        if (held === 2) assert.ok(w.danceStep());
      }
      if (w.dance.move === 4 && w.dance.time > 6 && w.dance.time < 6.44) {
        assert.equal(m.waltz.clasp, 0);
        opened = rig.limbs.every(({ arm }) => Math.abs(arm.rotation.z) > 1.3);
      }
    }
    assert.ok(held === 2 && opened);
    assert.ok(!m.waltz.weight && !m.volume?.visible);
  }
  require("./.compiled/parts").disposeScene(rig.body.parent);
});

test("the side profile keeps a rounded kneecap through the full running stride", () => {
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig);
  // Sample the silhouette from the front of the thigh to the bottom
  // of its cap. A flat end projects a corner when the shin folds back.
  for (const { thigh, calf } of rig.limbs) {
    const pos = thigh.children[0].geometry.attributes.position;
    for (let i = 0; i <= 12; i++) {
      const angle = (i * Math.PI) / 24;
      let radius = 0;
      for (let j = 0; j < pos.count; j++) {
        const y = pos.getY(j) - calf.position.y;
        if (y > 0.025) continue;
        radius = Math.max(
          radius,
          pos.getZ(j) * Math.cos(angle) - y * Math.sin(angle),
        );
      }
      assert.ok(radius > 0.059 && radius < 0.073, "knee radius " + radius);
    }
  }
  for (const speed of [RUN, SPRINT]) {
    const w = steady(animate, speed, false);
    const dt = cycleLength(speed) / speed / 96;
    const peak = [0, 0];
    for (let i = 0; i < 96; i++) {
      w.step(dt);
      animate(w, i * dt * 1000, dt, false);
      rig.limbs.forEach(({ thigh }, j) => {
        peak[j] = Math.max(peak[j], -thigh.rotation.x);
      });
    }
    // The recovery knee still leads the stride, well below a horizontal thigh.
    for (const angle of peak)
      assert.ok(angle > 0.92 && angle < 1.13, "thigh angle " + angle);
  }
});

test("the ground reference stays planted and the boot clears the deck at all paces", () => {
  const { strideFoot } = require("./.compiled/gait.js");
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig),
    foot = {};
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
          // It is the support reference that stays still. A fixed ankle
          // dragged the toes over 13 cm at running speed.
          strideFoot(foot, i / count, speed);
          const ground = w.pose.z + foot.forward;
          strike ??= ground;
          assert.ok(Math.abs(ground - strike) < 0.00001, "sliding at " + speed);
          assert.ok(y < 0.018, "floating at " + speed);
        }
      }
      assert.ok(Math.abs(w.pose.z - z - length) < 1e-6);
      assert.ok(Math.abs(w.stride - 2 * Math.PI) < 1e-6);
    }
});

test("both soles roll from heel to toe without dragging a planted pad", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  const pad = new T.Vector3(),
    before = new T.Vector3(),
    after = new T.Vector3(),
    previous = new T.Matrix4();
  for (const reduce of [false, true])
    for (const speed of [0.4, 1.6, 2.15, 3.2, 4.5, RUN, SPRINT]) {
      const duration = (supportFraction(speed) * cycleLength(speed)) / speed;
      // Land exactly on both ends of support, even at a slow stick pace.
      const count = Math.max(16, Math.ceil(duration * 120));
      for (const { boot, s } of rig.limbs) {
        const w = steady(pose, speed, reduce);
        w.stride = s === 1 ? 0 : Math.PI;
        const dt = duration / count;
        let slip = 0, start, last;
        for (let i = 0; i <= count; i++) {
          if (i) w.step(dt);
          pose(w, 1000 * i * dt, dt, reduce);
          const height = sole(boot, pad);
          assert.ok(height >= 0 && height < 0.018);
          const matrix = boot.children[0].matrixWorld;
          // Compare the same vertex across frames. When the weight
          // transfers to the toe, the new pivot legitimately lies ahead.
          if (i) {
            before.copy(pad).applyMatrix4(previous);
            after.copy(pad).applyMatrix4(matrix);
            slip += Math.hypot(after.x - before.x, after.z - before.z);
          } else assert.ok(pad.z < -0.04 && pad.z >= -0.061, "heel first");
          previous.copy(matrix);
          const z = boot.getWorldPosition(after).z;
          start ??= z;
          if (i) assert.ok(z >= last - 0.0001, "ankle reversed");
          last = z;
        }
        assert.ok(pad.z > 0.17 && last - start > 0.03, "push off the toe");
        assert.ok(slip < 0.003, `foot ${s} slid ${slip} m at speed ${speed}`);
      }
    }
  require("./.compiled/parts").disposeScene(scene);
});

// Compare one tread vertex in consecutive poses, including the frames
// where the lowest pad changes from heel to ball. Ignore free swing.
function trackPad({ s, boot, calf }) {
  const pad = new T.Vector3(),
    before = new T.Vector3(),
    after = new T.Vector3();
  let height = sole(boot);
  const previous = boot.children[0].matrixWorld.clone();
  return {
    s,
    boot,
    calf,
    slip: 0,
    contacts: 0,
    sample() {
      const last = height;
      height = sole(boot, pad);
      const world = boot.children[0].matrixWorld;
      if (height < 0.018) this.contacts++;
      let slide = 0;
      if (height < 0.014 && last < 0.014) {
        before.copy(pad).applyMatrix4(previous);
        after.copy(pad).applyMatrix4(world);
        slide = Math.hypot(before.x - after.x, before.z - after.z);
        this.slip += slide;
      }
      previous.copy(world);
      assert.ok(height >= 0, "sank into the floor");
      return slide;
    },
  };
}

test("changing pace leaves the loaded pad on the deck without widening the stride", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const before = new T.Vector3(),
    after = new T.Vector3();
  for (const hz of [30, 60, 120]) {
    const dt = 1 / hz;
    for (const [from, to] of [
      [0.4, 1.6],
      [1.6, 0.4],
      [2.15, RUN],
      [RUN, 2.15],
      [RUN, SPRINT],
      [SPRINT, RUN],
    ]) {
      for (let start = 0; start < 12; start++) {
        const reduced = start % 2 === 0;
        const w = steady(pose, from, reduced);
        w.stride = (start * Math.PI) / 12;
        pose(w, 0, 0, reduced);
        const feet = rig.limbs.map(trackPad);
        w.stick.z = Math.min(1, to / RUN);
        w.keys.clear();
        if (to === SPRINT) w.keys.add("rmb");
        for (let i = 1; i <= Math.ceil(0.34 * hz); i++) {
          w.step(dt);
          const stride = w.stride;
          const z = w.pose.z;
          pose(w, 1000 * i * dt, dt, reduced);
          assert.equal(w.stride, stride);
          assert.equal(w.pose.z, z);
          for (const foot of feet) {
            const { boot } = foot;
            foot.sample();
            const { x } = boot.getWorldPosition(before);
            boot.localToWorld(after.set(0, -0.09, 0.2));
            assert.ok(Math.abs(after.x - x) < 0.005, "toe flared out");
            assert.ok(x * foot.s > 0.051 && Math.abs(x) < 0.062);
          }
        }
        for (const { slip } of feet)
          assert.ok(slip < 0.022, `${from} to ${to} at ${hz} Hz slid ${slip} m`);
      }
    }
  }
});

test("a quick W release and restart keeps the loaded foot steady under the hips", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const before = new T.Vector3(),
    after = new T.Vector3();
  for (const hz of [30, 60, 120]) {
    const dt = 1 / hz;
    // Interrupt the hold before the trailing boot releases, during
    // gathering, and just as the first of the two feet settles.
    const delays = [1, 2, 4, Math.round(0.09 * hz), Math.round(0.19 * hz)];
    for (const delay of new Set(delays))
      for (let phase = 0; phase < 24; phase++) {
        const reduce = phase % 2 === 0;
        const w = new Walker({ ...spawn, x: 0, z: 20.7 });
        w.keys.add("w");
        w.velocity.z = -RUN;
        for (let i = 0; i < 9; i++) {
          w.step(0.1);
          pose(w, i * 100, 0.1, reduce);
        }
        w.stride = (phase * Math.PI) / 24;
        pose(w, 900, 0, reduce);
        w.keys.delete("w");
        for (let i = 1; i <= delay; i++) {
          w.step(dt);
          pose(w, 900 + i * dt * 1000, dt, reduce);
        }
        const feet = rig.limbs.map(trackPad);
        w.keys.add("w");
        for (let i = 1; i <= Math.ceil(0.28 * hz); i++) {
          const z = w.pose.z;
          w.step(dt);
          assert.ok(w.pose.z < z, "held input stalled");
          pose(w, 900 + (delay + i) * dt * 1000, dt, reduce);
          assert.ok(Math.abs(rig.torso.position.x) < 0.011, "lateral lurch");
          for (const f of feet) {
            const { boot, s, calf } = f;
            const slide = f.sample();
            assert.ok(slide < 0.02, `skid of ${slide} m at ${hz} Hz`);
            const knee = -s * calf.getWorldPosition(before).x;
            const heel = boot.getWorldPosition(before).x;
            assert.ok(Math.abs(before.z - w.pose.z) < 0.53, "heel dragged behind");
            boot.localToWorld(after.set(0, -0.09, 0.2));
            assert.ok(knee > 0.06 && knee < 0.078);
            assert.ok(-s * heel > 0.05 && -s * heel < 0.063);
            assert.ok(Math.abs(after.x - heel) < 0.005, "toe turned out");
          }
        }
        const contacts = feet[0].contacts + feet[1].contacts;
        assert.ok(contacts / hz >= 0.04, "lost support on restart");
        for (const f of feet)
          assert.ok(f.slip < 0.022, `slid ${f.slip} m after ${delay}/${hz} s`);
      }
  }
});

test("retiming a step survives a frozen frame and releases by the next full cycle", () => {
  const { Footstep, strideFoot } = require("./.compiled/gait.js");
  for (const [from, to] of [
    [1.6, 0.4],
    [0.4, RUN],
    [RUN, 2.15],
  ]) {
    const foot = new Footstep(1);
    const expected = {};
    const dt = 1 / 60;
    let phase = 0.12,
      pace = from;
    foot.step(phase, pace, true, 0, 0.3);
    const anchor = foot.forward;
    const frames = 60 + Math.ceil((60 * cycleLength(to)) / to);
    for (let i = 0; i < frames; i++) {
      phase = (phase + (to * dt) / cycleLength(to)) % 1;
      pace += (to - pace) * (1 - Math.exp(-23 * dt));
      foot.step(phase, pace, true, to * dt, dt, 0, to);
      const { forward, lift, pitch } = foot;
      if (i === 0) assert.ok(Math.abs(forward + to * dt - anchor) < 0.0001);
      foot.step(phase, pace, true, 0, 0, 0, to);
      assert.equal(foot.forward, forward);
      assert.equal(foot.lift, lift);
      assert.equal(foot.pitch, pitch);
    }
    strideFoot(expected, phase, pace);
    assert.equal(foot.forward, expected.forward);
    assert.equal(foot.lift, expected.lift);
    assert.equal(foot.pitch, expected.pitch);
  }
});

test("the ankle travels forward and the knee folds once as the toe leaves the deck", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig),
    point = new T.Vector3();
  for (const reduce of [false, true])
    for (const speed of [0.15, 0.8, 1.6, 3.2, 4.5, RUN, SPRINT]) {
      const w = steady(pose, speed, reduce);
      const support = supportFraction(speed);
      // Follow the release until just before the heel reaches its peak.
      const duration = (0.36 * (1 - support) * cycleLength(speed)) / speed;
      const count = Math.max(16, Math.ceil(120 * duration));
      const dt = duration / count;
      const { boot, calf } = rig.limbs[1];
      w.stride = support * 2 * Math.PI;
      let last, folding = false;
      for (let i = 0; i <= count; i++) {
        if (i) w.step(dt);
        pose(w, i * dt * 1000, dt, reduce);
        const z = boot.getWorldPosition(point).z;
        const height = sole(boot);
        const knee = calf.rotation.x;
        if (i) {
          assert.ok(z >= last.z - 0.0001, "ankle dragged at " + speed);
          assert.ok(height >= last.height - 0.0005, "heel dipped at " + speed);
          if (knee > last.knee + 0.0001) folding = true;
          if (folding) assert.ok(knee >= last.knee - 0.0001, "second kick at " + speed);
        }
        last = { z, height, knee };
      }
      assert.ok(folding);
    }
  require("./.compiled/parts").disposeScene(scene);
});

test("the swing meets the planted step at deck speed on landing and release", () => {
  const { strideFoot } = require("./.compiled/gait.js");
  const from = {},
    to = {};
  const h = 1e-5;
  for (const speed of [0.4, 0.8, 1.2, 2.15, 3.2, 4.5, RUN, SPRINT]) {
    const support = supportFraction(speed);
    // Measure on the swing side. During support the ankle already moves
    // back exactly as far as the root advances.
    for (const phase of [support, 1 - h]) {
      strideFoot(from, phase, speed);
      strideFoot(to, phase + h, speed);
      const travel = h * cycleLength(speed);
      const drift = travel + to.forward - from.forward;
      assert.ok(Math.abs(drift) < travel * 0.005, `slide at ${phase}, ${speed}`);
    }
  }
});

test("both heels settle in one arc without a second kick or a snapping knee", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig),
    point = new T.Vector3();
  for (const reduce of [false, true])
    for (const speed of [0.5, 0.8, 1.2, 1.6, 2.15, 3.2, RUN, SPRINT]) {
      const w = steady(pose, speed, reduce);
      const period = cycleLength(speed) / speed;
      // Sample at about 60 Hz, landing on both heel strikes exactly.
      const count = 2 * Math.ceil(30 * period);
      const dt = period / count;
      w.stride = 0;
      const previous = [];
      for (let i = 0; i <= count; i++) {
        if (i) w.step(dt);
        pose(w, 1000 * i * dt, dt, reduce);
        rig.limbs.forEach(({ boot, calf, s }, j) => {
          const phase = ((i + (s > 0 ? 0 : count / 2)) % count) / count;
          const z = boot.getWorldPosition(point).z;
          const y = sole(boot);
          const knee = calf.rotation.x;
          if (i) {
            const last = previous[j];
            if (phase >= 0.85 || phase === 0) {
              assert.ok(y < last.y + 0.002, "heel bounced at " + speed);
              assert.ok(z > last.z - 0.002, "heel dragged at " + speed);
            }
            const limit = speed <= 2.15 ? 0.18 : 0.46;
            assert.ok(Math.abs(knee - last.knee) < limit, "knee at " + speed);
          }
          previous[j] = { y, z, knee };
        });
      }
    }
  require("./.compiled/parts").disposeScene(scene);
});

test("rear stride keeps planted heels parallel as weight passes over the supporting knee", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  const left = new T.Box3(),
    right = new T.Box3(),
    ankle = new T.Vector3(),
    toe = new T.Vector3(),
    knee = new T.Vector3();
  for (const speed of [0.7, 1.6, 3.2, 4.5, RUN, SPRINT]) {
    const w = steady(pose, speed, false);
    const count = Math.max(96, Math.ceil((120 * cycleLength(speed)) / speed));
    const dt = cycleLength(speed) / (speed * count);
    const support = supportFraction(speed);
    const { boot, calf } = rig.limbs[1];
    w.stride = 0;
    let contact, inner = Infinity, outer = -Infinity;
    for (let i = 0; i < count; i++) {
      if (i) w.step(dt);
      pose(w, 1000 * i * dt, dt, false);
      rig.body.updateMatrixWorld(true);
      // Project the real geometry onto the horizontal screen axis.
      // Include the raised heel and the ankle ornament as the feet pass.
      for (const part of ["thigh", "calf", "boot"]) {
        left.setFromObject(rig.limbs[0][part].children[0], true);
        right.setFromObject(rig.limbs[1][part].children[0], true);
        assert.ok(right.min.x - left.max.x > 0.003, part + " crossed at " + speed);
      }
      boot.getWorldPosition(ankle);
      boot.localToWorld(toe.set(0, -0.09, 0.2));
      calf.getWorldPosition(knee);
      inner = Math.min(inner, knee.x);
      outer = Math.max(outer, knee.x);
      assert.ok(Math.abs(toe.x - ankle.x) < 0.005, "outward toe flick");
      if (i / count <= support) {
        contact ??= ankle.x;
        assert.ok(Math.abs(ankle.x - contact) < 0.001, "sideways slide");
      }
    }
    assert.ok(contact > 0.054 && contact < 0.061, "wide heel strike");
    assert.ok(inner > 0.06 && outer < 0.078, "knee outside the stride");
    if (speed >= 1.6) assert.ok(outer - inner > 0.003, "rigid knees");
  }
  require("./.compiled/parts").disposeScene(scene);
});

test("both feet recover in line while the head steadies above the running step", (t) => {
  const scene = new T.Scene(), rig = explorer(scene), pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const heel = new T.Vector3(), toe = new T.Vector3(), crown = new T.Vector3();
  for (const reduce of [false, true]) {
    for (const speed of [2.15, 3.1, 4.5, RUN, SPRINT]) {
      const w = steady(pose, speed, reduce);
      const n = 120, dt = cycleLength(speed) / (n * speed);
      let farLeft = Infinity, farRight = -Infinity, skew = 0;
      w.stride = 0;
      for (let i = 0; i < n; i++) {
        if (i) w.step(dt);
        pose(w, i * dt * 1000, dt, reduce);
        // Compare the centre line of the two ends of each tread in
        // world space. Narrow parent joints compress local rotations.
        for (const { boot } of rig.limbs) {
          boot.localToWorld(heel.set(0, -0.105, -0.06));
          boot.localToWorld(toe.set(0, -0.09, 0.2));
          skew = Math.max(skew, Math.abs(toe.x - heel.x));
        }
        rig.head.localToWorld(crown.set(0, 0.14, 0));
        farLeft = Math.min(farLeft, crown.x - w.pose.x);
        farRight = Math.max(farRight, crown.x - w.pose.x);
      }
      assert.ok(skew < 0.0015, `heel-to-toe drift ${skew} at ${speed}`);
      const sway = farRight - farLeft;
      assert.ok(sway < (speed >= RUN ? 0.021 : 0.028), `head sway ${sway} at ${speed}`);
      if (!reduce) assert.ok(sway > 0.009, "head frozen over the stride");
    }
  }
});

test("turning along a curve keeps the loaded pad on the same patch of deck", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const pad = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    previous = new T.Matrix4();
  for (const [speed, rate, limit] of [
    [1.6, 0.5, 0.01],
    [2.15, 1.3, 0.024],
    [RUN, 1.3, 0.012],
    [SPRINT, 1.3, 0.012],
    [RUN, 2.4, 0.021],
  ]) {
    for (const hz of [30, 60, 120]) {
      const duration = (supportFraction(speed) * cycleLength(speed)) / speed;
      const count = Math.ceil(duration * hz);
      const dt = duration / count;
      for (const sign of [-1, 1]) {
        for (const { s, boot } of rig.limbs) {
          const w = new Walker({ ...spawn, z: 17.3 });
          if (speed < RUN) w.stick.z = -speed / RUN;
          else w.keys.add("w");
          if (speed === SPRINT) w.keys.add("rmb");
          w.velocity.z = -speed;
          function next() {
            w.pose.yaw += sign * rate * dt;
            w.step(dt);
          }
          const reduce = sign < 0;
          const warm = Math.ceil(0.62 / dt);
          for (let i = 0; i < warm - 1; i++) {
            next();
            pose(w, 1000 * i * dt, dt, reduce);
          }
          // Start on a heel strike, measuring the inner and the outer arc
          // independently without interrupting the walker's steering.
          next();
          w.stride = s > 0 ? 0 : Math.PI;
          let slip = 0;
          for (let i = 0; i <= count; i++) {
            if (i) next();
            const saved = { ...w.pose },
              stride = w.stride;
            pose(w, 1000 * (warm + i) * dt, dt, reduce);
            assert.deepEqual(w.pose, saved);
            assert.equal(w.stride, stride);
            const y = sole(boot, pad);
            assert.ok(y >= 0 && y < 0.018);
            const matrix = boot.children[0].matrixWorld;
            if (i) {
              a.copy(pad).applyMatrix4(previous);
              b.copy(pad).applyMatrix4(matrix);
              slip += Math.hypot(a.x - b.x, a.z - b.z);
            }
            previous.copy(matrix);
          }
          assert.ok(
            slip < limit,
            `slide ${slip} m at ${speed} m/s, ${sign * rate} rad/s, ${hz} Hz`,
          );
        }
      }
    }
  }
});

test("a reversal turns over the trailing toe without sweeping the feet out of the rear view", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const toe = new T.Vector3(),
    ankle = new T.Vector3(),
    knee = new T.Vector3();
  const arc = (d) => Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  for (const hz of [30, 60, 120]) {
    const dt = 1 / hz;
    for (const speed of [2.15, RUN, SPRINT]) {
      for (let phase = 0; phase < 16; phase++) {
        const reduce = phase % 2 === 0;
        const w = steady(pose, speed, reduce);
        w.stride = (phase * Math.PI) / 8;
        pose(w, 0, 0, reduce);
        const feet = rig.limbs.map(trackPad);
        w.stick.z = speed < RUN ? -speed / RUN : 0;
        if (speed >= RUN) w.keys.add("w");
        let yaw = rig.body.rotation.y,
          rotation = 0,
          planted = 0;
        for (let i = 1; i <= Math.ceil(0.34 * hz); i++) {
          const z = w.pose.z;
          w.step(dt);
          assert.ok(w.pose.z < z, "the first reverse input must move immediately");
          const before = { ...w.pose },
            stride = w.stride;
          pose(w, i * dt * 1000, dt, reduce);
          assert.deepEqual(w.pose, before);
          assert.equal(w.stride, stride);
          const turn = arc(rig.body.rotation.y - yaw);
          assert.ok(turn <= 26.01 * dt, "single-frame spin");
          rotation += turn;
          yaw = rig.body.rotation.y;
          for (const foot of feet) {
            const { s, boot, calf } = foot;
            const contacts = foot.contacts;
            foot.sample();
            if (i * dt <= 0.12 && foot.contacts > contacts) planted++;
            boot.localToWorld(toe.set(0, -0.1, 0.2));
            assert.ok(Math.abs(toe.x - w.pose.x) < 0.33, "wide toe sweep");
            rig.body.worldToLocal(toe);
            rig.body.worldToLocal(boot.getWorldPosition(ankle));
            rig.body.worldToLocal(calf.getWorldPosition(knee));
            assert.ok(s * ankle.x > 0.051 && s * ankle.x < 0.062);
            assert.ok(s * knee.x > 0.061 && s * knee.x < 0.077);
            assert.ok(Math.abs(toe.x - ankle.x) < 0.005, "splayed toe");
          }
        }
        assert.ok(planted / hz >= 0.032, "pivot must have support");
        for (const foot of feet)
          assert.ok(
            foot.slip < 0.06,
            `slid ${foot.slip} m at ${speed} m/s, ${hz} Hz`,
          );
        assert.ok(arc(yaw - Math.PI) < 0.005 && rotation < Math.PI + 0.01);
      }
    }
  }
});

test("a half-turn freezes on redraw, yields to dash or jump and clears on relocation", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const dt = 1 / 60;
  for (const action of ["dash", "jump"]) {
    const w = steady(pose, RUN, false);
    w.stick.z = -1;
    for (let i = 0; i < 3; i++) {
      w.step(dt);
      pose(w, i * dt * 1000, dt, false);
    }
    const yaw = rig.body.rotation.y;
    const feet = rig.limbs.map(({ boot }) =>
      boot.getWorldPosition(new T.Vector3()),
    );
    pose(w, 2 * dt * 1000, 0, false);
    assert.equal(rig.body.rotation.y, yaw);
    for (const [i, { boot }] of rig.limbs.entries())
      assert.ok(
        boot.getWorldPosition(new T.Vector3()).distanceTo(feet[i]) < 1e-6,
      );
    assert.ok(w[action]());
    w.step(dt);
    pose(w, 3 * dt * 1000, dt, false);
    assert.ok(Math.abs(rig.body.rotation.y - yaw) < 27 * dt);
    assert.ok(action === "dash" ? w.dashing : w.airborne);
    w.pose = { ...spawn, heading: 0.85 };
    pose(w, 4 * dt * 1000, 0, false);
    assert.equal(rig.body.rotation.y, w.pose.heading);
  }
});

test("the rear stride stays narrow through a steering change and releases the lead on exit", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const heel = new T.Vector3(),
    knee = new T.Vector3(),
    toe = new T.Vector3();
  for (const sign of [-1, 1]) {
    const w = new Walker({ ...spawn, z: 20.7 });
    w.keys.add("w");
    for (let i = 0; i < 84; i++) {
      if (i === 27) w.keys.add(sign > 0 ? "a" : "d");
      w.step(1 / 60);
      pose(w, (i * 1000) / 60, 1 / 60, false);
      if (i < 27) continue;
      const angle = rig.body.rotation.y;
      assert.ok(sign * (angle - Math.PI) < Math.PI / 4 + 0.02);
      if (i === 32) {
        assert.ok(sign * (angle - w.pose.heading) > 0.04);
        pose(w, (i * 1000) / 60, 0, false);
        assert.equal(rig.body.rotation.y, angle);
      }
      for (const { boot, calf, s } of rig.limbs) {
        rig.body.worldToLocal(boot.getWorldPosition(heel));
        rig.body.worldToLocal(calf.getWorldPosition(knee));
        rig.body.worldToLocal(boot.localToWorld(toe.set(0, -0.09, 0.2)));
        assert.ok(Math.abs(toe.x - heel.x) < 0.005, "toe turned out");
        assert.ok(s * heel.x > 0.045 && s * heel.x < 0.072, "heel swept out");
        assert.ok(s * knee.x > 0.062 && s * knee.x < 0.082, "knee swept out");
      }
    }
    assert.ok(Math.abs(rig.body.rotation.y - w.pose.heading) < 0.0001);
  }
});

test("the gathered knees relax the skirt at rest and engage the panels on the next stride", (t) => {
  const scene = new T.Scene(), rig = explorer(scene), pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const w = new Walker({ ...spawn, x: 0, z: 10, heading: 0 });
  for (let i = 0; i < 240; i++) {
    pose(w, i * 1000 / 60, 1 / 60, false);
    assert.ok(Math.max(Math.abs(rig.stride.x), Math.abs(rig.stride.y)) < 0.05);
  }
  steady(pose, RUN, false);
  for (const [i, { thigh }] of rig.limbs.entries())
    assert.ok(Math.abs(rig.stride.getComponent(i) + Math.sin(thigh.rotation.x)) < 1e-5);
});

test("the train follows the hips without swinging across both tracks on every step", (t) => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  // Use the midpoint of the two painted tips as a lever to isolate
  // motion of the waist from flutter at the bound edges in the shader.
  const { position, tailoring } = rig.skirt.children[0].geometry.attributes;
  const mid = new T.Vector3(), p = new T.Vector3();
  let tips = 0;
  for (let k = 0; k < position.count; k++) {
    if (tailoring.getX(k) !== 100 || tailoring.getY(k) !== -101) continue;
    mid.add(p.fromBufferAttribute(position, k));
    tips++;
  }
  assert.equal(tips, 2);
  mid.multiplyScalar(.5);
  for (const reduced of [false, true]) {
    for (const pace of [1.6, 3.2, 4.5, RUN, SPRINT]) {
      const w = steady(pose, pace, reduced);
      const n = 96, dt = cycleLength(pace) / (n * pace);
      let lo = Infinity, hi = -Infinity;
      w.stride = 0;
      for (let i = 0; i < n; i++) {
        w.step(dt);
        pose(w, i * dt * 1000, dt, reduced);
        const x = rig.skirt.localToWorld(p.copy(mid)).x - w.pose.x;
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      assert.ok(hi - lo < .09, "hem swung across the ankles at " + pace);
      assert.ok(hi - lo > .015, "rigid hem at " + pace);
    }
  }
});

test("a stride out of the well clears the controls and stays in frame at close zoom", (t) => {
  const { frameBoom, boomLimit } = require("./.compiled/boom.js");
  const { walkReach, walkFocus, walkMaxZoom } = require("./.compiled/lens.js");
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));

  // Collect the rear outline of the actual boots in player space. Running
  // reaches farther back, but a slower step can be closer to the ground.
  const p = new T.Vector3(), outline = [];
  for (const pace of [2, RUN, SPRINT]) {
    const w = steady(pose, pace, false);
    const dt = cycleLength(pace) / (pace * 48);
    for (let i = 0; i < 48; i++) {
      w.step(dt);
      pose(w, i * dt * 1000, dt, false);
      for (const { boot } of rig.limbs) {
        const mesh = boot.children[0], pos = mesh.geometry.attributes.position;
        mesh.updateWorldMatrix(true, false);
        for (let j = 0; j < pos.count; j++) {
          p.fromBufferAttribute(pos, j).applyMatrix4(mesh.matrixWorld);
          if (p.z <= w.pose.z) outline.push([p.z - w.pose.z, p.y]);
        }
      }
    }
  }
  outline.sort((a, b) => a[0] - b[0]);
  const edge = [];
  let lowest = Infinity;
  for (const point of outline) {
    if (point[1] >= lowest) continue;
    lowest = point[1];
    edge.push(point);
  }
  // The tucked heel clears the previous 60 cm outline. Also probe
  // that wider framing envelope to keep the old camera margin.
  assert.ok(edge[0][0] < -0.59 && edge[0][0] > -0.6);
  edge.unshift([-0.6, edge[0][1]]);
  for (const aspect of [16 / 9, 390 / 844]) {
    const cam = new T.PerspectiveCamera(53, aspect, 0.04, 300);
    for (const zoom of [1, 1.46, walkMaxZoom]) {
      const reach = walkReach(aspect, zoom);
      const target = new T.Vector3(0, walkFocus(reach), 0);
      for (const pitch of [0.147, -0.26]) {
        for (let i = 0; i <= 120; i++) {
          target.z = 5.2 + i * 0.05;
          const arm = boomLimit(target, 0, -1, reach * Math.cos(pitch));
          frameBoom(cam, target, 0, -1, arm, reach, pitch);
          cam.updateMatrixWorld();
          const floor = zoom === 1 && pitch > 0 ? -0.75 : -1;
          for (const [z, y] of edge) {
            const bottom = p.set(0, y, target.z + z).project(cam).y;
            assert.ok(bottom >= floor, `foot at ${bottom} with zoom ${zoom}`);
          }
        }
      }
    }
  }
});

test("both heels sweep a single arc across the rear camera during a running step", (t) => {
  const { frameBoom } = require("./.compiled/boom.js");
  const { walkFocus, walkReach, walkMaxZoom } = require("./.compiled/lens.js");
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const camera = new T.PerspectiveCamera(53, 16 / 9, 0.05, 120);
  const heel = new T.Vector3(),
    target = new T.Vector3();
  const pitch = 0.147,
    count = 120;
  for (const zoom of [1, walkMaxZoom]) {
    const reach = walkReach(camera.aspect, zoom);
    for (const speed of [4.5, RUN, SPRINT]) {
      const w = steady(pose, speed, false);
      const dt = cycleLength(speed) / (speed * count);
      for (const { s, boot } of rig.limbs) {
        w.stride = s > 0 ? Math.PI : 0;
        // Start just before the free knee swings through. A second
        // toe point used to kick the heel up again in screen space.
        const heights = [];
        for (let i = 0; i < 0.4 * count; i++) {
          w.step(dt);
          pose(w, 1000 * dt * i, dt, false);
          target.set(w.pose.x, walkFocus(reach), w.pose.z);
          frameBoom(camera, target, 0, -1, reach * Math.cos(pitch), reach, pitch);
          camera.updateMatrixWorld();
          boot.localToWorld(heel.set(0, -0.105, -0.06));
          heights.push(heel.project(camera).y * 540);
        }
        // At 1080p allow a subpixel dip on the way up or down.
        const peak = heights.indexOf(Math.max(...heights));
        assert.ok(peak > 0 && peak < heights.length - 1);
        let rebound = 0;
        for (let i = 1; i < heights.length; i++) {
          const delta = heights[i] - heights[i - 1];
          rebound += Math.max(0, i <= peak ? -delta : delta);
        }
        assert.ok(rebound < 1, `heel ${s} rebounded ${rebound}px at ${speed}`);
      }
    }
  }
});

test("the recovering leg clears the deck without showing a vertical sole throughout the rear swing", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig),
    ankle = new T.Vector3(),
    toe = new T.Vector3();
  const samples = 96;
  for (const reduce of [false, true])
    for (const speed of [1.6, 3.2, 4.5, RUN, SPRINT]) {
      const w = steady(pose, speed, reduce);
      const dt = cycleLength(speed) / (speed * samples);
      w.stride = 0;
      const swing = rig.limbs.map(() => ({ steep: 0, raised: 0, lift: 0 }));
      for (let i = 0; i < samples; i++) {
        if (i) w.step(dt);
        pose(w, i * dt * 1000, dt, reduce);
        for (const [j, { boot }] of rig.limbs.entries()) {
          // The ankle compensates for the shin. Measure the foot in world
          // space including the rig scale, not just the last joint angle.
          boot.getWorldPosition(ankle);
          boot.localToWorld(toe.set(0, 0, 0.2));
          const pitch = Math.atan2(ankle.y - toe.y, toe.z - ankle.z);
          assert.ok(pitch < (65 * Math.PI) / 180, "vertical sole at " + speed);
          if (pitch > (62 * Math.PI) / 180) swing[j].steep++;
          if (pitch > (50 * Math.PI) / 180) swing[j].raised++;
          swing[j].lift = Math.max(swing[j].lift, sole(boot));
        }
      }
      for (const { steep, raised, lift } of swing) {
        // A low peak alone still allowed the sole to face the camera
        // for almost two fifths of a cycle at normal running speed.
        assert.ok(raised < samples * 0.3, "early toe point at " + speed);
        assert.ok(steep < samples / 6, "heel held up too long at " + speed);
        if (speed >= 4.5)
          assert.ok(lift > 0.2 && lift < 0.27, "high kick or shuffle");
        else assert.ok(lift > 0.025 && lift < 0.04 * speed, "high walking step");
      }
    }
  require("./.compiled/parts").disposeScene(scene);
});

test("each foot tapers to a rounded heel with the arch on the inside", () => {
  const scene = new T.Scene();
  for (const { boot, s } of explorer(scene).limbs) {
    const pad = boot.children[0].geometry.attributes.position;
    let heel = 0,
      inner = 0,
      outer = 0,
      ball = 0;
    for (let i = 0; i < pad.count; i++) {
      const z = pad.getZ(i),
        x = s * pad.getX(i);
      if (z < -0.015) heel = Math.max(heel, Math.abs(x));
      if (z > 0 && z < 0.08) {
        inner = Math.max(inner, -x);
        outer = Math.max(outer, x);
      }
      if (z > 0.1 && z < 0.15) ball = Math.max(ball, Math.abs(x));
    }
    const box = new T.Box3().setFromBufferAttribute(pad);
    const length = box.max.z - box.min.z;
    const width = (box.max.x - box.min.x) * boot.getWorldScale(new T.Vector3()).x;
    assert.ok(length > 0.28 && length < 0.29, "foot length " + length);
    assert.ok(width > 0.082 && width < 0.09, "foot width " + width);
    assert.ok(box.min.z > -0.067 && box.min.z < -0.06);
    assert.ok(heel > ball * 0.6 && heel < ball * 0.7, "blocky heel");
    assert.ok(
      inner > outer * 0.65 && inner < outer * 0.85,
      "missing medial arch",
    );
  }
  require("./.compiled/parts").disposeScene(scene);
});

test("the lifting forefoot tapers without a slot opening beside the little toe", (t) => {
  const scene = new T.Scene();
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  for (const { boot } of explorer(scene).limbs) {
    const { index, attributes } = boot.children[0].geometry;
    const p = attributes.position;
    // Slice the actual triangles across the toe roots, as seen with
    // the sole facing the rear camera. A box misses gaps inside it.
    const scale = boot.getWorldScale(new T.Vector3()).x;
    for (const z of [0.167, 0.17, 0.172]) {
      const spans = [];
      for (let i = 0; i < index.count; i += 3) {
        const ends = [];
        for (let k = 0; k < 3; k++) {
          const a = index.getX(i + k),
            b = index.getX(i + ((k + 1) % 3));
          const za = p.getZ(a), zb = p.getZ(b);
          if ((za < z) === (zb < z)) continue;
          ends.push(T.MathUtils.lerp(p.getX(a), p.getX(b), (z - za) / (zb - za)));
        }
        if (ends.length) spans.push([Math.min(...ends), Math.max(...ends)]);
      }
      spans.sort((a, b) => a[0] - b[0]);
      let edge = spans[0][0];
      for (const [start, end] of spans) {
        assert.ok((start - edge) * scale < 0.002, "separated toe at " + z);
        edge = Math.max(end, edge);
      }
      const width = (edge - spans[0][0]) * scale;
      assert.ok(width > 0.08 && width < 0.092, "flared toe pad at " + z);
    }
  }
});

test("the skipping accent stays inside recovery and eases back to a low walk or a level sprint", () => {
  const { strideFoot } = require("./.compiled/gait");
  const flat = {},
    spring = {};
  for (let i = 0; i <= 240; i++) {
    const phase = i / 240;
    strideFoot(flat, phase, RUN);
    strideFoot(spring, phase, RUN, 1);
    assert.equal(flat.forward, spring.forward);
    if (phase <= supportFraction(RUN) || phase >= 0.97)
      assert.deepEqual(flat, spring);
    if (i === 192) {
      assert.ok(spring.pitch - flat.pitch > 0.3);
      assert.ok(spring.lift - flat.lift > 0.025);
    }
  }
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  const pos = new T.Vector3();
  for (const speed of [2.15, RUN, SPRINT]) {
    for (const reduced of [false, true]) {
      const w = steady(pose, speed, reduced);
      const dt = cycleLength(speed) / speed / 96;
      let lo = Infinity,
        hi = -Infinity,
        heel = 0,
        reach = 0,
        knee = 0;
      for (let i = 0; i < 96; i++) {
        w.step(dt);
        pose(w, i * dt * 1000, dt, reduced);
        rig.head.localToWorld(pos.set(0, 0.14, 0.13));
        lo = Math.min(lo, pos.y);
        hi = Math.max(hi, pos.y);
        for (const { arm, boot, thigh, s } of rig.limbs) {
          boot.getWorldPosition(pos);
          assert.ok(s * pos.x > 0.052 && s * pos.x < 0.061);
          heel = Math.max(heel, pos.y);
          reach = Math.max(reach, arm.rotation.x);
          knee = Math.max(knee, -thigh.rotation.x);
        }
      }
      const skip = speed === RUN && !reduced;
      assert.ok(
        hi - lo < (reduced ? 0.04 : skip ? 0.09 : 0.072),
        String(hi - lo),
      );
      if (skip) assert.ok(hi - lo > 0.075 && knee > 1.04);
      if (speed === 2.15) assert.ok(heel < 0.225 && knee < 0.7);
      assert.ok(reach < 0.96);
    }
  }
  require("./.compiled/parts").disposeScene(scene);
});

test("pushing off from rest keeps one foot planted and neither heel sweeps backwards", () => {
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig),
    point = new T.Vector3();
  for (const hz of [30, 60, 120])
    for (const speed of [1.6, RUN, SPRINT])
      for (let i = 0; i < 16; i++) {
        const w = new Walker({ ...spawn, z: 20.7 });
        // Releasing input freezes the stride at an arbitrary point.
        w.stride = (i * Math.PI) / 8;
        animate(w, 0, 0, false);
        const feet = rig.limbs.map(({ boot }) => ({
          start: boot.getWorldPosition(point).z,
          planted: true,
        }));
        if (speed < RUN) w.stick.z = -speed / RUN;
        else w.keys.add("w");
        if (speed === SPRINT) w.keys.add("rmb");
        for (let frame = 1; frame / hz <= 0.14; frame++) {
          w.step(1 / hz);
          animate(w, (frame * 1000) / hz, 1 / hz, false);
          rig.limbs.forEach(({ boot, s }, j) => {
            const y = sole(boot);
            const { x, z } = boot.getWorldPosition(point);
            const dz = feet[j].start - z;
            assert.ok(y >= 0);
            assert.ok(dz > -0.005, `heel at ${hz} Hz, phase ${i}: ${dz}`);
            assert.ok(-x * s > 0.048 && -x * s < 0.063);
            if (frame / hz <= 0.05 && (y > 0.014 || Math.abs(dz) > 0.005))
              feet[j].planted = false;
          });
        }
        assert.ok(feet.some((foot) => foot.planted));
        assert.ok(w.pose.z < 20.6);
        assert.ok(
          rig.limbs.some(
            ({ boot }, j) =>
              feet[j].start - boot.getWorldPosition(point).z > 0.04 ||
              sole(boot) > 0.024,
          ),
        );
      }
});

test("the first step rejoins the regular stride even with light stick input", () => {
  const { Footstep, strideFoot } = require("./.compiled/gait.js");
  for (const speed of [0.3, 1.6, RUN, SPRINT])
    for (const side of [-1, 1]) {
      const foot = new Footstep(side);
      const target = {};
      for (let i = 0; i < 8; i++) {
        foot.step(0, 0, false, 0, 0.25);
        const distance = cycleLength(speed) / 96;
        for (let j = 1; j <= 192; j++) {
          const phase = (i / 8 + j / 96) % 1;
          foot.step(phase, speed, true, distance, distance / speed);
          if (j <= 96) continue;
          strideFoot(target, phase, speed);
          assert.equal(foot.forward, target.forward);
          assert.equal(foot.lift, target.lift);
          assert.equal(foot.pitch, target.pitch);
          assert.equal(foot.rollWeight, target.rollWeight);
          assert.equal(foot.gathered, 0);
        }
      }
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

test("hair reacts after the tie, then settles without driving the walker or the lens", () => {
  const { Drape } = require("./.compiled/drape.js");
  const poses = [];
  for (const hz of [30, 60, 120]) {
    const sim = new Drape();
    const step = (motion, turn = 0) =>
      sim.step(1 / hz, false, 0, turn / hz, motion, 0, 0, 0, 0);
    for (let i = 0; i < hz / 10; i++) step(1, 3);
    assert.ok(sim.pitch > 0.13 && sim.curl < 0);
    assert.ok(sim.roll > 0 && sim.twist > 0);
    for (let i = 0; i < hz * 0.4; i++) step(1, 3);
    assert.ok(sim.curl > 0.1);
    poses.push([sim.pitch, sim.curl, sim.roll, sim.sway, sim.lift, sim.twist]);
    step(0);
    assert.ok(sim.pitch > 0.15);
    for (let i = 0; i < hz * 2; i++) step(0);
    assert.ok(
      Math.abs(sim.pitch) + Math.abs(sim.sway) + Math.abs(sim.twist) < 0.00001,
    );
  }
  for (const pose of poses)
    pose.forEach((value, i) => assert.ok(Math.abs(value - poses[0][i]) < 0.01));
});
test("drapery resets on arrival and reduced motion, never changes controls, and stays bounded during sudden turns", () => {
  const rig = explorer(new T.Scene());
  const animate = animateVisitor(rig);
  const walker = steady(animate, RUN, false);
  walker.jump();
  walker.dash();
  for (let i = 0; i < 50; i++) {
    const dt = [1 / 120, 1 / 24, 0.1, 0.002][i % 4];
    walker.step(dt);
    walker.pose.heading += i % 3 === 0 ? -Math.PI : 1;
    const pose = { ...walker.pose },
      speed = walker.speed;
    animate(walker, 0, dt, false);
    assert.deepEqual(walker.pose, pose);
    assert.equal(walker.speed, speed);
    assert.ok(rig.bend.toArray().every((v) => Math.abs(v) <= 0.48));
    assert.ok(rig.pony.rotation.x >= -0.062 && rig.pony.rotation.x <= 0.68);
  }
  assert.ok(rig.bend.length() > 0.03);
  animate(walker, 0, 0.02, true);
  assert.equal(rig.bend.length(), 0);
  assert.equal(rig.pony.rotation.x, 0);
  animate(walker, 0, 0.07, false);
  walker.stop();
  walker.pose = { ...spawn };
  animate(walker, 0, 0, false);
  assert.equal(rig.bend.length(), 0);
  assert.equal(rig.pony.rotation.x, 0);
});
test("the dancer stays within the physical dimensions of the rig in every local mesh", () => {
  const rig = explorer(new T.Group());
  rig.body.traverse((o) => {
    if (!o.isMesh) return;
    // Catch shifted cross-section fields (e.g. a tint used as a dip).
    const p = o.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      // The two long locks and the skirt petals extend past the old
      // coat. Every component must still fit the signed outfit buffer.
      const limit =
        o.parent === rig.pony ? 1.07 : o.parent === rig.skirt ? 0.98 : 0.88;
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      assert.ok(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) <= 1);
      assert.ok(Math.hypot(x, y, z) < limit, "vertex " + i);
    }
  });
  assert.ok(
    rig.limbs.every(({ arm }) => {
      const box = new T.Box3().setFromObject(arm);
      return box.min.y > -0.4 && box.max.y < 0.64;
    }),
  );
});
test("strand and hem weights survive rigid batching, leaving the face and plain joints untouched", () => {
  const rig = explorer(new T.Scene());
  const flags = new Set();
  rig.body.traverse((o) => {
    if (!o.isMesh) return;
    const a = o.geometry.getAttribute("tailoring");
    if (!a) return;
    assert.ok(a.array instanceof Int8Array);
    assert.equal(a.count, o.geometry.getAttribute("position").count);
    for (let i = 0; i < a.count; i++) flags.add(a.getZ(i));
  });
  assert.deepEqual([...flags].sort(), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(rig.face.geometry.getAttribute("tailoring"), undefined);
  assert.equal(rig.fabric.uniforms.bend.value, rig.bend);
});
test("both silver tips sit over the long ribbons and share their live pivot after batching", () => {
  const { batchOutfit } = require("./.compiled/outfit");
  for (const mode of ["walk", "stand"]) {
    const scene = new T.Scene(),
      rig = explorer(scene, undefined, mode);
    const batch = batchOutfit(scene, rig.body, rig.fabric, mode);
    const { tieOrigin, tieRotation } = batch.material.uniforms;
    // Keep direct references as the dancer, pianist and the fitting room
    // can change the pony joint after the ordinary gait update.
    assert.equal(tieOrigin.value, rig.pony.position);
    assert.equal(tieRotation.value, rig.pony.quaternion);
    const { position, tailoring } = batch.geometry.attributes;
    const sides = new Set();
    const ray = new T.Raycaster(),
      tip = new T.Vector3();
    // The short ends follow the full tie rotation. Measure their clearance
    // in the shared rest frame using the baked long locks, before flutter.
    const long = new T.Mesh(new T.BufferGeometry(), rig.fabric);
    long.geometry.setAttribute("position", position);
    long.geometry.setIndex(
      Array.from(batch.geometry.index.array).filter(
        (i) => tailoring.getZ(i) === 2,
      ),
    );
    long.matrixWorld.compose(
      rig.pony.position,
      rig.pony.quaternion,
      rig.pony.scale,
    );
    ray.ray.direction.set(0, 0, 1);
    for (let i = 0; i < position.count; i++) {
      if (tailoring.getZ(i) !== 1 || tailoring.getY(i) !== 100) continue;
      tip.fromBufferAttribute(position, i);
      if (tip.y > 0.015 || tip.z > -0.15) continue;
      sides.add(Math.sign(tip.x));
      ray.ray.origin.copy(tip);
      ray.ray.origin.z -= 0.1;
      const hit = ray.intersectObject(long, false)[0];
      assert.ok(hit);
      const gap = hit.distance - 0.1;
      assert.ok(gap > 0.005 && gap < 0.018, "tip gap " + gap);
    }
    assert.deepEqual(sides, new Set([-1, 1]));
    long.geometry.dispose();
    require("./.compiled/parts").disposeScene(scene);
  }
});

test("the bow and outer fringe limit redundant depth writes from either side", (t) => {
  // Sample the neutral, rigid pose in head space. Count surfaces that
  // would pass a depth test in draw order, excluding the separate face.
  // This models overdraw only. It doesn't estimate hardware frame times.
  const { batchOutfit } = require("./.compiled/outfit");
  const { disposeScene } = require("./.compiled/parts");
  const scene = new T.Scene(),
    rig = explorer(scene),
    batch = batchOutfit(scene, rig.body, rig.fabric),
    g = batch.geometry;
  scene.updateMatrixWorld(true);
  const camera = new T.PerspectiveCamera();
  batch.onBeforeRender(null, scene, camera);
  const { position, stitch } = g.attributes;
  const view = rig.head.matrixWorld.clone().invert();
  const joints = rig.fabric.uniforms.outfitView.value.map((v) =>
    view.clone().multiply(v),
  );
  const p = new T.Vector3(),
    rest = new Float32Array(3 * position.count);
  for (let i = 0; i < position.count; i++)
    p.fromBufferAttribute(position, i)
      .applyMatrix4(joints[stitch.getX(i)])
      .toArray(rest, i * 3);
  const study = new T.Mesh(new T.BufferGeometry());
  t.after(() => {
    disposeScene(scene);
    disposeScene(study);
  });
  study.geometry.setIndex(g.index);
  study.geometry.setAttribute("position", new T.BufferAttribute(rest, 3));
  const ray = new T.Raycaster();
  for (const side of [-1, 1]) {
    let samples = 0,
      passes = 0;
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        ray.ray.origin.set((x - 5.5) * 0.025, 0.042 + y * 0.025, side * 0.5);
        ray.ray.direction.set(0, 0, -side);
        const hits = ray
          .intersectObject(study)
          .sort((a, b) => a.faceIndex - b.faceIndex);
        if (hits.length) samples++;
        let z = Infinity;
        for (const hit of hits)
          if (hit.distance < z) {
            passes++;
            z = hit.distance;
          }
      }
    assert.ok(samples >= 134);
    assert.ok(
      passes / samples < (side < 0 ? 2.56 : 2.15),
      "layers per ray on side " + side + ": " + passes / samples,
    );
  }
});

test("the centre clasp and five pearls sit in the hair, with the outside facet clear of the silver crown", (t) => {
  const { hairstyle } = require("./.compiled/hairstyle");
  const { coronet } = require("./.compiled/coronet");
  const crown = new T.Mesh(hairstyle()),
    pins = coronet();
  t.after(() => {
    crown.geometry.dispose();
    crown.material.dispose();
    pins.dispose();
  });
  const { position, tailoring } = pins.attributes;
  const ray = new T.Raycaster();
  ray.ray.direction.set(0, 0, 1);
  // Each cut stone has two opposing tips on its axis. Cast through
  // that axis to find where the outermost lock meets the setting.
  const axes = new Map();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    if (z >= 0 || tailoring.getX(i) !== 0 || tailoring.getY(i) !== 0) continue;
    const key = [x, y].join();
    if (!axes.has(key)) axes.set(key, { x, y, tips: [] });
    axes.get(key).tips.push(z);
  }
  assert.equal(axes.size, 8);
  for (const { x, y, tips } of axes.values()) {
    assert.equal(tips.length, 2);
    ray.ray.origin.set(x, y, -0.4);
    const hit = ray.intersectObject(crown)[0];
    assert.ok(hit);
    const depth = hit.point.z;
    assert.ok(depth > Math.min(...tips) + 0.003, "hidden face at " + y);
    assert.ok(depth < Math.max(...tips) - 0.001, "floating setting at " + y);
  }
});

test("the bow follows the moving ties and the sides of the hair stay free of plaits", () => {
  const { disposeScene } = require("./.compiled/parts");
  const { batchOutfit } = require("./.compiled/outfit");
  for (const mode of ["walk", "stand"]) {
    const scene = new T.Scene();
    const rig = explorer(scene, undefined, mode);
    const fabric = rig.fabric;
    const pivots = [];
    scene.traverse((o) => {
      if (o.isMesh && o.material === fabric) pivots.push(o.parent);
    });
    const { position, tailoring, stitch } = batchOutfit(
      scene,
      rig.body,
      fabric,
      mode,
    ).geometry.attributes;
    const roots = new Set(),
      tips = new Set(),
      drops = new Set();
    const pin = new T.Vector3(),
      edge = new T.Vector3();
    for (let i = 0; i < position.count; i++) {
      if (tailoring.getZ(i) !== 0) continue;
      const kind = tailoring.getW(i);
      if (kind < 107 || kind > 111) continue;
      const joint = pivots[stitch.getX(i)];
      if (kind === 107 || kind === 108) assert.equal(joint, rig.pony);
      assert.notEqual(kind, 110, "the old side plait must not return");
      edge.fromBufferAttribute(position, i);
      if (kind === 108 && tailoring.getY(i) === 0) {
        // The two edge seams sit on the hinge. The curved fold between
        // them has 11 mm of relief and a 6 mm return on the underside.
        assert.ok(Math.abs(edge.y + 0.05224) < 0.0001);
        const relief = edge.z + 0.097;
        if (Math.abs(tailoring.getX(i)) === 100)
          assert.ok(Math.abs(relief) < 0.0001);
        else assert.ok(relief >= -0.0111 && relief <= 0.0061);
        roots.add(Math.sign(edge.x));
      }
      if (kind === 108 && tailoring.getY(i) === 100) {
        assert.ok(edge.y < -0.27 && edge.z < -0.16);
        tips.add(Math.sign(edge.x));
      }
      if (joint === rig.head && edge.z < 0) {
        // Only the narrow centre pin remains above the bow.
        assert.ok(Math.abs(edge.x) < 0.04);
      }
      if (kind === 109 && edge.z > 0) {
        assert.equal(joint, rig.head);
        // The end of the earring mount must reach the actual ear lobe.
        pin.set(Math.sign(edge.x) * 0.122, 0.108, 0.02);
        if (pin.distanceTo(edge) < 0.003) drops.add(Math.sign(edge.x));
      }
    }
    for (const set of [roots, tips, drops])
      assert.deepEqual(set, new Set([-1, 1]));
    disposeScene(scene);
  }
});

test("each triangle in the walking and portrait batches shares one surface type", () => {
  const { batchOutfit } = require("./.compiled/outfit");
  const { disposeScene } = require("./.compiled/parts");
  for (const mode of ["walk", "stand"]) {
    const scene = new T.Scene();
    const rig = explorer(scene, undefined, mode);
    const batch = batchOutfit(scene, rig.body, rig.fabric, mode);
    const {
      index,
      attributes: { tailoring, position },
    } = batch.geometry;
    // The GPU selects a single flat surface kind per triangle. A seam
    // needs duplicate vertices if the two sides use different coordinates.
    const surface = (i) => {
      const k = tailoring.getZ(i);
      if (k === 0 && tailoring.getW(i) === 90) return "vane";
      if (k === 0 && tailoring.getW(i) === 91) return "bearing";
      if (k === 0 && tailoring.getW(i) === 92) return "bezel";
      if (k === 0 && tailoring.getW(i) === 93) return "porcelain";
      if (k === 0 && tailoring.getW(i) === 94) return "braid";
      if (k === 0 && tailoring.getW(i) === 95) return "bevel";
      if (k === 0 && tailoring.getW(i) === 96) return "bodice";
      if (k === 0 && tailoring.getW(i) === 100) return "cuff";
      if (k === 0 && tailoring.getW(i) === 101) return "display";
      if (k === 0 && tailoring.getW(i) === 102) return "jet";
      if (k === 0 && tailoring.getW(i) === 104) return "sapphire";
      if (k === 0 && tailoring.getW(i) === 105) return "pearls";
      if (k === 0 && tailoring.getW(i) === 106) return "collar";
      if (k === 0 && tailoring.getW(i) >= 107)
        return [
          "bow",
          "streamer",
          "crystal",
          undefined,
          "pearl stud",
          "epaulet",
        ][tailoring.getW(i) - 107];
      if (k === 5) return "hand";
      if (k === 6) return "wrist clasp";
      if (k === 1 || k === 2) return "hair";
      if (k === 4 && tailoring.getY(i) < 0) return "panel";
      return "weave";
    };
    const types = new Set();
    for (let i = 0; i < index.count; i += 3) {
      const a = surface(index.getX(i));
      types.add(a);
      assert.equal(surface(index.getX(i + 1)), a);
      assert.equal(surface(index.getX(i + 2)), a);
    }
    const expected = new Set([
      "weave",
      "hair",
      "panel",
      "hand",
      "wrist clasp",
      "cuff",
      "braid",
      "bevel",
      "bodice",
      "sapphire",
      "pearls",
      "collar",
      "bow",
      "streamer",
      "crystal",
      "pearl stud",
      "epaulet",
    ]);
    if (mode === "walk") {
      expected.add("vane");
      expected.add("bearing");
      expected.add("bezel");
      expected.add("porcelain");
      expected.add("display");
      expected.add("jet");
      const visible = [];
      scene.traverseVisible((o) => {
        if (o.isMesh) visible.push(o);
      });
      assert.equal(visible.length, 2);
      assert.ok(visible.includes(rig.face) && visible.includes(batch));
      assert.ok(position.count <= 10200 && index.count / 3 <= 18000);
    }
    assert.deepEqual(types, expected);
    // Check every signed motion group, including short locks above the
    // temples. A majority count alone can hide an unanchored strand.
    const roots = new Set(),
      ends = new Set();
    for (let k = 0; k < position.count; k++) {
      if (tailoring.getZ(k) !== 1) continue;
      const length = tailoring.getY(k);
      const id = (length < 0 ? "fringe" : "short") + tailoring.getW(k);
      if (length === 0 || length === -1) roots.add(id);
      if (length === 100 || length === -101) ends.add(id);
    }
    assert.deepEqual(roots, ends);
    assert.ok([...roots].some((id) => id.startsWith("short")));
    assert.ok([...roots].some((id) => id.startsWith("fringe")));
    disposeScene(scene);
  }
});

test("paused motion studies frame the actual rig at phone, landscape and desktop sizes", () => {
  const { ModelStand } = require("./.compiled/model-stand.js");
  const camera = new T.PerspectiveCamera(25, 1, 0.05, 30);
  const mode = {
    near: false,
    action: "idle",
    paused: true,
    expression: "calm",
  };
  const stand = new ModelStand(mode);
  const point = new T.Vector3();
  for (const action of ["idle", "dash", "run", "jump"]) {
    stand.apply({ ...mode, action });
    for (const [width, height, area] of [
      [1360, 820, { x: 435, y: 65, width: 667, height: 607 }],
      [390, 844, { x: 20, y: 84, width: 350, height: 570 }],
      [568, 320, { x: 170, y: 6, width: 301, height: 243 }],
    ]) {
      for (let i = 0; i < 4; i++) {
        stand.turn(Math.PI / 2);
        assert.equal(stand.place(camera, area, width, height, 0.1), false);
        stand.root.updateMatrixWorld(true);
        let left = width,
          right = 0,
          top = height,
          bottom = 0;
        stand.root.traverseVisible((node) => {
          if (!node.isMesh) return;
          const { position: pos, stitch } = node.geometry.attributes;
          // The batch stores joint-local coordinates. Replay its shader's
          // view transform before projecting each vertex.
          if (stitch) node.onBeforeRender(null, stand.root, camera);
          const views = node.material.uniforms?.outfitView?.value;
          for (let j = 0; j < pos.count; j++) {
            point.fromBufferAttribute(pos, j);
            if (stitch)
              point
                .applyMatrix4(views[stitch.getX(j)])
                .applyMatrix4(camera.projectionMatrix);
            else point.applyMatrix4(node.matrixWorld).project(camera);
            const x = ((point.x + 1) * width) / 2,
              y = ((1 - point.y) * height) / 2;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        });
        assert.ok(
          left > 0 && right < width && top > 0 && bottom < height,
          JSON.stringify({ action, width, left, right, top, bottom }),
        );
      }
    }
  }
  stand.dispose();
});
test("fitting mode keeps the full outfit in one draw and omits the hidden guide", () => {
  const { ModelStand } = require("./.compiled/model-stand.js");
  const stand = new ModelStand({
    action: "waltz",
    paused: false,
    near: false,
    expression: "calm",
  });
  const { body, bot, fabric } = stand.rig;
  assert.equal(bot.visible, false);
  assert.equal(bot.children.length, 0);
  const mesh = body.getObjectByName("Traveller tailoring");
  assert.ok(mesh && mesh.material === fabric);
  let draws = 0,
    triangles = 0,
    bytes = 0;
  stand.root.traverseVisible((node) => {
    if (!node.isMesh) return;
    draws++;
    const g = node.geometry;
    triangles += (g.index ?? g.attributes.position).count / 3;
    for (const a of [g.index, ...Object.values(g.attributes)])
      if (a) bytes += a.array.byteLength;
  });
  assert.equal(draws, 2);
  assert.ok(triangles >= 17000 && triangles < 19000, triangles);
  assert.ok(bytes < 390000);
  assert.equal(fabric.uniforms.outfitView.value.length, 16);
  stand.dispose();
});

test("zoom trims only offscreen rigid joints and restores the entire dance on zoom out", () => {
  const { ModelStand } = require("./.compiled/model-stand");
  const mode = {
    action: "waltz",
    paused: false,
    near: false,
    expression: "calm",
  };
  const stand = new ModelStand(mode),
    camera = new T.PerspectiveCamera();
  const mesh = stand.rig.body.getObjectByName("Traveller tailoring");
  const { index, attributes, drawRange } = mesh.geometry;
  const { position, stitch, tailoring } = attributes;
  const views = mesh.material.uniforms.outfitView.value;
  const point = new T.Vector3();
  for (const [width, height] of [
    [1360, 820],
    [390, 844],
    [568, 320],
  ]) {
    let cropped = 0;
    for (let frame = 0; frame < 84; frame++) {
      const zoom = frame % 7 === 6 ? 1 : 2 + (frame % 4);
      stand.apply({ ...mode, near: zoom > 1, zoom });
      stand.turn(0.43);
      stand.place(camera, { x: 0, y: 0, width, height }, width, height, 0.05);
      stand.root.updateMatrixWorld(true);
      mesh.onBeforeRender(null, stand.root, camera);
      if (zoom === 1) assert.equal(drawRange.count, index.count);
      if (drawRange.count === index.count) continue;
      cropped++;
      for (let i = drawRange.count; i < index.count; i++) {
        const k = index.getX(i);
        assert.equal(tailoring.getZ(k), 0);
        point
          .fromBufferAttribute(position, k)
          .applyMatrix4(views[stitch.getX(k)])
          .applyMatrix4(camera.projectionMatrix);
        assert.ok(
          Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > 1,
        );
      }
    }
    assert.ok(cropped > 0);
  }
  stand.dispose();
});

test("changing motion reuses the rig, pausing freezes it and closing releases all meshes", () => {
  const { ModelStand } = require("./.compiled/model-stand.js");
  const camera = new T.PerspectiveCamera();
  const area = { x: 0, y: 0, width: 450, height: 660 };
  const mode = {
    near: true,
    action: "run",
    paused: false,
    expression: "calm",
  };
  const stand = new ModelStand(mode);
  function paint(active) {
    assert.equal(stand.place(camera, area, 450, 660, 0.08), active);
    stand.root.updateMatrixWorld(true);
    const matrices = [];
    stand.root.traverseVisible((o) => {
      if (o.isMesh) matrices.push(...o.matrixWorld.elements);
    });
    return matrices;
  }
  const first = paint(true);
  const moving = paint(true);
  assert.notDeepEqual(moving, first);
  stand.apply({ ...mode, paused: true });
  assert.deepEqual(paint(false), moving);
  let old = 0;
  stand.root.traverse((o) => {
    if (o.isMesh) {
      old++;
      o.geometry.addEventListener("dispose", () => old--);
    }
  });
  assert.ok(old > 0);
  stand.apply({ ...mode, action: "jump" });
  assert.ok(old > 0);
  assert.notDeepEqual(paint(true), moving);
  stand.dispose();
  assert.equal(old, 0);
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

test("a crosswind changes sign with the walker, pauses cleanly and leaves mesh buffers intact", () => {
  const rig = explorer(new T.Scene()),
    w = new Walker({ ...spawn, heading: 0 }),
    pose = animateVisitor(rig);
  const compare = [];
  const attr = rig.skirt.children[0].geometry.attributes.position;
  const version = attr.version;
  for (const hz of [24, 60, 120]) {
    w.pose = { ...spawn, heading: 0 };
    for (let i = 0; i < hz; i++) pose(w, 0, 1 / hz, false);
    const gust = rig.flow.clone();
    assert.ok(gust.x > 0.45);
    compare.push(gust);
    pose(w, 99999, 0, false);
    assert.deepEqual(rig.flow, gust);
    w.pose = { ...spawn, heading: Math.PI };
    for (let i = 0; i < hz; i++) pose(w, 0, 1 / hz, false);
    assert.ok(Math.abs(rig.flow.x + gust.x) < 1e-6);
    pose(w, 0, 0.05, true);
    assert.equal(rig.flow.length(), 0);
  }
  assert.ok(compare.every((f) => f.clone().sub(compare[0]).length() < 0.04));
  assert.equal(attr.version, version);
  assert.equal(rig.flow, rig.fabric.uniforms.flow.value);
});

test("the solo pivots on one toe, spots the turn, opens the wrists and bows without changing navigation", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    w = new Walker({ ...spawn, heading: 0, x: 0, z: 10, yaw: Math.PI });
  const m = new (require("./.compiled/companion-moments").CompanionMoments)();
  m.enabled = m.solo = true;
  const pose = animateVisitor(rig, m),
    start = { ...w.pose };
  const toe = new T.Vector3(),
    hands = [new T.Vector3(), new T.Vector3()];
  for (const hz of [24, 60, 120]) {
    w.pose = { ...start };
    let turns = 0,
      last = 0,
      support = 0,
      opening = 0,
      fold = 1;
    for (let i = 0; i <= hz * 9; i++) {
      const time = i / hz;
      pose(w, time * 1000, i ? 1 / hz : 0, false);
      const yaw = rig.body.rotation.y;
      turns += Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last));
      last = yaw;
      if (m.waltz.pivot > 0.99) {
        const foot = rig.limbs[0].boot;
        foot.localToWorld(toe.set(0.078, -0.106, 0.209));
        assert.ok(Math.hypot(toe.x, toe.z - 10) < 0.007, JSON.stringify(toe));
        assert.ok(Math.abs(sole(foot)) < 0.01 && sole(rig.limbs[1].boot) > 0.1);
        support++;
      }
      for (const [j, { forearm }] of rig.limbs.entries())
        forearm.localToWorld(hands[j].set(0, -0.38, 0.02));
      const gap = hands[0].distanceTo(hands[1]);
      if (time > 4.35 && time < 5.2) fold = Math.min(fold, gap);
      if (time > 6 && time < 6.8) opening = Math.max(opening, gap);
      if (time > 7.35 && time < 7.56) {
        assert.ok(rig.gaze.z === 4 && rig.torso.rotation.x > 0.13);
        for (const { forearm } of rig.limbs)
          assert.ok(Math.abs(forearm.rotation.y) > 2.35);
      }
    }
    assert.ok(support > hz && Math.abs(turns - 2 * Math.PI) < 0.001);
    // A full extension is relative to the new arm span. In the open
    // figure the sleeve shader's parent scale is compensated by Waltz.
    const span = rig.limbs.reduce((sum, { arm, forearm }) =>
      sum + Math.abs(arm.position.x) * rig.torso.scale.x +
      (0.38 - forearm.position.y) * rig.torso.scale.y, 0);
    assert.ok(fold < 0.18);
    assert.ok(opening > 0.975 * span && opening < 1.01 * span, opening);
    assert.deepEqual(w.pose, start);
    assert.equal(w.dance.busy, false);
  }
  require("./.compiled/parts").disposeScene(scene);
});
test("a plaza dance yields to movement, petting, manual dances and reduced motion", () => {
  const rig = explorer(new T.Scene());
  const m = new (require("./.compiled/companion-moments").CompanionMoments)();
  const pose = animateVisitor(rig, m);
  m.enabled = true;
  for (const stop of ["walk", "manual", "reduce", "pet", "teleport"]) {
    const w = new Walker({ ...spawn, heading: 0, x: 0, z: 10 });
    m.welcome = 0;
    for (let i = 0; i <= 505; i++) pose(w, i * 50, 0.05, false);
    assert.ok(m.waltz.pivot > 0.98 && m.reading === 0 && m.clouds === 0);
    if (stop === "walk") w.stick.z = -1;
    if (stop === "manual") w.danceStep();
    const initialSpin = m.waltz.spin;
    if (stop === "teleport") w.pose = { ...w.pose, x: 2 };
    if (stop === "pet") m.welcome = 1;
    for (let i = 1; i <= 12; i++) {
      w.step(1 / 60);
      pose(w, 25250 + (i * 1000) / 60, 1 / 60, stop === "reduce");
      if (stop === "manual" && i === 1) {
        const delta = m.waltz.spin - initialSpin;
        assert.ok(Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) < 0.4);
      }
      if (stop === "reduce" || stop === "teleport")
        assert.equal(m.waltz.weight, 0);
    }
    assert.equal(m.waltz.spin, 0);
    if (stop === "manual")
      assert.ok(m.waltz.weight > 0 && m.waltz.weight < 0.13);
    else assert.equal(m.waltz.weight, 0);
    if (stop === "walk") assert.ok(w.speed > 0);
    if (stop === "manual") assert.ok(w.dance.busy);
    if (stop === "pet") assert.ok(m.pet > 0.99);
  }
  require("./.compiled/parts").disposeScene(rig.body.parent);
});
test("stepping or dashing out of a pirouette takes one short arc indoors and outside", () => {
  const rig = explorer(new T.Scene());
  const m = new (require("./.compiled/companion-moments").CompanionMoments)();
  const pose = animateVisitor(rig, m);
  const arc = (d) => Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  for (const hz of [24, 60, 120])
    for (const outside of [true, false])
      for (const burst of [true, false]) {
        m.enabled = outside;
        const dt = 1 / hz;
        // The return arc flips sides at the midpoint of the full revolution.
        for (const cut of [3.1, 3.26, 3.27, 3.28, 3.54])
          for (const aim of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
            const w = new Walker({ ...spawn, x: 0, z: 10, heading: 0, yaw: 0 });
            pose(w, 0, 0, false);
            for (let i = 0; i < 5; i++) w.danceStep();
            w.dance.advance(cut);
            pose(w, cut * 1000, dt, false);
            const start = rig.body.rotation.y;
            w.stick.x = Math.sin(aim);
            w.stick.z = Math.cos(aim);
            if (burst) w.dash();
            let last = start,
              distance = 0;
            for (let i = 1; i <= Math.ceil(0.3 * hz); i++) {
              w.step(dt);
              const before = { ...w.pose };
              pose(w, (cut + i * dt) * 1000, dt, false);
              assert.deepEqual(w.pose, before);
              assert.ok(w.speed > 0 && !w.dance.busy);
              const yaw = rig.body.rotation.y;
              const step = arc(yaw - last);
              assert.ok(step < 27 * dt, "abrupt turn " + step / dt);
              distance += step;
              last = yaw;
            }
            assert.ok(
              distance - arc(last - start) < 0.13,
              "extra rotation " + distance,
            );
            assert.equal(m.waltz.spin, 0);
            assert.equal(last, w.pose.heading);
          }
      }
  require("./.compiled/parts").disposeScene(rig.body.parent);
});

test("an interrupted indoor turn freezes at zero time and never follows a teleport", () => {
  const rig = explorer(new T.Scene());
  const m = new (require("./.compiled/companion-moments").CompanionMoments)();
  const pose = animateVisitor(rig, m);
  const w = new Walker({ ...spawn });
  pose(w, 0, 0, false);
  for (let i = 0; i < 3; i++) w.danceStep();
  w.dance.advance(3.27);
  pose(w, 3270, 0.02, false);
  w.jump();
  pose(w, 3290, 0.02, false);
  const yaw = rig.body.rotation.y;
  assert.ok(m.waltz.pivot > 0.8 && m.waltz.pivot < 1);
  pose(w, 3290, 0, false);
  assert.equal(rig.body.rotation.y, yaw);
  w.pose = { ...spawn, heading: 1.5 };
  pose(w, 3300, 0.01, false);
  assert.equal(rig.body.rotation.y, 1.5);
  assert.equal(m.waltz.weight, 0);
  require("./.compiled/parts").disposeScene(rig.body.parent);
});

test("waltz preview frames the hands and toes through a turn and freezes when paused", () => {
  const { ModelStand } = require("./.compiled/model-stand");
  const mode = {
    action: "waltz",
    near: false,
    paused: false,
    expression: "calm",
  };
  const stand = new ModelStand(mode),
    camera = new T.PerspectiveCamera(),
    point = new T.Vector3();
  for (let i = 0; i < 181; i++) {
    for (const [width, height, x, y, b, h] of [
      [1360, 820, 435, 65, 667, 607],
      [390, 844, 20, 84, 350, 570],
      [568, 320, 170, 6, 301, 243],
    ]) {
      stand.place(
        camera,
        { x, y, width: b, height: h },
        width,
        height,
        width === 1360 ? 0.05 : 0,
      );
      for (const { forearm, boot } of stand.rig.limbs) {
        for (const part of [forearm, boot]) {
          part
            .localToWorld(
              part === boot
                ? point.set(0, -0.105, 0.213)
                : point.set(0, -0.46, 0),
            )
            .project(camera);
          const px = ((1 + point.x) * width) / 2,
            py = ((1 - point.y) * height) / 2;
          assert.ok(
            px > x && px < x + b && py > y && py < y + h,
            JSON.stringify({ i, width, px, py }),
          );
        }
      }
    }
    if (i % 13 === 0) stand.turn(0.68);
  }
  stand.apply({ ...mode, paused: true });
  const time = stand.time;
  stand.place(camera, { x: 0, y: 0, width: 390, height: 660 }, 390, 660, 0.1);
  assert.equal(stand.time, time);
  assert.equal(stand.walker.dance.busy, false);
  stand.dispose();
});

test("spotting the turn keeps the long locks behind the waist through all five figures", () => {
  const rig = explorer(new T.Scene()),
    mesh = rig.pony.children[0],
    vertices = mesh.geometry.attributes.position;
  const local = new T.Matrix4(),
    p = new T.Vector3();
  for (const [hz, reduce] of [
    [24, false],
    [60, false],
    [120, false],
    [30, true],
  ]) {
    const w = new Walker({ ...spawn, heading: Math.PI / 2, x: 0, z: 10 });
    const m = new (require("./.compiled/companion-moments").CompanionMoments)();
    const pose = animateVisitor(rig, m);
    pose(w, 0, 0, reduce);
    for (let j = 0; j < 5; j++) w.danceStep();
    let clearance = Infinity,
      reach = 0;
    for (let i = 1; i <= 9 * hz; i++) {
      w.step(1 / hz);
      pose(w, (1000 * i) / hz, 1 / hz, reduce);
      if (!m.waltz.weight) continue;
      mesh.updateWorldMatrix(true, false);
      local.copy(rig.body.matrixWorld).invert().multiply(mesh.matrixWorld);
      // Reserve room for the shader's gusts inside the rigid silhouette.
      // Measure in the dancer's frame even when she faces away from spawn.
      for (let j = 0; j < vertices.count; j++) {
        p.fromBufferAttribute(vertices, j).applyMatrix4(local);
        if (p.y > 1.06) continue;
        clearance = Math.min(clearance, p.x * p.x + p.z * p.z);
        if (m.waltz.pivot > 0.95) reach = Math.max(reach, -p.z);
      }
    }
    assert.ok(clearance > 0.21 ** 2, "waist clearance " + Math.sqrt(clearance));
    assert.ok(reach > 0.33 && reach < 0.68);
    if (reduce) assert.ok(reach < 0.43);
    else assert.ok(reach > 0.49);
  }
});

test("the turn casts the locks out after push-off and the tips settle last", () => {
  const { Drape } = require("./.compiled/drape.js");
  for (const hz of [30, 60, 120]) {
    const sim = new Drape();
    const turn = (speed, pivot) =>
      sim.step(
        1 / hz,
        false,
        0,
        speed / hz,
        0,
        0,
        0,
        0,
        0,
        0,
        undefined,
        pivot,
      );
    for (let i = 0; i < hz; i++) turn(7, 0);
    assert.equal(sim.pitch, 0);
    for (let i = 0; i < hz / 10; i++) turn(7, 1);
    assert.ok(sim.pitch > 0.08 && sim.curl < 0);
    for (let i = 0; i < hz / 2; i++) turn(7, 1);
    const peak = sim.pitch;
    assert.ok(peak > 0.15 && peak < 0.2);
    for (let i = 0; i < hz / 10; i++) turn(0, 0);
    assert.ok(sim.pitch > 0 && sim.pitch < peak && sim.curl > 0.06);
    for (let i = 0; i < hz; i++) turn(0, 0);
    assert.ok(Math.abs(sim.pitch) + Math.abs(sim.curl) < 0.001);
  }
});

test("the turning foot steps off the deck before the spin and the pointed bow clears the supporting leg", () => {
  const scene = new T.Scene(),
    rig = explorer(scene);
  const [support, free] = rig.limbs;
  const m = new (require("./.compiled/companion-moments").CompanionMoments)();
  m.enabled = true;
  const pose = animateVisitor(rig, m);
  const bounds = new T.Box3(),
    toe = new T.Vector3();
  for (const linked of [false, true]) {
    const w = new Walker({ ...spawn, heading: 0, x: 0, z: 10 });
    pose(w, 0, 0, false);
    let prepare = 0,
      land = 0,
      bow = 0;
    if (linked) for (let i = 0; i < 5; i++) w.danceStep();
    for (let i = 0; i < (linked ? 540 : 950); i++) {
      if (!linked && i % 190 === 0) w.danceStep();
      w.step(1 / 60);
      pose(w, ((i + 1) * 1000) / 60, 1 / 60, false);
      const { pivot, point, spin } = m.waltz;
      if (!pivot && !point) continue;
      const a = sole(support.boot),
        b = sole(free.boot);
      assert.ok(Math.min(a, b) >= -0.001 && Math.min(a, b) < 0.012);
      if (pivot && a > 0.025) {
        assert.ok(b < 0.011 && spin === 0);
        if (w.dance.time < 3) prepare++;
        else land++;
      }
      if (spin > 0.06 && spin < 2 * Math.PI - 0.06) {
        support.boot.localToWorld(toe.set(0.078, -0.106, 0.209));
        assert.ok(Math.hypot(toe.x, toe.z - 10) < 0.005);
      }
      if (!point) continue;
      // At zero heading the deck's X axis separates the two legs.
      // Include toes and ankle jewellery, not just the joint origins.
      rig.body.updateMatrixWorld(true);
      const maxX = (limb) => bounds.setFromObject(limb.children[0], true).max.x;
      const minX = (limb) => bounds.setFromObject(limb.children[0], true).min.x;
      assert.ok(maxX(support.boot) < minX(free.boot));
      assert.ok(maxX(support.calf) < minX(free.calf));
      if (point > 0.99) {
        free.boot.localToWorld(toe.set(-0.078, -0.106, 0.209));
        assert.ok(toe.z > 10.3 && b < 0.012);
        bow++;
      }
    }
    assert.ok(prepare && land && bow);
  }
  require("./.compiled/parts").disposeScene(scene);
});

test("the second figure waits on both feet and resumes without snapping the toes or hands", () => {
  const scene = new T.Scene(),
    rig = explorer(scene);
  const pose = animateVisitor(rig);
  const [right, left] = rig.limbs;
  const joints = [
    [right.boot, 0.078, -0.106, 0.209],
    [left.boot, -0.078, -0.106, 0.209],
    [right.forearm, 0, -0.38, 0.02],
    [left.forearm, 0, -0.38, 0.02],
  ];
  for (const hz of [30, 120]) {
    for (const pause of [0.13, 0.42]) {
      const w = new Walker({ ...spawn, heading: 0, x: 0, z: 10 });
      pose(w, 0, 0, false);
      w.danceStep();
      w.danceStep();
      let wait = 0,
        resumed = false;
      const last = [],
        velocity = [];
      for (let frame = 1; frame <= 3.5 * hz; frame++) {
        w.step(1 / hz);
        pose(w, (frame * 1000) / hz, 1 / hz, false);
        if (frame < 1.9 * hz) continue;
        for (const [j, [joint, x, y, z]] of joints.entries()) {
          const current = joint.localToWorld(new T.Vector3(x, y, z));
          if (last[j]) {
            const v = current.clone().sub(last[j]).multiplyScalar(hz);
            if (velocity[j]) {
              const acceleration = v.distanceTo(velocity[j]) * hz;
              assert.ok(
                acceleration < (j < 2 ? 90 : 60),
                "joint " + j + " acceleration " + acceleration,
              );
            }
            velocity[j] = v;
          }
          last[j] = current;
        }
        if (w.dance.holdingPose) {
          for (const { boot } of rig.limbs)
            assert.ok(Math.abs(sole(boot)) < 0.012);
        }
        if (!resumed && (w.dance.holdingPose || wait)) {
          wait += 1 / hz;
          if (wait >= pause) resumed = w.danceStep();
        }
      }
      assert.ok(resumed && w.dance.move === 3);
    }
  }
  require("./.compiled/parts").disposeScene(scene);
});

test("five queued clicks follow the preview's hands, rotation and footwork without a weapon", () => {
  const { CompanionMoments } = require("./.compiled/companion-moments");
  const scene = new T.Scene(),
    a = explorer(scene),
    b = explorer(scene);
  const manual = new CompanionMoments(),
    solo = new CompanionMoments();
  manual.enabled = solo.enabled = solo.solo = true;
  const one = animateVisitor(a, manual),
    two = animateVisitor(b, solo);
  const w = new Walker({ ...spawn }),
    reference = new Walker({ ...spawn });
  one(w, 0, 0, false);
  two(reference, 0, 0, false);
  assert.ok(!("blade" in a));
  for (let j = 0; j < 5; j++) w.danceStep();
  for (let i = 1; i <= 520; i++) {
    const t = i / 60;
    w.step(1 / 60);
    one(w, t * 1000, 1 / 60, false);
    two(reference, t * 1000, 1 / 60, false);
    assert.ok(a.body.quaternion.angleTo(b.body.quaternion) < 1e-6);
    assert.ok(Math.abs(manual.waltz.pivot - solo.waltz.pivot) < 1e-7);
    if (t > 0.8 && t < 7.5) {
      for (let k = 0; k < 2; k++) {
        const r = a.limbs[k],
          s = b.limbs[k];
        assert.ok(r.arm.quaternion.angleTo(s.arm.quaternion) < 1e-6);
        assert.ok(r.forearm.quaternion.angleTo(s.forearm.quaternion) < 1e-6);
        assert.ok(a.hands[k].clone().sub(b.hands[k]).length() < 1e-6);
        assert.ok(a.fingers[k].clone().sub(b.fingers[k]).length() < 1e-6);
      }
    }
    if (t > 7.35 && t < 7.53)
      assert.ok(a.gaze.z === 4 && a.torso.rotation.x > 0.13);
  }
  assert.equal(w.dance.busy, false);
  assert.deepEqual(w.pose, spawn);
  require("./.compiled/parts").disposeScene(scene);
});

test("an isolated pirouette lands without reversing or moving the lens, and reduced motion skips the turn", () => {
  for (const reduce of [false, true]) {
    const rig = explorer(new T.Scene()),
      w = new Walker({ ...spawn });
    const m = new (require("./.compiled/companion-moments").CompanionMoments)();
    m.enabled = true;
    const pose = animateVisitor(rig, m);
    pose(w, 0, 0, reduce);
    let last = rig.body.rotation.y,
      turn = 0;
    for (let step = 1; step <= 5; step++) {
      assert.ok(w.danceStep());
      assert.equal(w.dance.move, step);
      for (let j = 0; j < 190; j++) {
        w.step(1 / 60);
        pose(w, ((step * 190 + j) * 1000) / 60, 1 / 60, reduce);
        const delta = rig.body.rotation.y - last;
        const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
        assert.ok(angle >= -1e-5 && angle < 0.13);
        last = rig.body.rotation.y;
        turn += angle;
        assert.deepEqual(w.pose, spawn);
      }
      assert.ok(!w.dance.busy && !m.waltz.weight);
      assert.ok(
        Math.abs(turn - (step >= 3 && !reduce ? Math.PI * 2 : 0)) < 1e-6,
      );
    }
    require("./.compiled/parts").disposeScene(rig.body.parent);
  }
});

test("the contact shadow follows the loaded toes on release and reversal", (t) => {
  const { visitorShadow } = require("./.compiled/visitor-shadow.js");
  const scene = new T.Scene(),
    rig = explorer(scene),
    pose = animateVisitor(rig);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const shadow = visitorShadow(scene, rig, new T.Vector3(-16, 24, -9));
  const patch = scene.children.at(-1),
    { pads, contact } = patch.material.uniforms;
  const toe = new T.Vector3();
  for (const speed of [1.6, RUN, SPRINT]) {
    const w = steady(pose, speed, false);
    const count = 160,
      dt = cycleLength(speed) / (speed * count);
    const hits = [0, 0];
    let pivots = 0;
    for (let i = 0; i < count + 36; i++) {
      if (i === count) w.stick.z = -w.stick.z;
      w.step(dt);
      pose(w, 1000 * dt * i, dt, false);
      shadow();
      for (const [j, { boot }] of rig.limbs.entries()) {
        // Read the lowest vertex of the actual mesh. When the ball is
        // still sharing the load there is no single pivot to aim at.
        if (sole(boot, toe) > 0.014 || toe.z < 0.2) continue;
        if (-boot.matrixWorld.elements[9] < 0.25) continue;
        toe.applyMatrix4(boot.children[0].matrixWorld);
        const pad = pads.value[j];
        const gap = Math.hypot(
          pad.z + patch.position.x - toe.x,
          pad.w + patch.position.z - toe.z,
        );
        assert.ok(gap < 0.015, `missed toes by ${gap} m at ${speed}`);
        assert.ok(contact.value.getComponent(j + 2) > 0.99);
        if (i < count) hits[j]++;
        else pivots++;
      }
    }
    assert.ok(hits.every((n) => n > 1), "both feet must push off");
    assert.ok(pivots > 0, "no toe contact during reversal");
  }
});

// Follow the two sides of the mill ridge and the bank beside the library.
// Drive only the pose at 60 Hz so steering around a trunk cannot change
// which foot lands on the steepest triangle.
function observeBank(t, id, offset, speed, reduce, inspect) {
  const { bridges } = require("./.compiled/archipelago.js");
  const { clearings } = require("./.compiled/terrain.js");
  const bridge = bridges.find((b) => b.site.id === id);
  const hill = clearings(bridge)[0], site = bridge.site;
  const angle = Math.atan2(hill.x - site.x, hill.z - site.z) + offset;
  const dx = Math.sin(angle), dz = Math.cos(angle);
  const scene = new T.Scene(), rig = explorer(scene);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const pose = animateVisitor(rig), w = new Walker({ ...spawn });
  for (const sign of [-1, 1]) {
    const heading = angle + (sign < 0 ? Math.PI : 0);
    w.pose = { x: 0, z: 0, heading, yaw: heading + Math.PI };
    const steps = { speed, striding: true, stride: 0, pose: w.pose };
    const last = [];
    for (let i = 0; i * speed <= 22 * 60; i++) {
      const d = i * speed / 60, r = sign > 0 ? 8 + d : 30 - d;
      w.pose.x = site.x + dx * r;
      w.pose.z = site.z + dz * r;
      const cycle = 0.25 + d / cycleLength(speed);
      steps.stride = cycle * 2 * Math.PI;
      pose(w, i * 1000 / 60, 1 / 60, reduce, undefined, steps);
      if (i < 28 || Math.hypot(w.pose.x - hill.x, w.pose.z - hill.z) < hill.radius) {
        last.length = 0;
        continue;
      }
      for (const [j, { boot, calf, s }] of rig.limbs.entries()) {
        boot.updateWorldMatrix(true, false);
        const phase = (cycle + (s > 0 ? 0 : 0.5)) % 1;
        const knee = calf.rotation.x;
        inspect(boot.matrixWorld.elements, knee, last[j], phase, dx, dz, boot);
        last[j] = knee;
      }
    }
  }
}

test("the mill descent absorbs the footfall without a knee snap or a vertical heel", (t) => {
  for (const speed of [2.15, RUN, SPRINT]) {
    for (const reduce of [false, true]) {
      let samples = 0, peak = 0, bend = 0;
      observeBank(t, "lab", 0, speed, reduce, (m, knee, prev) => {
        const pitch = Math.atan2(-m[9], Math.hypot(m[8], m[10]));
        peak = Math.max(peak, pitch);
        if (prev !== undefined) bend = Math.max(bend, Math.abs(knee - prev));
        samples++;
      });
      assert.ok(samples > 80);
      const limit = speed === SPRINT ? 0.7 : speed === RUN ? 0.58 : 0.28;
      assert.ok(bend < limit, "knee angle per frame " + bend);
      assert.ok(peak < (speed === 2.15 ? 0.87 : 1.13), "heel pitch " + peak);
    }
  }
});

test("the recovering foot levels out across a bank without turning its toe sideways", (t) => {
  for (const speed of [RUN, SPRINT]) {
    let samples = 0, worst = 0;
    observeBank(t, "plaza", 0.36, speed, false, (m, knee, prev, phase, dx, dz) => {
      if (phase < 0.5 || phase > 0.74) return;
      // Project the toe pad relative to the ankle onto the rear screen axis.
      const x = 0.2 * m[8] - 0.09 * m[4], z = 0.2 * m[10] - 0.09 * m[6];
      worst = Math.max(worst, Math.abs(x * dz - z * dx));
      samples++;
    });
    assert.ok(samples > 40);
    assert.ok(worst < 0.006, "sideways toe offset " + worst);
  }
});

test("short steps release the bank as the foot passes the supporting knee", (t) => {
  const { terrainHeight } = require("./.compiled/terrain");
  const point = new T.Vector3();
  for (const speed of [1.1, 2.15, 3.1]) {
    const support = supportFraction(speed);
    let worst = 0, gap = Infinity, samples = 0;
    // A slow joystick walk spends longer on the ground. Measure mid-swing
    // relative to toe-off, or the test would include a planted foot.
    observeBank(t, "plaza", 0.36, speed, false, (m, knee, prev, phase, dx, dz, boot) => {
      const swing = (phase - support) / (1 - support);
      if (swing < 0.36 || swing > 0.53) return;
      const x = 0.2 * m[8] - 0.09 * m[4], z = 0.2 * m[10] - 0.09 * m[6];
      worst = Math.max(worst, Math.abs(x * dz - z * dx));
      const mesh = boot.children[0], vertices = mesh.geometry.attributes.position;
      mesh.updateWorldMatrix(false, false);
      for (let i = 0; i < vertices.count; i++) {
        if (vertices.getY(i) > -0.07) continue;
        point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld);
        gap = Math.min(gap, point.y + 0.078 - terrainHeight(point.x, point.z));
      }
      samples++;
    });
    assert.ok(samples > 50);
    assert.ok(worst < 0.005, "raised toe flares by " + worst + " m at " + speed);
    assert.ok(gap > 0.009 && gap < 0.1, "tread clearance " + gap + " m at " + speed);
  }
});

test("heel recovery stays below the hip and the loaded tread holds its place on hills", () => {
  const { bridges } = require("./.compiled/archipelago.js");
  const { clearings, terrainHeight } = require("./.compiled/terrain.js");
  const rig = explorer(new T.Scene()),
    pose = animateVisitor(rig),
    w = new Walker({ ...spawn });
  const now = new T.Vector3(),
    before = new T.Vector3(),
    previous = [new T.Matrix4(), new T.Matrix4()];
  let contacts = 0;
  function cross(bridge, dir, speed) {
    const { site } = bridge,
      hill = clearings(bridge)[0],
      dx = hill.x - site.x,
      dz = hill.z - site.z,
      length = Math.hypot(dx, dz),
      heading = Math.atan2(dx, dz) + (dir < 0 ? Math.PI : 0);
    w.pose = { x: 0, z: 0, heading, yaw: heading + Math.PI };
    const steps = { speed, striding: true, stride: 0, pose: w.pose };
    const drift = [-1, -1];
    for (let i = 0; i * speed <= 22 * 60; i++) {
      const distance = (i * speed) / 60,
        r = dir > 0 ? 8 + distance : 30 - distance;
      w.pose.x = site.x + (dx * r) / length;
      w.pose.z = site.z + (dz * r) / length;
      steps.stride = (0.25 + distance / cycleLength(speed)) * 2 * Math.PI;
      pose(w, (i * 1000) / 60, 1 / 60, false, undefined, steps);
      // Exclude the warm-up and the solid landmark at the summit.
      if (i < 28 || Math.abs(r - length) < hill.radius) {
        drift.fill(-1);
        continue;
      }
      for (const [j, { boot, thigh, s }] of rig.limbs.entries()) {
        const mesh = boot.children[0],
          pos = mesh.geometry.attributes.position;
        mesh.updateWorldMatrix(true, false);
        const gap = thigh.matrixWorld.elements[13] - boot.matrixWorld.elements[13];
        assert.ok(gap > 0.05, "heel folded back to hip height " + gap);
        const phase = (steps.stride / (2 * Math.PI) + (s > 0 ? 0 : 0.5)) % 1;
        if (phase > supportFraction(speed)) {
          drift[j] = -1;
          continue;
        }
        if (drift[j] < 0) drift[j] = 0;
        else {
          // Compare the same vertex in both frames as pressure rolls to the toe.
          let low = Infinity,
            pad = 0;
          for (let k = 0; k < pos.count; k++) {
            if (pos.getY(k) > -0.07) continue;
            now.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld);
            const clearance = now.y + 0.078 - terrainHeight(now.x, now.z);
            if (clearance < low) {
              pad = k;
              low = clearance;
            }
          }
          assert.ok(Math.abs(low) < 0.03, "lost contact " + low);
          before.fromBufferAttribute(pos, pad).applyMatrix4(previous[j]);
          now.fromBufferAttribute(pos, pad).applyMatrix4(mesh.matrixWorld);
          drift[j] += Math.hypot(now.x - before.x, now.z - before.z);
          assert.ok(drift[j] < 0.02,
            `${site.id} at ${speed} m/s, direction ${dir}: slid ${drift[j]} m`);
          contacts++;
        }
        previous[j].copy(mesh.matrixWorld);
      }
    }
  }
  for (const b of bridges)
    for (const dir of [1, -1])
      // Short steps can leave the toes on level ground while the hips
      // are already over the transition to a hill.
      for (const speed of [1.1, 2.15, 3.1, RUN, SPRINT]) cross(b, dir, speed);
  assert.ok(contacts > 1000);
});

test("planted heels and toes follow both sides of island hills, including pressure shadows", () => {
  const { bridges } = require("./.compiled/archipelago.js");
  const {
    terrainHeight,
    clearings,
    terrainProbe,
  } = require("./.compiled/terrain.js");
  const { visitorShadow } = require("./.compiled/visitor-shadow.js");
  const scene = new T.Scene(),
    rig = explorer(scene),
    w = new Walker({ ...spawn });
  const pose = animateVisitor(rig);
  const shadow = visitorShadow(scene, rig, new T.Vector3(-16, 24, -9));
  const patch = scene.children.at(-1);
  const { contact: { value: pressure }, joints: { value: joints } } = patch.material.uniforms;
  let loaded = 0, worst = 0;
  const p = new T.Vector3(),
    toes = new T.Vector3(),
    probe = terrainProbe();
  let contacts = 0;
  for (const b of bridges) {
    const hill = clearings(b)[0];
    const yaw = Math.atan2(hill.x - b.site.x, hill.z - b.site.z);
    for (const dir of [1, -1]) {
      const heading = yaw + (dir < 0 ? Math.PI : 0);
      const steps = {
        speed: RUN,
        striding: true,
        stride: 0,
        pose: { x: 0, z: 0, heading, yaw: heading },
      };
      w.pose = steps.pose;
      for (let i = 0; i <= 180; i++) {
        const r = dir > 0 ? 9 + i / 9 : 29 - i / 9;
        const x = (w.pose.x = b.site.x + r * Math.sin(yaw));
        const z = (w.pose.z = b.site.z + r * Math.cos(yaw));
        assert.equal(probe(x, z), terrainHeight(x, z));
        steps.stride = (i * 2 * Math.PI) / (9 * cycleLength(RUN));
        pose(w, (i * 1000) / (9 * RUN), 1 / (9 * RUN), false, undefined, steps);
        shadow();
        if (i < 9) continue;
        for (const [index, { s, boot }] of rig.limbs.entries()) {
          for (const toe of [false, true]) {
            p.set(0, -0.105, -0.06);
            if (toe) {
              const roll = rig.limbs[index].toeRoll;
              assert.ok(roll >= 0 && roll <= 1);
              toes.set(-s * 0.06, -0.107, 0.209);
              p.set(0, -0.112, 0.17).lerp(toes, roll);
            }
            p.applyMatrix4(boot.matrixWorld);
            const distance = p.y + 0.078 - terrainHeight(p.x, p.z);
            const pad = pressure.getComponent(index + (toe ? 2 : 0));
            // Compare each loaded end of the projected boot against the
            // actual sun ray hitting the hillside. Iterate here only, the
            // walking loop reuses the two pressure samples for this foot.
            if (pad >= 0.99) {
              if (toe) p.set(0, -0.075, 0.16);
              else p.set(0, -0.064, -0.046);
              p.applyMatrix4(boot.matrixWorld);
              let x = p.x, z = p.z;
              for (let n = 0; n < 8; n++) {
                const h = (p.y + 0.063 - terrainHeight(x, z)) / 24;
                x = p.x + 16 * h;
                z = p.z + 9 * h;
              }
              const cast = joints[7 + 6 * index + Number(toe)];
              worst = Math.max(worst, Math.hypot(
                patch.position.x + cast.x - x,
                patch.position.z + cast.y - z,
              ));
              loaded++;
            }
            assert.ok(
              Math.abs(
                pad - (1 - T.MathUtils.smoothstep(distance, 0.019, 0.133)),
              ) < 1e-6,
            );
          }
          const phase =
            (steps.stride / (2 * Math.PI) + (s === 1 ? 0 : 0.5)) % 1;
          if (phase > supportFraction(RUN)) continue;
          const mesh = boot.children[0],
            vertices = mesh.geometry.attributes.position;
          mesh.updateWorldMatrix(false, false);
          let clearance = Infinity;
          for (let j = 0; j < vertices.count; j++) {
            if (vertices.getY(j) > -0.07) continue;
            p.fromBufferAttribute(vertices, j).applyMatrix4(mesh.matrixWorld);
            clearance = Math.min(
              clearance,
              p.y + 0.078 - terrainHeight(p.x, p.z),
            );
          }
          assert.ok(
            Math.abs(clearance) < 0.03,
            b.site.id + " contact at " + r + " m: " + clearance,
          );
          contacts++;
        }
      }
    }
  }
  assert.ok(contacts > 600);
  assert.ok(loaded > 1000);
  assert.ok(worst < 0.07, "foot shadow detached by " + worst);
});

test("the traveller stands on all 36 pond stones without moving the walk target", () => {
  const { bridges } = require("./.compiled/archipelago.js");
  const { bankAt, reedBeds } = require("./.compiled/reed-beds.js");
  const { terrainHeight } = require("./.compiled/terrain.js");
  const { visitorShadow } = require("./.compiled/visitor-shadow.js");
  const scene = new T.Scene(), rig = explorer(scene);
  const pose = animateVisitor(rig), w = new Walker({ ...spawn });
  const shadow = visitorShadow(scene, rig, new T.Vector3(-16, 24, -9));
  const patch = scene.children.at(-1), p = new T.Vector3();
  const pressure = patch.material.uniforms.contact.value;
  let count = 0, contact = 0;
  assert.equal(bankAt(0, 0), undefined);
  for (const b of bridges) {
    for (const { u, v, size, rock } of reedBeds(b)) {
      if (!rock) continue;
      const x = b.site.x - u * b.z - v * b.x;
      const z = b.site.z + u * b.x - v * b.z;
      const bank = bankAt(x, z);
      assert.ok(bank);
      assert.ok(Math.abs(bank(x, z) - 0.382 * size) < 0.004);
      count++;
      for (let i = 0; i < 8; i++) {
        const heading = i * Math.PI / 4;
        Object.assign(w.pose, { x, z, heading });
        pose(w, 0, 0, true);
        shadow();
        assert.equal(w.pose.x, x);
        assert.equal(w.pose.z, z);
        // The ground grid must not stretch from the rock over either ankle.
        if (b.site.id === "desk") {
          for (let k = 0; k < patch.geometry.attributes.position.count; k++)
            assert.ok(patch.geometry.attributes.position.getY(k) < 0.06);
        }
        for (const { boot } of rig.limbs) {
          const mesh = boot.children[0], pos = mesh.geometry.attributes.position;
          mesh.updateWorldMatrix(true, false);
          let gap = Infinity;
          for (let j = 0; j < pos.count; j++) {
            if (pos.getY(j) > -0.07) continue;
            p.fromBufferAttribute(pos, j).applyMatrix4(mesh.matrixWorld);
            gap = Math.min(gap, p.y + 0.078 - terrainHeight(p.x, p.z) - bank(p.x, p.z));
          }
          assert.ok(Math.abs(gap) < 0.021, b.site.id + " bank clearance " + gap);
        }
        if (Math.max(...pressure.toArray()) > 0.75) contact++;
      }
    }
  }
  assert.equal(count, 36);
  assert.equal(contact, 8 * count);
});

test("the survey guide's shadow spreads with altitude and skips empty paving in a single draw", () => {
  const scene = new T.Scene(), rig = explorer(scene);
  const w = new Walker({ ...spawn });
  const sun = new T.Vector3(-16, 24, -9);
  const cast = require("./.compiled/visitor-shadow").visitorShadow(scene, rig, sun);
  const patch = scene.children.at(-1);
  const { index, attributes, drawRange } = patch.geometry;
  const version = attributes.position.version;
  const { guide, bodyBounds, shadowBounds, shadowAxis, joints } = patch.material.uniforms;
  const a = shadowAxis.value, b = bodyBounds.value, all = shadowBounds.value;
  const g = guide.value, d = joints.value[15];
  animateVisitor(rig)(w, 0, 0, true);
  assert.equal(attributes.position.count, 25);
  assert.equal(patch.geometry.groups.length, 0);

  // Reconstruct both triangles from the submitted indices, not the
  // conservative bounding sphere. Signed areas also check the winding.
  function area(start, half) {
    const p = attributes.position;
    let sum = 0;
    for (let j = start; j < start + 6; j += 3) {
      const [i, k, l] = index.array.slice(j, j + 3);
      for (const n of [i, k, l]) {
        assert.equal(Math.abs(p.getX(n)), half);
        assert.equal(Math.abs(p.getZ(n)), half);
        assert.ok(Math.abs(p.getY(n)) < 1e-7);
      }
      const twice = (p.getZ(k) - p.getZ(i)) * (p.getX(l) - p.getX(i)) -
        (p.getX(k) - p.getX(i)) * (p.getZ(l) - p.getZ(i));
      assert.ok(twice > 0);
      sum += twice / 2;
    }
    return sum;
  }

  let total = 0, covered = 0, split = 0;
  for (let i = 0; i <= 120; i++) {
    // Leave the shoulder for a high greeting, then return across the
    // body shadow. Their two alphas must never compound.
    const t = Math.sin(Math.PI * i / 120);
    const h = 1.55 + t;
    rig.bot.position.set(w.pose.x - 2.4 * t, h, w.pose.z + 1.4 * t);
    cast();
    const u = a.dot(d), v = a.cross(d);
    const r = 0.19 + g.y;
    assert.ok(Math.abs(g.x - sun.length() / sun.y) < 1e-7);
    assert.ok(all.x <= u - r * g.x && all.z >= u + r * g.x);
    assert.ok(all.y <= v - r && all.w >= v + r);
    assert.equal(area(drawRange.start, 0.5), 1);
    assert.ok(g.y > 0 && g.y < 0.19);
    if (i === 0 || i === 120) {
      assert.ok(g.y < 0.1 && g.z > 0.22);
      assert.equal(g.w, 0);
    }
    if (i === 60) assert.ok(g.y > 0.16 && g.z < 0.18 && g.w > 0);
    total += (all.z - all.x) * (all.w - all.y);
    if (g.w) {
      assert.equal(drawRange.count, 12);
      assert.equal(area(drawRange.start + 6, 0.25), 0.25);
      assert.ok(g.w >= r);
      assert.ok(u + g.x * g.w < b.x || u - g.x * g.w > b.z ||
        v + g.w < b.y || v - g.w > b.w);
      covered += (b.z - b.x) * (b.w - b.y) + 4 * g.w ** 2 * g.x;
      split++;
    } else {
      assert.equal(drawRange.count, 6);
      covered += (all.z - all.x) * (all.w - all.y);
    }
  }
  assert.ok(split > 60 && covered < 0.66 * total, [split, covered, total]);
  assert.equal(index.version, 0);
  assert.equal(attributes.position.version, version);
  require("./.compiled/parts").disposeScene(scene);
});

test("projected shadows skip flat spans and clear the old slope on returning to a pavilion", (t) => {
  const terrain = require("./.compiled/terrain.js");
  const { bridges } = require("./.compiled/archipelago.js");
  const { visitorShadow } = require("./.compiled/visitor-shadow.js");
  const raw = terrain.terrainHeight,
    probes = t.mock.method(terrain, "terrainHeight");
  const scene = new T.Scene(),
    rig = explorer(scene),
    w = new Walker({ ...spawn }),
    pose = animateVisitor(rig);
  const shadow = visitorShadow(scene, rig, new T.Vector3(-16, 24, -9));
  const patch = scene.children.at(-1),
    pos = patch.geometry.attributes.position;
  const {
    shadowAxis: { value: axis },
    shadowBounds: { value: bounds },
  } = patch.material.uniforms;
  function at(x, z) {
    w.pose.x = x;
    w.pose.z = z;
    pose(w, 0, 0, true);
    const before = probes.mock.callCount();
    shadow();
    for (let i = 0; i < pos.count; i++) {
      const u = T.MathUtils.lerp(bounds.x, bounds.z, pos.getX(i) + 0.5);
      const v = T.MathUtils.lerp(bounds.y, bounds.w, pos.getZ(i) + 0.5);
      const px = patch.position.x + axis.x * u - axis.y * v;
      const pz = patch.position.z + axis.y * u + axis.x * v;
      const expected = Math.fround(raw(px, pz) - patch.position.y - 0.063);
      assert.ok(Math.abs(pos.getY(i) - expected) < 1e-6);
    }
    return probes.mock.callCount() - before;
  }
  for (const b of bridges) {
    const { x, z } = b.site;
    assert.ok(terrain.mayTouchHills(x, z, 12));
    assert.equal(at(b.x * 24, b.z * 24), 1);
    assert.equal(at(x + b.x * 4, z + b.z * 4), 1);
    const hill = terrain.clearings(b)[0];
    let sloped = false;
    for (let i = 7; i < 16; i++) {
      at(
        T.MathUtils.lerp(x, hill.x, i / 20),
        T.MathUtils.lerp(z, hill.z, i / 20),
      );
      if (pos.array.some((h, k) => k % 3 === 1 && Math.abs(h) > 0.001)) {
        assert.deepEqual(patch.geometry.drawRange, { start: 0, count: 96 });
        assert.equal(patch.material.uniforms.guide.value.w, 0);
        sloped = true;
        break;
      }
    }
    assert.ok(sloped);
    at(x, z);
    assert.ok(patch.geometry.drawRange.count <= 12);
    assert.equal(at(x, z), 1);
  }
});

test("the folded journal casts from the actual covers while opening, yawning and rubbing an eye", () => {
  const scene = new T.Scene(),
    sun = new T.Vector3(-16, 24, -9);
  scene.position.y = 0.18;
  scene.updateMatrixWorld();
  const actor = require("./.compiled/visitor").visitor(scene, sun);
  const w = new Walker({ ...spawn });
  actor.moments.enabled = true;
  const patch = scene.children.at(-1),
    { bookSpine, boards, shadowBounds, shadowAxis } = patch.material.uniforms;
  let opening = false,
    tired = false;
  for (let n = 0; n <= 21 * 30; n++) {
    const t = n / 30;
    actor(w, t * 1000, n ? 1 / 30 : 0, false);
    const book = actor.moments.volume,
      spine = bookSpine.value;
    if (!book?.visible) {
      assert.equal(spine.lengthSq(), 0);
      continue;
    }
    opening ||= book.scale.x < 0.8;
    tired ||= actor.moments.quiet.tired > 0.95;
    const { position: p } = book.geometry.attributes;
    const B = shadowBounds.value,
      A = shadowAxis.value;
    for (const side of [-1, 1]) {
      const k = side < 0 ? 0 : 2;
      const a = boards.value.getComponent(k),
        b = boards.value.getComponent(k + 1);
      // First rectangle of each half is its outer cover. Project the
      // actual vertices, including the nonuniform opening animation.
      for (let j = 0; j < 6; j++) {
        const index = book.geometry.index;
        const i = index.getX((side < 0 ? 0 : index.count / 2) + j);
        const q = new T.Vector3()
          .fromBufferAttribute(p, i)
          .applyMatrix4(book.matrixWorld);
        q.y -= scene.position.y;
        q.addScaledVector(sun, -(q.y - patch.position.y) / sun.y);
        const end = Math.sign(p.getZ(i)),
          edge = +(p.getX(i) !== 0);
        assert.ok(
          Math.abs(
            q.x - patch.position.x - spine.x - end * spine.z - edge * a,
          ) < 1e-6,
        );
        assert.ok(
          Math.abs(
            q.z - patch.position.z - spine.y - end * spine.w - edge * b,
          ) < 1e-6,
        );
      }
      for (const x of [-0.24, 1.24])
        for (const y of [-1.48, 1.48]) {
          const q = new T.Vector2(
            spine.x + x * a + y * spine.z,
            spine.y + x * b + y * spine.w,
          );
          assert.ok(
            A.dot(q) >= B.x &&
              A.dot(q) <= B.z &&
              A.cross(q) >= B.y &&
              A.cross(q) <= B.w,
          );
        }
    }
  }
  assert.ok(opening && tired);
  actor(w, 21100, 0.1, true);
  assert.ok(!actor.moments.volume.visible);
  assert.equal(bookSpine.value.lengthSq(), 0);
  require("./.compiled/parts").disposeScene(scene);
});

test("wind and seating move the cast with the actual locks and pleats, with no new vertex uploads", () => {
  const scene = new T.Scene(),
    rig = explorer(scene);
  const walk = new Walker({ ...spawn }),
    pose = animateVisitor(rig);
  const sun = new T.Vector3(-16, 24, -9);
  const cast = require("./.compiled/visitor-shadow").visitorShadow(
    scene,
    rig,
    sun,
  );
  const patch = scene.children.at(-1),
    { trails, contact } = patch.material.uniforms;
  const version = patch.geometry.attributes.position.version;
  const anchors = [];
  for (const node of [rig.pony, rig.skirt]) {
    const { position, tailoring: t } = node.children[0].geometry.attributes;
    for (const side of [-1, 1]) {
      // Find the authored cross sections in the actual mesh. Do not
      // assume a particular packing order after baking accessories.
      const k = Array.from({ length: t.count }, (_, i) => i).find(
        (i) =>
          Math.sign(position.getX(i)) === side &&
          (node === rig.pony
            ? t.getZ(i) === 2 &&
              t.getY(i) === 81 &&
              t.getX(i) === 0 &&
              position.getY(i) > -0.76
            : t.getZ(i) === 4 && t.getY(i) === -87 && t.getX(i) === 51),
      );
      assert.notEqual(k, undefined);
      anchors.push([node, new T.Vector3().fromBufferAttribute(position, k)]);
    }
  }
  function check() {
    cast();
    for (const [i, [node, local]] of anchors.entries()) {
      const p = local.clone().applyMatrix4(node.matrixWorld);
      p.addScaledVector(sun, -(p.y - patch.position.y) / sun.y);
      const q = trails.value[i];
      assert.ok(
        Math.hypot(q.x + patch.position.x - p.x, q.y + patch.position.z - p.z) <
          0.0015,
      );
    }
  }
  for (let i = 0; i < 28; i++) {
    walk.pose.heading = walk.pose.yaw = i * 0.23;
    pose(walk, 0, 0, true);
    check();
  }
  // The recital folds the hem and angles the lengths away from the bench.
  rig.pony.rotation.set(-0.12, 0, 0.036);
  rig.skirt.scale.y = 0.691;
  rig.skirt.rotation.set(-0.38, 0, 0);
  check();
  const rest = trails.value.map((p) => p.clone()),
    pressure = contact.value.clone();
  rig.flow.x = 0.83;
  cast();
  for (const [i, q] of trails.value.entries())
    assert.ok(q.distanceTo(rest[i]) > 0.01);
  assert.ok(contact.value.equals(pressure));
  rig.flow.x = 0;
  check();
  assert.equal(patch.geometry.attributes.position.version, version);
  require("./.compiled/parts").disposeScene(scene);
});

test("shadow regions cover the moving penumbra while skipping distant limbs through the full waltz", () => {
  const scene = new T.Scene(),
    rig = explorer(scene);
  const pose = animateVisitor(rig),
    w = new Walker({ ...spawn });
  const cast = require("./.compiled/visitor-shadow").visitorShadow(
    scene,
    rig,
    new T.Vector3(-16, 24, -9),
  );
  const { joints, trails, regions, shadowBounds, shadowAxis } =
    scene.children.at(-1).material.uniforms;
  const groups = [
    [
      [0, 1, 2, 3, 4, 5, 9, 10, 11],
      [0.278, 0.289, 0.289, 0.162, 0.162, 0.136, 0.162, 0.162, 0.136],
      6,
    ],
    [[0, 6, 7, 12, 13], [0.173, 0.173, 0.121, 0.173, 0.121], 4],
    [[7, 8, 13, 14], [0.12, 0.12, 0.12, 0.12], 2],
    [[0, 2, 16, 17, 18, 19], [0.166, 0.196, 0.196, 0.196, 0.166, 0.166], 4],
  ];
  let work = 0,
    full = 0;
  pose(w, 0, 0, false);
  for (let j = 0; j < 5; j++) w.danceStep();
  for (let step = 0; step < 550; step++) {
    w.pose.yaw = step * 0.017;
    w.step(1 / 60);
    pose(w, (step * 1000) / 60, 1 / 60, false);
    cast();
    // Both ends plus the softest edge enclose each full segment.
    // Check after Float32 upload, including a turning guide and open wrists.
    const b = shadowBounds.value,
      axis = shadowAxis.value;
    for (const [i, [ids, radius, segments]] of groups.entries()) {
      const [cx, cy, hx, hy] = regions.value[i].toArray().map(Math.fround);
      for (const [index, id] of ids.entries()) {
        const p = id < 16 ? joints.value[id] : trails.value[id - 16],
          reach = radius[index];
        assert.ok(Math.abs(Math.fround(p.x) - cx) + reach <= hx);
        assert.ok(Math.abs(Math.fround(p.y) - cy) + reach <= hy);
        const u = axis.dot(p),
          v = axis.cross(p);
        assert.ok(
          b.x <= u - reach &&
            b.z >= u + reach &&
            b.y <= v - reach &&
            b.w >= v + reach,
        );
      }
      // Estimate segment distances per fragment on the actual rotated patch.
      for (let y = 0; y < 12; y++)
        for (let x = 0; x < 12; x++) {
          const u = T.MathUtils.lerp(b.x, b.z, (x + 0.5) / 12),
            v = T.MathUtils.lerp(b.y, b.w, (y + 0.5) / 12);
          if (
            Math.abs(axis.x * u - axis.y * v - cx) <= hx &&
            Math.abs(axis.y * u + axis.x * v - cy) <= hy
          )
            work += segments;
          full += segments;
        }
    }
  }
  assert.ok(work / full < 0.55, "shadow work " + work / full);
  require("./.compiled/parts").disposeScene(scene);
});

test("the dancer casts a compact shadow during sprint, jump and dash transitions", () => {
  const { visitorShadow } = require("./.compiled/visitor-shadow.js");
  const sun = new T.Vector3(0.46, 1, 0.3);
  const scene = new T.Scene(),
    rig = explorer(scene);
  const animate = animateVisitor(rig),
    w = new Walker({ ...spawn });
  const shadow = visitorShadow(scene, rig, sun),
    patch = scene.children.at(-1);
  for (let i = 0; i < 260; i++) {
    if (i === 1) {
      w.keys.add("d");
      w.keys.add("rmb");
    }
    if (i === 19) w.jump();
    if (i === 31) w.keys.clear();
    if (i === 40) w.dash();
    if (i === 110) w.danceStep();
    w.step(1 / 60);
    animate(w, (i * 1000) / 60, 1 / 60, i >= 100);
    shadow();
    const contact = patch.material.uniforms.contact.value;
    if (i === 0 || i === 259) assert.ok(contact.x > 0.95 && contact.y > 0.95);
    if (w.altitude > 0.6) assert.equal(contact.lengthSq(), 0);
    const { pads, regions } = patch.material.uniforms;
    const boxFeet = regions.value[2];
    const radius = 0.16; // Outer radius of the pressure gradient in metres.
    for (let j = 0; j < 4; j++) {
      const strength = contact.getComponent(j);
      if (!strength) continue;
      const pad = pads.value[j % 2],
        k = j < 2 ? 0 : 2;
      const x = pad.getComponent(k),
        z = pad.getComponent(k + 1);
      const { shadowAxis, shadowBounds } = patch.material.uniforms;
      const { x: a, y: b } = shadowAxis.value,
        B = shadowBounds.value;
      const u = a * x + b * z,
        v = a * z - b * x;
      assert.ok(
        Math.abs(x - boxFeet.x) + radius <= boxFeet.z &&
          Math.abs(z - boxFeet.y) + radius <= boxFeet.w,
      );
      assert.ok(
        B.x <= u - radius &&
          B.z >= u + radius &&
          B.y <= v - radius &&
          B.w >= v + radius,
      );
    }
    const joints = patch.material.uniforms.joints.value;
    const { shadowAxis, shadowBounds } = patch.material.uniforms;
    const axis = shadowAxis.value,
      box = shadowBounds.value;
    const sphere = patch.geometry.boundingSphere;
    assert.ok(Math.abs(axis.length() - 1) < 1e-7);
    const radii = [
      0.278, 0.289, 0.289, 0.162, 0.162, 0.136, 0.173, 0.121, 0.12, 0.162,
      0.162, 0.136, 0.173, 0.121, 0.12, 0.35,
    ];
    for (const [j, p] of joints.entries()) {
      const u = axis.dot(p),
        v = axis.cross(p),
        r = radii[j];
      assert.ok(
        box.x <= u - r && box.z >= u + r && box.y <= v - r && box.w >= v + r,
      );
      assert.ok(
        Math.hypot(p.x - sphere.center.x, p.y - sphere.center.z) + r <=
          sphere.radius,
      );
    }
    if (i === 0 || i === 259) assert.ok((box.z - box.x) * (box.w - box.y) < 5);
    assert.equal(joints.length, 16);
  }
  assert.equal(w.dance.busy, false);
});
