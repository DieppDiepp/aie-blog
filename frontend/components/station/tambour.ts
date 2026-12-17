import * as T from "three";
import { quadrants } from "./extraction";
import { alloy } from "./metalwork";
import { box, drum, part } from "./parts";
import { rigidCopies } from "./rig";

const slats = 9,
  pitch = 0.038;
const straight = 0.244,
  bend = 0.069,
  front = 4.365;
const quarter = Math.PI / 2;
const travel = straight + bend * quarter;
const up = new T.Vector3(0, 1, 0);

// A pair of tambour doors runs into the two narrow channels beside each
// bay. All four gates share the same closed pose at the quarter-turn seam.
export function tambour(rack: T.Group) {
  const { m, weld } = alloy();
  const sides = 2 * quadrants;
  const strip = new T.PlaneGeometry(0.03, 0.024);
  function lamella(g: T.Group) {
    // The inside edge is narrower to let adjacent slats round the drum.
    const profile = new T.BoxGeometry(0.037, 1.72, 0.018);
    const p = profile.attributes.position;
    for (let i = 0; i < p.count; i++)
      if (p.getZ(i) < 0) p.setX(i, p.getX(i) * 0.83);
    profile.computeVertexNormals();
    part(g, profile, m.carbon, 0, 0, 0);
    for (const y of [-0.71, 0.71]) part(g, strip.clone(), m.lamp, 0, y, 0.0096);
    part(g, new T.PlaneGeometry(0.003, 1.71), m.iron, 0.015, 0, 0.0094);
  }
  const bands = rigidCopies(rack, sides * (slats - 1), lamella, weld);
  const lips = rigidCopies(
    rack,
    sides,
    (g) => {
      lamella(g);
      part(g, new T.PlaneGeometry(0.027, 1.69), m.copper, 0, 0, 0.01);
      part(g, new T.PlaneGeometry(0.008, 1.42), m.fire, -0.008, 0, 0.011);
    },
    weld,
  );
  strip.dispose();
  // The roller cores sit above and below the book's sweep. The rubber
  // face follows the inner edge of the slats with no lateral slip.
  const rollerRadius = bend - 0.009;
  const rollers = rigidCopies(
    rack,
    sides * 2,
    (g) => {
      drum(g, m.iron, 0, 0, 0, rollerRadius, 0.042, 12);
      part(
        g,
        new T.PlaneGeometry(0.018, 0.037),
        m.fire,
        0,
        0,
        rollerRadius + 0.001,
      );
    },
    weld,
  );

  function place(i: number, t: number) {
    const sector = Math.floor(i / 2) * quarter,
      side = i % 2 ? 1 : -1;
    const stroke = t * travel;
    for (let j = 0; j < slats; j++) {
      const panel =
        j === 0 ? lips.pivots[i] : bands.pivots[i * (slats - 1) + j - 1];
      const distance = (j + 0.5) * pitch + stroke;
      const turn = T.MathUtils.clamp((distance - straight) / bend, 0, quarter);
      const x = Math.min(straight, distance) + bend * Math.sin(turn);
      const z =
        front - bend * (1 - Math.cos(turn)) - Math.max(0, distance - travel);
      panel.position.set(side * x, 0, z).applyAxisAngle(up, sector);
      panel.rotation.set(
        0,
        sector + side * turn,
        side < 0 ? Math.PI : 0,
        "YXZ",
      );
    }
    for (let j = 0; j < 2; j++) {
      const roller = rollers.pivots[2 * i + j];
      roller.position
        .set(straight * side, j ? 0.873 : -0.873, front - bend)
        .applyAxisAngle(up, sector);
      roller.rotation.y = sector + (side * stroke) / rollerRadius;
    }
  }
  for (let i = 2; i < sides; i++) place(i, 0);
  let previous = NaN;
  function set(progress: number) {
    if (previous === progress) return;
    const initial = Number.isNaN(previous);
    previous = progress;
    place(0, progress);
    place(1, progress);
    // Only the first gate can move. The other three rotate with the drum.
    const count = initial ? sides : 2;
    bands.update(count * (slats - 1));
    lips.update(count);
    rollers.update(count * 2);
  }
  set(0);
  return {
    set,
    lips: lips.pivots,
    bands: bands.pivots,
    rollers: rollers.pivots,
  };
}
