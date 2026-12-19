const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { libraryCarousel } = require("./.compiled/library-carousel.js");
const { roomInterior } = require("./.compiled/room-interior.js");
const { roomDetail } = require("./.compiled/room-detail.js");
const { disposeScene, visibleHit } = require("./.compiled/parts.js");
const { entranceYaw } = require("./.compiled/atlas.js");
const site = require("./.compiled/zones.js").zones.find(
  (z) => z.id === "plaza",
);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " vs " + b);
const point = (o, c) => {
  const p = o.getWorldPosition(new T.Vector3()).project(c);
  return new T.Vector2(p.x, p.y);
};
function mount(t, n = 5) {
  const globals = {
    document: global.document,
    innerWidth: global.innerWidth,
    innerHeight: global.innerHeight,
  };
  global.innerWidth = 1280;
  global.innerHeight = 800;
  global.document = {
    createElement() {
      const lines = [];
      const brush = new Proxy(
        {
          fillText: (s) => lines.push(s),
          measureText: (s) => ({ width: 18 * s.length }),
          createLinearGradient: () => ({ addColorStop() {} }),
        },
        { get: (o, k) => o[k] ?? (() => {}) },
      );
      return { getContext: () => brush, lines };
    },
  };
  t.after(() => Object.assign(global, globals));
  const room = roomInterior("plaza", new T.Texture());
  const scene = new T.Scene();
  scene.add(room);
  room.position.set(site.x, 0.42, site.z);
  room.rotation.y = entranceYaw(site);
  const eye = new T.PerspectiveCamera(68, 1, 0.1, 200);
  function pose(aspect, x = 0, z = 1.54) {
    eye.aspect = aspect;
    eye.position.copy(room.localToWorld(new T.Vector3(x, 1.655, z)));
    eye.lookAt(room.localToWorld(new T.Vector3(0, 1.266, -0.86)));
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
  }
  const detail = roomDetail(room, "plaza", eye);
  const list = (count) =>
    Array.from({ length: count }, (_, i) => ({
      slug: i < 5 ? "original-" + i : "community:" + i,
      title: "Title" + i,
      minutes: i + 1,
      ...(i >= 5 ? { storyId: i, author: "visitor" } : {}),
    }));
  let entries = list(n);
  const shelf = libraryCarousel(
    scene,
    room,
    eye,
    () => entries,
    () => {},
  );
  const faces = [];
  shelf.root.traverse((o) => {
    if (o.isMesh && o.material.map) faces.push(o);
  });
  const face = (offset) =>
    faces.find((o) => o.parent.visible && o.parent.userData.volume === offset);
  const render = (dt = 1 / 60, reduce = false) => {
    const view = shelf.render(dt, eye.aspect, reduce);
    scene.updateMatrixWorld(true);
    return view;
  };
  const update = (count, title) => {
    entries = list(count);
    if (title) entries[0].title = title;
    shelf.sync();
  };
  pose(1.6);
  scene.updateMatrixWorld(true);
  t.after(() => {
    shelf.dispose();
    disposeScene(room);
  });
  return { shelf, scene, room, eye, detail, faces, face, render, pose, update };
}

test("the library window exposes only printed jackets, in the same positions as the first indoor frame", (t) => {
  const { room, scene, eye } = mount(t);
  const { libraryIndex } = require("./.compiled/library-carousel.js");
  for (const count of [0, 1, 5, 8, 12]) {
    const list = Array.from({ length: count }, (_, i) => ({
      title: "Art " + i,
      slug: "book-" + i,
      minutes: 3,
    }));
    const work = libraryIndex(room, () => list);
    let calls = 0;
    while (!work.advance()) assert.ok(++calls < 30);
    const drum = work.finish();
    const positions = () => {
      drum.root.updateWorldMatrix(true, true);
      const a = [];
      drum.root.traverseVisible((m) => {
        if (m.material?.map) {
          assert.ok(m.material.map.version > 1);
          a.push([
            m.parent.userData.volume,
            m.material.map.version,
            ...m.matrixWorld.elements,
          ]);
        }
      });
      return a;
    };
    const before = positions();
    assert.equal(before.length, Math.min(count, 8));
    const visit = libraryCarousel(
      scene,
      room,
      eye,
      () => list,
      () => {},
      undefined,
      work,
    );
    assert.deepEqual(positions(), before);
    visit.dispose();
  }
});

