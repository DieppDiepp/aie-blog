const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  T = require("three");
const lib = (n) => require("./.compiled/" + n);
const { Walker, spawn } = lib("movement"),
  { piano, pianoSeat, byPiano } = lib("piano-place");
const { landing, pickDestination, toAtlas } = lib("atlas");
const { Thoughts, Aside, lines } = lib("aside");
test("piano terrace matches the atlas, taps and assisted paths on every island", () => {
  assert.deepEqual(
    pickDestination(toAtlas(piano.x), toAtlas(piano.z), 1000),
    pianoSeat,
  );
  assert.deepEqual(
    lib("touch").pickWalk({ ...piano, y: 5 }, { x: 0, y: -1, z: 0 }, spawn),
    pianoSeat,
  );
  const goal = landing(pianoSeat);
  assert.ok(byPiano(goal) && lib("archipelago").onLand(goal.x, goal.z));
  for (const from of [
    spawn,
    ...lib("zones").zones.map(landing),
    landing(lib("chess-place").chessSeat),
  ]) {
    const w = new Walker({ ...from });
    w.walkTo(goal);
    for (let i = 0; i < 1650 && w.goal; i++) {
      w.step(1 / 60);
      assert.ok(
        Math.hypot(w.pose.x - piano.x, w.pose.z - piano.z) >
          piano.radius - 1e-6,
      );
    }
    assert.ok(byPiano(w.pose) && !w.goal, JSON.stringify(w.pose));
  }
});
test("recital seats the same rig and restores the walker and lens after an early exit or a full orbit", () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(53, 16 / 9, 0.1, 300);
  const actor = lib("visitorModel").explorer(scene),
    animate = lib("visitor").animateVisitor(actor),
    walker = new Walker(landing(pianoSeat));
  const city = {
    actor,
    walker,
    reaction: animate.reaction,
    render(dt, time, reduced, perform) {
      walker.step(dt);
      animate(walker, time, dt, reduced);
      perform();
    },
  };
  const sound = { hush() {}, leaveConcert() {}, muted: true };
  const session = lib("concert").concert(scene, city, camera, sound, () => {});
  const hand = actor.limbs[0].forearm;
  let time = 0;
  function sample(n, reduced) {
    let view;
    for (let i = 0; i < n && session.active; i++) {
      view = session.render(0.04, (time += 40), reduced);
      assert.ok(view.matrixWorld.elements.every(Number.isFinite));
      assert.ok(actor.body.position.toArray().every(Number.isFinite));
    }
    return view;
  }
  for (const aspect of [16 / 9, 390 / 844]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    for (const n of [5, 24, 100]) {
      const before = { ...walker.pose };
      session.enter();
      session.controls.play(0);
      assert.equal(session.controls.status().index, -1);
      const view = sample(n, false);
      if (n === 100) {
        assert.ok(!session.moving);
        assert.equal(hand.matrixAutoUpdate, false);
        for (let i = 0; i < 3; i++) {
          const head = actor.head
            .localToWorld(new T.Vector3(0, 0.16, 0))
            .project(view);
          assert.ok(
            Math.abs(head.x) < 0.9 && head.x < 0.35 && Math.abs(head.y) < 0.84,
            JSON.stringify(head),
          );
          session.controls.angle();
          sample(42, false);
        }
      }
      session.controls.close();
      assert.equal(sample(100, false), camera);
      assert.equal(session.active, false);
      assert.equal(hand.matrixAutoUpdate, true);
      assert.deepEqual(walker.pose, before);
    }
  }
  session.enter();
  sample(1, true);
  assert.equal(hand.matrixAutoUpdate, false);
  session.controls.close();
  assert.equal(sample(1, true), camera);
  assert.equal(hand.matrixAutoUpdate, true);
  session.nearby(60, 40);
  assert.equal(scene.getObjectByName("Celestial grand").visible, false);
  lib("parts").disposeScene(scene);
});
test("self-talk loads one local clip, follows speech energy and cancels even during decode", async (t) => {
  const initial = Object.getOwnPropertyDescriptor(global, "document");
  global.document = { hidden: false, hasFocus: () => true };
  t.after(() =>
    initial
      ? Object.defineProperty(global, "document", initial)
      : delete global.document,
  );
  let count = 0,
    stops = 0;
  const mock = t.mock.method(global, "fetch", async (url) => {
    assert.ok(url.startsWith("/station/voice/"));
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) };
  });
  const ctx = {
    currentTime: 1,
    state: "running",
    decodeAudioData: async () => ({
      sampleRate: 300,
      getChannelData: () => new Float32Array(40).fill(0.4, 10, 20),
    }),
    createBufferSource: () => ({
      context: ctx,
      start() {
        count++;
      },
      stop() {
        stops++;
      },
      connect() {},
      disconnect() {},
    }),
  };
  const gains = [],
    words = [];
  const aside = new Aside(
    ctx,
    { gain: {} },
    { gain: { setTargetAtTime: (v) => gains.push(v) } },
    (s) => words.push(s),
  );
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  assert.equal(aside.speak("core", 0), false);
  assert.equal(mock.mock.callCount(), 0);
  assert.equal(aside.speak("core", 75), true);
  await tick();
  assert.equal(aside.caption, lines.core);
  ctx.currentTime = 1.035 + 1 / 30;
  assert.ok(aside.mouth > 0.95);
  ctx.currentTime += 0.1;
  assert.equal(aside.mouth, 0);
  assert.equal(aside.speak("wind", 75), false);
  aside.stop();
  assert.deepEqual(gains, [0.36, 1]);
  assert.deepEqual(words, [lines.core, ""]);
  ctx.currentTime += 18;
  assert.equal(aside.speak("core", 75), false);
  assert.ok(aside.speak("piano", 75));
  await Promise.resolve();
  aside.stop();
  await tick();
  assert.equal(aside.caption, "");
  assert.equal(count, 1);
  assert.equal(stops, 1);
  for (const key of Object.keys(lines)) {
    const path = "public/station/voice/" + key + ".mp3";
    assert.ok(fs.statSync(path).size < 26000 && fs.statSync(path).size > 5000);
  }
});
test("a single remark on arrival, with mouth closure in silence and reduced motion", () => {
  const actor = lib("visitorModel").explorer(new T.Scene()),
    animate = lib("visitor").animateVisitor(actor);
  const w = new Walker({ ...spawn }),
    thoughts = new Thoughts(),
    said = [];
  for (let i = 0; i < 100; i++)
    thoughts.step(w, 0.04, "piano", (key) => !!said.push(key));
  assert.deepEqual(said, ["piano"]);
  assert.equal(lib("walk-options").walkOptions({ voice: 0 }).voice, 0);
  const sample = (n, reduce = false) => {
    for (let i = 0; i < n; i++) animate(w, i * 40, 0.04, reduce);
  };
  sample(49);
  assert.ok(actor.mood.x > 0.4);
  animate.reaction.voice = 0.95;
  sample(4);
  assert.ok(actor.mood.w > 0.8);
  animate.reaction.voice = 0;
  sample(10);
  assert.ok(actor.mood.w < 0.02);
  animate.reaction.voice = 1;
  sample(1, true);
  assert.equal(actor.mood.length(), 0);
});
