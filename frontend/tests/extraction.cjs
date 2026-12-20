const assert = require("node:assert/strict");
const test = require("node:test");
const { Vector3 } = require("three");
const { Extraction, poseAt, duration } = require("./.compiled/extraction.js");
const { armLength, armSolver } = require("./.compiled/arm.js");

test("a shared casting retains each placement's finish across mirrored links and repeated welds", () => {
  const T = require("three");
  const { alloy } = require("./.compiled/metalwork");
  const { part, group, disposeScene } = require("./.compiled/parts");
  const { m, weld } = alloy();
  const tooth = new T.BoxGeometry(0.04, 0.03, 0.02);
  const lip = new T.PlaneGeometry(0.05, 0.03);
  const scene = new T.Scene();
  const placements = [
    [tooth, m.copper, 0xe09a55, 0.88, 0.23],
    [lip, m.lamp, 0xffe6a5, 0, 0],
    [tooth, m.carbon, 0x394251, 0.81, 0.37],
  ];
  for (const [mask, strength] of [
    ["plain", 0],
    ["pinion", 2 / 3],
    ["housing", 1 / 3],
    ["loader", 1],
  ]) {
    const body = group(scene);
    for (const [i, [tool, paint]] of placements.entries()) {
      const mount = group(body, i);
      if (i === 2) mount.scale.x = -1;
      part(mount, tool, paint, 0, 0, 0);
    }
    weld(body, mask);
    assert.equal(body.children.length, 1);
    const { position, color, finish } = body.children[0].geometry.attributes;
    const rgb = new T.Uint16BufferAttribute(position.count * 3, 3, true);
    const coat = new T.Uint8BufferAttribute(position.count * 3, 3, true);
    let offset = 0;
    for (const [tool, , hex, metal, rough] of placements) {
      const c = new T.Color(hex);
      for (let j = 0; j < tool.attributes.position.count; j++) {
        rgb.setXYZ(offset, c.r, c.g, c.b);
        coat.setXYZ(offset, metal, rough, strength);
        offset++;
      }
      assert.equal(tool.attributes.color, undefined);
      assert.equal(tool.attributes.finish, undefined);
    }
    assert.equal(position.count, offset);
    assert.ok(color.normalized && finish.normalized);
    assert.deepEqual(color.array, rgb.array);
    assert.deepEqual(finish.array, coat.array);
    placements.reverse();
  }
  disposeScene(scene);
});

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

test("guard plates clear the posts before indexing and seat only after both shafts stop", () => {
  const { Group, Box3 } = require("three");
  const { indexDrive } = require("./.compiled/index-drive.js");
  const root = new Group(),
    drive = indexDrive(root);
  const [left, right] = drive.sides;
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + " ≠ " + b);
  const yaw = 0.62;
  const initial = drive.set(poseAt(0), yaw);
  const spindle = drive.motor.rotation.y;
  const axis = drive.motor.position.clone().sub(drive.turntable.position);
  const contact = Math.atan2(axis.x, axis.z);
  near(axis.length(), 0.36 + 0.108);
  near(left.gear.position.distanceTo(right.gear.position), 0.18);
  const poses = new Map();
  let maxSpeed = 0,
    prev = initial;
  for (let ms = 0; ms <= duration; ms += 5) {
    const pose = poseAt(ms);
    const angle = drive.set(pose, yaw);
    maxSpeed = Math.max(maxSpeed, Math.abs(angle - prev));
    prev = angle;
    near(angle, drive.turntable.rotation.y);
    near(40 * (angle - initial), -12 * (drive.motor.rotation.y - spindle));
    // Phase at the line of contact stays half a pitch apart on both axes.
    near(left.gear.rotation.z + right.gear.rotation.z, Math.PI / 16);
    near(
      (angle - contact) * 40 +
        (drive.motor.rotation.y - contact - Math.PI) * 12,
      Math.PI,
    );
    near(left.guard.position.x, -right.guard.position.x);
    near(left.guard.position.z, right.guard.position.z);
    if (pose.split > 0) assert.equal(pose.lift, 1);
    if (pose.pivot > 0 && pose.pivot < 1) {
      assert.equal(pose.split, 1);
      assert.equal(pose.tray, pose.card);
      assert.equal(pose.covers, 0);
      assert.ok(right.guard.position.x > 0.19);
    }
    if (pose.covers > 0) assert.equal(pose.pivot, 1);
    if (pose.lift < 1) assert.equal(right.guard.position.x, 0);
    if (ms % 50 === 0) {
      root.updateMatrixWorld(true);
      const matrices = [];
      root.traverse((o) => {
        if (o.isMesh) matrices.push(o.matrixWorld.toArray());
      });
      poses.set(ms, matrices);
    }
  }
  assert.ok(maxSpeed > 0.01 && maxSpeed < 0.025);
  near(prev, -0.58 * yaw);
  const closed = new Box3().setFromObject(right.guard);
  assert.ok(closed.min.x > 0 && closed.max.x < 0.486);
  for (const [ms, expected] of [...poses].reverse()) {
    drive.set(poseAt(ms), yaw);
    root.updateMatrixWorld(true);
    const got = [];
    root.traverse((o) => {
      if (o.isMesh) got.push(o.matrixWorld.toArray());
    });
    assert.deepEqual(got, expected);
  }
  let draws = 0,
    triangles = 0;
  root.traverse((o) => {
    if (o.isMesh) {
      draws++;
      triangles +=
        (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    }
  });
  assert.ok(
    draws <= 7 && triangles <= 6200,
    draws + " draws, " + triangles + " triangles",
  );
  assert.equal(
    left.guard.children[0].geometry,
    right.guard.children[0].geometry,
  );
  assert.equal(left.gear.children[0].geometry, right.gear.children[0].geometry);
});