test("a retained carousel reprints an edited entry with the same slug and index", (t) => {
  const { face, update } = mount(t);
  const paper = face(0).material.map;
  const before = paper.version;
  update(5, "Updated");
  assert.equal(face(0).material.map, paper);
  assert.ok(paper.version > before);
  assert.ok(paper.image.lines.includes("Updated"));
});
test("both side jackets and the front cover can be selected from the aisle and at the reading gate", (t) => {
  const { room, eye, detail, face, shelf, render, pose } = mount(t);
  for (const aspect of [320 / 844, 1, 16 / 9, 844 / 390]) {
    pose(aspect);
    for (const j of [-1, 0, 1])
      assert.deepEqual(detail.pick(point(face(j), eye)), { volume: j });
    for (const panel of room.getObjectByName("print").userData.panels) {
      const p = new T.Vector3().setFromMatrixPosition(panel.transform);
      room.localToWorld(p).project(eye);
      assert.equal(detail.pick(new T.Vector2(p.x, p.y))?.tile, panel.tile);
      detail.open(panel);
      const view = detail.render(0, aspect, true);
      const ray = new T.Raycaster();
      for (const a of [-0.499, 0.499])
        for (const b of [-0.499, 0.499]) {
          const target = new T.Vector3(a, b, 0).applyMatrix4(panel.transform);
          room.localToWorld(target).project(view);
          ray.setFromCamera(new T.Vector2(target.x, target.y), view);
          const hit = ray.intersectObject(room, true).find(visibleHit);
          assert.ok(
            hit.object.name === "print" &&
              Math.abs(hit.faceIndex - panel.face) <= 1,
            panel.tile + " corner hidden",
          );
        }
      detail.close();
      detail.render(0, aspect, true);
    }
    assert.ok(shelf.open());
    const view = render(0, true);
    assert.ok(shelf.ready && !shelf.moving);
    for (const j of [-1, 0, 1]) {
      const p = point(face(j), view);
      assert.ok(p.length() < 1);
      assert.equal(shelf.pick(p), j);
    }
    shelf.close();
    render(0, true);
    assert.ok(!shelf.active);
  }
});
test("the lens clears the desk, frames the cover, and reverses to the same walking pose", (t) => {
  const { eye, shelf, render, pose, face } = mount(t);
  for (const aspect of [320 / 844, 1, 16 / 9])
    for (const x of [-1.68, 0, 1.68]) {
      pose(aspect, x, -0.39);
      const initial = eye.matrixWorld.clone(),
        projection = eye.projectionMatrix.clone();
      shelf.open();
      const start = render(0);
      assert.ok(start.matrixWorld.equals(initial));
      for (let i = 1; i <= 68; i++) {
        const view = render();
        if (i < 25) continue;
        for (const a of [-0.1022, 0.1022])
          for (const b of [-0.1392, 0.1392]) {
            const v = face(0)
              .localToWorld(new T.Vector3(a, b, 0))
              .project(view);
            assert.ok(
              Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.96 && Math.abs(v.z) < 1,
            );
          }
      }
      shelf.close();
      let view;
      for (let i = 0; i < 50; i++) view = render();
      assert.ok(!shelf.moving && !shelf.active);
      assert.ok(
        view.matrixWorld.equals(initial) && eye.matrixWorld.equals(initial),
      );
      assert.ok(view.projectionMatrix.equals(projection));
      shelf.open(-1);
      render(0.06);
      shelf.close();
      render(0.06);
      assert.ok(!shelf.active);
    }
});

