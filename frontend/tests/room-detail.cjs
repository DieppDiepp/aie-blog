const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { roomDetail } = require("./.compiled/room-detail.js");
const { roomInterior } = require("./.compiled/room-interior.js");
const { disposeScene } = require("./.compiled/parts.js");
const { entranceYaw } = require("./.compiled/atlas.js");
const { zones } = require("./.compiled/zones.js");
const { installLab } = require("./.compiled/lab-instrument.js");
const { installObservatory } = require("./.compiled/astronomy/observatory.js");
const { benchLens, liftPose } = require("./.compiled/lab-lift.js");
const {
  entryLens,
  readingLens,
  socket,
  deployedReach,
  focusDepth,
} = require("./.compiled/entry-lens.js");
const { flight, layout } = require("./.compiled/physics.js");

test("approaching each print offers its real close-up on F without targeting it with the pointer", () => {
  const { roomChoices } = require("./.compiled/room-actions");
  const { roomSpace } = require("./.compiled/room-walk");
  const spots = {
    desk: [
      ["notes", -0.825, -0.36, 0],
      ["code", -0.24, -0.36, 0],
      ["graph", 0.4, -0.36, 0],
      ["board", -2.53, -2.56, 0.78],
    ],
    lab: [
      ["board", 0, -0.36, 0],
      ["graph", 2.53, -2.56, -0.78],
    ],
    plaza: [
      ["notes", 0.476, -0.36, 0],
      ["code", 0, -0.36, 0],
      ["board", -2.53, -2.56, 0.78],
    ],
    sky: [],
  };
  for (const site of zones.slice(1)) {
    const space = roomSpace(site);
    const room = roomInterior(site.id, new T.Texture());
    room.position.set(site.x, 0.42, site.z);
    room.rotation.y = space.yaw;
    room.updateMatrixWorld(true);
    const panels = room.getObjectByName("print").userData.panels;
    assert.equal(panels.length, spots[site.id].length);
    for (const aspect of [390 / 844, 16 / 9]) {
      const eye = new T.PerspectiveCamera(68, aspect, 0.05, 200);
      const detail = roomDetail(room, site.id, eye);
      const pose = (x, z, angle = 0) =>
        space.place(
          { yaw: space.yaw + angle, heading: space.yaw + angle + Math.PI },
          x,
          z,
        );
      assert.equal(detail.nearby(pose(0, 1.54)), undefined);
      assert.equal(
        detail.nearby(pose(0, -2.65, Math.PI)),
        undefined,
        "behind the desk",
      );
      assert.deepEqual(roomChoices(site.id, undefined), [
        "main",
        site.id === "desk" ? "study" : "exit",
      ]);
      assert.deepEqual(roomChoices(site.id, "exit"), ["exit", "main"]);
      let last;
      for (const [tile, x, z, yaw] of spots[site.id]) {
        const p = pose(x, z, yaw);
        space.confine(p);
        const found = detail.nearby(p, last);
        const label = site.id + " " + tile;
        assert.equal(
          found,
          panels.find((item) => item.tile === tile),
          label,
        );
        assert.equal(
          detail.nearby(pose(x, z, yaw + Math.PI), found),
          undefined,
          label + " turn away",
        );
        const [primary, secondary] = roomChoices(site.id, found);
        assert.equal(primary, found);
        assert.equal(secondary, "main");
        eye.position.set(
          p.x + Math.sin(p.yaw) * 2,
          2.8,
          p.z + Math.cos(p.yaw) * 2,
        );
        eye.rotation.set(-0.35, p.yaw, 0, "YXZ");
        eye.updateMatrixWorld(true);
        const parked = eye.matrixWorld.clone();
        detail.open(primary);
        const shot = detail.render(0, aspect, true);
        const target = new T.Vector3()
          .setFromMatrixPosition(found.transform)
          .applyMatrix4(room.matrixWorld)
          .project(shot);
        assert.ok(
          Math.hypot(target.x, target.y) < 1e-6 && Math.abs(target.z) < 1,
          label + " frame",
        );
        detail.close();
        assert.deepEqual(detail.render(0, aspect, true).matrixWorld, parked);
        last = found;
      }
      detail.dispose();
    }
    disposeScene(room);
  }
});

test("adjacent laptop prompts resist small lateral motion and clear after stepping away", () => {
  const room = roomInterior("desk", new T.Texture());
  const detail = roomDetail(room, "desk", new T.PerspectiveCamera());
  const at = (x, z) => ({ x, z, yaw: 0, heading: Math.PI });
  const laptop = detail.nearby(at(-0.24, -0.36));
  const graph = detail.nearby(at(0.4, -0.36));
  assert.equal(laptop.tile, "code");
  assert.equal(graph.tile, "graph");
  for (const x of [0.05, 0.06, 0.07, 0.08]) {
    assert.equal(detail.nearby(at(x, -0.36), laptop), laptop);
    assert.equal(detail.nearby(at(x, -0.36), graph), graph);
  }
  assert.equal(detail.nearby(at(0.4, -0.36), laptop), graph);
  assert.equal(detail.nearby(at(0.4, 1), graph), undefined);
  detail.dispose();
  disposeScene(room);
});

