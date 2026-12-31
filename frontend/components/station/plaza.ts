import type { StationSound } from "./sound";
import type { WalkOptions } from "./walk-options";
import { lookoutGarden } from "./lookout-garden";
import { hangingGardens, terraces } from "./plaza-vines";
import { localSheet, type Scenery } from "./scenery";
import { plazaBatches, packPosition } from "./plaza-batches";
import { bridges } from "./archipelago";
import { meadowStream } from "./meadow-stream";
import { meadowWind } from "./branch-light";
import { islandStory } from "./island-stories";
import { forest } from "./forest";
import { gardenSight, islandGardens } from "./island-gardens";
import { limestone, patina } from "./limestone";
import { pavilionLight } from "./pavilion-light";
import { plazaSun } from "./sun-pass";
import {
  primeHorizon,
  primeLand,
  primePavilion,
  shadeStructure,
} from "./plaza-shade";
import { relic } from "./relic";
import { elder } from "./elder";
import { terrainHeight } from "./terrain";
import { deckY, elderRadius } from "./deck-bounds";
import { islandEdges, pavilionSlabs, tintLanterns } from "./island-deck";
import { promenadeEdge } from "./balcony";
import { promenadeHull } from "./promenade-hull";
import { domeShell } from "./astronomy/shell";
import { domeShutters } from "./astronomy/shutters";
import { pavilionStream, type PavilionReading } from "./pavilion-stream";
import { roomShells } from "./room-shell";
import type { roomDetail } from "./room-detail";
import type { roomSource } from "./room-loader";
import { plantedLeg } from "./gait";
import { floorRadius } from "./room-layout";
import { roomFloor, scaleShell } from "./pavilion-size";
import { indoorWalk } from "./room-walk";
import { archiveWell } from "./archive-well";
import { solarImage } from "./archive-sun";
import { canopies } from "./canopies";
import { windows } from "./windows";
import { satellites } from "./satellites";
import { promenade } from "./promenade";
import { pianoLacquer } from "./piano-lacquer";
import { pianoVista } from "./piano-vista";
import { byPiano } from "./piano-place";
import type { Host } from "./crew";
import { Viewfinder } from "./viewfinder";
import { Daylight, type Period } from "./daylight";
import { plazaLighting } from "./gloaming";
import { lanterns } from "./lanterns";
import { beacon } from "./beacon";
import { landing, entranceYaw, type Destination } from "./atlas";
import type { installLab } from "./lab-instrument";
import type { installJournal } from "./lectern";
import { labPair } from "./lab-scene";
import type { installObservatory } from "./astronomy/observatory";
import type { InstrumentFrame, InstrumentSample } from "./instrument-frame";
import type { Leaf } from "./journal";
import {
  deployedReach,
  focusDepth,
  entryLens,
  readingLens,
  socket,
  type Pavilion,
} from "./entry-lens";
import { thresholds } from "./threshold";
import { portals } from "./portals";
import { skyline } from "./skyline";
import { flightHull, islandScreen } from "./flight-hull";
import { floatingCrags } from "./floating-crags";
import { spillways } from "./spillways";
import { cloudSea } from "./cloud-sea";
import { cloudWhale } from "./cloud-whale";
import { skyway } from "./skyway";
import type { Tour } from "./tour";
import { Crosswind } from "./crosswind";
import { springWater } from "./spring-water";
import { reflectingPool } from "./well";
import { fallenPetals } from "./petals";
import { bridgeStandards } from "./bridge-standards";
import { Lens, walkFocus, walkReach, walkMaxZoom } from "./lens";
import { glazing, paneGrid } from "./glazing";
import { addSky } from "./plaza-sky";
import { dashEffects } from "./dash-fx";
import { guide } from "./wayfinding";
import { boomLimit, frameBoom, RouteCamera } from "./boom";
import { courtSurface, deck } from "./plaza-deck";
import { garden } from "./plaza-garden";
import { spawn, Walker, type Pose } from "./movement";
import { visitor, type Footwork } from "./visitor";
import * as T from "three";
import {
  bake,
  disposeScene,
  fixLocal,
  visibleHit,
  rigidTools,
  group,
  lit,
  metal,
  part,
  radial,
} from "./parts";
import { zones, pavilionScale, type Entry } from "./zones";