test("the index retracts before rotation, the pinions mesh, and rapid reversals preserve the pose", (t) => {
  const { room, shelf, render, faces, face } = mount(t);
  const rotor = room.getObjectByName("Library index wheel");
  const gears = room.getObjectsByProperty("name", "Library pinion");
  assert.equal(gears.length, 2);
  shelf.open();
  render(0, true);
  const first = face(0);
  near(first.parent.position.z, 0.389);
  shelf.advance(1);
  render(0.065);
  assert.ok(first.parent.position.z < 0.389);
  near(rotor.rotation.y, 0);
  const check = () => {
    for (const gear of gears)
      near(gear.rotation.y, Math.PI / 16 - 4 * rotor.rotation.y);
    if (Math.abs(Math.sin(4 * rotor.rotation.y)) > 0.000001) {
      for (const f of faces) near(f.parent.position.z, 0.291);
    }
  };
  for (let i = 0; i < 10; i++) {
    render();
    check();
  }
  const saved = rotor.rotation.y;
  assert.ok(shelf.advance(-1));
  render(0);
  near(rotor.rotation.y, saved);
  for (let i = 0; i < 50; i++) {
    render();
    check();
  }
  assert.equal(shelf.index, 0);
  assert.equal(first, face(0));
  assert.ok(shelf.ready);
  for (let i = 0; i < 12; i++) shelf.advance(-1);
  for (let i = 0; i < 55; i++) {
    render();
    check();
  }
  assert.ok(shelf.ready);
  assert.equal(shelf.index, 1);
  near(rotor.rotation.y, Math.PI);
  near(face(0).parent.position.z, 0.389);
});

test("eight slots cover a late public batch, wrap in both directions and retain the current slug", (t) => {
  const { shelf, faces, face, render, update } = mount(t, 0);
  assert.equal(shelf.open(), false);
  update(1);
  assert.ok(shelf.open());
  render(0, true);
  assert.ok(!shelf.advance(1));
  update(5);
  shelf.advance(-1);
  render(0, true);
  assert.equal(shelf.entry.slug, "original-4");
  update(105);
  assert.equal(shelf.entry.slug, "original-4");
  assert.equal(faces.length, 8);
  let draws = 0,
    tris = 0;
  shelf.root.traverseVisible((o) => {
    if (o.isMesh) {
      draws++;
      tris +=
        (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    }
  });
  assert.ok(draws <= 24 && tris < 10500);
  for (const direction of [1, -1]) {
    for (let i = 0; i < 108; i++) {
      const adjacent = face(direction);
      const version = adjacent.material.map.version;
      const n = (shelf.index + direction + 105) % 105;
      assert.ok(shelf.advance(direction));
      render(0, true);
      assert.equal(n, shelf.index);
      assert.equal(face(0), adjacent);
      assert.equal(adjacent.material.map.version, version);
      const lines = adjacent.material.map.image.lines;
      assert.ok(lines.slice(-5).includes("Title" + n));
      if (n >= 5) assert.ok(lines.slice(-5).includes("@visitor"));
    }
  }
});

test("the selected jacket enters the real paper carriage, survives resize, and returns for the next book", (t) => {
  const { shelf, scene, face, pose, render } = mount(t);
  const attrs = new Set();
  const node = {
    closest: () => null,
    querySelector: () => null,
    toggleAttribute: (k, on) => (on ? attrs.add(k) : attrs.delete(k)),
    hasAttribute: (k) => attrs.has(k),
    getBoundingClientRect: () => ({
      x: 0.05 * innerWidth,
      y: 0.09 * innerHeight,
      width: 0.9 * innerWidth,
      height: 0.82 * innerHeight,
    }),
  };
  shelf.open();
  render(0, true);
  const first = shelf.read();
  assert.equal(first.library, true);
  assert.ok(!shelf.advance(1));
  shelf.putBack();
  render(0.04);
  assert.ok(!shelf.reading);
  for (const [w, h] of [
    [1280, 800],
    [390, 844],
    [844, 390],
  ]) {
    global.innerWidth = w;
    global.innerHeight = h;
    pose(w / h);
    shelf.advance(1);
    const view = render(0, true);
    const selected = face(0);
    const initial = selected.matrixWorld.clone();
    const camera = view.matrixWorld.clone();
    const port = shelf.read();
    assert.equal(port, first);
    port.attach(node);
    const carrier = scene.getObjectByName("Archive reading carriage");
    const borrowed = carrier.children.find(
      (o) => o.material === selected.material,
    );
    assert.ok(borrowed);
    render(0);
    assert.ok(!selected.visible && carrier.visible);
    const sheet = carrier.children[0];
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const old = new T.Vector3(0.1022 * a, 0.1392 * b, 0).applyMatrix4(
          initial,
        );
        const now = sheet.localToWorld(new T.Vector3(0.274 * a, 0.371 * b, 0));
        assert.ok(old.distanceTo(now) < 1e-7);
      }
    for (let i = 0; i < 18; i++) {
      const view = render(0.07);
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const p = sheet
            .localToWorld(new T.Vector3(0.274 * a, 0.371 * b, 0))
            .project(view);
          assert.ok(
            Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1,
          );
          if (i === 17) {
            near(p.x, 0.9 * a);
            near(p.y, 0.82 * b);
          }
        }
    }
    assert.ok(shelf.readable && !shelf.moving && !node.inert);
    shelf.putBack();
    render(0.07);
    shelf.read();
    // Returning is faster than picking up. A reversal must keep the DOM
    // inert until the slower forward stroke seats the paper again.
    render(0.07);
    assert.ok(node.inert);
    render(0.07);
    assert.ok(!node.inert);
    shelf.putBack();
    const back = render(0, true);
    assert.ok(!shelf.reading && !carrier.visible && selected.visible);
    assert.ok(selected.matrixWorld.equals(initial));
    assert.ok(back.matrixWorld.equals(camera));
  }
  assert.equal(
    scene.getObjectsByProperty("name", "Archive reading carriage").length,
    1,
  );
});

