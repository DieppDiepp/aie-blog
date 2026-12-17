const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { playChess, chessRecord } = require("./.compiled/chess-match.js");
const { wizardChess } = require("./.compiled/wizard-chess.js");
const { chessCamera } = require("./.compiled/chess-camera.js");
const { table, byTable, chessSeat } = require("./.compiled/chess-place.js");
const {
  landing,
  toAtlas,
  pickDestination,
  itinerary,
} = require("./.compiled/atlas.js");
const flush = () => new Promise((r) => setImmediate(r));
function setup(side = "w", book = chessRecord()) {
  const calls = [],
    state = {},
    positions = [],
    frames = [];
  const match = playChess(
    {
      setPosition: (fen) => positions.push(fen),
      highlight() {},
      move: (a, b, t) => frames.push([a, b, t]),
    },
    side,
    book,
    (s) => Object.assign(state, s),
    () => {},
    () => {},
    () => ({
      bestMove: (fen, level) =>
        new Promise((resolve, reject) =>
          calls.push({ fen, level, resolve, reject }),
        ),
      dispose() {},
    }),
  );
  return { match, calls, state, book, positions, frames };
}
test("human move animates before the worker starts, then undo rolls back a full pair", async () => {
  const { match: m, state: s, positions, frames, calls, book } = setup();
  m.pick("e7");
  assert.equal(s.selected, null);
  m.pick("e2");
  assert.deepEqual(m.targets().sort(), ["e3", "e4"]);
  m.pick("e2");
  assert.equal(s.selected, null);
  m.pick("e2");
  m.pick("e4");
  m.pick("f2");
  assert.deepEqual(book.moves, ["e4"]);
  assert.equal(m.tick(5000, false), true);
  assert.ok(frames[0][2] < 0.3);
  assert.equal(calls.length, 0);
  assert.equal(positions.length, 1);
  for (let i = 0; i < 5; i++) m.tick(80, false);
  assert.equal(s.thinking, true);
  assert.equal(calls[0].fen, positions.at(-1));
  calls[0].resolve("e7e5");
  await flush();
  assert.equal(s.moving, true);
  m.tick(1, true);
  assert.deepEqual(frames.at(-1), ["e7", "e5", 1]);
  assert.deepEqual(book.moves, ["e4", "e5"]);
  m.undo();
  assert.equal(positions.at(-1), positions[0]);
  assert.deepEqual(book.moves, []);
});
test("inspection locks across Stockfish search and both move animations", async () => {
  const { match, calls } = setup("b");
  assert.equal(match.canInspect(), false);
  calls[0].resolve("e2e4");
  await flush();
  assert.equal(match.canInspect(), false);
  match.tick(1, true);
  assert.equal(match.canInspect(), true);
  match.pick("c7");
  match.pick("c5");
  assert.equal(match.canInspect(), false);
  match.tick(1, true);
  assert.equal(match.canInspect(), false);
  match.undo();
  assert.equal(match.canInspect(), true);
  match.close();
  assert.equal(match.canInspect(), false);
});
test("cancel outdated replies on difficulty change, undo, exit and resume", async () => {
  const { match: m, state: s, calls, book } = setup();
  const move = () => {
    m.pick("d2");
    m.pick("d4");
    m.tick(1, true);
  };
  move();
  m.level(3);
  assert.equal(calls[1].level, 3);
  calls[0].resolve("d7d5");
  await flush();
  assert.equal(s.thinking, true);
  m.undo();
  calls[1].resolve("d7d5");
  await flush();
  assert.deepEqual(book.moves, []);
  move();
  m.close();
  calls[2].resolve("d7d5");
  await flush();
  assert.deepEqual(book.moves, ["d4"]);
  const resumed = setup("w", book);
  assert.equal(resumed.calls[0].level, 3);
  assert.equal(resumed.state.thinking, true);
});
test("black gets a retry after a worker failure and cannot undo just white's opening", async () => {
  const { match: m, calls, book, state: s } = setup("b");
  calls[0].reject(new Error("timeout"));
  await flush();
  assert.equal(s.error, true);
  m.retry();
  calls[1].resolve("e2e4");
  await flush();
  m.tick(1, true);
  assert.equal(s.canUndo, false);
  m.undo();
  assert.deepEqual(book.moves, ["e4"]);
  m.pick("c7");
  m.pick("c5");
  m.undo();
  assert.deepEqual(book.moves, ["e4"]);
  m.restart();
  assert.equal(s.thinking, true);
  assert.equal(calls.length, 3);
});
test("promotion can be cancelled and a knight chosen after capturing a rook", () => {
  const {
    match: m,
    state: s,
    positions,
  } = setup("w", {
    level: 1,
    moves: ["a4", "h5", "a5", "h4", "a6", "h3", "axb7", "hxg2"],
  });
  m.pick("b7");
  m.pick("a8");
  assert.ok(s.promotion);
  m.promote();
  assert.equal(s.promotion, false);
  m.pick("a8");
  m.promote("n");
  m.tick(1, true);
  assert.match(positions.at(-1), /^N/);
  assert.equal(s.moves.at(-1), "bxa8=N");
});
test("castling and mate survive a return to the board", () => {
  const game = setup("w", {
    level: 1,
    moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6"],
  });
  game.match.pick("e1");
  game.match.pick("g1");
  game.match.tick(1, true);
  assert.match(game.positions.at(-1), /RNBQ1RK1 b/);
  const end = setup("w", { level: 1, moves: ["f3", "e5", "g4", "Qh4#"] });
  assert.equal(end.state.finished, true);
  assert.equal(end.calls.length, 0);
  assert.match(end.state.status, /Stockfish thắng/);
});
test("map lands near the board and paths skirt the table", () => {
  const seat = pickDestination(toAtlas(table.x), toAtlas(table.z), 1000);
  assert.deepEqual(seat, chessSeat);
  const p = landing(seat);
  assert.ok(byTable(p));
  assert.equal(p.yaw, Math.PI / 2);
  const { points } = itinerary({ x: table.x - 4, z: table.z }, seat);
  assert.ok(points.length > 2);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    for (let u = 0; u <= 1; u += 0.05)
      assert.ok(
        Math.hypot(
          a.x + (b.x - a.x) * u - table.x,
          a.z + (b.z - a.z) * u - table.z,
        ) >=
          table.radius - 1e-5,
      );
  }
});
test("both orientations fit and hit-test every square on desktop and phones", () => {
  const model = wizardChess(),
    o = model.root;
  o.position.set(table.x, 0, table.z);
  o.rotation.y = Math.PI / 2;
  o.updateMatrixWorld(true);
  for (const side of ["w", "b"])
    for (const [w, h, x, y, width, height] of [
      [1360, 820, 36, 36, 966, 748],
      [390, 844, 12, 64, 366, 642],
      [568, 320, 12, 12, 350, 296],
    ]) {
      const origin = new T.PerspectiveCamera(54, w / h, 0.1, 150);
      origin.position.set(0, 3, 20);
      origin.lookAt(o.position);
      origin.updateMatrixWorld();
      const lens = chessCamera(origin, side),
        field = { x, y, width, height };
      const view = lens.sample(1, w, h, field);
      for (let f = 0; f < 8; f++)
        for (let r = 1; r <= 8; r++) {
          const p = o
            .localToWorld(
              new T.Vector3((f - 3.5) * 0.36, 1.05, (4.5 - r) * 0.36),
            )
            .project(view);
          const px = ((p.x + 1) * w) / 2,
            py = ((1 - p.y) * h) / 2;
          assert.ok(px > x && px < x + width && py > y && py < y + height);
          if (r === 1) assert.equal(py > y + height / 2, side === "w");
          const sq = "abcdefgh"[f] + r;
          assert.equal(lens.pick(model, p.x, p.y, []), sq);
        }
      const back = lens.sample(0, w, h, field);
      assert.deepEqual(back.position, origin.position);
      assert.deepEqual(back.projectionMatrix, origin.projectionMatrix);
    }
});
