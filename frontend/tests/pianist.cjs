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

test("two piano hands share the current torso transform while seating, playing and releasing", (t) => {
  const scene = new T.Scene(),
    root = new T.Group();
  scene.add(root);
  const rig = explorer(root);
  const sit = pianist(rig, 1, 1);
  const torso = t.mock.method(rig.torso, "updateMatrix");
  const world = t.mock.method(root, "updateWorldMatrix");
  const frames = [0.28, 0.51, 0.82, 1, 1, 0.67, 0.35];
  for (const seated of frames) {
    root.position.set(0.02 * seated, 0, 0);
    world.mock.resetCalls();
    torso.mock.resetCalls();
    sit.step([], 1 / 60, false, seated);
    assert.equal(torso.mock.callCount(), 1);
    assert.equal(world.mock.callCount(), seated > 0.5 ? 1 : 0);
    const w = T.MathUtils.smoothstep(seated, 0.5, 1);
    assert.ok(rig.pianoPads.every((p) => p.w === w));
    if (seated !== 1) continue;
    for (const { forearm } of rig.limbs) {
      const joint = forearm.matrixWorld.clone();
      forearm.updateWorldMatrix(true, false);
      assert.deepEqual(joint.elements, forearm.matrixWorld.elements);
    }
  }
  sit.leave();
  assert.ok(rig.pianoPads.every((p) => p.w === 0));
  disposeScene(scene);
});

test("only active keyboard poses stream the ten contacts and wrist matrices", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    sit = pianist(rig, 0, 0);
  const { onKeys, pianoPads, pianoPalm, pianoNormal } = rig.fabric.uniforms;
  const check = (enabled) => {
    assert.equal(onKeys.value, enabled);
    for (const u of [pianoPads, pianoPalm, pianoNormal])
      assert.equal(u.needsUpdate, enabled);
    if (!enabled) return;
    for (let i = 0; i < 2; i++)
      assert.deepEqual(
        pianoNormal.value[i],
        new T.Matrix3().getNormalMatrix(pianoPalm.value[i]),
      );
  };
  check(false);
  for (const seated of [0.2, 0.5, 0.52, 0.85, 1, 0.7, 0, 1]) {
    sit.step([], 1 / 60, false, seated);
    check(seated > 0.5);
  }
  sit.step([60], 1 / 60, false);
  check(false);
  sit.step([], 1 / 60, true);
  check(true);
  sit.leave();
  check(false);
  disposeScene(scene);
});

test("the cuff follows a partial wrist roll with the top sewn to the sleeve", () => {
  const scene = new T.Scene(),
    rig = explorer(scene);
  for (const { forearm, s } of rig.limbs) {
    const { position, tailoring } = forearm.children[0].geometry.attributes;
    let fixed = 0,
      moving = 0;
    for (let i = 0; i < position.count; i++) {
      if (tailoring.getZ(i) !== 6) continue;
      assert.equal(tailoring.getX(i), s);
      assert.equal(tailoring.getY(i), 0);
      const weight = tailoring.getW(i);
      if (position.getY(i) > -0.308) {
        assert.equal(weight, 0);
        fixed++;
      } else {
        assert.ok(weight >= 18 && weight <= 30);
        moving++;
      }
    }
    assert.equal(fixed, 20);
    assert.equal(moving, 10);
  }
  disposeScene(scene);
});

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

test("key uploads cover pending notes while culled and shrink after the next draw", () => {
  const scene = new T.Scene(),
    { root, play } = grandPiano(scene, 0, 0);
  const keys = root.getObjectByName("Concert keys");
  const attrs = [keys.instanceMatrix, keys.instanceColor];
  const check = (lo, hi, split = false) => {
    assert.deepEqual(keys.instanceColor.updateRanges, [
      { start: (lo - 21) * 3, count: (hi - lo + 1) * 3 },
    ]);
    const start = (lo - 21) * 16 + 5;
    assert.deepEqual(
      keys.instanceMatrix.updateRanges,
      split
        ? [
            { start, count: 6 },
            { start: (hi - 21) * 16 + 5, count: 6 },
          ]
        : [{ start, count: (hi - lo) * 16 + 6 }],
    );
  };
  play([60], 1, true);
  check(60, 60);
  play([60, 67], 1, true);
  check(60, 67);
  play([48, 60, 67], 1, true);
  check(48, 67);
  for (const a of attrs) a.clearUpdateRanges();
  play([48, 60], 1, true);
  check(67, 67);
  for (const a of attrs) a.clearUpdateRanges();
  play([48, 60], 1, true);
  for (const a of attrs) assert.equal(a.updateRanges.length, 0);
  play([], 1, true);
  check(48, 60, true);
  disposeScene(scene);
});

