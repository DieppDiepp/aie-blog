const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pieces, preparation, Recital } = require("./.compiled/recital.js");

// Advance the wall timer and the audio clock independently.
function stage(t, bank) {
  const timers = new Set(),
    nodes = new Set(),
    sources = [],
    buffers = [];
  t.mock.method(globalThis, "setInterval", (fn) => {
    timers.add(fn);
    return fn;
  });
  t.mock.method(globalThis, "clearInterval", (fn) => {
    timers.delete(fn);
  });
  function port(props) {
    return {
      ...props,
      connect(n) {
        nodes.add(this);
        this.output = n;
        return n;
      },
      disconnect() {
        nodes.delete(this);
      },
    };
  }
  let maxVoices = 0;
  const ctx = {
    currentTime: 5,
    state: "running",
    createBuffer(channels, frames, rate) {
      assert.equal(channels, 1);
      const data = new Float32Array(frames);
      buffers.push(data);
      return { duration: frames / rate, getChannelData: () => data };
    },
    createBufferSource() {
      const node = port({
        playbackRate: { value: 1 },
        start(at) {
          assert.ok(at >= ctx.currentTime);
          this.at = at;
        },
        stop(at) {
          this.until = at;
        },
      });
      sources.push(node);
      return node;
    },
    createGain() {
      return port({
        gain: {
          value: 1,
          setTargetAtTime(v, at, decay) {
            assert.ok(Number.isFinite(v) && Number.isFinite(at) && decay > 0);
            this.target = v;
          },
          cancelScheduledValues(at) {
            assert.ok(Number.isFinite(at));
          },
        },
      });
    },
    createStereoPanner() {
      return port({ pan: { value: 0 } });
    },
  };
  const player = new Recital(ctx, {}, bank);
  const advance = (seconds, pump = true) => {
    ctx.currentTime += seconds;
    for (const s of sources)
      if (s.onended && s.until <= ctx.currentTime) s.onended();
    if (pump) for (const fn of timers) fn();
    maxVoices = Math.max(maxVoices, nodes.size / 3);
  };
  return {
    player,
    ctx,
    nodes,
    timers,
    sources,
    buffers,
    advance,
    budget: () => maxVoices,
  };
}

function installAudio(t, ctx) {
  const noop = () => {};
  ctx.sampleRate = 8000;
  ctx.createPeriodicWave = noop;
  ctx.close = async () => {};
  const createGain = ctx.createGain;
  ctx.createGain = () => {
    const gain = createGain();
    Object.assign(gain.gain, {
      setValueAtTime: noop,
      linearRampToValueAtTime: noop,
      exponentialRampToValueAtTime: noop,
    });
    return gain;
  };
  ctx.createOscillator = () =>
    Object.assign(ctx.createBufferSource(), {
      setPeriodicWave: noop,
      frequency: { setValueAtTime: noop, exponentialRampToValueAtTime: noop },
      detune: { setValueAtTime: noop, linearRampToValueAtTime: noop },
    });
  const doc = { hidden: false, hasFocus: () => !doc.hidden };
  for (const [name, value] of Object.entries({
    document: doc,
    window: globalThis,
    AudioContext: class {
      constructor() {
        return ctx;
      }
    },
  })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() =>
      old
        ? Object.defineProperty(globalThis, name, old)
        : delete globalThis[name],
    );
  }

  return doc;
}

test("each floor replays one short boot sample per strike and falls silent on mute or blur", (t) => {
  const { ctx, nodes, sources, buffers, advance } = stage(t);
  const doc = installAudio(t, ctx);
  const sound = new (require("./.compiled/sound").StationSound)();
  sound.step("desk", 1, 2);
  assert.equal(buffers.length, 0);
  sound.unlock();
  const base = nodes.size,
    initial = buffers.length,
    surfaces = ["deck", "desk", "lab", "plaza", "sky", "water"];
  for (const floor of surfaces) {
    sound.step(floor, 2, 2);
    const first = sources.at(-1);
    assert.equal(nodes.size, base + 2);
    assert.ok(first.buffer.duration <= 0.221);
    const data = first.buffer.getChannelData(0);
    assert.equal(data[0], 0);
    assert.equal(Math.abs(data.at(-1)), 0);
    const level = Math.sqrt(
      data.reduce((sum, x) => sum + x * x, 0) / data.length,
    );
    // Bound the gain at the actual step output, not the overall score.
    // A long dry scuff or sharp high-frequency scrape fails even if quiet.
    assert.ok(first.output.gain.value < 0.43);
    const energy = level * level * data.length;
    const tail = data.slice(882).reduce((sum, x) => sum + x * x, 0);
    const edge = data.reduce(
      (sum, x, i) => sum + (x - (data[i - 1] ?? 0)) ** 2,
      0,
    );
    assert.ok(edge < 0.034 * energy, floor + " attack");
    assert.ok(
      tail < (floor === "water" ? 0.06 : 0.007) * energy,
      floor + " decay",
    );
    assert.ok(energy * first.output.gain.value ** 2 < 0.7);
    assert.ok(level > 0.02 && level < 0.055, floor + " RMS " + level);
    advance(0.3);
    assert.equal(nodes.size, base);
    sound.step(floor, 3, 2);
    const next = sources.at(-1);
    assert.equal(first.buffer, next.buffer);
    assert.notEqual(first.playbackRate.value, next.playbackRate.value);
    advance(0.3);
  }
  const bank = buffers.slice(initial);
  assert.equal(bank.length, surfaces.length);
  assert.ok(bank.reduce((s, data) => s + data.byteLength, 0) < 100000);
  assert.equal(new Set(bank.map((data) => data[200])).size, surfaces.length);
  sound.step("lab", 4, 8);
  assert.ok(sources.at(-1).output.gain.value <= 0.54);
  assert.ok(
    sources.at(-1).output.gain.value > sources.at(-2).output.gain.value,
  );
  sound.muted = true;
  assert.equal(nodes.size, base);
  const count = sources.length;
  sound.step("deck", 5, 5);
  sound.muted = false;
  doc.hidden = true;
  sound.step("deck", 6, 5);
  doc.hidden = false;
  sound.concert(() => {});
  sound.step("deck", 7, 5);
  sound.leaveConcert();
  assert.equal(sources.length, count);
  sound.step("water", 8, 3);
  assert.equal(sources.length, count + 1);
  sound.background(false);
  assert.equal(nodes.size, base);
  sound.dispose();
});

test("the score resumes the audible bar across blur, mute and piano, even if the next bar was queued", (t) => {
  const { ctx, sources, timers, advance } = stage(t);
  const doc = installAudio(t, ctx);
  const { StationSound } = require("./.compiled/sound");
  for (const [theme, period, held] of [
    ["interstellar", 120 / 52, 1.28],
    ["nocturne", 480 / 76, 5.18],
  ]) {
    const sound = new StationSound();
    sound.musicTheme = theme;
    sound.music(true);
    const activeRoots = () =>
      sources.filter((s) => s.onended && s.output.output.pan.value === 0);
    sound.unlock();
    const first = activeRoots()[0];
    // No audio time has passed. Repeated visibility changes while the
    // context is suspended must not skip the opening chord.
    for (let j = 0; j < 4; j++) {
      sound.muted = true;
      sound.muted = false;
      assert.equal(
        activeRoots()[0].frequency.value,
        first.frequency.value,
        theme + " opening",
      );
    }
    advance(held + 0.03);
    const [current, queued] = activeRoots();
    assert.ok(queued.at > ctx.currentTime);
    doc.hidden = true;
    sound.background(false);
    sound.background(false);
    assert.equal(timers.size, 0);
    advance(63);
    const n = sources.length;
    doc.hidden = false;
    sound.background(true);
    const [resumed, next] = activeRoots();
    assert.equal(resumed.frequency.value, current.frequency.value);
    assert.equal(next.frequency.value, queued.frequency.value);
    assert.ok(
      Math.abs(next.at - resumed.at - (period - held)) < 1e-6,
      theme + " beat",
    );
    assert.ok(
      sources.slice(n).every((s) => s.at >= ctx.currentTime && s.until > s.at),
    );
    // A second interruption near the downbeat retains the fraction left.
    advance(0.43);
    sound.concert(() => {});
    advance(12);
    assert.equal(timers.size, 0);
    sound.leaveConcert();
    const [returning, following] = activeRoots();
    assert.equal(returning.frequency.value, current.frequency.value);
    assert.ok(
      Math.abs(following.at - returning.at - (period - held - 0.4)) < 1e-6,
    );
    sound.muted = true;
    assert.equal(activeRoots().length, 0);
    sound.dispose();
  }
});

