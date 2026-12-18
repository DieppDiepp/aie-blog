import * as T from "three";
import { assembly } from "../assembly";
import { roomFloor } from "../pavilion-size";
import { assembleObservatory } from "./observatory";
import { distantDial, type observatoryOutline } from "./outline";

export { telescope } from "./dome";
export { observatoryLens } from "./observatory";

export function observatoryRoom(
  scene: T.Scene,
  site: T.Group,
  count: number,
  room: T.Group,
  outline?: ReturnType<typeof observatoryOutline>,
) {
  room.position.copy(site.position);
  room.position.y += roomFloor;
  room.rotation.copy(site.rotation);
  scene.add(room);
  const preview = outline?.preview ?? distantDial(room, count);
  if (outline) room.add(preview.dial);
  // Invisible meshes still participate in Three's matrix updates. Keep
  // the moving parts off the walking scene, especially before the welds
  // combine hundreds of individual teeth and graduations into meshes.
  const standby = new T.Group();
  const build = assembly(assembleObservatory(standby, count, preview.position));
  let instrument: ReturnType<typeof build.finish> | undefined;
  function enter() {
    instrument ??= build.finish();
    if (instrument.root.parent !== room) room.add(instrument.root);
    preview.dial.visible = false;
    instrument.root.visible = true;
    return instrument;
  }
  function leave() {
    if (!instrument || !instrument.root.visible) return;
    preview.position = instrument.park();
    preview.align(instrument.model);
    instrument.root.visible = false;
    if (outline) standby.add(instrument.root);
    preview.dial.visible = true;
  }
  return { room, standby, prepare: build.advance, enter, leave };
}
