import * as T from "three";
import type { bridges } from "./archipelago";
import { petShadows, type MeadowSun } from "./pet-shadows";
import { petPalette } from "./pet-palette";
import { deckY } from "./deck-bounds";
import type { Position } from "./movement";
import { petModel, type PetKind, type Petting } from "./pet-models";
import { onIsland } from "./woodland";
import { tarn, terrainHeight, terrainProbe } from "./terrain";
export { woodlandDecor } from "./woodland-decor";

type Bridge = (typeof bridges)[number];
const species: PetKind[] = [
  "cat",
  "dog",
  "hen",
  "chick",
  "chick",
  "chick",
  "chick",
];
const tau = 2 * Math.PI;

// Each vertex belongs to one rigid pivot. Send a palette of world matrices
// instead of issuing a separate draw for every paw, beak, tail and wing.
// Order the runs along the trail, from the cat by the bridge through
// the hen and chicks to the dog by the steps. One draw spans the visible
// animals. Their contact shadows retain the original family order.
const trail = [0, 2, 3, 4, 5, 6, 1];
function flock(roots: T.Group[], sun?: MeadowSun) {
  const parts: T.Mesh<T.BufferGeometry, T.Material>[] = [];
  const joints: T.Matrix4[] = [];
  const paints = new Set<T.Material>();
  let vertices = 0,
    count = 0;
  const starts: number[] = [],
    boneStarts: number[] = [];
  for (const id of trail) {
    starts.push(count);
    boneStarts.push(parts.length);
    roots[id].traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      parts.push(part);
      vertices += part.geometry.attributes.position.count;
      count += part.geometry.index!.count;
    });
  }
  starts.push(count);
  boneStarts.push(parts.length);
  // All pets are modelled in joint-local metres. Pack before the
  // shared draw, leaving patrol positions and joint matrices full size.
  const position = new Int16Array(vertices * 3);
  const normal = new Int8Array(vertices * 3);
  const color = new Uint8Array(vertices * 3);
  const joint = new Uint8Array(vertices * 2);
  const index = new Uint16Array(count);
  let base = 0,
    write = 0;
  // Only the transforms survive the bake. The rig never renders on its own.
  const empty = new T.BufferGeometry();
  for (const part of parts) {
    const g = part.geometry;
    const p = g.attributes.position,
      n = g.attributes.normal,
      c = g.attributes.color;
    for (const i of g.index!.array) index[write++] = base + i;
    for (let j = 0; j < p.count; j++) {
      joint[2 * (base + j)] = joints.length;
      joint[2 * (base + j) + 1] = g.attributes.finish.array[j];
    }
    for (let j = 0; j < p.count * 3; j++) {
      position[base * 3 + j] = Math.round(32767 * p.array[j]);
      normal[base * 3 + j] = Math.round(127 * n.array[j]);
      color[base * 3 + j] = Math.round(255 * c.array[j]);
    }
    base += p.count;
    joints.push(part.matrixWorld);
    paints.add(part.material);
    part.geometry = empty;
    g.dispose();
  }
  paints.forEach((p) => p.dispose());
  const model = new T.BufferGeometry();
  model.setIndex(new T.BufferAttribute(index, 1));
  model.setAttribute("position", new T.BufferAttribute(position, 3, true));
  model.setAttribute("normal", new T.BufferAttribute(normal, 3, true));
  model.setAttribute("color", new T.BufferAttribute(color, 3, true));
  model.setAttribute("joint", new T.BufferAttribute(joint, 2));
  const { paint, select, pose } = petPalette(joints, boneStarts, sun);
  const mesh = new T.Mesh(model, paint);
  mesh.name = "Meadow companions";
  return { mesh, starts, select, pose };
}