test("resuming on the last beat restores the fading organ without repeating the melody or skipping the loop", (t) => {
  const { ctx, sources, advance } = stage(t);
  installAudio(t, ctx);
  const gain = ctx.createGain;
  ctx.createGain = () => {
    const node = gain();
    node.gain.setValueAtTime = (value, time) => {
      assert.ok(time >= ctx.currentTime);
      node.initial = value;
    };
    return node;
  };
  const score = new (require("./.compiled/score").StationScore)(ctx, {});
  score.start();
  const downbeat = sources[0].at + (32 * 120) / 52;
  while (ctx.currentTime + 1 < downbeat - 0.22) advance(1);
  advance(downbeat - 0.22 - ctx.currentTime);
  score.stop();
  advance(0.08);
  score.stop(true);
  advance(30);
  const n = sources.length;
  score.start();
  const voices = sources.slice(n);
  const [last, first] = voices.filter((s) => s.output.output.pan.value === 0);
  assert.equal(first.frequency.value, sources[0].frequency.value);
  assert.ok(Math.abs(first.at - last.at - 0.22) < 1e-7);
  assert.equal(
    voices.filter((s) => s.at < first.at).length,
    4,
    "only the sustained chord",
  );
  assert.ok(
    last.output.initial > 0 && last.output.initial < 0.043 * 0.64 * 0.78,
  );
  assert.equal(first.output.initial, 0);
  score.dispose();
});

test("Day One starts once, swaps with the nocturne and stays silent behind the piano or a hidden tab", (t) => {
  const { ctx, sources, nodes, timers, advance } = stage(t);
  const doc = installAudio(t, ctx);
  const ramps = [];
  const gain = ctx.createGain;
  ctx.createGain = () => {
    const node = gain();
    node.gain.linearRampToValueAtTime = (value, time) =>
      ramps.push({ node, value, time });
    return node;
  };
  const sound = new (require("./.compiled/sound").StationSound)();
  sound.music(true);
  sound.unlock();
  const first = sources[0],
    bus = first.output.output.output;
  assert.ok(ramps.some((r) => r.node === bus && r.value === 3.4));
  assert.equal(sources[4].frequency.value, 440);
  assert.ok(Math.abs(sources[5].frequency.value - 659.255) < 0.01);
  const count = sources.length;
  sound.unlock();
  sound.musicTheme = "interstellar";
  assert.equal(sources.length, count);
  const start = first.at;
  for (let i = 0; i < 76; i++) advance(1);
  const roots = sources.filter((s) => s.output.output.pan.value === 0);
  assert.ok(roots.length >= 33);
  for (const [i, root] of roots.entries())
    assert.ok(Math.abs(root.at - start - (i * 120) / 52) < 1e-7);
  assert.ok(nodes.size < 90, "release expired notes");
  sound.musicTheme = "nocturne";
  const next = sources.length;
  assert.equal(timers.size, 1);
  sound.musicTheme = "interstellar";
  assert.ok(sources.length > next);
  assert.equal(timers.size, 1);
  advance(0.25);
  assert.ok(sources.slice(0, next).every((s) => !s.onended));
  doc.hidden = true;
  sound.background(false);
  sound.musicTheme = "nocturne";
  assert.ok(sources.every((s) => !s.onended));
  assert.equal(timers.size, 0);
  doc.hidden = false;
  sound.background(true);
  assert.equal(timers.size, 1);
  sound.concert(() => {});
  sound.musicTheme = "interstellar";
  assert.equal(timers.size, 0);
  sound.leaveConcert();
  assert.equal(timers.size, 1);
  sound.muted = true;
  assert.equal(timers.size, 0);
  assert.ok(sources.every((s) => !s.onended));
  sound.dispose();
});

test("cinematic concert follows the audible measure, yields to manual framing and returns to wide on stop", (t) => {
  const T = require("three"),
    lib = (n) => require("./.compiled/" + n);
  const { concert, concertShot } = lib("concert");
  const { ctx, advance } = stage(t);
  const sound = new (lib("sound").StationSound)();
  const scene = new T.Scene(),
    actor = lib("visitorModel").explorer(scene),
    walker = new (lib("movement").Walker)(
      lib("atlas").landing(lib("piano-place").pianoSeat),
    );
  const cam = new T.PerspectiveCamera(53, 16 / 9, 0.1, 300);
  const session = concert(
    scene,
    {
      actor,
      walker,
      reaction: {},
      render(dt, now, reduce, staging) {
        staging?.pose();
      },
    },
    cam,
    sound,
    () => {},
  );
  installAudio(t, ctx);
  const ctl = session.controls;
  session.enter();
  ctl.play(0);
  let time = 0;
  function tick(n, reduced = false) {
    let view;
    for (let i = 0; i < n; i++) {
      advance(0.05, true);
      time += 50;
      view = session.render(0.05, time, reduced);
    }
    return view.position.clone();
  }
  const wide = tick(1, true);
  assert.ok(ctl.status().cinematic);
  assert.ok(tick(70).distanceTo(wide) < 0.15);
  const keys = tick(100);
  assert.ok(keys.y > wide.y + 0.5);
  ctl.angle();
  assert.equal(ctl.status().cinematic, false);
  const locked = tick(65);
  assert.ok(tick(145).distanceTo(locked) < 0.18);
  ctl.direct();
  assert.ok(ctl.status().cinematic);
  assert.ok(tick(115).distanceTo(locked) > 4);
  ctl.play(0);
  assert.ok(tick(56).distanceTo(wide) < 0.2);
  assert.ok(!session.moving);
  ctl.play(1);
  tick(13);
  ctl.play(1);
  tick(1);
  assert.ok(session.moving, "the hands still have to lift after stopping");
  tick(9);
  assert.ok(
    !session.moving,
    "returning to rest must let the frame clock sleep",
  );
  for (let i = 0; i < 4; i++) {
    assert.equal(concertShot(i, -1, 0), 0);
    assert.equal(concertShot(i, 5, 0.9), 0);
    assert.deepEqual(
      [
        ...new Set(
          Array.from({ length: 16 }, (_, bar) => concertShot(i, bar, 0)),
        ),
      ].sort(),
      [0, 1, 2, 3],
    );
  }
  session.leave();
  lib("parts").disposeScene(scene);
});

