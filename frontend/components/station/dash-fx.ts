import { terrainHeight } from "./terrain";
import * as T from "three";
import type { Walker } from "./movement";

// Three ribbons per side, in one buffer. Keep both the streak and its edges
// inside the actual path swept by the walker, including glancing wall slides.
const lanes = [
  // Height, lateral offset, half width, lifetime, colour, opacity.
  [0.075, 0.245, 0.068, 0.17, 0xff812b, 0.88],
  [0.46, 0.312, 0.033, 0.13, 0x90f6ff, 0.81],
  [0.91, 0.274, 0.046, 0.105, 0xffb13a, 0.93],
] as const;
const capacity = 64;
const lifetime = lanes[0][3];

export function dashEffects(scene: T.Object3D) {
  const levels = lanes.length * 2;
  const vertices = capacity * levels * 2;
  const positions = new T.BufferAttribute(new Float32Array(vertices * 3), 3);
  const colors = new T.BufferAttribute(new Float32Array(vertices * 4), 4);
  const indices = new Uint16Array((capacity - 1) * levels * 6);
  const palette = lanes.map((lane) => new T.Color(lane[4]));
  const stride = 2 * levels;
  for (let j = 0; j < indices.length / 6; j++) {
    const a = 2 * j,
      b = a + stride;
    indices.set([a, b, a + 1, b, b + 1, a + 1], 6 * j);
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  geometry.setAttribute("position", positions.setUsage(T.DynamicDrawUsage));
  geometry.setAttribute("color", colors.setUsage(T.DynamicDrawUsage));
  const trail = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  );
  trail.name = "Dash ribbons";
  // The vertices are in world space and the path changes every frame.
  trail.frustumCulled = false;
  trail.visible = false;
  scene.add(trail);

  const x = new Float32Array(capacity),
    z = new Float32Array(capacity),
    y = new Float32Array(capacity);
  const time = new Float64Array(capacity);
  let head = 0,
    count = 0,
    clock = 0;
  let px = 0,
    pz = 0,
    py = 0,
    previous: Walker["pose"] | undefined;
  let bursting = false;

  function push(a: number, b: number, height: number, t: number) {
    head = (head + capacity - 1) % capacity;
    x[head] = a;
    z[head] = b;
    y[head] = height;
    time[head] = t;
    count = Math.min(capacity, count + 1);
  }

  function draw() {
    // Keep one sample beyond the tail to taper to a point.
    while (count > 1 && clock - time[(head + count - 2) % capacity] >= lifetime)
      count--;
    trail.visible = count >= 2;
    if (!trail.visible) {
      count = 0;
      return;
    }
    for (let i = 0; i < count; i++) {
      const j = (head + i) % capacity;
      const front = (head + Math.max(0, i - 1)) % capacity;
      const back = (head + Math.min(count - 1, i + 1)) % capacity;
      const dx = x[front] - x[back],
        dz = z[front] - z[back];
      const norm = 1 / Math.max(0.0001, Math.hypot(dx, dz));
      for (let k = 0; k < levels; k++) {
        const lane = k >> 1,
          side = k % 2 ? 1 : -1;
        const spec = lanes[lane],
          color = palette[lane];
        const age = Math.min(1, (clock - time[j]) / spec[3]);
        const fade = 1 - age;
        const offset = side * (spec[1] + age * (0.22 + lane * 0.05));
        const cx = x[j] - dz * norm * offset;
        const cz = z[j] + dx * norm * offset;
        const cy = y[j] + spec[0] + age * age * (lane ? 0.24 : 0.04);
        const width = spec[2] * fade;
        // Roll the upper trails toward the camera-facing edge so they
        // retain a readable silhouette in both side and rear views.
        const across = width * (lane ? 0.68 : 1);
        const sx = -dz * norm * across,
          sz = dx * norm * across;
        const sy = lane ? width * side : 0;
        const v = i * stride + k * 2;
        positions.setXYZ(v, cx - sx, cy - sy, cz - sz);
        positions.setXYZ(v + 1, cx + sx, cy + sy, cz + sz);
        const opacity = fade * spec[5];
        colors.setXYZW(v, color.r, color.g, color.b, opacity);
        colors.setXYZW(v + 1, color.r, color.g, color.b, opacity);
      }
    }
    geometry.setDrawRange(0, (count - 1) * levels * 6);
    positions.needsUpdate = colors.needsUpdate = true;
  }

  return (walker: Walker, dt: number, reduced: boolean) => {
    const pose = walker.pose;
    const dx = pose.x - px,
      dz = pose.z - pz;
    const travel = Math.hypot(dx, dz);
    const height = walker.altitude + terrainHeight(pose.x, pose.z);
    clock += dt;
    // stop() clears cooldown. arrive() also replaces the pose object.
    if (
      reduced ||
      previous !== pose ||
      walker.cooldown <= 0 ||
      travel > 28 * dt + 0.005 ||
      dt > lifetime
    ) {
      count = 0;
      trail.visible = false;
    } else if (dt > 0) {
      if ((walker.dashing || bursting) && travel > 0.001) {
        if (!count) push(px, pz, py, clock - dt);
        // Interpolate the measured segment on slow displays.
        const steps = Math.ceil(dt * 100);
        for (let i = 1; i <= steps; i++) {
          const u = i / steps;
          push(
            px + dx * u,
            pz + dz * u,
            py + (height - py) * u,
            clock - dt * (1 - u),
          );
        }
      }
      if (count) draw();
    }
    previous = pose;
    py = height;
    px = pose.x;
    pz = pose.z;
    bursting = walker.dashing && !reduced;
  };
}
