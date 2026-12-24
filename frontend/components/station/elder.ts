import * as T from "three";
import { packNormals, positionBox } from "./float-xyz";
import type { foliageCanopy } from "./foliage";
import { clipRanges } from "./plaza-batches";
import { group, part } from "./parts";
import { grow, type Limb } from "./wood";
import { scatter } from "./plaza-deck";

type Palette = Record<
  | "ivory"
  | "ink"
  | "brass"
  | "orange"
  | "amber"
  | "white"
  | "grey"
  | "copper"
  | "glass",
  T.Material
>;

export function elder(
  land: T.Group,
  crown: ReturnType<typeof foliageCanopy>["crown"],
  palette: Palette,
  bark: T.Material,
) {
  const tree = group(land, 0, 0.15, -23.4);
  const rand = scatter(7729);
  const distant: number[] = [];
  const ends: number[] = [];
  const { limb, finish } = grow(tree, bark, rand, distant, ends);
  const turn = Math.PI * 2;
  limb(
    [
      [-0.08, -0.13, 0, 1.75],
      [-0.12, 1.2, 0, 1.37],
      [-0.59, 3.1, 0.24, 1.07],
      [-0.35, 4.8, 0.17, 1.14],
      [0.56, 6.35, -0.32, 0.96],
      [0.41, 7.8, -0.44, 0.76],
      [-0.48, 9.73, -0.04, 0.5],
      [-0.21, 11.44, 0.22, 0.32],
      [1.09, 13.8, 0, 0.1],
    ],
    28,
    3,
  );
  // Bury the tapered tips inside the stone lip, including on the part
  // of the planter that projects beyond the deck.
  for (let i = 0; i < 10; i++) {
    const a = ((i + rand() * 0.4) * turn) / 10;
    const h = 2.9 + rand() * 1.8;
    limb(
      [
        [-0.44, h, 0.18, 0.26],
        [-0.44 + 0.83 * Math.sin(a), h * 0.71, 0.82 * Math.cos(a) + 0.16, 0.54],
        [1.44 * Math.sin(a + 0.19), 0.89, 1.44 * Math.cos(a + 0.19), 0.43],
        [1.79 * Math.sin(a + 0.26), 0.29, 1.79 * Math.cos(a + 0.26), 0.22],
        [1.98 * Math.sin(a + 0.16), -0.09, 1.98 * Math.cos(a + 0.16), 0.06],
      ],
      9,
    );
  }

  // Seven lanterns share six geometries. The brass roof seals the
  // open panes above, the amber prism meets the lower rim below.
  const cord = new T.CylinderGeometry(0.018, 0.018, 1, 4, 1, true);
  const roof = new T.ConeGeometry(0.277, 0.195, 6);
  const panes = new T.CylinderGeometry(0.198, 0.168, 0.43, 6, 1, true);
  const upright = new T.PlaneGeometry(0.034, 0.436);
  const rim = new T.CylinderGeometry(0.168, 0.195, 0.051, 6, 1, true);
  const prism = new T.ConeGeometry(0.195, 0.204, 6, 1, true);
  function pendant(x: number, y: number, z: number, drop: number) {
    const lamp = group(tree, x, y - drop, z);
    part(lamp, cord, palette.ink, 0, (drop + 0.39) / 2, 0).scale.y =
      drop - 0.39;
    part(lamp, roof, palette.brass, 0, 0.3125, 0);
    part(lamp, panes, palette.white, 0, 0, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i * turn) / 6;
      const bar = part(
        lamp,
        upright,
        palette.ink,
        0.185 * Math.sin(a),
        -0.001,
        0.185 * Math.cos(a),
      );
      bar.rotation.set(0.07, a, 0, "YXZ");
    }
    part(lamp, rim, palette.brass, 0, -0.2405, 0);
    part(lamp, prism, palette.amber, 0, -0.368, 0).rotation.x = Math.PI;
  }

  // Alternate wide, low scaffolds with higher boughs so that the crown
  // opens in layers. Lift the plaza-facing branches above the walkway.
  const shoots: Limb[][] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4;
    const high = i >= 7;
    const forward = Math.cos(a) > 0;
    const start: Limb = high
      ? [0.5 - (i - 7) * 0.17, 7.5 + (i - 7) * 0.43, -0.3, 0.49]
      : forward
        ? [0.36, 6 + i * 0.13, -0.31, 0.64]
        : [-0.41, 3.8 + i * 0.23, 0.19, 0.71];
    // Stagger the long arms independently of the upper tier without
    // consuming the seeded sequence for the lanterns or branch grain.
    const reach =
      (high ? 3.8 : 6.04) + rand() * 1.31 +
      (high ? 0.45 : 0.87) * Math.sin(3.81 * i + 0.66);
    const h =
      (high ? 12.93 : forward ? 10.48 : 9.34) + rand() * 1.07 +
      0.44 * Math.cos(2.73 * i + 0.21);
    const bend = (i % 2 ? 1 : -1) * (0.29 + rand() * 0.3);
    function branch(r: number, y: number, angle: number, width: number): Limb {
      return [r * Math.sin(angle), y, r * Math.cos(angle), width];
    }
    const fork = branch(0.69 * reach, h - 1.94, a - bend * 0.16, 0.31);
    const tip = branch(reach, h, a + 0.06, 0.065);
    const elbow = branch(reach * 0.51, h - 2.24, a + bend * 0.33, 0.39);
    limb(
      [
        start,
        branch(1.93, start[1] + 1.75, a + bend, 0.49),
        elbow,
        fork,
        branch(0.86 * reach, h - 0.96, a - bend * 0.36, 0.21),
        tip,
      ],
      10,
    );
    shoots.push([
      elbow,
      branch(reach * 0.46, h - 1.42, a + bend * 0.75, 0.21),
      branch(reach * 0.52, h - 0.69, a + bend, 0.11),
      branch(reach * 0.56, h - 0.22, a + bend * 1.4, 0.04),
    ]);
    // Flatten the light-catching fans and keep a smaller, hanging
    // tuft under each lateral fork, all on the existing three layers.
    crown(tree, tip[0], h, tip[2], 1.64 + rand() * 0.54, i % 5 === 2 ? 2 : 1, true);
    for (const side of [-1, 1]) {
      const angle = a + side * (0.22 + rand() * 0.24);
      const end = branch(
        reach * (0.79 + rand() * 0.28),
        h + rand() * 1.6 - 0.75,
        angle,
        0.06,
      );
      const spur = branch(reach * 0.84, end[1] - 0.46, angle - side * 0.09, 0.086);
      limb(
        [
          fork,
          branch(reach * 0.74, h - 1.41, angle - side * 0.14, 0.16),
          spur,
          end,
        ],
        6,
      );
      crown(
        tree,
        end[0],
        end[1],
        end[2],
        1.28 + rand() * 0.57,
        side < 0 && i % 3 ? 0 : 1,
        true,
      );
      crown(
        tree,
        spur[0],
        spur[1] - 0.12,
        spur[2],
        1.03,
        i % 3 ? 2 : 1,
      );
    }
    if (i < 7)
      pendant(fork[0], fork[1], fork[2], forward ? 0.92 : 1.85 + rand());
  }
  crown(tree, 1, 13.98, 0, 2.43, 1, true);
  crown(tree, -0.79, 13.72, -0.72, 2.19, 1, true);
  // Smaller upright shoots carry the shaded leaves under the outer flowers.
  shoots.forEach((shoot, i) => {
    const [x, y, z] = shoot[3];
    limb(shoot, 6);
    crown(tree, x, y, z, 1.24 + rand() * 0.24, i % 3 === 0 ? 1 : 2, true);
  });
  return barkView(finish(), distant, ends);
}

