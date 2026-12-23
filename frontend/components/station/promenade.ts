import type { Position } from "./movement";
import { hosts, type Host } from "./crew";
import { crewVisibility, crewLens, figure } from "./crew-view";
import { crewModel } from "./crew-model";
import { orbitRadius as radius } from "./crew-step";
import * as T from "three";

const speed = 1.23;
const offsets = [0.68, 0.87, 2.84, 5.52];

// Keep a full stride of clearance from the shaft and the island gaps,
// including the lateral step when yielding to the traveller.
export function commuter(i: number, seconds: number, out: Position) {
  const a = offsets[i] + (seconds * speed) / radius;
  out.x = radius * Math.sin(a);
  out.z = radius * Math.cos(a);
  return a + Math.PI / 2;
}

export function promenade(
  scene: T.Scene,
  slope = new T.Vector2(16 / 24, 9 / 24),
  deck?: T.Texture | null,
  sunStrength?: T.Uniform<number>,
) {
  const count = hosts.length + offsets.length;
  const model = crewModel(scene, count, slope, deck, sunStrength);
  const actors = Array.from({ length: count }, (_, i) => ({
    x: 0,
    z: 0,
    side: 0,
    yaw: Number(hosts[i]?.yaw ?? 0),
    attention: 0,
    nearby: false,
    greeting: 0,
    glance: 0,
    arrived: -Infinity,
    outline: false,
    dx: 0,
    dz: 0,
  }));
  let time = 0;
  function advance(p: Position, dt: number, reduced: boolean) {
    if (!reduced) time += dt;
    const weight = reduced || dt === 0 ? 1 : 1 - Math.exp(-dt * 8);
    for (let i = 0; i < count; i++) {
      const actor = actors[i];
      const host = hosts[i];
      let facing: number;
      if (host) {
        actor.x = host.x;
        actor.z = host.z;
        facing = host.yaw;
      } else facing = commuter(i - hosts.length, time, actor);
      const x = p.x - actor.x,
        z = p.z - actor.z;
      const d = Math.hypot(x, z);
      if (!host) {
        // The tangent points along (z,-x). Read the approach before a
        // sidestep shifts the walker and ease off as the visitor passes.
        let target = 0;
        if (!reduced && d < 3.5) {
          const along = (x * actor.z - z * actor.x) / radius;
          const across = -(x * actor.x + z * actor.z) / radius;
          target =
            T.MathUtils.clamp(across * 0.52, -0.48, 0.48) *
            T.MathUtils.smoothstep(along, -0.6, 0.74) *
            (1 - T.MathUtils.smoothstep(d, 1.55, 3.5));
        }
        if (reduced) actor.glance = 0;
        else if (dt > 0) actor.glance += (target - actor.glance) * weight;
      }
      // No extra blockers in the navigation graph. Yield to an approaching
      // player, keeping the chosen side until they have passed.
      if (d < 1.9 && !actor.side) {
        // Pick a lateral direction once per encounter. Retain it while
        // crossing the centre so a head-on pass won't flip between sides.
        actor.side = 1;
        const dir = d > 0.001 ? Math.atan2(x, z) : facing;
        actor.dx = -Math.cos(dir);
        actor.dz = Math.sin(dir);
      }
      if (d < 1.9) {
        const t = T.MathUtils.smoothstep(d, 0.48, 1.9);
        const distance = (1 - t) * 0.92;
        actor.x += actor.dx * distance;
        actor.z += actor.dz * distance;
      } else actor.side = 0;
      if (host) {
        // Wait until the guide has turned before the nod. Re-arm a
        // little farther out so circling the boundary never loops it.
        if (d > 4.4) actor.nearby = false;
        if (d < 3.8 && !actor.nearby) {
          actor.arrived = dt > 0 ? time : -Infinity;
          actor.nearby = true;
        }
        if (actor.nearby) facing = Math.atan2(p.x - actor.x, p.z - actor.z);
        if (reduced || !actor.nearby) actor.arrived = -Infinity;
        const phase = (time - actor.arrived - 0.19) / 0.72;
        const dip = phase > 0 && phase < 1 ? 4 * phase * (1 - phase) : 0;
        actor.greeting = dip * dip;
        const delta = facing - actor.yaw;
        actor.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * weight;
        actor.attention += ((actor.nearby ? 1 : 0) - actor.attention) * weight;
      } else actor.yaw = facing;
    }
  }
  const lens = crewLens(slope);
  let distant = false,
    horizon = false;
  function show(
    camera: T.Camera,
    speaker?: Host,
    hideCrowd = false,
    player?: T.Vector3,
    photo = false,
  ) {
    let nearest = Infinity;
    const m = camera.matrixWorldInverse.elements;
    // At 1440 px high, 24 mm piping spans under one pixel beyond
    // this depth. Decide per person so a nearby speaker cannot force
    // the whole promenade to upload its fine trim.
    const focal =
      !speaker && !photo && camera instanceof T.PerspectiveCamera
        ? camera.projectionMatrix.elements[5]
        : Infinity;
    lens.update(camera);
    for (let i = 0; i < count; i++) {
      const actor = actors[i],
        host = hosts[i];
      const mask =
        hideCrowd || (speaker && speaker !== host) ? 0 : lens.layers(actor);
      if (!mask) {
        model.hide(i);
        continue;
      }
      const coverage = speaker
        ? 1
        : crewVisibility(camera.position, actor, player);
      if (coverage < 0.005) {
        model.hide(i);
        continue;
      }
      // Use projected size, including zoom, not the distance to the player.
      const depth = -(m[2] * actor.x + m[6] * 0.9 + m[10] * actor.z + m[14]);
      if (mask & figure) {
        nearest = Math.min(depth, nearest);
        actor.outline = depth > focal * (actor.outline ? 22 : 26);
      }
      model.pose(
        i,
        actor.x,
        actor.z,
        speaker ? speaker.yaw : actor.yaw,
        model.stride(i, time * speed) + i,
        host ? 0 : 1,
        speaker ? 1 : actor.attention,
        time + i,
        coverage,
        mask,
        actor.outline,
        speaker || photo ? 0 : actor.greeting,
        speaker || photo ? 0 : actor.glance,
      );
    }
    // Keep every visible uniform at full detail if even one person is
    // nearby. A dead band prevents flicker when someone turns at the edge.
    const small =
      !speaker &&
      !photo &&
      camera instanceof T.PerspectiveCamera &&
      nearest > camera.projectionMatrix.elements[5] * (distant ? 3.5 : 4.15);
    // At this depth the change in the broadest coat's outline (about
    // 5 cm) projects to roughly one pixel on a 1440-line display. Use
    // the closest visible figure, so a bridge approach restores all seven.
    const remote = small && nearest > focal * (horizon ? 34 : 38);
    if (small !== distant || remote !== horizon) {
      distant = small;
      horizon = remote;
      model.distance(small, remote);
    }
    model.commit();
  }
  // Render a static shot with its own lens. Do not move the walk camera,
  // simulation, or avatar in order to frame the conversation.
  const portrait = new T.PerspectiveCamera(34, 1, 0.05, 280);
  function frame(host: Host, aspect: number, height = 820) {
    const actor = actors[hosts.indexOf(host)];
    portrait.aspect = aspect;
    const reach = aspect < 0.65 ? 3.2 : 2.66;
    const yaw = host.yaw + 0.19;
    portrait.position.set(
      actor.x + Math.sin(yaw) * reach,
      1.63,
      actor.z + Math.cos(yaw) * reach,
    );
    portrait.lookAt(
      actor.x,
      height <= 560 && aspect < 1 ? 1.18 : height <= 400 ? 1.16 : 1.24,
      actor.z,
    );
    portrait.updateProjectionMatrix();
    portrait.updateMatrixWorld();
    show(portrait, host);
    return portrait;
  }
  return { advance, show, frame, paints: model.paints };
}
