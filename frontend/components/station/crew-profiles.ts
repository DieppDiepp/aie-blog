import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Immutable profiles share the same instance data and material. Selecting
// a profile changes only the index range, even on a rapid about-turn.
export function crewProfiles(
  near: T.BufferGeometry,
  far: T.BufferGeometry,
  horizon?: T.BufferGeometry,
) {
  const split = near.index!.count;
  const remaining = far.index!.count;
  const last = horizon?.index!.count ?? 0;
  const geometry = mergeGeometries(
    horizon ? [near, far, horizon] : [near, far],
  )!;
  near.dispose();
  far.dispose();
  horizon?.dispose();
  geometry.setDrawRange(0, split);
  function distance(distant: boolean, remote = false) {
    if (remote && last) geometry.setDrawRange(split + remaining, last);
    else
      geometry.setDrawRange(distant ? split : 0, distant ? remaining : split);
  }
  return { geometry, distance };
}
