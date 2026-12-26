const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  pavilionStream,
  nearbyPavilion,
} = require("./.compiled/pavilion-stream");
const sheets = require("./.compiled/room-art-sheets");
const { zones } = require("./.compiled/zones");
const { landing, entranceYaw } = require("./.compiled/atlas");
const { disposeScene } = require("./.compiled/parts");
const site = (id) => zones.find((s) => s.id === id);
const hub = site("core");

const kit = require("./.compiled/room-kit");
const { roomLoader, roomSource } = require("./.compiled/room-loader");
test.before(() =>
  Promise.all(["desk", "lab", "plaza", "sky"].map(roomSource.load)),
);
function setup(t, launch, shutters, reading, source = roomSource, view = {}) {
  const scene = new T.Scene(),
    sky = new T.Group(),
    loc = site("sky");
  sky.position.set(loc.x, 0, loc.z);
  sky.rotation.y = entranceYaw(loc);
  const jobs = [],
    painted = [],
    freed = [],
    bindings = [];
  t.mock.method(sheets, "roomSheet", (id) => {
    painted.push(id);
    const atlas = new T.Texture();
    atlas.addEventListener("dispose", () => freed.push(id));
    return atlas;
  });
  const stream = pavilionStream(
    scene,
    sky,
    6,
    (m) => bindings.push(m),
    () => {},
    (fn) => {
      // An unrestricted idle period behaves like the original single job.
      // A deadline of zero makes each callback yield at its first checkpoint.
      const job = { run: (until = Infinity) => fn(until) };
      jobs.push(job);
      return () => {
        job.cancelled = true;
      };
    },
    launch,
    shutters,
    reading,
    source,
    view.display,
    view.prime,
  );
  t.after(() => {
    stream.dispose();
    disposeScene(scene);
  });
  return { scene, jobs, painted, freed, bindings, stream };
}
test("a frame taking over unfinished island work never duplicates a late idle callback", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => (now += 10));
  const { stream, jobs, painted, freed, list } = workers(t);
  stream.prepare("desk");
  list[0].onmessageerror();
  for (let frame = 0; frame < 100 && !stream.ready; frame++) {
    const old = jobs.shift();
    assert.ok(old && !old.cancelled);
    stream.advance(1 / 60);
    assert.ok(old.cancelled);
    old.run();
    assert.ok(jobs.length <= 1);
  }
  assert.ok(stream.ready);
  assert.deepEqual(painted, ["desk"]);
  const local = stream.enter("desk");
  assert.ok(local.lectern);
  stream.park("desk", local);
  stream.approach(hub);
  assert.deepEqual(freed, ["desk"]);
});

test("crossing islands cancels stale door steps even when their callbacks are delivered late", (t) => {
  let progress = 0,
    visits = 0;
  const shutters = Object.assign(
    () => {
      visits++;
    },
    {
      evict() {
        progress = 0;
      },
      prepare() {
        return ++progress === 3;
      },
    },
  );
  const { jobs, stream, bindings } = setup(t, undefined, shutters);
  stream.approach(landing(site("sky")));
  jobs.shift().run();
  assert.equal(progress, 1);
  stream.approach(hub);
  for (const step of jobs.splice(0)) {
    assert.ok(step.cancelled);
    step.run();
  }
  assert.equal(progress, 0);
  assert.equal(bindings.length, 0);
  stream.approach(landing(site("sky")));
  const visit = stream.enter("sky");
  assert.equal(visits, 1);
  assert.ok(visit.dome);
  for (const step of jobs.splice(0)) {
    assert.ok(step.cancelled);
    step.run();
  }
  assert.equal(progress, 0);
});
test("the well and spawn request no room, each landing prepares only its own island", () => {
  for (const id of ["desk", "sky", "plaza", "lab"]) {
    const stop = site(id);
    assert.equal(nearbyPavilion(landing(stop)), id);
    assert.equal(nearbyPavilion(hub, id), undefined);
  }
  assert.equal(nearbyPavilion({ x: 0, z: 11 }), undefined);
  for (const {
    x,
    z,
    start,
    length,
    radius,
    site,
  } of require("./.compiled/archipelago").bridges) {
    const bank = (d) => ({ x: x * (start + d), z: z * (start + d) });
    assert.equal(nearbyPavilion(bank(-0.5)), undefined);
    assert.equal(nearbyPavilion(bank(-0.4)), site.id);
    assert.equal(nearbyPavilion(bank(-2.4), site.id), site.id);
    assert.equal(nearbyPavilion(bank(-2.6), site.id), undefined);
    assert.equal(nearbyPavilion(bank(length)), site.id);
    for (let i = 0; i < 36; i++) {
      const angle = (i * Math.PI) / 18;
      const point = {
        x: site.x + (radius - 0.1) * Math.cos(angle),
        z: site.z + (radius - 0.1) * Math.sin(angle),
      };
      assert.equal(nearbyPavilion(point), site.id);
    }
  }
});
test("a U-turn or fast travel discards unfinished sheets, including stale callbacks", (t) => {
  const { stream, jobs, painted, freed, bindings } = setup(t);
  stream.approach(hub);
  assert.equal(jobs.length, 0);
  stream.approach(landing(site("desk")));
  stream.approach(hub);
  assert.ok(jobs[0].cancelled);
  jobs[0].run();
  assert.deepEqual(painted, []);
  stream.approach(landing(site("sky")));
  jobs[1].run();
  stream.approach(landing(site("lab")));
  assert.ok(jobs[2].cancelled);
  jobs[2].run();
  assert.equal(bindings.length, 0);
  assert.deepEqual(freed, ["sky"]);
  jobs[3].run();
  const local = stream.enter("lab");
  jobs[4].run();
  assert.ok(local.room.getObjectByName("print"));
  assert.deepEqual(painted, ["sky", "lab"]);
  stream.approach(hub);
  assert.deepEqual(freed, ["sky"]);
  disposeScene(local.room);
  assert.deepEqual(freed, ["sky", "lab"]);
});
test("closing a late visit cannot replace the next island or bring an evicted room back", (t) => {
  const { stream, freed, scene } = setup(t);
  const old = stream.enter("desk");
  scene.add(old.room);
  stream.approach(landing(site("lab")));
  stream.park("desk", old);
  assert.equal(old.room.parent, null);
  assert.deepEqual(freed, ["desk"]);
  const lab = stream.enter("lab");
  stream.park("lab", lab);
  assert.ok(stream.enter("lab") === lab);
  stream.park("lab", lab);
  stream.dispose();
  assert.deepEqual(freed, ["desk", "lab"]);
});
test("a U-turn discards the partial furniture buffers and a late job cannot furnish a new island", (t) => {
  const { stream, jobs, freed, bindings, painted, scene } = setup(t);
  for (const id of ["desk", "plaza", "lab", "sky"]) {
    stream.approach(landing(site(id)));
    jobs.shift().run();
    for (let step = 0; step < 6; step++) jobs.shift().run(0);
    const stale = jobs.shift();
    assert.equal(scene.getObjectByName("Interior · " + id), undefined);
    assert.deepEqual(bindings, []);
    stream.approach(hub);
    assert.ok(stale.cancelled);
    assert.deepEqual(freed, painted);
    stale.run();
    assert.equal(jobs.length, 0);
  }
  assert.deepEqual(freed, ["desk", "plaza", "lab", "sky"]);
});