test("the concert follows the audio clock without panel polling and mute clears both tracks even mid-crossfade", (t) => {
  const T = require("three"),
    lib = (n) => require("./.compiled/" + n);
  const scene = new T.Scene(),
    actor = lib("visitorModel").explorer(scene);
  const walker = new (lib("movement").Walker)(
    lib("atlas").landing(lib("piano-place").pianoSeat),
  );
  const sound = new (lib("sound").StationSound)();
  const concert = lib("concert").concert(
    scene,
    {
      actor,
      walker,
      reaction: {},
      render(dt, now, reduce, staging) {
        staging?.pose();
      },
    },
    new T.PerspectiveCamera(),
    sound,
    () => {},
  );
  const { ctx, nodes, advance, sources, timers } = stage(t);
  const active = () => sources.filter((s) => s.onended);
  const doc = installAudio(t, ctx);
  sound.musicVolume = 40;
  sound.music(true);
  assert.equal(nodes.size, 0, "no Web Audio before interaction");
  sound.unlock();
  assert.equal(timers.size, 1);
  const music = active()[0].output.output.output.output;
  assert.equal(music.gain.value, 0.5);
  const count = sources.length;
  sound.musicVolume = 80;
  assert.equal(music.gain.target, 1);
  assert.equal(sources.length, count);
  assert.equal(
    music.output.gain.target,
    undefined,
    "keep speech ducking independent",
  );
  advance(1);
  sound.music(false);
  assert.ok(active().length > 0, "normal fade");
  sound.muted = true;
  assert.equal(active().length, 0);
  assert.equal(timers.size, 0);
  sound.muted = false;
  sound.music(true);
  sound.pianoVolume = 60;
  const program = concert.controls;
  const updates = [];
  const unsubscribe = program.subscribe(() => updates.push(program.status()));
  concert.enter();
  program.play(0);
  assert.equal(timers.size, 0, "wait for bench");
  concert.render(0.04, 0, true);
  assert.equal(timers.size, 1);
  const piano = active().at(-1).output.output.output;
  assert.equal(piano.gain.value, 0.75);
  for (let tick = 0; tick < 70; tick++) {
    advance(1 / 60, tick % 6 === 0);
    concert.render(1 / 60, (tick * 1000) / 60, false);
  }
  assert.deepEqual(
    updates.map((s) => [s.index, s.seconds]),
    [
      [0, 0],
      [0, 1],
    ],
  );
  const before = program.status();
  sound.pianoVolume = 20;
  assert.equal(piano.gain.target, 0.25);
  assert.equal(music.gain.target, 1);
  assert.equal(program.status(), before);
  program.play(1);
  advance(0.12);
  program.play(2);
  assert.ok(active().length > 0);
  sound.muted = true;
  assert.equal(active().length, 0);
  assert.equal(timers.size, 0);
  assert.equal(program.status().index, -1);
  sound.muted = false;
  assert.equal(timers.size, 0, "unmute never restarts a stopped track");
  program.play(3);
  advance(0.19);
  doc.hidden = true;
  sound.background(false);
  program.play(0);
  assert.equal(active().length, 0);
  assert.equal(timers.size, 0);
  assert.equal(program.status().index, -1);
  doc.hidden = false;
  sound.background(true);
  assert.equal(timers.size, 0, "still at the piano");
  unsubscribe();
  const n = updates.length;
  program.play(2);
  advance(pieces[2].duration + 1);
  concert.render(0.04, 4000, false);
  assert.equal(program.status().index, -1);
  assert.equal(updates.length, n);
  program.close();
  concert.render(0.04, 4100, true);
  assert.ok(!nodes.has(piano));
  assert.equal(timers.size, 1, "the plaza score returns on exit");
  sound.play("confirm");
  assert.ok(active().some((s) => s.at > ctx.currentTime));
  doc.hidden = true;
  sound.background(false);
  assert.equal(timers.size, 0);
  assert.equal(active().length, 0);
  sound.dispose();
  lib("parts").disposeScene(scene);
});

test("opening samples transfer once per root, and neither a failed worker nor an early leave retains the bank", (t) => {
  const { Soundboard } = require("./.compiled/recital");
  const { synthesize } = require("./.compiled/piano-wave");
  const queued = [];
  let terminated = 0;
  const worker = {
    postMessage: (request) => queued.push(request),
    terminate: () => terminated++,
  };
  const bank = new Soundboard(() => worker);
  const { ctx, player, buffers } = stage(t, bank);
  assert.equal(buffers.length, 0);
  const previous = Object.getOwnPropertyDescriptor(global, "self");
  t.after(() =>
    previous
      ? Object.defineProperty(global, "self", previous)
      : delete global.self,
  );
  const rendered = new Map();
  global.self = {
    postMessage(message, options) {
      const copy = structuredClone(message, options);
      assert.equal(message.data.byteLength, 0);
      rendered.set(copy.key, copy);
    },
  };
  require("./.compiled/piano.worker.js");
  for (const request of queued) self.onmessage({ data: request });
  const { data } = rendered.get(63);
  const whole = new Float32Array(4 * 24000);
  synthesize(whole, 63);
  assert.ok(data.length < whole.length);
  assert.deepEqual(data, whole.subarray(0, data.length));
  worker.onmessage({ data: rendered.get(63) });
  const instant = t.mock.method(
    require("./.compiled/piano-wave"),
    "synthesize",
  );
  const first = bank.sample(ctx, 64);
  assert.equal(instant.mock.callCount(), 0);
  assert.deepEqual(first.getChannelData(0), data);
  assert.equal(first, bank.sample(ctx, 62));
  player.start(0);
  assert.equal(instant.mock.callCount(), 1);
  // Key 36 was already needed on the audio clock. Its late reply must not replace the attack.
  const bass = bank.sample(ctx, 36);
  worker.onmessage({ data: rendered.get(36) });
  assert.equal(bank.sample(ctx, 36), bass);
  assert.deepEqual(bass.getChannelData(0), rendered.get(36).data);
  player.start(1);
  assert.equal(new Set(queued.map((q) => q.key)).size, queued.length);
  worker.onerror();
  assert.equal(terminated, 1);
  assert.equal(worker.onmessage, null);
  assert.ok(bank.sample(ctx, 84).duration > 0);
  player.dispose();
  assert.equal(terminated, 1);
  const aborted = new Soundboard(() => worker);
  aborted.dispose();
  assert.equal(worker.onmessage, null);
  assert.equal(terminated, 2);
});

function sampleIdle() {
  let pending;
  return {
    defer(run) {
      assert.equal(pending, undefined, "only one idle job for the bank");
      pending = run;
      return () => {
        pending = undefined;
      };
    },
    get next() {
      return pending;
    },
    tick(until = -Infinity) {
      const run = pending;
      pending = undefined;
      assert.ok(run);
      run(until);
    },
    drain() {
      let count = 0;
      while (pending) {
        assert.ok(++count <= 24, "idle queue failed to empty");
        this.tick(Infinity);
      }
    },
  };
}

test("blocked piano workers prepare the four scores in idle slices and never synthesize in the scheduler", (t) => {
  const { Soundboard } = require("./.compiled/recital");
  const wave = require("./.compiled/piano-wave");
  const instant = t.mock.method(wave, "synthesize");
  const sliced = t.mock.method(wave, "renderWave");
  const idle = sampleIdle();
  const bank = new Soundboard(() => {
    throw Error("worker unavailable");
  }, idle.defer);
  const { player, advance, buffers, sources } = stage(t, bank);
  assert.equal(sliced.mock.callCount(), 0);
  idle.drain();
  assert.equal(buffers.length, 0);
  assert.ok(sliced.mock.callCount() > 0 && sliced.mock.callCount() <= 6);
  for (const [i, piece] of pieces.entries()) {
    player.start(i);
    for (let t = 0; t < piece.duration + 0.3; t += 0.1) {
      idle.drain();
      advance(0.1);
    }
    assert.equal(player.playing, false);
  }
  const roots = sliced.mock.calls.map((c) => c.arguments[1]);
  assert.equal(new Set(roots).size, roots.length);
  assert.equal(buffers.length, roots.length);
  assert.equal(instant.mock.callCount(), 0);
  assert.ok(sources.length > 500);
  player.dispose();
  assert.equal(idle.next, undefined);
});

