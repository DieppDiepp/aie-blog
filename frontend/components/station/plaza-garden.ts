import { deckRadius, gardenRadius, lampRadius } from "./deck-bounds";
import { lounge, lilies } from "./lounge";
import * as T from "three";
import { box, drum, group, metal, part, radial, ring } from "./parts";
import { scatter, surface } from "./plaza-deck";

export function garden(
  land: T.Group,
  ivory: T.Material,
  copper: T.Material,
  ink: T.Material,
  orange: T.Material,
) {
  const rand = scatter(523);
  const lampGlass = metal(0xffe9bc, 0.08, 0.54);
  const bark = metal(0x674331, 0.02, 0.86);
  const foliage = [
    ["#102b2b", "#294532", "#526436", "#86954f", "#b2ba75"],
    ["#441e1a", "#793520", "#ad4826", "#d17639", "#ecab61"],
    ["#152d29", "#234133", "#406344", "#648454", "#9aa760"],
  ].map((palette) => {
    const map = surface(512, (c) => {
      c.scale(2, 2);
      const fleck = scatter(924);
      for (let i = 0; i < 110; i++) {
        const a = rand() * Math.PI * 2,
          r = Math.sqrt(rand()) * 93;
        const x = 128 + r * Math.sin(a),
          y = 128 + r * Math.cos(a);
        const level = Math.min(2, Math.floor((256 - y) / 84 + rand() * 0.7));
        for (let j = 0; j < 37; j++) {
          const b = rand() * Math.PI * 2,
            d = rand() * 28;
          c.globalAlpha = 0.57 + fleck() * 0.43;
          c.fillStyle =
            palette[Math.min(4, level + (j > 28 ? 2 : j > 16 ? 1 : 0))];
          c.beginPath();
          c.ellipse(
            x + Math.cos(b) * d,
            y + Math.sin(b) * d - j * 0.22,
            3 + rand() * 5,
            1 + rand() * 2.5,
            b,
            0,
            2 * Math.PI,
          );
          c.fill();
        }
      }
    });
    return new T.MeshBasicMaterial({
      map,
      alphaTest: 0.48,
      side: T.DoubleSide,
    });
  });
  // Cross the cutout clusters through each branch so the silhouettes hold
  // up from the overlook as well as at eye level.
  function crown(
    p: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    i: number,
  ) {
    const b = group(p, x, y, z);
    b.rotation.y = rand() * Math.PI;
    for (let k = 0; k < 3; k++) {
      const leaf = part(
        b,
        new T.PlaneGeometry(r * 2.35, r * 1.63),
        foliage[i],
        0,
        0,
        0,
      );
      leaf.rotation.order = "YXZ";
      leaf.rotation.set(k === 2 ? 1.35 : 0.22, k * 1.57, rand() * 0.45 - 0.23);
    }
  }
  function tree(p: T.Group, i: number) {
    const h = 2.5 + rand() * 1.43;
    part(p, new T.CylinderGeometry(0.1, 0.23, h, 7), bark, 0, h * 0.5, 0);
    radial(p, 6, (arm, j) => {
      const length = 1 + rand() * 0.62;
      drum(
        arm,
        bark,
        0,
        h - 0.24,
        length * 0.51,
        0.085,
        length * 1.45,
        6,
      ).rotation.x = 0.79;
      crown(
        arm,
        0,
        h + 0.33 + rand() * 0.75,
        length,
        1.26 + rand() * 0.48,
        j === 0 ? 0 : i,
      );
    });
    crown(p, 0, h + 1.49, 0, 1.42, i);
  }
  const botanic = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.69,
    side: T.DoubleSide,
  });
  radial(land, 24, (arm, i) => {
    if (i !== 12) {
      const seating = i % 3 === 0;
      const bed = group(arm, 0, 0, gardenRadius + (seating ? 0.39 : 0));
      const radius = seating ? 1.46 : 1.71;
      drum(bed, ink, 0, 0.12, 0, radius - 0.11, 0.36, 16);
      drum(bed, ivory, 0, 0.42, 0, radius, 0.42, 16);
      drum(bed, copper, 0, 0.63, 0, radius + 0.03, 0.07, 16);
      if (seating) lounge(bed, ivory, ink, copper, orange);
      // The four outer pavilions need an open sightline from the viaduct.
      // Use smaller flowering trees at those bearings in every view.
      const low =
        i === 11 || i === 13 || i === 4 || i === 8 || i === 15 || i === 20;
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
      if (low) border.scale.set(0.54, 0.19, 0.29);
      else border.scale.z = 0.52;
      tree(border, i % 3);
      const shrubs = group(bed);
      shrubs.scale.z = seating ? 0.55 : 0.74;
      radial(shrubs, 8, (p, j) =>
        crown(p, 0, 0.85, 1.06, 0.74, j % 4 === 0 ? 1 : 2),
      );
    }
    const lamp = group(arm, 2.82, 0, lampRadius);
    drum(lamp, ink, 0, 0.075, 0, 0.146, 0.3, 8);
    drum(lamp, copper, 0, 0.234, 0, 0.127, 0.048, 8);
    drum(lamp, ink, 0, 1.39, 0, 0.056, 2.92, 6);
    drum(lamp, copper, 0, 2.94, 0, 0.19, 0.13, 8);
    drum(lamp, lampGlass, 0, 3.21, 0, 0.14, 0.44, 8);
    drum(lamp, ink, 0, 3.45, 0, 0.19, 0.07, 8);
    if (i % 3 === 0) {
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
  });
  for (const y of [0.42, 1.08]) ring(land, copper, deckRadius - 0.14, y, 0.05);
  radial(land, 72, (p) =>
    box(p, ink, 0, 0.48, deckRadius - 0.13, 0.09, 1.16, 0.09),
  );
  return { tree, crown, foliage, lampGlass };
}