function mountLab() {
  const site = zones.find((z) => z.id === "lab");
  const room = roomInterior("lab", new T.Texture());
  const { axis, base } = socket(site);
  room.position.set(site.x, 0.42, site.z);
  room.quaternion.copy(axis);
  const previous = global.document;
  let device;
  try {
    global.document = {
      createElement: () => ({
        getContext: () => ({ fillRect() {}, fillText() {} }),
      }),
    };
    device = installLab(room);
  } finally {
    if (previous === undefined) delete global.document;
    else global.document = previous;
  }
  room.updateMatrixWorld(true);
  const world = (x, y, z) => room.localToWorld(new T.Vector3(x, y, z));
  const seat = new T.PerspectiveCamera(68, 1, 0.08, 200);
  const view = entryLens(seat, site),
    focusOn = readingLens(site);
  function start(aspect, x, z, yaw = 0, origin = seat) {
    seat.aspect = aspect;
    seat.position.copy(world(x, 1.655, z));
    seat.rotation.set(-0.14, yaw, 0, "YXZ");
    seat.quaternion.premultiply(axis);
    seat.updateProjectionMatrix();
    seat.updateMatrixWorld();
    const optics = benchLens(
      origin,
      device.model,
      base,
      axis,
      deployedReach,
      focusDepth.lab,
    );
    return {
      rotate: optics.rotate,
      frame(t, focus = 0, pane, sample) {
        device.update(t, 0, focus, false, sample);
        room.updateMatrixWorld(true);
        return optics.align(focusOn(view(1), focus, pane), t, focus);
      },
    };
  }
  return { seat, room, device, start };
}

test("the laboratory rises on rigid crossed links and the same display returns to its printed atlas slot", () => {
  const { room, device, start, seat } = mountLab();
  const { root, model } = device;
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " vs " + b);
  const bars = root.children.filter((o) => o.name === "Cross link");
  const nuts = root.children.filter((o) => o.name === "Slider nut");
  assert.equal(bars.length, 2);
  assert.equal(nuts.length, 2);
  const shaft = root.getObjectByName("Lead screw");
  const print = room.getObjectByName("print");
  const panels = print.userData.panels;
  assert.deepEqual(panels.map((p) => p.tile).sort(), ["board", "graph"]);
  const board = panels.find((p) => p.tile === "board");
  const y = board.transform.elements[13];
  const strips = room.children.filter((o) => o.userData.slide);
  assert.equal(strips.length, 4);
  const stored = strips.map((m) =>
    m.geometry.attributes.position.array.slice(),
  );
  const { frame } = start(16 / 9, 0, 1.54);
  const glass = model.getObjectByName("Flight marker");
  const first = glass.getWorldPosition(new T.Vector3());
  const detail = roomDetail(room, "lab", seat);
  const target = first.clone().project(seat);
  assert.equal(detail.pick(new T.Vector2(target.x, target.y)), "instrument");
  const budgets = [];
  for (const t of [
    0, 0.15, 0.39, 0.65, 0.84, 1, 0.54, 0.98, 0.18, 0.43, 0, 1, 0,
  ]) {
    frame(t);
    const p = liftPose(t);
    close(model.position.y, p.height + 0.374);
    close(model.position.z, p.extension);
    close(
      (shaft.rotation.x * 0.036) / (2 * Math.PI),
      (liftPose(0).span - p.span) / 2,
    );
    close(board.transform.elements[13], y + p.display);
    for (const [i, o] of strips.entries()) {
      const a = o.geometry.attributes.position.array;
      const { start, count } = o.userData.slide;
      close(a[start + 1], stored[i][start + 1] + p.display);
      close(a[start + count - 2], stored[i][start + count - 2] + p.display);
      if (!t) assert.deepEqual(a, stored[i]);
    }
    for (let i = 0; i < bars.length; i++) {
      const side = i ? 1 : -1;
      const low = new T.Vector3(-side * 0.53, 0, 0).applyMatrix4(
        bars[i].matrix,
      );
      const high = new T.Vector3(side * 0.53, 0, 0).applyMatrix4(
        bars[i].matrix,
      );
      close(low.y, 0);
      close(high.y, p.height);
      close(high.x, nuts[i].position.x);
      close(low.x, nuts[1 - i].position.x);
    }
    let calls = 0,
      faces = 0;
    root.traverseVisible((o) => {
      if (o.isMesh) {
        calls++;
        faces +=
          ((o.count ?? 1) *
            (o.geometry.index?.count ?? o.geometry.attributes.position.count)) /
          3;
      }
    });
    budgets.push([calls, faces]);
    assert.equal(model.getObjectByName("Flight marker"), glass);
  }
  assert.ok(budgets.every(([calls, faces]) => calls <= 37 && faces < 20000));
  assert.ok(first.distanceTo(glass.getWorldPosition(new T.Vector3())) < 1e-7);
  let released = 0;
  glass.children[0].geometry.addEventListener("dispose", () => released++);
  disposeScene(room);
  assert.equal(released, 1);
});

