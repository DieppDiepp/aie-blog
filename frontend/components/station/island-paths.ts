import { woods } from "./woodland";
import { bridges, sweepMargin } from "./archipelago";
import { perimeter } from "./deck-bounds";
import { clearings } from "./terrain";
import { obstacles } from "./chess-place";
import type { Position } from "./movement";

export const groves = bridges.flatMap((bridge) =>
  clearings(bridge).map((p, index) => ({
    ...p,
    id: "grove" as const,
    site: bridge.site.id,
    index,
  })),
);
const scenes = {
  desk: {
    name: "Đồi Anh Đào",
    note: "Dưới tán anh đào khổng lồ là những dải nguyện ước. Băng qua lối mòn bên hồ để tìm ngôi đền nhỏ.",
    icon: "M12 22V12M12 16l-5-5M12 16l5-5M6 15a4 4 0 0 1-1-7 7 7 0 0 1 14 0 4 4 0 0 1-1 7",
  },
  sky: {
    name: "Đỉnh Thiên Cầu",
    note: "Những vành thiên cầu lơ lửng trên đỉnh băng. Đi vòng ra sau đài quan sát để đến rừng thông tuyết.",
    icon: "M12 2v20M2 12h20M5 5l14 14M5 19L19 5M8 4l4 3 4-3M8 20l4-3 4 3",
  },
  lab: {
    name: "Cối Xay Trên Mây",
    note: "Theo lối cát qua những cụm cây thùa đến cối xay gió. Nhìn lên cao để thấy những mảnh vườn nổi.",
    icon: "M11 12 5 4l4-2 3 9 8-6 2 4-9 3 6 8-4 2-3-9-8 6-2-4z",
  },
  plaza: {
    name: "Vòm Sách Cổ",
    note: "Dây thường xuân phủ lên những vòm đá giữa rừng bách. Từ sườn đồi có thể nhìn ngược về mái kính thư viện.",
    icon: "M3 21V10a9 9 0 0 1 18 0v11h-5V10a4 4 0 0 0-8 0v11zM2 12h7m6 0h7",
  },
};
export const vistas = bridges.map((bridge) => {
  const { site, radius } = bridge;
  const anchor = groves.find((o) => o.site === site.id && o.index === 0)!;
  const yaw = Math.atan2(
    site.x - bridge.x * radius - anchor.x,
    site.z - bridge.z * radius - anchor.z,
  );
  return {
    id: "pin" as const,
    x: anchor.x + 21 * Math.sin(yaw),
    z: anchor.z + 21 * Math.cos(yaw),
    vista: { ...scenes[site.id], anchor, yaw },
  };
});
export const walkObstacles = [...obstacles, ...groves];

// Movement samples at 120 Hz. Include the entire swept substep in each
// circle's bounds, so a dash can query just its endpoint even when a
// short chord crosses a cell boundary. Preserve the solver's tie order.
type Solid =
  | (typeof walkObstacles)[number]
  | (typeof woods)[number]["solids"][number];
const cellSize = 4;
const side = Math.ceil((2 * perimeter) / cellSize);
const cells = new Array<Solid[] | undefined>(side * side);
const empty: readonly Solid[] = [];
const cell = (x: number) => Math.floor((x + perimeter) / cellSize);
function register(zone: Solid) {
  const r = zone.radius + sweepMargin;
  const right = cell(zone.x + r),
    bottom = cell(zone.z + r);
  for (let z = cell(zone.z - r); z <= bottom; z++) {
    for (let x = cell(zone.x - r); x <= right; x++) {
      (cells[z * side + x] ??= []).push(zone);
    }
  }
}
for (const zone of walkObstacles) register(zone);
for (const { solids } of woods) for (const zone of solids) register(zone);

export function nearbyObstacles(p: Position) {
  const x = cell(p.x);
  if (x < 0 || x >= side) return empty;
  return cells[cell(p.z) * side + x] ?? empty;
}

// Map picks and taps in a grove choose a spot by its trunk. Keep the
// same side as the visitor when they tap a canopy that spans the trail.
export function groveEdge(p: Position, from?: Position) {
  for (const tree of nearbyObstacles(p)) {
    if (tree.id !== "grove" && tree.id !== "tree" && tree.id !== "prop")
      continue;
    const dx = p.x - tree.x,
      dz = p.z - tree.z;
    if (dx * dx + dz * dz >= tree.radius * tree.radius) continue;
    const sx = (from?.x ?? p.x) - tree.x,
      sz = (from?.z ?? p.z) - tree.z;
    const d = Math.hypot(sx, sz);
    const r = tree.radius + 0.8;
    p.x = tree.x + (d ? sx / d : 0) * r;
    p.z = tree.z + (d ? sz / d : 1) * r;
    break;
  }
  return p;
}
