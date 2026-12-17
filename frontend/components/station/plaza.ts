import type { WalkOptions, Avatar } from "./walk-options";
import { terraces } from "./plaza-vines";
import { plazaBatches } from "./plaza-batches";
import { shadeStructure } from "./plaza-shade";
import { relic } from "./relic";
import { elder } from "./elder";
import { elderRadius } from "./deck-bounds";
import { promenadeEdge, observatoryTrim } from "./balcony";
import { crownAssembly } from "./crown";
import { canopies } from "./canopies";
import { satellites } from "./satellites";
import { promenade } from "./promenade";
import type { Host } from "./crew";
import { Viewfinder } from "./viewfinder";
import { Daylight, type Period } from "./daylight";
import { plazaLighting } from "./gloaming";
import { lanterns } from "./lanterns";
import { beacon } from "./beacon";
import { landing, entranceYaw, type Destination } from "./atlas";
import { thresholds } from "./threshold";
import { portals } from "./portals";
import { skyway } from "./skyway";
import { railRadius, railHeight, type Tour } from "./tour";
import { reflectingPool } from "./well";
import { fallenPetals } from "./petals";
import { Lens } from "./lens";
import { addSky } from "./plaza-sky";
import { dashEffects } from "./dash-fx";
import { guide } from "./wayfinding";
import { boomLimit, boomHeight, RouteCamera } from "./boom";
import { deck, surface } from "./plaza-deck";
import { garden } from "./plaza-garden";
import { spawn, Walker, type Pose } from "./movement";
import { visitor } from "./visitor";
import * as T from "three";
import {
  bake,
  disposeScene,
  box,
  drum,
  group,
  lit,
  metal,
  part,
  radial,
  ring,
} from "./parts";
import { zones } from "./zones";