test("the two exposed drive wheels remain visible through the approach on narrow and wide screens", () => {
  const { Group, PerspectiveCamera, Raycaster } = require("three");
  const { indexDrive } = require("./.compiled/index-drive.js");
  const { ArchiveView } = require("./.compiled/archive-view.js");
  const root = new Group(),
    drive = indexDrive(root);
  for (const direct of [true, false])
    for (const aspect of [390 / 844, 844 / 390, 1366 / 820]) {
      const camera = new PerspectiveCamera(39, aspect, 0.1, 200);
      const view = new ArchiveView();
      for (let t = 1520; t <= 2060; t += 30) {
        const p = poseAt(t);
        root.position.z = p.tray;
        drive.set(
          p,
          view.frame(camera, p.display, 16, true, direct ? p.dolly : 1, p),
        );
        root.updateMatrixWorld(true);
        camera.updateMatrixWorld();
        for (const { gear } of drive.sides) {
          const mid = gear.getWorldPosition(new Vector3());
          const ndc = mid.clone().project(camera);
          assert.ok(
            Math.abs(ndc.x) < 0.94 &&
              Math.abs(ndc.y) < 0.94 &&
              Math.abs(ndc.z) < 1,
            "outside frame at " + t + " with aspect " + aspect,
          );
          const ray = new Raycaster(
            camera.position,
            mid.sub(camera.position).normalize(),
          );
          assert.equal(
            ray.intersectObject(root, true)[0]?.object.parent === gear,
            true,
            "occluded at " + t + " with aspect " + aspect,
          );
        }
      }
    }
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

const { archivePage, pageFlight } = require("./.compiled/archive-page.js");

test("the archive opens on the actual inscription, stays in shot and fits the measured HTML on phones and wide screens", () => {
  for (const [w, h] of [
    [320, 844],
    [390, 844],
    [844, 390],
    [740, 720],
    [1366, 820],
    [2560, 1080],
  ]) {
    const camera = new T.PerspectiveCamera(39, w / h, 0.1, 200);
    const frame = {
      x: 0.5,
      y: 0.5,
      width: w <= 740 ? 0.94 : Math.min(0.89, 1390 / w, (2.24 * h) / w),
      height: w <= 740 ? 0.89 : 0.85,
    };
    const volume = new T.Group(),
      carrier = new T.Group(),
      face = new T.Mesh(new T.PlaneGeometry(1.022, 1.392));
    volume.add(face);
    volume.position.z = 7.54;
    face.position.z = 0.024;
    const flight = pageFlight(face);
    for (const [dx, dy, zoom] of [
      [0, 0, 1],
      [-350, 350, 1],
      [350, -350, 1],
      [-350, 350, 1.46],
    ]) {
      const view = new ArchiveView();
      view.rotate(dx, dy);
      view.lens.change(zoom);
      for (let i = 0; i <= 60; i++) {
        volume.rotation.y = -0.58 * view.frame(camera, 1, 16, true);
        camera.updateMatrixWorld();
        const initial = camera.matrixWorld.clone();
        const { roll } = flight(camera, carrier, frame, i / 60);
        carrier.updateMatrixWorld();
        if (!i) {
          assert.ok(
            initial.elements.every(
              (n, j) => Math.abs(n - camera.matrixWorld.elements[j]) < 1e-8,
            ),
          );
          assert.equal(roll, 0);
        }
        for (const x of [-1, 1])
          for (const y of [-1, 1]) {
            const p = new T.Vector3(x * 0.274, y * 0.371, 0).applyMatrix4(
              carrier.matrixWorld,
            );
            if (!i)
              assert.ok(
                p.distanceTo(
                  face.localToWorld(new T.Vector3(x * 0.511, y * 0.696, 0)),
                ) < 1e-7,
              );
            p.project(camera);
            assert.ok(
              Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1,
              "escaped at " + [w, h, dx, dy, zoom, i],
            );
            if (i === 60) {
              assert.equal(roll, 1);
              assert.ok(Math.abs(p.x - x * frame.width) < 1e-7);
              assert.ok(Math.abs(p.y - y * frame.height) < 1e-7);
            }
          }
      }
    }
  }
});

test("the archive can cancel, reverse or skip even when the reading chunk arrives late", () => {
  const ctx = {
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {},
  };
  const saved = {
    document: global.document,
    innerWidth: global.innerWidth,
    innerHeight: global.innerHeight,
  };
  try {
    global.document = { createElement: () => ({ getContext: () => ctx }) };
    global.innerWidth = 1300;
    global.innerHeight = 800;
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(39, 1300 / 800, 0.1, 200);
    const face = new T.Mesh(),
      view = new ArchiveView();
    const attrs = new Set();
    let measures = 0,
      wakes = 0;
    const node = {
      closest: () => null,
      querySelector: () => null,
      toggleAttribute: (key, on) => (on ? attrs.add(key) : attrs.delete(key)),
      hasAttribute: (key) => attrs.has(key),
      getBoundingClientRect() {
        measures++;
        return {
          x: 0.05 * innerWidth,
          y: 40,
          width: 0.9 * innerWidth,
          height: 720,
        };
      },
    };
    const page = archivePage(scene, face, () => wakes++);
    const render = (reduced = false, ready = true) => {
      view.frame(camera, 1, 16, true);
      page.render(camera, 70, reduced, ready);
    };
    page.open();
    render();
    assert.ok(!page.moving && page.active && face.visible);
    page.close();
    render();
    assert.ok(!page.active);
    const port = page.open();
    port.attach(node);
    render(false, false);
    assert.ok(node.inert && face.visible);
    for (let i = 0; i < 6; i++) render();
    assert.ok(!face.visible && page.moving && node.inert);
    page.close();
    render();
    page.open();
    for (let i = 0; i < 18; i++) render();
    assert.ok(!page.moving && page.ready && !node.inert);
    const baseline = measures,
      signals = wakes;
    port.draw({ turn: 1, angle: 0, read: 0.25 });
    render();
    port.draw({ turn: 1, angle: 0, read: 0.25 });
    assert.equal(wakes, signals + 1);
    assert.equal(measures, baseline);
    global.innerWidth = 640;
    render();
    assert.equal(measures, baseline + 1);
    page.close();
    page.open();
    render();
    assert.ok(!node.inert && page.ready);
    page.close();
    page.skip();
    render();
    assert.ok(!page.active && face.visible);
    page.open().attach(node);
    render(true);
    assert.ok(!node.inert && page.ready && !page.moving);
    page.close();
    render(true);
    assert.ok(!page.active && face.visible);
    page.open().attach(node);
    page.skip();
    render();
    assert.ok(page.ready);
    page.close();
    for (let i = 0; i < 12; i++) render();
    assert.ok(!page.active && !page.moving && face.visible);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete global[k];
      else global[k] = v;
    }
  }
});

test("opening during a change of article completes the retraction before the new print appears", () => {
  const cycle = new Extraction();
  cycle.select(0, true);
  cycle.select(1);
  cycle.tick(0, 3.6);
  cycle.tick(30, 3.6);
  assert.ok(cycle.returning && cycle.index === 0);
  cycle.select(2);
  cycle.tick(50, 3.6);
  cycle.tick(240, 3.6);
  assert.ok(!cycle.returning && cycle.index === 2 && cycle.time < duration);
  cycle.tick(1200, 3.6);
  assert.equal(cycle.time, duration);
  assert.ok(!cycle.playing);
});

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
test("reused probe rows preserve independent banks of lights at their edges", () => {
  const texture = foundryProbe();
  const { data, width } = texture.image;
  const red = (x, y) => data[(y * width + x) * 4];
  const half = T.DataUtils.toHalfFloat;
  // The narrow rim starts before the windows and ends one row earlier.
  for (const [y, cool] of [
    [87, 0],
    [88, 19],
    [93, 19],
    [94, 21.65],
    [179, 21.65],
    [180, 2.65],
    [181, 0],
  ])
    assert.equal(red(303, y), half((y < 128 ? 0.022 : 0.056) + cool * 0.76));
  // Skylight crossbars, strips over the balcony, columns and amber lamps.
  assert.equal(red(319, 195), half(0.2));
  assert.equal(red(319, 197), half(0.2 + 2.6 * 0.76));
  for (const [y, warm] of [
    [60, 0],
    [61, 4.8],
    [114, 5.9],
    [115, 11.5],
    [116, 10.4],
    [117, 4.8],
  ])
    assert.equal(red(8, y), half(0.022 + warm));
  assert.equal(red(169, 161), half(0.056 + 2.9));
  assert.equal(red(169, 162), half(0.056));
  texture.dispose();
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

test("the camera tracks the drawer after alignment and composing a shot never changes the original lens or playback", () => {
  const cycle = new Extraction();
  cycle.select(1, true);
  cycle.select(4);
  cycle.tick(100);
  cycle.tick(175);
  cycle.suspend();
  const saved = cycle.time;
  for (const aspect of [320 / 844, 390 / 844, 1, 16 / 9, 21 / 9]) {
    const camera = new T.PerspectiveCamera(39, aspect, 0.1, 200);
    const view = new ArchiveView();
    view.rotate(48, 13);
    view.lens.change(1.1);
    const pose = poseAt(saved);
    view.frame(camera, pose.display, 0, true, pose.dolly, pose);
    const original = camera.position.clone();
    const shot = view.snapshot(saved);
    shot.frame(camera, pose.display, 0, true, pose.dolly, pose);
    assert.ok(camera.position.equals(original));
    assert.equal(camera.zoom, 1.1);
    shot.reset();
    shot.zoom(1.2);
    shot.rotate(-100, -50);
    let previous = 0;
    for (let ms = 0; ms <= duration; ms += 10) {
      shot.time = ms;
      const p = poseAt(shot.time);
      assert.ok(p.dolly >= previous && p.dolly <= 1);
      if (ms <= 760) assert.equal(p.dolly, 0);
      if (p.covers) assert.equal(p.dolly, 1);
      previous = p.dolly;
      shot.frame(camera, p.display, 16, true, p.dolly, p);
      camera.updateMatrixWorld();
      const center = new T.Vector3(0, 0, p.card).project(camera);
      assert.ok(
        Math.abs(center.x) < 1 &&
          Math.abs(center.y) < 1 &&
          Math.abs(center.z) < 1,
        "card left frame at " + ms + "ms, aspect " + aspect,
      );
    }
    view.frame(camera, pose.display, 0, true, pose.dolly, pose);
    assert.equal(camera.zoom, 1.1);
    assert.ok(camera.position.equals(original));
  }
  cycle.tick(60000);
  assert.equal(cycle.time, saved);
  assert.equal(cycle.index, 1);
  assert.ok(cycle.returning);
  cycle.tick(61000);
  assert.equal(cycle.index, 4);
});

test("telescoping channels keep a minimum overlap, fixed length and paired lateral supports", () => {
  const {
    railEnd,
    channelLength,
    telescopes,
  } = require("./.compiled/telescopes");
  const scene = new T.Scene();
  const extend = telescopes(scene);
  const mesh = scene.children[0];
  assert.equal(mesh.count, 6);
  const matrix = new T.Matrix4();
  for (let ms = 0; ms <= duration; ms += 10) {
    const { tray } = poseAt(ms);
    extend(tray);
    for (let i = 0; i < 6; i++) {
      const level = Math.floor(i / 2);
      const end = railEnd(tray, level);
      if (level)
        assert.ok(
          channelLength - (end - railEnd(tray, level - 1)) >= 0.19 - 1e-6,
        );
      if (level === 2) assert.ok(Math.abs(end - (tray - 0.4)) < 1e-6);
      mesh.getMatrixAt(i, matrix);
      assert.equal(matrix.elements[10], 1);
      assert.ok(
        Math.abs(matrix.elements[12] - (i % 2 ? 0.253 : -0.253)) < 1e-6,
      );
      assert.ok(Math.abs(matrix.elements[14] + channelLength / 2 - end) < 1e-6);
    }
  }
});

test("archive gallery batches share frustum decisions, skip unchanged uploads and restore every transform", () => {
  const { repeatAround, galleryVisibility } = require("./.compiled/bays");
  const model = new T.Group();
  for (const y of [-1, 1]) {
    const box = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
    box.position.set(0, y, 10);
    model.add(box);
  }
  const batches = repeatAround(new T.Scene(), 4, model);
  assert.equal(batches.length, 2);
  const original = batches.map((b) => b.instanceMatrix.array.slice());
  const cull = galleryVisibility(batches);
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  function look(z, at, n) {
    camera.position.z = z;
    camera.lookAt(0, 0, at);
    camera.updateMatrixWorld();
    const frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    cull(frustum);
    const versions = batches.map((b) => b.instanceMatrix.version);
    cull(frustum);
    batches.forEach((b, i) => {
      assert.equal(b.count, n);
      assert.equal(b.instanceMatrix.version, versions[i]);
      if (n === 1)
        assert.equal(Math.sign(b.instanceMatrix.array[0]), Math.sign(at));
    });
  }
  look(0, -10, 1);
  look(0, 10, 1);
  look(40, 50, 0);
  look(40, 0, 4);
  batches.forEach((b, i) =>
    assert.deepEqual(b.instanceMatrix.array, original[i]),
  );
});

test("the suspended crown shares the hose bundles and keeps a bounded triangle count", () => {
  const { suspension } = require("./.compiled/suspension");
  const scene = new T.Scene();
  suspension(scene);
  let triangles = 0,
    sectors = 0;
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    triangles +=
      ((geometry.index?.count ?? geometry.attributes.position.count) *
        (mesh.isInstancedMesh ? mesh.count : 1)) /
      3;
    if (mesh.isInstancedMesh && mesh.count === 10) sectors++;
  });
  assert.ok(sectors > 0);
  assert.ok(triangles > 0 && triangles <= 50000, triangles + " triangles");
});

test("the two rack shoes clear the centre pin before swinging, then close on the same axis in reverse", () => {
  const T = require("three");
  const { bookLocks } = require("./.compiled/book-locks.js");
  const volume = new T.Group(),
    locks = bookLocks(volume);
  const [left, right] = locks.wings;
  const tip = new T.Vector3(),
    mouth = new T.Vector3();
  const motion = (ms) => {
    const p = poseAt(ms);
    locks.set(p.unlock, p.covers);
    volume.updateMatrixWorld(true);
    left.catchPlate.localToWorld(tip.set(0.265, -0.075, 0.108));
    right.catchPlate.localToWorld(mouth.set(0.265, 0.046, 0.108));
    for (const wing of locks.wings) {
      const stroke = wing.upper.position.y;
      assert.ok(Math.abs(stroke + wing.lower.position.y) < 1e-10);
      assert.ok(Math.abs(stroke - 0.105 * wing.pinion.rotation.z) < 1e-10);
      assert.ok(
        Math.abs(wing.pinion.rotation.z - p.unlock * ((5 * 2 * Math.PI) / 16)) <
          1e-10,
      );
      assert.ok(
        Math.abs(wing.hinge.rotation.y - wing.side * 2.43 * p.covers) < 1e-10,
      );
      if (p.covers) assert.equal(p.unlock, 1);
      if (p.unlock) assert.equal(p.card, p.tray);
    }
    if (!p.covers) {
      assert.ok(Math.abs(tip.x) < 1e-8 && Math.abs(mouth.x) < 1e-8);
      assert.ok(Math.abs(tip.z - mouth.z) < 1e-8);
      assert.ok(
        Math.abs(tip.y - mouth.y - (left.upper.position.y * 2 - 0.029)) < 1e-8,
      );
    } else assert.ok(tip.y - mouth.y > 0.37);
    return [...tip.toArray(), ...mouth.toArray()];
  };
  const samples = Array.from({ length: 301 }, (_, i) => motion(i * 10));
  for (let i = 300; i >= 0; i--) assert.deepEqual(motion(i * 10), samples[i]);
  assert.ok(
    samples[183][1] > samples[163][1] && samples[183][1] < samples[206][1],
  );
  assert.ok(samples[279][0] < -0.98);
  const buffers = new Set();
  let draws = 0,
    triangles = 0;
  volume.traverse((o) => {
    if (!o.isMesh) return;
    const a = o.geometry.attributes;
    assert.equal(a.finish.count, a.position.count);
    assert.equal(a.normal.count, a.position.count);
    assert.ok(a.finish.normalized);
    buffers.add(o.geometry);
    triangles += (o.geometry.index?.count ?? a.position.count) / 3;
    draws++;
  });
  assert.ok(draws <= 14 && draws >= 8, draws + " draw calls");
  assert.ok(buffers.size <= 5, buffers.size + " buffers");
  assert.ok(triangles < 24500, triangles + " triangles");
});
test("the spindle rises, the driving pin runs in a real slot, then both panes turn together and reseat", () => {
  const { glassFan } = require("./.compiled/glass-fan.js");
  const root = new T.Group(),
    fan = glassFan(root);
  const { near, far } = fan;
  const ray = new T.Raycaster(),
    down = new Vector3(0, 0, -1);
  const poses = [];
  let draws = 0,
    triangles = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    draws++;
    const g = o.geometry;
    triangles += (g.index?.count ?? g.attributes.position.count) / 3;
    if (o !== near.sheet && o !== far.sheet)
      assert.equal(g.attributes.finish.count, g.attributes.position.count);
  });
  assert.equal(draws, 4);
  assert.ok(triangles < 3800, triangles + " triangles");
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8);
  function at(ms) {
    const p = poseAt(ms);
    fan.set(p);
    root.updateMatrixWorld(true);
    const a = near.pivot,
      b = far.pivot;
    close(a.position.x, b.position.x);
    close(a.position.y, b.position.y);
    close(a.position.z - b.position.z, 0.072);
    assert.ok(a.position.y >= -0.561 && a.position.y <= -0.287 + 1e-8);
    if (p.hoist) assert.equal(p.unlock, 1);
    if (p.takeUp) assert.equal(p.hoist, 1);
    if (p.fan) assert.equal(p.takeUp, 1);
    close(a.rotation.z, 0.23 * p.fan);
    close(b.rotation.z - a.rotation.z, 0.23 * p.takeUp);
    if (ms >= 2250 && ms <= 2440) {
      // Probe the two edges of the shaft and the glass on either side.
      for (const r of [1.383, 1.391, 1.4, 1.409, 1.417]) {
        const top = b.localToWorld(
          new Vector3(r * Math.cos(0.85), r * Math.sin(0.85), 0.18),
        );
        ray.set(top, down);
        const glass = ray.intersectObject(near.sheet, false).length > 0;
        assert.equal(
          glass,
          Math.abs(r - 1.4) > 0.012,
          "slot at " + ms + "ms, radius " + r,
        );
      }
    }
    return [...a.matrix.elements, ...b.matrix.elements];
  }
  for (let t = 0; t <= duration; t += 5) poses.push(at(t));
  for (let t = duration; t >= 0; t -= 5) assert.deepEqual(at(t), poses[t / 5]);
  assert.deepEqual(at(duration), at(2790));
  close(near.pivot.position.y, -0.561);
  close(far.pivot.rotation.z, 0.46);
});