test("a strike can finish a partially rendered root and an interrupted bench visit drops stale callbacks", (t) => {
  const { Soundboard } = require("./.compiled/recital");
  const wave = require("./.compiled/piano-wave");
  const idle = sampleIdle();
  const bank = new Soundboard(undefined, idle.defer);
  const { ctx, player } = stage(t, bank);
  const sliced = t.mock.method(wave, "renderWave");
  idle.tick();
  const [data, key] = sliced.mock.calls[0].arguments;
  const partial = data.slice(),
    expected = new Float32Array(data.length);
  wave.synthesize(expected, key);
  assert.notDeepEqual(partial, expected);
  const instant = t.mock.method(wave, "synthesize");
  const sample = bank.sample(ctx, key);
  assert.deepEqual(data, expected, "finish the same array");
  assert.deepEqual(sample.getChannelData(0), expected);
  assert.equal(instant.mock.callCount(), 0);
  idle.tick();
  const interrupted = idle.next;
  player.stop(true);
  assert.equal(idle.next, undefined);
  interrupted(Infinity);
  assert.equal(idle.next, undefined);
  player.start(0);
  const stale = idle.next;
  assert.ok(stale);
  player.dispose();
  stale(Infinity);
  assert.equal(idle.next, undefined);
});

test("changing the programme before sitting prioritizes the new score without starting the audio clock", (t) => {
  const { Soundboard } = require("./.compiled/recital");
  const wave = require("./.compiled/piano-wave");
  const idle = sampleIdle();
  const bank = new Soundboard(undefined, idle.defer);
  const { player, sources, advance } = stage(t, bank);
  const sliced = t.mock.method(wave, "renderWave");
  const instant = t.mock.method(wave, "synthesize");
  bank.prime(0);
  idle.tick();
  player.stop(true);
  bank.prime(1);
  idle.drain();
  assert.equal(sources.length, 0);
  assert.deepEqual(
    sliced.mock.calls.map((c) => c.arguments[1]),
    [63, 48, 51, 54, 60],
  );
  player.start(1);
  advance(0.1);
  assert.equal(instant.mock.callCount(), 0);
  assert.ok(sources.length >= 3);
  player.dispose();
});

test("a worker failure keeps completed samples and hands only missing roots to idle time", (t) => {
  const { Soundboard } = require("./.compiled/recital");
  const wave = require("./.compiled/piano-wave");
  const { ctx } = stage(t);
  for (const reason of ["messageerror", "truncated", "error", "post"]) {
    const idle = sampleIdle(),
      requests = [];
    let stopped = 0;
    const worker = {
      postMessage(r) {
        if (reason === "post" && requests.length) throw Error("worker stopped");
        requests.push(r);
      },
      terminate() {
        stopped++;
      },
    };
    const bank = new Soundboard(() => worker, idle.defer);
    const { key, frames } = requests[0];
    if (reason !== "post") {
      const receive = worker.onmessage;
      const data = new Float32Array(frames);
      wave.synthesize(data, key);
      receive({ data: { key, data } });
      assert.equal(idle.next, undefined);
      if (reason === "truncated")
        receive({ data: { key: requests[1].key, data: new Float32Array(1) } });
      else worker["on" + reason]();
      receive({ data: { key, data: new Float32Array(frames) } });
      assert.deepEqual(bank.sample(ctx, key).getChannelData(0), data);
    }
    assert.equal(stopped, 1);
    assert.equal(worker.onmessageerror, null);
    assert.ok(idle.next);
    idle.drain();
    const bass = bank.sample(ctx, 36).getChannelData(0);
    const expected = new Float32Array(bass.length);
    wave.synthesize(expected, 36);
    assert.deepEqual(bass, expected);
    bank.dispose();
    assert.equal(stopped, 1);
  }
});

test("the worker streams upcoming roots once and each transposed sample covers its full release", (t) => {
  const { Soundboard } = require("./.compiled/recital");
  const { synthesize, rate } = require("./.compiled/piano-wave");
  const requests = [];
  const worker = {
    postMessage(request) {
      requests.push(request);
    },
    terminate() {},
  };
  const bank = new Soundboard(() => worker);
  const { player, advance, sources } = stage(t, bank);
  const main = t.mock.method(require("./.compiled/piano-wave"), "synthesize");
  let loaded = 0,
    bytes = 0;
  function deliver() {
    while (loaded < requests.length) {
      const { key, frames } = requests[loaded++];
      assert.ok(Number.isInteger(frames) && frames > 0);
      const data = new Float32Array(frames);
      synthesize(data, key);
      bytes += data.byteLength;
      worker.onmessage({ data: { key, data } });
    }
  }
  deliver();
  assert.ok(bytes < 2.2e6, "opening bank " + bytes);
  for (const id of [3, 1, 0, 2]) {
    player.start(id);
    deliver();
    if (id === 3) assert.ok(bytes < 3.2e6, "only the first phrase is prepared");
    for (let i = 0; i < pieces[id].duration + 0.4; i += 0.1) {
      advance(0.1);
      deliver();
    }
  }
  assert.equal(main.mock.callCount(), 0, "no synthesis on the render thread");
  assert.equal(new Set(requests.map((r) => r.key)).size, requests.length);
  assert.ok(bytes < 6e6, "four performances " + bytes);
  assert.ok(sources.length > 500);
  for (const s of sources) {
    const remaining =
      s.buffer.duration - (s.until - s.at) * s.playbackRate.value;
    assert.ok(remaining >= 127 / rate, "truncated sustain");
  }
  player.dispose();
});

test("keyboard, expression and progress wait for the speakers without rescheduling audio", (t) => {
  const { player, advance, ctx, sources } = stage(t);
  ctx.baseLatency = 0.012;
  ctx.outputLatency = 0.16;
  const start = ctx.currentTime;
  player.start(0);
  assert.equal(sources[0].at, start + preparation);
  advance(preparation + 0.08);
  assert.deepEqual(player.keys, []);
  assert.equal(player.time, 0);
  assert.equal(player.lead.accent, 0);
  assert.equal(player.lead.right.key, 64);
  assert.ok(Math.abs(player.lead.right.delay - 0.092) < 1e-6);
  // A headset change during a chord must not jump its visual clock.
  ctx.outputLatency = 0;
  advance(0.101);
  assert.deepEqual(player.keys, [64, 36]);
  assert.ok(player.lead.accent > 0.6);
  assert.ok(Math.abs(player.time - 0.009) < 1e-6);
  advance(pieces[0].duration - 0.1);
  assert.ok(player.playing);
  advance(0.12);
  assert.equal(player.playing, false);
  player.start(1);
  advance(preparation + 0.016);
  assert.deepEqual(player.keys, [48]);
  player.stop(true);
  assert.equal(player.time, 0);
  assert.deepEqual(player.keys, []);
  ctx.outputLatency = NaN;
  ctx.baseLatency = -1;
  player.start(1);
  advance(preparation + 0.002);
  assert.deepEqual(player.keys, [48]);
  player.dispose();
});