test("the rising display stays pickable through the full lift even before the next paint", () => {
  const { room, start } = mountLab();
  const { frame } = start(16 / 9, 0, 1.54);
  const ray = new T.Raycaster();
  const aim = new T.Vector3(0, 0, -1).transformDirection(room.matrixWorld);
  const board = room.getObjectByName("paint");
  for (const t of [0, 0.25, 0.65, 1, 0.41, 0]) {
    frame(t);
    const y = 1.843 + 0.4 + liftPose(t).display;
    ray.set(room.localToWorld(new T.Vector3(0, y, 0)), aim);
    const hits = [],
      full = [];
    T.Mesh.prototype.raycast.call(board, ray, full);
    board.raycast(ray, hits);
    assert.ok(hits.length > 0);
    assert.deepEqual(
      hits.map((h) => h.faceIndex),
      full.map((h) => h.faceIndex),
    );
  }
  disposeScene(room);
});

test("the eye returns to its exact place and keeps all four corners after turning from the door", () => {
  const { room, start, seat, device } = mountLab();
  for (const aspect of [320 / 844, 390 / 844, 1, 16 / 9, 844 / 390]) {
    for (const [x, z, yaw] of [
      [0, 1.54, 0],
      [1.68, -0.39, Math.PI],
      [-1.68, 0.6, -1.37],
      [0, 2.22, 0],
    ]) {
      const { frame, rotate } = start(aspect, x, z, yaw);
      const original = seat.matrixWorld.clone();
      const before = frame(0);
      const same = (c) =>
        assert.ok(
          c.matrixWorld.elements.every(
            (v, i) => Math.abs(v - original.elements[i]) < 1e-7,
          ),
        );
      same(before);
      rotate(x * 200, x * 150);
      for (let i = 16; i <= 50; i++) {
        const lens = frame(i / 50);
        const eye = room.worldToLocal(lens.position.clone());
        assert.ok(eye.y < 2.8 && Math.hypot(eye.x, eye.z) < 2.34);
        for (const u of [-1, 1])
          for (const v of [-1, 1]) {
            const point = new T.Vector3(u * 0.762, -0.255, v * 0.26)
              .applyMatrix4(device.model.matrixWorld)
              .project(lens);
            assert.ok(
              Math.abs(point.x) < 0.95 &&
                Math.abs(point.y) < 0.9 &&
                Math.abs(point.z) < 1,
            );
          }
      }
      same(frame(0));
      same(seat);
    }
  }
  disposeScene(room);
});

test("the bronze pointer tracks launch angle and the ball stays inside the control pane at both drag stops", () => {
  const { room, device, start } = mountLab();
  const ball = device.model.getObjectByName("Flight marker");
  const pointer = device.model.getObjectByName("Launch angle");
  const ray = new T.Raycaster();
  for (const [w, h, x, y, fw, fh] of [
    [1366, 800, 27, 145, 902, 479],
    [390, 844, 10, 99, 370, 230],
    [568, 320, 8, 84, 345, 125],
    [844, 390, 8, 84, 544, 195],
  ]) {
    const pane = {
      x: (x + fw / 2) / w,
      y: (y + fh / 2) / h,
      width: fw / w,
      height: fh / h,
    };
    const { frame, rotate } = start(w / h, -1.32, 0.31, Math.PI / 3);
    rotate(200, 345);
    for (const angle of [10, 38, 80])
      for (const yaw of [-0.48, 0.48])
        for (const at of [0, 0.5, 1]) {
          const f = flight(angle, 25),
            fit = layout(f);
          const lens = frame(1, 1, pane, {
            f,
            fit,
            time: f.duration * at,
            yaw,
          });
          assert.equal(pointer.parent.position.x, fit.left);
          assert.ok(
            Math.abs(Math.tan(pointer.rotation.z) - f.vy / f.vx) < 1e-6,
          );
          const center = device.model
            .getWorldPosition(new T.Vector3())
            .project(lens);
          assert.ok(
            Math.abs(center.x - (2 * pane.x - 1)) < 1e-6 &&
              Math.abs(center.y - (1 - 2 * pane.y)) < 1e-6,
          );
          const target = ball.getWorldPosition(new T.Vector3()).project(lens);
          assert.ok(
            Math.abs(target.x - center.x) < pane.width &&
              Math.abs(target.y - center.y) < pane.height,
          );
          ray.setFromCamera(new T.Vector2(target.x, target.y), lens);
          const solids = [];
          room.traverseVisible((o) => {
            if (o.isMesh && !o.material.transparent) solids.push(o);
          });
          assert.equal(
            ray.intersectObjects(solids, false)[0]?.object.parent === ball,
            true,
          );
        }
  }
  disposeScene(room);
});

