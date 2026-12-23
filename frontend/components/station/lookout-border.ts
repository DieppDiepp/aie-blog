import { coastPoint, lookoutTip } from "./archipelago";

// Follow the same mitres as the copper curb. Distances measure outwards
// from the limit of the character's movement. Keep the centre open to
// the tree, and end both wings short of the two bridge entrances.
export const lookoutBanks = [-1, 1].flatMap((side) =>
  [1, 2, 3].map((bay) => {
    const i = lookoutTip + side * bay;
    const a = coastPoint(i, 0), b = coastPoint(i + side, 0);
    const u = coastPoint(i, 1), v = coastPoint(i + side, 1);
    const end = bay < 3 ? 1 : side < 0 ? 0.68 : 0.94;
    function at(t: number, distance: number) {
      const k = t * end;
      return {
        x: (1 - k) * (a.x + (u.x - a.x) * distance) +
          k * (b.x + (v.x - b.x) * distance),
        z: (1 - k) * (a.z + (u.z - a.z) * distance) +
          k * (b.z + (v.z - b.z) * distance),
      };
    }
    return { side, bay, at };
  }),
);

export const lookoutLights = lookoutBanks
  .filter(({ bay }) => bay !== 2)
  .map(({ bay, at }) => at(bay === 1 ? 0.46 : 0.78, 0.335));
