import * as T from "three";
import type { Color, Square } from "chess.js";
import { deckY } from "./deck-bounds";
import { boardY, pieceReach, table } from "./chess-place";
import { fixLocal } from "./parts";
import type { Position } from "./movement";
import { chessCamera, type Field } from "./chess-camera";
import type { ChessState, Match, RecordBook } from "./chess-match";
import { wizardChess } from "./wizard-chess";
import { studyPiece, type Specimen } from "./chess-study";
import type { StationSound } from "./sound";

export type MatchControls = {
  inspect: (point: Square | { x: number; y: number }) => Specimen | undefined;
  turn: (angle: number) => void;
  lower: () => void;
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
  const model = wizardChess(true, deckY);
  const target = new T.Vector3(table.x, boardY, table.z);
  // The sphere lives in camera space. Give the outside corners some
  // lead time before the first piece enters the picture on a pan.
  const approach = new T.Sphere(new T.Vector3(), pieceReach + 0.45);
  const relative = approach.center;
  const projection = new T.Matrix4();
  const frame = new T.Frustum();
  function inFrame(view: T.PerspectiveCamera) {
    if (!projection.equals(view.projectionMatrix)) {
      projection.copy(view.projectionMatrix);
      frame.setFromProjectionMatrix(projection);
    }
    return frame.intersectsSphere(approach);
  }
  const study = studyPiece(model);
  let leaveAfterStudy = false;
  model.root.position.set(table.x, 0, table.z);
  model.root.rotation.y = Math.PI / 2;
  fixLocal(model.root);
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
    leaveAfterStudy = false;
    player = side;
    lens = chessCamera(camera, side);
    progress = 0;
    returning = false;
    ready = false;
    field = undefined;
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
    study.reset();
    generation++;
    loading = false;
    game?.close();
    game = undefined;
  }
  function leave() {
    if (!lens || returning) return;
    if (study.active) {
      leaveAfterStudy = true;
      study.restore();
      wake();
      return;
    }
    release();
    returning = true;
    ready = false;
    sound.play("retract");
    wake();
  }
  const controls: MatchControls = {
    leave,
    inspect(point) {
      if (!ready || !lens || !game?.canInspect() || study.active) return;
      const square =
        typeof point === "string"
          ? point
          : lens.pick(model, point.x, point.y, []);
      if (!square) return;
      const selected = study.start(square, player === "w");
      if (selected) {
        sound.play("pawl");
        wake();
      }
      return selected;
    },
    lower() {
      if (!study.active) return;
      study.restore();
      wake();
    },
    turn(angle) {
      if (!study.active) return;
      study.rotate(angle);
      wake();
    },
    resize(bounds) {
      field = bounds;
      wake();
    },
    retry() {
      if (study.active) return;
      if (game) game.retry();
      else load();
    },
    pick(x, y) {
      if (!ready || !game || !lens || study.active) return;
      const square = lens.pick(model, x, y, game.targets());
      if (square) game.pick(square);
    },
    play(square) {
      if (ready && !study.active) game?.pick(square);
    },
    undo() {
      if (ready && !study.active) game?.undo();
    },
    restart() {
      if (ready && !study.active) game?.restart();
    },
    level(n) {
      if (!study.active) game?.level(n);
    },
    promote(piece) {
      if (!study.active) game?.promote(piece);
    },
  };
  return {
    caster: model.caster,
    figures: model.figures,
    controls,
    enter,
    get active() {
      return !!lens;
    },
    nearby(view: T.PerspectiveCamera, photo = false, walker?: Position) {
      if (lens) return false;
      relative.copy(target).applyMatrix4(view.matrixWorldInverse);
      // The projection also contains vertical crops from the photo and
      // shoulder lenses. A tighter crop needs a finer outline at the
      // same distance, even if the nominal field of view is unchanged.
      const distance =
        (2 * relative.length()) / view.projectionMatrix.elements[5];
      // A close player can have the camera another seven metres back.
      // At spawn the table is close but well outside even a wide lens.
      // Skip carving on every side, including for a shifted photo crop.
      if (distance > 10 || !inFrame(view)) {
        model.detail(distance > 10 ? distance : 11);
        // A camera swing, a photograph or a short dash is not a departure.
        if (
          !photo &&
          walker &&
          distance > 14 &&
          (walker.x - table.x) ** 2 + (walker.z - table.z) ** 2 > 16 ** 2
        )
          model.evict();
      } else if (photo || model.prepare()) model.detail(distance);
      else {
        // A close arrival from the flight lens may still be carving the
        // full set. Restore the detailed profiles for those few frames.
        model.detail(10);
        return distance <= 8;
      }
      return false;
    },
    render(
      renderer: T.WebGLRenderer,
      ms: number,
      width: number,
      height: number,
      reduce: boolean,
      beforePaint?: (ms: number, moving: boolean) => void,
    ) {
      if (!lens) return false;
      const amount = reduce ? 1 : Math.min(80, ms) / (returning ? 870 : 1230);
      if (field || returning)
        progress = T.MathUtils.clamp(
          progress + (returning ? -amount : amount),
          0,
          1,
        );
      // Fast travel or reduced motion may skip every approach frame.
      // Finish before enabling hit tests, including the inspection lens.
      if (!returning && !ready && (progress === 1 || model.prepare()))
        model.detail(0);
      ready = !returning && progress === 1;
      const focus = study.tick(ms, reduce);
      if (!study.active && leaveAfterStudy) {
        leaveAfterStudy = false;
        leave();
      }
      const moving = ready && !study.active && game?.tick(ms, reduce);
      const view = lens.sample(
        progress,
        width,
        height,
        field ?? { x: 0, y: 0, width, height },
        focus,
      );
      const motion = !ready || !!moving || study.moving;
      beforePaint?.(ms, motion);
      renderer.render(scene, view);
      if (returning && progress === 0) {
        lens = undefined;
        notify(null);
        failed(false);
        return false;
      }
      return motion;
    },
    dispose: release,
  };
}