test("split hinge uploads reproduce complete transforms across all 88 keys, even after skipping a draw", () => {
  const { topY, hingeZ, keyAngle } = require("./.compiled/keyboard");
  const scene = new T.Scene(),
    { root, play } = grandPiano(scene, 0, 0);
  const keys = root.getObjectByName("Concert keys");
  const a = keys.instanceMatrix,
    gpu = a.array.slice(),
    expected = new T.Object3D();
  function draw() {
    assert.ok(a.updateRanges.length <= 2);
    for (const { start, count } of a.updateRanges)
      gpu.set(a.array.subarray(start, start + count), start);
    assert.deepEqual(gpu, a.array);
    a.clearUpdateRanges();
    keys.instanceColor.clearUpdateRanges();
  }
  play([21, 108], 1, true);
  assert.deepEqual(a.updateRanges, [
    { start: 5, count: 6 },
    { start: 87 * 16 + 5, count: 6 },
  ]);
  play([21, 60, 108], 1, true);
  assert.deepEqual(a.updateRanges, [{ start: 5, count: 87 * 16 + 6 }]);
  draw();
  const depth = new Float32Array(88);
  for (let i = 0; i < 88; i++) {
    depth.fill(0);
    depth[i] = 0.75;
    depth[87 - i] = 0.25;
    play([], 1 / 60, false, { seconds: 1, depth });
    draw();
    for (let j = 0; j < 88; j++) {
      const n = j + 21,
        dark = sharp(n);
      expected.position.set(keyX(n), topY(dark), hingeZ);
      expected.rotation.x = keyAngle(dark, depth[j]);
      expected.scale.set(
        dark ? 0.013 : 0.0226,
        dark ? 0.019 : 0.029,
        dark ? 0.097 : 0.176,
      );
      expected.updateMatrix();
      for (let k = 0; k < 16; k++)
        assert.ok(
          Math.abs(gpu[j * 16 + k] - expected.matrix.elements[k]) < 1e-7,
        );
    }
  }
  disposeScene(scene);
});

test("both faces of the lid illuminate the same pitch classes without re-uploading held notes", () => {
  const scene = new T.Scene(),
    { root, play } = grandPiano(scene, 0, 0);
  root.updateMatrixWorld(true);
  const lamp = root.children.find((o) => o.material.isMeshBasicMaterial),
    { color, position } = lamp.geometry.attributes;
  const idle = color.array.slice(),
    ray = new T.Raycaster();
  for (let midi = 60; midi < 72; midi++) {
    play([midi], 1 / 60, false);
    const range = color.updateRanges[0];
    assert.equal(range.count * color.array.BYTES_PER_ELEMENT, 576);
    const slot = (midi * 7) % 12;
    for (let j = 0; j < 96; j++)
      assert.equal(
        color.getY(range.start / 3 + j) > 0.9,
        Math.floor(j / 8) === slot,
      );
    for (let face = 0; face < 2; face++) {
      const start = range.start / 3 + slot * 8 + face * 4;
      const at = new T.Vector3();
      for (let i = 0; i < 3; i++)
        at.add(new T.Vector3().fromBufferAttribute(position, start + i));
      at.divideScalar(3).applyMatrix4(lamp.matrixWorld);
      const normal = new T.Vector3(
        Math.sin(0.659),
        Math.cos(0.659),
        0,
      ).multiplyScalar(face ? 1 : -1);
      ray.set(at.clone().addScaledVector(normal, 0.014), normal.negate());
      ray.far = 0.02;
      const [hit] = ray.intersectObject(root, true);
      assert.ok(
        hit && hit.object === lamp && Math.abs(hit.distance - 0.014) < 1e-5,
      );
    }
    const current = color.version;
    play([midi, midi - 12], 1 / 60, false);
    assert.equal(color.version, current);
  }
  play([60, 64, 67], 1 / 60, false);
  let lit = 0;
  for (let j = 0; j < 96; j++)
    if (color.getY(color.updateRanges[0].start / 3 + j) > 0.9) lit++;
  assert.equal(lit, 24);
  play([60], 1 / 60, true);
  assert.deepEqual(color.array, idle);
  const settled = color.version;
  play([], 0, true);
  assert.equal(color.version, settled);
  disposeScene(scene);
});

test("pedal contact shades the planted heel independently of the moving toe and sun", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    sit = pianist(rig, 0, 0);
  const cast = require("./.compiled/visitor-shadow").visitorShadow(
    scene,
    rig,
    new T.Vector3(-16, 24, -9),
  );
  const patch = scene.children.at(-1),
    { contact, pads } = patch.material.uniforms;
  let previous = 0;
  for (let i = 0; i <= 20; i++) {
    sit.step([], 1 / 60, false, 1, {
      pedal: i / 20,
      bar: -1,
      left: {},
      right: {},
    });
    cast();
    const { x, y, z, w } = contact.value;
    assert.ok(x > 0.99 && y > 0.99 && w > 0.99);
    assert.ok(z > previous && z < 0.5);
    previous = z;
    const heel = rig.limbs[0].boot.localToWorld(
      new T.Vector3(0, -0.105, -0.099),
    );
    assert.ok(Math.abs(pads.value[0].x + patch.position.x - heel.x) < 1e-6);
    assert.ok(Math.abs(pads.value[0].y + patch.position.z - heel.z) < 1e-6);
    assert.ok(Math.abs(heel.z + 0.792) < 0.0005);
  }
  sit.leave();
  disposeScene(scene);
});

