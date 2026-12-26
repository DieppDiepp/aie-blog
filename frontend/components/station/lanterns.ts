import { deckRadius, lampRadius } from "./deck-bounds";
import { bridges } from "./archipelago";
import { lookoutBanks, lookoutLights } from "./lookout-border";
import { gripOffset, lanternY, postInset, spans, stageLights } from "./rail-contact";
import * as T from "three";
import { entranceYaw } from "./atlas";
import { wellRail } from "./well-rail";
import { zones, pavilionScale } from "./zones";

// Raised lamps use billboards in front of the glass. Flush well lights
// lie in the plane of each lens so the streak foreshortens with the bar.
// Both keep depth testing against visitors, the railing and the engine.
const vertexShader = /* glsl */ `
  uniform float drift;
  attribute vec4 fixture;
  attribute vec4 radiance;
  varying vec2 local;
  varying vec3 tint;
  void main() {
    vec3 center = fixture.xyz;
    // Opposite ports share a quad. At most one faces the camera, and
    // both are dark across the tangent or anywhere inside the shaft.
    if (radiance.w == 0.) {
      vec2 normalXZ = center.xz / ${wellRail.lamp};
      float side = dot(cameraPosition.xz, normalXZ);
      float front = abs(side) - ${wellRail.lamp};
      if (front <= .003) {
        gl_Position = vec4(2., 2., 2., 1.);
        return;
      }
      normalXZ *= sign(side);
      center.xz = normalXZ * ${wellRail.lamp};
      vec3 view = cameraPosition - center;
      float range2 = dot(view, view);
      float gain = smoothstep(0., .48, front * inversesqrt(range2));
      gain *= smoothstep(.18, 1.1, range2);
      // Lift 3 mm off the diffuser to keep the depth test stable.
      center.xz += .003 * normalXZ + vec2(normalXZ.y, -normalXZ.x) * (position.x * fixture.w);
      center.y += position.y * .19;
      local = position.xy;
      tint = radiance.rgb * (gain / 64.);
      gl_Position = projectionMatrix * (modelViewMatrix * vec4(center, 1.));
      return;
    }
    float flicker = 1.;
    if (radiance.w < 0.) {
      float t = drift + 7. * center.x + center.y;
      center += vec3(.32*sin(t),.26*cos(2.*t),.36*cos(t));
      flicker = .64 + .36*sin(t*3.);
    }
    vec4 eye = modelViewMatrix * vec4(center, 1.);
    float depth = -eye.z;
    float gain = smoothstep(.42, 1.55, depth);
    // A camera crossing the perimeter must never see a screen-sized flare.
    if (depth <= .42) {
      gl_Position = vec4(2., 2., 2., 1.);
      return;
    }
    // Size first, then move all four corners along their eye rays.
    // Clearing the housing must not magnify the halo on a close pass.
    eye.xy += position.xy * min(fixture.w, depth * .32);
    eye.xyz *= 1. - max(0.,radiance.w) / (512. * depth);
    local = position.xy;
    tint = radiance.rgb * (gain / 64.) * flicker;
    gl_Position = projectionMatrix * eye;
  }
`;
const fragmentShader = /* glsl */ `
  uniform float power;
  varying vec2 local;
  varying vec3 tint;
  void main() {
    vec2 d = local * local;
    float r = d.x + d.y;
    float feather = max(0., 1. - r);
    float haze = .23 * exp2(-4.2 * r) + .53 * exp2(-37. * r);
    float glint = .24 * exp2(-9. * d.x - 490. * d.y);
    // Display-referred tint for additive blending into the plaza canvas.
    gl_FragColor = vec4(tint, power * (haze + glint) * feather);
  }
`;

