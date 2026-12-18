import * as T from "three";
import { observatoryOutline, observatoryRoom } from "./astronomy/foyer";
import type { Pavilion } from "./entry-lens";
import { roomInterior } from "./room-interior";
import { roomSheet } from "./room-art-sheets";
import { disposeScene } from "./parts";
import { bridges } from "./archipelago";

type Position = { x: number; z: number };
type Schedule = (run: () => void) => () => void;
const schedule: Schedule = (run) => {
  if (
    typeof requestIdleCallback === "function" &&
    typeof cancelIdleCallback === "function"
  ) {
    const id = requestIdleCallback(run, { timeout: 180 });
    return () => cancelIdleCallback(id);
  }
  const timer = setTimeout(run, 48);
  return () => clearTimeout(timer);
};

// Measure against the traveller, not the orbiting camera. A second,
// wider boundary prevents repeated allocation while backing off a bridge.
export function nearbyPavilion(point: Position, previous?: Pavilion) {
  let keep: Pavilion | undefined;
  for (const { site, x, z, start, half } of bridges) {
    const dx = point.x - site.x,
      dz = point.z - site.z;
    const d2 = dx * dx + dz * dz;
    if (site.id === previous && d2 < 11.5 ** 2) keep = previous;
    // A nearby building can be on the other side of a gap. Warm its
    // interior only on its own bank, approach or bridge. Fast travel
    // directly to the far side of the island doesn't need a bridge event.
    if (d2 < 5.6 ** 2) return site.id;
    const along = x * point.x + z * point.z;
    if (
      along >= start - 1.2 &&
      Math.abs(x * point.z - z * point.x) <= half + 0.45 &&
      (d2 < 9 ** 2 || along >= start)
    )
      return site.id;
  }
  return keep;
}

type LocalRoom = { room: T.Group; dome?: ReturnType<typeof observatoryRoom> };
export function pavilionStream(
  scene: T.Scene,
  skySite: T.Group,
  count: number,
  bind: (room: T.Group) => void,
  wake: () => void,
  defer: Schedule = schedule,
) {
  const outline = observatoryOutline(scene, skySite, count);
  let region: Pavilion | undefined;
  let pending: (() => void) | undefined;
  let atlas: T.Texture | undefined;
  let prepared: LocalRoom | undefined;
  let generation = 0;
  function release() {
    generation++;
    pending?.();
    pending = undefined;
    atlas?.dispose();
    atlas = undefined;
    if (prepared) {
      if (prepared.dome) outline.recover();
      prepared.room.removeFromParent();
      disposeScene(prepared.room);
      prepared = undefined;
    }
    region = undefined;
  }
  function build(id: Pavilion): LocalRoom {
    const sheet = atlas ?? roomSheet(id);
    atlas = undefined;
    if (id === "sky") {
      const dome = observatoryRoom(scene, skySite, count, sheet, outline);
      bind(dome.room);
      return { room: dome.room, dome };
    }
    // Keep the near room detached until the door opens. Its inexpensive
    // window scenery is already part of the outdoor geometry batch.
    return { room: roomInterior(id, sheet) };
  }
  function approach(point: Position) {
    const next = nearbyPavilion(point, region);
    if (next === region) return;
    release();
    if (!next) return;
    region = next;
    const ticket = generation;
    pending = defer(() => {
      if (ticket !== generation) return;
      atlas = roomSheet(next);
      pending = defer(() => {
        if (ticket !== generation) return;
        pending = undefined;
        prepared = build(next);
        if (prepared.dome) wake();
      });
    });
  }
  function enter(id: Pavilion) {
    if (region !== id) release();
    generation++;
    pending?.();
    pending = undefined;
    region = id;
    // A direct map arrival or an immediate F can beat either idle task.
    const local = prepared ?? build(id);
    // The open glass dome stays furnished until we leave its region.
    // The other rooms transfer ownership to the active visit.
    prepared = local.dome ? local : undefined;
    return local;
  }
  return { approach, enter, dispose: release };
}