test("both laboratory displays can hand the view to the working bench and receive it back with their same high resolution print", () => {
  const { room, device, start, seat } = mountLab();
  const {
    labPair,
    labExample,
    returnSample,
  } = require("./.compiled/lab-scene.js");
  const print = room.getObjectByName("print");
  const detail = roomDetail(room, "lab", seat, () => new T.Texture());
  assert.equal(labPair.angle + labExample.angle, 90);
  assert.ok(Math.abs(labPair.distance - labExample.distance) < 1e-7);
  assert.ok(labPair.height > labExample.height);
  for (const aspect of [320 / 844, 390 / 844, 16 / 9, 844 / 390]) {
    for (const panel of print.userData.panels) {
      start(aspect, 0, 1.54);
      detail.open(panel);
      detail.render(0.2, aspect, false);
      assert.equal(detail.panelView, undefined);
      detail.render(0, aspect, true);
      const { tile, camera } = detail.panelView;
      // Check the labels, not just the centre. Tall books, plants or the
      // front damper used to cover one duration on the comparison chart.
      const ray = new T.Raycaster();
      for (const eye of [seat, camera]) {
        for (const x of [-0.424, -0.337, -0.27, 0.15, 0.32, 0.41]) {
          for (const y of [-0.45, -0.405, 0.43]) {
            const target = new T.Vector3(x, y, 0)
              .applyMatrix4(panel.transform)
              .applyMatrix4(room.matrixWorld);
            ray.set(eye.position, target.sub(eye.position).normalize());
            const hit = ray.intersectObject(room, true)[0];
            assert.ok(
              hit.object === print && Math.abs(hit.faceIndex - panel.face) <= 1,
            );
          }
        }
      }
      const origin = camera.matrixWorld.clone();
      const ink = print.material[1];
      const { frame } = start(aspect, 0, 1.54, 0, camera.clone());
      const other = tile === "graph" ? labPair : undefined;
      device.compare(other);
      function traces() {
        let count = 0;
        device.model.traverseVisible((o) => {
          if (o.isInstancedMesh) count++;
        });
        return count;
      }
      for (const t of [0, 0.38, 0.57, 0.75, 1, 0.64, 0.39, 0]) {
        const c = frame(t);
        if (t === 0) {
          assert.equal(traces(), 1);
          assert.ok(
            origin.elements.every(
              (n, i) => Math.abs(n - c.matrixWorld.elements[i]) < 1e-6,
            ),
          );
        } else {
          const p = device.model.getWorldPosition(new T.Vector3()).project(c);
          assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 0.25);
        }
        if (t === 1) {
          assert.equal(traces(), other ? 2 : 1);
          const f = flight(63, 19);
          const back = returnSample(
            { f, fit: layout(f), time: 0, yaw: 0.21 },
            0,
            0.5,
            other,
          );
          assert.deepEqual(back.other, other);
          assert.deepEqual(back.f, labExample);
          frame(1, 1, undefined, back);
          assert.equal(traces(), other ? 2 : 1);
        }
        assert.equal(ink === print.material[1], true);
      }
      device.compare();
      detail.close();
      assert.equal(detail.panelView, undefined);
      detail.render(0, aspect, true);
      assert.equal(print.geometry.groups.length, 0);
    }
  }
  disposeScene(room);
});

