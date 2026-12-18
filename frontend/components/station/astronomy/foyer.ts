import * as T from "three";
import { assembly } from "../assembly";
import { alloy } from "../metalwork";
import { drum, group, part } from "../parts";
import { packPosition, shareCapCentres } from "../plaza-batches";
import { roomInterior } from "../room-interior";
import { roomFloor } from "../room-walk";
import { planet, radius } from "./orbits";
import {
  dialHeight,
  dialZ,
  assembleObservatory,
  restingScale,
  restingTilt,
} from "./observatory";

const tint = [0x55979b, 0xd1b39a, 0xdf8544, 0x2ab9be, 0xeb592a, 0xa789eb];

// The view from the promenade needs two draws, not the full set of
// gears, individual ribbons, cloud textures and chart projection. Match
// the centres and radii of the actual planets, even after choosing a topic.
function distantDial(room: T.Group, count: number) {
  const dial = group(room, 0, dialHeight, dialZ);
  dial.name = "Observatory sightline";
  dial.rotation.x = restingTilt;
  dial.scale.setScalar(restingScale);
  const { m, weld } = alloy();
  const body = group(dial);
  part(body, new T.IcosahedronGeometry(1.02, 2), m.fire, 0, 0, 0);
  drum(body, m.copper, 0, -2.38, 0, 0.45, 3.43, 12);
  // A sub-metre instrument viewed through glazing. The full resolution
  // rails are on the real dial, not the two-draw parked silhouette.
  for (const [r, y, t, mat] of [
    [6.51, -0.81, 0.073, m.copper],
    [radius, -0.76, 0.045, m.lamp],
    [3.6, 0, 0.052, m.copper],
  ] as const) {
    part(body, new T.TorusGeometry(r, t, 4, 36), mat, 0, y, 0).rotation.x =
      Math.PI / 2;
  }
  weld(body);
  const orbs = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshStandardMaterial({ roughness: 0.59, emissive: 0x28170c }),
    count,
  );
  orbs.name = "Parked planets";
  dial.add(orbs);
  const matrix = new T.Matrix4();
  for (let i = 0; i < count; i++) {
    const { x, z, size } = planet(i, -0.25, count);
    orbs.setColorAt(i, new T.Color(tint[i % tint.length]));
    orbs.setMatrixAt(
      i,
      matrix.makeScale(size, size, size).setPosition(x, 0, z),
    );
  }
  orbs.boundingSphere = new T.Sphere(new T.Vector3(), radius + 1);
  function align(model: T.Group) {
    for (const g of model.children) {
      const index = g.userData.topic;
      if (index == null || index >= count) continue;
      // The detailed dial and its lightweight version share the same
      // local transform at rest. Carry the last parked turn across.
      const s = g.scale.x;
      orbs.setMatrixAt(
        index,
        matrix.makeScale(s, s, s).setPosition(g.position),
      );
    }
    orbs.instanceMatrix.needsUpdate = true;
  }
  return { dial, align, position: -0.25 };
}

// The two-draw model remains visible through the distant dome, even when
// the real observatory, its charts and the detailed gears have been evicted.
export function observatoryOutline(
  scene: T.Scene,
  site: T.Group,
  count: number,
) {
  const mount = group(scene);
  mount.position.copy(site.position);
  mount.position.y += roomFloor;
  mount.rotation.copy(site.rotation);
  const preview = distantDial(mount, count);
  return { preview, recover: () => mount.add(preview.dial) };
}

export function observatoryRoom(
  scene: T.Scene,
  site: T.Group,
  count: number,
  atlas?: T.Texture,
  outline?: ReturnType<typeof observatoryOutline>,
) {
  const room = roomInterior("sky", atlas);
  for (const mesh of room.children) {
    // The stationary furniture is part of the exterior view. Keep the
    // original coordinates of pickable prints and any moving parts.
    if (
      mesh instanceof T.Mesh &&
      !mesh.userData.slide &&
      (mesh.name === "paint" || mesh.name === "metal")
    ) {
      packPosition(mesh);
      shareCapCentres(mesh.geometry);
    }
  }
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
