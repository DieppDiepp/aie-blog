import { Chess } from "chess.js";

// One classic Worker per open game. The browser resolves the companion WASM
// relative to this URL. Neither asset is fetched until the engine must move.
const engineURL = "/stockfish/19.0.2/stockfish-19-lite-single.js";
const levels = [
  { skill: 0, depth: 3, time: 130 },
  { skill: 6, depth: 7, time: 320 },
  { skill: 18, depth: 13, time: 830 },
];

export function createChessEngine() {
  let worker: Worker | undefined;
  let disposed = false;
  let rejectPending: ((reason: Error) => void) | undefined;

  function stop() {
    const active = worker;
    worker = undefined;
    active?.terminate();
    rejectPending?.(new DOMException("Đã dừng lượt tính.", "AbortError"));
  }
  function dispose() {
    disposed = true;
    stop();
  }

  async function bestMove(fen: string, level: number): Promise<string> {
    if (disposed) throw new DOMException("Bàn cờ đã đóng.", "AbortError");
    const settings = levels[level - 1];
    if (!settings) throw new Error("Cấp độ không hợp lệ.");
    const position = new Chess(fen);
    if (position.isGameOver()) throw new Error("Ván cờ đã kết thúc.");

    // UCI bestmove replies do not identify their search. On restart or undo
    // discard the old worker rather than accepting its answer on a new board.
    if (rejectPending) stop();
    const cold = !worker;
    const active = (worker ??= new Worker(engineURL));
    return new Promise<string>((resolve, reject) => {
      let phase = cold ? "boot" : "ready";
      let timer: ReturnType<typeof setTimeout>;
      function clear() {
        clearTimeout(timer);
        active.onmessage = null;
        active.onerror = null;
        active.onmessageerror = null;
        rejectPending = undefined;
      }
      rejectPending = (reason) => {
        clear();
        reject(reason);
      };
      function fail() {
        if (worker !== active) return;
        worker = undefined;
        active.terminate();
        clear();
        reject(
          new Error("Stockfish chưa phản hồi. Thử lại để tiếp tục ván cờ."),
        );
      }
      function send(line: string) {
        try {
          active.postMessage(line);
        } catch {
          fail();
        }
      }
      function prepare() {
        phase = "ready";
        send("setoption name Skill Level value " + settings.skill);
        send("isready");
      }
      active.onerror = fail;
      active.onmessageerror = fail;
      active.onmessage = ({ data }) => {
        if (worker !== active || typeof data !== "string") return;
        const line = data.trim();
        if (phase === "boot" && line === "uciok") {
          send("setoption name Hash value 8");
          prepare();
        } else if (phase === "ready" && line === "readyok") {
          phase = "search";
          clearTimeout(timer);
          timer = setTimeout(fail, 5000);
          send("position fen " + position.fen());
          send("go depth " + settings.depth + " movetime " + settings.time);
        } else if (phase === "search" && line.startsWith("bestmove ")) {
          const move = line.split(/\s+/)[1];
          if (!position.moves({ verbose: true }).some((m) => m.lan === move))
            return fail();
          clear();
          resolve(move);
        }
      };
      timer = setTimeout(fail, cold ? 30000 : 5000);
      if (cold) send("uci");
      else prepare();
    });
  }
  return { bestMove, dispose };
}
