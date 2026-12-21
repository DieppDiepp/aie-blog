import { terrainHeight } from "./terrain";
import * as T from "three";
import { perimeter } from "./deck-bounds";
import type { Pose, Position, Walker } from "./movement";

// Route coordinates and the live marker share a local drawing scale.
// Fit the walkable edge inside the 44 px compass, preserving the bezel.
export const radarUnit = 2;
export const radarScale = 42 / (perimeter * radarUnit);

// The arrow points along the next clear leg, not through the building
// between the player and the destination. CSS rotates clockwise from up.
export function routeBearing(pose: Pose, next: Position) {
  const a = pose.yaw + Math.atan2(next.x - pose.x, pose.z - next.z);
  return ((Math.round((a * 180) / Math.PI) % 360) + 360) % 360;
}

// Measure the trail in displayed pixels after the SVG group's scale.
// Its moving end sits under the live arrow. Leave turns and the arrow
// itself exact, but avoid repainting the chart for subpixel advances.
const trailStep = 0.4 / (radarUnit * radarScale);
export function radarTrail() {
  let route: readonly Position[] | undefined,
    legs = 0;
  let x = 0,
    z = 0,
    suffix = "";
  let previous: SVGPolylineElement | undefined;
  return (line: SVGPolylineElement, walker: Walker) => {
    const points = walker.waypoints;
    if (!points.length) {
      if (route) line.removeAttribute("points");
      route = undefined;
      previous = undefined;
      return;
    }
    if (points !== route || legs !== points.length || previous !== line) {
      previous = line;
      route = points;
      legs = points.length;
      suffix = "";
      for (const pt of points)
        suffix += " " + (50 + pt.x * radarUnit) + "," + (50 + pt.z * radarUnit);
    } else if (
      (x - walker.pose.x) ** 2 + (z - walker.pose.z) ** 2 <
      trailStep ** 2
    )
      return;
    x = walker.pose.x;
    z = walker.pose.z;
    line.setAttribute(
      "points",
      50 + x * radarUnit + "," + (50 + z * radarUnit) + suffix,
    );
  };
}

// Draw a single set of inlaid chevrons for the remaining route. Place them
// from the destination back so they stay fixed on the floor as we advance.
export function guide(scene: T.Object3D) {
  const geometry = new T.BufferGeometry();
  const positions: number[] = [],
    colors: number[] = [];
  function chevron(size: number, height: number, hex: number) {
    const color = new T.Color(hex);
    for (const side of [-1, 1]) {
      for (const [x, z] of [
        [0, 0.21],
        [0.25, -0.05],
        [0.25, -0.22],
        [0, 0.21],
        [0.25, -0.22],
        [0, 0.02],
      ]) {
        positions.push(side * x * size, height, z * size);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  chevron(1.32, 0, 0x273a42);
  chevron(1, 0.006, 0xffbc4e);
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const marks = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true }),
    64,
  );
  marks.count = 0;
  marks.visible = false;
  marks.frustumCulled = false;
  marks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(marks);
  const transform = new T.Matrix4();
  const matrix = marks.instanceMatrix;
  // Walker replaces the route on a new trip and shifts the first point
  // on a turn. The legs between later waypoints remain fixed in the world.
  let route: readonly Position[] | undefined;
  let legs = 0,
    fixed = 0,
    carry = 0,
    spacing = 1.08;
  return (walker: Walker) => {
    const points = walker.waypoints;
    marks.visible = !!points.length;
    if (!marks.visible) {
      route = undefined;
      return;
    }
    // Space long cross-island routes once, keeping the first chevron
    // near the player even if the destination is 180 metres away.
    if (route !== points) {
      let d = 0,
        previous = walker.pose as Position;
      for (const p of points) {
        d += Math.hypot(p.x - previous.x, p.z - previous.z);
        previous = p;
      }
      spacing = Math.max(1.08, d / (matrix.count - 1));
    }
    const reuse = route === points && legs === points.length;
    route = points;
    legs = points.length;
    // A long route may fill the buffer before we reach the first leg.
    if (!reuse) fixed = matrix.count;
    let offset = reuse ? carry : 0.72,
      count = reuse ? fixed : 0,
      first = matrix.count,
      end = 0;
    for (let i = reuse ? 0 : legs - 1; i >= 0 && count < matrix.count; i--) {
      if (i === 0) {
        fixed = count;
        carry = offset;
      }
      const a = points[i],
        b = i ? points[i - 1] : walker.pose;
      const dx = a.x - b.x,
        dz = a.z - b.z,
        length = Math.hypot(dx, dz);
      if (length < 0.0001) continue;
      transform.makeRotationY(Math.atan2(dx, dz));
      while (offset < length && count < matrix.count) {
        if (i || length - offset > 0.54) {
          const x = a.x - (dx * offset) / length;
          const z = a.z - (dz * offset) / length;
          const k = count * 16;
          // Along a straight leg the next arrow normally just disappears
          // behind the boots. Compare only the four varying components.
          if (
            count >= marks.count ||
            matrix.array[k] !== Math.fround(transform.elements[0]) ||
            matrix.array[k + 2] !== Math.fround(transform.elements[2]) ||
            matrix.array[k + 12] !== Math.fround(x) ||
            matrix.array[k + 14] !== Math.fround(z)
          ) {
            const y = terrainHeight(x, z);
            const slopeX =
              2 * (terrainHeight(x + 0.25, z) - terrainHeight(x - 0.25, z));
            const slopeZ =
              2 * (terrainHeight(x, z + 0.25) - terrainHeight(x, z - 0.25));
            const m = transform.elements;
            m[1] = m[0] * slopeX + m[2] * slopeZ;
            m[9] = m[8] * slopeX + m[10] * slopeZ;
            transform.setPosition(x, y + (y ? -0.015 : -0.051), z);
            first = Math.min(first, count);
            end = count + 1;
            marks.setMatrixAt(count, transform);
          }
          count++;
        }
        offset += spacing;
      }
      offset -= length;
    }
    marks.count = count;
    // A hidden view might not have consumed the previous upload yet.
    // Preserve the pending prefix, clipping only arrows no longer drawn.
    const changed = end > first;
    const pending = matrix.updateRanges[0];
    if (!changed && (!pending || pending.start + pending.count <= count * 16))
      return;
    if (pending) {
      first = Math.min(first, pending.start / 16);
      end = Math.min(
        count,
        Math.max(end, (pending.start + pending.count) / 16),
      );
      matrix.clearUpdateRanges();
    }
    if (end > first) {
      matrix.addUpdateRange(first * 16, (end - first) * 16);
      if (changed) matrix.needsUpdate = true;
    }
  };
}
