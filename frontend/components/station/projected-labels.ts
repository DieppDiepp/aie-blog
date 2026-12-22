import { terrainHeight } from "./terrain";
import * as T from "three";
import { hosts, type Host } from "./crew";
import type { Pose } from "./movement";
import { radarScale, radarUnit } from "./wayfinding";
import { zones } from "./zones";
import { pavilionHeight } from "./pavilion-size";

const lintelHeight = pavilionHeight(3.14);

// Measurements change on resize or when controls appear. During a camera
// turn, only project the points and move markers crossing a pixel boundary.
export function projectedLabels(
  camera: T.PerspectiveCamera,
  labels: readonly HTMLButtonElement[],
  speech: readonly HTMLButtonElement[],
  radar: HTMLSpanElement | null,
) {
  // CSS scale precedes the live translation, matching the SVG chart group.
  if (radar) radar.style.scale = String(radarScale);
  const layout = {
    width: 1,
    height: 1,
    radarLeft: Infinity,
    radarBottom: 0,
    update,
  };
  const projector = new T.Vector3();
  const last = new Float64Array((zones.length + speech.length) * 2).fill(NaN);
  const occupied = new Float64Array(zones.length * 2);
  let used = 0;
  let radarX = NaN,
    radarZ = NaN,
    heading = NaN;
  // The walk camera has no roll. At screen mid-height the two side rays
  // have local X = (NDC.x + projection[8]) / projection[0], Z = -1.
  // Pitch foreshortens the forward component on the map. A shoulder
  // offset shifts the two edges independently of the heading arrow.
  let previousScale = NaN,
    previousShift = NaN;
  let leftEdge = NaN,
    rightEdge = NaN;
  function sight(style: CSSStyleDeclaration) {
    const p = camera.projectionMatrix.elements;
    const scale = p[0] * camera.matrixWorld.elements[5];
    const shift = p[8];
    if (scale === previousScale && shift === previousShift) return;
    previousScale = scale;
    previousShift = shift;
    // One degree moves the rim by half a CSS pixel. The gradient starts
    // at west, so both limits stay on the same side of the 360° seam.
    const left =
      90 + Math.round(Math.atan2(shift - 1, scale) * T.MathUtils.RAD2DEG);
    const right =
      90 + Math.round(Math.atan2(shift + 1, scale) * T.MathUtils.RAD2DEG);
    if (left !== leftEdge) {
      style.setProperty("--sight-left", left + "deg");
      leftEdge = left;
    }
    if (right !== rightEdge) {
      style.setProperty("--sight-right", right + "deg");
      rightEdge = right;
    }
  }
  function overlaps(x: number, y: number, bubble: boolean) {
    for (let j = 0; j < used; j += 2) {
      const dx = Math.abs(x - occupied[j]);
      if (dx >= (bubble ? 96 : 156)) continue;
      if (Math.abs(y - occupied[j + 1]) < (bubble ? (dx < 28 ? 57 : 42) : 52))
        return true;
    }
    return false;
  }
  function place(node: HTMLButtonElement, index: number, x: number, y: number) {
    const i = index * 2;
    if (last[i] === x && last[i + 1] === y) return;
    last[i] = x;
    last[i + 1] = y;
    const offset = index >= zones.length ? "translate(-50%,-100%) " : "";
    node.style.transform = offset + "translate(" + x + "px," + y + "px)";
  }
  function update(
    { x, z, yaw }: Pose,
    lift: number,
    current: string | Host | null,
    guiding: boolean,
    enabled: boolean,
  ) {
    if (radar) sight(radar.style);
    if (radar && (x !== radarX || z !== radarZ || yaw !== heading)) {
      radarX = x;
      radarZ = z;
      heading = yaw;
      radar.style.transform =
        "translate(" +
        x * radarUnit +
        "px," +
        z * radarUnit +
        "px) rotate(" +
        -yaw +
        "rad)";
    }
    if (!enabled) return;
    const { width, height, radarLeft, radarBottom } = layout;
    used = 0;
    // Keep labels clear of the header, radar and route controls.
    // Keep projected prompts above the avatar, including when the player
    // looks up at a tower or zooms in. Project the crown once per view.
    projector.set(x, 2.08 + lift + terrainHeight(x, z), z).project(camera);
    const actorX = (1 + projector.x) * width * 0.5;
    const aboveHead = Math.round((1 - projector.y) * height * 0.5) - 22;
    // Anchor above the sun, except on shallow landscape displays where
    // the tip of the marker would otherwise sit behind the header.
    const coreAnchor = T.MathUtils.lerp(
      2.6,
      4.56,
      T.MathUtils.smoothstep(height, 320, 520),
    );
    const header = width < 850 ? 104 : 116;
    for (let i = 0; i < zones.length; i++) {
      const label = labels[i];
      if (!label) continue;
      const { x, z, id } = zones[i];
      // Keep workstation sightlines clear through the lower panes. When
      // the lintel reaches the header, hold the pin at its safe edge
      // until the doorway itself leaves the frame.
      const gallery = id !== "core" && id !== "sky";
      projector
        .set(x, id === "core" ? coreAnchor : gallery ? lintelHeight : 3.2, z)
        .project(camera);
      const projectedX = Math.round((1 + projector.x) * width * 0.5);
      let anchor = Math.round((1 - projector.y) * height * 0.5);
      if (gallery && anchor < header && projector.z > 0 && projector.z < 1) {
        projector.set(x, 3.2, z).project(camera);
        anchor = Math.min(header, Math.round((1 - projector.y) * height * 0.5));
      }
      // The radar changes height when a touch interaction opens. Cache
      // its bounds on resize so moving the camera never forces layout.
      const halfWidth = id === "core" ? (width <= 850 ? 56 : 74) : 80;
      const center = Math.abs(projectedX - actorX) < 80 + height * 0.082;
      // Narrow phones can put the first marker partly behind the map,
      // especially with right shoulder framing. Slide it only while the
      // well itself is still in view, then ease back below the map.
      const edge = radarLeft - halfWidth;
      let left = projectedX;
      if (
        id === "core" &&
        center &&
        width <= 850 &&
        projectedX > edge &&
        projectedX <= radarLeft
      ) {
        const clearance =
          Math.min(anchor - height * lift * 0.067, aboveHead) - radarBottom;
        left = Math.round(
          T.MathUtils.lerp(
            edge,
            projectedX,
            T.MathUtils.smoothstep(clearance, 39, 80),
          ),
        );
      }
      const underRadar = left > edge;
      const top = center
        ? Math.min(
            anchor - (id === "core" ? height * lift * 0.067 : 0),
            aboveHead,
          )
        : underRadar
          ? Math.max(anchor, radarBottom + 42)
          : anchor;
      const hide =
        id === current ||
        projector.z > 1 ||
        projector.z < 0 ||
        left < 80 ||
        left > width - 80 ||
        top < header ||
        top > height * 0.74 ||
        (underRadar && (anchor < radarBottom - 38 || top < radarBottom + 39)) ||
        (guiding &&
          left < width * 0.04 + 300 &&
          top < (height <= 500 ? 150 : 204)) ||
        overlaps(left, top, false);
      if (label.hidden !== hide) label.hidden = hide;
      if (hide) continue;
      occupied[used++] = left;
      occupied[used++] = top;
      place(label, i, left, Math.round(top));
    }
    for (let i = 0; i < speech.length; i++) {
      const host = hosts[i];
      const label = speech[i];
      const distance = (x - host.x) ** 2 + (z - host.z) ** 2;
      let visible = !current && !guiding && distance < 9.5 ** 2;
      if (visible) {
        projector.set(host.x, 1.945, host.z).project(camera);
        const left = Math.round((1 + projector.x) * width * 0.5);
        const top = Math.round((1 - projector.y) * height * 0.5);
        visible =
          projector.z > 0 &&
          projector.z < 1 &&
          left >= 25 &&
          left <= width - 25 &&
          top > (width < 850 ? 110 : 143) &&
          top < height * 0.73 &&
          !(left > radarLeft - 26 && top < radarBottom + 50) &&
          !(Math.abs(left - actorX) < 55 && top > aboveHead - 5) &&
          !overlaps(left, top, true);
        if (visible) place(label, zones.length + i, left, top);
      }
      if (label.hidden === visible) label.hidden = !visible;
    }
  }
  return layout;
}