test("F resumes the same partly stamped furniture and keeps the four finished draws", (t) => {
  const { stream, jobs, freed, painted } = setup(t);
  const tools = require("./.compiled/room-art-batch");
  const build = t.mock.method(tools, "furnishing");
  for (const id of ["desk", "plaza", "lab", "sky"]) {
    stream.approach(landing(site(id)));
    jobs.shift().run();
    for (let step = 0; step < 5; step++) jobs.shift().run(0);
    const stale = jobs.shift();
    const count = build.mock.callCount();
    assert.equal(count, painted.length);
    const local = stream.enter(id);
    assert.equal(build.mock.callCount(), count);
    assert.ok(stale.cancelled);
    stale.run();
    assert.equal(jobs.length, 0);
    for (const name of ["print", "light", "metal", "paint"])
      assert.ok(local.room.getObjectByName(name).geometry.index.count > 0);
    assert.equal(
      local.room.getObjectByName("print").material.map,
      build.mock.calls.at(-1).arguments[0],
    );
    if (!local.dome) stream.park(id, local);
    stream.approach(hub);
    assert.deepEqual(freed, painted);
  }
});

test("only a detached local room is prepared, F takes it and cancellation frees the next one", (t) => {
  const { stream, jobs, painted, freed, scene } = setup(t);
  stream.approach(landing(site("plaza")));
  jobs[0].run();
  jobs[1].run();
  assert.equal(scene.getObjectByName("print"), undefined);
  const local = stream.enter("plaza");
  assert.deepEqual(painted, ["plaza"]);
  disposeScene(local.room);
  stream.approach(landing(site("plaza")));
  assert.equal(jobs.length, 3);
  assert.ok(jobs[2].cancelled);
  stream.approach(landing(site("desk")));
  jobs[3].run();
  jobs[4].run();
  stream.dispose();
  assert.deepEqual(freed, ["plaza", "desk"]);
});
test("evicting the observatory retains its two-draw outline and restores the parked angle on immediate F", (t) => {
  const { stream, jobs, painted, freed, scene } = setup(t);
  const orbs = scene.getObjectByName("Parked planets");
  assert.ok(orbs);
  assert.equal(scene.getObjectByName("print"), undefined);
  stream.approach(landing(site("sky")));
  jobs[0].run();
  jobs[1].run();
  const local = stream.enter("sky");
  const instrument = local.dome.enter();
  instrument.update(1, 2.2, 1, false, 2.27);
  local.dome.leave();
  const bodies = (g) =>
    g.model.children
      .filter((c) => Number.isInteger(c.userData.topic))
      .map((c) => c.position.clone());
  const before = bodies(instrument);
  stream.approach(hub);
  assert.equal(scene.getObjectByName("Parked planets"), orbs);
  assert.ok(orbs.parent.visible);
  assert.equal(scene.getObjectByName("Brass observatory"), undefined);
  assert.deepEqual(freed, ["sky"]);
  const again = stream.enter("sky");
  const next = again.dome.enter();
  assert.notEqual(next, instrument);
  bodies(next).forEach((v, i) => assert.ok(v.distanceTo(before[i]) < 1e-6));
  assert.deepEqual(painted, ["sky", "sky"]);
  again.dome.leave();
});
function workers(t, reading, source, view) {
  const list = [];
  const original = global.document;
  const noop = () => {};
  const brush = new Proxy(
    {
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      measureText: () => ({ width: 12 }),
    },
    { get: (o, k) => o[k] ?? noop },
  );
  global.document = {
    createElement: () => ({
      getContext: (k) => (k === "bitmaprenderer" ? null : brush),
    }),
  };
  t.after(() => {
    if (original) global.document = original;
    else delete global.document;
  });
  const launch = () => {
    const painter = {
      postMessage(query) {
        this.id = query.id;
        this.reply = this.onmessage;
      },
      terminate() {
        this.stopped = true;
      },
    };
    list.push(painter);
    return painter;
  };
  const state = setup(t, launch, undefined, reading, source, view);
  function finish(painter = list.at(-1)) {
    const image = {
      width: 1024,
      height: 1024,
      close() {
        this.closed = true;
      },
    };
    const maps =
      painter.id === "sky"
        ? Array.from({ length: 7 }, () => new Uint8Array(256 * 128 * 4))
        : undefined;
    const glass =
      painter.id === "lab" ? new Uint8Array(1536 * 448 * 4) : undefined;
    painter.reply({ data: { image, glass, maps } });
    assert.ok(painter.stopped && image.closed);
    return glass;
  }
  return { ...state, finish, list };
}

