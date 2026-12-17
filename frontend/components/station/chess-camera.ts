import * as T from "three";
import { table } from "./chess-place";
import type { Color, Square } from "chess.js";
import type { wizardChess } from "./wizard-chess";

export type Field = Pick<DOMRectReadOnly, "x" | "y" | "width" | "height">;
const surface = 1.05;
const target = new T.Vector3(table.x, surface, table.z);
export function chessCamera(origin: T.PerspectiveCamera, side: Color) {
  const start = origin.clone(),
    view = origin.clone(),
    end = origin.clone();
  const angle = side === "w" ? Math.PI / 2 : -Math.PI / 2;
  const v = new T.Vector3(),
    ray = new T.Raycaster();
  const plane = new T.Plane(new T.Vector3(0, 1, 0), -surface);
  const tmp = new T.Vector2();
  const control = start.position.clone().lerp(target, 0.42);
  control.y = Math.max(start.position.y + 1, 6.3);
  const curve = new T.QuadraticBezierCurve3(
    start.position,
    control,
    end.position,
  );
  end.position.set(table.x + Math.sin(angle) * 3.1, 10.9, table.z);
  end.lookAt(target);
  function sample(t: number, width: number, height: number, field: Field) {
    if (t === 0) return view.copy(start, false);
    const f = T.MathUtils.smootherstep(t, 0, 1);
    const span =
      Math.max(
        3.52 / Math.max(1, field.width),
        3.64 / Math.max(1, field.height),
      ) * height;
    const fov = T.MathUtils.radToDeg(
      2 * Math.atan(span / (2 * end.position.distanceTo(target))),
    );
    curve.getPoint(f, view.position);
    view.quaternion.slerpQuaternions(start.quaternion, end.quaternion, f);
    view.fov = T.MathUtils.lerp(start.fov, fov, f);
    const x = (width - field.width) * 0.5 - field.x,
      y = (height - field.height) * 0.5 - field.y;
    const frame = start.view;
    view.setViewOffset(
      width,
      height,
      T.MathUtils.lerp(
        frame?.enabled ? (frame.offsetX / frame.fullWidth) * width : 0,
        x,
        f,
      ),
      T.MathUtils.lerp(
        frame?.enabled ? (frame.offsetY / frame.fullHeight) * height : 0,
        y,
        f,
      ),
      width,
      height,
    );
    view.updateMatrixWorld();
    return view;
  }
  function pick(
    board: ReturnType<typeof wizardChess>,
    x: number,
    y: number,
    targets: Square[],
  ) {
    ray.setFromCamera(tmp.set(x, y), view);
    if (!ray.ray.intersectPlane(plane, v)) return;
    board.root.worldToLocal(v);
    const file = Math.floor(4 + v.x / 0.36),
      rank = Math.floor(4 - v.z / 0.36);
    const square =
      file >= 0 && file < 8 && rank >= 0 && rank < 8
        ? ((String.fromCharCode(97 + file) + (rank + 1)) as Square)
        : undefined;
    // A tall piece on the next rank should never block a legal destination.
    if (square && targets.includes(square)) return square;
    const piece = ray.intersectObjects(board.pieces, true)[0]?.object.userData
      .square as Square | undefined;
    return piece ?? square;
  }
  return { sample, pick };
}
