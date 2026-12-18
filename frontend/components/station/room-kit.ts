import * as T from "three";
import { assembleLab } from "./instrument";
import { assembleTable } from "./lab-table";

// Download once, outside the first walk. Only the nearby island owns
// the resulting scene objects, atlases and device buffers.
export { assembleRoom, roomInterior } from "./room-interior";
export { roomSheet } from "./room-art-sheets";
export { roomDetail } from "./room-detail";
export { libraryIndex, libraryCarousel } from "./library-carousel";
export { instrument } from "./instrument";
export { instrumentLayer } from "./instrument-layer";
export { benchLens } from "./lab-lift";
export { assembleLectern, installJournal, lecternLens } from "./lectern";
export { observatoryLens } from "./astronomy/observatory";
export { observatoryRoom } from "./astronomy/foyer";

// Keep partial work under the detached room so cancellation frees the
// etched insert, lift and sights even in the middle of an assembly step.
export function* experiment(room: T.Group, glass?: Uint8Array) {
  const base = new T.Group();
  room.add(base);
  const table = yield* assembleTable(base, glass);
  yield;
  return yield* assembleLab(room, table);
}