test("a bridge links the complete room once without drawing it or changing the lamp", (t) => {
  const { primePavilion } = require("./.compiled/plaza-shade");
  const { bridges } = require("./.compiled/archipelago");
  const camera = new T.PerspectiveCamera();
  const linked = [], shown = [];
  const renderer = {
    info: { programs: [] },
    getContext: () => ({ isContextLost: () => false }),
    compile(batch, lens, rig) {
      assert.equal(lens, camera);
      assert.equal(rig, scene);
      assert.ok(batch.children.length > 4);
      const room = bindings.at(-1);
      assert.equal(room.parent, null);
      assert.ok(batch.children.includes(room.getObjectByName("print")));
      for (const leaf of batch.children) {
        assert.ok(leaf.isMesh && !leaf.children.length);
        for (let node = leaf; node !== room; node = node.parent)
          assert.ok(node.visible);
      }
      linked.push(room);
      return new Set(batch.children.flatMap((leaf) => leaf.material));
    },
    initTexture(map) {
      assert.ok(map.isCanvasTexture);
    },
  };
  const { stream, scene, jobs, finish, bindings } = workers(t, undefined, undefined, {
    prime: (room) => primePavilion(renderer, scene, camera, room),
    display(id, room) {
      shown.push(room);
      scene.add(room);
      return () => room.removeFromParent();
    },
  });
  for (const { site, x, z, start } of bridges) {
    if (site.id === "sky") continue;
    const bridge = { x: x * (start + 1), z: z * (start + 1) };
    const count = linked.length;
    stream.approach(bridge);
    finish();
    jobs.shift().run();
    stream.approach(hub);
    while (jobs.length) jobs.shift().run();
    assert.equal(linked.length, count);

    stream.approach(bridge);
    finish();
    while (jobs.length) jobs.shift().run();
    stream.approach(bridge);
    assert.ok(stream.ready);
    stream.cachePrograms({ hasFrame: false, drained: false });
    assert.equal(linked.length, count, "leave the first walk frame alone");
    stream.cachePrograms({ hasFrame: true, drained: false });
    stream.cachePrograms({ hasFrame: true, drained: true });
    assert.equal(linked.length, count + 1);
    assert.equal(shown.length, count);
    stream.approach(landing(site));
    stream.approach(bridge);
    stream.approach(landing(site));
    assert.equal(shown.length, count + 1);
    const visit = stream.enter(site.id);
    assert.equal(visit.room, linked[count]);
    assert.equal(visit.room, shown[count]);
    assert.equal(visit.room.parent, scene);
    stream.park(site.id, visit);
    stream.approach(hub);
    assert.equal(visit.room.parent, null);
  }
  assert.equal(linked.length, 3);
  stream.approach(landing(site("desk")));
  finish();
  while (jobs.length) jobs.shift().run();
  assert.equal(shown.length, 4);
  assert.equal(linked.length, 3);
  renderer.getContext = () => ({ isContextLost: () => true });
  primePavilion(renderer, scene, camera, shown.at(-1));
  assert.equal(linked.length, 3);
});

test("the bridge warms only furniture, then prints one page per free path frame", (t) => {
  const { primePavilion } = require("./.compiled/plaza-shade");
  const { bridges } = require("./.compiled/archipelago");
  const { x, z, start, length } = bridges.find((b) => b.site.id === "desk");
  const bridge = { x: x * (start + 1), z: z * (start + 1) };
  const bank = { x: x * (start + 0.8 * length), z: z * (start + 0.8 * length) };
  const camera = new T.PerspectiveCamera(), sent = [], shown = [], disposed = [];
  const renderer = {
    info: { programs: [] }, // all programs already linked
    getContext: () => ({ isContextLost: () => false }),
    compile: (batch) => new Set(batch.children.flatMap((leaf) => leaf.material)),
    initTexture(map) {
      sent.push(map);
      map.addEventListener("dispose", () => disposed.push(map));
    },
  };
  const { stream, scene, jobs, finish, bindings } = workers(t, undefined, undefined, {
    prime: (room) => primePavilion(renderer, scene, camera, room),
    display(id, room) {
      shown.push(room);
      return () => {};
    },
  });
  const available = { hasFrame: true, drained: true };
  const target = site("desk");
  const path = (r) => ({ x: target.x - r * x, z: target.z - r * z });
  for (const count of [3, 2, 1, 0]) {
    stream.approach(bridge);
    finish();
    while (jobs.length) jobs.shift().run();
    assert.ok(stream.ready);
    const before = sent.length;
    stream.cachePrograms({ hasFrame: false, drained: true });
    stream.cachePrograms(available); // link only
    const room = bindings.at(-1);
    const far = { hasFrame: true, get drained() { assert.fail("unnecessary poll"); } };
    stream.cachePrograms(far);
    assert.equal(sent.length, before);
    stream.approach(bank);
    for (let i = 0; i < count; i++) {
      stream.cachePrograms({ hasFrame: true, drained: false });
      assert.equal(sent.length, before + i, "busy GPU");
      stream.cachePrograms(available);
      assert.equal(sent.length, before + i + 1);
      if (i === 0) {
        stream.approach(bridge);
        stream.cachePrograms(far);
        stream.approach(bank);
        stream.cachePrograms(available);
        stream.approach(path(31));
        stream.cachePrograms(available);
        assert.equal(room.getObjectByName("Studio lectern"), undefined);
        assert.equal(sent.length, before + 1, "no page upload on the bridge");
        if (count > 1) {
          stream.approach(path(23));
          while (jobs.length) jobs.shift().run();
          assert.ok(room.getObjectByName("Studio lectern"));
          stream.cachePrograms(available); // link hidden detail
        }
      } else {
        stream.approach(path(26));
        stream.cachePrograms(far);
        stream.approach(path(22));
      }
    }
    if (count === 3) {
      stream.cachePrograms(available);
      const maps = sent.slice(before);
      assert.equal(new Set(maps).size, 3);
      assert.equal(maps[0], room.getObjectByName("print").material.map);
      assert.deepEqual(maps.slice(1).map((m) => [m.image.width, m.image.height]),
        [[768, 1040], [768, 1040]]);
    }
    if (count !== 1 && count !== 2) {
      stream.approach(landing(site("desk")));
      assert.equal(shown.at(-1), room);
      stream.cachePrograms(available);
    }
    stream.approach(hub);
    stream.cachePrograms(available);
    assert.equal(sent.length, before + count, "never upload after the corresponding reveal or eviction");
    assert.deepEqual(new Set(disposed), new Set(sent));
    assert.equal(disposed.length, sent.length);
  }
});

