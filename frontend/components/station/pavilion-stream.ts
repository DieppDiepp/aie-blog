import * as T from "three";
import { observatoryOutline, observatoryRoom } from "./astronomy/foyer";
import type { Pavilion } from "./entry-lens";
import { roomInterior } from "./room-interior";
import { roomSheet } from "./room-art-sheets";
import { disposeScene } from "./parts";
import { zones } from "./zones";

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
  let best = 9 * 9,
    id: Pavilion | undefined;
  for (const site of zones) {
    if (site.id === "core") continue;
    const d = (point.x - site.x) ** 2 + (point.z - site.z) ** 2;
    if (d < best) {
      best = d;
      id = site.id;
    }
  }
  if (previous && id !== previous) {
    const last = zones.find((z) => z.id === previous)!;
    const distance = Math.hypot(point.x - last.x, point.z - last.z);
    if (distance < 11.5 && distance < Math.sqrt(best) + 2.5) return previous;
  }
  return id;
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