export type Household = {
  root: T.Group;
  readonly welcome: number;
  advance: (at: Position, dt: number, reduce: boolean, greet?: number) => void;
  view: (frustum: T.Frustum, touch?: Petting) => void;
};
export function* assemblePets(
  bridge: Bridge,
  index: number,
  sun?: MeadowSun,
): Generator<void, Household> {
  const root = new T.Group();
  root.name = "Meadow " + bridge.site.id;
  const side = Math.sign(tarn(bridge).x);
  const family: (ReturnType<typeof petModel> & {
    yaw: number;
    step: number;
    swerve: number;
    pace: number;
    rest: number;
    dirty: boolean;
    bounds: T.Sphere;
    groundAt: ReturnType<typeof terrainProbe>;
  })[] = [];
  for (const [i, kind] of species.entries()) {
    // Include the projected head and the end of the wagging tail.
    const radius = [1.05, 1.34, 0.8, 0.41, 0.41, 0.41, 0.41][i];
    const rig = petModel(kind, index + i);
    rig.root.matrixAutoUpdate = false;
    family.push({
      ...rig,
      yaw: 0,
      step: i,
      swerve: 0,
      pace: 0,
      rest: 0,
      dirty: true,
      bounds: new T.Sphere(new T.Vector3(), radius),
      groundAt: terrainProbe(),
    });
    yield;
  }
  const { mesh, starts, select, pose } = flock(
      family.map((a) => a.root),
      sun,
    ),
    contact = petShadows(species.length, sun),
    shadows = contact.mesh;
  const centre = onIsland(bridge, 0, 17);
  const bounds = new T.Sphere(new T.Vector3(centre.x, 1, centre.z), 13);
  mesh.geometry.boundingSphere = bounds;
  shadows.boundingSphere = bounds;
  root.add(mesh, shadows);
  const anchors = shadows.instanceMatrix.array;
  // The vertical basis is independent of the terrain.
  for (let i = 0; i < family.length; i++) {
    anchors[16 * i + 5] = 0;
    anchors[16 * i + 9] = 1;
    anchors[16 * i + 10] = 0;
  }
  const heading = Math.atan2(-bridge.x, -bridge.z);
  let time = index * 7.3,
    placed = false;
  let visit = 0,
    stay = 0,
    returning = false,
    cooldown = 0;
  function advance(at: Position, dt: number, reduce: boolean, greet?: number) {
    if (placed && (reduce || !dt)) return;
    const delta = reduce ? 0 : Math.min(dt, 0.12);
    time += delta;
    const ease = 1 - Math.exp(-delta * 6);
    for (let i = 0; i < family.length; i++) {
      const animal = family[i],
        body = animal.root;
      const cat = i === 0,
        dog = i === 1,
        small = i > 2;
      // The hen walks a broad arc opposite the pond. The chicks follow
      // two abreast at successive points on her track even when she stops.
      const row = small ? Math.ceil((i - 2) / 2) : 0;
      const lane = small ? (i % 2 ? -0.27 : 0.27) : 0;
      const rhythm =
        time * (cat ? 0.23 : dog ? 0.32 : 0.17) + (cat ? 1 : dog ? 3 : 0);
      const stop = (1 + Math.cos(3 * rhythm)) / 2;
      const angle = rhythm - Math.sin(3 * rhythm) / 3 - row * 0.42;
      const sin = Math.sin(angle),
        cos = Math.cos(angle);
      const jitter = small ? 0.075 * Math.sin(3 * time + i) : 0;
      const rx = (cat ? 1.25 : dog ? 1.95 : 1.32) + lane + jitter;
      const rz = (cat ? 1.5 : dog ? 2.18 : 2.24) + lane;
      const u = side * ((cat ? 1.3 : dog ? 0.45 : -2.12) + rx * sin);
      const v = (cat ? 26.3 : dog ? 10.15 : 18.2) + rz * cos;
      const direction = Math.atan2(side * rx * cos, -rz * sin);
      let yaw = heading + direction;
      let c = Math.cos(yaw),
        s = Math.sin(yaw);
      const p = onIsland(bridge, u, v);
      const dx = p.x - at.x,
        dz = p.z - at.z;
      const gap2 = dx * dx + dz * dz;
      const offset =
        gap2 >= 1.6 ** 2
          ? 0
          : (dx * c - dz * s >= 0 ? 1 : -1) *
            (1 - Math.sqrt(gap2) / 1.6) *
            0.85;
      animal.swerve += (offset - animal.swerve) * ease;
      let x = p.x + animal.swerve * c,
        z = p.z - animal.swerve * s;
      // The cat leaves its patrol only for a still visitor looking its
      // way. Ease back to the *current* trail point, never teleport.
      if (cat && placed) {
        cooldown = Math.max(0, cooldown - delta);
        let tx = x,
          tz = z;
        let near = false;
        if (greet !== undefined && !cooldown) {
          const u = Math.cos(greet),
            v = Math.sin(greet);
          const px = at.x + 0.24 * u + 0.71 * v,
            pz = at.z - 0.24 * v + 0.71 * u;
          near =
            (visit > 0 ||
              Math.hypot(body.position.x - px, body.position.z - pz) < 1.45) &&
            Math.abs(terrainHeight(px, pz) - terrainHeight(at.x, at.z)) <
              0.038 &&
            Math.hypot(px - centre.x, pz - centre.z) < 11.9;
          if (near) {
            visit += delta;
            tx = px;
            tz = pz;
            yaw = greet + Math.PI;
            returning = true;
          }
        }
        if (returning) {
          const length = Math.hypot(tx - body.position.x, tz - body.position.z);
          const weight = Math.min(
            1,
            ((near ? 1.02 : 1.38) * delta) / (length || 1e-6),
          );
          x = T.MathUtils.lerp(body.position.x, tx, weight);
          z = T.MathUtils.lerp(body.position.z, tz, weight);
          const angle = yaw - animal.yaw;
          yaw =
            animal.yaw + Math.atan2(Math.sin(angle), Math.cos(angle)) * ease;
          c = Math.cos(yaw);
          s = Math.sin(yaw);
          if (!near && length < 0.025) returning = false;
          if (near && length < 0.05) stay += delta;
          if (stay >= 5.2) {
            cooldown = 11;
            near = false;
          }
        }
        if (!near) visit = stay = 0;
      }
      const ground = animal.groundAt(x, z) + deckY;
      const speed =
        placed && delta
          ? Math.hypot(x - body.position.x, z - body.position.z) / delta
          : 0;
      const pace = Math.min(1, speed / (cat ? 0.6 : dog ? 1.15 : 0.48));
      animal.step +=
        (speed * delta * tau) /
        (cat ? 0.51 : dog ? 0.76 : small ? 0.235 : 0.41);
      body.position.set(x, ground, z);
      animal.yaw = yaw;
      animal.pace = pace;
      animal.rest =
        cat && visit ? 0 : T.MathUtils.smoothstep(stop, 0.74, 0.995);
      animal.dirty = true;
      animal.bounds.center.set(x, ground + (small ? 0.16 : 0.34), z);
      const scale = animal.body.scale.x,
        base = i * 16;
      // Tilt only the shadow receiver, never the animated joints.
      anchors[base] = scale * c;
      anchors[base + 2] = anchors[base + 4] = -scale * s;
      anchors[base + 6] = -scale * c;
      anchors[base + 12] = x;
      anchors[base + 13] = ground + 0.005;
      anchors[base + 14] = z;
    }
    placed = true;
  }
  function view(frustum: T.Frustum, touch?: Petting) {
    let first = 0,
      last = trail.length - 1;
    while (
      first <= last &&
      !frustum.intersectsSphere(family[trail[first]].bounds)
    )
      first++;
    root.visible = first <= last;
    if (!root.visible) return;
    while (
      last > first &&
      !frustum.intersectsSphere(family[trail[last]].bounds)
    )
      last--;
    mesh.geometry.setDrawRange(starts[first], starts[last + 1] - starts[first]);
    select(first, last);
    // Keep path, stride and steering live offscreen. Resolve the absolute
    // pose only for submitted joints, including the first frame of a U-turn.
    let mask = 0,
      dirty = false;
    for (let j = first; j <= last; j++) {
      const i = trail[j],
        animal = family[i];
      mask |= 1 << i;
      if (!animal.dirty) continue;
      animal.pose(
        time + i * 0.39,
        animal.step,
        animal.pace,
        animal.rest,
        i === 0 && returning ? touch : undefined,
      );
      // The path has already solved the heading. Only compose the root
      // for visible animals, using the same basis as the contact patch.
      const m = animal.root.matrix.elements,
        p = animal.root.position;
      m[0] = m[10] = anchors[i * 16] / animal.body.scale.x;
      m[2] = anchors[i * 16 + 2] / animal.body.scale.x;
      m[8] = -m[2];
      m[12] = p.x;
      m[13] = p.y;
      m[14] = p.z;
      animal.root.updateMatrixWorld(true);
      pose(j);
      contact.solve(i, animal);
      dirty = true;
      animal.dirty = false;
    }
    contact.submit(mask, dirty);
  }
  return {
    root,
    advance,
    view,
    get welcome() {
      return (
        T.MathUtils.smootherstep(stay, 0, 1.08) *
        (1 - T.MathUtils.smootherstep(stay, 4.1, 5.15))
      );
    },
  };
}
