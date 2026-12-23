import { deckRadius, elderRadius, lampRadius } from "./deck-bounds";
import { planters } from "./ship-layout";
import * as T from "three";

// Each face shares its tree's direction of travel. The closed 120-second
// cycle lets the vertex shader do all the drifting, even on long visits.
export function fallenPetals(
  scene: T.Scene,
  crosswind = new T.Uniform(new T.Vector2()),
) {
  const positions: number[] = [];
  const folds: number[] = [];
  const flights: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tint = new T.Color();
  // Square-root encoding preserves the dim blue tones and the lit ridge at 1.2.
  const shade = (c: number) => Math.round(255 * Math.sqrt(c / 1.2));
  let state = 471;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }

  const trees: { box: T.Box3; first: number; end: number }[] = [];
  // Allow for 1.81 m of sideways sway, 14 cm of lift and a folded
  // tip reaching less than 20 cm in any direction.
  const tip = new T.Vector3(),
    margin = new T.Vector3();
  function scatter(tree: number, bed?: (typeof planters)[number]) {
    const first = indices.length,
      box = new T.Box3();
    margin.set(0, 0.35, 0);
    const flowers = !!bed || tree % 3 === 1;
    const angle = (tree * Math.PI) / 12;
    const dx = Math.sin(angle),
      dz = Math.cos(angle);
    const elder = !bed && tree === 12;
    const count = bed ? 8 : elder ? 28 : flowers ? 4 : 2;
    const start = random();
    for (let j = 0; j < count; j++) {
      const lateral = (random() - 0.5) * (elder ? 10.5 : 3.4);
      const r = bed
        ? bed.x + (random() - 0.5) * 1.6
        : (elder ? elderRadius - 1.65 : lampRadius) + random() * 1.8;
      const x = bed ? r : r * dx + lateral * dz;
      const z = bed ? bed.z + lateral : r * dz - lateral * dx;
      const height = bed
        ? 4.38 - 0.5 * Math.abs(lateral) + random() * 0.28
        : elder
          ? 7.2 + random() * 2.6
          : 3.8 + random() * 1.6;
      const offset = start + (j + random() * 0.52) / count;
      const loops = 13 + Math.floor(random() * 9);
      const drift = bed
        ? 3.12 + random() * 0.94
        : 3 + random() * 6.5 + (tree < 2 ? 4 : 0);
      // Radial drift grows monotonically between these endpoints.
      const radius = Math.hypot(x, z);
      const fall = drift / radius;
      // Project the sideways swing onto each axis. Add 25 cm for
      // crosswind and 20 cm for the tip. Narrow views of the well can
      // now skip the two trees, including their downwind trajectories.
      margin.x = Math.max(margin.x, 0.45 + (1.81 * Math.abs(z)) / radius);
      margin.z = Math.max(margin.z, 0.45 + (1.81 * Math.abs(x)) / radius);
      box.expandByPoint(tip.set(x, height, z));
      box.expandByPoint(tip.set(x * (1 - fall), 0, z * (1 - fall)));
      const spin = random() * Math.PI * 2;
      const length = elder ? 0.14 + random() * 0.12 : 0.062 + random() * 0.064;
      const width = length * (flowers ? 0.34 : 0.21);
      tint.setHex(
        flowers
          ? [0xf04a16, 0xff7523, 0xd7370d][j % 3]
          : [0xe99426, 0xf8b63e, 0xc96819][j % 3],
      );
      // A raised midrib, a narrow base and an asymmetric tip. Petals
      // open out at the end, while the ochre leaves taper to a point.
      const base = positions.length / 3;
      function point(u: number, v: number, h: number, light: number) {
        positions.push(x, height, z);
        // 10 micrometre folds. Keep whole loop counts to close the cycle.
        folds.push(
          Math.round(u * width * 1e5),
          Math.round(v * length * 1e5),
          Math.round(h * width * 1e5),
        );
        flights.push(
          Math.round((offset % 1) * 65535),
          loops,
          Math.round(drift * 4096),
          Math.round(spin * 1e4),
        );
        colors.push(
          shade(tint.r * light),
          shade(tint.g * light),
          shade(tint.b * light),
        );
      }
      point(0, 0, 0.26, 1.2);
      point(0, -0.54, 0.12, 0.55);
      point(-0.81, -0.12, 0, 0.78);
      point(flowers ? -1 : -0.72, 0.27, 0.16, 0.94);
      point(0.15, 0.5, 0.33, 1.18);
      point(flowers ? 0.95 : 0.61, 0.33, 0.04, 0.92);
      point(1, -0.07, -0.11, 0.63);
      for (let k = 1; k <= 6; k++)
        indices.push(base, base + k, base + (k % 6) + 1);
    }
    box.expandByVector(margin);
    trees.push({ box, first, end: indices.length });
  }

  // From the entrance the east and west beds sit about 40 degrees
  // either side of the elder. Store them alongside those sectors so
  // the single draw need not include the back half of the outer ring.
  for (let tree = 0; tree < 24; tree++) {
    if (tree === 10) scatter(tree, planters[1]);
    if (tree === 15) scatter(tree, planters[0]);
    scatter(tree);
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("fold", new T.Int16BufferAttribute(folds, 3));
  geometry.setAttribute("flight", new T.Uint16BufferAttribute(flights, 4));
  geometry.setAttribute("tint", new T.Uint8BufferAttribute(colors, 3, true));
  // Duplicate the small index strip only. A draw spanning tree 23 and tree
  // zero can now skip the invisible middle without rewriting a GPU buffer.
  const cycleSize = indices.length,
    ring = new Uint16Array(2 * cycleSize);
  ring.set(indices);
  ring.set(indices, cycleSize);
  geometry.setIndex(new T.BufferAttribute(ring, 1));
  geometry.setDrawRange(0, cycleSize);
  geometry.boundingSphere = new T.Sphere(
    new T.Vector3(0, 4.5, 0),
    deckRadius + 1,
  );
  const clock = { value: 0 };
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { cycle: clock, crosswind },
    vertexShader: `
      uniform float cycle;
      uniform vec2 crosswind;
      attribute vec3 fold;
      attribute vec4 flight;
      attribute vec3 tint;
      varying vec3 light;
      void main() {
        vec4 trip=flight*vec4(1./65535.,1.,1./4096.,.0001);
        float age = fract(trip.x + cycle * trip.y);
        float phase = trip.w + age * 16.0;
        float sway = sin(phase);
        vec2 radial = normalize(position.xz);
        vec2 across = vec2(radial.y, -radial.x);
        vec3 p = position;
        p.xz -= radial * trip.z * age * (0.65 + 0.35 * age);
        // Strongest mid-flight. Total sideways travel stays inside 1.81 m.
        p.xz += across * (0.56 * sway + age * 1.25) + crosswind*age*(1.-age);
        p.y = 0.045 + (1.0 - age) * p.y + sin(age * 3.14159) * 0.14 * cos(phase);
        // Bank into the wind, then turn edge-on and roll over.
        float a = trip.w + age * 8.0 + 0.47 * sway;
        float b = 1.04 + 0.9 * cos(phase) + age * 3.3 + .4*dot(crosswind,across);
        vec3 spine = vec3(cos(a), 0.0, sin(a));
        vec3 wing = vec3(-spine.z * cos(b), sin(b), spine.x * cos(b));
        vec3 normal = cross(spine, wing);
        float size = smoothstep(0.0, 0.08, age) * smoothstep(0.0, 0.12, 1.0 - age);
        size *= smoothstep(0.65, 2.8, distance(p, cameraPosition));
        p += size * .00001 * (spine * fold.y + wing * fold.x + normal * fold.z);
        light = 1.2 * tint * tint * (0.69 + 0.46 * abs(dot(normal, vec3(-0.53, 0.8, -0.28))));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 light;
      void main() {
        gl_FragColor = vec4(light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Plaza petals";
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  let enabled = true,
    inView = true;
  function advance(dt: number, reduce: boolean) {
    enabled = !reduce;
    mesh.visible = enabled && inView;
    if (enabled) clock.value = (clock.value + dt / 120) % 1;
  }
  function clip(lens: T.Frustum) {
    // Retain one contiguous draw, even when the lens crosses the seam.
    let first = -1,
      end = 0,
      gap = 0,
      wrap = 0;
    for (const tree of trees) {
      if (!lens.intersectsBox(tree.box)) continue;
      if (first < 0) first = tree.first;
      else if (tree.first - end > gap) {
        gap = tree.first - end;
        wrap = tree.first;
      }
      end = tree.end;
    }
    inView = first >= 0;
    mesh.visible = enabled && inView;
    if (!inView) return;
    // Drop the largest invisible arc, measured in indices since the elder
    // has more leaves than its neighbours.
    if (gap > first + cycleSize - end)
      geometry.setDrawRange(wrap, cycleSize - gap);
    else geometry.setDrawRange(first, end - first);
  }
  return Object.assign(advance, { clip });
}
