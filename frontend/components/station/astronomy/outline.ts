import * as T from "three";
import { alloy } from "../metalwork";
import { drum, group, part } from "../parts";
import { roomFloor } from "../pavilion-size";
import {
  planet,
  radius,
  dialHeight,
  dialZ,
  restingScale,
  restingTilt,
} from "./orbits";

const tint = [0x55979b, 0xd1b39a, 0xdf8544, 0x2ab9be, 0xeb592a, 0xa789eb];

// The view from the promenade needs two draws, not the full set of
// gears, individual ribbons, cloud textures and chart projection. Match
// the centres and radii of the actual planets, even after choosing a topic.
export function distantDial(room: T.Group, count: number) {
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
  return { dial, orbs, align, position: -0.25 };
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
