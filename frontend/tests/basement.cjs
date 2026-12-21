const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { MotionClock, RenderBudget } = require("./.compiled/cadence");
const { duration } = require("./.compiled/extraction");
const { basement } = require("./.compiled/basement");
const { archiveStandby } = require("./.compiled/archive-standby");
const { archiveLoader } = require("./.compiled/archive-loader");
const loadedWithWalk = !!require.cache[require.resolve("./.compiled/core")];
const core = require("./.compiled/core");
const { archive } = core;
const { disposeScene } = require("./.compiled/parts");

function setup(
  t,
  aspect = 1.6,
  inside = false,
  source = { current: core },
  prepare,
) {
  const state = { wakes: 0, maps: 0, released: 0, surface: 0, underground: 0 };
  let time = 0;
  // Each construction step consumes the frame budget, regardless of CPU speed.
  t.mock.method(performance, "now", () => (time += 5));
  t.mock.method(T.TextureLoader.prototype, "load", () => new T.Texture());
  t.mock.method(T.PMREMGenerator.prototype, "fromEquirectangular", () => {
    state.maps++;
    return {
      texture: new T.Texture(),
      dispose() {
        state.released++;
      },
    };
  });
  t.mock.method(T.PMREMGenerator.prototype, "dispose", () => {});
  const document = global.document;
  t.after(() => {
    if (document) global.document = document;
    else delete global.document;
  });
  const ink = new Proxy(
    {
      measureText: (s) => ({ width: s.length * 15 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    { get: (o, k) => o[k] ?? (() => {}) },
  );
  global.document = { createElement: () => ({ getContext: () => ink }) };
  const plaza = new T.Scene(),
    surface = new T.PerspectiveCamera(60, aspect, 0.1, 200);
  surface.position.set(2, 1.8, 10);
  if (inside) surface.position.set(0, 1.7, 2.3);
  surface.lookAt(0, 1.8, 0);
  surface.updateMatrixWorld();
  const entries = Array.from({ length: 5 }, (_, i) => ({
    title: "Station " + i,
    date: "2026-09-04",
    tags: ["CPU"],
    slug: "item-" + i,
    description: "Test",
  }));
  const sound = { play() {}, silence() {} };
  const renderer = {
    extensions: { has: (name) => name === "EXT_color_buffer_float" },
    toneMapping: T.NoToneMapping,
    toneMappingExposure: 1,
    autoClear: true,
    compile() {},
    initTexture(texture) {
      assert.ok(texture.isCanvasTexture);
      state.uploads ??= new Map();
      state.uploads.set(texture, texture.version);
    },
    render(scene, camera) {
      if (scene === plaza) {
        state.position = camera.position.clone();
        state.surface++;
        return;
      }
      assert.ok(
        room.machine && (room.machine.browsing || state.extracting),
        "partial hall reached the lens",
      );
      assert.ok(scene.getObjectByName("Archive addresses"));
      state.hall = scene;
      state.underground++;
      scene.updateMatrixWorld();
      scene.onBeforeRender(this, scene, camera);
    },
  };
  const wake = () => {
    state.wakes++;
  };
  const plan = prepare?.(sound, () => entries, wake, state);
  const room = basement(
    renderer,
    plaza,
    surface,
    sound,
    () => entries,
    wake,
    3,
    source,
    plan,
    (dt, reduced, progress, lens) => {
      state.shaft = { dt, reduced, progress, lens };
    },
  );
  return { room, state, renderer, entries, sound, surface };
}

function delayed() {
  const gate = {};
  const source = archiveLoader(() => {
    gate.calls = (gate.calls ?? 0) + 1;
    return new Promise((resolve, reject) => {
      gate.open = () => resolve(core);
      gate.fail = () => reject(new Error("offline"));
    });
  });
  return { source, gate };
}

test("manual bridge departures defer the archive while steering toward the well or pressing F starts it immediately", async () => {
  const point = { x: 0, z: 8.8 };
  for (const action of ["turn", "stop", "F", "close", "reroute"]) {
    const { source, gate } = delayed();
    source.approach(point, undefined, false, { x: 0, z: 10 });
    source.approach(point, undefined, false, { x: 10, z: -0.2 });
    source.approach(point, undefined, true, { x: 0, z: -10 });
    source.approach({ x: 0, z: 5.22 }, { x: -11, z: 8 });
    assert.equal(gate.calls, undefined);
    if (action === "turn")
      source.approach(point, undefined, false, { x: 0, z: -7 });
    if (action === "stop")
      source.approach(point, undefined, false, { x: 0, z: 0 });
    if (action === "F") void source.load();
    if (action === "close") source.approach({ x: 0, z: 6.6 }, undefined, true);
    if (action === "reroute") source.approach(point, { x: 0, z: 6.66 }, true);
    assert.equal(gate.calls, 1, action);
    gate.open();
    assert.equal(await source.load(), core);
    assert.equal(gate.calls, 1);
  }
});

test("walk code excludes the archive until approach, shares a request and retries only on demand", async () => {
  assert.equal(loadedWithWalk, false);
  const { source, gate } = delayed();
  for (const [x, z] of [
    [0, 11],
    [0, 10],
    [-8, 8],
    [24, 4],
  ])
    source.approach({ x, z });
  assert.equal(gate.calls, undefined);
  source.approach({ x: 1, z: 8 });
  assert.equal(gate.calls, 1);
  const first = source.load();
  assert.equal(source.load(), first);
  gate.fail();
  await assert.rejects(first, /offline/);
  for (let i = 0; i < 100; i++) source.approach({ x: 0, z: 5 });
  assert.equal(gate.calls, 1);
  assert.equal(source.current, undefined);
  const next = source.load();
  gate.open();
  assert.equal(await next, core);
  assert.equal(source.current, core);
  assert.equal(source.load(), next);
  assert.equal(gate.calls, 2);
});

for (const kind of ["flight", "skip", "reduce"]) {
  test(
    "slow archive download parks safely and resumes on arrival: " + kind,
    async (t) => {
      const { source, gate } = delayed();
      const { room, state } = setup(t, 0.47, kind === "reduce", source);
      const reduce = kind === "reduce";
      if (kind === "skip") room.skip();
      for (let i = 0; i < 75 && !room.waiting; i++)
        room.render(i * 16, 16, reduce);
      assert.ok(room.waiting && room.moving && !room.outside);
      const hover = state.position.clone();
      room.render(9000, 8000, reduce);
      assert.ok(state.position.equals(hover));
      if (kind === "flight") assert.ok(hover.y >= 4.7);
      assert.equal(state.maps, 0);
      assert.equal(state.underground, 0);
      assert.equal(state.wakes, 0);
      gate.open();
      await source.load();
      assert.equal(state.wakes, 1);
      room.render(9016, 0, reduce);
      assert.equal(room.waiting, false);
      if (kind === "flight") {
        assert.ok(room.moving);
        assert.equal(state.underground, 0);
        for (let i = 1; i <= 200 && room.moving; i++)
          room.render(9016 + i * 16, 16, false);
      }
      assert.equal(room.moving, false);
      assert.ok(state.underground > 0);
      assert.equal(room.machine.focused, 3);
      room.dispose();
      assert.equal(state.released, 1);
    },
  );
}

for (const exit of ["escape", "dispose", "offline"]) {
  test("pending download cannot strand the walker after " + exit, async (t) => {
    const { source, gate } = delayed();
    const { room, state, surface } = setup(t, 1.6, false, source);
    for (let i = 0; i < 12; i++) room.render(i * 80, 80, false);
    assert.ok(room.waiting);
    if (exit === "dispose") room.dispose();
    if (exit === "escape") room.ascend();
    if (exit === "offline") {
      gate.fail();
      await assert.rejects(source.load(), /offline/);
    } else {
      gate.open();
      await source.load();
    }
    assert.equal(room.failed, exit === "offline");
    assert.equal(state.wakes, exit === "offline" ? 1 : 0);
    if (exit !== "dispose") {
      for (let i = 0; i < 15 && !room.outside; i++)
        room.render(1200 + i * 80, 80, false);
      assert.ok(room.outside && !room.waiting);
      assert.ok(state.position.equals(surface.position));
      room.dispose();
    }
    assert.equal(state.maps, 0);
    assert.equal(state.underground, 0);
    assert.equal(room.machine, null);
  });
}

test("F gives the deck its first frame before assembly and Escape releases a partially built vault", (t) => {
  const { room, state } = setup(t);
  assert.equal(room.machine, null);
  room.render(0, 0, false);
  assert.equal(state.maps, 0);
  assert.equal(state.surface, 1);
  for (let i = 1; i <= 9; i++) room.render(i * 16, 16, false);
  assert.equal(state.maps, 1);
  assert.equal(room.machine, null);
  room.ascend();
  for (let i = 10; i < 22 && !room.outside; i++) room.render(i * 16, 16, false);
  assert.ok(room.outside);
  assert.equal(room.machine, null);
  assert.equal(state.underground, 0);
  room.dispose();
  assert.equal(state.released, 1);
});

function standbyFixture(sound, entries, wake, source = { current: core }) {
  const jobs = [];
  let idle = true;
  const standby = archiveStandby(
    sound,
    entries,
    wake,
    () => idle,
    source,
    (run) => {
      const job = { run: (spare = true) => run(spare), cancelled: false };
      jobs.push(job);
      return () => {
        job.cancelled = true;
      };
    },
  );
  return {
    jobs,
    standby,
    busy(value) {
      idle = !value;
    },
  };
}

test("standby yields to motion and island streaming and does not retry a missing kit", (t) => {
  const source = {};
  const { jobs, standby, busy } = standbyFixture(
    {},
    () => [],
    () => {},
    source,
  );
  const well = { x: 0, z: 6.66 };
  standby.approach(well, true, false);
  assert.equal(jobs.length, 0);
  let steps = 0,
    freed = 0;
  source.current = {
    *assembleArchive(scene) {
      const box = new T.BoxGeometry();
      box.addEventListener("dispose", () => freed++);
      scene.add(new T.Mesh(box, new T.MeshBasicMaterial()));
      for (let i = 0; i < 3; i++) {
        steps++;
        yield;
      }
      return {};
    },
  };
  standby.approach({ x: 0, z: 11 }, true, false);
  standby.approach(well, false, false);
  standby.approach(well, true, true);
  assert.equal(jobs.length, 0);
  const request = () => standby.approach(well, true, false);
  request();
  jobs.shift().run(false);
  busy(true);
  request();
  jobs.shift().run();
  assert.equal(steps, 0);
  busy(false);
  request();
  request();
  assert.equal(jobs.length, 1);
  jobs.shift().run();
  const late = jobs.shift();
  standby.approach(well, false, false);
  late.run();
  assert.ok(late.cancelled);
  assert.equal(steps, 1);
  assert.equal(freed, 0);
  request();
  jobs.shift().run();
  assert.equal(steps, 2);
  standby.approach(well, true, true);
  assert.equal(freed, 1);
  jobs.shift().run();
  assert.equal(steps, 2);
  request();
  jobs.shift().run();
  standby.approach({ x: 8, z: 0 }, false, false);
  assert.equal(freed, 2);
  jobs.shift().run();
  assert.equal(jobs.length, 0);
  standby.dispose();
});

test("a failed idle build frees its parts and leaves F a fresh descent", (t) => {
  let freed = 0;
  const { standby, jobs } = standbyFixture(
    {},
    () => [],
    () => {},
    {
      current: {
        *assembleArchive(scene) {
          const geometry = new T.BoxGeometry();
          geometry.addEventListener("dispose", () => freed++);
          scene.add(new T.Mesh(geometry, new T.MeshBasicMaterial()));
          yield;
          throw new Error("interrupted idle build");
        },
      },
    },
  );
  const point = { x: 0, z: 5.6 };
  standby.approach(point, true, false);
  jobs.shift().run();
  jobs.shift().run();
  assert.equal(freed, 1);
  standby.approach(point, true, false);
  assert.equal(jobs.length, 0);
  const { room } = setup(t, 1.6, false, { current: core }, () => {
    const plan = standby.take();
    assert.equal(plan, undefined);
    return plan;
  });
  room.skip();
  room.render(0, 0, false);
  assert.equal(room.machine.focused, 3);
  room.dispose();
});

for (const steps of [2, 8, 100])
  test(
    "F continues the detached hall after " +
      steps +
      " idle slots with no early panorama or probe",
    (t) => {
      let plan;
      const { room, state } = setup(
        t,
        0.47,
        false,
        { current: core },
        (sound, entries, wake, initial) => {
          const { jobs, standby } = standbyFixture(sound, entries, wake);
          const well = { x: 0, z: 5.7 };
          standby.approach(well, true, false);
          for (let i = 0; i < steps && jobs.length; i++) jobs.shift().run();
          assert.equal(initial.maps + initial.wakes, 0);
          assert.equal(T.TextureLoader.prototype.load.mock.callCount(), 0);
          plan = standby.take();
          assert.ok(plan.hall.children.length);
          assert.equal(!!plan.ready, steps === 100);
          for (const job of jobs.splice(0)) {
            assert.ok(job.cancelled);
            job.run();
          }
          standby.approach(well, true, false);
          assert.equal(jobs.length, 0);
          standby.dispose();
          return plan;
        },
      );
      assert.equal(room.camera, plan.camera);
      assert.equal(room.camera.aspect, 0.47);
      assert.equal(room.machine, null);
      room.render(0, 0, false);
      assert.equal(state.maps, 0);
      room.render(16, 16, false);
      assert.equal(state.maps, 1);
      room.render(32, 16, false);
      assert.equal(!!room.machine, steps === 100);
      room.skip();
      room.render(48, 16, false);
      assert.equal(room.machine, plan.ready);
      assert.equal(room.machine.focused, 3);
      assert.equal(state.hall, plan.hall);
      assert.equal(T.TextureLoader.prototype.load.mock.callCount(), 1);
      assert.equal(state.underground, 1);
      room.dispose();
      assert.equal(state.released, 1);
    },
  );

for (const [hz, quality, rate, aspect] of [
  [60, "auto", 60, 1.6],
  [90, "auto", 90, 0.47],
  [144, "auto", 72, 1.6],
  [240, "auto", 80, 0.47],
  [60, "light", 30, 1.6],
  [144, "sharp", 144, 1.6],
]) {
  test(`shaft and extraction keep real time and final detail at ${hz} Hz in ${quality}`, (t) => {
    const { room, state } = setup(t, aspect);
    t.after(() => room.dispose());
    const clock = new MotionClock(),
      budget = new RenderBudget();
    // Simulate a device which previously had to reduce walking resolution.
    for (let i = 0; i < 25; i++) budget.present(33, true, quality);
    const ratio = () => budget.ratio(1920, 1080, 1, 1.35, 2304000);
    assert.ok(ratio() < 1);
    let now = 0,
      wakes = 0;
    const frame = 1000 / hz;
    function run(ongoing, expected) {
      const start = now,
        first = state.surface + state.underground;
      let dirty = true,
        paints = 0,
        stage;
      do {
        const ms = clock.tick(now ? frame : 0, quality, dirty);
        assert.ok(now - start < expected + 100);
        now += frame;
        if (ms < 0) continue;
        paints++;
        stage = room.render(now, ms, false, (_, moving) =>
          budget.present(clock.interval, moving, quality),
        );
        dirty = wakes !== state.wakes;
        wakes = state.wakes;
      } while (ongoing() || dirty);
      clock.park();
      assert.ok(Math.abs(now - start - frame - expected) < 1000 / rate + 1);
      assert.ok(Math.abs(paints - 1 - (expected * rate) / 1000) < 2);
      const passes = state.surface + state.underground - first;
      return { passes, paints, stage };
    }
    const down = run(() => room.moving, 3300);
    assert.ok(down.passes > down.paints && down.passes < down.paints * 1.3);
    assert.equal(room.machine.focused, 3);
    assert.equal(ratio() === 1, quality !== "light");
    state.extracting = true;
    room.machine.select(1, false);
    const book = run(() => room.machine.moving, duration);
    assert.equal(book.stage, "ready");
    assert.equal(book.passes, book.paints);
    assert.equal(room.machine.cycle.index, 1);
    assert.equal(ratio() === 1, quality !== "light");
    room.ascend();
    const up = run(() => room.moving, 2400);
    assert.ok(up.passes > up.paints && up.passes < up.paints * 1.3);
    assert.ok(room.outside);
    assert.ok(state.position.distanceTo(new T.Vector3(2, 1.8, 10)) < 1e-6);
  });
}

test("the well uses the live descent lens and catches the lock once in each direction", (t) => {
  const { room, state, sound } = setup(t);
  const events = [];
  sound.play = (cue) => {
    if (cue === "pawl") events.push(cue);
  };
  let now = 0;
  function tick(reduce = false) {
    const last = state.surface;
    const frame = state.shaft;
    room.render((now += 40), 40, reduce);
    if (last === state.surface) assert.equal(frame, state.shaft);
    else {
      assert.ok(state.position.equals(state.shaft.lens.position));
      assert.equal(state.shaft.dt, 0.04);
      assert.ok(state.shaft.progress < 0.62);
    }
  }
  for (let i = 0; i < 86; i++) tick();
  assert.equal(events.length, 1);
  assert.ok(!room.moving);
  room.ascend();
  for (let i = 0; i < 65 && !room.outside; i++) tick();
  assert.equal(events.length, 2);
  assert.equal(state.shaft.progress, 0);
  room.dispose();
});

for (const hz of [30, 60])
  test(
    "the descent primes bounds, shaders, static atlases and visible labels before the first shared pass at " +
      hz +
      " Hz",
    (t) => {
      const { room, state, renderer } = setup(t, hz === 30 ? 0.47 : 1.6);
      t.after(() => room.dispose());
      const warmed = new Set();
      let batches = 0;
      renderer.compile = (batch, lens, hall) => {
        if (!hall) return;
        assert.ok(hall.environment);
        const lights = [];
        hall.traverseVisible((item) => {
          if (item.isLight) lights.push(item.type);
        });
        assert.equal(lights.filter((t) => t === "PointLight").length, 2);
        assert.equal(lights.filter((t) => t === "DirectionalLight").length, 3);
        assert.equal(lights.filter((t) => t === "HemisphereLight").length, 1);
        assert.equal(renderer.toneMapping, T.ACESFilmicToneMapping);
        assert.equal(state.underground, 0);
        assert.ok(batch.children.length > 0 && batch.children.length <= 4);
        for (const mesh of batch.children) {
          assert.notEqual(mesh.parent, batch);
          for (const m of [].concat(mesh.material)) warmed.add(m);
        }
        batches++;
      };
      for (let i = 0; i < 90 && !state.underground; i++) {
        const before = batches;
        const uploads = state.uploads?.size ?? 0;
        room.render((i * 1000) / hz, i ? 1000 / hz : 0, false);
        assert.ok((state.uploads?.size ?? 0) - uploads <= 1);
        assert.ok(batches - before <= 1);
        assert.equal(renderer.toneMapping, T.NoToneMapping);
      }
      assert.equal(state.underground, 1);
      assert.ok(batches > 1);
      const plates = state.hall.getObjectByName("Archive addresses").children;
      assert.equal(state.uploads.size, 8);
      const atlases = [...state.uploads.keys()].filter((map) =>
        plates.every((plate) => plate.material.map !== map),
      );
      assert.deepEqual(
        atlases
          .map((m) => [m.image.width, m.image.height])
          .sort((a, b) => a[0] - b[0]),
        [
          [256, 256],
          [512, 512],
          [1024, 960],
        ],
      );
      for (const map of atlases)
        assert.equal(state.uploads.get(map), map.version);
      for (const plate of plates) {
        const map = plate.material.map;
        if (plate.visible) assert.equal(state.uploads.get(map), map.version);
        else assert.ok(!state.uploads.has(map));
      }
      state.hall.traverseVisible((o) => {
        if (o.isMesh && !o.boundingSphere)
          assert.ok(
            o.geometry.boundingSphere,
            "cold bounds: " +
              (o.name || o.parent.name) +
              " " +
              o.geometry.attributes.position.count,
          );
        if (o.material)
          for (const m of [].concat(o.material)) assert.ok(warmed.has(m));
      });
    },
  );

test("every welded archive batch is warmed with the full local radius before descending", (t) => {
  const { archivePlan } = require("./.compiled/archive-standby");
  const { sound, entries, renderer, room } = setup(t);
  const plan = archivePlan(
    sound,
    () => entries,
    () => {},
  );
  t.after(() => {
    plan.dispose();
    room.dispose();
  });
  plan.enter(0);
  plan.light(renderer);
  while (!plan.advance(core)) {}
  const pending = new Set();
  plan.hall.traverse((o) => {
    if (
      o.isMesh &&
      !o.geometry.boundingSphere &&
      !(o.isInstancedMesh && o.boundingSphere)
    )
      pending.add(o.geometry);
  });
  assert.ok(pending.size > 0);
  for (let i = 0; i < 100 && !plan.warmed; i++) plan.warm(renderer);
  assert.ok(plan.warmed);
  for (const g of pending) {
    assert.ok(g.boundingSphere);
    const sphere = g.boundingSphere.clone();
    g.computeBoundingSphere();
    assert.deepEqual(sphere, g.boundingSphere);
  }
});

test("idle light and programs pass to the descent once and release on departure", (t) => {
  let prepared;
  const { state, room } = setup(
    t,
    1.6,
    false,
    { current: core },
    (sound, entries, wake, state) => {
      const jobs = [];
      const renderer = {
        extensions: { has: (name) => name === "EXT_color_buffer_float" },
        toneMapping: T.NoToneMapping,
        compile() {},
        initTexture() {
          assert.fail("idle plan uploaded a texture before entry");
        },
      };
      const standby = archiveStandby(
        sound,
        entries,
        wake,
        () => true,
        { current: core },
        (run) => {
          jobs.push(run);
          return () => {};
        },
        renderer,
      );
      standby.approach({ x: 0, z: 5.5 }, true, false);
      for (let i = 0; i < 100 && jobs.length; i++) jobs.shift()(true);
      assert.equal(state.maps, 1);
      assert.equal(T.TextureLoader.prototype.load.mock.callCount(), 0);
      prepared = standby.take();
      standby.dispose();
      assert.equal(prepared.warmed, true);
      assert.equal(
        prepared.hall.getObjectByName("Archive addresses"),
        undefined,
      );
      return prepared;
    },
  );
  // Entering reactivates the deferred atlas queue on a warm plan.
  assert.equal(prepared.warmed, false);
  for (let frame = 0; frame < 42 && !state.underground; frame++)
    room.render((frame * 1000) / 30, frame ? 1000 / 30 : 0, false);
  assert.equal(state.uploads.size, 8);
  assert.equal(prepared.warmed, true);
  assert.equal(state.maps, 1);
  assert.equal(state.hall, prepared.hall);
  assert.equal(state.released, 0);
  room.dispose();
  assert.equal(state.released, 1);
});

test("cold 30 Hz descent keeps the handoff bounded and shares tools across the vault", (t) => {
  const parts = require("./.compiled/parts");
  const bake = parts.bake,
    buffers = new Set();
  let stages = 0;
  t.mock.method(parts, "bake", (root, ...args) => {
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry;
      for (const a of [g.index, ...Object.values(g.attributes)])
        if (a) buffers.add(a.array.buffer);
    });
    return bake(root, ...args);
  });
  const kit = {
    ...core,
    *assembleArchive(...args) {
      const steps = core.assembleArchive(...args);
      for (;;) {
        stages++;
        const step = steps.next();
        if (step.done) return step.value;
        yield;
      }
    },
  };
  const { room, state } = setup(t, 16 / 9, false, { current: kit });
  let max = 0;
  room.render(0, 0, false);
  for (let i = 1; i <= 45 && !state.underground; i++) {
    const before = stages;
    room.render((i * 1000) / 30, 1000 / 30, false);
    max = Math.max(max, stages - before);
  }
  assert.equal(state.underground, 1);
  assert.ok(room.machine.browsing);
  assert.ok(max <= 2, "assembly steps in one frame " + max);
  const bytes = [...buffers].reduce((sum, a) => sum + a.byteLength, 0);
  // Include the short-lived paint and geometry streams before welding,
  // counting a shared tool only once across the reflected placements.
  assert.ok(bytes > 0 && bytes < 2050000, "temporary source buffers " + bytes);
  assert.ok(buffers.size < 3000, "temporary buffer count " + buffers.size);
  room.dispose();
});

test("arm batches keep their finishes and track the keyed bearings through camera cuts and rewinds", (t) => {
  const { room, state, renderer } = setup(t);
  room.skip();
  room.render(0, 0, false);
  const hall = state.hall,
    machine = room.machine;
  const batches = hall.children.filter(
    (o) => o.isInstancedMesh && o.geometry.hasAttribute("alloyIndex"),
  );
  assert.equal(batches.length, 2);
  const links = batches.find((o) => o.instanceMatrix.count === 2);
  const hubs = batches.find((o) => o.instanceMatrix.count === 3);
  assert.equal(links.material, hubs.material);
  const sh = { ...T.ShaderLib.standard, uniforms: {} };
  hubs.material.onBeforeCompile(sh);
  const colors = sh.uniforms.armColour.value;
  assert.equal(colors.length, 6);
  // Even a shared drum tool can be painted twice. No triangle interpolates
  // between different metals and the glazed shell keeps its own UVs.
  const paint = new Set();
  for (const o of batches) {
    const g = o.geometry,
      ids = g.attributes.alloyIndex;
    for (let k = 0; k < g.index.count; k += 3) {
      const id = ids.getX(g.index.getX(k));
      assert.equal(id, ids.getX(g.index.getX(k + 1)));
      assert.equal(id, ids.getX(g.index.getX(k + 2)));
      paint.add(colors[id].getHexString());
    }
  }
  assert.equal(paint.size, 6);
  const shell = hall.children.filter(
    (o) =>
      o.isInstancedMesh &&
      o.material.map &&
      o.material.color.getHex() === 0xe0cdb4,
  );
  assert.equal(shell.length, 2);
  assert.ok(shell.every((o) => o.geometry.hasAttribute("uv")));
  const eye = new T.OrthographicCamera(-7, 7, 6, -6, 0.01, 40);
  function aim(x, width) {
    eye.position.set(x, 0, 16);
    eye.left = -width;
    eye.right = width;
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
    hall.onBeforeRender(renderer, hall, eye);
  }
  function at(o, i) {
    const m = new T.Matrix4();
    o.getMatrixAt(i, m);
    return m;
  }
  const point = (m) => new T.Vector3().setFromMatrixPosition(m);
  const axis = (m) => new T.Vector3(0, 0, 1).transformDirection(m);
  machine.select(1, false);
  for (const ms of [760, 1570, 1860, 2900, 1580, 760]) {
    machine.cycle.seek(ms);
    machine.render(ms, 16, false);
    aim(3, 7);
    assert.equal(links.count, 2);
    assert.equal(hubs.count, 3);
    for (let j = 0; j < 3; j++) {
      const rod = at(links, Math.min(1, j));
      assert.ok(axis(rod).distanceTo(axis(at(hubs, j))) < 1e-6);
      const end = new T.Vector3(0, 0, (j === 2 ? 1 : -1) * 1.225).applyMatrix4(
        rod,
      );
      assert.ok(end.distanceTo(point(at(hubs, j))) < 1e-6);
    }
    const wrist = at(hubs, 2);
    aim(1.66, 0.16);
    assert.equal(hubs.count, 1);
    assert.ok(wrist.equals(at(hubs, 0)));
    const version = hubs.instanceMatrix.version;
    aim(1.66, 0.16);
    assert.equal(hubs.instanceMatrix.version, version);
    aim(-12, 1);
    assert.ok([...batches, ...shell].every((o) => !o.visible));
    aim(3, 7);
    assert.ok(wrist.equals(at(hubs, 2)));
    assert.ok(
      [...batches, ...shell].every(
        (o) => o.visible && o.count === o.instanceMatrix.count,
      ),
    );
  }
  room.dispose();
});

test("the carousel shares a single face atlas and lets the arm hide the recessed rack before the gallery draws", (t) => {
  const { room, state } = setup(t);
  t.after(() => room.dispose());
  room.skip();
  room.render(0, 0, false);
  const hall = state.hall;
  const rack = hall.getObjectByName("Archive carousel");
  const faces = rack.children.filter((m) => m.material?.map?.isCanvasTexture);
  assert.equal(faces.length, 1);
  const [face] = faces;
  const housing = rack.children.find(
    (m) => m.isInstancedMesh && m.count === 80,
  );
  const arm = hall.children.find(
    (m) => m.isInstancedMesh && m.geometry.hasAttribute("alloyIndex"),
  );
  const balcony = hall
    .getObjectsByProperty("isMesh", true)
    .find((m) => m.material.map?.image?.width === 512);
  assert.ok(arm.renderOrder < face.renderOrder);
  assert.ok(
    face.renderOrder < housing.renderOrder &&
      housing.renderOrder < balcony.renderOrder,
  );
  for (const o of hall.getObjectByName("Archive shell").children)
    assert.ok(o.renderOrder > balcony.renderOrder);
  hall.traverse((o) => {
    if (o.material?.transparent) assert.equal(o.renderOrder, 0);
  });
  assert.ok(face.material.depthWrite && !face.material.transparent);
  const {
    attributes: { position: p, uv },
    index,
  } = face.geometry;
  assert.equal(index.count, 80 * 4 * 3);
  assert.equal(p.count, 80 * 8);
  const { powerSlot, perQuadrant } = require("./.compiled/extraction");
  const tiles = new Map();
  const placement = new T.Matrix4(),
    v = new T.Vector3();
  // The raised latch and the label correspond to the exact same
  // casting, even on opposite sectors and the reordered upper level.
  for (let i = 0; i < 80; i++) {
    housing.getMatrixAt(i, placement);
    const tier = Math.round(placement.elements[13] / 2.42) + 1;
    placement.invert();
    for (let j = 0; j < 8; j++) {
      const k = i * 8 + j;
      v.fromBufferAttribute(p, k).applyMatrix4(placement);
      const column = Math.floor(uv.getX(k) * perQuadrant);
      if (j < 4) {
        assert.ok(powerSlot(column));
        assert.ok(
          v.z > 4.505 &&
            v.z < 4.51 &&
            Math.abs(v.x) < 0.13 &&
            Math.abs(v.y + 0.53) < 0.1525,
        );
      } else {
        assert.ok(!powerSlot(column));
        assert.equal(Math.floor((1 - uv.getY(k)) * 3), tier);
        assert.ok(v.z > 4.429 && v.z < 4.441 && Math.abs(v.x) < 0.281);
        const tile = tier * perQuadrant + column;
        tiles.set(tile, (tiles.get(tile) ?? 0) + 1);
      }
    }
  }
  assert.equal(tiles.size, 20);
  for (const vertices of tiles.values()) assert.equal(vertices, 4 * 4);
});

test("the opaque carousel lid only skips parts fully behind its metal cap, including on the return flight", (t) => {
  const { room, state, renderer } = setup(t);
  room.skip();
  room.render(0, 0, false);
  t.after(() => room.dispose());
  const hall = state.hall,
    rack = hall.getObjectByName("Archive carousel");
  const plumbing = [
    ...hall.getObjectByName("Cryostat").children,
    ...hall.children.filter(
      (m) => m.isInstancedMesh && m.instanceMatrix.count === 10,
    ),
  ];
  const lens = new T.PerspectiveCamera(88, 1, 0.1, 200);
  function draw(camera, x, y) {
    camera.position.set(x, y, 0);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    hall.onBeforeRender(renderer, hall, camera);
  }
  const meshes = [...rack.children.filter((m) => m.isMesh), ...plumbing];
  const snapshot = () =>
    meshes.map((m) => [
      m.visible ? (m.count ?? 1) : 0,
      m.geometry.drawRange.start,
      Math.min(m.geometry.index.count, m.geometry.drawRange.count),
    ]);
  // A broad side view sees all axial sections.
  draw(lens, 18, 0);
  const full = snapshot();
  draw(lens, 2.3, 20.6);
  const narrow = snapshot();
  const glass = meshes.findIndex((m) => m.material?.map?.image?.height === 960);
  assert.equal(full[glass][2], 80 * 12);
  assert.equal(narrow[glass][2], 28 * 12);
  let omitted = 0;
  const vertex = new T.Vector3(),
    matrix = new T.Matrix4();
  for (const [i, mesh] of meshes.entries()) {
    const { index, attributes } = mesh.geometry;
    const [instances, start, size] = narrow[i];
    for (let j = 0; j < full[i][0]; j++) {
      if (mesh.isInstancedMesh) mesh.getMatrixAt(j, matrix);
      else matrix.identity();
      matrix.premultiply(mesh.matrixWorld);
      for (let k = 0; k < index.count; k++) {
        if (j < instances && k >= start && k < start + size) continue;
        omitted++;
        vertex
          .fromBufferAttribute(attributes.position, index.getX(k))
          .applyMatrix4(matrix);
        const r = Math.hypot(vertex.x, vertex.z);
        if (plumbing.includes(mesh)) {
          assert.ok(vertex.y < 0 && r < 4.44, "lower suspension inside cap");
        } else {
          assert.ok(
            vertex.y <= 1.21 && r <= (mesh.isInstancedMesh ? 4.6 : 4.51),
            "lower rack within projected envelope",
          );
        }
      }
    }
  }
  assert.ok(omitted / 3 > 30000);
  // Check actual opaque top faces along the rim and at the shaft axis.
  const ray = new T.Raycaster();
  for (let i = 0; i < 81; i++) {
    const a = (i * Math.PI) / 40,
      r = i === 80 ? 0.03 : 4.441;
    ray.set(
      new T.Vector3(Math.sin(a) * r, 20, Math.cos(a) * r),
      new T.Vector3(0, -1, 0),
    );
    assert.ok(
      ray
        .intersectObject(rack)
        .some(
          (hit) =>
            Math.abs(hit.point.y - 3.575) < 0.0001 &&
            hit.object.material.depthWrite &&
            !hit.object.material.transparent,
        ),
    );
  }
  const ortho = new T.OrthographicCamera(-12, 12, 12, -12, 0.1, 200);
  draw(ortho, 2.3, 20.6);
  assert.deepEqual(snapshot(), full);
  draw(lens, 2.3, 20.6);
  assert.deepEqual(snapshot(), narrow);
  lens.near = 17.5;
  draw(lens, 2.3, 20.6);
  assert.deepEqual(
    snapshot().slice(0, -plumbing.length),
    full.slice(0, -plumbing.length),
  );
  lens.near = 0.1;
  draw(lens, 2.3, 20.6);
  assert.deepEqual(snapshot(), narrow);
  draw(lens, 18, 0);
  assert.deepEqual(snapshot(), full);
});

test("a stationary archive lens reuses the hall bounds while the extraction arm keeps moving", (t) => {
  const { room, state, renderer } = setup(t);
  room.skip();
  room.render(0, 0, false);
  t.after(() => room.dispose());
  const lens = new T.PerspectiveCamera(62, 16 / 9, 0.1, 200);
  lens.position.set(0, 0, 15);
  const hall = state.hall;
  const probes = t.mock.method(T.Frustum.prototype, "intersectsBox");
  function draw(ms) {
    const before = probes.mock.callCount();
    room.machine.render(ms, 0, false, room.machine.view.snapshot(ms));
    lens.updateMatrixWorld();
    hall.onBeforeRender(renderer, hall, lens);
    return probes.mock.callCount() - before;
  }
  const full = draw(0);
  assert.ok(full > 80);
  const links = hall.children.find(
    (m) =>
      m.isInstancedMesh &&
      m.geometry.hasAttribute("alloyIndex") &&
      m.instanceMatrix.count === 2,
  );
  const start = links.instanceMatrix.version;
  assert.equal(draw(1800), 5);
  assert.ok(links.instanceMatrix.version > start);
  lens.setViewOffset(1440, 900, 200, 0, 480, 900);
  assert.equal(draw(1800), full);
  assert.equal(draw(1810), 5);
  lens.rotation.y = Math.PI;
  assert.equal(draw(1810), full);
  assert.equal(links.count, 0);
});

test("the final archive lens keeps every visible arch, skylight and balcony triangle on desktop and mobile", (t) => {
  const { room, entries, sound, renderer } = setup(t);
  const scene = new T.Scene();
  t.after(() => {
    room.dispose();
    disposeScene(scene);
  });
  const camera = new T.PerspectiveCamera(39, 1, 0.1, 200);
  const machine = archive(
    scene,
    camera,
    sound,
    (i) => entries[i],
    () => {},
  );
  const walls = scene
    .getObjectByName("Archive shell")
    .children.filter((m) => Array.isArray(m.material));
  assert.equal(walls.length, 3);
  const point = new T.Vector3(),
    box = new T.Box3(),
    lens = new T.Frustum(),
    matrix = new T.Matrix4();
  let skipped = 0;
  function inspect(view, verify) {
    view.updateMatrixWorld();
    scene.updateMatrixWorld();
    scene.onBeforeRender(renderer, scene, view);
    lens.setFromProjectionMatrix(
      matrix.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse),
    );
    let triangles = 0,
      calls = 0;
    for (const mesh of walls) {
      const { index, groups, attributes } = mesh.geometry;
      assert.equal(index.version, 0);
      assert.ok(groups.length <= 3);
      calls += groups.length;
      for (const group of groups) triangles += group.count / 3;
      if (!verify) continue;
      let start = 0;
      for (let i = 0; i <= groups.length; i++) {
        const end = groups[i]?.start ?? index.count;
        for (let j = start; j < end; j += 3) {
          box.makeEmpty();
          for (let k = j; k < j + 3; k++) {
            point
              .fromBufferAttribute(attributes.position, index.getX(k))
              .applyMatrix4(mesh.matrixWorld);
            box.expandByPoint(point);
          }
          skipped++;
          if (lens.intersectsBox(box))
            assert.fail("missing visible gallery face " + box.min.toArray());
        }
        if (i < groups.length) start = end + groups[i].count;
      }
    }
    return { triangles, calls };
  }
  for (const aspect of [16 / 9, 390 / 844]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    let total = 0,
      draws = 0,
      frames = 0;
    for (const zoom of [1, 1.65]) {
      for (let ms = 0; ms <= duration; ms += 120) {
        for (const side of [0, 1, -1]) {
          const shot = machine.view.snapshot(ms);
          shot.orbit = side;
          shot.elevation = side * 0.7;
          shot.lens.value = shot.lens.zoom = zoom;
          machine.render(ms, 0, false, shot);
          const { triangles, calls } = inspect(camera, ms % 600 === 0);
          frames++;
          total += triangles;
          draws += calls;
        }
      }
    }
    assert.ok(
      total > 0 && total / frames < (aspect > 1 ? 12000 : 7000),
      "gallery triangles " + total / frames,
    );
    assert.ok(draws / frames < 3.7, "gallery submissions " + draws / frames);
  }
  // The descent and reader replace the machine camera after posing.
  const shaft = new T.PerspectiveCamera(56, 1, 0.1, 200);
  shaft.position.set(0, 19, 1);
  shaft.lookAt(0, 0, 0);
  inspect(shaft, true);
  shaft.setViewOffset(1440, 900, 960, 0, 480, 900);
  inspect(shaft, true);
  assert.ok(skipped > 1000000);
});