for (const site of zones.filter((s) => s.id !== "core")) {
  test(
    site.id +
      " furniture stays selectable on the physical surface in portrait and landscape",
    () => {
      const room = roomInterior(site.id, new T.Texture());
      if (site.id === "sky") installObservatory(room);
      room.position.set(site.x, 0.42, site.z);
      room.rotation.y = entranceYaw(site);
      room.updateMatrixWorld(true);
      const print = room.getObjectByName("print");
      const panels = print.userData.panels;
      const world = (x, y, z) => room.localToWorld(new T.Vector3(x, y, z));
      const screen = (p, c) => {
        const q = p.clone().project(c);
        return new T.Vector2(q.x, q.y);
      };
      const ray = new T.Raycaster();
      if (site.id === "desk")
        assert.deepEqual(panels.map((p) => p.tile).sort(), [
          "board",
          "code",
          "graph",
          "notes",
        ]);
      for (const aspect of [390 / 844, 16 / 9, 844 / 390]) {
        const eye = new T.PerspectiveCamera(68, aspect, 0.08, 100);
        eye.position.copy(world(0, 1.655, 1.54));
        let outstanding = 0;
        const detail = roomDetail(room, site.id, eye, () => {
          const texture = new T.Texture();
          outstanding++;
          texture.addEventListener("dispose", () => outstanding--);
          return texture;
        });
        if (site.id === "sky") {
          for (const pos of [
            [0, 1.462, -1.301],
            [-1.648, 1.582, -1.364],
          ]) {
            eye.lookAt(world(...pos));
            eye.updateMatrixWorld();
            assert.equal(detail.pick(new T.Vector2()), "instrument");
          }
        }
        eye.lookAt(world(0, 0, 1));
        eye.updateMatrixWorld();
        assert.equal(detail.pick(new T.Vector2()), undefined);
        const tap = detail.pick(new T.Vector2(), world(1.2, 0, 1.1));
        assert.ok(tap?.floor && tap.floor.distanceTo(world(0, 0, 1)) < 1e-6);
        for (const panel of panels) {
          const matrix = new T.Matrix4().multiplyMatrices(
            room.matrixWorld,
            panel.transform,
          );
          const target = new T.Vector3().setFromMatrixPosition(matrix);
          eye.lookAt(target);
          eye.updateMatrixWorld();
          const before = eye.matrixWorld.clone();
          const hit = detail.pick(new T.Vector2());
          assert.equal(hit?.tile, panel.tile, "target " + panel.tile);
          assert.equal(
            detail.pick(new T.Vector2(), world(1.2, 0, 1.1))?.tile,
            panel.tile,
          );
          for (const reduce of [false, true]) {
            detail.open(hit);
            assert.equal(outstanding, 1);
            assert.equal(
              print.geometry.groups.find((g) => g.materialIndex === 1).count,
              6,
            );
            assert.equal(detail.pick(new T.Vector2()), undefined);
            let view = detail.render(0, aspect, reduce);
            if (!reduce)
              assert.ok(view.position.distanceTo(eye.position) < 1e-8);
            for (let i = 0; i < 100 && detail.moving; i++)
              view = detail.render(1 / 60, aspect, reduce);
            assert.ok(detail.active && !detail.moving);
            assert.ok(screen(target, view).length() < 1e-6);
            for (const x of [-0.5, 0.5])
              for (const y of [-0.5, 0.5]) {
                const p = screen(
                  new T.Vector3(x, y, 0).applyMatrix4(matrix),
                  view,
                );
                assert.ok(Math.abs(p.x) < 0.88 && Math.abs(p.y) < 0.61);
              }
            ray.setFromCamera(new T.Vector2(), view);
            const [nearest] = ray.intersectObject(room, true);
            assert.ok(
              nearest.object === print &&
                Math.abs(nearest.faceIndex - panel.face) <= 1,
              "clear sight to " + panel.tile,
            );
            detail.close();
            for (let i = 0; i < 90 && detail.active; i++)
              view = detail.render(1 / 60, aspect, reduce);
            assert.ok(!detail.active && !detail.moving);
            assert.equal(outstanding, 0);
            assert.equal(print.geometry.groups.length, 0);
            assert.ok(
              view.matrixWorld.elements.every(
                (k, i) => Math.abs(k - before.elements[i]) < 1e-7,
              ),
            );
            assert.ok(eye.matrixWorld.equals(before));
          }
        }
      }
      disposeScene(room);
    },
  );
}