test("one open book behind glass, with stable boards, hysteresis and immediate F takeover", (t) => {
  const { bridges } = require("./.compiled/archipelago");
  const { x, z, site } = bridges.find((b) => b.site.id === "desk");
  const path = (r) => ({ x: site.x - r * x, z: site.z - r * z });
  let room;
  const { stream, scene, jobs, finish } = workers(t, undefined, undefined, {
    display(_, node) {
      room = node;
      node.position.set(site.x, 0.5, site.z);
      node.rotation.y = entranceYaw(site);
      scene.add(node);
      return () => node.removeFromParent();
    },
  });
  const visible = () => {
    const meshes = [];
    room.traverseVisible((item) => {
      if (item.isMesh) meshes.push(item);
    });
    return meshes;
  };
  for (const steps of [0, 2, 100]) {
    stream.approach(path(41));
    finish();
    while (jobs.length) jobs.shift().run();
    stream.approach(path(32));
    const stand = room.getObjectByName("Window lectern");
    const [book] = stand.children;
    assert.equal(stand.children.length, 1);
    assert.ok(visible().includes(book));
    assert.equal(book.geometry.index.count / 3, 144);
    assert.equal(book.material.map, null);
    assert.ok(book.geometry.attributes.color.normalized);
    assert.equal(room.getObjectByName("Studio lectern"), undefined);
    const total = visible().length;
    stream.approach(path(23));
    for (let i = 0; i < steps && jobs.length; i++) jobs.shift().run();
    assert.equal(visible().length, total, "no partial bindings");
    if (steps === 100) {
      for (const [r, near] of [[16, false], [14, true], [17, true], [19, false]]) {
        stream.approach(path(r));
        assert.equal(visible().includes(book), !near);
        assert.equal(visible().length, total + (near ? 20 : 0));
      }
    }
    const local = stream.enter("desk");
    const existing = room.getObjectByName("Studio lectern");
    local.journal ??= local.lectern.finish();
    if (existing) assert.equal(existing, local.journal.root);
    while (jobs.length) jobs.shift().run();
    assert.equal(visible().length, total + 20);
    assert.ok(!visible().includes(book));
    assert.equal(room.getObjectsByProperty("name", "Studio lectern").length, 1);
    room.updateWorldMatrix(true, true);
    const sides = room.getObjectsByProperty("name", "journal-author");
    assert.equal(sides.length, 2);
    for (const [i, panel] of sides.entries()) {
      const point = new T.Vector3((i ? 1 : -1) * 0.302 + 0.275, 0.372, 0.1045);
      panel.localToWorld(point);
      const packed = book.geometry.attributes.position;
      const v = new T.Vector3();
      let error = Infinity;
      for (let k = 0; k < packed.count; k++)
        error = Math.min(error, book.localToWorld(v.fromBufferAttribute(packed, k)).distanceTo(point));
      assert.ok(error < 1e-6, "ivory block stays on the same hinge");
    }
    let released = 0;
    book.geometry.addEventListener("dispose", () => released++);
    stream.park("desk", local);
    stream.approach(path(26));
    assert.ok(visible().includes(book));
    stream.approach(hub);
    assert.equal(released, 1);
  }
});

test("bridge queues a shared print once, skips hidden slots and stops on context loss", () => {
  const { primePavilion } = require("./.compiled/plaza-shade");
  const room = new T.Group(), events = [];
  const atlas = new T.CanvasTexture({}), page = new T.CanvasTexture({});
  const ink = (map) => new T.MeshBasicMaterial({ map });
  const geometry = new T.PlaneGeometry();
  geometry.addGroup(0, 6, 0);
  room.add(new T.Mesh(geometry, [ink(atlas), ink(new T.CanvasTexture({}))]));
  room.add(new T.Mesh(geometry, ink(atlas)), new T.Mesh(geometry, ink(page)));
  let lost = false;
  const renderer = {
    info: { programs: [] },
    extensions: { has: () => false },
    getContext: () => ({ isContextLost: () => lost }),
    compile(batch) {
      renderer.info.programs.push({ getUniforms: () => events.push("uniforms") });
      return new Set(batch.children.flatMap((leaf) => leaf.material));
    },
    initTexture: (map) => events.push(map),
  };
  const start = () => primePavilion(renderer, new T.Scene(), new T.Camera(), room);
  const step = start();
  assert.deepEqual(events, []);
  assert.equal(step.read(), true);
  assert.deepEqual(events, ["uniforms"]);
  assert.equal(step.upload(), false);
  assert.deepEqual(events, ["uniforms", atlas]);
  assert.equal(step.upload(), true);
  assert.deepEqual(events, ["uniforms", atlas, page]);
  const interrupted = start();
  lost = true;
  assert.equal(interrupted.upload(), true);
  assert.equal(events.length, 3);
  disposeScene(room);
});

