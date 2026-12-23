import { groveEdge, type vistas } from "./island-paths";
import { onLand, dock } from "./archipelago";
import { piano, pianoSeat } from "./piano-place";
import { chessSeat, table } from "./chess-place";
import type { Host } from "./crew";
import type { Mark } from "./map-marks";
import { zones } from "./zones";
import type { Pose, Position } from "./movement";
import { perimeter, route } from "./path";

export type Landmark = (typeof zones)[number];
export type Journey = "walk" | "jump" | "ride";
export type Waypoint = Position & {
  id: "pin";
  host?: Host;
  vista?: (typeof vistas)[number]["vista"];
  grove?: boolean;
  chess?: boolean;
  piano?: boolean;
  site?: Site;
  mark?: Mark;
};
export type Destination = Landmark | Waypoint;
export type Trip = { mode: Journey; zone: Destination };
export type Site = Landmark["id"];
export type MapView = { zoom: number; x: number; y: number };
export const origin: MapView = { zoom: 1, x: 0, y: 0 };
// The outer scale starts at 390 on a 1,000 unit chart. Reserve room
// for the raised edge and its shadow beyond the walkable shoreline.
export const atlasScale = 380 / perimeter;
export const toAtlas = (v: number) => 500 + atlasScale * v;

// Pack only the buttons, in CSS pixels. Leave the route, map ink, free
// picks and landing coordinates in world space. Pan translates the whole
// sheet, so this only has to run on zoom, resize or a change of layer.
export function atlasButtons(
  paper: number,
  pose: Position,
  primary: readonly Position[],
  secondary: readonly Position[],
) {
  const px = (v: number) => (toAtlas(v) * paper) / 1000;
  const obstacles = [{ x: px(pose.x), y: px(pose.z), r: 11 }];
  const buttons = new Map<
    Position,
    { left: number; top: number; width: number; height: number }
  >();
  let leaders = "";
  function place(pin: Position, width: number) {
    // Spread compact charts about the well first. This keeps the piano
    // and chess on their respective sides even on a 320px phone.
    const spread = (Math.max(0, 390 - paper) * atlasScale) / 1000;
    const x = px(pin.x) + pin.x * spread;
    const y = px(pin.z) + pin.z * spread;
    const r = width / 2;
    const free = (a: number, b: number) =>
      obstacles.every(
        (q) => Math.max(Math.abs(a - q.x), Math.abs(b - q.y)) >= r + q.r + 3,
      );
    let left = x, top = y;
    if (!free(x, y)) {
      // The nearest point outside a union of boxes lies on a face or at
      // the intersection of two edges. At most twelve permanent pins.
      const xs = [x];
      const ys = [y];
      for (const q of obstacles) {
        const gap = q.r + r + 4;
        xs.push(q.x - gap, q.x + gap);
        ys.push(q.y - gap, q.y + gap);
      }
      let best = Infinity;
      for (const a of xs) {
        for (const b of ys) {
          const cost = (x - a) ** 2 + (y - b) ** 2;
          if (cost < best && free(a, b)) {
            best = cost;
            left = a;
            top = b;
          }
        }
      }
    }
    const dx = left - px(pin.x);
    const dy = top - px(pin.z);
    if (dx * dx + dy * dy > (r - 2) ** 2)
      leaders += "M" + px(pin.x) + " " + px(pin.z) + "L" + left + " " + top;
    obstacles.push({ x: left, y: top, r });
    buttons.set(pin, { left, top, width, height: width });
  }
  const size = Math.max(34, Math.min(44, Math.round(paper / 16)));
  for (const site of primary) place(site, size);
  for (const spot of secondary) place(spot, size - 4);
  return { buttons, leaders };
}