export function lanterns(scene: T.Scene) {
  const positions: number[] = [];
  const colors: number[] = [];
  const tau = Math.PI * 2;

  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24;
    const s = Math.sin(a),
      c = Math.cos(a);
    // Garden posts are offset along the tangent of each planted bed.
    positions.push(
      lampRadius * s + 2.82 * c,
      3.21,
      lampRadius * c - 2.82 * s,
      1.28,
    );
    colors.push(1, 0.58, 0.21, 0.21);
  }

  // Zero setback denotes a recessed port. Its opposite is selected
  // in the vertex shader, without changing instance buffers per frame.
  for (let i = 0; i < wellRail.posts / 2; i++) {
    const a = (i * tau) / wellRail.posts;
    positions.push(
      wellRail.lamp * Math.sin(a),
      wellRail.lampY,
      wellRail.lamp * Math.cos(a),
      0.42,
    );
    colors.push(1.02, 0.58, 0.22, 0);
  }

  for (const zone of zones) {
    if (zone.id === "sky" || zone.id === "core") continue;
    const yaw = entranceYaw(zone);
    // Seven narrow sconces. The eighth position is the entrance.
    for (let i = 1; i < 8; i++) {
      const a = yaw + (i * tau) / 8;
      positions.push(
        zone.x + 3.28 * pavilionScale * Math.sin(a),
        2.72 * pavilionScale,
        zone.z + 3.28 * pavilionScale * Math.cos(a),
        0.8,
      );
      if (zone.id === "lab") colors.push(0.26, 0.71, 0.68, 0.115);
      else colors.push(0.86, 0.55, 0.23, 0.115);
    }
  }

  // The hood and brass socket extend 21.7 and 22.7 cm from the
  // luminous centre. Allow room for either, even on a steep approach.
  const clearance = 0.23;
  for (const { x, z } of [...lookoutLights, ...stageLights]) {
    positions.push(x, lanternY, z, 0.83);
    colors.push(1, 0.55, 0.17, clearance);
  }

  // Carry the glints across the causeways. Use smaller lenses than
  // those on the viewing terraces to preserve the night sightline.
  for (const { x, z, half, length, start } of bridges) {
    const n = spans(length);
    for (const side of [-1, 1]) {
      const rail = side * (half + gripOffset);
      for (let i = 0; i <= n; i++) {
        const at = start + postInset + ((length - 2 * postInset) * i) / n;
        positions.push(x * at + z * rail, lanternY, z * at - x * rail, 0.51);
        colors.push(0.86, 0.48, 0.17, clearance);
      }
    }
  }

  // A low scattering of fireflies above the pool and along the garden.
  // The negative setback flags these instances as freely drifting.
  for (let i = 0; i < 60; i++) {
    const a = i * 2.39996;
    // Move seven pool fireflies to the two beds without more instances.
    if (i % 9 === 0) {
      const bank = lookoutBanks[(i / 9) % lookoutBanks.length];
      const p = bank.at(0.52 + 0.3 * Math.cos(a), 0.35);
      positions.push(p.x, 0.98 + 0.223 * Math.cos(a), p.z, 0.13);
      colors.push(1.31, 1.57, 0.42, -1);
      continue;
    }
    const pool = i % 3 === 0;
    const island = pool ? undefined : bridges[i % bridges.length];
    const radius = island
      ? island.radius - 1.32 + Math.cos(i * 7.1) * 0.65
      : 4.06;
    const height = (pool ? 1.5 : 0.91) + 0.88 * (1 + Math.sin(i * 2.17));
    positions.push(
      (island?.site.x ?? 0) + radius * Math.sin(a),
      height,
      (island?.site.z ?? 0) + radius * Math.cos(a),
      0.13 + 0.041 * Math.sin(6.98 * i),
    );
    if (island?.site.id === "sky") colors.push(0.47, 1.15, 1.84, -1);
    else if (island?.site.id === "desk") colors.push(1.7, 0.86, 1.17, -1);
    else if (island?.site.id === "lab") colors.push(0.49, 1.63, 1.23, -1);
    else colors.push(1.64, 1.18, 0.38, -1);
  }
  const drift = { value: 0 };
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute(
    "position",
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute(
    "fixture",
    new T.InstancedBufferAttribute(new Float32Array(positions), 4),
  );
  // Keep fixture positions at full precision. The glints need just
  // six fractional bits for colour, and a 2 mm step for lens setback.
  // A negative code still identifies insects with no lens.
  const light = Int8Array.from(colors, (v, i) =>
    i % 4 === 3 ? (v < 0 ? -1 : Math.round(v * 512)) : Math.round(v * 64),
  );
  geo.setAttribute("radiance", new T.InstancedBufferAttribute(light, 4));
  geo.instanceCount = positions.length / 4;
  // The base quad alone cannot describe the bounds of billboard instances.
  geo.boundingSphere = new T.Sphere(new T.Vector3(), deckRadius);
  const power = { value: 0 };
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms: { power, drift },
      vertexShader,
      fragmentShader,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.visible = false;
  scene.add(mesh);
  function illuminate(dusk: number, night: number) {
    power.value = 0.42 * dusk + night;
    mesh.visible = power.value > 0;
  }
  return Object.assign(illuminate, {
    advance(dt: number, reduce: boolean) {
      if (mesh.visible && !reduce)
        drift.value = (drift.value + dt * 0.68) % tau;
    },
  });
}