test("rear aisle shots clear the monitor and keep the selected print in frame on approach", () => {
  for (const [id, tile, x, y, z] of [
    ["desk", "code", 1.76, 2.4, -4.2],
    ["desk", "code", 3.08, 2.38, -2.71],
    ["plaza", "notes", -0.11, 2.4, -4.55],
  ]) {
    const room = roomInterior(id, new T.Texture());
    const site = zones.find((candidate) => candidate.id === id);
    room.position.set(site.x, 0.42, site.z);
    room.rotation.y = entranceYaw(site);
    room.updateMatrixWorld(true);
    const panel = room
      .getObjectByName("print")
      .userData.panels.find((p) => p.tile === tile);
    const center = room.localToWorld(
      new T.Vector3().setFromMatrixPosition(panel.transform),
    );
    for (const aspect of [390 / 844, 16 / 9]) {
      const eye = new T.PerspectiveCamera(68, aspect, 0.08, 200);
      eye.position.copy(room.localToWorld(new T.Vector3(x, y, z)));
      eye.lookAt(center);
      eye.updateMatrixWorld();
      const detail = roomDetail(room, id, eye);
      const ray = new T.Raycaster();
      const previous = eye.position.clone(),
        rotation = eye.quaternion.clone();
      const shots = [];
      detail.open(panel);
      for (let i = 0; i < 90 && detail.moving; i++) {
        const view = detail.render(1 / 60, aspect, false);
        shots.push(view.clone());
        ray.far = previous.distanceTo(view.position);
        assert.ok(ray.far < 0.2 && rotation.angleTo(view.quaternion) < 0.14);
        if (ray.far > 1e-6) {
          ray.set(previous, view.position.clone().sub(previous).normalize());
          assert.equal(ray.intersectObject(room, true).length, 0, id);
        }
        previous.copy(view.position);
        rotation.copy(view.quaternion);
      }
      assert.ok(detail.panelView);
      for (const shot of shots.slice(Math.floor(shots.length * 0.7))) {
        const p = center.clone().project(shot);
        assert.ok(
          Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1,
          id,
        );
        ray.far = shot.position.distanceTo(center) - 0.02;
        ray.set(shot.position, center.clone().sub(shot.position).normalize());
        assert.equal(ray.intersectObject(room, true).length, 0);
      }
      detail.close();
      detail.render(0, aspect, true);
      assert.ok(!detail.active);
      detail.dispose();
    }
    disposeScene(room);
  }
});

test("cancelling the initial laptop approach retraces the same partial shot", () => {
  const room = roomInterior("desk", new T.Texture());
  room.updateMatrixWorld(true);
  const eye = new T.PerspectiveCamera(68, 16 / 9, 0.08, 200);
  eye.position.set(1.76, 2.4, -4.2);
  eye.lookAt(0, 1, 0);
  eye.updateMatrixWorld();
  const detail = roomDetail(room, "desk", eye);
  for (const frames of [0, 1, 16, 43]) {
    detail.open(detail.laptop);
    const sequence = [detail.render(0, eye.aspect, false).clone()];
    for (let i = 0; i < frames; i++)
      sequence.push(detail.render(1 / 60, eye.aspect, false).clone());
    detail.close();
    for (let i = frames; i >= 0; i--) {
      const shot = detail.render(i === frames ? 0 : 1 / 60, eye.aspect, false);
      assert.ok(shot.position.distanceTo(sequence[i].position) < 1e-6);
      assert.ok(shot.quaternion.angleTo(sequence[i].quaternion) < 1e-6);
      assert.ok(Math.abs(shot.fov - sequence[i].fov) < 1e-6);
    }
    detail.render(1 / 60, eye.aspect, false);
    assert.ok(!detail.active);
  }
  detail.dispose();
  disposeScene(room);
});

test("a query changes the code, weights and notebook together without replacing the canvas", () => {
  const { attention, words } = require("./.compiled/attention-desk.js");
  const { roomSheet } = require("./.compiled/room-art-sheets.js");
  const original = global.document;
  const sheets = [];
  global.document = {
    createElement: () => {
      const lines = [];
      const brush = new Proxy(
        {
          fillText: (line) => lines.push(line),
          createRadialGradient: () => ({ addColorStop() {} }),
          createLinearGradient: () => ({ addColorStop() {} }),
        },
        { get: (obj, key) => obj[key] ?? (() => {}) },
      );
      sheets.push(lines);
      return { getContext: () => brush };
    },
  };
  try {
    const atlas = roomSheet("desk");
    const room = roomInterior("desk", atlas);
    const view = new T.PerspectiveCamera(68, 1, 0.08, 100);
    const detail = roomDetail(room, "desk", view, (tile, row) =>
      roomSheet("desk", tile, row),
    );
    detail.open(detail.laptop);
    assert.equal(detail.row, 0);
    const screen = room.getObjectByName("print").material[1].map;
    for (const row of [1, 2, 0]) {
      const before = atlas.version,
        prev = screen.version;
      for (const lines of sheets) lines.length = 0;
      assert.equal(detail.query(row), true);
      detail.query(row);
      detail.query(-1);
      detail.query(3);
      assert.equal(detail.row, row);
      assert.equal(sheets.length, 2);
      assert.equal(atlas.version, before + 1);
      assert.equal(screen.version, prev + 1);
      const { scores, weights, result } = attention(row);
      assert.ok(Math.abs(weights.reduce((a, b) => a + b) - 1) < 1e-12);
      const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-10);
      const [x, y] = [
        [2, 0],
        [1, 1],
        [0, 2],
      ][row];
      const exps = [2 * x, x + y, 2 * y].map((x) => Math.exp(x / Math.SQRT2));
      const sum = exps[0] + exps[1] + exps[2];
      near(result[0], (exps[0] + exps[2]) / sum);
      near(result[1], (exps[1] + exps[2]) / sum);
      weights.forEach((w, i) => {
        near(w, exps[i] / sum);
        assert.ok(sheets[0].includes(scores[i].toFixed(2)));
        assert.equal(
          sheets[0].filter((line) => line === (w * 100).toFixed(1) + "%")
            .length,
          row === 1 ? 6 : 2,
        );
      });
      for (const lines of sheets) {
        assert.ok(lines.includes("q = K[" + row + "]  # " + words[row]));
        assert.ok(
          lines.includes(
            "≈ [" + result.map((v) => v.toFixed(2)).join(", ") + "]",
          ),
        );
      }
    }
    detail.close();
    detail.render(0, 1, true);
    disposeScene(room);
  } finally {
    global.document = original;
  }
});

