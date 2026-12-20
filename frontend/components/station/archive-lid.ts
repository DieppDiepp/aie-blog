import * as T from "three";

export const tierHeight = 2.42;
export const rimOffset = 1.05;
export const lid = { radius: 4.45, height: 0.21, sides: 80 };
const roof = tierHeight + rimOffset + lid.height / 2;
// Inscribed disk of the rotating polygon, with clearance for roundoff.
const inside = lid.radius * Math.cos(Math.PI / lid.sides) - 0.005;
const split = tierHeight / 2;

// Only the perspective descent can hide a complete cylinder of parts.
// Return the eye radius when the entire cap is beyond the near plane.
function overheadRadius(lens: T.Camera, view: T.Frustum) {
  if (!(lens instanceof T.PerspectiveCamera)) return Infinity;
  const e = lens.matrixWorld.elements;
  if (e[13] <= roof) return Infinity;
  const near = view.planes[5],
    n = near.normal;
  if (near.constant + n.y * roof <= lid.radius * Math.hypot(n.x, n.z))
    return Infinity;
  return Math.hypot(e[12], e[14]);
}

function hidesShelves(radius: number, eyeY: number, extent: number) {
  if (radius >= inside) return false;
  // The drawer handles protrude past the lid. Bound the outermost ray
  // where it meets the roof, using the highest point of the lower tiers.
  const t = (eyeY - roof) / (eyeY - split);
  return radius + (extent - radius) * t < inside;
}

// Top tier first, both in the baked index streams and the instance arrays.
// Changing only the submitted ranges keeps buffers and draw batches intact.
export function shelfRanges(frame: T.Object3D[], rack: T.Group) {
  const rims: ((hidden: boolean) => void)[] = [];
  const drawers: typeof rims = [];
  for (const mesh of frame) {
    if (!(mesh instanceof T.Mesh)) continue;
    const g = mesh.geometry,
      index = g.index!,
      p = g.attributes.position;
    let top = 0;
    while (top < index.count && p.getY(index.getX(top)) > split) top += 3;
    rims.push((hidden) => {
      mesh.visible = !hidden || top > 0;
      g.setDrawRange(0, hidden ? top : index.count);
    });
  }
  for (const mesh of rack.children) {
    if (!(mesh instanceof T.InstancedMesh)) continue;
    const full = mesh.count;
    let top = 0;
    while (top < full && mesh.instanceMatrix.array[16 * top + 13] > split)
      top++;
    // Cache full bounds while assembling, before the top-only render.
    if (mesh.frustumCulled) mesh.computeBoundingSphere();
    drawers.push((hidden) => {
      mesh.visible = !hidden || top > 0;
      mesh.count = hidden ? top : full;
    });
  }
  let clippedRims = false,
    clippedDrawers = false;
  return (lens: T.Camera, view: T.Frustum) => {
    const radius = overheadRadius(lens, view);
    const y = lens.matrixWorld.elements[13];
    // Each set comes back as its own outer edge clears the lid.
    const hideRims = hidesShelves(radius, y, 4.51);
    const hideDrawers = hidesShelves(radius, y, 4.6);
    if (hideRims !== clippedRims) {
      for (const update of rims) update(hideRims);
      clippedRims = hideRims;
    }
    if (hideDrawers !== clippedDrawers) {
      for (const update of drawers) update(hideDrawers);
      clippedDrawers = hideDrawers;
    }
    // Both the eye and the lower plumbing lie within the disk in plan.
    return radius < inside;
  };
}