export function plaza(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  pose: Pose,
  initialLight: Period,
  prefs: WalkOptions,
  renderer: T.WebGLRenderer,
  coarse: boolean,
  wake: () => void,
  breath: () => void,
  topicCount = 6,
  scenery?: Scenery,
  launch?: () => Worker,
  reading?: PavilionReading,
  interiors?: typeof roomSource,
) {
  const ivory = metal(0xd7c9b3, 0.12),
    orange = metal(0xd46022),
    ink = metal(0x253244),
    glass = metal(0x256476, 0.51, 0.21);
  const copper = metal(0xb87940),
    amber = lit(0xffb127),
    grey = metal(0x607582);
  const groundFog = new T.FogExp2(0xbcd8eb, 0.00645);
  const flightFog = groundFog.clone();
  scene.fog = groundFog;
  scene.background = new T.Color(0x8ecdea);
  const sun = new T.DirectionalLight(0xffe6c3, 2.08);
  sun.position.set(-16, 24, -9);
  scene.add(sun);
  const fill = new T.DirectionalLight(0xb9dcff, 0.34);
  fill.position.set(4, 6, 14);
  scene.add(fill);
  const source = new T.PointLight(0xff8b14, 18, 7.8);
  const image = solarImage(source);
  scene.add(source);
  const land = group(scene);
  const load = scenery?.load;
  const stone = scenery?.stone ?? limestone();
  const sky = addSky(scene, stone, load);
  const sea = cloudSea(scene, sky.uniforms, wake);
  const surfaceWhale = cloudWhale(scene, sky.uniforms, sea, breath);
  const ambient = new T.HemisphereLight(0xf1f7ff, 0x8792a6, 0.65);
  scene.add(ambient);
  // Only the centre light changes position, in sync with the archive.
  for (const light of [sun, fill, source, ambient]) fixLocal(light);
  const screen = islandScreen();
  const air = new Crosswind();
  const springs = springWater(sky.uniforms, sea.journey, air.force);
  const floor = deck(land, stone, springs, load, image.disc);
  floor.addEventListener("dispose", () => {
    stone.dispose();
    springs.mirror.dispose();
  });
  const { material: inlay, clip: clipLandings } = thresholds(
    scene,
    sky.uniforms.skyWeights,
    stone,
  );
  const { tree, crown, foliage, lampGlass, bark, breeze, undergrowth } = garden(
    land,
    ivory,
    copper,
    ink,
    orange,
    load,
    scenery?.bark,
    air,
  );
  const hull = flightHull(scene, sky.uniforms, sea.journey, stone, foliage[0].map);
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
  const falls = spillways(
    scene,
    sky.uniforms,
    sea.journey,
    stone,
    land,
    palette,
    air.force,
  );
  promenadeEdge(land, palette);
  const { gallery, lookout, finish: windowPaint } = windows();
  // The two largest glazed roofs bookend the batch. A camera focused
  // on the central bridges can skip both without another glass draw.
  const easternDome = group(land);
  const pane = glazing(sky.uniforms);
  const lamps = islandEdges(land, palette, pane);
  const skirt = promenadeHull(scene, hull.paint);
  const transit = skyway(scene, land, palette, sky.uniforms);
  const pool = reflectingPool(scene, land, image.disc);
  const gates = portals(scene, { ink, brass, ivory, orange, white, grey });
  const petals = fallenPetals(scene, air.force);
  const standards = bridgeStandards(scene, air, sky.uniforms.skyWeights);
  const motor = archiveWell(scene, land, palette, pane, image);
  const { box, drum, ring } = rigidTools();
  const shells = roomShells();
  const slabs = pavilionSlabs();
  const furniture = { ink, copper, brass, grey, lampGlass, cyan };
  const eaves = terraces(load, air);
  foliage.push(eaves.material);
  let skySite!: T.Group;
  let objectivePaint!: T.Material;
  let telescope!: T.Mesh;
  let shutters!: ReturnType<typeof domeShutters>;
  // Only the open sector faces the bridge. All three glazed rotundas
  // use this same section, oriented by the island's local frame.
  const opening = Math.PI / 8;
  const sweep = 2 * (Math.PI - opening);
  const glazingBand = paneGrid(
    new T.CylinderGeometry(3.18, 3.18, 3, 21, 1, true, opening, sweep),
  );
  // Flat metal window bands sit flush against the dark glass.
  const rail = new T.CylinderGeometry(
    3.231,
    3.231,
    0.074,
    42,
    1,
    true,
    opening,
    sweep,
  );
  for (const zone of zones) {
    const { id, x, z, radius } = zone;
    const p = group(id === "sky" ? easternDome : land, x, 0, z);
    p.rotation.y = entranceYaw(zone);
    eaves.plant(p, id);
    if (id === "core") {
      continue;
    }
    scaleShell(p);
    drum(p, ink, 0, 0.07, 0, radius / pavilionScale - 0.22, 0.34);
    slabs.base(p, ivory);
    // The lower half of the copper toe rail is buried below the deck.
    part(
      p,
      new T.CylinderGeometry(3.565, 3.615, 0.075, 56, 1, true),
      copper,
      0,
      0.222,
      0,
    );
    if (id === "sky") {
      objectivePaint = domeShell(p, palette, pane, sky.uniforms);
      // Keep pivots separate from the immutable, world-space plaza bake.
      const gates = group(scene, x, 0, z);
      gates.rotation.copy(p.rotation);
      const leaves = group(gates);
      scaleShell(leaves);
      shutters = domeShutters(leaves, p, palette, pane);
      skySite = gates;
      continue;
    }
    const flats = group(p);
    gallery(flats, id, furniture);
    shells.mark(flats, id);
    part(p, glazingBand, pane, 0, 1.91, 0);
    slabs.lintel(p, ink, amber);
    drum(p, ivory, 0, 3.73, 0, 3.53, 0.32);
    for (const y of [0.76, 2.91, 3.19]) part(p, rail, brass, 0, y, 0);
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
        paneGrid(
          new T.SphereGeometry(2.95, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        ),
        pane,
        0,
        0,
        0,
      );
      const rib = new T.TorusGeometry(3.009, 0.034, 4, 20, Math.PI);
      radial(roof, 7, (g) => part(g, rib, brass, 0, 0, 0));
      part(
        roof,
        new T.CylinderGeometry(2.37, 2.42, 0.08, 48, 1, true),
        grey,
        0,
        1.78,
        0,
      );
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

  satellites(land, palette, crown, lookout);
  // Keep the entire trunk and planter outside the walking and camera limits.
  const roots = group(land, 0, 0, -elderRadius);
  drum(roots, ink, 0, 0.009, 0, 2.13, 0.18, 40);
  drum(roots, brass, 0, 0.112, 0, 2.16, 0.055, 40);
  drum(roots, ivory, 0, 0.159, 0, 2.09, 0.056, 40);
  undergrowth(roots);
  const ancient = elder(
    group(land, 0, 0, 23.4 - elderRadius),
    crown,
    palette,
    bark,
  );
  const towers = skyline(scene, hull.paint, land, crown, bark, eaves.material);
  hangingGardens(land, eaves.material, crown);
  lookoutGarden(land, eaves.material, palette, lamps);
  bake(land, "compact", (geometry, sources, paint) => {
    shells.merged(geometry, sources);
    if (paint === white) tintLanterns(geometry, sources, lamps.diffuser);
  });
  // Both rims already use indexed batches in land space. Keep their
  // packed normals and avoid copying them through the plaza bake.
  const crags = floatingCrags(land, stone);
  const leaf = foliage[0].map!;
  const gardenView = islandGardens(land, leaf, air);
  const whenShaded = shadeStructure(
    land,
    [lampGlass, glass],
    (mat, source) => {
      if (source === ivory) patina(mat, stone, false);
      if (
        source === orange ||
        source === copper ||
        source === brass ||
        source === ink ||
        source === grey
      )
        patina(mat, stone, true);
    },
    scenery?.shade,
  );
  // Let the traveller and the occupied room fill depth before shading
  // island walls through them. Keep the reflective floor after the walls
  // and before the sky (100). Preserve the glass and water ordering.
  for (const part of land.children) {
    if (part instanceof T.Mesh && !part.material.transparent) {
      if (part.material === objectivePaint) {
        telescope = part;
        telescope.name = "Observatory objective";
      }
      // Doors outside the static batch still use plain, untinted ivory.
      if (part.material === white) {
        part.material = white.clone();
        part.material.vertexColors = true;
      }
      part.renderOrder = part.material === floor ? 90 : 10;
    }
  }
  const cull = plazaBatches(land, shells, whenShaded, true);
  // barkView computed the full local box before choosing a detail level.
  packPosition(ancient.mesh, ancient.mesh.geometry.boundingBox);
  ancient.mesh.renderOrder = 10;
  land.add(ancient.mesh);
  // A static index prefix keeps distant landmarks legible. Warm the
  // meadow before the lens reaches shore and retain it on U-turns.
  const stories = bridges.map((bridge) => {
    const story = islandStory(bridge);
    const { mesh } = story;
    const sight = gardenSight(mesh.material);
    packPosition(mesh);
    mesh.renderOrder = 10;
    land.add(mesh);
    return Object.assign(story, { sight });
  });
  let clipped = -1;
  const meadows = meadowStream(land, stories, () => {
    // An idle build can finish without the camera moving.
    clipped = -1;
    wake();
  });
  const meadowStep = new T.Uniform(new T.Vector4());
  let meadowPressure = 0;
  // The station's origin stays fixed. Rebuilding its matrix would force
  // all 25 baked island batches to recalculate their world transforms.
  fixLocal(scene);
  land.traverse(fixLocal);
  const lamp = pavilionLight();
  const instrument = pianoVista(scene);
  scene.onBeforeRender = (_renderer, _scene, view) => {
    // Photos can hide the traveller without advancing the walk clock.
    const outdoors = subject.visible && !indoors;
    const foot = update.body.position;
    // The origin is on the central plaza, clear of every meadow.
    if (outdoors) meadowStep.value.set(foot.x, foot.z, meadowPressure, foot.y);
    else meadowStep.value.set(0, 0, 0, 0);
    springs.mirror.sight(view, outdoors);
    gardenView(view, target);
    const frustum = woodland.view(view, target, update.moments);
    instrument.view(
      view,
      frustum,
      view === camera && !byPiano(walker.pose, true)
        ? renderer.domElement?.height
        : undefined,
    );
    for (const story of stories) story.sight(view, target, outdoors);
    // Stems, clouds and drive lights animate entirely inside fixed bounds.
    // Reuse the forest's lens test while the moving animals still update.
    if (clipped !== woodland.revision) {
      clipped = woodland.revision;
      ancient.view(view, frustum);
      pool.clip(frustum);
      const exposed = screen(view);
      hull(frustum, exposed);
      skirt(frustum, view.position);
      towers(frustum);
      falls(frustum, exposed);
      gates.clip(frustum);
      clipLandings(frustum);
      petals.clip(frustum);
      standards.clip(frustum, view, outdoors ? target : undefined);
      for (const story of stories) story.clip(view.position, frustum);
      meadows.view(frustum);
      if (cull(view)) splitCourt?.();
    }
    lamp.view(view);
  };

  const needles = (load ?? localSheet)("needles");
  // Both passes borrow the same cutout. It lives as long as the plaza.
  floor.addEventListener("dispose", () => needles.dispose());
  const woodland = forest(
    scene,
    wake,
    undefined,
    { leaf, needles, bark: bark.map!, crosswind: air.force },
    (leaves) => primeHorizon(renderer, scene, camera, leaves),
  );
  for (const { mesh, frame } of stories)
    meadowWind(mesh.material, air, frame, leaf, stone, meadowStep);
  const sunlight = plazaSun(renderer, land, floor, sun.position, coarse, {
    leaf,
    needles,
    cast: woodland.cast,
  });
  sunlight.castStatic(instrument.caster);
  function lightPiano(
    casework: T.MeshStandardMaterial,
    inset?: T.MeshBasicMaterial,
  ) {
    pianoLacquer(casework, sky.uniforms);
    sunlight.receive(casework, "wall");
    // The playable case is assembled after the initial lamp traversal.
    // Like the distant instrument it lies beyond the glow of the core.
    lamp.receive(casework);
    // The lid dial emits light. Only the foot of the same batch lies
    // under the instrument and receives its cached sun silhouette.
    if (inset) sunlight.receive(inset, "ground", "onPlinth");
  }
  lightPiano(instrument.caster.material);
  woodland.light(sunlight);
  sunlight.receive(inlay, "ground");
  sunlight.receive(pool.material, "pool");
  sunlight.receive(pool.fish, "pool");
  sunlight.receive(pool.flowers, "pool");
  const walker = new Walker(pose);
  const subject = group(scene),
    directions = group(scene);
  const dashTrail = dashEffects(subject);
  const showPath = guide(directions);
  const showBeacon = beacon(directions);
  const traveller = group(subject);
  const update = visitor(
    traveller,
    sun.position,
    floor.map,
    wake,
    air,
    sunlight.strength,
    springs.mirror.capture,
  );
  if (reading)
    update.moments.article = () =>
      reading.journal()?.entry ?? reading.entries()[0];
  sunlight.receive(update.fabric, "coat");
  sunlight.receive(update.portrait, "person");
  const people = promenade(
    scene,
    sunlight.slope,
    floor.map,
    sunlight.strength,
    air.force,
  );
  for (const material of people.paints) sunlight.receive(material, "person");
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
      glass,
      inlay,
      foliage,
      lamp: lampGlass,
      sky,
      lanterns: glow,
      traveller: (d, n) => {
        sunlight.illuminate(d, n);
        update.illuminate(d, n);
      },
      water: pool.illuminate,
    }),
  );
  const rooms = pavilionStream(
    scene,
    skySite,
    topicCount,
    lamp.bind,
    wake,
    undefined,
    launch,
    shutters,
    reading,
    interiors,
    (id, room) => {
      const site = zones.find((s) => s.id === id)!;
      const restore = shells.open(id);
      room.position.set(site.x, roomFloor, site.z);
      room.rotation.y = entranceYaw(site);
      scene.add(room);
      lamp.enter(room);
      return () => {
        lamp.leave();
        restore();
        room.removeFromParent();
      };
    },
    (room) => primePavilion(renderer, scene, camera, room),
  );
  lamp.bind(scene);

  // A first reading used to link the shader, print the spread and
  // upload the atlas in the same draw as the hands started rising.
  // Stop spending frames on the book as soon as the walker moves.
  let journalWork: { read?: () => boolean; print?: () => boolean } | undefined;
  function cacheJournal(gpu: { readonly drained: boolean }) {
    const { moments, rig } = update;
    const book = moments.volume;
    if (journalWork && (book?.visible || moments.pocket)) journalWork = undefined;
    if (!moments.preparingJournal) return false;
    if (!book) {
      const issue = moments.carryJournal(rig);
      journalWork = {
        read: primeHorizon(renderer, scene, camera, [issue]),
        print: () => issue.prepare(moments.article?.()),
      };
    } else if (!journalWork) {
      return false;
    } else if (journalWork.read) {
      if (gpu.drained && journalWork.read()) journalWork.read = undefined;
    } else if (!journalWork.print && gpu.drained) {
      const map = book.material.map;
      if (map && !renderer.getContext().isContextLost())
        renderer.initTexture(map);
      journalWork = undefined;
    }
    return true;
  }
  let firstOutdoor = true;
  let readHorizon: (() => boolean) | undefined;
  function cacheOutdoor(
    gpu: Parameters<typeof rooms.cachePrograms>[0],
    chess?: { caster: T.Mesh; figures: T.Mesh } | null,
  ) {
    if (!gpu.hasFrame) return;
    if (firstOutdoor) {
      firstOutdoor = false;
      // Check the last submitted lens before advancing the walk.
      const { x, z } = camera.position;
      if (
        camera.matrixWorld.elements[9] > 0.42 &&
        x * x + z * z < 100 &&
        !rooms.local
      ) {
        // The wall panels were merged before sector culling. Borrow
        // their baked geometry, not the original window templates.
        const panels = land.children.filter((part) => {
          if (!(part instanceof T.Mesh)) return false;
          const paint = part.material;
          return Array.isArray(paint)
            ? paint.length === 1 && paint[0] === windowPaint
            : paint === windowPaint;
        });
        readHorizon = primeHorizon(renderer, scene, camera, [
          gates.slides,
          ...panels,
          crags,
          gardenView.mesh,
          stories[0].mesh,
          woodland.treeline,
          standards.mesh,
          ...transit.car.children,
        ]);
      } else if (
        chess &&
        !rooms.local &&
        woodland.local < 0 &&
        (walker.pose.x - spawn.x) ** 2 + (walker.pose.z - spawn.z) ** 2 < 100
      ) {
        // The first pan sweeps past the dome and piano to the far doors.
        // Borrow the permanent meshes, including closed leaves culled
        // to zero instances. The rooms and playable grand stay lazy.
        readHorizon = primeHorizon(renderer, scene, camera, [
          chess.caster,
          chess.figures,
          instrument.caster,
          rooms.planets,
          telescope,
          gates.slides,
        ]);
      }
      if (readHorizon) return;
    }
    // A fast crossing can reach the streaming region before the queue
    // drains. Give the room priority and leave any outstanding lookups
    // to the renderer rather than waiting or polling twice.
    if (readHorizon && rooms.local) readHorizon = undefined;
    if (!rooms.local && instrument.cachePrograms(gpu)) return;
    if (readHorizon) {
      if (gpu.drained && readHorizon()) readHorizon = undefined;
    } else if (!woodland.cachePrograms(gpu) && !cacheJournal(gpu)) {
      rooms.cachePrograms(gpu);
    }
  }
  const splitCourt = courtSurface(land, floor);
  // A saved position can already be at a door. Start the matching painter
  // before the first shadow and shader passes monopolise the UI thread.
  // The usual central spawn is outside all four streaming regions.
  rooms.approach(walker.pose);
  const target = new T.Vector3();
  const marker = part(
    directions,
    new T.RingGeometry(0.19, 0.245, 24),
    lit(0xff6516),
    0,
    -0.04,
    0,
  );
  marker.name = "Walk destination";
  marker.rotation.x = -Math.PI / 2;
  let distance = Infinity;
  let recovering = false;
  const lens = new Lens(walkMaxZoom);
  const startingPitch = 0.147;
  let pitch = startingPitch,
    desiredPitch = pitch,
    desiredYaw = pose.yaw;
  let boost = 0;
  const guideCamera = new RouteCamera();
  let freePoint = false;
  const scenicPitch = -0.235;
  let approachVista: { x: number; z: number } | undefined;
  function navigate(zone: Destination) {
    freePoint = zone.id === "pin";
    approachVista = zone.id === "pin" && zone.vista ? zone : undefined;
    if (zone.id === "pin") {
      walker.walkTo(zone);
      guideCamera.begin(
        zone.vista ||
          zone.host ||
          zone.grove ||
          zone.chess ||
          zone.piano ||
          zone.mark
          ? landing(zone)
          : undefined,
      );
    } else {
      guideCamera.begin(walker.approach(zone.id));
    }
  }
  function steer(x: number, z: number) {
    freePoint = true;
    approachVista = undefined;
    guideCamera.release();
    walker.walkTo({ x, z });
  }
  let indoors: ReturnType<typeof indoorWalk> | undefined;
  let laboratory:
    | {
        table: ReturnType<typeof installLab>;
        detail: ReturnType<typeof roomDetail>;
      }
    | undefined;
  let observatory: ReturnType<typeof installObservatory> | undefined;
  let studio: ReturnType<typeof installJournal> | undefined;
  function visitRoom(
    id: Pavilion,
    first: Leaf | undefined,
    entries: () => Entry[],
    speech?: Pick<StationSound, "phrase" | "subtitle">,
  ) {
    const site = zones.find((z) => z.id === id)!;
    rooms.prepare(id, true);
    const path = (indoors = indoorWalk(
      site,
      walker,
      camera,
      target.y,
      distance,
    ));
    // During the doorway shot the path advances stride directly, while
    // manual controls and route goals are suspended. Reuse the same
    // footwork input as the walk to the piano bench.
    const crossing: Footwork = {
      pose: walker.pose,
      get stride() {
        return walker.stride;
      },
      get speed() {
        return walker.speed;
      },
      get striding() {
        return walker.speed > 0.04;
      },
    };
    function mount() {
      const {
        common: { roomSheet, roomDetail },
        device,
      } = rooms.builders(id);
      const local = rooms.enter(id);
      const { room: interior, dome } = local;
      // Finish the lift in the same room coordinates as a bridge build.
      // World transforms would introduce rounding in its baked normals.
      const bench = local.bench?.finish();
      rooms.expose(id, local);
      const detail = roomDetail(interior, id, path.view, (tile, row) =>
        roomSheet(id, tile, row),
      );
      if (device.id === "plaza")
        local.library ??= device.tools.libraryIndex(interior);
      const library =
        device.id === "plaza"
          ? device.tools.libraryCarousel(
              scene,
              interior,
              path.view,
              entries,
              wake,
              lamp.bind,
              local.library,
            )
          : undefined;
      if (device.id === "desk") {
        // The live shelf can change between stepping onto the bridge and F.
        local.journal ??=
          local.lectern?.finish() ??
          device.tools.installJournal(interior, first);
        studio = local.journal;
        studio.book.reopen(first);
      }
      if (dome) observatory = dome.enter();
      if (bench) laboratory = { table: bench, detail };
      lamp.enter(interior);
      return {
        detail,
        library,
        dome,
        dispose() {
          library?.dispose();
          detail.dispose();
          if (dome) {
            lamp.leave();
            shutters(0);
            dome.leave();
          } else {
            rooms.park(id, local);
          }
        },
      };
    }
    let mounted: ReturnType<typeof mount> | undefined;
    let settle = 0,
      release = 0;
    let firstFrame = true,
      failed = false;
    function closeUp() {
      if (mounted?.library?.active) return mounted.library;
      if (mounted?.detail.active) return mounted.detail;
    }
    directions.visible = marker.visible = false;
    // Reuse the deck ring under the same floor transform as the boots.
    subject.add(marker);
    const heel = new T.Vector3();
    return {
      path,
      footing(step: number): Pavilion | "deck" {
        if (path.inside) return id;
        plantedLeg(update.rig.limbs, step).boot.getWorldPosition(heel);
        return (heel.x - site.x) ** 2 + (heel.z - site.z) ** 2 <=
          (floorRadius * pavilionScale) ** 2
          ? id
          : "deck";
      },
      pick(point: T.Vector2, tap: boolean) {
        if (!path.inside || closeUp()) return;
        const hit = mounted?.detail.pick(
          point,
          tap && prefs.tap ? walker.pose : undefined,
        );
        if (hit === "stop") {
          walker.cancelRoute();
          return "walk" as const;
        }
        if (hit && typeof hit === "object" && "floor" in hit && hit.floor) {
          walker.walkTo(hit.floor);
          return "walk" as const;
        }
        return hit;
      },
      get failed() {
        return failed;
      },
      get detail() {
        return mounted?.detail;
      },
      get library() {
        return mounted?.library;
      },
      // A stationary view can still be partway through a word or blink.
      // Keep these frames separate from the camera's movement budget.
      get expressive() {
        return !closeUp() && (release > 0 || update.gaze.z > 0);
      },
      get moving() {
        if (daylight.moving) return true;
        if (path.waiting && path.approaching && !rooms.loaded && !rooms.failed)
          return false;
        return closeUp()?.moving ?? (path.moving || settle > 0);
      },
      render(now: number, dt: number, reduce: boolean) {
        const surface = closeUp();
        if (surface) {
          marker.visible = false;
          daylight.advance(dt, reduce);
          const view = surface.render(dt, camera.aspect, reduce);
          // The return shot can be the last frame before the room sleeps.
          // Read the state after stepping the lens, including instant exits.
          subject.visible = !surface.active;
          return view;
        }
        if (rooms.failed && path.approaching) {
          failed = true;
          path.exit();
        }
        // Speech can begin outside and finish after crossing the threshold.
        // The caption also covers the short lead-in before the audio starts.
        update.reaction.voice = reduce ? undefined : speech?.phrase;
        release = reduce
          ? 0
          : speech?.subtitle
            ? 0.32
            : Math.max(0, release - dt);
        const view = path.tick(dt, reduce, rooms.loaded);
        const goal = walker.waypoints.at(-1);
        marker.visible = path.inside && !!goal;
        if (goal) marker.position.set(goal.x, deckY + 0.014, goal.z);
        // Keep the bridge worker alive while the eye aligns with the door.
        // A skip or reduced motion still shows the complete room immediately.
        if (!mounted && path.approaching) {
          if (!firstFrame && !path.aperture && !rooms.ready) rooms.advance(dt);
          if (path.aperture || rooms.ready) mounted = mount();
        }
        firstFrame = false;
        gates.seek(id, path.aperture);
        if (mounted?.dome) {
          shutters(path.aperture);
          lamp.fade(T.MathUtils.smoothstep(path.aperture, 0.16, 1));
        }
        subject.visible = true;
        // The outdoor rig is calibrated to the deck at -78 mm.
        subject.position.y = path.floor * (1 - deckY / roomFloor);
        traveller.updateWorldMatrix(true, false);
        update(
          walker,
          now,
          dt,
          reduce,
          undefined,
          path.inside ? walker : crossing,
        );
        settle = walker.speed > 0.04 ? 0.42 : Math.max(0, settle - dt);
        people.show(view, undefined, path.inside || path.floor > 0);
        daylight.advance(dt, reduce);
        return view;
      },
      dispose() {
        gates.seek(id, 0);
        mounted?.dispose();
        update.reaction.voice = undefined;
        path.dispose();
        marker.visible = false;
        directions.add(marker);
        subject.position.y = 0;
        traveller.updateWorldMatrix(true, false);
        indoors = undefined;
        laboratory = undefined;
        observatory = undefined;
        studio = undefined;
        compose(null);
      },
    };
  }
  function rotate(dx: number, dy: number) {
    guideCamera.release();
    approachVista = undefined;
    const factor = (0.0035 * prefs.sensitivity) / 100;
    if (indoors) {
      indoors.rotate(dx * factor, dy * factor * (prefs.inverted ? -1 : 1));
      return;
    }
    desiredYaw -= dx * factor;
    desiredPitch = T.MathUtils.clamp(
      desiredPitch + dy * factor * (prefs.inverted ? -1 : 1),
      -0.26,
      1.18,
    );
  }
  function moving() {
    return walker.dance.busy || movingWithoutDance();
  }
  function movingWithoutDance() {
    return !!(
      daylight.moving ||
      lens.moving ||
      walker.airborne ||
      walker.compression > 0 ||
      walker.locomotionActive ||
      walker.cooldown > 0 ||
      Math.abs(desiredYaw - walker.pose.yaw) > 0.0001 ||
      Math.abs(desiredPitch - pitch) > 0.0001
    );
  }
  function render(
    dt: number,
    now: number,
    reduce: boolean,
    staging?: { pose: () => void; steps: Footwork; view: T.Camera },
  ) {
    if (approachVista) {
      const distance = Math.hypot(
        walker.pose.x - approachVista.x,
        walker.pose.z - approachVista.z,
      );
      if (
        reduce ||
        walker.keys.size ||
        walker.stick.x ||
        walker.stick.z ||
        walker.dashing ||
        (!walker.goal && distance > 0.24)
      )
        approachVista = undefined;
      else if (distance < 6) {
        desiredPitch += (scenicPitch - desiredPitch) * (1 - Math.exp(-dt * 6));
        if (!walker.goal && Math.abs(desiredPitch - scenicPitch) < 0.001)
          approachVista = undefined;
      }
    }
    desiredYaw = guideCamera.step(walker, desiredYaw, dt, reduce);
    const aim = reduce ? 1 : 1 - Math.exp(-dt * 52);
    walker.pose.yaw += (desiredYaw - walker.pose.yaw) * aim;
    pitch += (desiredPitch - pitch) * aim;
    // Once below a pixel even on a tall display, land on the exact pose.
    // Otherwise microscopic changes invalidate the HUD and sector cache.
    if (Math.abs(desiredYaw - walker.pose.yaw) < 1e-6)
      walker.pose.yaw = desiredYaw;
    if (Math.abs(desiredPitch - pitch) < 1e-6) pitch = desiredPitch;
    walker.step(dt);
    update.moments.enabled = !staging && !indoors;
    const greet =
      update.moments.enabled &&
      !reduce &&
      !walker.striding &&
      !walker.airborne &&
      !walker.dance.busy &&
      !walker.dashing &&
      !walker.goal &&
      walker.speed < 0.05;
    woodland.advance(
      walker.pose,
      dt,
      reduce,
      greet ? walker.pose.heading : undefined,
    );
    update.moments.welcome = woodland.welcome;
    meadows.approach(woodland.local);
    meadowPressure =
      reduce || staging || woodland.local < 0
        ? 0
        : 1 - T.MathUtils.smoothstep(walker.altitude, 0.02, 0.39);
    const endpoint = walker.waypoints.at(-1);
    rooms.approach(walker.pose, endpoint);
    daylight.advance(dt, reduce);
    transit(dt, reduce);
    update.moments.whale.sighting = surfaceWhale(dt, reduce);
    glow.advance(dt, reduce);
    petals(dt, reduce);
    breeze(dt, reduce);
    pool(dt, reduce, walker.landed ? walker.pose : undefined);
    gates.update(undefined, dt, reduce);
    dashTrail(walker, dt, reduce);
    showPath(walker);
    showBeacon(walker, freePoint);
    const targetBoost =
      !reduce && !prefs.steady && walker.dashing && walker.speed > 1 ? 1 : 0;
    boost +=
      (targetBoost - boost) * (1 - Math.exp(-dt * (targetBoost ? 22 : 10)));
    // At the well a dash can carry the runner several metres before
    // the spring recovers. Widen only while looking out along a bridge.
    const { x, z, yaw } = walker.pose;
    const ux = Math.sin(yaw),
      uz = Math.cos(yaw);
    const radial = Math.hypot(x, z);
    const outward =
      T.MathUtils.smoothstep(
        -(x * ux + z * uz) / Math.max(radial, 1),
        0.55,
        1,
      ) *
      (1 - T.MathUtils.smoothstep(radial, 8.8, 13));
    const fov = 53 + (5 + 5 * outward) * boost;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    lens.step(dt, reduce);
    const reach = walkReach(camera.aspect, lens.value);
    update.moments.company = people.advance(
      staging?.steps.pose ?? walker.pose,
      dt,
      reduce,
      pitch,
      reach,
    );
    update(walker, now, dt, reduce, staging?.pose, staging?.steps);
    update.moments.enabled = false;
    // One type size per animation tick, even while the last GPU frame is
    // outstanding. Never make all the remaining fonts wait for the reveal.
    if (journalWork?.print && update.moments.preparingJournal && journalWork.print())
      journalWork.print = undefined;
    springs.advance(dt, reduce, walker, update.rig.limbs);
    marker.visible = !!walker.goal;
    if (endpoint)
      marker.position.set(
        endpoint.x,
        terrainHeight(endpoint.x, endpoint.z) - 0.04,
        endpoint.z,
      );
    // Retain the boots in frame at the closest setting. Keep the camera
    // above the deck even when looking up on a wide lens.
    const focus = walkFocus(reach);
    // Ease camera lift to zero velocity at takeoff and contact. Keep the
    // horizon stable in reduced-motion mode.
    const liftOff =
      reduce || prefs.steady ? 0 : walker.altitude * walker.altitude * 0.34;
    target.set(x, terrainHeight(x, z) + focus + liftOff, z);
    // Intersect the camera boom with inflated collider bounds. Shorten it
    // immediately on entry, ease back out once the obstruction clears.
    const limit = boomLimit(walker.pose, ux, uz, reach * Math.cos(pitch));
    distance =
      !Number.isFinite(distance) || reduce || limit <= distance
        ? limit
        : distance +
          (limit - distance) * (1 - Math.exp(-dt * (8 + 25 * outward * boost)));
    // A fast turn past the well can free several metres of camera arm.
    // Flag the fast part of the return separately from user input so
    // it won't reset the deadline for restoring full detail.
    recovering = limit - distance > 0.035;
    if (limit - distance < 0.0001) distance = limit;
    frameBoom(camera, target, ux, uz, distance, reach, pitch);
    camera.updateMatrixWorld();
    if (staging) target.copy(update.body.position).y += 1.28;
    people.show(
      staging?.view ?? camera,
      undefined,
      false,
      update.body.position,
    );
    motor(dt, reduce, walker.active === "core");
    return walker.active;
  }
  let sitter: T.Group | undefined;
  function compose(view: Viewfinder | null) {
    woodland.land();
    scene.fog = groundFog;
    update.express(view?.portrait?.expression ?? "calm");
    const snapshot = view?.portrait?.sitter;
    if (snapshot !== sitter) {
      sitter?.removeFromParent();
      sitter = snapshot;
      if (sitter) scene.add(sitter);
    }
    subject.visible = !sitter && !view?.well && (view?.subject ?? true);
    directions.visible = !view;
    if (view) {
      const lens = view.place(camera.aspect);
      view.portrait?.aimEyes(update.gaze);
      people.show(
        lens,
        undefined,
        !!sitter,
        subject.visible ? update.body.position : undefined,
        true,
      );
      return lens;
    }
    return camera;
  }
  // A second lens, not a second WebGL scene. No walking input, jump,
  // cooldown or route advances while the traveller is aboard.
  const windowView = new T.PerspectiveCamera(33, 1, 0.1, 300);
  windowView.rotation.order = "YXZ";
  const sight = new T.Vector3();
  function ride(tour: Tour, dt: number, reduce: boolean) {
    subject.visible = directions.visible = false;
    springs.reset(walker.stride);
    daylight.advance(dt, reduce);
    if (tour.scenic) {
      transit(dt, reduce);
      woodland.fly(dt, reduce);
      // Keep atmospheric separation at the horizon while letting the
      // central deck read clearly from the 100–130 m flight path.
      flightFog.color.copy(groundFog.color);
      flightFog.density = groundFog.density * 0.49;
      scene.fog = flightFog;
    } else transit(0, reduce, tour.angle);
    const playing = tour.snapshot().playing;
    if (playing) {
      surfaceWhale(dt, reduce);
      glow.advance(dt, reduce);
      petals(dt, reduce);
      breeze(dt, reduce);
      pool(dt, reduce);
      people.advance(walker.pose, dt, reduce);
      motor(dt, reduce, false);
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
    tour.eye(windowView.position);
    tour.aim(sight);
    windowView.lookAt(sight);
    windowView.rotation.y += tour.yaw;
    windowView.rotation.x = tour.tilt(windowView.rotation.x);
    windowView.updateMatrixWorld();
    people.show(windowView);
    return windowView;
  }
  let specimen: ReturnType<typeof relic> | undefined;
  function inspectLeaf() {
    subject.visible = directions.visible = false;
    return (specimen ??= relic(scene));
  }
  function enter(id: Pavilion, entry?: Leaf, topicCount?: number) {
    const site = zones.find((zone) => zone.id === id)!;
    const {
      common: { instrument, instrumentLayer },
      device: equipment,
    } = rooms.builders(id);
    const outsideLens = entryLens(camera, site);
    const lab =
      id === "lab" && indoors?.site.id === id ? laboratory : undefined;
    const detail = lab?.detail.panelView;
    const reference = detail?.tile === "graph" ? labPair : undefined;
    const seat =
      indoors?.site.id === id
        ? (detail?.camera ?? indoors.view).clone()
        : undefined;
    const lens = (t: number) => outsideLens(seat ? 1 : t);
    const table = lab?.table;
    table?.compare(reference);
    const scope = seat && id === "sky" ? observatory : undefined;
    const stand = seat && id === "desk" ? studio : undefined;
    if (stand && entry) stand.book.change(entry, 0, true);
    const mounted = table ?? scope ?? stand;
    const device = mounted ?? instrument(equipment, entry, topicCount);
    const focusOn = readingLens(site);
    const { base, axis } = socket(site);
    const orientation = new T.Quaternion().setFromAxisAngle(
      new T.Vector3(0, 1, 0),
      entranceYaw(site),
    );
    const optics =
      stand && seat && equipment.id === "desk"
        ? equipment.tools.lecternLens(seat, stand.model, orientation)
        : scope && seat && equipment.id === "sky"
          ? equipment.tools.observatoryLens(seat, scope.model, orientation)
          : table && seat && equipment.id === "lab"
            ? equipment.tools.benchLens(
                seat,
                table.model,
                base,
                axis,
                deployedReach,
                focusDepth.lab,
              )
            : undefined;
    if (!mounted) {
      device.root.position.copy(base);
      device.root.quaternion.copy(axis);
    }
    // The index docks at the interior worktop.
    const dock = new T.Vector3(0, 1.84, -0.88);
    dock.applyQuaternion(orientation).add(new T.Vector3(site.x, 0, site.z));
    const turn = orientation.clone().multiply(axis.clone().invert());
    const scale = 0.48;
    if (seat && !mounted) {
      device.root.position.copy(dock);
      device.root.quaternion.copy(orientation);
      device.root.scale.setScalar(scale);
    }
    function alignLens(
      view: T.PerspectiveCamera,
      progress: number,
      focus = 0,
      article = false,
    ) {
      if (!seat) return view;
      if (optics) return optics.align(view, progress, focus, article);
      const t = T.MathUtils.smoothstep(progress, 0, 1);
      view.position
        .sub(base)
        .applyQuaternion(turn)
        .multiplyScalar(scale)
        .add(dock)
        .lerp(seat.position, 1 - t);
      view.quaternion.premultiply(turn).slerp(seat.quaternion, 1 - t);
      if (progress < 1) {
        view.fov = T.MathUtils.lerp(seat.fov, view.fov, t);
        if (view.view?.enabled) view.view.offsetY *= t;
        view.updateProjectionMatrix();
      }
      view.updateMatrixWorld();
      return view;
    }
    if (!mounted) {
      if (seat) lamp.bind(device.root);
      scene.add(device.root);
    }
    const layer =
      id === "lab" || id === "sky" || id === "desk"
        ? instrumentLayer(scene, device.model)
        : null;
    directions.visible = false;
    if (seat) marker.visible = false;
    let seconds = 0;
    return {
      layer,
      reference,
      rotate: "rotate" in device ? device.rotate : optics!.rotate,
      imprint: device.book?.imprint,
      get turning() {
        return !!device.book?.turning;
      },
      change(leaf: Leaf, instant: boolean) {
        return device.book?.change(leaf, seconds, instant);
      },
      hit(x: number, y: number) {
        // A deep link can mount behind the library drawer. Its first tap
        // after dismissing the drawer may precede the first unpaused frame.
        // Resolve the deployed pose now, including every planet's world
        // transform, instead of raycasting into the assembly at the origin.
        device.update(1, seconds);
        device.model.updateWorldMatrix(true, true);
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2(x, y), alignLens(lens(1), 1));
        const hit = ray.intersectObject(device.model, true).find(visibleHit);
        if (!hit) return;
        const topic = hit.object.parent?.userData.topic;
        if (typeof topic === "number") return topic;
        return hit.object.parent?.name === "journal-article"
          ? "article"
          : "primary";
      },
      render(
        progress: number,
        dt: number,
        still: boolean,
        focus = 0,
        article = false,
        frame?: InstrumentFrame,
        sample?: InstrumentSample,
      ) {
        const view = lens(progress);
        article =
          article ||
          (id === "desk" && typeof sample === "object" && "read" in sample);
        // The bench can return to a magnified panel instead of the aisle.
        subject.visible = seat
          ? !detail && progress === 0
          : progress < 0.37 &&
            view.position.distanceToSquared(update.body.position) > 5.9;
        gates.update(id, dt, still || progress >= 0.41);
        if (progress < 1) {
          glow.advance(dt, still);
          petals(dt, still);
          breeze(dt, still);
        } else if (!still) seconds += dt;
        device.update(
          progress,
          seconds,
          focus,
          article,
          sample,
          frame && id === "sky"
            ? Math.max(3, 2.7 / frame.width, 1.87 / frame.height)
            : undefined,
          article && frame
            ? ((0.742 / 0.548) * view.aspect * frame.width) / frame.height
            : 1,
        );
        focusOn(view, focus, frame, article);
        alignLens(view, progress, focus, article);
        people.show(
          view,
          undefined,
          !!seat || progress > 0.37,
          subject.visible ? update.body.position : undefined,
        );
        return view;
      },
      dispose() {
        layer?.dispose();
        if (stand) stand.park();
        else if (scope) scope.park();
        else if (table) {
          table.compare();
          table.update(0, 0);
        } else {
          scene.remove(device.root);
          disposeScene(device.root);
        }
        compose(null);
      },
    };
  }
  function portrait(host: Host, height: number) {
    subject.visible = directions.visible = false;
    const view = people.frame(host, camera.aspect, height);
    return view;
  }
  function frame() {
    return new Viewfinder(
      camera,
      target,
      walkReach(camera.aspect, lens.value),
      pitch,
      update,
      walker.pose.yaw,
      distance,
    );
  }
  function arrive(pose: Pose, scenic = false) {
    guideCamera.release();
    approachVista = undefined;
    walker.relocate(pose);
    springs.reset(walker.stride);
    rooms.approach(walker.pose);
    desiredYaw = pose.yaw;
    pitch = desiredPitch = scenic
      ? scenicPitch
      : pose.z < -12 && Math.abs(pose.x) < 2 && Math.abs(pose.yaw) < 0.01
        ? -0.125
        : startingPitch;
    boost = 0;
    distance = Infinity;
    recovering = false;
  }
  function reset() {
    lens.reset();
    arrive(spawn);
  }
  return {
    walker,
    actor: update.rig,
    moments: update.moments,
    instrument,
    lightPiano,
    reaction: update.reaction,
    notice: update.notice,
    daylight,
    skyWeights: sky.uniforms.skyWeights,
    sunlight,
    prime: () => primeLand(renderer, scene, camera, land),
    cacheOutdoor,
    shaft(dt: number, reduce: boolean, progress: number, lens: T.Camera) {
      motor(dt, reduce, true, progress);
      // The walking lens stays parked. Cull against the travelling lens
      // before submitting the upper pass, even when the shaft fills it.
      people.advance(walker.pose, dt, reduce);
      people.show(lens, undefined, false, update.body.position);
    },
    compose,
    ride,
    enter,
    visitRoom,
    disposeRooms() {
      woodland.dispose();
      meadows.dispose();
      rooms.dispose();
    },
    get holdingDance() {
      return walker.dance.holdingPose && !movingWithoutDance();
    },
    get recovering() {
      return recovering;
    },
    get wetStep() {
      return springs.wet;
    },
    get nearPavilion() {
      return rooms.local;
    },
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
      approachVista = undefined;
      // Discard the guide's unpainted yaw when X cancels a route.
      // A manual pan has already released the guide and must finish.
      if (guideCamera.release()) desiredYaw = walker.pose.yaw;
    },
    moving,
  };
}
