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
  assert.ok(total <= 380000, "outfit bytes " + total);
  const visible = [];
  scene.traverse((o) => {
    if (o.material === rig.fabric) visible.push(o);
  });
  assert.equal(visible.length, 1);
  assert.equal(visible[0], batch);
  assert.ok(rig.blade.parent && rig.face.parent);
  let first = 0,
    cursor = 0;
  for (const [j, { g: source }] of pieces.entries()) {
    for (let k = 0; k < source.index.count; k++)
      assert.equal(g.index.getX(cursor++), source.index.getX(k) + first);
    for (let k = 0; k < source.attributes.position.count; k++) {
      assert.equal(stitch.getX(first + k), j);
      for (let axis = 0; axis < 3; axis++) {
        const raw = source.attributes.position.getComponent(k, axis);
        const decoded = g.attributes.position.getComponent(first + k, axis);
        assert.ok(Math.abs(raw - decoded) <= 0.5 / 32767);
        // Loose side locks use sign(p.x) to choose which side opens.
        if (!axis && tailoring.getZ(first + k) === 1)
          assert.equal(Math.sign(decoded), Math.sign(raw));
        for (const name of ["color", "normal"])
          assert.equal(
            g.attributes[name].getComponent(first + k, axis),
            source.attributes[name].getComponent(k, axis),
          );
      }
      for (let flag = 0; flag < 4; flag++)
        assert.equal(
          tailoring.getComponent(first + k, flag),
          source.attributes.tailoring?.getComponent(k, flag) ?? 0,
        );
    }
    first += source.attributes.position.count;
  }
  assert.equal(cursor, g.index.count);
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
      w.sword.press();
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
  assert.ok(box.max.y > 1.88 && box.max.y < 1.96);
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
      max = 0,
      peak = 0;
    const hand = rig.limbs[1].forearm;
    for (let i = 1; i <= hz * 18; i++) {
      w.step(1 / hz);
      pose(w, (i * 1000) / hz, 1 / hz, false);
      const x = rig.torso.position.x;
      min = Math.min(min, x);
      max = Math.max(max, x);
      peak = Math.max(peak, hand.localToWorld(joint.set(0, -0.375, 0.003)).y);
      rig.limbs.forEach(({ boot }, k) => {
        assert.ok(boot.getWorldPosition(joint).distanceTo(start[k]) < 0.0015);
        if (i % 6 === 0) {
          const contact = sole(boot);
          assert.ok(contact >= 0 && contact < 0.011);
        }
      });
    }
    assert.ok(min < -0.034 && max > 0.036 && peak > 0.97);
    assert.deepEqual(w.pose, original);
    assert.equal(w.stride, 0);
    assert.equal(w.locomotionActive, false);
    pose(w, 18000, 0, true);
    assert.equal(rig.torso.position.x, 0);
    assert.equal(hand.rotation.y, 0);
  }
});

test("a held idle gesture freezes with the preview and releases before the first cut", () => {
  const { RestPose } = require("./.compiled/visitor-rest");
  for (const hz of [12, 24, 60, 144]) {
    const idle = new RestPose();
    for (let i = 0; i < hz * 10; i++) idle.step(1 / hz, true, false);
    assert.ok(idle.lift > 0.99);
    const before = { ...idle };
    idle.step(0, true, false);
    assert.deepEqual({ ...idle }, before);
    idle.step(1 / hz, false, false);
    assert.ok(idle.lift > 0 && idle.lift < before.lift);
    const partial = idle.lift;
    idle.step(1 / hz, true, false);
    assert.ok(idle.lift > partial && idle.lift <= before.lift);
    for (let i = 0; i < Math.ceil(0.2 * hz); i++)
      idle.step(1 / hz, false, false);
    assert.deepEqual(idle, new RestPose());
  }
});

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
  assert.deepEqual([...flags].sort(), [0, 1, 2, 3, 4, 5]);
  assert.equal(rig.face.geometry.getAttribute("tailoring"), undefined);
  assert.equal(rig.fabric.uniforms.bend.value, rig.bend);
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
    assert.deepEqual(types, new Set(["weave", "hair", "panel"]));
    let pinned = 0,
      shortHair = 0;
    for (let k = 0; k < position.count; k++) {
      if (tailoring.getZ(k) !== 1) continue;
      shortHair++;
      if (position.getY(k) >= 0.15 || !tailoring.getY(k)) pinned++;
    }
    assert.ok(pinned > shortHair / 2 && pinned < shortHair);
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
    action: "dance",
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
  assert.equal(draws, 4);
  assert.ok(triangles >= 18748);
  assert.ok(bytes < 390000);
  assert.equal(fabric.uniforms.outfitView.value.length, 16);
  stand.dispose();
});

