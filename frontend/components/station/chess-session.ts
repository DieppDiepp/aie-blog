import * as T from "three";
import type { Color, Square } from "chess.js";
import { table } from "./chess-place";
import { chessCamera, type Field } from "./chess-camera";
import type { ChessState, Match, RecordBook } from "./chess-match";
import { wizardChess } from "./wizard-chess";
import type { StationSound } from "./sound";

export type MatchControls = {
  leave: () => void;
  retry: () => void;
  resize: (field: Field) => void;
  pick: (x: number, y: number) => void;
  play: (square: Square) => void;
  undo: () => void;
  restart: () => void;
  level: (n: number) => void;
  promote: (piece?: string) => void;
};
export function chessSession(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  sound: StationSound,
  wake: () => void,
  notify: (state: ChessState | null) => void,
  failed: (failed: boolean) => void,
) {
  const model = wizardChess();
  model.root.position.set(table.x, 0, table.z);
  model.root.rotation.y = Math.PI / 2;
  scene.add(model.root);
  const books: Record<Color, RecordBook> = {
    w: { moves: [], level: 1 },
    b: { moves: [], level: 1 },
  };
  let lens: ReturnType<typeof chessCamera> | undefined;
  let field: Field | undefined;
  let game: Match | undefined;
  let progress = 0,
    returning = false,
    generation = 0,
    loading = false;
  let player: Color = "w",
    ready = false;
  function enter(side: Color) {
    player = side;
    lens = chessCamera(camera, side);
    progress = 0;
    returning = false;
    ready = false;
    field = undefined;
    model.detail(0);
    sound.play("slide");
    load();
    wake();
  }
  function load() {
    if (!lens || loading || game || returning) return;
    failed(false);
    loading = true;
    const request = ++generation;
    import("./chess-match")
      .then(({ playChess }) => {
        if (request !== generation || !lens || returning) return;
        loading = false;
        game = playChess(model, player, books[player], notify, wake, () =>
          sound.play("pawl"),
        );
        wake();
      })
      .catch(() => {
        if (request !== generation) return;
        loading = false;
        failed(true);
      });
  }
  function release() {
    generation++;
    loading = false;
    game?.close();
    game = undefined;
  }
  function leave() {
    if (!lens || returning) return;
    release();
    returning = true;
    ready = false;
    sound.play("retract");
    wake();
  }
  const controls: MatchControls = {
    leave,
    resize(bounds) {
      field = bounds;
      wake();
    },
    retry() {
      if (game) game.retry();
      else load();
    },
    pick(x, y) {
      if (!ready || !game || !lens) return;
      const square = lens.pick(model, x, y, game.targets());
      if (square) game.pick(square);
    },
    play(square) {
      if (ready) game?.pick(square);
    },
    undo() {
      if (ready) game?.undo();
    },
    restart() {
      if (ready) game?.restart();
    },
    level(n) {
      game?.level(n);
    },
    promote(piece) {
      game?.promote(piece);
    },
  };
  return {
    controls,
    enter,
    get active() {
      return !!lens;
    },
    nearby(p: { x: number; z: number }) {
      model.detail(Math.hypot(p.x - table.x, p.z - table.z));
    },
    render(
      renderer: T.WebGLRenderer,
      ms: number,
      width: number,
      height: number,
      reduce: boolean,
    ) {
      if (!lens) return false;
      const amount = reduce ? 1 : Math.min(80, ms) / (returning ? 870 : 1230);
      if (field || returning)
        progress = T.MathUtils.clamp(
          progress + (returning ? -amount : amount),
          0,
          1,
        );
      ready = !returning && progress === 1;
      const moving = ready && game?.tick(ms, reduce);
      const view = lens.sample(
        progress,
        width,
        height,
        field ?? { x: 0, y: 0, width, height },
      );
      renderer.render(scene, view);
      if (returning && progress === 0) {
        lens = undefined;
        notify(null);
        failed(false);
        return false;
      }
      return !ready || !!moving;
    },
    dispose: release,
  };
}
