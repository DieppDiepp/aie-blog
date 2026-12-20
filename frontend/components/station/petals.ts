import { deckRadius, elderRadius, lampRadius } from "./deck-bounds";
import * as T from "three";

// Each face shares its tree's direction of travel. The closed 120-second
// cycle lets the vertex shader do all the drifting, even on long visits.
export function fallenPetals(scene: T.Scene) {
  const positions: number[] = [];
  const folds: number[] = [];
  const flights: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tint = new T.Color();
  let state = 471;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }

  const trees: { box: T.Box3; first: number; end: number }[] = [];
  // Allow for 1.81 m of sideways sway, 14 cm of lift and a folded
  // tip reaching less than 20 cm in any direction.
  const tip = new T.Vector3(),
    margin = new T.Vector3(2.02, 0.35, 2.02);
  for (let tree = 0; tree < 24; tree++) {
    const first = indices.length,
      box = new T.Box3();
    const flowers = tree % 3 === 1;
    const angle = (tree * Math.PI) / 12;
    const dx = Math.sin(angle),
      dz = Math.cos(angle);
    const elder = tree === 12;
    const count = elder ? 32 : flowers ? 6 : 3;
    const start = random();
    for (let j = 0; j < count; j++) {
      const lateral = (random() - 0.5) * (elder ? 10.5 : 3.4);
      const r = (elder ? elderRadius - 1.65 : lampRadius) + random() * 1.8;
      const x = r * dx + lateral * dz;
      const z = r * dz - lateral * dx;
      const height = elder ? 7.2 + random() * 2.6 : 3.8 + random() * 1.6;
      const offset = start + (j + random() * 0.52) / count;
      const loops = 13 + Math.floor(random() * 9);
      const drift = 3 + random() * 6.5 + (tree === 0 || tree === 1 ? 4 : 0);
      // Radial drift grows monotonically between these endpoints.
      const fall = drift / Math.hypot(x, z);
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
        folds.push(u * width, v * length, h * width);
        flights.push(offset, loops, drift, spin);
        colors.push(tint.r * light, tint.g * light, tint.b * light);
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

  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("fold", new T.Float32BufferAttribute(folds, 3));
  geometry.setAttribute("flight", new T.Float32BufferAttribute(flights, 4));
  geometry.setAttribute("tint", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.boundingSphere = new T.Sphere(
    new T.Vector3(0, 4.5, 0),
    deckRadius + 1,
  );
  const clock = { value: 0 };
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { cycle: clock },
    vertexShader: `
      uniform float cycle;
      attribute vec3 fold;
      attribute vec4 flight;
      attribute vec3 tint;
      varying vec3 light;
      void main() {
        float age = fract(flight.x + cycle * flight.y);
        float phase = flight.w + age * 16.0;
        float sway = sin(phase);
        vec2 radial = normalize(position.xz);
        vec2 across = vec2(radial.y, -radial.x);
        vec3 p = position;
        p.xz -= radial * flight.z * age * (0.65 + 0.35 * age);
        p.xz += across * (0.56 * sway + age * 1.25);
        p.y = 0.045 + (1.0 - age) * p.y + sin(age * 3.14159) * 0.14 * cos(phase);
        // Bank into the wind, then turn edge-on and roll over.
        float a = flight.w + age * 8.0 + 0.47 * sway;
        float b = 1.04 + 0.9 * cos(phase) + age * 3.3;
        vec3 spine = vec3(cos(a), 0.0, sin(a));
        vec3 wing = vec3(-spine.z * cos(b), sin(b), spine.x * cos(b));
        vec3 normal = cross(spine, wing);
        float size = smoothstep(0.0, 0.08, age) * smoothstep(0.0, 0.12, 1.0 - age);
        size *= smoothstep(0.65, 2.8, distance(p, cameraPosition));
        p += size * (spine * fold.y + wing * fold.x + normal * fold.z);
        light = tint * (0.69 + 0.46 * abs(dot(normal, vec3(-0.53, 0.8, -0.28))));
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
      end = 0;
    for (const tree of trees) {
      if (!lens.intersectsBox(tree.box)) continue;
      if (first < 0) first = tree.first;
      end = tree.end;
    }
    inView = first >= 0;
    mesh.visible = enabled && inView;
    if (inView) geometry.setDrawRange(first, end - first);
  }
  return Object.assign(advance, { clip });
}