test("portrait descent finishes before the lip and matches every geometry buffer of the direct archive", (t) => {
  const { room, state, entries, sound, renderer } = setup(t, 0.47);
  for (let i = 0; i < 220; i++) {
    room.render(i * 16, i ? 16 : 0, false);
    if (room.machine) break;
  }
  assert.equal(state.underground, 0);
  assert.equal(room.machine.focused, 3);
  for (let i = 1; i <= 220 && room.moving; i++)
    room.render(500 + i * 16, 16, false);
  assert.ok(!room.moving && state.underground > 0);
  const direct = new T.Scene(),
    camera = new T.PerspectiveCamera(39, 0.47, 0.1, 200);
  const machine = archive(
    direct,
    camera,
    sound,
    (i) => entries[i],
    () => {},
    () => entries.length,
  );
  machine.beginBrowse(3);
  machine.render(0, 0, false);
  direct.updateMatrixWorld();
  direct.onBeforeRender(renderer, direct, camera);
  assert.ok(camera.position.distanceTo(room.camera.position) < 1e-6);
  assert.equal(camera.zoom, room.camera.zoom);
  function buffers(scene) {
    const all = [];
    scene.traverse((o) => {
      if (o.isMesh)
        for (const a of [
          ...Object.values(o.geometry.attributes),
          o.geometry.index,
        ])
          if (a) all.push(a.array);
    });
    return all;
  }
  assert.deepEqual(buffers(state.hall), buffers(direct));
  disposeScene(direct);
  room.ascend();
  room.skip();
  room.render(5000, 0, false);
  assert.ok(room.outside);
  room.dispose();
  assert.equal(renderer.toneMapping, T.NoToneMapping);
  assert.equal(renderer.toneMappingExposure, 1);
  assert.equal(state.released, 1);
});

for (const mode of ["skip", "reduced motion", "starting over the well"]) {
  test(
    mode + " exposes a complete rack in the first underground frame",
    (t) => {
      const { room, state } = setup(t, 1.6, mode === "starting over the well");
      if (mode === "skip") room.skip();
      room.render(0, 0, mode === "reduced motion");
      assert.equal(state.underground, 1);
      assert.equal(room.machine.focused, 3);
      assert.equal(state.maps, 1);
      room.dispose();
      assert.equal(state.released, 1);
    },
  );
}