test("zoom trims only offscreen rigid joints and restores the entire dance on zoom out", () => {
  const { ModelStand } = require("./.compiled/model-stand");
  const mode = {
    action: "dance",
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
    assert.ok(fold < 0.18 && opening > 1.66);
    assert.deepEqual(w.pose, start);
    assert.equal(w.sword.carry, "back");
  }
  require("./.compiled/parts").disposeScene(scene);
});
test("a plaza dance yields to movement, petting, attacks and reduced motion", () => {
  const rig = explorer(new T.Scene());
  const m = new (require("./.compiled/companion-moments").CompanionMoments)();
  const pose = animateVisitor(rig, m);
  m.enabled = true;
  for (const stop of ["walk", "attack", "reduce", "pet", "teleport"]) {
    const w = new Walker({ ...spawn, heading: 0, x: 0, z: 10 });
    m.welcome = 0;
    for (let i = 0; i <= 505; i++) pose(w, i * 50, 0.05, false);
    assert.ok(m.waltz.pivot > 0.98 && m.reading === 0 && m.clouds === 0);
    if (stop === "walk") w.stick.z = -1;
    if (stop === "attack") w.sword.press();
    if (stop === "teleport") w.pose = { ...w.pose, x: 2 };
    if (stop === "pet") m.welcome = 1;
    for (let i = 1; i <= 12; i++) {
      w.step(1 / 60);
      pose(w, 25250 + (i * 1000) / 60, 1 / 60, stop === "reduce");
      if (stop === "reduce" || stop === "teleport")
        assert.equal(m.waltz.weight, 0);
    }
    assert.equal(m.waltz.spin, 0);
    assert.equal(m.waltz.weight, 0);
    if (stop === "walk") assert.ok(w.speed > 0);
    if (stop === "attack") assert.ok(w.sword.busy);
    if (stop === "pet") assert.ok(m.pet > 0.99);
  }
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
  assert.equal(stand.walker.sword.carry, "back");
  stand.dispose();
});

test("the sword dance stays in the preview at every heading, parks on pause and plays all five figures", () => {
  const { ModelStand } = require("./.compiled/model-stand");
  const { tip } = require("./.compiled/sword");
  const mode = {
    action: "dance",
    near: false,
    paused: false,
    expression: "calm",
  };
  const stand = new ModelStand(mode),
    camera = new T.PerspectiveCamera(),
    point = new T.Vector3();
  const moves = [];
  for (let i = 0; i < 285; i++) {
    for (const [width, height, x, y, w, h] of [
      [1360, 820, 435, 65, 667, 607],
      [390, 844, 20, 84, 350, 570],
      [568, 320, 170, 6, 301, 243],
    ]) {
      for (let j = 0; j < 12; j++) {
        stand.turn(Math.PI / 6);
        stand.place(
          camera,
          { x, y, width: w, height: h },
          width,
          height,
          !j && width === 1360 ? 1 / 60 : 0,
        );
        const m = stand.walker.sword.move;
        if (m && moves.at(-1) !== m) moves.push(m);
        stand.rig.blade.localToWorld(point.set(0, 0, tip)).project(camera);
        const px = ((1 + point.x) * width) / 2,
          py = ((1 - point.y) * height) / 2;
        assert.ok(
          px > x && px < x + w && py > y && py < y + h,
          JSON.stringify({ i, j, width, px, py }),
        );
      }
    }
  }
  assert.deepEqual(moves, [1, 2, 3, 4, 5, 1]);
  assert.ok(stand.time > 4.6, "looping must not rewind the breathing clock");
  const value = stand.walker.sword.phase;
  stand.apply({ ...mode, paused: true });
  stand.place(camera, { x: 0, y: 0, width: 390, height: 600 }, 390, 600, 0.1);
  assert.equal(stand.walker.sword.phase, value);
  stand.apply({ ...mode, action: "idle" });
  assert.equal(stand.walker.sword.carry, "back");
  stand.dispose();
});