// Use the same authored fingertip rings that go into the walk batch.
// Project the five pad vertices into the actual moving key's local box.
function contactProbe(board, rig) {
  const T = require("three");
  const profile = require("./.compiled/hand-profile");
  const keys = board.root.getObjectByName("Concert keys");
  keys.updateWorldMatrix(true, false);
  const transform = new T.Matrix4(),
    scale = new T.Vector3(),
    p = new T.Vector3();
  const digits = rig.limbs.flatMap(({ s, forearm }, i) => {
    const { position, tailoring } = forearm.children[0].geometry.attributes;
    return Array.from({ length: 5 }, (_, d) => {
      const thumb = d === 4;
      const base = thumb
        ? new T.Vector3(-s * 0.018, -0.358, 0.041)
        : new T.Vector3(0, -0.382, 0.0225 * d - 0.026);
      const axis = thumb
        ? new T.Vector3(0, -Math.cos(0.53), Math.sin(0.53))
        : new T.Vector3(-s * Math.sin(0.27), -Math.cos(0.27), 0);
      const end = base
        .clone()
        .addScaledVector(
          axis,
          thumb
            ? profile.thumb.length
            : profile.finger.length * [0.77, 0.96, 1, 0.89][d],
        );
      const ring = [];
      for (let j = 0; j < position.count; j++) {
        if (
          tailoring.getZ(j) !== 5 ||
          tailoring.getY(j) !== (thumb ? -1 : d + 1)
        )
          continue;
        p.fromBufferAttribute(position, j).sub(end);
        if (Math.abs(p.dot(axis)) < 0.0001) ring.push(p.clone());
      }
      assert.equal(ring.length, 8);
      return {
        ring,
        base,
        forearm,
        frame: new T.Matrix4(),
        palm: rig.fabric.uniforms.pianoPalm.value[i],
        goal: rig.pianoPads[i * 5 + d],
      };
    });
  });
  function check(note, used, anchors) {
    keys.getMatrixAt(note - 21, transform);
    transform.premultiply(keys.matrixWorld);
    scale.setFromMatrixScale(transform);
    transform.invert();
    let nearest = Infinity,
      which = -1;
    for (let i = 0; i < 10; i++) {
      const { ring, forearm, goal, frame, palm } = digits[i];
      frame.multiplyMatrices(forearm.matrixWorld, palm);
      if (goal.w < 0.99999) continue;
      p.set(goal.x, goal.y, goal.z).applyMatrix4(frame).applyMatrix4(transform);
      if (Math.abs(p.x) > 0.48 || p.z > 0 || p.z < -1) continue;
      let low = Infinity;
      for (const v of ring) {
        p.set(goal.x, goal.y, goal.z)
          .add(v)
          .applyMatrix4(frame)
          .applyMatrix4(transform);
        low = Math.min(low, p.y * scale.y);
      }
      if (Math.abs(low) < nearest) {
        nearest = Math.abs(low);
        which = i;
      }
    }
    if (which >= 0) {
      assert.ok(!used.has(which), "one pad on two keys");
      used.add(which);
      const { base, frame, goal } = digits[which];
      const length = p
        .set(goal.x, goal.y, goal.z)
        .applyMatrix4(frame)
        .distanceTo(base.clone().applyMatrix4(frame));
      assert.ok(length < 0.115, "finger reach " + length + " on " + note);
      if (board.touch.thumbs.lengthSq()) {
        // Transform the shader's packed shadow sample into the rotating
        // key frame and compare to the independently skinned pad above.
        const { rightPads, leftPads, thumbPads } = keys.material.uniforms;
        const d = which % 5,
          hand = which < 5 ? 0 : 1;
        const word =
          d === 4
            ? thumbPads.value.getComponent(hand)
            : (hand ? leftPads : rightPads).value.getComponent(d);
        const x = (word & 4095) / 2048 - 1,
          y = ((word >>> 12) & 1023) / 2048 + 0.625,
          z = (word >>> 22) / 2048 - 0.875;
        assert.ok(Math.abs(x + keys.matrixWorld.elements[12] - p.x) < 0.000245);
        assert.ok(Math.abs(z + keys.matrixWorld.elements[14] - p.z) < 0.000245);
        const a = keys.instanceMatrix.array,
          k = (note - 21) * 16;
        const surface = a[k + 13] + (a[k + 9] * (z - a[k + 14])) / a[k + 10];
        assert.ok(
          Math.abs(y - surface) < 0.0003,
          "shadow detached on note " + note + " by " + Math.abs(y - surface),
        );
      }
      if (anchors) {
        // Compare pad centres in the moving key's coordinates. A small
        // amount of roll at the fingertip is natural during the downstroke.
        p.applyMatrix4(transform);
        const z = p.z * scale.z,
          start = anchors.get(note);
        if (!start || start.digit !== which)
          anchors.set(note, { digit: which, z });
        else
          assert.ok(
            Math.abs(z - start.z) < 0.0006,
            "sliding on key " + note + " by " + Math.abs(z - start.z),
          );
      }
    }
    return nearest;
  }
  return check;
}

test("a stop, restart or change of piece lifts both hands without breaking wrist or key contact", (t) => {
  const T = require("three");
  const scene = new T.Scene();
  const rig = require("./.compiled/visitorModel").explorer(scene);
  const board = require("./.compiled/grand-piano").grandPiano(scene, 0, 0);
  const sit = require("./.compiled/pianist").pianist(rig, 0, 0);
  const { player, advance, ctx } = stage(t);
  const probe = contactProbe(board, rig);
  const keys = board.root.getObjectByName("Concert keys");
  const natural = keys.instanceColor.array.slice();
  const rest = keys.instanceMatrix.array.slice();
  const points = rig.limbs.flatMap(() => [new T.Vector3(), new T.Vector3()]);
  const p = new T.Vector3();
  let tracked = false;
  function draw(dt, reduced = false) {
    advance(dt);
    const notes = player.keys;
    board.play(notes, dt, reduced, player.lead);
    sit.step(notes, dt, reduced, 1, player.lead);
    assert.ok(rig.pianoPads.every((pad) => pad.w === 1));
    const used = new Set();
    for (const note of notes) assert.ok(probe(note, used) < 0.0002);
    let move = 0;
    for (const [j, { forearm }] of rig.limbs.entries()) {
      for (let k = 0; k < 2; k++) {
        const prior = points[j * 2 + k];
        forearm.localToWorld(p.set(0, k ? -0.31 : 0, 0));
        if (tracked) move = Math.max(move, p.distanceTo(prior));
        prior.copy(p);
      }
    }
    tracked = true;
    return move;
  }
  for (const hz of [30, 60, 120]) {
    const dt = 1 / hz;
    for (const latency of [0, 0.12]) {
      ctx.outputLatency = latency;
      for (let i = 0; i < pieces.length; i++) {
        tracked = false;
        player.start(i);
        for (
          let n = 0;
          n < Math.round(hz * (preparation + latency + 0.49));
          n++
        )
          draw(dt);
        assert.notDeepEqual(keys.instanceColor.array, natural);
        const held = keys.instanceMatrix.array.slice();
        player.start((i + 1) % pieces.length);
        const jump = draw(dt);
        assert.ok(jump < 0.04 * (60 / hz), "first switch frame " + jump);
        assert.deepEqual(keys.instanceColor.array, natural);
        assert.notDeepEqual(keys.instanceMatrix.array, held);
        assert.notDeepEqual(keys.instanceMatrix.array, rest);
        for (let n = 0; n < hz * (latency + 0.29); n++)
          assert.ok(draw(dt) < 2.75 * dt);
        assert.ok(player.keys.length);
        player.start((i + 1) % pieces.length);
        assert.ok(draw(dt) < 0.04 * (60 / hz), "restart");
        // Stop during the preparation arc, then change direction again.
        player.stop();
        assert.ok(draw(dt) < 0.012 * (60 / hz));
        assert.ok(sit.settling);
        player.start(i);
        for (let n = 0; n < hz * (latency + 0.34); n++) draw(dt);
        player.stop(true);
        assert.ok(draw(dt) < 0.012 * (60 / hz), "stopped chord");
        assert.ok(sit.settling);
        for (let n = 0; n < hz * 0.36; n++) assert.ok(draw(dt) < 1.6 * dt);
        assert.ok(!sit.settling);
        assert.deepEqual(keys.instanceMatrix.array, rest);
        assert.deepEqual(keys.instanceColor.array, natural);
        sit.leave();
      }
    }
  }
  player.start(1);
  draw(0.41, true);
  player.stop(true);
  draw(0, true);
  assert.ok(!sit.settling);
  sit.leave();
  assert.ok(rig.pianoPads.every((p) => p.w === 0));
  player.dispose();
  require("./.compiled/parts").disposeScene(scene);
});