test("the right heel stays planted as the toe follows the moving damper pedal without another draw", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    sit = pianist(rig, 0, 0);
  const { root, play } = grandPiano(scene, 0, 0);
  const panel = root.children.find(
    (o) => o.material.isMeshStandardMaterial && !o.isInstancedMesh,
  );
  const { position, normal } = panel.geometry.attributes;
  const before = position.array.slice(),
    original = normal.array.slice();
  const ray = new T.Raycaster(),
    point = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  const right = rig.limbs[0].boot,
    left = rig.limbs[1].boot;
  for (let i = 0; i <= 40; i++) {
    const pedal = i / 40;
    play([], 1 / 60, false, { pedal, ringing: 0 });
    sit.step([], 1 / 60, false, 1, { pedal, bar: -1, left: {}, right: {} });
    scene.updateMatrixWorld(true);
    assert.ok(new T.Box3().setFromObject(left, true).max.z < -0.59);
    assert.ok(
      Math.abs(new T.Box3().setFromObject(right, true).min.y - deck - 0.009) <
        0.0005,
    );
    // Probe the actual moving pad and the underside of the boot, independent
    // of the knee solver. The rear edge of the pad bears the load.
    const start = position.updateRanges[0]?.start / 3;
    if (!i) continue;
    assert.equal(position.updateRanges[0].count, 216);
    for (let j = start; j < start + 72; j++)
      assert.ok(
        panel.geometry.boundingSphere.containsPoint(
          point.fromBufferAttribute(position, j),
        ),
      );
    assert.equal(normal.updateRanges[0].count, 144);
    let rear = 0;
    for (let j = start + 24; j < start + 48; j++)
      rear = Math.min(rear, position.getZ(j));
    let gap = Infinity;
    for (let k = 0; k < 6; k++) {
      const x = -0.08 + k * 0.006;
      ray.set(point.set(x, deck + 0.25, rear + 0.00001), up.clone().negate());
      const pad = ray.intersectObject(panel)[0];
      ray.set(point.set(x, deck - 0.01, rear + 0.00001), up);
      const sole = ray.intersectObject(right)[0];
      if (pad && sole) gap = Math.min(gap, sole.point.y - pad.point.y);
    }
    assert.ok(Math.abs(gap) < 0.0005, "toe gap " + gap);
  }
  const version = position.version;
  play([], 1 / 60, false, { pedal: 1, ringing: 0 });
  assert.equal(position.version, version);
  play([], 1 / 60, true, { pedal: 1, ringing: 0 });
  assert.deepEqual(position.array, before);
  assert.deepEqual(normal.array, original);
  sit.leave();
  disposeScene(scene);
});

test("the sit and stand transitions keep the current eyelid frame", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    sit = pianist(rig, 0, 0);
  for (const [blend, lid] of [
    [0.03, 4],
    [0.38, 2],
    [0.6, 0],
    [1, 1],
    [0.5, 0],
  ]) {
    rig.gaze.z = lid;
    sit.step([], 1 / 60, false, blend);
    assert.equal(rig.gaze.z, lid);
  }
  sit.leave();
  disposeScene(scene);
});

test("the fingers stay with the wrists throughout seating and standing up at the keyboard", () => {
  const scene = new T.Scene(),
    rig = explorer(scene),
    w = new Walker({ ...spawn });
  const animate = animateVisitor(rig),
    sit = pianist(rig, 5, 13);
  const handFrame = new T.Matrix4(),
    wrist = new T.Vector3(),
    tip = new T.Vector3();
  let samples = 0;
  for (let i = 0; i <= 120; i++) {
    animate(w, (i * 1000) / 60, 1 / 60, false);
    rig.body.position.set(5, deck, 13 + seatZ);
    rig.body.rotation.set(0, 0, 0);
    const seated = 1 - Math.abs(i - 60) / 60;
    sit.step([], 1 / 60, false, seated);
    scene.updateMatrixWorld(true);
    for (let j = 0; j < 2; j++) {
      const arm = rig.limbs[j].forearm;
      wrist.set(0, -0.31, 0).applyMatrix4(arm.matrixWorld);
      handFrame.multiplyMatrices(
        arm.matrixWorld,
        rig.fabric.uniforms.pianoPalm.value[j],
      );
      for (let d = 0; d < 5; d++) {
        const pad = rig.pianoPads[5 * j + d];
        if (seated <= 0.5) assert.equal(pad.w, 0);
        if (!pad.w) continue;
        const reach = tip
          .set(pad.x, pad.y, pad.z)
          .applyMatrix4(handFrame)
          .distanceTo(wrist);
        assert.ok(
          reach > 0.06 && reach < 0.154,
          "stretched grip " + reach + " at " + seated,
        );
        samples++;
      }
    }
  }
  assert.ok(samples > 500);
  sit.leave();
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