test("a cut decelerates into guard, including a late link and the fifth-to-first return", () => {
  const { tip } = require("./.compiled/sword");
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig);
  for (const hz of [30, 60, 120, 144]) {
    for (const presses of [1, 6]) {
      const w = new Walker({ ...spawn }),
        s = w.sword;
      for (let i = 0; i < presses; i++) s.press();
      let cut = 0,
        catchSpeed = 0,
        loop = 0,
        last;
      for (let i = 0; i < 3.4 * hz; i++) {
        w.step(1 / hz);
        animate(w, (i * 1000) / hz, 1 / hz, false);
        const point = rig.blade.localToWorld(new T.Vector3(0, 0, tip));
        if (last && s.figure === 1) {
          const speed = last.distanceTo(point) * hz;
          if (!s.move || s.phase > 0.75)
            catchSpeed = Math.max(speed, catchSpeed);
          else if (s.phase < 0.24 && s.previous === 5)
            loop = Math.max(loop, speed);
          else cut = Math.max(cut, speed);
        }
        if (
          presses === 1 &&
          s.carry === "ready" &&
          s.figure &&
          s.strength < 0.38
        ) {
          s.press();
          animate(w, (i * 1000) / hz, 0, false);
          assert.ok(
            rig.blade.localToWorld(new T.Vector3(0, 0, tip)).distanceTo(point) <
              1e-5,
          );
        }
        last = point;
      }
      assert.ok(
        catchSpeed > 0 && catchSpeed < cut * 0.8,
        JSON.stringify({ hz, presses, cut, catchSpeed }),
      );
      if (presses === 6) assert.ok(loop > 0 && loop < cut * 0.9);
    }
  }
});

test("the fourth linked cut pivots once from rest, never rotates navigation, and can be interrupted", () => {
  for (const hz of [12, 30, 60, 144])
    for (const mode of ["rest", "dash", "reduced", "run"]) {
      const rig = explorer(new T.Scene()),
        animate = animateVisitor(rig);
      const w = new Walker({ ...spawn, z: 12, x: 0, heading: 0, yaw: 0 });
      if (mode === "run") w.stick.z = 0.5;
      for (let j = 0; j < 5; j++) w.sword.press();
      let rotation = 0,
        previous = 0,
        peak = 0,
        lift = 0,
        flare = 0,
        cancel = false;
      for (let i = 0; i < 4.5 * hz; i++) {
        w.step(1 / hz);
        const pose = { ...w.pose };
        animate(w, (i * 1000) / hz, 1 / hz, mode === "reduced");
        assert.deepEqual(w.pose, pose);
        const angle = rig.body.rotation.y - w.pose.heading;
        const delta = angle - previous;
        previous = angle;
        rotation += Math.atan2(Math.sin(delta), Math.cos(delta));
        peak = Math.max(rotation, peak);
        if (w.sword.move === 4) {
          lift = Math.max(lift, sole(rig.limbs[1].boot));
          flare = Math.max(flare, rig.flow.y);
          if (mode === "dash" && w.sword.phase > 0.35) {
            cancel = w.dash();
          }
        }
      }
      if (mode === "rest")
        assert.ok(
          Math.abs(rotation - 2 * Math.PI) < 1e-6 && lift > 0.12 && flare > 0.3,
          JSON.stringify({ hz, rotation, lift, flare }),
        );
      if (mode === "dash") assert.ok(cancel && peak > 1);
      if (mode === "run" || mode === "reduced") assert.equal(peak, 0);
      assert.equal(w.sword.carry, "back");
      assert.ok(Math.abs(rig.body.rotation.y - w.pose.heading) < 0.0001);
    }
});

