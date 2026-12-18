const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pieces, Recital } = require("./.compiled/recital.js");

// Advance the wall timer and the audio clock independently.
function stage(t) {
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
  const player = new Recital(ctx, {});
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
  advance(0.07);
  assert.deepEqual([...player.keys], [64, 36]);
  player.start(1);
  assert.deepEqual(player.keys, []);
  advance(0.07);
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
  advance(0.15, false);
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
  advance(0.08);
  player.start(2);
  advance(0.05);
  player.dispose();
  assert.equal(nodes.size, 0);
  assert.equal(timers.size, 0);
});