test("only new, finished links are inspected, at most one per spare frame", () => {
  const { primePavilion } = require("./.compiled/plaza-shade");
  const room = new T.Group();
  room.add(new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial()));
  const visits = [], checked = [];
  const link = (program) => ({ program, getUniforms: () => visits.push(program) });
  let ready = false, lost = false;
  const renderer = {
    info: { programs: [link(0)] },
    extensions: { has: () => true, get: () => ({ COMPLETION_STATUS_KHR: 99 }) },
    getContext: () => ({
      isContextLost: () => lost,
      getProgramParameter(program, key) {
        assert.equal(key, 99);
        checked.push(program);
        return ready;
      },
    }),
    compile() {
      renderer.info.programs.push(link(1), link(2));
      return new Set();
    },
  };
  const start = () => primePavilion(renderer, new T.Scene(), new T.Camera(), room).read;
  const step = start();
  assert.deepEqual(checked, []);
  assert.equal(step(), false);
  assert.deepEqual(visits, []);
  ready = true;
  assert.equal(step(), false);
  assert.deepEqual(visits, [1]);
  assert.equal(step(), true);
  assert.deepEqual(visits, [1, 2]);
  const reset = start();
  lost = true;
  assert.equal(reset(), true);
  lost = false;
  const evicted = start();
  renderer.info.programs.splice(-2);
  assert.equal(evicted(), true);
  renderer.extensions.has = () => false;
  const serial = start();
  assert.equal(serial(), false);
  assert.equal(serial(), true);
  assert.deepEqual(visits, [1, 2, 1, 2]);
  assert.deepEqual(checked, [1, 1, 2]);
  disposeScene(room);
});

test("GPU pressure cannot delay the windows or let a late link outlive its room", (t) => {
  const { bridges } = require("./.compiled/archipelago");
  const { x, z, start } = bridges.find((b) => b.site.id === "desk");
  let links = 0;
  const { stream, finish, jobs } = workers(t, undefined, undefined, {
    display: () => () => {},
    prime: () => ({ read() { links++; return false; } }),
  });
  const available = { hasFrame: true, drained: true };
  for (const action of ["island", "enter", "leave"]) {
    stream.approach({ x: x * (start + 2), z: z * (start + 2) });
    finish();
    while (jobs.length) jobs.shift().run();
    const before = links;
    stream.cachePrograms(available);
    assert.equal(links, before, "a frame must be submitted after linking");
    stream.cachePrograms({ hasFrame: true, drained: false });
    assert.equal(links, before);
    stream.cachePrograms(available);
    assert.ok(stream.ready);
    if (action === "island") stream.approach(landing(site("desk")));
    if (action === "enter") stream.park("desk", stream.enter("desk"));
    if (action === "leave") stream.approach(hub);
    stream.cachePrograms(available);
    assert.equal(links, before + 1);
    stream.approach(hub);
  }
});

test("guided trips warm the destination alone even when a shortcut touches the well and a second bridge", (t) => {
  const { Walker, spawn } = require("./.compiled/movement");
  const { archiveLoader } = require("./.compiled/archive-loader");
  const { chessSeat } = require("./.compiled/chess-place");
  const { grove } = require("./.compiled/grove");
  const { stream, list } = workers(t);
  const islands = zones.filter((z) => z !== hub);
  for (const hz of [30, 90]) {
    for (const destination of [...zones, chessSeat, grove]) {
      for (const start of [
        spawn,
        ...islands.filter((z) => z !== destination).map(landing),
      ]) {
        const w = new Walker(start);
        w.walkTo(landing(destination));
        let loads = 0;
        const archive = archiveLoader(async () => {
          loads++;
          return {};
        });
        const prior = list.length;
        for (
          let i = 0,
            n = hz * (w.remaining / require("./.compiled/movement").RUN + 2);
          i < n;
          i++
        ) {
          w.step(1 / hz);
          const end = w.waypoints.at(-1);
          stream.approach(w.pose, end);
          archive.approach(w.pose, end, stream.local, w.velocity);
          if (!w.goal && !w.speed) break;
        }
        assert.ok(!w.goal && !w.speed);
        assert.equal(loads, Number(destination === hub), destination.id);
        const expected = islands.includes(destination) ? [destination.id] : [];
        assert.deepEqual(
          list.slice(prior).map((p) => p.id),
          expected,
        );
        stream.approach(hub);
      }
    }
  }
});

test("abandoning a route on the bridge starts the local room and a U-turn keeps its painter", (t) => {
  const { stream, list } = workers(t);
  const { bridges } = require("./.compiled/archipelago");
  for (const bridge of bridges) {
    const point = {
      x: bridge.x * (bridge.start + 0.2),
      z: bridge.z * (bridge.start + 0.2),
    };
    const before = list.length;
    stream.approach(point, landing(hub));
    assert.equal(list.length, before);
    stream.approach(point);
    assert.equal(list.at(-1).id, bridge.site.id);
    stream.approach(point, landing(hub));
    assert.equal(list.length, before + 1);
    assert.ok(!list.at(-1).stopped);
    stream.approach(hub);
    assert.ok(list.at(-1).stopped);
  }
});