test("interrupting a chord clears the key lights before the springs finish returning", (t) => {
  const T = require("three");
  const { player, advance } = stage(t);
  const scene = new T.Scene();
  const board = require("./.compiled/grand-piano").grandPiano(scene, 0, 0);
  const keyboard = board.root.getObjectByName("Concert keys");
  const tint = keyboard.instanceColor.array,
    natural = tint.slice();
  const pose = keyboard.instanceMatrix.array,
    rest = pose.slice();
  player.start(0);
  advance(preparation + 0.05);
  board.play(player.keys, 0.05, false, player.lead);
  assert.notDeepEqual(tint, natural);
  player.stop(true);
  board.play(player.keys, 0.01, false, player.lead);
  assert.deepEqual(tint, natural);
  assert.notDeepEqual(pose, rest);
  const version = keyboard.instanceColor.version;
  board.play(player.keys, 0.1, false, player.lead);
  assert.deepEqual(pose, rest);
  assert.equal(keyboard.instanceColor.version, version);
  player.dispose();
  require("./.compiled/parts").disposeScene(scene);
});

test("key travel follows speaker time through a skipped frame and a repeated strike", (t) => {
  const T = require("three");
  const { player, advance, ctx } = stage(t);
  ctx.outputLatency = 0.17;
  ctx.baseLatency = 0.01;
  const scene = new T.Scene();
  const board = require("./.compiled/grand-piano").grandPiano(scene, 0, 0);
  const keyboard = board.root.getObjectByName("Concert keys");
  const matrix = new T.Matrix4();
  function tip(dt, reduced = false) {
    board.play(player.keys, dt, reduced, player.lead);
    keyboard.getMatrixAt(64 - 21, matrix);
    return matrix.elements[9];
  }
  function sample(frame) {
    player.start(0);
    let elapsed = 0;
    return [
      -0.027, -0.012, 0.005, 0.025, 0.23, 0.62, 0.65, 0.675, 0.692, 0.708,
    ].map((time) => {
      const target = preparation + 0.18 + time;
      while (elapsed + frame < target) {
        advance(frame);
        tip(frame);
        elapsed += frame;
      }
      const dt = target - elapsed;
      advance(dt);
      elapsed = target;
      const travel = tip(dt);
      const version = keyboard.instanceMatrix.version;
      assert.equal(tip(frame), travel);
      assert.equal(keyboard.instanceMatrix.version, version);
      if (time === -0.012) {
        assert.equal(player.keys.length, 0);
        assert.equal(tip(0, true), 0);
      }
      return travel;
    });
  }
  const reference = sample(1 / 120);
  const [
    rest,
    pickup,
    attack,
    down,
    held,
    release,
    up,
    repeat,
    strike,
    bottom,
  ] = reference;
  assert.equal(rest, 0);
  assert.ok(pickup > 0 && pickup < attack && attack < down);
  assert.ok(down > 0.009 && down === held && down === bottom);
  assert.ok(held > release && release > up && up < repeat && repeat < strike);
  for (const frame of [1 / 60, 1 / 30, 1 / 24, 0.1]) {
    sample(frame).forEach((value, i) =>
      assert.ok(Math.abs(value - reference[i]) < 1e-7),
    );
  }
  player.stop(true);
  assert.equal(player.lead.depth, undefined);
  assert.equal(player.lead.pressure, undefined);
  assert.equal(tip(0, true), 0);
  player.dispose();
  require("./.compiled/parts").disposeScene(scene);
});

for (const hz of [24, 30, 60, 120]) {
  test(
    "fingers meet the moving keys without wrist snaps across all four scores at " +
      hz +
      " Hz",
    (t) => {
      const T = require("three");
      const rig = require("./.compiled/visitorModel").explorer(new T.Scene());
      const { player, advance, ctx } = stage(t);
      if (hz === 120) ctx.outputLatency = 0.12;
      const tip = new T.Vector3();
      let fastest = 0;
      const board = require("./.compiled/grand-piano").grandPiano(
        rig.body.parent,
        0,
        0,
      );
      const probe = contactProbe(board, rig);
      const tint =
        board.root.getObjectByName("Concert keys").instanceColor.array;
      const rest = tint.slice();
      let lit = 0;
      const used = new Set(),
        all = new Set();
      let worst = 0,
        samples = 0,
        strokes = 0,
        missed = "";
      for (let i = 0; i < pieces.length; i++) {
        const sit = require("./.compiled/pianist").pianist(
          rig,
          0,
          0,
          board.touch,
        );
        const last = [0, 0];
        let held = new Set();
        const anchors = new Map();
        player.start(i);
        for (let tick = 0; tick < hz * pieces[i].duration; tick++) {
          advance(
            1 / hz,
            Math.floor((tick * 10) / hz) > Math.floor(((tick - 1) * 10) / hz),
          );
          const keys = player.keys;
          board.play(keys, 1 / hz, false, player.lead);
          sit.step(keys, 1 / hz, false, 1, player.lead);
          assert.ok(board.touch.thumbs.x && board.touch.thumbs.y);
          for (const { s, forearm } of rig.limbs) {
            forearm.localToWorld(tip.set(0, -0.31, 0));
            const index = s > 0 ? 1 : 0;
            if (tick)
              fastest = Math.max(fastest, Math.abs(tip.x - last[index]) * hz);
            last[index] = tip.x;
          }
          used.clear();
          for (const note of keys) {
            if (!held.has(note)) {
              strokes++;
              anchors.delete(note);
            }
            const gap = probe(note, used, anchors);
            samples++;
            if (gap > worst) {
              worst = gap;
              missed = [i, player.time, note, keys.join(",")].join(" / ");
            }
          }
          for (const j of used) all.add(j);
          // Include the hammer approach and the spring return outside
          // player.keys. Check the submitted instance colours directly.
          used.clear();
          for (let j = 0; j < 88; j++) {
            if (tint[3 * j] === rest[3 * j]) continue;
            lit++;
            const note = j + 21;
            assert.ok(
              probe(note, used) < 0.0002,
              "illuminated without a finger on key " +
                note +
                " at " +
                player.time,
            );
          }
          held = new Set(keys);
        }
        sit.leave();
        assert.ok(rig.pianoPads.every((p) => p.w === 0));
      }
      // One repeated pitch can fall between frames at 24 Hz.
      assert.ok(strokes >= 786 && strokes <= 787);
      assert.ok(samples > 10000);
      assert.equal(all.size, 10);
      assert.ok(lit > 0.95 * samples);
      assert.ok(worst < 0.0002, "worst held gap " + worst + " at " + missed);
      assert.ok(fastest < 2.65, "fastest " + fastest);
      player.dispose();
      require("./.compiled/parts").disposeScene(rig.body.parent);
    },
  );
}

