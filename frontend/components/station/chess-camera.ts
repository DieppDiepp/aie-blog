import * as T from "three";
import type { Focus } from "./chess-study";
import { boardY as surface, squareSide, table } from "./chess-place";
import type { Color, Square } from "chess.js";
import type { wizardChess } from "./wizard-chess";

export type Field = Pick<DOMRectReadOnly, "x" | "y" | "width" | "height">;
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
  // Align both endpoint cameras to the vertical above the table before
  // interpolating roll. A direct quaternion blend can point sideways
  // during the half turn when sitting down across from the chosen army.
  const up = new T.Vector3(0, 1, 0);
  const arc = new T.Quaternion(),
    offset = new T.Quaternion();
  const startRay = v.subVectors(start.position, target).normalize();
  const centering = new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().lookAt(start.position, target, up),
  );
  const initialOffset = centering.clone().invert().multiply(start.quaternion);
  const from = new T.Quaternion()
    .setFromUnitVectors(startRay, up)
    .multiply(centering);
  const to = new T.Quaternion()
    .setFromUnitVectors(v.subVectors(end.position, target).normalize(), up)
    .multiply(end.quaternion);
  function aim(t: number, f: number) {
    arc.setFromUnitVectors(up, v.subVectors(view.position, target).normalize());
    offset
      .identity()
      .slerp(initialOffset, 1 - T.MathUtils.smootherstep(t, 0, 0.56));
    view.quaternion
      .slerpQuaternions(from, to, f)
      .premultiply(arc)
      .multiply(offset);
  }
  function sample(
    t: number,
    width: number,
    height: number,
    field: Field,
    study?: Focus,
  ) {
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
    aim(t, f);
    view.fov = T.MathUtils.lerp(start.fov, fov, f);
    // A rotating square can be wider than either end frame. Fit its
    // projected corners into the moving field, including portrait views.
    if (t < 1) {
      const w = T.MathUtils.lerp(width, Math.max(1, field.width), f);
      const h = T.MathUtils.lerp(height, Math.max(1, field.height), f);
      let tangent = 0;
      arc.copy(view.quaternion).invert();
      for (let x = -1.44; x <= 1.44; x += 2.88)
        for (let z = -1.44; z <= 1.44; z += 2.88) {
          v.set(target.x + x, surface, target.z + z)
            .sub(view.position)
            .applyQuaternion(arc);
          tangent = Math.max(
            tangent,
            (Math.max(Math.abs(v.x) / w, Math.abs(v.y) / h) * height) /
              Math.max(0.1, -v.z),
          );
        }
      const fit = Math.min(
        88,
        T.MathUtils.radToDeg(2 * Math.atan(tangent * 1.055)),
      );
      view.fov +=
        Math.max(0, fit - view.fov) * T.MathUtils.smootherstep(t, 0.04, 0.43);
    }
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
    if (study && study.approach > 0) {
      const p = study.approach;
      v.lerpVectors(target, study.center, p);
      const pitch = T.MathUtils.lerp(
        Math.atan2(end.position.y - surface, 3.1),
        0.2,
        p,
      );
      const distance = T.MathUtils.lerp(
        end.position.distanceTo(target),
        1.56,
        p,
      );
      view.position.set(
        v.x + Math.sin(angle) * distance * Math.cos(pitch),
        v.y + distance * Math.sin(pitch),
        v.z,
      );
      view.lookAt(v);
      // Zoom in after the selected square has come to centre, leaving
      // room for the mitre or crown in both portrait and landscape.
      const close =
        Math.max(
          0.54 / Math.max(1, field.width),
          (study.height + 0.237) / Math.max(1, field.height),
        ) * height;
      const fitted = T.MathUtils.lerp(span, close, p * p);
      view.fov = T.MathUtils.radToDeg(2 * Math.atan(fitted / (2 * distance)));
      view.updateProjectionMatrix();
    }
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
    const file = Math.floor(4 + v.x / squareSide),
      rank = Math.floor(4 - v.z / squareSide);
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