test("an out-of-order study import cannot replace the lab or restart a cancelled painter", async (t) => {
  const pending = new Map(),
    loads = [];
  let shared = 0;
  const source = roomLoader(
    async () => {
      shared++;
      return kit;
    },
    (id) => {
      loads.push(id);
      return new Promise((resolve) =>
        pending.set(id, () => resolve(roomSource.current(id).device)),
      );
    },
  );
  const { stream, list, finish, jobs } = workers(t, undefined, source);
  stream.prepare("desk");
  const original = source.load("desk");
  stream.prepare("lab");
  assert.ok(list[0].stopped);
  finish();
  assert.ok(!stream.loaded);
  assert.throws(() => stream.builders("desk"), /still loading/);
  pending.get("lab")();
  await source.load("lab");
  assert.ok(stream.loaded);
  assert.equal(jobs.length, 1);
  pending.get("desk")();
  await original;
  assert.equal(jobs.length, 1);
  assert.equal(stream.builders("desk").device.id, "desk");
  assert.equal(stream.builders("lab").device.id, "lab");
  while (jobs.length) jobs.shift().run();
  const local = stream.enter("lab");
  assert.ok(local.bench && !local.lectern);
  stream.park("lab", local);
  stream.prepare("desk");
  assert.ok(stream.loaded);
  assert.equal(shared, 1);
  assert.deepEqual(loads, ["desk", "lab"]);
});

test("failure of one island only retries that device and keeps the other islands usable", async (t) => {
  let shared = 0;
  const requests = [];
  const source = roomLoader(
    async () => {
      shared++;
      return kit;
    },
    async (id) => {
      requests.push(id);
      if (requests.length === 1) throw new Error("instrument offline");
      return roomSource.current(id).device;
    },
  );
  const { stream, list, finish, jobs } = workers(t, undefined, source);
  stream.prepare("desk");
  const other = source.load("sky");
  await assert.rejects(source.load("desk"), /instrument offline/);
  assert.equal(source.current("desk"), undefined);
  assert.ok(list[0].stopped && stream.failed);
  stream.prepare("desk");
  assert.equal(requests.length, 2);
  stream.prepare("desk", true);
  await source.load("desk");
  finish();
  assert.ok(stream.loaded && !stream.failed);
  assert.equal(jobs.length, 1);
  assert.equal(other, source.load("sky"));
  assert.equal((await other).device.id, "sky");
  assert.equal(shared, 1);
  assert.deepEqual(requests, ["desk", "sky", "desk"]);
});

test("a first island starts one shared download while workers can finish or be evicted first", async (t) => {
  let downloads = 0,
    deliver;
  const source = roomLoader(
    () =>
      new Promise((resolve) => {
        downloads++;
        deliver = resolve;
      }),
  );
  const { stream, jobs, list, finish, painted } = workers(t, undefined, source);
  const texture = t.mock.method(
    require("./.compiled/room-texture"),
    "roomTexture",
  );
  for (const point of [hub, require("./.compiled/movement").spawn])
    stream.approach(point);
  assert.equal(downloads, 0);
  assert.equal(list.length, 0);
  stream.approach(landing(site("desk")));
  stream.approach(landing(site("desk")));
  assert.equal(downloads, 1);
  assert.equal(list.length, 1);
  finish();
  assert.equal(jobs.length, 0);
  assert.ok(!stream.loaded && !stream.ready);
  let freed = 0;
  texture.mock.calls[0].result.addEventListener("dispose", () => freed++);
  stream.approach(landing(site("lab")));
  assert.equal(freed, 1);
  assert.equal(downloads, 1);
  assert.equal(list.length, 2);
  const glass = finish();
  const atlas = texture.mock.calls[1].result;
  assert.equal(jobs.length, 0);
  deliver(kit);
  await source.load("lab");
  assert.ok(stream.loaded);
  assert.equal(stream.builders("lab").device.id, "lab");
  assert.equal(jobs.length, 1);
  while (jobs.length) jobs.shift().run();
  assert.ok(stream.ready);
  const room = stream.enter("lab");
  assert.ok(room.room.getObjectByName("print").material.map === atlas);
  let hasGlass = false;
  room.room.traverse((o) => {
    if (o.material?.map?.image?.data === glass) hasGlass = true;
  });
  assert.ok(hasGlass);
  stream.park("lab", room);
  stream.approach(hub);
  stream.prepare("plaza");
  await source.load("plaza");
  assert.equal(downloads, 1);
  finish();
  assert.equal(jobs.length, 1);
  assert.deepEqual(painted, []);
});

test("a rejected room download releases paint, waits for F to retry, and reuses the next worker reply", async (t) => {
  let downloads = 0,
    reject;
  const source = roomLoader(() =>
    ++downloads === 1
      ? new Promise((_, fail) => (reject = fail))
      : Promise.resolve(kit),
  );
  const { stream, jobs, list, finish, painted } = workers(t, undefined, source);
  const texture = t.mock.method(
    require("./.compiled/room-texture"),
    "roomTexture",
  );
  const position = landing(site("desk"));
  stream.approach(position);
  finish();
  let freed = 0;
  texture.mock.calls[0].result.addEventListener("dispose", () => freed++);
  reject(new Error("offline"));
  await assert.rejects(source.load("desk"), /offline/);
  assert.equal(freed, 1);
  assert.ok(stream.failed && !stream.ready);
  for (let i = 0; i < 240; i++) stream.approach(position);
  assert.equal(downloads, 1);
  assert.equal(jobs.length, 0);
  stream.prepare("desk", true);
  assert.equal(downloads, 2);
  assert.equal(list.length, 2);
  assert.ok(!stream.failed);
  await source.load("desk");
  assert.ok(stream.loaded && !stream.ready);
  assert.equal(jobs.length, 0);
  finish();
  assert.equal(jobs.length, 1);
  jobs.shift().run();
  const room = stream.enter("desk");
  assert.ok(
    room.room.getObjectByName("print").material.map ===
      texture.mock.calls[1].result,
  );
  assert.deepEqual(painted, []);
  stream.park("desk", room);
});

