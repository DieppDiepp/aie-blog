import * as T from "three";
import { bake, box, drum, group, radial, lit } from "./parts";

const radius = 0.019;
// Unrolled paper remains flat. Wrap the moving edge around the shaft at
// constant arc length. Hide inner windings inside the first revolution.
export function windSheet(geo: T.PlaneGeometry, t: number, stretch: number) {
  const { width, height, widthSegments: n } = geo.parameters;
  const { position, uv } = geo.attributes;
  const tangent = width * (0.5 - t);
  for (let i = 0; i <= n; i++) {
    const x = width * (i / n - 0.5);
    const phase = Math.min(
      1.84 * Math.PI,
      Math.max(0, ((x - tangent) * stretch) / radius),
    );
    const u = phase ? tangent + (radius * Math.sin(phase)) / stretch : x;
    const z = phase ? radius * (1 - Math.cos(phase)) : 0;
    // The board extends horizontally, but the title has a fixed physical
    // type size. Feed that print into the shaft at the original pitch.
    uv.setX(i, (i / n) * stretch);
    uv.setX(i + n + 1, (i / n) * stretch);
    position.setXYZ(i, u, height / 2, z);
    position.setXYZ(n + 1 + i, u, -height / 2, z);
  }
  position.needsUpdate = uv.needsUpdate = true;
}
export function sheetRoller(
  p: T.Group,
  sheet: T.Mesh,
  m: Record<"gold" | "blue" | "red" | "ivory", T.Material>,
) {
  const geo = sheet.geometry as T.PlaneGeometry;
  const mount = group(p),
    roller = group(mount),
    light = lit(0xffcf74);
  (geo.attributes.position as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
  sheet.frustumCulled = false;
  drum(roller, m.blue, 0, 0, 0, 0.0175, 0.765, 24);
  radial(roller, 6, (g) => box(g, m.gold, 0, 0, 0.017, 0.003, 0.72, 0.002));
  for (const side of [-1, 1]) {
    drum(roller, m.gold, 0, 0.375 * side, 0, 0.024, 0.049, 16);
    drum(roller, m.blue, 0, 0.375 * side, 0, 0.025, 0.023, 16);
    drum(roller, light, 0, 0.375 * side, 0, 0.0255, 0.005, 16);
    drum(roller, m.gold, 0, 0.404 * side, 0, 0.012, 0.013, 12);
  }
  bake(roller, "compact");
  const cursor = group(mount);
  drum(cursor, m.gold, 0, 0, 0, 0.024, 0.056, 16);
  drum(cursor, m.red, 0, 0, 0, 0.025, 0.044, 16);
  box(cursor, m.red, 0.022, 0, 0, 0.046, 0.023, 0.017);
  box(cursor, light, 0.04, 0, 0, 0.016, 0.016, 0.018).rotation.z = Math.PI / 4;
  bake(cursor, "compact");
  mount.visible = false;
  let last = 0,
    previousScale = 1;
  return (amount: number, scale: number, progress: number) => {
    mount.visible = amount > 0;
    if (!amount && !last && previousScale === 1) return;
    const pull = T.MathUtils.smoothstep(amount, 0.04, 0.96);
    if (last !== pull || previousScale !== scale) windSheet(geo, pull, scale);
    previousScale = scale;
    last = pull;
    const rise = T.MathUtils.smoothstep(amount, 0, 0.09);
    mount.scale.set(rise * Math.min(1.04, 1 / scale), 1, rise);
    mount.position.set(
      sheet.position.x +
        geo.parameters.width * (0.5 - pull) -
        (0.009 * pull ** 18) / scale,
      0,
      sheet.position.z + radius,
    );
    roller.rotation.y = (-pull * geo.parameters.width) / radius;
    cursor.position.y = 0.313 * (1 - 2 * progress);
  };
}