export function plaza(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  pose: Pose,
  initialLight: Period,
  prefs: WalkOptions,
) {
  const ivory = metal(0xd7c9b3, 0.12),
    orange = metal(0xf45b18),
    ink = metal(0x253244),
    glass = metal(0x256476, 0.51, 0.21);
  const copper = metal(0xd2863e),
    amber = lit(0xffb127),
    grey = metal(0x607582);
  scene.fog = new T.FogExp2(0xb2deef, 0.009);
  scene.background = new T.Color(0x8ecdea);
  const sun = new T.DirectionalLight(0xffe4bd, 1.69);
  sun.position.set(-16, 24, -9);
  scene.add(sun);
  const fill = new T.DirectionalLight(0xc9f1ff, 0.65);
  fill.position.set(4, 6, 14);
  scene.add(fill);
  const source = new T.PointLight(0xff8b14, 18, 7.8);
  source.position.set(0, 3.2, 0);
  scene.add(source);
  const land = group(scene);
  const sky = addSky(scene);
  const ambient = new T.HemisphereLight(0xfff7ef, 0x8597ac, 0.94);
  scene.add(ambient);
  const floor = deck(land);
  const inlay = thresholds(scene);
  const { tree, crown, foliage, lampGlass } = garden(
    land,
    ivory,
    copper,
    ink,
    orange,
  );
  const brass = metal(0xe8a55c, 0.68, 0.28);
  const white = lit(0xfff4bf);
  const cyan = lit(0x73f5ff);
  const palette = {
    ivory,
    ink,
    grey,
    copper,
    brass,
    glass,
    white,
    amber,
    cyan,
    orange,
  };
  promenadeEdge(land, palette);
  const transit = skyway(scene, land, palette);
  const pool = reflectingPool(scene, land);
  const gates = portals(scene, { ink, brass, ivory, orange, white, grey });
  const petals = fallenPetals(scene);
  const pane = new T.MeshStandardMaterial({
    color: 0x68daff,
    roughness: 0.14,
    metalness: 0.26,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const glowMap = surface(128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#fffad4");
    g.addColorStop(0.28, "#ff9c24aa");
    g.addColorStop(1, "#ff690000");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const halo = new T.MeshBasicMaterial({
    map: glowMap,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const bloom = part(scene, new T.PlaneGeometry(5, 8), halo, 0, 3.47, 0);
  const rotor = group(scene);
  function engine(p: T.Group) {
    // Open motor, visible through a glass guard rail at player height.
    drum(p, ink, 0, 0.28, 0, 4.82, 0.62, 72);
    drum(p, ivory, 0, 0.55, 0, 4.85, 0.27, 72);
    drum(p, glass, 0, 0.68, 0, 4.47, 0.12, 72);
    ring(p, amber, 4.84, 0.33, 0.037);
    drum(p, pane, 0, 1.06, 0, 4.73, 0.77, 72);
    ring(p, brass, 4.74, 1.46, 0.046);
    ring(p, ink, 4.74, 1.34, 0.026);
    radial(p, 24, (arm, i) => {
      box(arm, grey, 0, 1.02, 4.74, 0.085, 0.9, 0.09);
      box(arm, brass, 0, 1.33, 4.74, 0.14, 0.17, 0.13);
      box(arm, ink, 0, 0.5, 4.84, 0.42, 0.32, 0.09);
      box(arm, i % 3 ? white : orange, 0, 0.51, 4.89, 0.28, 0.061, 0.018);
    });
    for (const top of [false, true]) {
      const end = group(p, 0, top ? 6.49 : 0.75, 0);
      if (top) end.rotation.x = Math.PI;
      drum(end, ink, 0, 0.28, 0, 2.92, 0.56, 48);
      ring(end, copper, 2.94, 0.35, 0.081);
      ring(end, white, 2.93, 0.52, 0.035);
      drum(end, grey, 0, 0.68, 0, 2.25, 0.27);
      ring(end, brass, 2.29, 0.79, 0.066);
      drum(end, ink, 0, 0.96, 0, 1.52, 0.33);
      ring(end, amber, 1.54, 1, 0.068);
      radial(end, 24, (a, i) => {
        const block = group(a, 0, 0.72, 2.53);
        box(block, i % 4 === 0 ? orange : ivory, 0, 0, 0, 0.51, 0.36, 0.56);
        box(block, ink, 0, 0, 0.28, 0.36, 0.19, 0.041);
        box(block, amber, 0, 0, 0.31, 0.19, 0.053, 0.02);
        box(a, brass, 0, 1.14, 1.14, 0.18, 0.37, 0.25);
      });
    }
    drum(p, white, 0, 3.6, 0, 0.32, 4.67, 24);
    radial(p, 12, (a, i) => {
      drum(a, amber, 0, 3.6, 0.39, 0.049, 4.67, 6);
      drum(a, brass, 0, 3.6, 1.17, 0.043, 4.58, 6);
      box(a, i % 3 ? amber : white, 0, 3.6, 0.6, 0.051, 3.1, 0.051);
    });
    for (let i = 0; i < 6; i++) {
      const y = 2.14 + i * 0.56;
      ring(p, i % 2 ? brass : ink, 1.25, y, 0.081);
      ring(p, white, 1.26, y + 0.078, 0.019);
    }
    for (const sign of [-1, 1]) {
      const axis = group(rotor, 0, 3.6, 0);
      axis.rotation.z = 0.32 * sign;
      const orbit = sign === 1 ? 2.45 : 1.96;
      ring(axis, copper, orbit, 0, 0.071);
      ring(axis, amber, orbit - 0.11, 0, 0.032);
      radial(axis, 8, (a) => {
        box(a, ink, 0, 0, orbit, 0.46, 0.21, 0.22);
        box(a, white, 0, 0, orbit + 0.13, 0.31, 0.084, 0.047);
      });
    }
    crownAssembly(p, palette);
  }
  const eaves = terraces();
  foliage.push(eaves.material);
  for (const zone of zones) {
    const { id, x, z, radius } = zone;
    const p = group(land, x, 0, z);
    p.rotation.y = entranceYaw(zone);
    eaves.plant(p, id);
    if (id === "core") {
      engine(p);
      continue;
    }
    drum(p, ink, 0, 0.07, 0, radius - 0.22, 0.34);
    drum(p, ivory, 0, 0.31, 0, 3.54, 0.19);
    ring(p, copper, 3.56, 0.21, 0.052);
    if (id === "sky") {
      part(
        p,
        new T.SphereGeometry(3.45, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2),
        pane,
        0,
        0.42,
        0,
      );
      radial(p, 8, (g) =>
        part(
          g,
          new T.TorusGeometry(3.48, 0.044, 5, 24, Math.PI),
          brass,
          0,
          0.42,
          0,
        ),
      );
      for (const y of [0.54, 1.38, 2.62, 3.25])
        ring(p, ink, Math.sqrt(3.48 ** 2 - (y - 0.42) ** 2), y, 0.032);
      drum(p, ink, 0, 0.84, 0, 1.45, 0.92);
      drum(p, grey, 0, 1.8, 0, 0.62, 1.6);
      ring(p, orange, 0.62, 1.67, 0.083);
      const scope = group(p, 0, 2.73, 0);
      scope.rotation.y = 0.49;
      scope.rotation.x = 0.89;
      drum(scope, ivory, 0, 0, 0, 0.54, 6.3);
      for (const y of [-2.91, -1.84, 0.1, 0.48, 2.73, 3.1]) {
        drum(scope, ink, 0, y, 0, 0.62, 0.22, 24);
        ring(scope, brass, 0.62, y, 0.048);
      }
      drum(scope, glass, 0, 3.22, 0, 0.51, 0.038);
      ring(scope, cyan, 0.48, 3.25, 0.035);
      observatoryTrim(p, scope, palette);
      continue;
    }
    drum(p, glass, 0, 1.91, 0, 2.76, 3, 24);
    // Leave the entry sector open. Continuous glazing and rails would
    // cut through the doors in their retracted position.
    const opening = Math.PI / 8;
    const sweep = 2 * (Math.PI - opening);
    part(
      p,
      new T.CylinderGeometry(3.18, 3.18, 3, 21, 1, true, opening, sweep),
      pane,
      0,
      1.91,
      0,
    );
    drum(p, ink, 0, 3.46, 0, 3.52, 0.26);
    drum(p, ivory, 0, 3.73, 0, 3.53, 0.32);
    ring(p, amber, 3.51, 3.45, 0.041);
    for (const y of [0.76, 2.91, 3.19]) {
      const rail = new T.TorusGeometry(3.17, 0.045, 6, 56, sweep);
      rail.rotateZ(Math.PI / 2 + opening).rotateX(Math.PI / 2);
      part(p, rail, brass, 0, y, 0);
    }
    radial(p, 24, (a, i) => {
      if (i === 0 || i === 1 || i === 23) return;
      box(
        a,
        i % 3 ? grey : ivory,
        0,
        1.88,
        3.19,
        i % 3 ? 0.064 : 0.21,
        3,
        0.16,
      );
      if (i % 3 === 0) {
        box(a, copper, 0, 3.07, 3.31, 0.2, 0.51, 0.28);
        box(a, white, 0, 2.72, 3.28, 0.094, 0.26, 0.063);
      }
      for (let j = 0; j < 4; j++) {
        box(
          a,
          (j + i) % 5 === 0 ? amber : ink,
          0,
          0.93 + j * 0.49,
          2.78,
          0.51,
          0.26,
          0.061,
        );
      }
    });
    gates.mount(p, id);
    if (id === "desk" || id === "lab") canopies(p, id, palette);
    if (id === "plaza") {
      const roof = group(p, 0, 3.85, 0);
      const bonsai = group(roof);
      bonsai.scale.setScalar(0.47);
      tree(bonsai, 1);
      part(
        roof,
        new T.SphereGeometry(2.95, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        pane,
        0,
        0,
        0,
      );
      radial(roof, 7, (g) =>
        part(
          g,
          new T.TorusGeometry(2.96, 0.034, 4, 20, Math.PI),
          brass,
          0,
          0,
          0,
        ),
      );
      ring(roof, grey, 2.35, 1.78, 0.039);
      radial(roof, 14, (a, i) =>
        crown(a, 0, 0.34, 2.63, 0.96, i % 4 === 0 ? 1 : 0),
      );
    } else if (id === "lab") {
      for (let j = 0; j < 3; j++) {
        const a = group(p, (j - 1) * 1.65, 3.9, 0);
        const h = 1.8 + j * 0.91;
        drum(a, grey, 0, h / 2, 0, 0.69, h, 16);
        for (const y of [0.21, h - 0.42, h - 0.21])
          drum(a, ink, 0, y, 0, 0.76, 0.14, 16);
        drum(a, orange, 0, h, 0, 0.76, 0.27, 16);
        ring(a, cyan, 0.71, h - 0.61, 0.039);
        drum(a, brass, 0, h + 0.38, 0, 0.21, 0.61, 12);
      }
    } else {
      part(p, new T.ConeGeometry(3.5, 1.81, 16), copper, 0, 4.78, 0);
      drum(p, ink, 0, 5.53, 0, 0.93, 0.44, 16);
      drum(p, amber, 0, 5.87, 0, 0.78, 0.24, 16);
      drum(p, ivory, 0, 6.11, 0, 0.91, 0.25, 16);
      drum(p, brass, 0, 6.64, 0, 0.059, 1.4, 8);
      radial(p, 12, (a, i) => {
        if (i) crown(a, 0, 0.63, 3.11, 0.44, i % 3 === 0 ? 1 : 0);
      });
    }
  }

  satellites(land, palette, crown);
  // Keep the entire trunk and planter outside the walking and camera limits.
  const roots = group(land, 0, 0, -elderRadius);
  drum(roots, ink, 0, 0.009, 0, 2.13, 0.18, 40);
  drum(roots, brass, 0, 0.112, 0, 2.16, 0.055, 40);
  drum(roots, ivory, 0, 0.159, 0, 2.09, 0.056, 40);
  elder(group(land, 0, 0, 23.4 - elderRadius), crown, palette);
  bake(rotor, "compact");
  bake(land, "compact");
  shadeStructure(land, [lampGlass, glass]);
  const cull = plazaBatches(land);
  scene.onBeforeRender = (_renderer, _scene, view) => cull(view);

  const walker = new Walker(pose);
  const subject = group(scene),
    directions = group(scene);
  const dashTrail = dashEffects(subject);
  const showPath = guide(directions);
  const showBeacon = beacon(directions);
  let actor = group(subject);
  let update = visitor(actor, sun.position, prefs.avatar);
  let dusk = 0,
    night = 0;
  function changeAvatar(avatar: Avatar) {
    subject.remove(actor);
    disposeScene(actor);
    actor = group(subject);
    update = visitor(actor, sun.position, avatar);
    update.illuminate(dusk, night);
    update(walker, 0, 0, true);
  }
  const people = promenade(scene);
  const glow = lanterns(scene);
  const daylight = new Daylight(
    initialLight,
    plazaLighting({
      scene,
      ambient,
      sun,
      fill,
      source,
      floor,
      pane,
      glass,
      inlay,
      foliage,
      lamp: lampGlass,
      sky,
      lanterns: glow,
      traveller: (d, n) => {
        dusk = d;
        night = n;
        update.illuminate(d, n);
      },
      water: pool.illuminate,
    }),
  );
  const target = new T.Vector3();
  const offset = new T.Vector3();
  const marker = part(
    directions,
    new T.RingGeometry(0.19, 0.245, 24),
    lit(0xff6516),
    0,
    -0.04,
    0,
  );
  marker.rotation.x = -Math.PI / 2;
  let distance = Infinity;
  const lens = new Lens();
  const startingPitch = 0.074;
  let pitch = startingPitch,
    desiredPitch = pitch,
    desiredYaw = pose.yaw;
  let boost = 0;
  const guideCamera = new RouteCamera();
  let freePoint = false;
  function navigate(zone: Destination) {
    freePoint = zone.id === "pin";
    if (zone.id === "pin") {
      walker.walkTo(zone);
      guideCamera.begin(
        zone.host || zone.grove || zone.mark ? landing(zone) : undefined,
      );
    } else {
      guideCamera.begin(walker.approach(zone.id));
    }
  }
  function steer(x: number, z: number) {
    freePoint = true;
    guideCamera.release();
    walker.walkTo({ x, z });
  }
  function rotate(dx: number, dy: number) {
    guideCamera.release();
    const factor = (0.0035 * prefs.sensitivity) / 100;
    desiredYaw -= dx * factor;
    desiredPitch = T.MathUtils.clamp(
      desiredPitch + dy * factor * (prefs.inverted ? -1 : 1),
      -0.13,
      1.18,
    );
  }
  function moving() {
    return !!(
      daylight.moving ||
      lens.moving ||
      walker.airborne ||
      walker.compression > 0 ||
      walker.goal ||
      walker.keys.size ||
      walker.stick.x ||
      walker.stick.z ||
      walker.cooldown > 0 ||
      walker.speed > 0.01 ||
      Math.abs(desiredYaw - walker.pose.yaw) > 0.0001 ||
      Math.abs(desiredPitch - pitch) > 0.0001
    );
  }
  function render(dt: number, now: number, reduce: boolean) {
    desiredYaw = guideCamera.step(walker, desiredYaw, dt, reduce);
    const aim = reduce ? 1 : 1 - Math.exp(-dt * 52);
    walker.pose.yaw += (desiredYaw - walker.pose.yaw) * aim;
    pitch += (desiredPitch - pitch) * aim;
    walker.step(dt);
    daylight.advance(dt, reduce);
    transit(dt, reduce);
    glow.advance(dt, reduce);
    petals(dt, reduce);
    pool(dt, reduce);
    gates.update(walker.active, dt, reduce);
    dashTrail(walker, dt, reduce);
    showPath(walker);
    showBeacon(walker, freePoint);
    const targetBoost =
      !reduce && !prefs.steady && walker.dashing && walker.speed > 1 ? 1 : 0;
    boost +=
      (targetBoost - boost) * (1 - Math.exp(-dt * (targetBoost ? 22 : 10)));
    const fov = 53 + 5 * boost;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    update(walker, now, dt, reduce);
    const { x, z, yaw } = walker.pose;
    marker.visible = !!walker.goal;
    const endpoint = walker.waypoints.at(-1);
    if (endpoint) marker.position.set(endpoint.x, -0.04, endpoint.z);
    lens.step(dt, reduce);
    const reach = (camera.aspect < 1 ? 7.55 : 6.95) / lens.value;
    // Retain the boots in frame at the closest setting. Keep the camera
    // above the deck even when looking up on a wide lens.
    const focus = Math.min(1.66, 0.308 * reach);
    // Ease camera lift to zero velocity at takeoff and contact. Keep the
    // horizon stable in reduced-motion mode.
    const liftOff =
      reduce || prefs.steady ? 0 : walker.altitude * walker.altitude * 0.34;
    target.set(x, focus + liftOff, z);
    const ux = Math.sin(yaw),
      uz = Math.cos(yaw);
    // Intersect the camera boom with inflated collider bounds. Shorten it
    // immediately on entry, ease back out once the obstruction clears.
    const limit = boomLimit(walker.pose, ux, uz, reach * Math.cos(pitch));
    distance =
      !Number.isFinite(distance) || reduce || limit <= distance
        ? limit
        : distance + (limit - distance) * (1 - Math.exp(-dt * 8));
    const natural = Math.max(
      0.42 - focus,
      Math.sin(pitch) * Math.min(reach, 7.2),
    );
    offset.set(
      ux * distance,
      boomHeight(distance, reach, natural),
      uz * distance,
    );
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    people.advance(walker.pose, dt, reduce);
    people.show(camera);
    faceLight(camera);
    if (!reduce) rotor.rotation.y += dt * 0.36;
    return walker.active;
  }
  function faceLight(view: T.PerspectiveCamera) {
    bloom.rotation.y = Math.atan2(view.position.x, view.position.z);
    bloom.position.set(
      Math.sin(bloom.rotation.y) * 1.08,
      3.47,
      Math.cos(bloom.rotation.y) * 1.08,
    );
  }
  let sitter: T.Group | undefined;
  function compose(view: Viewfinder | null) {
    update.express(view?.portrait?.expression ?? "calm");
    const snapshot = view?.portrait?.sitter;
    if (snapshot !== sitter) {
      sitter?.removeFromParent();
      sitter = snapshot;
      if (sitter) scene.add(sitter);
    }
    subject.visible = !sitter && (view?.subject ?? true);
    directions.visible = !view;
    if (view) {
      const lens = view.place(camera.aspect);
      people.show(lens, undefined, !!sitter);
      faceLight(lens);
      return lens;
    }
    return camera;
  }
  // A second lens, not a second WebGL scene. No walking input, jump,
  // cooldown or route advances while the traveller is aboard.
  const windowView = new T.PerspectiveCamera(33, 1, 0.1, 200);
  windowView.rotation.order = "YXZ";
  const sight = new T.Vector3();
  function ride(tour: Tour, dt: number, reduce: boolean) {
    subject.visible = directions.visible = false;
    const angle = tour.angle;
    transit(0, reduce, angle);
    daylight.advance(dt, reduce);
    const playing = tour.snapshot().playing;
    if (playing) {
      glow.advance(dt, reduce);
      petals(dt, reduce);
      pool(dt, reduce);
      people.advance(walker.pose, dt, reduce);
      if (!reduce) rotor.rotation.y += dt * 0.36;
    }
    tour.lens.step(dt, reduce);
    const fov = T.MathUtils.clamp(
      39 / Math.min(1, camera.aspect ** 0.58),
      39,
      68,
    );
    if (
      windowView.aspect !== camera.aspect ||
      windowView.fov !== fov ||
      windowView.zoom !== tour.lens.value
    ) {
      windowView.aspect = camera.aspect;
      windowView.fov = fov;
      windowView.zoom = tour.lens.value;
      windowView.updateProjectionMatrix();
    }
    // Sit just inside the inner window line, with a level horizon even on
    // a steep grade. The hidden car reappears on this exact span on exit.
    const r = railRadius - 1.14;
    windowView.position.set(
      Math.sin(angle) * r,
      railHeight(angle) + 1.57,
      Math.cos(angle) * r,
    );
    tour.aim(sight);
    windowView.lookAt(sight);
    windowView.rotation.y += tour.yaw;
    windowView.rotation.x += tour.pitch;
    windowView.updateMatrixWorld();
    people.show(windowView);
    faceLight(windowView);
    return windowView;
  }
  let specimen: ReturnType<typeof relic> | undefined;
  function inspectLeaf() {
    subject.visible = directions.visible = false;
    return (specimen ??= relic(scene));
  }
  function portrait(host: Host, height: number) {
    subject.visible = directions.visible = false;
    const view = people.frame(host, camera.aspect, height);
    faceLight(view);
    return view;
  }
  function frame() {
    return new Viewfinder(
      camera,
      target,
      (camera.aspect < 1 ? 7.55 : 6.95) / lens.value,
      pitch,
      update,
    );
  }
  function arrive(pose: Pose) {
    guideCamera.release();
    walker.stop();
    walker.pose = { ...pose };
    desiredYaw = pose.yaw;
    pitch = desiredPitch =
      pose.z < -12 && Math.abs(pose.x) < 2 && Math.abs(pose.yaw) < 0.01
        ? -0.125
        : startingPitch;
    boost = 0;
    distance = Infinity;
  }
  function reset() {
    lens.reset();
    arrive(spawn);
  }
  return {
    walker,
    daylight,
    changeAvatar,
    compose,
    ride,
    portrait,
    inspectLeaf,
    frame,
    lens,
    rotate,
    steer,
    render,
    reset,
    arrive,
    navigate,
    acceptTap: () => prefs.tap,
    releaseRoute: () => {
      // Discard the guide's unpainted yaw when X cancels a route.
      // A manual pan has already released the guide and must finish.
      if (guideCamera.release()) desiredYaw = walker.pose.yaw;
    },
    moving,
  };
}
