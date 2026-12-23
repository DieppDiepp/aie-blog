import * as T from "three";
import { deckY } from "./deck-bounds";
import type { Position } from "./movement";

// Paint soft bands once at the angular resolution of the rippled image.
// Resolving all the limb distances in the floor shader instead made the
// cost scale with the area of water on screen, even on a distant bank.
const size = 48;
function silhouette(points: Float32Array) {
  const pixels = new Uint8Array(size * size * 4);
  const map = new T.DataTexture(pixels, size, size);
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  const frame = new T.Vector4();
  const ink = new Float32Array(points.length);
  let scale = 1;
  // Premultiplied linear light prevents a dark outline where the
  // magnification filter straddles an empty cell and a silver lock.
  function stroke(
    a: number,
    b: number,
    width: number,
    tip: number,
    color: number,
    end = color,
  ) {
    const x = ink[2 * a],
      y = ink[2 * a + 1],
      u = ink[2 * b],
      v = ink[2 * b + 1];
    const dx = u - x,
      dy = v - y;
    const inv = 1 / Math.max(0.0001, dx * dx + dy * dy);
    const pad = Math.max(width, tip) * scale + 1;
    // Leave a fully transparent border for clamp-to-edge sampling.
    const x0 = Math.max(1, Math.ceil(Math.min(x, u) - pad));
    const y0 = Math.max(1, Math.ceil(Math.min(y, v) - pad));
    const x1 = Math.min(size - 2, Math.floor(Math.max(x, u) + pad));
    const y1 = Math.min(size - 2, Math.floor(Math.max(y, v) + pad));
    const r = color >> 16,
      g = (color >> 8) & 255,
      blue = color & 255;
    const dr = (end >> 16) - r,
      dg = ((end >> 8) & 255) - g,
      db = (end & 255) - blue;
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const t = Math.max(0, Math.min(1, ((i - x) * dx + (j - y) * dy) * inv));
        const d2 = (i - x - dx * t) ** 2 + (j - y - dy * t) ** 2;
        const radius = (width + (tip - width) * t) * scale;
        const alpha = Math.min(1, radius + 0.5 - Math.sqrt(d2));
        if (alpha <= 0) continue;
        const index = (j * size + i) * 4;
        const keep = 1 - alpha;
        pixels[index] = keep * pixels[index] + alpha * (r + dr * t);
        pixels[index + 1] = keep * pixels[index + 1] + alpha * (g + dg * t);
        pixels[index + 2] = keep * pixels[index + 2] + alpha * (blue + db * t);
        pixels[index + 3] = keep * pixels[index + 3] + alpha * 255;
      }
  }
  function paint() {
    scale = size * frame.w;
    // A paused pose or a subpixel change needs no GPU upload.
    let changed = false;
    for (let i = 0; i < points.length; i += 2) {
      const x = (points[i] - frame.x) * scale + (size - 1) / 2;
      const y = (points[i + 1] - frame.y) * scale + (size - 1) / 2;
      if (Math.abs(x - ink[i]) > 0.07 || Math.abs(y - ink[i + 1]) > 0.07) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    for (let i = 0; i < points.length; i += 2) {
      ink[i] = (points[i] - frame.x) * scale + (size - 1) / 2;
      ink[i + 1] = (points[i + 1] - frame.y) * scale + (size - 1) / 2;
    }
    pixels.fill(0);
    // Indices follow visitorShadow: waist, collar, head, two sets of
    // shoulder/elbow/wrist/knee/heel/toe, guide and four cloth samples.
    for (let i = 3; i <= 9; i += 6) {
      stroke(0, i + 3, 0.091, 0.058, 0xe3ab93);
      stroke(i + 3, i + 4, 0.054, 0.032, 0xe3ab93, 0xe8d3c8);
      stroke(i + 4, i + 5, 0.034, 0.044, 0xe8d3c8);
      stroke(i, i + 1, 0.078, 0.046, 0xaebcfc, 0x817249);
      stroke(i + 1, i + 2, 0.046, 0.036, 0x868edd, 0x0f2052);
    }
    stroke(0, 1, 0.141, 0.16, 0x070b27, 0x030921);
    for (let i = 16; i <= 17; i++) {
      stroke(0, i + 2, 0.114, 0.062, 0x272e66, 0x7d92de);
      stroke(i + 2, i + 2, 0.072, 0.072, 0x101747);
      stroke(2, i, 0.094, 0.048, 0xb0ccfc, 0x3268f6);
    }
    stroke(1, 2, 0.083, 0.187, 0x8fadec, 0xd4e2ff);
    if (ink[6] > ink[18]) stroke(1, 1, 0.089, 0.089, 0x050b37);
    stroke(15, 15, 0.149, 0.149, 0xf96214);
    stroke(15, 15, 0.105, 0.105, 0x02283a);
    map.needsUpdate = true;
  }
  return { map, frame, paint };
}