test("a moving fourth cut crosses the running line without a root turn or a snap on stopping", () => {
  const { tip } = require("./.compiled/sword.js");
  for (const hz of [30, 60, 144]) {
    for (const mode of ["run", "stop", "reduced"]) {
      const rig = explorer(new T.Scene()),
        animate = animateVisitor(rig);
      const w = new Walker({ ...spawn, x: 53, z: 44, heading: 0, yaw: 0 });
      if (mode !== "reduced") w.stick.z = 0.63;
      for (let j = 0; j < 5; j++) w.sword.press();
      let farSide = -Infinity,
        previous,
        stopped = false;
      const axis = new T.Vector3(0, 1, 0);
      for (let i = 0; i < 2 * hz; i++) {
        w.step(1 / hz);
        animate(w, (i * 1000) / hz, 1 / hz, mode === "reduced");
        if (w.sword.move !== 4) continue;
        if (mode === "stop" && w.sword.phase > 0.26) {
          stopped = true;
          w.stick.z = 0;
        }
        assert.equal(rig.body.rotation.y, w.pose.heading);
        const p = rig.blade
          .localToWorld(new T.Vector3(0, 0, tip))
          .sub(rig.body.position)
          .applyAxisAngle(axis, -w.pose.heading);
        if (previous)
          assert.ok(
            previous.distanceTo(p) * hz < 26,
            "blade jumped during recovery",
          );
        if (p.z > 1.2) farSide = Math.max(farSide, p.x);
        previous = p;
      }
      assert.equal(stopped, mode === "stop");
      assert.ok(farSide > 0.35, JSON.stringify({ hz, mode, farSide }));
    }
  }
});

test("the dancer draws from her back, grips five distinct cuts and resheathes", () => {
  const { tip } = require("./.compiled/sword.js");
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig);
  const w = new Walker({ ...spawn }),
    s = w.sword;
  animate(w, 0, 0, false);
  const home = rig.blade.position.clone();
  assert.ok(home.z < -0.18 && home.y > 1.2);
  const path = new Map();
  for (let i = 0; i < 5; i++) s.press();
  for (let i = 1; i <= 480; i++) {
    w.step(1 / 120);
    animate(w, i / 120, 1 / 120, false);
    if (s.drawn > 0.4) {
      const hand = rig.limbs[0].forearm.localToWorld(
        new T.Vector3(0, -0.375, 0.003),
      );
      assert.ok(
        hand.distanceTo(rig.blade.getWorldPosition(new T.Vector3())) < 1e-5,
      );
      const end = rig.blade.localToWorld(new T.Vector3(0, 0, tip));
      assert.ok(end.y > -0.078, [i, s.move, end.y]);
      if (s.move && s.phase > 0.47 && !path.has(s.move)) path.set(s.move, end);
    }
  }
  assert.equal(path.size, 5);
  for (const [a, x] of path)
    for (const [b, y] of path)
      if (a !== b) assert.ok(x.distanceTo(y) > 0.07, [a, b, x.distanceTo(y)]);
  assert.equal(s.carry, "back");
  assert.ok(home.distanceTo(rig.blade.position) < 0.05);
});

test("the fourth cut stays grounded without a prop and the bow links into the next phrase", () => {
  for (const reduce of [false, true]) {
    const rig = explorer(new T.Scene()),
      animate = animateVisitor(rig);
    const w = new Walker({ ...spawn, heading: 0 }),
      s = w.sword;
    for (let j = 0; j < 5; j++) s.press();
    const sample = (dt) => {
      w.step(dt);
      animate(w, 0, dt, reduce);
    };
    let spun = 0,
      saluted = false;
    for (let i = 0; i < 480; i++) {
      sample(1 / 120);
      assert.equal(rig.body.getObjectByName("Sword water seat"), undefined);
      if (s.move === 4 && s.phase > 0.2 && s.phase < 0.59 && !reduce) {
        spun++;
        const support = rig.limbs[0].boot;
        assert.ok(Math.abs(sole(support)) < 0.012);
        const toe = support.localToWorld(new T.Vector3(0, -0.105, 0.213));
        assert.ok(Math.hypot(toe.x - w.pose.x, toe.z - w.pose.z) < 0.015);
      }
      if (s.bow > 0.998) {
        saluted = true;
        if (reduce) {
          assert.ok(Math.abs(rig.torso.rotation.x) < 0.09);
        } else {
          assert.ok(rig.torso.rotation.x > 0.4 && rig.gaze.z > 0.98);
          assert.equal(s.holdingPose, false);
        }
        const wrist = rig.blade.getWorldPosition(new T.Vector3());
        const head = rig.head.getWorldPosition(new T.Vector3());
        s.press();
        sample(0);
        assert.ok(
          rig.blade.getWorldPosition(new T.Vector3()).distanceTo(wrist) < 1e-5,
        );
        assert.ok(
          rig.head.getWorldPosition(new T.Vector3()).distanceTo(head) < 1e-5,
        );
        for (let j = 0; j < 22; j++) sample(1 / 120);
        assert.equal(s.move, 1);
        assert.equal(s.bow, 0);
        s.press();
        for (let j = 0; j < 26; j++) {
          sample(1 / 120);
          assert.equal(s.bow, 0);
        }
        assert.equal(s.move, 2);
        break;
      }
    }
    assert.equal(saluted, true);
    assert.equal(spun > 12, !reduce);
  }
});