test("the visible glass tabs select opposite neighbours and a near metal cover blocks clicks at low angles", () => {
  const { glassFan } = require("./.compiled/glass-fan.js");
  const { bookLocks } = require("./.compiled/book-locks.js");
  const root = new T.Group(),
    fan = glassFan(root),
    locks = bookLocks(root);
  const plate = new T.Mesh(
    new T.BoxGeometry(1.056, 1.43, 0.045),
    new T.MeshBasicMaterial(),
  );
  root.add(plate);
  const ray = new T.Raycaster();
  let blocked = 0;
  for (const aspect of [320 / 844, 390 / 844, 844 / 390, 1, 1366 / 820]) {
    const camera = new T.PerspectiveCamera(39, aspect, 0.1, 200);
    const view = new ArchiveView();
    function frame(t) {
      const p = poseAt(t);
      root.position.z = p.tray;
      root.rotation.y =
        -0.58 * view.frame(camera, p.display, 16, true, p.dolly);
      locks.set(p.unlock, p.covers);
      fan.set(p);
      camera.updateMatrixWorld();
      root.updateMatrixWorld(true);
    }
    function aim(pivot, point) {
      const target = pivot.localToWorld(point);
      const ndc = target.clone().project(camera);
      assert.ok(
        Math.abs(ndc.x) < 0.98 && Math.abs(ndc.y) < 0.94 && Math.abs(ndc.z) < 1,
      );
      ray.setFromCamera(new T.Vector2(ndc.x, ndc.y), camera);
      return target;
    }
    for (let ms = 2250; ms <= 2770; ms += 20) {
      frame(ms);
      const pin = aim(
        fan.far.pivot,
        new Vector3(1.4 * Math.cos(0.85), 1.4 * Math.sin(0.85), 0.1095),
      );
      const hit = ray.intersectObject(root, true)[0];
      assert.ok(
        hit && hit.point.distanceTo(pin) < 0.001,
        "pin hidden at " + ms + "ms",
      );
    }
    for (const dx of [0, -350, 350])
      for (const dy of [0, -350, 350]) {
        view.reset();
        view.rotate(dx, dy);
        frame(duration);
        aim(root, new Vector3(0, 0, 0.024));
        assert.equal(fan.pick(ray.ray), undefined);
        for (const [pivot, u, v, step] of [
          [fan.far.pivot, 0.732, 1.2, -1],
          [fan.near.pivot, 0.88, 1.209, 1],
        ]) {
          const tab = aim(pivot, new Vector3(u, v, 0.022));
          const hit = ray.intersectObject(root, true)[0];
          assert.ok(hit);
          const behindDoor = locks.occludes(ray);
          assert.equal(behindDoor, hit.point.distanceTo(tab) > 0.01);
          if (behindDoor) {
            blocked++;
            assert.ok(dx && dy);
          } else assert.equal(fan.pick(ray.ray), step);
        }
      }
  }
  assert.ok(blocked > 0);
});

test("the sky wakes a paused extraction once and never wakes a disposed scene", () => {
  const T = require("three");
  const { windowSky } = require("./.compiled/clerestory.js");
  const { disposeScene } = require("./.compiled/parts.js");
  for (const late of [false, true]) {
    let complete,
      wakes = 0,
      fallbackDisposed = 0,
      textureDisposed = 0;
    const sky = windowSky(() => wakes++, {
      load(url, ok) {
        assert.equal(url, "/station/cloud-deck.webp");
        complete = ok;
      },
    });
    const fallback = sky.map,
      clouds = new T.Texture();
    fallback.addEventListener("dispose", () => fallbackDisposed++);
    clouds.addEventListener("dispose", () => textureDisposed++);
    const scene = new T.Scene();
    scene.add(new T.Mesh(new T.PlaneGeometry(), sky));
    assert.equal(wakes, 0);
    assert.ok(fallback.isDataTexture);
    if (late) disposeScene(scene);
    complete(clouds);
    assert.equal(wakes, late ? 0 : 1);
    assert.equal(fallbackDisposed, 1);
    assert.equal(sky.map, late ? fallback : clouds);
    if (!late) disposeScene(scene);
    assert.equal(textureDisposed, 1);
  }
});