test("a late import after departure cannot restart assembly or attach a room", async (t) => {
  let deliver;
  const source = roomLoader(
    () => new Promise((resolve) => (deliver = resolve)),
  );
  const { stream, jobs, list, finish, painted } = workers(t, undefined, source);
  stream.prepare("plaza");
  stream.approach(hub);
  assert.ok(list[0].stopped);
  deliver(kit);
  await source.load("plaza");
  finish();
  assert.ok(!stream.local && !stream.ready && !stream.failed);
  assert.equal(jobs.length, 0);
  assert.deepEqual(painted, []);
});

test("dashing across a bridge, reversing and instant F never wait for a worker or attach its stale room", (t) => {
  const { stream, finish, list, jobs, painted } = workers(t);
  stream.approach(hub);
  assert.equal(list.length, 0);
  stream.approach(landing(site("sky")));
  stream.approach(landing(site("sky")));
  assert.equal(list.length, 1);
  stream.approach(landing(site("lab")));
  assert.ok(list[0].stopped);
  finish(list[0]);
  assert.equal(jobs.length, 0);
  const visit = stream.enter("lab");
  assert.ok(list[1].stopped);
  finish(list[1]);
  assert.equal(jobs.length, 0);
  assert.deepEqual(painted, ["lab"]);
  disposeScene(visit.room);
  stream.approach(landing(site("desk")));
  list[2].onmessageerror();
  jobs[0].run();
  stream.approach(hub);
  assert.ok(jobs[1].cancelled);
  assert.deepEqual(painted, ["lab", "desk"]);
});

test("paint failure still prepares each island in stages and F finishes the exact worker glass", (t) => {
  const { stream, jobs, list, freed } = workers(t);
  const { etchGlass } = require("./.compiled/lab-glass");
  const pixels = etchGlass();
  for (const id of ["desk", "plaza", "lab", "lab"]) {
    stream.approach(landing(site(id)));
    list.at(-1).onmessageerror();
    // Interrupt one fallback between bands. Let the other one finish.
    const early = id === "lab" && freed.length === 2;
    let count = 0;
    while (jobs.length && count < (early ? 6 : 80)) {
      jobs.shift().run();
      count++;
    }
    assert.ok(count > 3);
    assert.equal(jobs.length, early ? 1 : 0);
    const local = stream.enter(id);
    if (early) {
      const stale = jobs.shift();
      assert.ok(stale.cancelled);
      stale.run();
      assert.equal(jobs.length, 0);
    }
    const device = local.bench ?? local.lectern ?? local.library;
    assert.ok(device);
    const built = device.finish();
    if (id === "lab") {
      let data;
      built.root.traverse((o) => {
        if (o.material?.map?.isDataTexture) data = o.material.map.image.data;
      });
      assert.ok(Buffer.from(pixels).equals(data));
    }
    stream.park(id, local);
    stream.approach(hub);
  }
  assert.deepEqual(freed, ["desk", "plaza", "lab", "lab"]);
});

test("a half-built lab lift releases its glass and joints and cannot continue on a different island", (t) => {
  const { stream, finish, jobs } = workers(t);
  const parts = require("./.compiled/parts");
  const make = t.mock.method(parts, "group");
  stream.prepare("lab");
  const glass = finish();
  let screw;
  for (let step = 0; step < 60 && !screw; step++) {
    jobs.shift().run();
    screw = make.mock.calls.find(
      ({ result }) => result.name === "Lead screw",
    )?.result;
  }
  assert.ok(screw && !stream.ready);
  const room = screw.parent.parent;
  assert.equal(room.parent, null);
  let pane,
    disposed = 0;
  room.traverse((o) => {
    if (o.material?.map?.image.data === glass) pane = o.material.map;
  });
  assert.ok(pane);
  const joint = screw.getObjectsByProperty("isMesh", true)[0];
  pane.addEventListener("dispose", () => disposed++);
  joint.geometry.addEventListener("dispose", () => disposed++);
  const late = jobs.shift();
  stream.prepare("desk");
  assert.equal(disposed, 2);
  assert.ok(late.cancelled);
  late.run();
  assert.equal(jobs.length, 0);
  assert.equal(room.getObjectByName("Flight marker"), undefined);
  stream.dispose();
});

test("the laboratory shares rigid moulds until its final geometry merge", () => {
  const table = new T.Group();
  const { assembleTable } = require("./.compiled/lab-table");
  const { glassWidth, glassHeight } = require("./.compiled/lab-glass");
  const work = assembleTable(
    table,
    new Uint8Array(glassWidth * glassHeight * 4),
  );
  const memory = new Set();
  while (!work.next().done)
    table.traverse((o) => {
      if (!o.isMesh) return;
      for (const a of [
        o.geometry.index,
        ...Object.values(o.geometry.attributes),
      ])
        if (a) memory.add(a.array.buffer);
    });
  const bytes = Array.from(memory).reduce(
    (total, b) => total + b.byteLength,
    0,
  );
  assert.ok(bytes > 0 && bytes <= 80000, "source geometry bytes " + bytes);
  disposeScene(table);
});