test("all ten pads release smoothly and keep clearance through the B3 hand exchange", (t) => {
  const T = require("three");
  const scene = new T.Scene(),
    rig = require("./.compiled/visitorModel").explorer(scene);
  const sit = require("./.compiled/pianist").pianist(rig, 0, 0);
  const { player, advance } = stage(t);
  const world = new T.Matrix4();
  const tips = rig.pianoPads.map(() => new T.Vector3());
  const root = new T.Vector3(),
    wrist = new T.Vector3();
  const angles = rig.limbs.map(() => ({
    min: Infinity,
    max: -Infinity,
    last: 0,
    step: 0,
  }));
  let shortest = Infinity,
    longest = 0;
  const palmScale = new T.Vector3();
  const middle = { min: Infinity, max: 0 };
  let frames = 0,
    nearest = Infinity,
    largest = 0,
    adjacent = Infinity;
  const dt = 1 / 120;
  for (let i = 0; i < pieces.length; i++) {
    let tracking = false;
    player.start(i);
    for (let tick = 0; tick * dt < pieces[i].duration; tick++) {
      advance(dt, tick % 12 === 0);
      sit.step(player.keys, dt, false, 1, player.lead);
      if (rig.pianoPads[0].w < 1) {
        tracking = false;
        continue;
      }
      for (let hand = 0; hand < 2; hand++) {
        world.multiplyMatrices(
          rig.limbs[hand].forearm.matrixWorld,
          rig.fabric.uniforms.pianoPalm.value[hand],
        );
        const { s, forearm } = rig.limbs[hand];
        // The contact frame must not inherit scale from a bent sleeve.
        palmScale.setFromMatrixScale(world);
        assert.ok(Math.abs(palmScale.z - 0.81) < 1e-6);
        assert.ok(Math.abs(palmScale.x - 0.58) < 1e-6);
        const tilt =
          (s * world.elements[9]) /
          Math.hypot(world.elements[8], world.elements[9], world.elements[10]);
        const angle = angles[hand];
        angle.min = Math.min(angle.min, tilt);
        angle.max = Math.max(angle.max, tilt);
        if (tracking)
          angle.step = Math.max(angle.step, Math.abs(angle.last - tilt));
        angle.last = tilt;
        wrist.set(0, -0.31, 0).applyMatrix4(forearm.matrixWorld);
        assert.ok(
          root.set(0, -0.31, 0).applyMatrix4(world).distanceTo(wrist) < 1e-6,
          "wrist left cuff",
        );
        for (let d = 0; d < 5; d++) {
          const index = 5 * hand + d,
            pad = rig.pianoPads[index],
            p = tips[index];
          const y = p.y;
          p.set(pad.x, pad.y, pad.z).applyMatrix4(world);
          if (d === 4) root.set(-s * 0.018, -0.358, 0.041);
          else root.set(0, -0.382, 0.0225 * d - 0.026);
          const extension = root.applyMatrix4(world).distanceTo(p);
          shortest = Math.min(shortest, extension);
          longest = Math.max(longest, extension);
          if (d === 2) {
            middle.min = Math.min(middle.min, extension);
            middle.max = Math.max(middle.max, extension);
          }
          if (tracking) largest = Math.max(largest, Math.abs(p.y - y));
          if (d)
            adjacent = Math.min(adjacent, p.distanceToSquared(tips[index - 1]));
        }
      }
      for (let j = 0; j < 5; j++)
        for (let k = 5; k < 10; k++)
          nearest = Math.min(nearest, tips[j].distanceToSquared(tips[k]));
      tracking = true;
      frames++;
    }
    sit.leave();
  }
  player.dispose();
  require("./.compiled/parts").disposeScene(scene);
  assert.ok(frames > 22000);
  // Include lifts and transfers, not only pads touching illuminated keys.
  assert.ok(shortest > 0.03, "folded through knuckle " + shortest);
  assert.ok(longest < 0.104, "overextended finger " + longest);
  assert.ok(middle.min > 0.038 && middle.max < 0.08, JSON.stringify(middle));
  for (const angle of angles) {
    assert.ok(
      angle.max - angle.min > 0.15,
      "palm stayed level " + JSON.stringify(angle),
    );
    assert.ok(angle.step < 0.07, "wrist snapped " + angle.step);
  }
  assert.ok(largest < 0.013, "vertical step " + largest);
  assert.ok(nearest > 0.02 ** 2, "hands too close " + Math.sqrt(nearest));
  assert.ok(adjacent > 0.015 ** 2, "curled thumb too close to index");
});

test("an interrupted frame and reduced motion still put a separate fingertip on each played note", (t) => {
  const T = require("three"),
    scene = new T.Scene();
  const { player, advance } = stage(t);
  const rig = require("./.compiled/visitorModel").explorer(scene);
  const board = require("./.compiled/grand-piano").grandPiano(scene, 8.6, 15.2);
  const sit = require("./.compiled/pianist").pianist(rig, 8.6, 15.2);
  const probe = contactProbe(board, rig);
  for (const reduced of [false, true]) {
    player.start(0);
    for (const seconds of [preparation + 0.011, 0.19, 0.22, 0.29, 0.18]) {
      advance(seconds);
      const keys = player.keys;
      board.play(keys, seconds, reduced, player.lead);
      sit.step(keys, seconds, reduced, 1, player.lead);
      const used = new Set();
      for (const key of keys) assert.ok(probe(key, used) < 0.0002);
      if (player.time > 0.7) assert.equal(used.size, 4);
    }
    sit.leave();
  }
  player.dispose();
  require("./.compiled/parts").disposeScene(scene);
});

test("wrist and gaze cues follow each scored hand through crossovers and shorter notes under a held chord", (t) => {
  const { player, advance, ctx } = stage(t);
  ctx.outputLatency = 0.135;
  for (const [i, piece] of pieces.entries()) {
    player.start(i);
    assert.deepEqual(player.keys, []);
    // Reconstruct the gestures from the pads that actually reach the keys,
    // including rolls crossing middle C and thumbs changing hands on B3.
    const tracks = player.lead.fingering.map((grips) => {
      const notes = grips
        .flatMap((g) => g.pads.flatMap((p) => p.notes))
        .sort((a, b) => a.at - b.at);
      let first;
      // Pad order is independent of score order for simultaneous attacks.
      for (const n of notes) {
        if (!first || n.at - first.at > 0.055) {
          first = n;
          assert.ok(
            notes.some((other) => other.at === n.at && other.key === n.anchor),
          );
        }
        assert.equal(n.anchor, first.anchor);
      }
      return notes;
    });
    for (let f = 0; f < piece.duration * 30; f++) {
      advance(1 / 30, f % 3 === 0);
      const keys = player.keys;
      const { seconds, right, left } = player.lead;
      for (const [side, hand] of [right, left].entries()) {
        const track = tracks[side];
        const held = track.findLast((n) => n.at <= seconds && seconds < n.lift);
        const next = track.find((n) => n.at > seconds);
        const delay = next ? next.at - seconds : Infinity;
        assert.equal(hand.held, held?.anchor ?? 0);
        if (delay <= preparation) {
          assert.equal(hand.key, next.anchor);
          assert.equal(hand.delay, delay);
        } else assert.equal(hand.delay, Infinity);
      }
      assert.equal(!!(left.held || right.held), keys.length > 0);
    }
  }
  player.dispose();
});

test("the Bach arpeggio passes G3 to the right hand while the left holds C3 and E3", (t) => {
  const { player, advance, ctx } = stage(t);
  ctx.outputLatency = 0.14;
  player.start(1);
  const beat = 60 / 72;
  advance(preparation + 0.14 + 0.01);
  assert.deepEqual(player.keys, [48]);
  advance(0.25 * beat - 0.08);
  assert.deepEqual(player.keys, [48]);
  assert.equal(player.lead.left.held, 48);
  assert.equal(player.lead.left.key, 52);
  assert.ok(Math.abs(player.lead.left.delay - 0.07) < 1e-6);
  advance(0.08);
  assert.deepEqual(player.keys, [48, 52]);
  assert.equal(player.lead.left.held, 52);
  advance(0.25 * beat);
  assert.deepEqual(player.keys, [48, 52, 55]);
  assert.equal(player.lead.left.held, 52);
  assert.equal(player.lead.right.held, 55);
  advance(0.25 * beat);
  assert.deepEqual(player.keys, [48, 52, 60]);
  assert.equal(player.lead.left.held, 52);
  assert.equal(player.lead.right.held, 60);
  player.dispose();
});

test("rolled octaves keep their leading hand through the upper note and reset on stop", (t) => {
  const { player, advance } = stage(t);
  player.start(0);
  const beat = 60 / 88;
  const first = preparation + 12 * 4 * beat;
  // Refill the scheduler ahead of the octave, then cross it in short frames.
  advance(first - 0.12);
  assert.equal(player.keys.length, 0);
  assert.equal(player.lead.right.key, 64);
  advance(0.123, false);
  assert.deepEqual(
    player.keys.filter((n) => n >= 60),
    [64],
  );
  advance(0.01, false);
  assert.deepEqual(
    player.keys.filter((n) => n >= 60),
    [64, 76],
  );
  assert.equal(player.lead.right.held, 64);
  advance(0.9 * beat - 0.01, false);
  assert.deepEqual(
    player.keys.filter((n) => n >= 60),
    [76],
  );
  assert.equal(player.lead.right.held, 64);
  player.stop();
  assert.equal(player.lead.right.held, 0);
  assert.equal(player.lead.left.held, 0);
  player.dispose();
});

