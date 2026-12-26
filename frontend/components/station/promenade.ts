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

const approach = 3.5;
const clearance = 0.58;
const maxShift = 0.92; // Also checked against the deck boundary in archipelago.cjs.

function yieldToVisitor(
  actor: Position & { dx: number; dz: number; passing: boolean },
  p: Position,
  vx: number,
  vz: number,
  d: number,
  response: number,
) {
  // A stationary visitor's nearest point on the ring shares their
  // bearing. For a crossing, use the normal to relative velocity.
  const rx = actor.x * (speed / radius) + vz;
  const rz = actor.z * (speed / radius) - vx;
  const moving = vx * vx + vz * vz > 0.16 && rx * rx + rz * rz > 1e-8;
  let nx = moving ? rx : p.x;
  let nz = moving ? rz : p.z;
  const length = Math.sqrt(nx * nx + nz * nz);
  nx /= length;
  nz /= length;
  const x = p.x - actor.x,
    z = p.z - actor.z;
  const gap = moving ? x * nx + z * nz : length - radius;

  // Bias a close call towards the current side. A quick crossing needs
  // a shorter step to leave room for the second person in the pair.
  const prior = actor.passing ? actor.dx * nx + actor.dz * nz : 0;
  const side = gap > prior * 0.3 ? -1 : 1;
  const width =
    side *
    (moving ? 0.66 : 0.86) *
    (1 - T.MathUtils.smoothstep(-side * gap, 0, 1.05));
  const change = actor.passing ? response : 1;
  actor.dx += (width * nx - actor.dx) * change;
  actor.dz += (width * nz - actor.dz) * change;

  // Both slope and curvature meet the ordinary track at the boundary.
  const ramp = 1 - (d * d) / (approach * approach);
  const ease = ramp * ramp * ramp;
  let dx = actor.dx * ease,
    dz = actor.dz * ease;
  // A sudden stop mid-crossing may leave less than shoulder clearance.
  const ax = dx - x,
    az = dz - z;
  const separation = ax * ax + az * az;
  if (separation < clearance * clearance && separation > 0) {
    const distance = Math.sqrt(separation);
    const room = maxShift - Math.sqrt(dx * dx + dz * dz);
    const push = Math.min(clearance - distance, room) / distance;
    dx += ax * push;
    dz += az * push;
  }
  actor.x += dx;
  actor.z += dz;
}