// Each landing pad sits between a landmark and the promenade. The camera
// faces the building and the player can interact without taking a step.
export function entranceYaw(site: Landmark) {
  // Each doorway, pad and entry camera shares the centreline of the
  // bridge back to the well, even when coming from a different island.
  return site.id === "core" ? 0 : Math.atan2(-site.x, -site.z);
}
export function landing(site: Destination): Pose {
  if (site.id === "pin") {
    const target = { x: site.x, z: site.z };
    dock(target);
    groveEdge(target);
    const { x, z } = target;
    if (site.vista)
      return { x, z, yaw: site.vista.yaw, heading: site.vista.yaw + Math.PI };
    if (site.piano) return { x, z, yaw: Math.PI, heading: 0 };
    if (site.chess) return { x, z, yaw: Math.PI / 2, heading: -Math.PI / 2 };
    if (site.grove) return { x, z, yaw: 0, heading: Math.PI };
    if (site.mark) {
      const yaw = (-site.mark.bearing * Math.PI) / 180;
      return { x, z, yaw, heading: yaw + Math.PI };
    }
    const yaw = site.host?.yaw ?? Math.atan2(x, z);
    // Face the speaker with the avatar. Keep the lens off-axis so the
    // traveller and hovering companion do not cover the speaker's face.
    return { x, z, yaw: site.host ? yaw - 1.08 : yaw, heading: yaw + Math.PI };
  }
  const yaw = entranceYaw(site);
  const d = site.radius + (site.id === "core" ? 1.46 : 1.16);
  return {
    x: site.x + Math.sin(yaw) * d,
    z: site.z + Math.cos(yaw) * d,
    yaw,
    heading: yaw + Math.PI,
  };
}
// Paper-local coordinates in CSS pixels, after pan and zoom. Do not
// silently project taps on the sky onto the nearest part of the rail.
export function pickDestination(
  x: number,
  y: number,
  size: number,
): Destination | null {
  if (!(size > 0) || !Number.isFinite(x + y + size)) return null;
  const px = ((x / size - 0.5) * 1000) / atlasScale,
    pz = ((y / size - 0.5) * 1000) / atlasScale;
  for (const zone of zones) {
    if (Math.hypot(zone.x - px, zone.z - pz) <= zone.radius) return zone;
  }
  if (Math.hypot(piano.x - px, piano.z - pz) <= piano.radius) return pianoSeat;
  if (Math.hypot(table.x - px, table.z - pz) <= table.radius) return chessSeat;
  if (Math.hypot(px, pz) > perimeter || !onLand(px, pz)) return null;
  return { id: "pin", ...groveEdge({ x: px, z: pz }) };
}
export function itinerary(position: Position, site: Destination) {
  const end = landing(site);
  const points = [position, ...route(position, end)];
  const length = points.reduce(
    (sum, p, i) =>
      i ? sum + Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) : 0,
    0,
  );
  return { points, length, end };
}
const minimumVisible = 0.65;
export function constrain(view: MapView, size: number): MapView {
  const bound = (size * (view.zoom - minimumVisible)) / 2;
  const clamp = (v: number) => Math.min(bound, Math.max(-bound, v));
  return { ...view, x: clamp(view.x), y: clamp(view.y) };
}
// At the far side of an island a small zoom can't centre the marker
// without pushing too much of the chart outside the viewport.
export function focusOnMap(
  pose: Position,
  currentZoom: number,
  size: number,
): MapView {
  const x = (pose.x * atlasScale) / 1000;
  const y = (pose.z * atlasScale) / 1000;
  const zoom = Math.min(
    3.4,
    Math.max(
      currentZoom,
      1.5,
      minimumVisible / (1 - 2 * Math.max(Math.abs(x), Math.abs(y))),
    ),
  );
  return constrain({ zoom, x: -x * size * zoom, y: -y * size * zoom }, size);
}
// Anchor zoom to the pointer or the centre between two fingers.
export function magnify(
  view: MapView,
  factor: number,
  x: number,
  y: number,
  size: number,
) {
  const zoom = Math.min(3.4, Math.max(1, view.zoom * factor));
  if (zoom === 1) return origin;
  return constrain(
    {
      zoom,
      x: x - ((x - view.x) * zoom) / view.zoom,
      y: y - ((y - view.y) * zoom) / view.zoom,
    },
    size,
  );
}
