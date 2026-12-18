import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Two immutable profiles share the same instance data and material. Selecting
// a profile changes only the index range, even on a rapid about-turn.
export function crewProfiles(near: T.BufferGeometry, far: T.BufferGeometry) {
  const split = near.index!.count;
  const geometry = mergeGeometries([near, far])!;
  const remaining = far.index!.count;
  near.dispose();
  far.dispose();
  geometry.setDrawRange(0, split);
  function distance(distant: boolean) {
    geometry.setDrawRange(distant ? split : 0, distant ? remaining : split);
  }
  return { geometry, distance };
}