export function promenade(
  scene: T.Scene,
  slope = new T.Vector2(16 / 24, 9 / 24),
  deck?: T.Texture | null,
  sunStrength?: T.Uniform<number>,
  wind?: T.Uniform<T.Vector2>,
) {
  const count = hosts.length + offsets.length;
  const model = crewModel(scene, count, slope, deck, sunStrength, wind);
  const actors = Array.from({ length: count }, (_, i) => ({
    x: 0,
    z: 0,
    passing: false,
    strideOffset: 0,
    turn: 0,
    curve: 1 / radius,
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
  let time = 0,
    lastX = 0,
    lastZ = 0,
    ready = false;
  // One stable signal for the companion, independent of camera yaw and
  // which of the seven actors currently survive frustum culling.
  const company = { lift: 0, reach: 0, tuck: 0, reply: 0 };
  function advance(
    p: Position,
    dt: number,
    reduced: boolean,
    pitch = 0,
    boom = Infinity,
  ) {
    let nearest = Infinity;
    company.reply = 0;
    const stepping = ready && !reduced && dt > 0;
    const vx = stepping ? (p.x - lastX) / dt : 0;
    const vz = stepping ? (p.z - lastZ) / dt : 0;
    if (!reduced) time += dt;
    const response = reduced ? 1 : Math.min(1, dt * 12);
    const weight = reduced || dt === 0 ? 1 : 1 - Math.exp(-dt * 8);
    for (let i = 0; i < count; i++) {
      const actor = actors[i];
      const host = hosts[i];
      const oldX = actor.x,
        oldZ = actor.z;
      let facing: number;
      if (host) {
        actor.x = host.x;
        actor.z = host.z;
        facing = host.yaw;
      } else facing = commuter(i - hosts.length, time, actor);
      const x = p.x - actor.x,
        z = p.z - actor.z;
      const d = Math.sqrt(x * x + z * z);
      // Reserve the whole conversation radius for hosts. Use the path
      // before the sidestep so yielding never makes the drone dip again.
      nearest = Math.min(nearest, host ? d - 0.56 : d);
      if (!host) {
        // The tangent points along (z,-x). Read the approach before a
        // sidestep shifts the walker and ease off as the visitor passes.
        let target = 0;
        if (!reduced && d < approach) {
          const along = (x * actor.z - z * actor.x) / radius;
          const across = -(x * actor.x + z * actor.z) / radius;
          target =
            T.MathUtils.clamp(across * 0.52, -0.48, 0.48) *
            T.MathUtils.smoothstep(along, -0.6, 0.74) *
            (1 - T.MathUtils.smoothstep(d, 1.55, approach));
        }
        if (reduced) actor.glance = 0;
        else if (dt > 0) actor.glance += (target - actor.glance) * weight;

        const near = d < approach;
        const baseX = actor.x,
          baseZ = actor.z;
        if (near) yieldToVisitor(actor, p, vx, vz, d, response);
        const detour = near && (actor.dx !== 0 || actor.dz !== 0);
        if (stepping && (detour || actor.passing || actor.turn !== 0)) {
          // Match the shoe phase to distance travelled, even off camera.
          // Limit the response to fast crossings and changes of location.
          const dx = actor.x - oldX,
            dz = actor.z - oldZ;
          const travel = Math.sqrt(dx * dx + dz * dz);
          const arc = speed * dt;
          actor.strideOffset += Math.min(travel, 1.65 * arc) - arc;
          const span = Math.max(arc * 0.8, travel);
          const lateral = -(dx * baseX + dz * baseZ) / (radius * span);
          const target = detour ? T.MathUtils.clamp(lateral, -0.6, 0.6) : 0;
          const prior = actor.turn;
          actor.turn += T.MathUtils.clamp(
            (target - prior) * Math.min(1, dt * 22),
            -3 * dt,
            3 * dt,
          );
          if (Math.abs(actor.turn) < 0.0001) actor.turn = 0;
          // The inside and outside shoes trade places on the return arc.
          const curve = (actor.turn - prior + arc / radius) / span;
          actor.curve +=
            (T.MathUtils.clamp(curve, -0.5, 0.7) - actor.curve) * response;
        } else if (stepping) actor.curve = 1 / radius;
        actor.passing = near;
        actor.yaw = facing + actor.turn;
      } else {
        // Guides yield in place and keep their chosen side until clear.
        if (d < 1.9) {
          if (!actor.passing) {
            const dir = d > 0.001 ? Math.atan2(x, z) : facing;
            actor.dx = -Math.cos(dir);
            actor.dz = Math.sin(dir);
          }
          const shift = maxShift * (1 - T.MathUtils.smoothstep(d, 0.48, 1.9));
          actor.x += actor.dx * shift;
          actor.z += actor.dz * shift;
        }
        actor.passing = d < 1.9;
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
        // Answer on the way up from the bow, once per greeting.
        const answer = (phase - 0.54) * 1.25;
        if (answer > 0 && answer < 1) {
          const nod = 4 * answer * (1 - answer);
          // A commuter on the inner ring can pass within greeting
          // distance. Reserve the reply for the actual talking range.
          const close = 1 - T.MathUtils.smoothstep(d, 2.48, 2.92);
          company.reply = Math.max(company.reply, nod * nod * close);
        }
        const delta = facing - actor.yaw;
        actor.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * weight;
        actor.attention += ((actor.nearby ? 1 : 0) - actor.attention) * weight;
      }
    }
    lastX = p.x;
    lastZ = p.z;
    ready = true;
    company.lift = 1 - T.MathUtils.smoothstep(nearest, 2.36, 3.85);
    // Viewed from above, rising alone would put the visor back over the
    // speaker. Follow the tilt out over the meeting point, never the yaw.
    company.tuck = company.reach = 0;
    if (company.lift) {
      // When zooming in, leave room under the top navigation for the fin.
      // Use the requested boom, not wall collisions that change abruptly.
      company.tuck =
        (1 - T.MathUtils.smoothstep(boom, 2.87, 5.12)) *
        T.MathUtils.smoothstep(pitch, -0.065, 0.135);
      company.reach = Math.max(
        3.24 * company.tuck,
        T.MathUtils.smoothstep(pitch, 0.15, 0.58) *
          T.MathUtils.clamp(nearest + 0.71, 1.8, 3.06),
      );
    }
    return company;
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
        model.stride(i, time * speed + actor.strideOffset) + i,
        host ? 0 : 1,
        speaker ? 1 : actor.attention,
        time + i,
        coverage,
        mask,
        actor.outline,
        speaker || photo ? 0 : actor.greeting,
        speaker || photo ? 0 : actor.glance,
        actor.curve,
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
