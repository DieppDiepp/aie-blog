import * as T from "three";
import { positionBox } from "./float-xyz";
import { partition } from "./plaza-batches";
import { bake, group, part } from "./parts";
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
  crown: (
    p: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    i: number,
  ) => void,
  palette: Palette,
  bark: T.Material,
) {
  const tree = group(land, 0, 0.15, -23.4);
  const rand = scatter(7729);
  const distant: number[] = [];
  const { limb, finish } = grow(tree, bark, rand, distant);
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

  function pendant(x: number, y: number, z: number, drop: number) {
    const lamp = group(tree, x, y - drop, z);
    part(
      lamp,
      new T.CylinderGeometry(0.019, 0.019, drop, 5, 1, true),
      palette.ink,
      0,
      drop / 2,
      0,
    );
    part(
      lamp,
      new T.CylinderGeometry(0.08, 0.28, 0.19, 8),
      palette.brass,
      0,
      0.32,
      0,
    );
    part(
      lamp,
      new T.CylinderGeometry(0.19, 0.16, 0.47, 8, 1, true),
      palette.white,
      0,
      0,
      0,
    );
    part(lamp, new T.OctahedronGeometry(0.235), palette.amber, 0, -0.23, 0);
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
    const reach = (high ? 3.8 : 6.04) + rand() * 1.31;
    const h = (high ? 12.93 : forward ? 10.48 : 9.34) + rand() * 1.07;
    const bend = (i % 2 ? 1 : -1) * (0.29 + rand() * 0.3);
    function branch(r: number, y: number, angle: number, width: number): Limb {
      return [r * Math.sin(angle), y, r * Math.cos(angle), width];
    }
    const fork = branch(0.69 * reach, h - 1.94, a - bend * 0.16, 0.31);
    const tip = branch(reach, h, a + 0.06, 0.095);
    const elbow = branch(reach * 0.51, h - 2.24, a + bend * 0.33, 0.39);
    limb(
      [
        start,
        branch(1.93, start[1] + 1.75, a + bend, 0.49),
        elbow,
        fork,
        branch(0.86 * reach, h - 1.52, a - bend * 0.24, 0.25),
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
    crown(tree, tip[0], h, tip[2], 1.93 + rand() * 0.56, i % 5 === 2 ? 2 : 1);
    for (const side of [-1, 1]) {
      const angle = a + side * (0.22 + rand() * 0.24);
      const end = branch(
        reach * (0.79 + rand() * 0.28),
        h + rand() * 1.6 - 0.75,
        angle,
        0.06,
      );
      limb(
        [
          fork,
          branch(reach * 0.78, h - 1.52, angle - side * 0.13, 0.19),
          branch(reach * 0.86, h - 1.12, angle, 0.12),
          end,
        ],
        6,
      );
      crown(
        tree,
        end[0],
        end[1],
        end[2],
        1.44 + rand() * 0.69,
        side < 0 && i % 3 ? 0 : 1,
      );
      crown(
        tree,
        end[0] * 0.9,
        end[1] - 0.66,
        end[2] * 0.9,
        1.28,
        i % 3 ? 2 : 1,
      );
    }
    if (i < 7)
      pendant(fork[0], fork[1], fork[2], forward ? 0.92 : 1.85 + rand());
  }
  crown(tree, 1, 13.98, 0, 2.54, 1);
  crown(tree, -0.79, 13.72, -0.72, 2.38, 1);
  // Smaller upright shoots carry the shaded leaves under the outer flowers.
  shoots.forEach((shoot, i) => {
    const [x, y, z] = shoot[3];
    limb(shoot, 6);
    crown(tree, x, y, z, 1.52 + rand() * 0.24, i % 3 === 0 ? 1 : 2);
  });
  return barkView(finish(), distant);
}

function barkView(trunk: T.Mesh, distant: number[]) {
  // The garden and the elder share one bark material. Keep the elder
  // independently clipped so switching distance doesn't re-upload bark.
  const batch = new T.Group();
  batch.attach(trunk);
  bake(batch, "compact");
  const mesh = batch.children[0] as T.Mesh;
  mesh.name = "Elder wood";
  const geometry = mesh.geometry;
  const clip = partition(geometry);
  const full = geometry.index!.count,
    coarse = distant.length;
  const Index =
    geometry.attributes.position.count <= 65535 ? Uint16Array : Uint32Array;
  const indices = new Index(full + coarse);
  indices.set(geometry.index!.array);
  indices.set(distant, full);
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  geometry.setDrawRange(0, full);
  geometry.userData.shadowCount = full;
  const bounds = positionBox(geometry).clone().expandByScalar(0.001);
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
    // One material and a single contiguous draw. Omit sectors that
    // fall before or after the visible run when close to the roots.
    if (!clip) {
      geometry.setDrawRange(0, full);
      return;
    }
    clip(frustum);
    const first = geometry.groups[0],
      last = geometry.groups.at(-1);
    if (first && last)
      geometry.setDrawRange(first.start, last.start + last.count - first.start);
    else mesh.visible = false;
  }
  return { mesh, view };
}
