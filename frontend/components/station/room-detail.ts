import * as T from "three";
import type { Pose, Position } from "./movement";
import { nearbyPanel, type RoomFocus } from "./room-actions";
import { visibleHit } from "./parts";
import { writeStudy, tiles, type Interior } from "./room-art-sheets";
import { surfaces, words, wordAt, type Surface } from "./attention-desk";

export type Panel = {
  tile: Surface;
  face: number;
  transform: T.Matrix4;
};

// Planes remain indexed in the room's existing print batch. Use the same
// pose for picking, framing and reading, even on the inclined laptop lid.
export function roomDetail(
  interior: T.Group,
  id: Interior,
  eye: T.PerspectiveCamera,
  sharpen?: (tile: Surface, row: number) => T.Texture,
) {
  const print = interior.getObjectByName("print") as T.Mesh<
    T.BufferGeometry,
    T.MeshBasicMaterial | T.MeshBasicMaterial[]
  >;
  const paper = print.material as T.MeshBasicMaterial;
  let row = 0;
  let focused: Panel | undefined;
  let insert: T.MeshBasicMaterial | undefined;
  // Keep the same two faces in the print batch. Only the selected rectangle
  // receives a denser texture while the lens is close to the work surface.
  function magnify(panel: Panel) {
    if (!sharpen) return;
    const g = print.geometry;
    const start = panel.face * 3,
      remaining = g.index!.count - start - 6;
    insert = new T.MeshBasicMaterial({ map: sharpen(panel.tile, row) });
    print.material = [paper, insert];
    if (start) g.addGroup(0, start, 0);
    g.addGroup(start, 6, 1);
    if (remaining) g.addGroup(start + 6, remaining, 0);
  }
  function release() {
    if (!insert) return;
    print.material = paper;
    print.geometry.clearGroups();
    insert.map?.dispose();
    insert.dispose();
    insert = undefined;
  }
  const panels = print.userData.panels as Panel[];
  const pointer = new T.Raycaster(),
    hits: T.Intersection[] = [];
  const view = eye.clone(),
    from = eye.clone();
  const center = new T.Vector3(),
    normal = new T.Vector3(),
    end = new T.Vector3(),
    span = new T.Vector3();
  const rotation = new T.Quaternion();
  const local = new T.Vector3();
  let stepped = false,
    interruptedPan = false;
  // Crossing the whole room or turning away from the door needs more
  // time than leaning over the nearby keyboard. Measure once per shot.
  let journey = 0;
  function duration(at: T.Vector3, pose: T.Quaternion) {
    return Math.min(
      1.34,
      Math.max(
        eye.position.distanceTo(at) / 5,
        eye.quaternion.angleTo(pose) / 2.42,
      ),
    );
  }
  let progress = 0,
    direction = 0;
  function pick(point: T.Vector2, traveller?: Position) {
    if (direction) return;
    pointer.setFromCamera(point, eye);
    hits.length = 0;
    // Discard nearer physical obstructions (plants, bookshelf, desk lip).
    pointer.intersectObject(interior, true, hits);
    const hit = hits.find(visibleHit);
    if (!hit) return;
    const topic = hit.object.parent?.userData.topic;
    if (id === "sky" && typeof topic === "number") return topic;
    if (id === "plaza") {
      for (
        let p: T.Object3D | null = hit.object;
        p && p !== interior;
        p = p.parent
      ) {
        if (typeof p.userData.volume === "number")
          return { volume: p.userData.volume as number };
        if (p.name === "Library carousel") return "instrument";
      }
    }
    if (id === "lab" || id === "desk") {
      let parent: T.Object3D | null = hit.object;
      while (parent && parent !== interior) {
        if (parent.name === "journal-article") return "article";
        if (parent.name === "journal-author") return "author";
        if (
          parent.name === "Physics workbench" ||
          parent.name === "Studio lectern"
        )
          return "instrument";
        parent = parent.parent;
      }
    }
    if (hit.object === print) {
      const face = hit.faceIndex!;
      const panel = panels.find((p) => p.face === face || p.face + 1 === face);
      if (panel) return panel;
    }
    interior.worldToLocal(local.copy(hit.point));
    // Only the floor disc uses the print material at sill height.
    if (traveller && hit.object === print && Math.abs(local.y) < 0.001) {
      // A tap on the traveller stops a route instead of targeting the
      // patch of floor behind her. No raycast over the animated meshes.
      const { x, z } = traveller;
      const low = new T.Vector3(x, hit.point.y + 0.2, z);
      const high = new T.Vector3(x, hit.point.y + 1.58, z);
      if (pointer.ray.distanceSqToSegment(low, high) < 0.24 ** 2) return "stop";
      return { floor: hit.point };
    }
    if (
      id === "sky" &&
      local.z < -0.35 &&
      local.z > -2.3 &&
      local.y > 0.47 &&
      local.y < 2.27 &&
      local.x < 0.96 &&
      local.x > -2.36
    )
      return "instrument";
    if (
      Math.abs(local.x) < 1.24 &&
      local.y > 0.76 &&
      local.y < 1.49 &&
      local.z > -1.65 &&
      local.z < -0.74
    )
      return "instrument";
  }
  // Use the real panel transform, including the leaning laptop screen.
  // Only the stationary close-up accepts touches. The texture has a
  // three-pixel inset on all four sides to avoid sampling adjacent tiles.
  const surface = new T.Plane(),
    inverse = new T.Matrix4();
  function word(point: T.Vector2) {
    if (id !== "desk" || direction !== 1 || progress < 1 || !focused) return;
    pointer.setFromCamera(point, view);
    if (!pointer.ray.intersectPlane(surface, local)) return;
    local.applyMatrix4(inverse);
    const [, , w, h] = tiles[focused.tile];
    return wordAt(
      focused.tile,
      3 + (local.x + 0.5) * (w - 6),
      3 + (0.5 - local.y) * (h - 6),
      row,
    );
  }
  const stop = eye.clone();
  const originTarget = new T.Vector3(),
    back = new T.Vector3();
  let travel = 0,
    startRange = 0,
    range = 0;
  function focus(panel: Panel) {
    if (focused === panel) return;
    if (focused) {
      stepped = true;
      // Keep the current optical axis during a pan. Before the first
      // landing the visitor might still be looking out of the doorway.
      startRange = progress === 1 ? center.distanceTo(end) : range;
      view
        .getWorldDirection(originTarget)
        .multiplyScalar(startRange)
        .add(view.position);
      release();
    } else startRange = range = 0;
    focused = panel;
    magnify(panel);
    const matrix = new T.Matrix4().multiplyMatrices(
      interior.matrixWorld,
      panel.transform,
    );
    matrix.decompose(center, rotation, span);
    travel = startRange ? originTarget.distanceTo(center) : 0;
    normal.set(0, 0, 1).applyQuaternion(rotation);
    surface.setFromNormalAndCoplanarPoint(normal, center);
    inverse.copy(matrix).invert();
    const distance = Math.max(0.49, span.x * 0.82, span.y * 1.25);
    end.copy(center).addScaledVector(normal, distance);
    journey = travel ? 0 : duration(end, rotation);
    // Even a second tap midway through a pan departs from this exact view.
    from.copy(view, false);
    direction = 1;
    progress = 0;
  }
  function open(panel: Panel) {
    if (direction) return;
    stepped = interruptedPan = false;
    view.copy(eye, false);
    focus(panel);
  }
  const laptop =
    id === "desk" ? panels.find((p) => p.tile === "code") : undefined;
  function step(delta: number) {
    if (id !== "desk" || direction !== 1 || !focused) return;
    const i = surfaces.indexOf(focused.tile);
    const next = panels.find(
      (p) =>
        p.tile === surfaces[(i + delta + surfaces.length) % surfaces.length],
    );
    if (next) focus(next);
    return next;
  }
  function query(index: number) {
    if (
      !focused ||
      direction !== 1 ||
      id !== "desk" ||
      !words[index] ||
      row === index
    )
      return;
    row = index;
    if (paper.map) writeStudy(paper.map, row);
    if (insert?.map) writeStudy(insert.map, row, focused.tile);
    return true;
  }
  const tangent = (deg: number) => Math.tan(T.MathUtils.degToRad(deg) / 2);
  const toPanel = new T.Vector3(),
    swing = new T.Quaternion(),
    identity = new T.Quaternion();

  // Use the same raised path in both directions. Advance horizontally
  // before descending past the laptop lid or the library's backboard.
  function approach(t: number, returning: boolean) {
    const along = returning ? 1 - t : t;
    const start = returning ? stop : from;
    const finish = returning ? from : stop;
    const m = interior.matrixWorld.elements;
    const depth =
      (start.position.x - m[12]) * m[8] + (start.position.z - m[14]) * m[10];
    const onDesk =
      focused?.tile === "notes" || (id === "desk" && focused?.tile !== "board");
    const rear = onDesk ? 1 - T.MathUtils.smoothstep(depth, -1.4, 0.12) : 0;
    const over = rear * along * (1 - along);
    view.position.lerpVectors(
      start.position,
      finish.position,
      along + 0.58 * over,
    );
    view.position.y =
      T.MathUtils.lerp(start.position.y, finish.position.y, along) +
      0.12 * Math.sin(along * Math.PI) +
      over * 2.05;
    if (along === 0 || along === 1 || interruptedPan) return;

    // Nudge the interpolated optical axis towards the selected print as
    // it comes into view. Fade the correction to zero for a backwards
    // glance, where the shortest arc could turn either way.
    back.set(0, 0, -1).applyQuaternion(view.quaternion);
    toPanel.subVectors(center, view.position).normalize();
    const track =
      (1 + back.dot(toPanel)) * 0.5 * T.MathUtils.smoothstep(along, 0.16, 0.97);
    swing.setFromUnitVectors(back, toPanel).slerp(identity, 1 - track);
    view.quaternion.premultiply(swing);
  }
  function render(dt: number, aspect: number, reduced: boolean) {
    if (!direction) return eye;
    const close = direction < 0;
    const seconds = Math.max(close ? 0.6 : 0.86, journey);
    progress = reduced ? 1 : T.MathUtils.clamp(progress + dt / seconds, 0, 1);
    const returning = close && stepped;
    const phase = close && !stepped ? 1 - progress : progress;
    const t = T.MathUtils.smootherstep(phase, 0, 1);
    if (returning) stop.copy(eye, false);
    else {
      stop.position.copy(end);
      stop.quaternion.copy(rotation);
      const half = Math.max(span.x / (1.72 * aspect), span.y / 1.16);
      stop.fov = T.MathUtils.radToDeg(
        2 * Math.atan(half / center.distanceTo(end)),
      );
    }
    view.quaternion.slerpQuaternions(from.quaternion, stop.quaternion, t);
    view.aspect = aspect;
    view.fov = T.MathUtils.lerp(from.fov, stop.fov, t);
    if (!close && travel > 0) {
      // A quadratic arc starts pulling back before crossing the laptop.
      // The eased phase already gives both ends a stationary frame.
      const arc = 4 * t * (1 - t) * travel;
      range =
        T.MathUtils.lerp(startRange, center.distanceTo(end), t) + arc * 0.32;
      back.set(0, 0, 1).applyQuaternion(view.quaternion);
      view.position
        .lerpVectors(originTarget, center, t)
        .addScaledVector(back, range);
      // Open the lens from the interpolated angle so the short notebook
      // distance doesn't produce a sudden zoom as the wall comes into view.
      const half =
        range * tangent(view.fov) + (0.16 * arc) / Math.min(1, aspect);
      view.fov = T.MathUtils.radToDeg(2 * Math.atan(half / range));
    } else approach(t, returning);
    view.clearViewOffset();
    view.updateMatrixWorld();
    if (progress === 1 && close) {
      direction = 0;
      focused = undefined;
      release();
    }
    return view;
  }
  return {
    dispose() {
      // A navigation can interrupt magnification before the reverse shot.
      release();
      if (row && paper.map) writeStudy(paper.map, 0);
    },
    pick,
    nearby(pose: Pose, previous?: RoomFocus) {
      return nearbyPanel(pose, interior.matrixWorld, panels, previous);
    },
    open,
    laptop,
    step,
    query,
    word,
    // A mounted experiment may start from this exact close-up. Keep it
    // alive for the reverse shot, including the sharpened print.
    get panelView() {
      if (direction === 1 && progress === 1 && focused)
        return { tile: focused.tile, camera: view };
    },
    get row() {
      return row;
    },
    render,
    close() {
      if (direction > 0) {
        // Esc on the initial approach should retrace only the distance
        // already travelled. After a pan, depart from its exact frame.
        if (stepped) {
          interruptedPan = progress < 1;
          journey = duration(view.position, view.quaternion);
          from.copy(view, false);
          progress = 0;
        } else progress = 1 - progress;
        direction = -1;
      }
    },
    get active() {
      return direction !== 0;
    },
    get moving() {
      return direction < 0 || (direction > 0 && progress < 1);
    },
  };
}