test("pans between the enlarged wall board and the desk keep a steady lens and clear the laptop", () => {
  const room = roomInterior("desk", new T.Texture());
  room.updateMatrixWorld(true);
  const ray = new T.Raycaster(),
    position = new T.Vector3(),
    delta = new T.Vector3();
  for (const aspect of [320 / 844, 390 / 844, 1, 16 / 9]) {
    for (const hz of [30, 60, 144]) {
      const eye = new T.PerspectiveCamera(68, aspect, 0.08, 100);
      eye.position.set(0, 2.38, 4.17);
      eye.lookAt(0, 1.24, 1.54);
      eye.updateMatrixWorld();
      const detail = roomDetail(room, "desk", eye);
      detail.open(detail.laptop);
      const camera = detail.render(0, aspect, true);
      for (const direction of [1, 1, 1, 1, -1, -1, -1, -1]) {
        const target = detail.step(direction);
        const label = target.tile + " at " + hz + " Hz on " + aspect;
        for (let i = 0; detail.moving && i < hz; i++) {
          position.copy(camera.position);
          const fov = camera.fov;
          detail.render(1 / hz, aspect, false);
          delta.subVectors(camera.position, position);
          const length = delta.length();
          assert.ok(length * hz < 12, "camera rush to " + label);
          assert.ok(
            Math.abs(camera.fov - fov) * hz < 190,
            "zoom surge to " + label,
          );
          if (hz === 60 && length > 1e-6) {
            ray.far = length;
            ray.set(position, delta.normalize());
            assert.equal(ray.intersectObject(room, true).length, 0, label);
          }
        }
        assert.equal(detail.panelView?.tile, target.tile, label);
      }
      detail.dispose();
    }
  }
  disposeScene(room);
});

test("both desk views share the frame through handoff and interrupted pans return to the exact walking view", () => {
  const room = roomInterior("desk", new T.Texture());
  room.updateMatrixWorld(true);
  const print = room.getObjectByName("print");
  const ray = new T.Raycaster();
  for (const aspect of [320 / 844, 1, 16 / 9, 844 / 390]) {
    const eye = new T.PerspectiveCamera(68, aspect, 0.08, 100);
    eye.position.set(0, 1.655, 1.54);
    eye.rotation.x = -0.14;
    eye.updateMatrixWorld();
    const origin = eye.matrixWorld.clone();
    let live = 0;
    const detail = roomDetail(room, "desk", eye, () => {
      const texture = new T.Texture();
      live++;
      texture.addEventListener("dispose", () => live--);
      return texture;
    });
    const visible = (panel, view) => {
      const p = new T.Vector3()
        .setFromMatrixPosition(panel.transform)
        .project(view);
      if (Math.abs(p.x) > 0.97 || Math.abs(p.y) > 0.94 || p.z >= 1)
        return false;
      ray.setFromCamera(p, view);
      const hit = ray.intersectObject(room, true)[0];
      return (
        hit?.object === print &&
        [panel.face, panel.face + 1].includes(hit.faceIndex)
      );
    };
    let panel = detail.laptop;
    detail.open(panel);
    let view = detail.render(0, aspect, true);
    for (const direction of [1, 1, 1, 1, -1, -1, -1, -1]) {
      const before = view.matrixWorld.clone();
      const next = detail.step(direction);
      assert.equal(live, 1);
      assert.ok(next && next.tile !== panel.tile);
      for (let j = 0; j <= 18; j++) {
        view = detail.render(j ? 1 / 20 : 0, aspect, false);
        if (!j)
          assert.ok(
            before.elements.every(
              (x, i) => Math.abs(x - view.matrixWorld.elements[i]) < 1e-7,
            ),
          );
        assert.ok(
          visible(panel, view) || visible(next, view),
          panel.tile + " > " + next.tile + " at " + j + " on " + aspect,
        );
      }
      assert.ok(!detail.moving && visible(next, view));
      panel = next;
    }
    detail.step(1);
    detail.render(0, aspect, true);
    assert.ok(!detail.moving);
    for (let i = 0; i < 7; i++) {
      detail.step(1);
      const at = view.matrixWorld.clone(),
        fov = view.fov;
      detail.render(0, aspect, false);
      assert.ok(
        at.elements.every(
          (x, i) => Math.abs(x - view.matrixWorld.elements[i]) < 1e-7,
        ),
      );
      assert.ok(Math.abs(view.fov - fov) < 1e-7);
      detail.render(0.34, aspect, false);
    }
    const current = view.matrixWorld.clone();
    detail.close();
    detail.render(0, aspect, false);
    assert.ok(
      current.elements.every(
        (x, i) => Math.abs(x - view.matrixWorld.elements[i]) < 1e-7,
      ),
    );
    assert.equal(detail.step(1), undefined);
    detail.render(0, aspect, true);
    assert.ok(!detail.active && !detail.moving);
    assert.equal(live, 0);
    assert.ok(
      view.matrixWorld.elements.every(
        (x, i) => Math.abs(x - origin.elements[i]) < 1e-7,
      ),
    );
    assert.ok(eye.matrixWorld.equals(origin));
  }
  disposeScene(room);
});