test("shelf state cancels a pending pickup, keeps a stationary selection, and opens exactly once", (t) => {
  const { librarySession } = require("./.compiled/library-session.js");
  const { shelf, render, face, update } = mount(t);
  let focus = 0,
    selection = null,
    paused = false;
  const calls = [],
    cues = [];
  const reader = {
    active: false,
    open() {
      if (shelf.browsing) return false;
      this.active = true;
      calls.push(shelf.entry.slug);
      return true;
    },
    afterFrame() {},
  };
  const display = {
    focus() {
      focus++;
    },
    getBoundingClientRect: () => ({
      left: 13,
      top: 25,
      width: 800,
      height: 500,
    }),
  };
  const controls = librarySession(
    shelf,
    display,
    reader,
    () => !paused,
    (i) => (selection = i),
    (cue) => cues.push(cue),
  );
  function frame(reduce = false) {
    const view = render(0.06, reduce);
    controls.afterFrame();
    return view;
  }
  controls.open(0);
  frame();
  controls.close();
  frame(true);
  assert.equal(selection, null);
  assert.equal(focus, 1);
  assert.equal(calls.length, 0);
  // F opens the selector only. A side jacket rotates to the gate.
  assert.ok(controls.open());
  let view = frame(true);
  const touch = (offset) => {
    const p = point(face(offset), view);
    controls.pick(13 + (1 + p.x) * 400, 25 + (1 - p.y) * 250);
  };
  touch(1);
  assert.equal(selection, 1);
  controls.read();
  frame();
  controls.step(1);
  view = frame(true);
  assert.equal(selection, 2);
  assert.equal(calls.length, 0);
  paused = true;
  touch(0);
  controls.read();
  controls.step(-1);
  assert.equal(selection, 2);
  assert.equal(calls.length, 0);
  paused = false;
  touch(0);
  controls.read();
  controls.step(-1);
  controls.close();
  assert.deepEqual(calls, ["original-2"]);
  assert.ok(shelf.active);
  reader.active = false;
  controls.close();
  frame(true);
  // A direct tap on a parked cover requests reading on arrival.
  update(105);
  assert.ok(controls.open(-1));
  for (let i = 0; i < 24; i++) frame();
  assert.deepEqual(calls, ["original-2", "original-1"]);
  assert.equal(selection, 1);
  assert.equal(cues.filter((c) => c === "pawl").length, 2);
});