test("pedal changes follow the speakers across all scores and the lid distinguishes sustain from a held key", (t) => {
  const { player, advance, ctx } = stage(t);
  const T = require("three"),
    scene = new T.Scene(),
    board = require("./.compiled/grand-piano").grandPiano(scene, 0, 0);
  const colors = board.root.children.find((o) => o.material.isMeshBasicMaterial)
    .geometry.attributes.color;
  ctx.outputLatency = 0.21;
  const counts = [];
  for (let n = 0; n < pieces.length; n++) {
    player.start(n);
    let changes = 0,
      down = false,
      sustained = 0;
    for (let k = 1; k < (pieces[n].duration + 0.6) * 30; k++) {
      advance(1 / 30, k % 3 === 0);
      const keys = player.keys,
        cue = player.lead;
      board.play(keys, 1 / 30, false, cue);
      if (k / 30 < preparation + 0.21) assert.equal(cue.pedal, 0);
      if (cue.pedal > 0 && !down) changes++;
      down = cue.pedal > 0;
      assert.ok(cue.pedal >= 0 && cue.pedal <= 1);
      if (!down) assert.equal(cue.ringing, 0);
      if (!cue.ringing) continue;
      const start = colors.updateRanges[0].start / 3;
      for (let i = 0; i < 12; i++) {
        const pitch = (7 * i) % 12;
        if (!(cue.ringing & (1 << pitch))) continue;
        const green = colors.getY(start + i * 8);
        if (keys.some((key) => key % 12 === pitch)) assert.ok(green > 0.9);
        else {
          assert.ok(green > 0.25 && green < 0.5);
          sustained++;
        }
      }
    }
    assert.ok(sustained > 0);
    counts.push(changes);
  }
  assert.deepEqual(counts, [14, 26, 16, 19]);
  player.start(1);
  advance(0.6);
  void player.keys;
  assert.equal(player.lead.pedal, 1);
  player.stop(true);
  assert.equal(player.lead.pedal, 0);
  assert.equal(player.lead.ringing, 0);
  player.dispose();
  require("./.compiled/parts").disposeScene(scene);
});

test("phrasing follows the audio clock, lifts at each cadence and rests in reduced motion", (t) => {
  const T = require("three"),
    scene = new T.Scene();
  const rig = require("./.compiled/visitorModel").explorer(scene);
  const sit = require("./.compiled/pianist").pianist(rig, 0, 0);
  const { player, advance } = stage(t);
  const bars = [240 / 88, 240 / 72, 180 / 66, 240 / 102];
  for (const [i, piece] of pieces.entries()) {
    player.start(i);
    let peak = 0;
    for (let tick = 1; tick / 30 < piece.duration - 0.31; tick++) {
      advance(1 / 30, tick % 3 === 0);
      sit.step(player.keys, 1 / 30, false, 1, player.lead);
      assert.ok(
        Math.abs(
          player.lead.bar - Math.max(0, (tick / 30 - preparation) / bars[i]),
        ) < 1e-6,
      );
      peak = Math.max(peak, rig.mood.y);
    }
    assert.ok(peak > 0.26);
    assert.ok(
      rig.mood.x > 0.64 && rig.gaze.y > -0.16 && rig.head.rotation.x < 0.13,
      piece.title,
    );
    sit.step(player.keys, 1 / 30, true, 1, player.lead);
    const still = () => [...rig.head.quaternion, ...rig.gaze, ...rig.mood];
    const pose = still();
    player.stop();
    assert.equal(player.lead.bar, -1);
    assert.equal(player.lead.accent, 0);
    assert.equal(player.lead.ending, 0);
    sit.step(player.keys, 1 / 30, true, 1, player.lead);
    assert.deepEqual(still(), pose);
    sit.leave();
  }
  player.dispose();
  require("./.compiled/parts").disposeScene(scene);
});

test("four two-handed scores keep keys on the audio clock, reuse samples and come to rest", (t) => {
  const { player, advance, timers, nodes, sources, buffers, budget } = stage(t);
  assert.equal(pieces.length, 4);
  assert.equal(new Set(pieces.map((p) => p.title)).size, pieces.length);
  assert.equal(buffers.length, 0);
  for (const [i, piece] of pieces.entries()) {
    assert.ok(piece.duration >= 35 && piece.duration < 90);
    const first = sources.length;
    player.start(i);
    assert.equal(player.playing, true);
    assert.equal(player.time, 0);
    assert.deepEqual(player.keys, []);
    const pressed = new Set();
    let max = 0;
    for (let i = 0; i < piece.duration * 25 + 8; i++) {
      advance(0.04, i % 3 === 0);
      for (const k of player.keys) {
        assert.ok(Number.isInteger(k) && k >= 21 && k <= 108);
        pressed.add(k);
      }
      const keys = [...player.keys].sort((a, b) => a - b);
      // At any instant the notes must fit two hands with an octave of reach each.
      const split = keys.findIndex((k) => k - keys[0] > 12);
      if (split > 0) assert.ok(keys.at(-1) - keys[split] <= 12, keys.join(","));
      max = Math.max(player.keys.length, max);
    }
    assert.ok(Math.min(...pressed) < 50 && Math.max(...pressed) >= 64);
    assert.ok(max >= 3 && max <= 10);
    assert.equal(player.time, piece.duration);
    assert.equal(player.playing, false);
    assert.deepEqual(player.keys, []);
    assert.equal(timers.size, 0);
    assert.equal(nodes.size, 0);
    assert.ok(sources.length - first >= 80);
    for (const s of sources.slice(first))
      assert.ok(s.until > s.at && Number.isFinite(s.until));
  }
  assert.ok(budget() < 22);
  assert.ok(buffers.length <= 20);
  for (const data of buffers) {
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    assert.ok(peak > 0.1 && peak <= 1);
    assert.equal(Math.abs(data[0]), 0);
  }
  player.dispose();
});

test("changing pieces, stopping in the middle of a chord, and disposal release queued notes", (t) => {
  const { player, advance, ctx, timers, nodes } = stage(t);
  player.start(-1);
  assert.equal(timers.size, 0);
  player.start(0);
  advance(preparation + 0.025);
  assert.deepEqual([...player.keys], [64, 36]);
  player.start(1);
  assert.deepEqual(player.keys, []);
  advance(preparation + 0.025);
  assert.deepEqual([...player.keys], [48]);
  player.stop();
  assert.deepEqual(player.keys, []);
  assert.equal(timers.size, 0);
  assert.equal(player.time, 0);
  advance(0.07);
  assert.equal(nodes.size, 0);
  ctx.state = "suspended";
  player.start(2);
  advance(0);
  assert.deepEqual(player.keys, []);
  player.dispose();
  player.start(3);
  assert.equal(nodes.size, 0);
  assert.equal(timers.size, 0);
});

test("a late scheduler skips missed strikes instead of firing a backlog", (t) => {
  const { player, advance, sources, ctx } = stage(t);
  player.start(1);
  advance(preparation + 0.105, false);
  assert.deepEqual([...player.keys], [48]);
  const first = sources.length;
  advance(17.35);
  const queued = sources.slice(first);
  assert.ok(queued.length > 0 && queued.length < 5);
  for (const source of queued) assert.ok(source.at >= ctx.currentTime);
  player.dispose();
});

test("disposal during an overlap detaches both the old release and the current attack", (t) => {
  const { player, advance, nodes, timers } = stage(t);
  player.start(0);
  advance(preparation + 0.035);
  player.start(2);
  advance(preparation + 0.005);
  player.dispose();
  assert.equal(nodes.size, 0);
  assert.equal(timers.size, 0);
});