test("touch targets follow the painted words through camera changes, including atlas gutters", () => {
  const { tiles } = require("./.compiled/room-art-sheets.js");
  const site = zones.find((p) => p.id === "desk");
  const room = roomInterior("desk", new T.Texture());
  room.position.set(site.x, 0.42, site.z);
  room.rotation.y = entranceYaw(site);
  room.updateMatrixWorld(true);
  const eye = new T.PerspectiveCamera(68, 1, 0.08, 100);
  eye.position.copy(room.localToWorld(new T.Vector3(0, 1.65, 1.54)));
  eye.updateMatrixWorld();
  const d = roomDetail(room, "desk", eye);
  let panel = d.laptop;
  d.open(panel);
  for (let j = 0; j < 4; j++) {
    const [, , width, height] = tiles[panel.tile];
    const m = room.matrixWorld.clone().multiply(panel.transform);
    assert.equal(d.word(new T.Vector2()), undefined);
    for (const aspect of [320 / 844, 1, 1366 / 820, 844 / 390]) {
      const v = d.render(0, aspect, true);
      const pick = (x, y) => {
        const p = new T.Vector3(
          (x - 3) / (width - 6) - 0.5,
          0.5 - (y - 3) / (height - 6),
          0,
        )
          .applyMatrix4(m)
          .project(v);
        return d.word(new T.Vector2(p.x, p.y));
      };
      assert.equal(pick(7, 7), undefined);
      assert.equal(pick(-10, 71), undefined);
      for (let i = 0; i < 3; i++) {
        if (panel.tile === "code") {
          const next = (d.row + 1) % 3;
          assert.equal(pick(76, 73), next);
          d.query(next);
        } else {
          const [x, y] = {
            graph: [172, 43 + i * 40],
            notes: [30, 55 + i * 24],
            board: [54, 119 + i * 39],
          }[panel.tile];
          assert.equal(pick(x, y), i, panel.tile + " row " + i);
          d.query(i);
        }
      }
    }
    panel = d.step(1);
  }
  d.close();
  d.render(0, 1, true);
  disposeScene(room);
});

test("close-up textures use the existing atlas UVs and preserve the words on the surface", () => {
  const { tiles, roomSheet } = require("./.compiled/room-art-sheets.js");
  const original = global.document;
  const lines = [];
  const mock = new Proxy(
    {
      fillText: (line) => lines.push(line),
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
    },
    { get: (obj, key) => obj[key] ?? (() => {}) },
  );
  global.document = { createElement: () => ({ getContext: () => mock }) };
  try {
    const atlas = roomSheet("desk");
    const words = new Set(lines);
    atlas.dispose();
    for (const tile of ["board", "code", "graph", "notes"]) {
      lines.length = 0;
      const insert = roomSheet("desk", tile);
      const [left, top, width, height] = tiles[tile];
      assert.ok(lines.length > 0 && lines.every((line) => words.has(line)));
      assert.equal(insert.image.width, 1024);
      assert.equal(insert.image.height / insert.image.width, height / width);
      insert.updateMatrix();
      for (const x of [0.06, 0.57, 0.93])
        for (const y of [0.09, 0.44, 0.83]) {
          const uv = new T.Vector2(
            (left + x * width) / 1024,
            1 - (top + y * height) / 1024,
          );
          insert.transformUv(uv);
          assert.ok(Math.abs(uv.x - x) < 1e-6 && Math.abs(uv.y - y) < 1e-6);
        }
      insert.dispose();
    }
  } finally {
    if (original) global.document = original;
    else delete global.document;
  }
});
