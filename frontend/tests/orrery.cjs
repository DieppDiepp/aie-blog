const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  installObservatory,
  observatoryLens,
} = require("./.compiled/astronomy/observatory.js");
const {
  planet,
  project,
  tau,
  radius,
} = require("./.compiled/astronomy/orbits.js");
const { roomDetail } = require("./.compiled/room-detail.js");
const { roomInterior } = require("./.compiled/room-interior.js");
const { disposeScene } = require("./.compiled/parts.js");
const { entryLens, readingLens } = require("./.compiled/entry-lens.js");
const { entranceYaw } = require("./.compiled/atlas.js");
const site = require("./.compiled/zones.js").zones.find((s) => s.id === "sky");
const center = (o) => o.getWorldPosition(new T.Vector3());

function mount(count = 6) {
  const room = roomInterior("sky", new T.Texture());
  room.position.set(site.x, 0.42, site.z);
  room.rotation.y = entranceYaw(site);
  const device = installObservatory(room, count);
  const eye = new T.PerspectiveCamera(68, 1, 0.08, 200);
  const detail = roomDetail(room, "sky", eye);
  const globes = device.model.children.filter((g) =>
    Number.isInteger(g.userData.topic),
  );
  assert.equal(globes.length, count);
  room.updateMatrixWorld(true);
  const view = entryLens(eye, site),
    read = readingLens(site);
  function enter(aspect, x = 0, z = 1.54, dx = 0, dy = 0) {
    eye.aspect = aspect;
    eye.position.copy(room.localToWorld(new T.Vector3(x, 1.655, z)));
    eye.lookAt(center(device.model));
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
    const optics = observatoryLens(eye, device.model, room.quaternion);
    optics.rotate(dx, dy);
    return (progress, focus = 0, frame, turn = 0, seconds = 0) => {
      device.update(progress, seconds, focus, false, turn);
      room.updateMatrixWorld(true);
      return optics.align(read(view(1), focus, frame), progress, focus);
    };
  }
  return { room, device, globes, eye, detail, enter };
}

test("room visitors can choose every real globe including topic zero, before and after docking", () => {
  const { room, device, globes, eye, detail, enter } = mount();
  const point = new T.Vector2();
  const texture = globes[0].children[0].material.map;
  let disposed = 0;
  texture.addEventListener("dispose", () => disposed++);
  for (const aspect of [390 / 844, 16 / 9, 844 / 390]) {
    const shot = enter(aspect);
    for (const g of globes) {
      const p = center(g).project(eye);
      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 1);
      assert.equal(detail.pick(point.set(p.x, p.y)), g.userData.topic);
    }
    shot(1, 0, undefined, 0, 3.71);
    const before = globes.map((g) => g.position.clone());
    shot(0, 0, undefined, 0, 3.71);
    device.park();
    room.updateMatrixWorld(true);
    globes.forEach((g, i) =>
      assert.ok(g.position.distanceTo(before[i]) < 1e-8),
    );
    assert.equal(room.getObjectById(globes[0].id), globes[0]);
    assert.equal(disposed, 0);
  }
  disposeScene(room);
  assert.equal(disposed, 1);
});

test("clockwork lifts all planet carriers in phase and seats the dial without replacing geometry", () => {
  const { room, device, globes, enter } = mount();
  const carrier = room.getObjectByName("Orbital carrier");
  const pinions = room.getObjectsByProperty("name", "Pinion");
  const crown = room.getObjectByName("Crown");
  assert.equal(pinions.length, 2);
  const geometry = [];
  let triangles = 0;
  device.root.traverse((o) => {
    if (!o.isMesh) return;
    geometry.push(o.geometry);
    triangles += (o.geometry.index ?? o.geometry.attributes.position).count / 3;
  });
  assert.ok(
    geometry.length <= 38 && triangles < 55000,
    geometry.length + " draws, " + triangles + " faces",
  );
  const shot = enter(16 / 9);
  const initial = center(device.model);
  const rest = carrier.matrixWorld.clone();
  for (let step = 0; step <= 40; step++) {
    const t = 1 - Math.abs(step / 20 - 1);
    shot(t, 0, undefined, 0, step / 4);
    if (step === 20) {
      assert.ok(center(device.model).y - initial.y > 0.19);
      assert.ok(crown.rotation.y > 1.5);
    }
    for (const wheel of pinions)
      assert.ok(
        Math.abs(wheel.rotation.y + 3 * crown.rotation.y - Math.PI / 16) < 1e-9,
      );
    for (const globe of globes) {
      const a = (tau * globe.userData.topic) / globes.length;
      const axis = carrier.localToWorld(
        new T.Vector3(radius * Math.sin(a), 1.8, radius * Math.cos(a)),
      );
      assert.ok(axis.distanceTo(center(globe)) < 1e-7);
    }
  }
  assert.ok(center(device.model).distanceTo(initial) < 1e-8);
  shot(1, 1, undefined, 5);
  device.park();
  room.updateMatrixWorld(true);
  assert.ok(carrier.matrixWorld.elements.every(Number.isFinite));
  assert.equal(carrier.matrixWorld.elements[13], rest.elements[13]);
  device.root.traverse((o) => {
    if (o.isMesh) assert.equal(o.geometry, geometry.shift());
  });
  assert.equal(geometry.length, 0);
  disposeScene(room);
});

