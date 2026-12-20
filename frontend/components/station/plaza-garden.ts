import { deckRadius, gardenRadius, lampRadius } from "./deck-bounds";
import { lounge, lilies } from "./lounge";
import * as T from "three";
import { box, drum, group, metal, part, radial, ring } from "./parts";
import { barkMaterial, grow, type Limb } from "./wood";
import type { LoadSheet } from "./scenery";
import type { Crosswind } from "./crosswind";
import { foliageCanopy } from "./foliage";
import { scatter } from "./plaza-deck";

export function garden(
  land: T.Group,
  ivory: T.Material,
  copper: T.Material,
  ink: T.Material,
  orange: T.Material,
  load?: LoadSheet,
  barkMap?: T.DataTexture,
  air?: Crosswind,
) {
  const lampGlass = metal(0xffe9bc, 0.08, 0.54);
  const bark = barkMaterial(barkMap);
  const { foliage, crown, breeze } = foliageCanopy(load, air);
  const habit = scatter(33214);
  function tree(p: T.Group, i: number) {
    const rand = habit;
    const h = 2.56 + rand() * 1.22;
    const lean = rand() * 0.49 - 0.24;
    const { limb, finish } = grow(p, bark, rand);
    limb(
      [
        [0, -0.1, 0, 0.31],
        [lean * 0.64, 0.42, -0.06, 0.204],
        [-lean * 0.53, h * 0.45, 0.05, 0.162],
        [lean, h * 0.78, 0.03, 0.129],
        [lean * 1.9, h + 0.62, 0.11, 0.044],
      ],
      7,
      1,
    );
    const offset = rand() * Math.PI * 2;
    for (let j = 0; j < 6; j++) {
      const angle = offset + j * 2.4,
        bend = angle + rand() * 0.59 - 0.29;
      const length = 1 + rand() * 0.7;
      const rise = h + 0.24 + (j % 3) * 0.49 + rand() * 0.57;
      const from: Limb =
        j % 2
          ? [lean, h * 0.78, 0.03, 0.085]
          : [-lean * 0.53, h * 0.45, 0.05, 0.108];
      const mid: Limb = [
        lean + length * 0.53 * Math.sin(bend),
        from[1] + (rise - from[1]) * 0.48,
        0.49 * length * Math.cos(bend),
        0.061,
      ];
      const x = length * Math.sin(angle),
        z = length * Math.cos(angle);
      limb([from, mid, [x, rise, z, 0.019]], 4, 1);
      if (j % 2 === 0)
        limb(
          [
            mid,
            [
              x * 0.73 + Math.cos(angle) * 0.49,
              rise + 0.1,
              z * 0.79 - 0.41 * Math.sin(angle),
              0.013,
            ],
          ],
          3,
          1,
        );
      crown(p, x, rise, z, 0.9 + rand() * 0.61, j === 0 ? 0 : i);
    }
    crown(p, lean * 1.9, h + 1.55, 0.11, 1.24, i);
    finish();
  }
  const botanic = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.69,
    side: T.DoubleSide,
  });
  // Only the plants vary per bearing. Keep a pair of reusable planters
  // and posts until the plaza bake folds them into the static batches.
  function planter(seating: boolean) {
    const bed = new T.Group();
    bed.position.z = gardenRadius + (seating ? 0.39 : 0);
    const radius = seating ? 1.46 : 1.71;
    // Recess the compost below the rolled edge. Open profiles share
    // the same stone and bronze batches as the rest of the plaza.
    function wall(
      mat: T.Material,
      r1: number,
      y1: number,
      r2: number,
      y2: number,
    ) {
      part(
        bed,
        new T.CylinderGeometry(r2, r1, y2 - y1, 16, 1, true),
        mat,
        0,
        (y1 + y2) * 0.5,
        0,
      );
    }
    wall(ink, radius - 0.13, -0.08, radius - 0.14, 0.19);
    wall(copper, radius - 0.14, 0.19, radius - 0.07, 0.235);
    wall(ivory, radius - 0.07, 0.235, radius, 0.57);
    wall(ink, radius, 0.57, radius, 0.608);
    wall(copper, radius, 0.608, radius + 0.025, 0.67);
    const rim = new T.RingGeometry(radius - 0.13, radius + 0.025, 16);
    part(bed, rim, copper, 0, 0.67, 0).rotation.x = -Math.PI / 2;
    const recess = new T.CylinderGeometry(
      radius - 0.13,
      radius - 0.15,
      0.08,
      16,
      1,
      true,
    );
    // Invert the winding and the normals so the inside faces the soil.
    const idx = recess.index!;
    for (let n = 0; n < idx.count; n += 3) {
      const a = idx.getX(n);
      idx.setX(n, idx.getX(n + 1));
      idx.setX(n + 1, a);
    }
    recess.computeVertexNormals();
    part(bed, recess, ink, 0, 0.63, 0);
    const soil = new T.CircleGeometry(radius - 0.15, 16);
    soil.deleteAttribute("uv");
    const tint = new T.Uint8BufferAttribute(
      new Uint8Array(soil.attributes.position.count * 3),
      3,
      true,
    );
    for (let k = 0; k < tint.count; k++) {
      const v = k ? 0.035 + 0.014 * Math.cos(k * 2.36) : 0.009;
      tint.setXYZ(k, v, v * 0.68, v * 0.35);
    }
    soil.setAttribute("color", tint);
    part(bed, soil, botanic, 0, 0.59, 0).rotation.x = -Math.PI / 2;
    if (seating) lounge(bed, ivory, ink, copper, orange);

    return bed;
  }
  function post(banner: boolean) {
    const lamp = new T.Group();
    lamp.position.set(2.82, 0, lampRadius);
    // Turned post, flared pedestal and cage around the frosted cylinder.
    // Omit internal caps where adjacent metal profiles meet.
    function collar(
      mat: T.Material,
      base: number,
      top: number,
      y: number,
      h: number,
      n = 8,
    ) {
      part(
        lamp,
        new T.CylinderGeometry(top, base, h, n, 1, true),
        mat,
        0,
        y + h * 0.5,
        0,
      );
    }
    collar(ink, 0.19, 0.19, -0.08, 0.105);
    collar(copper, 0.19, 0.116, 0.025, 0.053);
    collar(ink, 0.116, 0.09, 0.078, 0.257);
    collar(copper, 0.103, 0.067, 0.335, 0.054);
    collar(ink, 0.067, 0.043, 0.389, 2.445);
    collar(ink, 0.043, 0.182, 2.834, 0.13);
    drum(lamp, copper, 0, 2.988, 0, 0.182, 0.048, 8);
    collar(lampGlass, 0.144, 0.144, 3.012, 0.404);
    radial(lamp, 4, (p) => box(p, ink, 0, 3.21, 0.145, 0.023, 0.42, 0.017));
    collar(copper, 0.176, 0.184, 3.416, 0.032);
    part(lamp, new T.CylinderGeometry(0.052, 0.213, 0.115, 8), ink, 0, 3.5, 0);
    if (banner) {
      box(lamp, copper, 0.46, 2.84, 0, 1, 0.07, 0.09);
      box(lamp, orange, 0.54, 1.98, 0, 0.71, 1.64, 0.04);
      for (let j = 0; j < 3; j++)
        box(
          lamp,
          ivory,
          0.37 + j * 0.16,
          2.16,
          0,
          0.089,
          0.53,
          0.059,
        ).rotation.z = -0.38;
    }

    return lamp;
  }
  const bench = planter(true),
    plain = planter(false);
  const flagged = post(true),
    simple = post(false);
  radial(land, 24, (arm, i) => {
    const seating = i % 3 === 0;
    if (i !== 12) {
      const bed = (seating ? bench : plain).clone();
      arm.add(bed);
      // The four outer pavilions need an open sightline from the viaduct.
      // Use smaller flowering trees at those bearings in every view.
      const low =
        i === 11 || i === 13 || i === 4 || i === 9 || i === 15 || i === 20;
      if (low || seating) {
        for (const sign of [-1, 1]) {
          const plant = group(bed, sign * 0.78, 0.66, -0.93);
          lilies(plant, botanic, i + sign);
        }
      }
      // Train the border trees out over the railing. Keep their width
      // along the promenade, but reserve the entire inner cylinder for
      // the camera as it swings overhead. No per-frame foliage masking.
      const border = group(bed, 0, 0.65, 0);
      border.rotation.x = 0.225;
      if (low) border.scale.set(0.54, 0.27, 0.29);
      else border.scale.z = 0.52;
      tree(border, i % 3);
      const shrubs = group(bed);
      shrubs.scale.z = seating ? 0.55 : 0.74;
      radial(shrubs, 8, (p, j) =>
        crown(
          p,
          0,
          0.79 + 0.072 * Math.sin(i + 2 * j),
          1.06,
          0.74,
          j % 4 === 0 ? 1 : 2,
        ),
      );
    }

    arm.add((seating ? flagged : simple).clone());
  });
  for (const y of [0.42, 1.08]) ring(land, copper, deckRadius - 0.14, y, 0.05);
  const rail = new T.BoxGeometry(0.09, 1.16, 0.09);
  radial(land, 72, (p) => part(p, rail, ink, 0, 0.48, deckRadius - 0.13));
  function undergrowth(base: T.Group) {
    const rand = scatter(685);
    for (let j = 0; j < 13; j++) {
      const a = j * 2.4,
        d = 1.69 + rand() * 0.14;
      const sprout = group(base, d * Math.sin(a), 0.174, d * Math.cos(a));
      sprout.scale.setScalar(0.4 + rand() * 0.41);
      lilies(sprout, botanic, j);
    }
  }
  return { tree, crown, foliage, lampGlass, bark, breeze, undergrowth };
}
