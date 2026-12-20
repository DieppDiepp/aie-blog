import * as T from "three";
import { group, rigidTools } from "./parts";
import type { alloy } from "./metalwork";
import { rigidCopies } from "./rig";

const reach = 1.45,
  pivot = -1.39;
const rear = 4.7,
  nose = 0.37;

// Two pairs of folding stays carry the overhung tray. Separate planes
// at the knee let the links fold past each other without scaling a mesh.
export function foldingStays(
  scene: T.Scene,
  fixed: T.Group,
  saddle: T.Group,
  { m, weld }: ReturnType<typeof alloy>,
) {
  const { box, drum } = rigidTools();
  function pin(
    g: T.Group,
    paint: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    w: number,
    n = 10,
  ) {
    drum(g, paint, x, y, z, r, w, n).rotation.z = Math.PI / 2;
  }
  const y = pivot - fixed.position.y;
  const shaft = group(scene);
  pin(shaft, m.iron, 0, 0, 0, 0.052, 0.94);
  for (const s of [-1, 1]) {
    const socket = s * 0.288;
    const z = rear - fixed.position.z;
    box(fixed, m.carbon, socket, -0.12, z, 0.084, 0.12, 0.144);
    box(saddle, m.carbon, socket, 0.025, nose, 0.084, 0.41, 0.144);
    box(saddle, m.iron, socket, 0.19, nose, 0.19, 0.08, 0.207);
    box(saddle, m.copper, socket, 0.07, nose, 0.097, 0.108, 0.154);
    box(saddle, m.void, socket, 0.07, nose + 0.08, 0.07, 0.086, 0.012);
    for (const dy of [-0.023, 0, 0.023])
      box(saddle, m.fire, socket, 0.07 + dy, nose + 0.088, 0.054, 0.009, 0.005);
    pin(fixed, m.copper, socket, y, z, 0.08, 0.09);
    pin(fixed, m.chrome, s * 0.211, y, z, 0.038, 0.18);
    pin(saddle, m.copper, socket, y, nose, 0.08, 0.09);
    pin(saddle, m.chrome, s * 0.365, y, nose, 0.038, 0.18, 6);
    pin(saddle, m.fire, s * 0.456, y, nose, 0.021, 0.006, 8);
    pin(shaft, m.void, s * 0.288, 0, 0, 0.084, 0.097);
    pin(shaft, m.copper, s * 0.456, 0, 0, 0.074, 0.04);
    pin(shaft, m.chrome, s * 0.48, 0, 0, 0.051, 0.014, 6);
    pin(shaft, m.fire, s * 0.489, 0, 0, 0.028, 0.006, 10);
  }
  weld(shaft);
  const stays = rigidCopies(
    scene,
    4,
    (g) => {
      const mid = reach / 2;
      box(g, m.carbon, 0, 0, mid, 0.088, 0.135, reach);
      for (const z of [0, reach]) {
        pin(g, m.void, 0, 0, z, 0.097, 0.1);
        pin(g, m.copper, 0, 0, z, 0.072, 0.113, 8);
        pin(g, m.chrome, 0, 0, z, 0.041, 0.116, 6);
      }
      for (const s of [-1, 1]) {
        box(g, m.white, 0, s * 0.059, mid, 0.097, 0.034, reach - 0.34);
        box(g, m.void, s * 0.045, 0, mid, 0.006, 0.066, reach - 0.43);
        box(g, m.fire, s * 0.049, 0, mid, 0.003, 0.014, reach - 0.49);
        for (const z of [0.158, reach - 0.158])
          box(g, m.copper, s * 0.047, 0, z, 0.012, 0.149, 0.093);
      }
      for (const z of [0.225, reach - 0.225])
        box(g, m.red, 0, 0, z, 0.101, 0.151, 0.026);
    },
    weld,
  );
  return () => {
    const end = saddle.position.z + nose;
    const half = (end - rear) / 2;
    const drop = Math.sqrt(reach ** 2 - half ** 2);
    const pitch = Math.atan2(drop, half);
    shaft.position.set(0, pivot - drop, rear + half);
    for (let i = 0; i < 4; i++) {
      const link = stays.pivots[i],
        outer = i >= 2;
      link.position.set(
        (i % 2 ? 1 : -1) * (outer ? 0.392 : 0.184),
        pivot,
        outer ? end : rear,
      );
      link.rotation.x = outer ? Math.PI - pitch : pitch;
    }
    stays.update();
  };
}