test("a crossing prepares only local covers, reuses hardware and reconciles edits before the first room frame", (t) => {
  const entries = Array.from({ length: 8 }, (_, i) => ({
    slug: "post-" + i,
    title: "Entry " + i,
    minutes: i + 1,
  }));
  const page = { entry: entries[0], direction: 1, number: 1 };
  let shelf = 0,
    desk = 0;
  const { stream, finish, jobs, scene } = workers(t, {
    entries() {
      shelf++;
      return entries;
    },
    journal() {
      desk++;
      return page;
    },
  });
  stream.approach(hub);
  assert.equal(jobs.length, 0);
  stream.approach(landing(site("plaza")));
  finish();
  // Stop after printing the nearest two covers and change islands.
  while (shelf < 2) jobs.shift().run();
  assert.equal(desk, 0);
  stream.approach(landing(site("desk")));
  const stale = jobs.shift();
  assert.ok(stale.cancelled);
  stale.run();
  assert.equal(shelf, 2);
  finish();
  while (jobs.length) jobs.shift().run();
  const study = stream.enter("desk");
  assert.equal(desk, 1);
  assert.equal(shelf, 2);
  const journal = study.lectern.finish().book;
  assert.ok(study.room.getObjectByName("journal-article"));
  journal.reopen(undefined);
  assert.equal(study.room.getObjectByName("journal-article"), undefined);
  stream.park("desk", study);
  stream.approach(landing(site("plaza")));
  finish();
  while (jobs.length) jobs.shift().run();
  assert.equal(desk, 1);
  const local = stream.enter("plaza");
  const drum = local.library.finish();
  const covers = entries.map((_, i) => drum.front(i));
  assert.equal(new Set(covers.map((m) => m.geometry)).size, 1);
  assert.equal(
    new Set(covers.map((m) => m.parent.children[0].geometry)).size,
    1,
  );
  assert.equal(new Set(covers.map((m) => m.material.map)).size, 8);
  const versions = () => covers.map((m) => m.material.map.version);
  const expected = versions();
  assert.ok(expected.every((v) => v > 1));
  // The public article list can change after the last idle job.
  const edited = entries.slice();
  edited[3] = { ...edited[3], title: "Edited" };
  const { libraryCarousel } = require("./.compiled/library-carousel");
  const visit = libraryCarousel(
    scene,
    local.room,
    new T.PerspectiveCamera(),
    () => edited,
    () => {},
    undefined,
    local.library,
  );
  expected[3]++;
  assert.deepEqual(versions(), expected);
  visit.dispose();
  stream.park("plaza", local);
  stream.approach(hub);
});

test("F takes over the real mechanism at any idle boundary and never rebuilds an installed part", (t) => {
  const { stream, scene, finish, jobs, painted } = workers(t);
  for (const id of ["lab", "sky", "desk", "plaza"]) {
    for (const steps of [2, 100]) {
      stream.approach(landing(site(id)));
      const glass = finish();
      for (let i = 0; i < steps && jobs.length; i++) jobs.shift().run();
      if (steps === 2) assert.equal(jobs.length, 1);
      else assert.equal(jobs.length, 0);
      assert.equal(scene.getObjectByName("Brass observatory"), undefined);
      const local = stream.enter(id);
      for (const job of jobs.splice(0)) {
        assert.ok(job.cancelled);
        job.run();
      }
      const room = local.room;
      if (id === "sky") {
        const brass = local.dome.standby.getObjectByName("Brass observatory");
        const live = local.dome.enter();
        assert.equal(live.root.parent, room);
        assert.equal(live.root, brass);
        assert.ok(brass.visible);
        assert.equal(
          live.model.children.filter((x) => x.userData.topic != null).length,
          6,
        );
        local.dome.leave();
      } else {
        const device = local.bench ?? local.lectern ?? local.library;
        const built = device.finish();
        assert.equal(device.finish(), built);
        if (id === "lab") {
          let map;
          assert.equal(room.getObjectByName("Physics workbench"), built.root);
          built.root.traverse((o) => {
            if (o.material?.map?.isDataTexture) map = o.material.map;
          });
          assert.equal(map.image.data, glass);
        } else if (id === "desk") {
          built.book.change(
            {
              entry: { title: "Mới", slug: "new", minutes: 2 },
              direction: 1,
              number: 1,
            },
            0,
            true,
          );
          assert.ok(room.getObjectByName("journal-article"));
        } else
          assert.equal(room.getObjectByName("Library carousel"), built.root);
        disposeScene(room);
      }
      stream.approach(hub);
      assert.equal(scene.getObjectByName("Brass observatory"), undefined);
    }
  }
  assert.deepEqual(painted, []);
});
test("leaving a half-assembled observatory frees the hidden gears and cancels the next step", (t) => {
  const { stream, scene, jobs, finish } = workers(t);
  stream.approach(landing(site("sky")));
  finish();
  jobs.shift().run();
  jobs.shift().run();
  const parts = require("./.compiled/parts");
  let released = 0;
  const dispose = parts.disposeScene;
  t.mock.method(parts, "disposeScene", (root) => {
    root
      .getObjectByName("Brass observatory")
      ?.traverse((o) =>
        o.geometry?.addEventListener("dispose", () => released++),
      );
    dispose(root);
  });
  stream.approach(hub);
  assert.ok(released > 0);
  assert.ok(jobs[0].cancelled);
  jobs[0].run();
  assert.equal(scene.getObjectByName("Brass observatory"), undefined);
  assert.ok(scene.getObjectByName("Parked planets").parent.visible);
});