// Reflect the actual pose already sampled for sunlight, in metres on a
// camera-facing plane at hip depth. Photos can move the lens or hide
// the subject without advancing the animation clock.
export function springMirror(centres: readonly Position[]) {
  const pose = new Float32Array(20 * 3);
  const points = new Float32Array(20 * 2);
  const { map, frame, paint } = silhouette(points);
  const weight = new T.Uniform(0);
  const uniforms = {
    springImage: { value: map },
    springFrame: { value: frame },
    springWeight: weight,
  };
  let strength = 0;
  function reset() {
    strength = 0;
    weight.value = 0;
  }
  function capture({ x, z }: Position) {
    reset();
    for (let i = 0; i < centres.length; i++) {
      const centre = centres[i];
      const d2 = (centre.x - x) ** 2 + (centre.z - z) ** 2;
      if (d2 >= 121) continue;
      strength = 1 - T.MathUtils.smoothstep(d2, 81, 121);
      return pose;
    }
  }

  const point = new T.Vector3();
  function sight(camera: T.Camera, visible: boolean) {
    weight.value = 0;
    if (!visible || !strength || camera.matrixWorld.elements[13] <= deckY)
      return;
    const view = camera.matrixWorldInverse;
    let depth = 0,
      left = Infinity,
      right = -Infinity,
      bottom = Infinity,
      top = -Infinity;
    for (let i = 0; i < 20; i++) {
      point.fromArray(pose, i * 3);
      point.y = 2 * deckY - point.y;
      point.applyMatrix4(view);
      if (i === 0) {
        depth = -point.z;
        if (depth < 1.4 || depth > 19) return;
      }
      if (point.z > -0.25) return;
      const scale = -depth / point.z;
      const x = point.x * scale,
        y = point.y * scale;
      points[i * 2] = x;
      points[i * 2 + 1] = y;
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
    }
    frame.set(
      (left + right) / 2,
      (bottom + top) / 2,
      depth,
      1 / (Math.max(right - left, top - bottom) + 0.6),
    );
    paint();
    weight.value =
      strength *
      T.MathUtils.smoothstep(depth, 1.4, 2.6) *
      (1 - T.MathUtils.smoothstep(depth, 12, 19));
  }
  return { uniforms, capture, sight, reset, dispose: () => map.dispose() };
}

export const reflectedVisitor = /* glsl */ `
  uniform sampler2D springImage;
  uniform vec4 springFrame;
  uniform float springWeight;
  vec3 mirrorVisitor(vec3 surface,vec2 p,vec3 eye,vec2 tilt,float spread,float grazing,float day){
    if(springWeight<=0. || spread>=.082)return surface;
    vec3 v=(viewMatrix*vec4(p.x,${deckY},p.y,1.)).xyz;
    vec2 slope=v.xy/max(.1,-v.z);
    vec2 q=slope*springFrame.z-springFrame.xy;
    // A short ray from a planted toe barely moves. Longer paths from
    // the ribbons break up in the ripples left by the same boot.
    vec3 bend=mat3(viewMatrix)*vec3(eye.y*tilt.x,-dot(eye.xz,tilt),eye.y*tilt.y);
    float travel=springFrame.z+v.z;
    q+=(bend.xy+slope*bend.z)*clamp(2.12*travel,.28,4.1);
    vec2 uv=q*springFrame.w+.5;
    vec4 wash=textureLod(springImage,uv,0.);
    float weight=springWeight*(1.-smoothstep(.028,.082,spread));
    weight*=1.-.35*smoothstep(.75,2.6,travel);
    return surface+(wash.rgb*(.072+.75*day)-surface*wash.a)*weight*(.10+.48*grazing);
  }
`;