test("the same lens travels from a side approach to the dial and back on tall and wide screens", () => {
  const { room, globes, eye, enter } = mount();
  for (const aspect of [320 / 725, 16 / 9, 844 / 390]) {
    for (const [x, z, dx, dy] of [
      [0, 1.54, 0, 0],
      [-1.68, -0.08, 250, -240],
      [1.68, -0.08, -250, 240],
      [0, -0.08, 0, 0],
    ]) {
      const shot = enter(aspect, x, z, dx, dy);
      const start = eye.matrixWorld.clone();
      let last = eye.position.clone();
      for (let i = 0; i <= 60; i++) {
        const t = 1 - Math.abs(i / 30 - 1);
        const c = shot(t);
        if (i === 0 || i === 60) {
          assert.ok(
            c.matrixWorld.elements.every(
              (v, j) => Math.abs(v - start.elements[j]) < 1e-9,
            ),
          );
          assert.ok(
            c.projectionMatrix.elements.every(
              (v, j) => Math.abs(v - eye.projectionMatrix.elements[j]) < 1e-9,
            ),
          );
        }
        assert.ok(c.position.distanceTo(last) < 0.22);
        last.copy(c.position);
        if (t < 0.32) continue;
        for (const g of globes) {
          const p = center(g).project(c);
          assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1);
        }
      }
    }
  }
  disposeScene(room);
});

// At full focus this is a parallel projection. A perspective ray from the
// eye would miss the labels even if the actual 3D center were correct.
function frontTopic(camera, room, p) {
  const near = new T.Vector3(p.x, p.y, -1).unproject(camera);
  const far = new T.Vector3(p.x, p.y, 1).unproject(camera);
  const ray = new T.Raycaster(near, far.sub(near).normalize());
  return ray.intersectObject(room, true)[0]?.object.parent?.userData.topic;
}
test("the telescope and drive clear all six topics as the sky aligns to the measured chart", () => {
  const { room, globes, enter } = mount();
  for (const [width, height, w, x, y, dx, dy] of [
    [320, 725, 320, 160, 238, 0, 0],
    [1366, 768, 880, 475, 420, -210, 200],
    [844, 390, 454, 276, 226, 230, -210],
  ]) {
    const h = w / 1.5;
    const frame = {
      width: w / width,
      height: h / height,
      x: x / width,
      y: y / height,
    };
    const shot = enter(width / height, 0, 1.54, dx, dy);
    for (let turn = 0; turn < globes.length; turn++) {
      for (const focus of [0, 0.25, 0.5, 0.75, 1]) {
        const c = shot(1, focus, frame, turn, 1.3);
        for (const g of globes) {
          const i = g.userData.topic;
          const p = center(g).project(c);
          assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1);
          assert.equal(frontTopic(c, room, p), i);
          if (focus !== 1) continue;
          const pos = planet(i, turn, globes.length);
          const css = project(pos.x, pos.z);
          const px = x + w * (parseFloat(css.left) / 100 - 0.5);
          const py = y + h * (parseFloat(css.top) / 100 - 0.5);
          assert.ok(Math.abs(((1 + p.x) * width) / 2 - px) < 0.01);
          assert.ok(Math.abs(((1 - p.y) * height) / 2 - py) < 0.01);
        }
      }
    }
  }
  disposeScene(room);
});