function barkView(trunk: T.Mesh, distant: number[], ends: number[]) {
  // The garden and the elder share one bark material. Keep the elder
  // independently clipped so switching distance doesn't re-upload bark.
  // grow() already returns one indexed mesh. Transform its owned
  // geometry once, retaining the original UVs, seams and pigments.
  trunk.updateWorldMatrix(true, false);
  const geometry = trunk.geometry.applyMatrix4(trunk.matrixWorld);
  trunk.removeFromParent();
  packNormals(geometry, 8);
  const mesh = new T.Mesh(geometry, trunk.material);
  mesh.name = "Elder wood";
  // Keep complete strips between knots together so neighbouring
  // triangles can reuse vertices. Order by height: a walking lens
  // sees the roots below much of the canopy, or vice versa.
  const bounds = positionBox(geometry).clone().expandByScalar(0.001);
  const source = geometry.index!.array;
  const xyz = geometry.attributes.position.array;
  const point = new T.Vector3();
  const strips = ends.map((end, i) => {
    const start = ends[i - 1] ?? 0;
    const box = new T.Box3();
    for (let j = start; j < end; j++)
      box.expandByPoint(point.fromArray(xyz, source[j] * 3));
    box.expandByScalar(0.001);
    return { box, start, end, ceiling: Infinity, level: box.min.y + box.max.y };
  });
  strips.sort((a, b) => a.level - b.level);
  const full = geometry.index!.count,
    coarse = distant.length;
  const Index =
    geometry.attributes.position.count <= 65535 ? Uint16Array : Uint32Array;
  const indices = new Index(full + coarse);
  let offset = 0;
  for (const strip of strips) {
    const { start, end } = strip;
    strip.start = offset;
    for (let k = start; k < end; k++) indices[offset++] = source[k];
    strip.end = offset;
  }
  const clip = clipRanges(geometry, strips, Infinity);
  indices.set(distant, full);
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  geometry.setDrawRange(0, full);
  geometry.userData.shadowCount = full;
  const center = bounds.getCenter(new T.Vector3());
  // The two thresholds keep the same detail on small camera movements.
  // A narrow photo lens resolves bark from farther away.
  let near = false;
  function view(camera: T.Camera, frustum: T.Frustum) {
    const zoom = Math.max(1, camera.projectionMatrix.elements[5] * 0.5);
    const d = camera.position.distanceToSquared(center) / (zoom * zoom);
    if (d < 32 ** 2) near = true;
    else if (d > 38 ** 2) near = false;
    mesh.visible = frustum.intersectsBox(bounds);
    if (!mesh.visible) return;
    if (!near) {
      geometry.setDrawRange(full, coarse);
      return;
    }
    // One material and a single contiguous draw. Omit strips that
    // fall before or after the visible run when close to the roots.
    clip(frustum);
    const span = geometry.groups[0];
    if (span) geometry.setDrawRange(span.start, span.count);
    else mesh.visible = false;
  }
  return { mesh, view };
}