test("the support ankle stays in place as the hips drive forward into the third stroke", () => {
  const rig = explorer(new T.Scene()),
    animate = animateVisitor(rig);
  const w = new Walker({ ...spawn, heading: 0 });
  for (let i = 0; i < 3; i++) w.sword.press();
  const toe = [],
    hips = [];
  for (let i = 0; i < 180; i++) {
    w.step(1 / 120);
    animate(w, (i * 1000) / 120, 1 / 120, false);
    if (w.sword.move === 3 && w.sword.phase < 0.72) {
      toe.push(rig.limbs[1].boot.getWorldPosition(new T.Vector3()).z);
      hips.push(rig.torso.position.z);
    }
  }
  assert.ok(Math.max(...hips) - Math.min(...hips) > 0.115);
  assert.ok(Math.max(...toe) - Math.min(...toe) < 0.018);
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
        sloped = true;
        break;
      }
    }
    assert.ok(sloped);
    at(x, z);
    assert.equal(at(x, z), 1);
  }
});

test("the sword casts from its own hilt and the light trail clears during sprint, jump and dash transitions", () => {
  const { visitorShadow } = require("./.compiled/visitor-shadow.js");
  const { swordTrail } = require("./.compiled/sword-trail.js");
  const { tip } = require("./.compiled/sword.js");
  const sun = new T.Vector3(0.46, 1, 0.3);
  const scene = new T.Scene(),
    rig = explorer(scene);
  const animate = animateVisitor(rig),
    w = new Walker({ ...spawn });
  const shadow = visitorShadow(scene, rig, sun),
    patch = scene.children.at(-1);
  const trail = swordTrail(scene, rig.blade),
    ribbon = scene.children.at(-1);
  const buffers = ribbon.geometry.attributes;
  const vertices = buffers.position.array;
  let lit = 0;
  for (let i = 0; i < 260; i++) {
    if (i === 1) {
      w.keys.add("d");
      w.keys.add("rmb");
      w.sword.press();
      w.sword.press();
    }
    if (i === 19) w.jump();
    if (i === 31) w.keys.clear();
    if (i === 40) w.dash();
    if (i === 110) w.sword.press();
    w.step(1 / 60);
    animate(w, (i * 1000) / 60, 1 / 60, i >= 100);
    shadow();
    trail(w, 1 / 60, i >= 100);
    const contact = patch.material.uniforms.contact.value;
    if (i === 0 || i === 259) assert.ok(contact.x > 0.95 && contact.y > 0.95);
    if (w.altitude > 0.6) assert.equal(contact.lengthSq(), 0);
    const joints = patch.material.uniforms.joints.value;
    const { shadowAxis, shadowBounds } = patch.material.uniforms;
    const axis = shadowAxis.value,
      box = shadowBounds.value;
    const sphere = patch.geometry.boundingSphere;
    assert.ok(Math.abs(axis.length() - 1) < 1e-7);
    const radii = [
      0.368, 0.368, 0.335, 0.172, 0.172, 0.14, 0.185, 0.32, 0.32, 0.172, 0.172,
      0.14, 0.185, 0.32, 0.32, 0.35, 0.081, 0.081,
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
    for (const [j, d] of [
      [16, -0.16],
      [17, tip],
    ]) {
      const point = rig.blade
        .localToWorld(new T.Vector3(0, 0, d))
        .sub(patch.position);
      point.addScaledVector(sun, -point.y / sun.y);
      assert.ok(joints[j].distanceTo(new T.Vector2(point.x, point.z)) < 1e-5);
      if (d > 0)
        assert.ok(rig.blade.localToWorld(new T.Vector3(0, 0, d)).y > -0.078);
    }
    assert.equal(vertices, buffers.position.array);
    if (ribbon.visible) lit++;
    if (i >= 40) assert.equal(ribbon.visible, false);
  }
  assert.ok(lit > 1);
  assert.equal(w.sword.carry, "back");
});
