import { Chess, type Color, type Square, type Move } from "chess.js";
import { createChessEngine } from "./chess-engine";
import type { wizardChess } from "./wizard-chess";

type Model = Pick<
  ReturnType<typeof wizardChess>,
  "setPosition" | "highlight" | "move"
>;
type Engine = ReturnType<typeof createChessEngine>;
export type ChessState = {
  side: Color;
  level: number;
  status: string;
  thinking: boolean;
  error: boolean;
  finished: boolean;
  canUndo: boolean;
  promotion: boolean;
  selected: string | null;
  moves: string[];
  moving: boolean;
};
export type RecordBook = { moves: string[]; level: number };
export function chessRecord(): RecordBook {
  return { moves: [], level: 1 };
}
export function playChess(
  board: Model,
  side: Color,
  book: RecordBook,
  notify: (state: ChessState) => void,
  wake: () => void,
  click: () => void,
  engineFactory: () => Engine = createChessEngine,
) {
  const game = new Chess();
  for (const san of book.moves) game.move(san);
  let engine: Engine | undefined;
  let version = 0,
    closed = false,
    thinking = false,
    error = false;
  let moving: Move | undefined,
    elapsed = 0;
  let selected: Square | null = null,
    promotion: Square | undefined;
  let moves: Move[] = [];
  function select(square: Square | null) {
    selected = square;
    promotion = undefined;
    moves = square ? game.moves({ square, verbose: true }) : [];
  }
  function status() {
    if (error) return "Không kết nối được với máy cờ";
    if (game.isCheckmate())
      return game.turn() === side
        ? "Chiếu hết · Stockfish thắng"
        : "Chiếu hết · Bạn thắng";
    if (game.isStalemate()) return "Hòa · Hết nước đi";
    if (game.isInsufficientMaterial()) return "Hòa · Không đủ quân chiếu hết";
    if (game.isThreefoldRepetition()) return "Hòa · Lặp thế cờ ba lần";
    if (game.isDraw()) return "Hòa · Luật 50 nước";
    if (promotion) return "Chọn quân phong cấp";
    if (moving)
      return moving.color === side ? "Bạn vừa đi" : "Stockfish vừa đi";
    if (thinking) return "Stockfish đang tính…";
    if (game.inCheck()) return "Bạn đang bị chiếu";
    return selected ? "Chọn ô đến" : "Đến lượt bạn";
  }
  function sync() {
    if (closed) return;
    const last = game.history({ verbose: true }).at(-1);
    const check = game.inCheck()
      ? game
          .board()
          .flat()
          .find((p) => p?.type === "k" && p.color === game.turn())?.square
      : undefined;
    board.highlight(
      selected,
      moves.map((m) => m.to),
      last && !moving ? [last.from, last.to] : [],
      moving ? undefined : check,
    );
    notify({
      side,
      level: book.level,
      status: status(),
      thinking,
      error,
      finished: game.isGameOver(),
      promotion: !!promotion,
      selected,
      moves: [...book.moves],
      moving: !!moving,
      canUndo: book.moves.length > (side === "b" ? 1 : 0),
    });
    wake();
  }
  function cancel() {
    version++;
    engine?.dispose();
    engine = undefined;
    error = thinking = false;
    moving = undefined;
    select(null);
  }
  function push(move: Move) {
    elapsed = 0;
    moving = move;
    book.moves.push(move.san);
    select(null);
    click();
    sync();
  }
  function think() {
    if (
      closed ||
      thinking ||
      moving ||
      game.isGameOver() ||
      game.turn() === side
    )
      return;
    error = false;
    thinking = true;
    const request = ++version;
    sync();
    (async () => {
      try {
        engine ??= engineFactory();
        const uci = await engine.bestMove(game.fen(), book.level);
        if (request !== version || closed) return;
        thinking = false;
        push(
          game.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: uci[4],
          }),
        );
      } catch {
        if (request !== version || closed) return;
        cancel();
        error = true;
        sync();
      }
    })();
  }
  function resume() {
    board.setPosition(game.fen());
    if (!game.isGameOver() && game.turn() !== side) think();
    else sync();
  }
  function pick(square: Square) {
    if (
      closed ||
      thinking ||
      moving ||
      promotion ||
      game.isGameOver() ||
      game.turn() !== side
    )
      return;
    const target = moves.find((m) => m.to === square);
    if (target?.promotion) {
      promotion = square;
      sync();
      return;
    }
    if (target) {
      push(game.move(target));
      return;
    }
    select(
      selected !== square && game.get(square)?.color === side ? square : null,
    );
    sync();
  }
  resume();
  return {
    pick,
    canInspect: () => !closed && !moving && !thinking && !promotion,
    targets: () => moves.map((m) => m.to),
    tick(ms: number, reduce: boolean) {
      if (!moving) return false;
      elapsed += Math.min(80, ms);
      const t = reduce
        ? 1
        : Math.min(1, elapsed / (moving.captured ? 530 : 395));
      board.move(moving.from, moving.to, t);
      if (t === 1) {
        moving = undefined;
        resume();
      }
      return !!moving;
    },
    promote(piece?: string) {
      if (!promotion || !selected || closed) return;
      if (!piece) {
        promotion = undefined;
        sync();
        return;
      }
      if (moves.some((m) => m.to === promotion && m.promotion === piece))
        push(game.move({ from: selected, to: promotion, promotion: piece }));
    },
    undo() {
      if (closed || book.moves.length <= (side === "b" ? 1 : 0)) return;
      cancel();
      do {
        game.undo();
        book.moves.pop();
      } while (game.turn() !== side && book.moves.length);
      resume();
    },
    restart() {
      if (closed) return;
      cancel();
      book.moves.length = 0;
      game.reset();
      resume();
    },
    level(value: number) {
      if (closed || ![1, 2, 3].includes(value) || book.level === value) return;
      book.level = value;
      if (thinking || error) {
        cancel();
        think();
      } else sync();
    },
    retry() {
      if (error && !closed) think();
    },
    close() {
      closed = true;
      cancel();
      board.setPosition(game.fen());
      board.highlight(null, [], []);
    },
  };
}
export type Match = ReturnType<typeof playChess>;
