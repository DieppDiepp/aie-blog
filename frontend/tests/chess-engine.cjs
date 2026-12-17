const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const { Chess } = require("chess.js");
const { createChessEngine } = require("./.compiled/chess-engine.js");

function install(t, Worker) {
  const original = global.Worker;
  global.Worker = Worker;
  t.after(() => {
    if (original === undefined) delete global.Worker;
    else global.Worker = original;
  });
}

test(
  "one lazy Stockfish Lite instance plays legal moves at three levels, without a browser",
  { timeout: 15000 },
  async (t) => {
    const started = [],
      commands = [],
      messages = [];
    // Execute the real browser worker entry point. Its only fetch reads the
    // matching WASM from the local public tree, with no network or desktop.
    install(
      t,
      class Worker {
        constructor(path) {
          started.push(path);
          const location = new URL(path, "http://localhost");
          const root = join(__dirname, "../public");
          const scope = {
            location,
            console,
            Headers,
            Response,
            ReadableStream,
            TextDecoder,
            TextEncoder,
            performance,
            WorkerGlobalScope: class {},
            onmessage: null,
            setTimeout,
            clearTimeout,
            fetch: async (url) => {
              assert.equal(url, location.href.replace(/\.js$/, ".wasm"));
              const wasm = readFileSync(join(root, new URL(url).pathname));
              assert.ok(wasm.length < 2_000_000);
              return new Response(wasm, {
                headers: { "Content-Type": "application/wasm" },
              });
            },
            postMessage: (data) => {
              messages.push(data);
              setImmediate(() => this.onmessage?.({ data }));
            },
          };
          scope.self = scope;
          runInNewContext(readFileSync(join(root, path), "utf8"), scope, {
            filename: path,
          });
          this.postMessage = (data) => {
            commands.push(data);
            setImmediate(() => scope.onmessage({ data }));
          };
        }
        terminate() {
          this.onmessage = null;
        }
      },
    );
    const engine = createChessEngine();
    t.after(() => engine.dispose());
    assert.equal(started.length, 0);
    const game = new Chess();
    for (const level of [1, 2, 3]) {
      const uci = await engine.bestMove(game.fen(), level);
      assert.ok(game.moves({ verbose: true }).some((m) => m.lan === uci));
      game.move(uci);
    }
    assert.equal(started.length, 1);
    assert.match(started[0], /stockfish-19-lite-single\.js$/);
    assert.ok(messages.some((line) => line.includes("Stockfish 19 Lite WASM")));
    assert.equal(commands.filter((c) => c === "uci").length, 1);
    assert.equal(
      new Set(commands.filter((c) => c.startsWith("setoption name Skill")))
        .size,
      3,
    );
    assert.equal(commands.filter((c) => c.startsWith("go depth ")).length, 3);
  },
);

test("restart, stale replies, malformed moves and disposal cannot advance another game", async (t) => {
  const workers = [];
  install(
    t,
    class Worker {
      constructor() {
        workers.push(this);
      }
      postMessage(data) {
        if (data === "uci") this.onmessage({ data: "uciok" });
        if (data === "isready") this.onmessage({ data: "readyok" });
      }
      terminate() {
        this.stopped = true;
      }
    },
  );
  const engine = createChessEngine(),
    fen = new Chess().fen();
  await assert.rejects(engine.bestMove("invalid", 1));
  await assert.rejects(engine.bestMove(fen, 4));
  await assert.rejects(engine.bestMove("7k/8/8/8/8/8/8/K7 w - - 0 1", 2));
  assert.equal(workers.length, 0);
  const first = engine.bestMove(fen, 1);
  const stale = workers[0].onmessage;
  const next = engine.bestMove(fen, 2);
  await assert.rejects(first, { name: "AbortError" });
  assert.equal(workers[0].stopped, true);
  stale({ data: "bestmove e2e4" });
  workers[1].onmessage({ data: "bestmove d2d4 ponder d7d5" });
  assert.equal(await next, "d2d4");
  const invalid = engine.bestMove(fen, 1);
  workers[1].onmessage({ data: "bestmove a1a8" });
  await assert.rejects(invalid);
  const last = engine.bestMove(fen, 1);
  engine.dispose();
  engine.dispose();
  await assert.rejects(last, { name: "AbortError" });
  assert.equal(workers[2].stopped, true);
  await assert.rejects(engine.bestMove(fen, 1), { name: "AbortError" });
});

test("chess.js enforces checkmate, castling, en passant, promotion and repetition", () => {
  const mate = new Chess();
  for (const move of ["f3", "e5", "g4", "Qh4#"]) mate.move(move);
  assert.ok(mate.isCheckmate());
  const castle = new Chess("4k3/8/8/8/8/8/8/4K2R w K - 0 1");
  castle.move("e1g1");
  assert.equal(castle.get("f1").type, "r");
  const pawn = new Chess();
  for (const move of ["e4", "a6", "e5", "d5", "exd6"]) pawn.move(move);
  assert.equal(pawn.get("d5"), undefined);
  const promotion = new Chess("7k/P7/8/8/8/8/8/7K w - - 0 1");
  promotion.move("a7a8n");
  assert.equal(promotion.get("a8").type, "n");
  const repeat = new Chess();
  for (let i = 0; i < 2; i++)
    for (const move of ["Nf3", "Nf6", "Ng1", "Ng8"]) repeat.move(move);
  assert.ok(repeat.isThreefoldRepetition());
});
