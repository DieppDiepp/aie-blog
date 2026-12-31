const test = require("node:test");
const assert = require("node:assert/strict");
// Count scene submissions with real Three geometry. Skip texture rasterization and GPU work.
// This models a single visible mesh pass, not frame time, total VRAM or driver calls.
test("plaza stays within its opening mesh budget and can sleep again after an observatory visit", async (t) => {
  for (const key of ["document", "Path2D"]) {
    const original = Object.getOwnPropertyDescriptor(global, key);
    t.after(() => {
      if (original) Object.defineProperty(global, key, original);
      else delete global[key];
    });
  }
  const T = require("three"),
    noop = () => {},
    gradient = () => ({ addColorStop: noop });
  function paper() {
    const canvas = { width: 1, height: 1 };
    const ctx = new Proxy(
      {
        canvas,
        drawImage: (image) => (canvas.sourceBitmap = image),
        measureText: (s) => ({ width: String(s).length * 7 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createConicGradient: gradient,
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      },
      { get: (object, key) => object[key] ?? noop },
    );
    canvas.getContext = () => ctx;
    return canvas;
  }
  global.document = { createElement: paper };
  global.Path2D = class {
    constructor() {
      return new Proxy(this, { get: () => noop });
    }
  };
  t.mock.method(T.TextureLoader.prototype, "load", () => new T.Texture());
  const lib = (n) => require("./.compiled/" + n);
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(53, 16 / 9, 0.1, 200);
  // Count backing stores once even for repeated placements or views
  // into one buffer. This measures source geometry, not JS heap or VRAM.
  let outdoorBytes = 0;
  const parts = lib("parts");
  const bake = parts.bake;
  const measure = t.mock.method(parts, "bake", (root, layout, onMerged) => {
    if (onMerged) {
      const buffers = new Set();
      root.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry;
        for (const a of [g.index, ...Object.values(g.attributes)])
          if (a) buffers.add(a.array.buffer);
      });
      for (const buffer of buffers) outdoorBytes += buffer.byteLength;
    }
    return bake(root, layout, onMerged);
  });
  let painter;
  const source = lib("room-loader").roomLoader();
  const preferences = { ...lib("walk-options").defaults };
  const renderer = {};
  const city = lib("plaza").plaza(
    scene,
    cam,
    { ...lib("movement").spawn },
    "day",
    preferences,
    renderer,
    false,
    noop,
    noop,
    6,
    undefined,
    () => {
      if (!painter) throw new Error("Worker unavailable");
      return painter;
    },
    undefined,
    source,
  );
  measure.mock.restore();
  assert.ok(
    outdoorBytes > 0 && outdoorBytes <= 3650000,
    "outdoor tool bytes " + outdoorBytes,
  );
  const session = lib("chess-session").chessSession(
    scene,
    cam,
    { play: noop },
    noop,
    noop,
    noop,
  );
  city.render(0, 0, false);
  session.nearby(cam);
  await t.test("the first turn warms the board, distant piano, observatory and door leaves after paint", () => {
    const programs = [], reads = [], batches = [];
    let ready = false;
    const gl = { isContextLost: () => false, getProgramParameter: () => ready };
    Object.assign(renderer, {
      info: { programs },
      extensions: { has: () => true, get: () => ({ COMPLETION_STATUS_KHR: 1 }) },
      getContext: () => gl,
      compile(group, view, world) {
        assert.equal(view, cam);
        assert.equal(world, scene);
        batches.push(group.children);
        for (const mesh of group.children) {
          assert.ok(mesh.isMesh && mesh.parent !== group);
          programs.push({ getUniforms: () => reads.push(mesh) });
        }
      },
    });
    try {
      const gpu = { hasFrame: false, drained: false };
      const advance = () => city.cacheOutdoor(gpu, session);
      advance();
      assert.equal(batches.length, 0);
      gpu.hasFrame = true;
      advance();
      const planets = scene.getObjectByName("Parked planets");
      const lens = scene.getObjectByName("Observatory objective");
      assert.ok(planets?.isInstancedMesh && lens?.isMesh);
      const doors = scene.getObjectByName("Pavilion doors");
      assert.ok(doors?.isInstancedMesh);
      const expected = [
        session.caster, session.figures, city.instrument.caster, planets, lens, doors,
      ];
      assert.ok(session.figures.isInstancedMesh);
      assert.equal(batches.length, 1);
      const shore = batches[0].slice(expected.length);
      assert.equal(shore.length, 3);
      const [windows, story, cabin] = shore;
      const finish = [windows.material].flat()[0];
      assert.ok(finish.isMeshBasicMaterial && finish.alphaTest && finish.vertexColors);
      assert.match(story.name, /^Island story /);
      assert.equal(cabin.material.name, "Skyway cabin");
      expected.push(...shore);
      expected.forEach((obj, i) => assert.equal(batches[0][i], obj));
      gpu.drained = true;
      advance();
      ready = true;
      gpu.drained = false;
      advance();
      assert.equal(reads.length, 0);
      gpu.drained = true;
      for (let i = 0; i < expected.length; i++) {
        advance();
        assert.equal(reads.length, i + 1);
        assert.equal(reads[i], expected[i]);
      }
      advance();
      assert.equal(batches.length, 1);
    } finally {
      for (const key of Object.keys(renderer)) delete renderer[key];
    }
  });
  await t.test("a passing whale links before surfacing without work on busy or reduced frames", () => {
    const rig = new T.Scene();
    const view = new T.PerspectiveCamera(53, 760 / 442, 0.1, 200);
    const events = [], programs = [];
    const renderer = {
      info: { programs },
      extensions: { has: () => false },
      getContext: () => ({ isContextLost: () => false }),
      compile(batch, camera, scene) {
        assert.equal(camera, view);
        assert.equal(scene, rig);
        assert.equal(batch.children.length, 1);
        const [animal] = batch.children;
        assert.equal(animal.name, "Cloud whale");
        assert.ok(!animal.visible && animal.parent === rig);
        events.push("link");
        programs.push({ getUniforms: () => events.push("read") });
      },
    };
    const outside = lib("plaza").plaza(
      rig, view, { ...lib("movement").spawn }, "day", preferences, renderer, false, noop, noop,
    );
    const gpu = { hasFrame: true, drained: true };
    let now = 0;
    function tick(n, reduce) {
      for (let i = 0; i < n; i++) {
        outside.cacheOutdoor(gpu);
        outside.render(0.1, (now += 100), reduce);
      }
    }
    try {
      tick(25, true);
      tick(16, false);
      gpu.drained = false;
      tick(7, false);
      assert.deepEqual(events, []);
      gpu.drained = true;
      tick(1, false);
      assert.deepEqual(events, ["link"]);
      gpu.drained = false;
      tick(3, false);
      assert.deepEqual(events, ["link"]);
      gpu.drained = true;
      tick(25, false);
      assert.deepEqual(events, ["link", "read"]);
      assert.ok(rig.getObjectByName("Cloud whale").visible);
    } finally {
      outside.disposeRooms();
      lib("parts").disposeScene(rig);
    }
  });
  await t.test("first idle reading spreads the link, cover and upload across quiet frames", () => {
    const rig = new T.Scene();
    const view = new T.PerspectiveCamera(53, 760 / 442, 0.1, 200);
    const stages = [], programs = [];
    let ready = false;
    const gpu = { hasFrame: false, drained: false };
    const renderer = {
      info: { programs },
      extensions: { has: () => true, get: () => ({ COMPLETION_STATUS_KHR: 1 }) },
      getContext: () => ({ isContextLost: () => false, getProgramParameter: () => ready }),
      compile(group, camera, scene) {
        assert.equal(camera, view);
        assert.equal(scene, rig);
        assert.equal(group.children.length, 1);
        const [book] = group.children;
        assert.equal(book.name, "Pocket journal");
        assert.equal(book.visible, false);
        stages.push("link");
        programs.push({ getUniforms: () => stages.push("read") });
      },
      initTexture(map) {
        assert.equal(map, m.volume.material.map);
        stages.push("upload");
      },
    };
    const outside = lib("plaza").plaza(
      rig, view, { ...lib("movement").spawn }, "day", preferences, renderer, false, noop, noop,
    );
    const { walker, moments: m, actor } = outside;
    const entry = { slug: "intro", title: "AI Engineer Blog" };
    m.article = () => entry;
    let now = 0;
    const tick = (count) => {
      for (let i = 0; i < count; i++) outside.render(0.1, (now += 100), false);
    };
    const advance = () => outside.cacheOutdoor(gpu);
    try {
      outside.render(0, now, false);
      tick(64);
      assert.ok(!m.preparingJournal);
      tick(2);
      assert.ok(m.preparingJournal);
      advance();
      assert.equal(m.volume, undefined);
      gpu.hasFrame = true;
      advance();
      const book = m.volume;
      const map = book.material.map;
      const blank = map.version;
      assert.equal(book.parent, actor.body);
      assert.deepEqual(stages, ["link"]);
      assert.ok(!book.visible);
      // No further submissions while both fence slots are in use.
      tick(1);
      assert.equal(map.version, blank);
      tick(7);
      assert.equal(map.version, blank + 1);
      gpu.drained = true;
      advance();
      assert.deepEqual(stages, ["link"]);
      ready = true;
      advance();
      assert.deepEqual(stages, ["link", "read"]);
      // Walking out of the pose must not submit a late texture transfer.
      walker.stick.x = 1;
      tick(1);
      advance();
      assert.ok(!m.preparingJournal && !book.visible);
      assert.deepEqual(stages, ["link", "read"]);
      walker.stick.x = 0;
      tick(75);
      advance();
      advance();
      assert.deepEqual(stages, ["link", "read", "upload"]);
      assert.ok(!book.visible);
      tick(12);
      advance();
      assert.ok(book.visible && !m.preparingJournal);
      assert.equal(book, m.volume);
      assert.equal(map.version, blank + 1);
      assert.equal(stages.length, 3);
    } finally {
      outside.disposeRooms();
      lib("parts").disposeScene(rig);
    }
  });
  // Check actual imports before giving the simulated world its direct-link
  // kit. The expensive builders stay out of the first walking frame.
  for (const name of [
    "grand-piano",
    "concert",
    "recital",
    "room-kit",
    "room-interior",
    "room-paint",
    "library-carousel",
    "lectern",
    "lab-lift",
    "instrument",
    "astronomy/observatory",
  ]) {
    assert.ok(
      !require.cache[require.resolve("./.compiled/" + name)],
      name + " imported at spawn",
    );
  }
  await t.test(
    "resuming above the well links the far shore only after the first outdoor frame",
    () => {
      const rig = new T.Scene();
      const lens = new T.PerspectiveCamera(53, 760 / 442, 0.1, 200);
      const links = [], reads = [], batches = [];
      const renderer = {
        info: { programs: links },
        extensions: { has: () => false },
        getContext: () => ({ isContextLost: () => false }),
        compile(group, view, world) {
          assert.equal(view, lens);
          assert.equal(world, rig);
          const batch = group.children;
          batches.push(batch);
          for (const obj of batch) {
            assert.ok(obj.isMesh && obj.parent !== group);
            links.push({ getUniforms: () => reads.push(obj) });
          }
        },
      };
      const yaw = 0.974;
      const outside = lib("plaza").plaza(
        rig, lens, { x: -6.43, z: -4.36, yaw, heading: Math.PI + yaw },
        "day", preferences, renderer, true, noop, noop,
      );
      try {
        const gpu = { hasFrame: false, drained: false };
        outside.cacheOutdoor(gpu);
        outside.render(0, 0, true);
        rig.updateMatrixWorld();
        rig.onBeforeRender(renderer, rig, lens);
        assert.equal(batches.length, 0);
        assert.ok(lens.matrixWorld.elements[9] > 0.7);
        gpu.hasFrame = true;
        for (let i = 0; i < 12; i++) outside.cacheOutdoor(gpu);
        assert.equal(batches.length, 1);
        const batch = batches[0];
        assert.ok(batch.length <= 8);
        const gates = rig.getObjectByName("Pavilion doors");
        assert.ok(!gates.visible && !gates.count && batch.includes(gates));
        assert.ok(batch.some((o) => o.name.startsWith("Treeline ") && !o.count));
        assert.ok(batch.some((o) => o.name.startsWith("Island story ") && !o.visible));
        const finishes = batch.flatMap((o) => o.material);
        for (const name of ["Floating crags", "Island gardens", "Skyway cabin"])
          assert.ok(finishes.some((m) => m.name === name), name);
        assert.ok(finishes.some((m) => m.isMeshBasicMaterial && m.alphaTest && m.vertexColors));
        assert.equal(reads.length, 0);
        gpu.drained = true;
        for (let i = 0; i < batch.length; i++) {
          outside.cacheOutdoor(gpu);
          assert.equal(reads.length, i + 1);
        }
        outside.cacheOutdoor(gpu);
        assert.equal(batches.length, 1);
        assert.deepEqual(reads, batch);
      } finally {
        outside.disposeRooms();
        lib("parts").disposeScene(rig);
      }
    },
  );
  await t.test(
    "restoring a doorway starts one painter before the first frame and cancels on return",
    () => {
      const doors = lib("zones").zones;
      const desk = doors.find((z) => z.id === "desk");
      const requests = [];
      let stopped = 0;
      const worker = {
        postMessage({ id }) {
          requests.push(id);
        },
        terminate() {
          stopped++;
        },
      };
      const inside = new T.Scene();
      const kits = [];
      const stub = {
        current: () => undefined,
        load(id) {
          kits.push(id);
          return new Promise(() => {});
        },
      };
      const restored = lib("plaza").plaza(
        inside,
        new T.PerspectiveCamera(56, 1.6, 0.1, 200),
        lib("atlas").landing(desk),
        "day",
        preferences,
        {},
        false,
        noop,
        noop,
        6,
        undefined,
        () => worker,
        undefined,
        stub,
      );
      try {
        assert.deepEqual(requests, ["desk"]);
        restored.render(0, 0, false);
        assert.deepEqual(requests, ["desk"]);
        assert.deepEqual(kits, ["desk"]);
        assert.equal(stopped, 0);
        restored.reset();
        assert.equal(stopped, 1);
        assert.equal(worker.onmessage, null);
      } finally {
        restored.disposeRooms();
        lib("parts").disposeScene(inside);
      }
      assert.equal(stopped, 1);
    },
  );
  await t.test(
    "the first bridge loads only its device alongside the shared room code",
    async () => {
      const equipment = {
        desk: ["lectern", "journal"],
        sky: ["astronomy/observatory", "astronomy/foyer"],
        lab: ["lab-instrument", "lab-bench", "lab-lift", "lab-table"],
        plaza: ["library-carousel"],
      };
      const visited = new Set();
      let shared;
      for (const id of Object.keys(equipment)) {
        assert.equal(source.current(id), undefined);
        const pending = source.load(id);
        assert.equal(pending, source.load(id));
        const kit = await pending;
        assert.equal(kit.device.id, id);
        assert.equal(kit, source.current(id));
        shared ??= kit.common;
        assert.equal(kit.common, shared);
        visited.add(id);
        for (const [site, names] of Object.entries(equipment)) {
          for (const name of names)
            assert.equal(
              !!require.cache[require.resolve("./.compiled/" + name)],
              visited.has(site),
              id + " -> " + name,
            );
        }
      }
    },
  );

  t.after(() => {
    city.disposeRooms();
    session.dispose();
    lib("parts").disposeScene(scene);
  });
  function estimate(view) {
    scene.updateMatrixWorld(true);
    view.updateMatrixWorld(true);
    scene.onBeforeRender(null, scene, view);
    const f = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        view.projectionMatrix,
        view.matrixWorldInverse,
      ),
    );
    let draws = 0,
      tris = 0,
      bytes = 0;
    const seen = new Set();
    scene.traverseVisible((o) => {
      if (!o.isMesh || (o.frustumCulled && !f.intersectsObject(o))) return;
      const g = o.geometry;
      const n = Array.isArray(o.material)
        ? g.groups.reduce((s, p) => s + p.count, 0)
        : Math.min(g.drawRange.count, (g.index ?? g.attributes.position).count);
      draws += Array.isArray(o.material) ? g.groups.length : 1;
      tris += (n / 3) * (o.isInstancedMesh ? o.count : 1);
      for (const a of [
        ...Object.values(g.attributes),
        g.index,
        ...Object.values(g.morphAttributes).flat(),
        o.instanceMatrix,
        o.instanceColor,
      ]) {
        // Several shadow attributes are views of one GPU allocation.
        const buffer = a?.isInterleavedBufferAttribute ? a.data : a;
        if (buffer && !seen.has(buffer)) {
          seen.add(buffer);
          bytes += buffer.array.byteLength;
        }
      }
    });
    return { draws, tris, bytes };
  }

  await t.test(
    "static plaza batches reuse their local matrices while the moving gimbals carry their children",
    (t) => {
      const update = t.mock.method(T.Object3D.prototype, "updateMatrix");
      scene.updateMatrixWorld();
      update.mock.resetCalls();
      scene.updateMatrixWorld();
      const calls = update.mock.callCount();
      assert.ok(
        calls > 0 && calls <= 52,
        "local transforms per scene pass " + calls,
      );
      for (const name of [
        "Skyship hull",
        "Island drives",
        "Bridge spars",
        "Skyship falls",
        "Station superstructure",
        "Pavilion doors",
        "Landing inlays",
        "Lily pool",
        "Garden koi",
        "Plaza petals",
        "Archive clutch",
      ]) {
        const item = scene.getObjectByName(name);
        assert.equal(item.matrixAutoUpdate, false, name);
        assert.ok(
          item.matrixWorld.equals(
            new T.Matrix4().compose(item.position, item.quaternion, item.scale),
          ),
          name,
        );
      }
      const race = scene.getObjectByName("Archive inner race");
      const child = race.children[0];
      const before = child.matrixWorld.clone(),
        angle = race.rotation.y;
      try {
        race.rotation.y += 0.3;
        scene.updateMatrixWorld();
        assert.ok(!before.equals(child.matrixWorld));
        const expected = new T.Matrix4()
          .compose(child.position, child.quaternion, child.scale)
          .premultiply(race.matrixWorld);
        assert.ok(child.matrixWorld.equals(expected));
      } finally {
        race.rotation.y = angle;
        scene.updateMatrixWorld();
      }
    },
  );

  await t.test(
    "an unchanged walking lens reuses hull and island clipping until the next turn",
    (t) => {
      const boxes = t.mock.method(T.Frustum.prototype, "intersectsBox");
      const view = cam.clone();
      view.updateMatrixWorld();
      const draw = () => scene.onBeforeRender(null, scene, view);
      draw();
      const first = boxes.mock.callCount();
      assert.ok(first > 0);
      for (let j = 0; j < 60; j++) draw();
      assert.equal(boxes.mock.callCount(), first);
      view.rotateY(0.37);
      view.updateMatrixWorld();
      draw();
      assert.ok(boxes.mock.callCount() > first);
    },
  );

  const shadows = scene
    .getObjectsByProperty("isMesh", true)
    .filter((o) => o.material?.uniforms?.shadowAxis);
  assert.equal(shadows.length, 2);
  const floor = scene
    .getObjectsByProperty("isMesh", true)
    .find((o) => o.renderOrder === 90);
  // The heavy gallery shader should see the depth of the walking floor.
  // Keep opaque hull sections before the sky dome, but leave the water
  // transparent so it can still blend over the cloud layer.
  const sky = scene.children.find((o) => o.isMesh && o.renderOrder === 100);
  const surface = Array.isArray(floor.material)
    ? floor.material[0]
    : floor.material;
  assert.ok(sky && surface.depthWrite && !surface.transparent);
  for (const name of ["Skyship hull", "Bridge spars", "Island drives"]) {
    const ship = scene.getObjectByName(name);
    assert.ok(!ship.material.transparent && ship.material.depthTest);
    assert.ok(
      ship.renderOrder > floor.renderOrder &&
        ship.renderOrder < sky.renderOrder,
    );
  }
  assert.ok(scene.getObjectByName("Skyship falls").material.transparent);
  await t.test("all 50 lanterns keep their amber edges through the outdoor bake", () => {
    const { lanternY } = lib("rail-contact");
    const point = new T.Vector3();
    let batches = 0, lower = 0, upper = 0;
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m.isMeshBasicMaterial || !m.vertexColors || m.color.getHex() !== 0xfff4bf) return;
      batches++;
      const { position, color } = o.geometry.attributes;
      assert.equal(color.count, position.count);
      for (let i = 0; i < position.count; i++) {
        if (color.getZ(i) === 1) continue;
        point.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
        const height = point.y - lanternY;
        assert.ok(Math.abs(Math.abs(height) - 0.118) < 0.002, "tinted an unrelated light");
        if (height < 0) lower++;
        else upper++;
      }
    });
    assert.equal(batches, 1);
    assert.equal(lower, 50 * 4);
    assert.equal(upper, 50 * 4);
  });

  await t.test(
    "one packed glazing draw keeps the gallery, dome and rail separate in the shared atlas",
    () => {
      const panes = scene
        .getObjectsByProperty("isMesh", true)
        .filter((m) => m.material?.name === "Station glazing");
      assert.equal(panes.length, 3);
      const fixed = panes.find((m) => m.parent === floor.parent);
      const { uv, normal, position } = fixed.geometry.attributes;
      assert.ok(normal.array instanceof Int16Array && normal.normalized);
      assert.ok(position.array instanceof Int16Array && position.normalized);
      const profiles = new Set();
      let bytes = 0;
      for (const mesh of panes) {
        assert.equal(mesh.material, fixed.material);
        assert.equal(
          mesh.material.uniforms.skyAtlas,
          sky.material.uniforms.skyAtlas,
        );
        assert.equal(
          mesh.material.uniforms.skyWeights,
          sky.material.uniforms.skyWeights,
        );
        const g = mesh.geometry;
        assert.ok(g.attributes.uv.array instanceof Uint8Array);
        assert.equal(g.attributes.uv.normalized, false);
        for (const a of [g.index, ...Object.values(g.attributes)])
          bytes += a.array.byteLength;
      }
      for (let i = 0; i < uv.count; i++) {
        const v = uv.getY(i);
        assert.ok(v <= 192 || [200, 216, 224, 240, 242, 254].includes(v));
        profiles.add(
          v <= 192
            ? "roof"
            : v < 224
              ? "gallery"
              : v < 242
                ? "guard"
                : "bridge",
        );
      }
      assert.equal(profiles.size, 4);
      assert.ok(bytes < 44000);
    },
  );
  await t.test(
    "both faces of every glass windbreak fit between the curb and the palm rest",
    () => {
      const { gripY, gripRadius, gripOffset, postInset, spans } =
        lib("rail-contact");
      const mesh = floor.parent.children.find(
        (o) => o.material?.name === "Station glazing",
      );
      const ray = new T.Raycaster();
      const { start: old, count } = mesh.geometry.drawRange;
      mesh.geometry.setDrawRange(0, Infinity);
      try {
        for (const { x, z, half, start, length } of lib("archipelago")
          .bridges) {
          const n = spans(length);
          for (const side of [-1, 1]) {
            const outward = new T.Vector3(z * side, 0, -x * side);
            const rail = half + gripOffset;
            for (let j = 0; j < n; j++) {
              const along =
                start + postInset + ((j + 0.37) * (length - 2 * postInset)) / n;
              const center = new T.Vector3(
                x * along,
                0.45,
                z * along,
              ).addScaledVector(outward, rail);
              for (const face of [-1, 1]) {
                ray.ray.origin
                  .copy(center)
                  .addScaledVector(outward, 0.25 * face);
                ray.ray.direction.copy(outward).multiplyScalar(-face);
                ray.far = 0.5;
                const hits = ray.intersectObject(mesh);
                assert.equal(hits.length, 1);
                assert.ok(hits[0].point.distanceTo(center) < 0.005);
                assert.ok(hits[0].uv.y >= 242 && hits[0].uv.y <= 254);
                const bay = hits[0].uv.x / 8;
                // Plane +X maps to -Z along each bridge.
                assert.ok(Math.abs(bay - 4 * (n - j - 0.37)) < 0.01);
                for (const y of [0, gripY - gripRadius]) {
                  ray.ray.origin.y = y;
                  assert.equal(ray.intersectObject(mesh).length, 0);
                }
              }
            }
          }
        }
      } finally {
        mesh.geometry.setDrawRange(old, count);
      }
    },
  );
  const tiles = surface.map;
  assert.ok(tiles);
  for (const patch of shadows) {
    assert.equal(patch.material.uniforms.paving.value, tiles);
    const { fragmentShader, uniforms } = patch.material;
    assert.ok(fragmentShader.includes("alpha*onDeck(alpha)"));
    assert.ok(fragmentShader.includes("textureGrad(paving,pavingUV,dx,dy)"));
    assert.equal(uniforms.sunStrength, city.sunlight.strength);
  }
  // Lighting changes are shared across both patches, including
  // stationary crew whose instance data can stay asleep.
  const crewPatch = shadows.find((m) => m.geometry.attributes.shadowBounds);
  const poses = crewPatch.geometry.attributes.shadowBounds.data;
  const previous = poses.version;
  for (const [period, strength] of [
    ["dusk", 0.89],
    ["night", 0.07],
    ["day", 1],
  ]) {
    city.daylight.choose(period);
    city.daylight.advance(1, true);
    for (const m of shadows)
      assert.ok(
        Math.abs(m.material.uniforms.sunStrength.value - strength) < 1e-6,
      );
    assert.equal(poses.version, previous);
  }
  await t.test(
    "a camera turn leaves baked island transforms alone and explicit parent updates still reach them",
    (t) => {
      const land = floor.parent;
      scene.updateMatrixWorld();
      const samples = land.children.map((o) => ({
        o,
        original: o.matrixWorld.clone(),
        write: t.mock.method(o.matrixWorld, "multiplyMatrices"),
        compose: t.mock.method(o, "updateMatrix"),
      }));
      const original = land.position.clone();
      try {
        cam.rotateY(0.12);
        scene.updateMatrixWorld();
        cam.rotateY(-0.12);
        for (const { o, write, compose, original } of samples) {
          assert.equal(write.mock.callCount(), 0);
          assert.equal(compose.mock.callCount(), 0);
          assert.ok(o.matrixWorld.equals(original));
        }
        land.position.y += 0.5;
        land.updateMatrix();
        scene.updateMatrixWorld();
        for (const { o, write, original } of samples) {
          assert.equal(write.mock.callCount(), 1);
          assert.ok(
            Math.abs(o.matrixWorld.elements[13] - original.elements[13] - 0.5) <
              1e-9,
          );
        }
      } finally {
        land.position.copy(original);
        land.updateMatrix();
        scene.updateMatrixWorld();
      }
    },
  );
  await t.test(
    "changing the viewing lens restores the shoal before the first visible frame",
    () => {
      const fish = scene.getObjectByName("Garden koi"),
        away = cam.clone();
      away.position.set(0, 2, 18);
      away.lookAt(0, 2, 30);
      estimate(away);
      assert.equal(fish.visible, false);
      const version = fish.instanceMatrix.version;
      city.render(1 / 60, 17, false);
      assert.equal(fish.instanceMatrix.version, version);
      estimate(cam);
      assert.equal(fish.visible, true);
      assert.equal(fish.instanceMatrix.version, version + 1);
    },
  );
  await t.test(
    "the hill mechanisms run from the plaza before a local forest loads and pause in reduced motion",
    () => {
      const shaders = ["lab", "plaza", "sky", "desk"].map((id) => {
        const mesh = scene.getObjectByName("Island story " + id);
        const shader = { ...T.ShaderLib.lambert, uniforms: {} };
        mesh.material.onBeforeCompile(shader, {});
        assert.ok(shader.uniforms.plazaDepth && shader.uniforms.gardenFocus);
        assert.match(shader.vertexShader, /hillRotate/);
        return shader.uniforms;
      });
      const { millTurn, groveWind, hillLeaf } = shaders[0];
      for (const uniforms of shaders) {
        assert.equal(uniforms.groveWind, groveWind);
        assert.equal(uniforms.millTurn, millTurn);
        assert.equal(uniforms.meadowStep, shaders[0].meadowStep);
        assert.equal(uniforms.hillLeaf.value, hillLeaf.value);
      }
      const then = groveWind.value,
        before = millTurn.value.clone();
      city.render(1 / 60, 34, false);
      assert.ok(groveWind.value > then);
      assert.ok(!millTurn.value.equals(before));
      const paused = groveWind.value,
        still = millTurn.value.clone();
      city.render(1 / 60, 51, true);
      assert.equal(groveWind.value, paused);
      assert.ok(millTurn.value.equals(still));
    },
  );
  await t.test(
    "the overhead guide stays in the walking batch and releases its extra bounds at spawn",
    () => {
      const { hosts, meeting } = lib("crew");
      const { bot, body } = city.actor;
      const mesh = body.getObjectByName("Traveller tailoring");
      const { boundingSphere: bounds, index } = mesh.geometry;
      const center = new T.Vector3();
      const initial = bounds.radius;
      for (const host of hosts) {
        city.arrive(lib("atlas").landing(meeting(host)));
        city.render(0, 0, true);
        assert.ok(bot.position.y > 2.45);
        const saved = { ...city.walker.pose };
        city.rotate(0, 480);
        city.render(0, 0, true);
        body.localToWorld(center.copy(bounds.center));
        assert.ok(bounds.radius >= center.distanceTo(bot.position) + 0.31);
        assert.ok(bounds.radius > initial);
        assert.deepEqual(city.walker.pose, saved);
        assert.equal(mesh.geometry.index, index);
        city.reset();
        city.render(0, 0, true);
        assert.equal(bounds.radius, initial);
        assert.equal(bot.position.y, 1.557);
      }
    },
  );
  await t.test(
    "only a visible, grounded traveller parts the meadow and hidden portraits leave no imprint",
    () => {
      const shader = { ...T.ShaderLib.lambert, uniforms: {} };
      const story = scene.getObjectByName("Island story lab");
      story.material.onBeforeCompile(shader, {});
      const step = shader.uniforms.meadowStep.value;
      const focus = shader.uniforms.gardenFocus.value;
      const observe = (view = cam) => {
        scene.onBeforeRender(null, scene, view);
        return step.z;
      };
      const point = lib("island-paths").vistas[0];
      city.arrive(lib("atlas").landing(point));
      city.render(0, 0, false);
      assert.equal(observe(), 1);
      assert.equal(step.x, city.walker.pose.x);
      assert.equal(step.y, city.walker.pose.z);
      const floor = lib("terrain").terrainHeight(step.x, step.y);
      assert.ok(Math.abs(step.w - floor + 0.07) < 0.01);
      const photo = city.frame();
      photo.subject = false;
      assert.equal(observe(city.compose(photo)), 0);
      assert.equal(focus.lengthSq(), 0);
      assert.equal(step.lengthSq(), 0);
      assert.equal(observe(city.compose(null)), 1);
      assert.ok(focus.z > 0.1);
      city.render(1 / 60, 17, true);
      assert.equal(observe(), 0);
      assert.ok(city.walker.jump());
      city.render(1 / 60, 34, false);
      assert.ok(observe() > 0 && step.z < 1);
      for (let i = 0; i < 9; i++) city.render(1 / 60, 51 + i * 17, false);
      assert.equal(observe(), 0);
      assert.ok(step.w > floor + 0.3);
      city.reset();
      city.render(0, 0, false);
      assert.equal(observe(), 0);
    },
  );
  // Grazing the edge of an island must not toggle detail every time
  // the player turns. A distant island stays at silhouette density.
  await t.test(
    "scenic jumps frame the landmarks, reserve the nearby meadow and freeze for photos",
    () => {
      const { vistas } = lib("island-paths");
      for (const a of [16 / 9, 390 / 844]) {
        cam.aspect = a;
        cam.updateProjectionMatrix();
        for (const point of vistas) {
          const pose = lib("atlas").landing(point);
          city.arrive(pose, true);
          city.render(0, 0, true);
          estimate(cam);
          const p = point.vista.anchor;
          const mesh = scene.getObjectByName("Island story " + p.site);
          const g = mesh.geometry;
          assert.ok(mesh.visible);
          const end = g.drawRange.start + g.drawRange.count;
          // Even with the side hills trimmed, the central structure and
          // all its moving parts must remain in range.
          assert.ok(g.drawRange.start < g.userData.shadowCount);
          if (p.site === "desk") {
            const { drift } = lib("hill-motion").hillPart;
            const color = g.attributes.color.array;
            let petals = 0;
            for (let i = g.userData.farCount; i < end; i++)
              if (color[g.index.getX(i) * 4 + 3] === drift) petals++;
            assert.equal(petals, 72 * 6);
          } else assert.equal(end, g.index.count);
          assert.ok(end > g.userData.farCount && end <= g.index.count);
          // The full scene ratio, including the separately loaded
          // ground cover, is checked in woodland.cjs.
          assert.ok(
            g.userData.farCount > 0 && g.userData.farCount < g.index.count,
          );
          const focus = new T.Vector3(p.x, p.height + 5, p.z).project(cam);
          assert.ok(Math.abs(focus.x) < 0.06 && Math.abs(focus.y) < 0.5);
          const photo = city.frame().place(a);
          assert.ok(photo.quaternion.angleTo(cam.quaternion) < 1e-5);
          const foot = new T.Vector3(
            pose.x,
            lib("terrain").terrainHeight(pose.x, pose.z) - 0.07,
            pose.z,
          ).project(cam);
          assert.ok(Math.abs(foot.y) < 0.86);
          for (const other of vistas) {
            if (other === point) continue;
            const far = scene.getObjectByName(
              "Island story " + other.vista.anchor.site,
            ).geometry;
            assert.ok(
              far.drawRange.start + far.drawRange.count <=
                far.userData.farCount,
            );
          }
        }
      }
      cam.aspect = 16 / 9;
      cam.updateProjectionMatrix();
      city.reset();
      city.render(0, 0, false);
    },
  );
  await t.test(
    "the elder retains branch tips and stable shadows across distant views and zoom",
    () => {
      const mesh = scene.getObjectByName("Elder wood");
      const g = mesh.geometry;
      const attr = g.index;
      const version = attr.version;
      const centre = new T.Vector3().setFromMatrixPosition(mesh.matrixWorld);
      const eye = new T.PerspectiveCamera(53, 16 / 9, 0.1, 300);
      function sample(distance, zoom = 1) {
        eye.position.copy(centre);
        eye.position.z += distance;
        eye.lookAt(centre);
        eye.zoom = zoom;
        eye.updateProjectionMatrix();
        estimate(eye);
        assert.ok(mesh.visible);
        assert.equal(g.index, attr);
        assert.equal(attr.version, version);
        return { ...g.drawRange };
      }
      const far = sample(60);
      const close = sample(28);
      assert.ok(far.count > 0 && far.count <= close.count * 0.62);
      assert.equal(close.start, 0);
      assert.equal(close.count, far.start);
      assert.equal(far.start + far.count, attr.count);
      const nearVertices = new Set(attr.array.subarray(0, far.start));
      for (const i of attr.array.subarray(far.start))
        assert.ok(nearVertices.has(i));
      assert.deepEqual(sample(35), close);
      assert.deepEqual(sample(42), far);
      assert.deepEqual(sample(35), far);
      assert.deepEqual(sample(60, 3), close);
      assert.deepEqual(sample(60), far);
      const pass = lib("sun-pass").sunPass(
        floor.parent,
        surface,
        new T.Vector2(),
      );
      try {
        assert.deepEqual(g.drawRange, close);
        assert.ok(pass.scene.children.some((o) => o.geometry === g));
      } finally {
        pass.release();
      }
      assert.deepEqual(g.drawRange, far);
      assert.ok(g.attributes.normal.array instanceof Int8Array);
      assert.ok(g.attributes.normal.normalized);
      // Compare every skipped, packed triangle to the actual frustum,
      // including tall forks that cross several height bands.
      const vertices = Array.from(
        { length: g.attributes.position.count },
        (_, i) =>
          new T.Vector3()
            .fromBufferAttribute(g.attributes.position, i)
            .applyMatrix4(mesh.matrixWorld),
      );
      const box = new T.Box3();
      for (const aspect of [16 / 9, 390 / 844]) {
        eye.aspect = aspect;
        eye.updateProjectionMatrix();
        let submitted = 0;
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8;
          eye.position.set(
            centre.x + 6 * Math.sin(a),
            2.6,
            centre.z + 6 * Math.cos(a),
          );
          eye.rotation.set(0.04 + ((i % 3) - 1) * 0.32, a, 0, "YXZ");
          estimate(eye);
          assert.ok(mesh.visible);
          const { start, count } = g.drawRange;
          assert.ok(count > 0 && start + count <= far.start);
          assert.equal(g.groups.length, 1);
          submitted += count;
          const frustum = new T.Frustum().setFromProjectionMatrix(
            new T.Matrix4().multiplyMatrices(
              eye.projectionMatrix,
              eye.matrixWorldInverse,
            ),
          );
          for (let j = 0; j < far.start; j += 3) {
            if (j >= start && j < start + count) continue;
            box.makeEmpty();
            for (let k = 0; k < 3; k++)
              box.expandByPoint(vertices[attr.getX(j + k)]);
            assert.equal(frustum.intersectsBox(box), false);
          }
        }
        assert.ok(
          submitted / (16 * far.start) < 0.68,
          "unclipped tree " + aspect,
        );
      }
      assert.equal(attr.version, version);
    },
  );
  await t.test("orange fins reuse the brushed wall program in the opening view", () => {
    const finishes = new Map();
    scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const mat of [o.material].flat()) {
        if (mat.isMeshStandardMaterial && mat.vertexColors)
          finishes.set(mat.color.getHex(), mat);
      }
    });
    const orange = finishes.get(0xd46022);
    const copper = finishes.get(0xb87940);
    assert.ok(orange && copper && orange !== copper);
    assert.equal(orange.customProgramCacheKey(), copper.customProgramCacheKey());
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    orange.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.brushedMetal.value, true);
    assert.ok(shader.uniforms.strata.value.isTexture);
  });
  function checkOpening() {
    // Even a prolonged stop at spawn must leave the offscreen pieces unbuilt.
    for (let i = 0; i < 15; i++)
      assert.equal(session.nearby(cam, false, city.walker.pose), false);
    scene.traverse((node) => {
      if (node.userData.square) assert.equal(node.children.length, 0);
    });
    const { draws, tris, bytes } = estimate(cam);
    assert.ok(
      draws > 0 && draws <= (cam.aspect > 1 ? 76 : 66),
      "visible mesh draws " + draws,
    );
    assert.ok(
      tris > 0 && tris <= (cam.aspect > 1 ? 125000 : 91000),
      "triangles " + tris,
    );
    assert.ok(bytes > 0 && bytes <= 4600000, "visible geometry bytes " + bytes);
    assert.equal(city.moving(), false);
    assert.equal(scene.getObjectsByProperty("isPointLight", true).length, 1);
  }
  assert.ok(!scene.getObjectByName("Meridian pinions"));
  checkOpening();
  cam.aspect = 9 / 16;
  cam.updateProjectionMatrix();
  checkOpening();
  await t.test(
    "direct links reuse the room module without a bridge or a parked interior",
    async () => {
      const before = { ...city.walker.pose };
      const n = scene.children.length;
      for (const { id } of lib("zones").zones.filter(
        (site) => site.id !== "core",
      )) {
        assert.equal(await source.load(id), source.current(id));
        const visit = city.enter(
          id,
          {
            entry: { slug: "local", title: "Visit", minutes: 1 },
            number: 1,
            direction: 1,
          },
          6,
        );
        try {
          const view = visit.render(1, 0, true);
          assert.ok(view.matrixWorld.elements.every(Number.isFinite));
          assert.ok(estimate(view).draws > 0);
          assert.equal(city.nearPavilion, false);
          assert.equal(scene.getObjectByName("print"), undefined);
        } finally {
          visit.dispose();
        }
        assert.equal(scene.children.length, n);
        assert.deepEqual(city.walker.pose, before);
      }
    },
  );
  const pose = { ...city.walker.pose };
  const room = city.visitRoom("sky", undefined, () => []);
  try {
    assert.ok(!scene.getObjectByName("Meridian pinions"));
    room.path.skip();
    const view = room.render(100, 1 / 60, true);
    assert.ok(scene.getObjectByName("Meridian pinions"));
    assert.ok(estimate(view).draws > 0);
    assert.equal(scene.getObjectsByProperty("isPointLight", true).length, 1);
    room.path.exit();
    room.render(200, 1 / 60, true);
  } finally {
    room.dispose();
  }
  city.render(0, 244, true);
  session.nearby(cam);
  assert.deepEqual(city.walker.pose, pose);
  assert.ok(!scene.getObjectByName("Meridian pinions"));
  checkOpening();

  await t.test(
    "the boots alternate across each gate from rest and on return, without a held direction",
    () => {
      const w = city.walker;
      const [left, right] = city.actor.limbs.map(() => new T.Vector3());
      for (const site of lib("zones").zones.slice(1)) {
        city.arrive(lib("atlas").landing(site));
        city.render(0, 0, true);
        w.stop();
        const visit = city.visitRoom(site.id, undefined, () => []);
        try {
          let now = 0;
          const hz = site.id === "sky" || site.id === "desk" ? 30 : 120;
          const tick = () => visit.render((now += 1000 / hz), 1 / hz, false);
          for (const leaving of [false, true]) {
            if (leaving) {
              w.stop();
              for (let i = 0; i < hz / 2; i++) tick();
              visit.path.exit();
            }
            const surfaces = [];
            let lead = 0,
              changes = 0,
              gathered = 0,
              frames = 0;
            const done = () =>
              leaving ? visit.path.finished : visit.path.inside;
            for (let i = 0; i < 5 * hz && !done(); i++) {
              const { x, z, heading } = w.pose;
              const last = Math.floor(w.stride / Math.PI);
              tick();
              const step = Math.floor(w.stride / Math.PI);
              if (last !== step && w.speed > 0.4) {
                const ground = visit.footing(step);
                if (ground !== surfaces.at(-1)) surfaces.push(ground);
              }
              const turn = w.pose.heading - heading;
              assert.ok(
                Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * hz < 12,
                "doorway spin",
              );
              if (w.speed < 4) continue;
              const forward =
                (w.pose.x - x) * Math.sin(w.pose.heading) +
                (w.pose.z - z) * Math.cos(w.pose.heading);
              assert.ok(
                forward * hz > 0.95 * w.speed,
                "facing the direction of travel",
              );
              frames++;
              city.actor.limbs[0].boot.getWorldPosition(left);
              city.actor.limbs[1].boot.getWorldPosition(right);
              const ahead =
                (left.x - right.x) * Math.sin(w.pose.heading) +
                (left.z - right.z) * Math.cos(w.pose.heading);
              if (Math.abs(ahead) < 0.05 && Math.abs(left.y - right.y) < 0.035)
                gathered++;
              if (Math.abs(ahead) < 0.18) continue;
              if (lead && lead !== Math.sign(ahead)) changes++;
              lead = Math.sign(ahead);
            }
            const label = site.id + (leaving ? " exit" : " entry");
            assert.deepEqual(
              surfaces,
              leaving ? [site.id, "deck"] : ["deck", site.id],
              label + " footfalls",
            );
            assert.ok(done() && frames > hz * 0.45, label);
            assert.ok(changes >= 3, label + " lead changes " + changes);
            assert.ok(
              gathered < frames * 0.08,
              label + " feet together " + gathered + "/" + frames,
            );
          }
        } finally {
          visit.dispose();
        }
      }
      city.reset();
      city.render(0, 0, true);
    },
  );

  await t.test(
    "a doorway keeps lip sync through the last syllable and never parks on closed eyelids",
    () => {
      const site = lib("zones").zones.find((z) => z.id === "desk");
      city.arrive(lib("atlas").landing(site));
      city.render(0, 0, true);
      city.notice(null);
      const speech = { phrase: undefined, subtitle: "" };
      const visit = city.visitRoom("desk", undefined, () => [], speech);
      const rig = city.actor;
      let time = 0;
      const frame = (dt = 1 / 24, reduce = false) =>
        visit.render((time += dt * 1000), dt, reduce);
      try {
        city.reaction.voice = { line: "desk", progress: 0.2, mouth: 0.95 };
        visit.path.skip();
        frame();
        assert.ok(visit.path.inside && !visit.moving);
        assert.equal(
          city.reaction.voice,
          undefined,
          "discard the outdoor sample",
        );
        assert.equal(visit.expressive, false);
        const camera = visit.path.view.clone();
        // The caption arrives asynchronously, before the audio start time.
        speech.subtitle = "Cốc trà vẫn còn ấm.";
        frame(0);
        assert.ok(visit.expressive && !visit.moving);
        speech.phrase = { line: "desk", progress: 0.1, mouth: 1 };
        frame();
        assert.ok(rig.mood.w > 0.8);
        speech.phrase.mouth = 0;
        frame();
        assert.ok(rig.mood.w < 0.1);
        // Release during a vowel, as on mute. No indefinite idle animation.
        speech.phrase.mouth = 1;
        frame();
        speech.subtitle = "";
        speech.phrase = undefined;
        let frames = 0;
        while (visit.expressive && frames++ < 12) frame();
        assert.ok(frames > 0 && frames <= 10 && !visit.expressive);
        assert.ok(rig.mood.w < 0.01);
        // End a camera move mid-blink. Only the eyelids need to finish.
        for (let i = 0; i < 90 && !rig.gaze.z; i++) frame();
        assert.ok(rig.gaze.z && visit.expressive && !visit.moving);
        for (let i = 0; i < 7 && visit.expressive; i++) frame();
        assert.equal(rig.gaze.z, 0);
        assert.ok(!visit.expressive && !visit.moving);
        assert.deepEqual(visit.path.view.matrixWorld, camera.matrixWorld);
        speech.subtitle = "Giọng nói";
        speech.phrase = { line: "desk", progress: 0.6, mouth: 1 };
        frame(1 / 60, true);
        assert.ok(!visit.expressive && !visit.moving);
        assert.equal(rig.mood.w, 0);
        visit.path.exit();
        frame(0, true);
      } finally {
        visit.dispose();
        city.reset();
        city.render(0, 0, true);
      }
    },
  );

  // Indoor rendering can sleep once the traveller, doors, camera and
  // daylight blend have settled.
  for (const [id, aspect] of [
    ["desk", 16 / 9],
    ["lab", 9 / 16],
    ["plaza", 16 / 9],
    ["sky", 9 / 16],
  ]) {
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    const site = lib("zones").zones.find((s) => s.id === id);
    const start = lib("atlas").landing(site);
    city.arrive(start);
    assert.equal(
      city.render(0, 0, true),
      id,
      "first reduced-motion paint at " + id,
    );
    const outdoorIndices = new Map();
    scene.traverse((o) => {
      const index = o.geometry?.index;
      if (index) {
        // Model a completed outdoor draw before measuring this entrance.
        index.clearUpdateRanges();
        outdoorIndices.set(index, index.version);
      }
    });
    const entry = { slug: "local", title: "Inside", minutes: 1 };
    const visit = city.visitRoom(id, { entry, number: 1, direction: 1 }, () => [
      entry,
    ]);
    assert.equal(visit.detail, undefined);
    visit.render(0, 0, false);
    assert.equal(visit.detail, undefined);
    assert.ok(!scene.getObjectByName("print"));
    for (let i = 1; i < 40 && !visit.detail; i++) {
      visit.render((i * 1000) / 30, 1 / 30, false);
      if (visit.path.aperture > 0) assert.ok(visit.detail, id);
    }
    assert.ok(visit.detail && !visit.path.inside);
    let bytes = 0;
    for (const [index, version] of outdoorIndices) {
      if (version === index.version) continue;
      assert.ok(index.updateRanges.length > 0);
      for (const range of index.updateRanges)
        bytes += range.count * index.array.BYTES_PER_ELEMENT;
      index.clearUpdateRanges();
    }
    assert.ok(
      id === "sky" ? bytes === 0 : bytes > 0 && bytes <= 4096,
      id + " facade index bytes " + bytes,
    );
    const print = scene.getObjectByName("print");
    const sheet = print.material.map;
    let freed = 0;
    sheet.addEventListener("dispose", () => freed++);
    const inside = print.parent;
    // A room and the traveller should write depth before the island
    // facades. Glass still uses Three's separate transparent pass.
    const paint = inside.getObjectByName("paint");
    const fittings = inside.getObjectByName("metal");
    const hero = scene.getObjectByName("Traveller tailoring");
    for (const mesh of [print, fittings, paint, hero]) {
      assert.ok(mesh.material.depthWrite && mesh.material.depthTest);
      assert.equal(mesh.material.transparent, false);
    }
    assert.ok(print.renderOrder < fittings.renderOrder);
    assert.equal(fittings.renderOrder, paint.renderOrder);
    for (const mesh of floor.parent.children) {
      if (!mesh.isMesh || mesh === floor) continue;
      const material = Array.isArray(mesh.material)
        ? mesh.material[0]
        : mesh.material;
      if (material.transparent) assert.equal(mesh.renderOrder, 0);
      else {
        assert.ok(
          mesh.renderOrder > Math.max(paint.renderOrder, hero.renderOrder),
        );
        assert.ok(mesh.renderOrder < floor.renderOrder);
      }
    }
    const countMeshes = () =>
      inside.getObjectsByProperty("isMesh", true).length;
    const built = countMeshes();
    const tick = () => visit.render(100, 1 / 60, false);
    function settle() {
      let paints = 0;
      while (visit.moving && paints < 120) {
        tick();
        paints++;
      }
      assert.ok(!visit.moving, id + " did not settle");
      return paints;
    }
    try {
      assert.ok(visit.moving);
      visit.path.skip();
      tick();
      city.walker.stop();
      assert.ok(visit.path.inside);
      settle();
      function heroVisible() {
        for (let node = hero; node; node = node.parent) {
          if (!node.visible) return false;
          if (node === scene) return true;
        }
        return false;
      }
      assert.ok(heroVisible(), id + " must keep the traveller visible indoors");
      await t.test(
        id +
          " only routes deliberate floor taps, then hides the ring before resting",
        () => {
          const space = lib("room-walk").roomSpace(site);
          const screen = (x, y, z) => {
            const v = space
              .place(new T.Vector3(0, visit.path.floor + y, 0), x, z)
              .project(visit.path.view);
            assert.ok(Math.abs(v.x) < 1 && Math.abs(v.y) < 1);
            return new T.Vector2(v.x, v.y);
          };
          // Match the renderer's first paint of the mounted interior.
          scene.updateMatrixWorld(true);
          const goal = screen(1.1, 0, 1.04);
          assert.equal(visit.pick(goal, false), undefined);
          preferences.tap = false;
          assert.equal(visit.pick(goal, true), undefined);
          preferences.tap = true;
          assert.equal(city.walker.goal, null);
          assert.equal(visit.pick(goal, true), "walk");
          tick();
          const ring = scene.getObjectByName("Walk destination");
          assert.ok(ring.visible);
          const mark = ring.getWorldPosition(new T.Vector3());
          assert.ok(Math.abs(mark.y - visit.path.floor) < 0.02);
          assert.equal(mark.x, city.walker.goal.x);
          assert.equal(mark.z, city.walker.goal.z);
          const here = space.local(city.walker.pose);
          visit.pick(screen(here.x, 0.34, here.z), true);
          assert.equal(city.walker.goal, null);
          assert.equal(visit.pick(goal, true), "walk");
          settle();
          assert.equal(city.walker.goal, null);
          assert.equal(ring.visible, false);
          const at = space.local(city.walker.pose);
          assert.ok(Math.hypot(at.x - 1.1, at.z - 1.04) < 0.14);
          space.place(city.walker.pose, 0, 1.54);
          visit.render(0, 0, true);
        },
      );
      city.rotate(23, -4);
      assert.ok(visit.moving);
      assert.ok(settle() > 0);
      city.walker.stick.z = 1;
      assert.ok(visit.moving);
      tick();
      city.walker.stick.z = 0;
      settle();
      city.daylight.choose("night");
      assert.ok(visit.moving);
      assert.ok(settle() >= 55);
      city.daylight.choose("day");
      settle();
      assert.equal(estimate(visit.path.view).draws > 0, true);
      const panel = visit.detail.laptop ?? print.userData.panels[0];
      if (id !== "sky") {
        await t.test(
          id +
            " restores the traveller on the last close-up frame, before idle",
          () => {
            visit.path.lens.change(1.32);
            settle();
            const origin = visit.path.view.clone();
            assert.ok(origin.fov < 60);
            const surface = visit.library ?? visit.detail;
            for (const mode of ["complete", "interrupt", "reduced"]) {
              const reduced = mode === "reduced";
              if (visit.library) assert.ok(visit.library.open());
              else surface.open(panel);
              assert.ok(visit.moving);
              visit.render(100, 1 / 60, reduced);
              if (mode === "complete") settle();
              assert.ok(surface.active && !heroVisible(), "close-up " + mode);
              if (id === "lab" && mode === "complete") {
                // The bench returns to the panel first. Only closing the
                // panel takes us back to third-person movement.
                const bench = city.enter(
                  id,
                  { entry, number: 1, direction: 1 },
                  6,
                );
                try {
                  bench.render(1, 0, true);
                  bench.render(0, 0, true);
                  assert.ok(!heroVisible() && surface.active);
                } finally {
                  bench.dispose();
                }
              }
              surface.close();
              let view;
              for (let i = 0; i < 120 && surface.active; i++) {
                view = visit.render(100, 1 / 60, reduced);
                if (reduced) assert.ok(!surface.active);
              }
              assert.ok(!surface.active && !visit.moving);
              assert.ok(heroVisible(), "missing before sleep " + mode);
              assert.ok(view.position.distanceTo(origin.position) < 1e-6);
              assert.ok(view.quaternion.angleTo(origin.quaternion) < 1e-6);
              assert.ok(Math.abs(view.fov - origin.fov) < 1e-6);
            }
            visit.path.lens.change(1 / visit.path.lens.zoom);
            settle();
          },
        );
      }
      await t.test(
        id +
          " approaches the moving device from behind without a camera flip or crossing the display",
        () => {
          const space = lib("room-walk").roomSpace(site);
          const ray = new T.Raycaster(),
            delta = new T.Vector3();
          for (const [x, z, turn] of [
            [0, -3.45, Math.PI],
            [-2.36, -2.65, Math.PI / 4],
            [0.45, -2.11, Math.PI],
            [0, 3.65, Math.PI],
          ]) {
            const walker = city.walker;
            space.place(walker.pose, x, z);
            space.confine(walker.pose);
            visit.render(0, 0, true);
            visit.path.rotate(walker.pose.yaw - space.yaw - turn, 0);
            const origin = visit.render(0, 0, true).clone();
            const previous = origin.position.clone(),
              rotation = origin.quaternion.clone();
            const books = visit.library;
            const device = books
              ? undefined
              : city.enter(id, { entry, number: 1, direction: 1 }, 6);
            if (books) assert.ok(books.open());
            try {
              for (let step = 0; step <= 120; step++) {
                if (step === 61) books?.close();
                const progress = 1 - Math.abs(step / 60 - 1);
                const view = books
                  ? visit.render(
                      step * 16,
                      step === 0 ? 0 : (step <= 60 ? 1.04 : 0.72) / 60,
                      false,
                    )
                  : device.render(progress, 0, true);
                assert.ok(
                  rotation.angleTo(view.quaternion) < 0.31,
                  "unexpected turn at " + step,
                );
                ray.far = delta.subVectors(view.position, previous).length();
                assert.ok(ray.far < 0.28);
                if (ray.far > 1e-6) {
                  inside.updateMatrixWorld(true);
                  ray.set(previous, delta.normalize());
                  assert.equal(
                    ray.intersectObject(inside).length,
                    0,
                    "camera hit at " + step,
                  );
                }
                previous.copy(view.position);
                rotation.copy(view.quaternion);
                if (step === 60) assert.ok(!heroVisible());
                if (step === 120 && device)
                  assert.ok(heroVisible(), "return to walking view");
                if (step === 0 || step === 120) {
                  assert.ok(previous.distanceTo(origin.position) < 1e-6);
                  assert.ok(rotation.angleTo(origin.quaternion) < 1e-6);
                }
              }
            } finally {
              device?.dispose();
            }
          }
        },
      );
      visit.path.exit();
      assert.ok(visit.moving);
      visit.render(200, 1 / 60, true);
    } finally {
      visit.dispose();
    }
    if (id === "sky") continue;
    // The same room stays visible through the glass after exiting.
    for (const count of [0, 1]) {
      city.render(0, 250, true);
      assert.ok(
        scene.getObjectByName("print") === print && inside.parent === scene,
      );
      assert.equal(freed, 0);
      const entries = count ? [{ ...entry, title: "Revised" }] : [];
      const page = count
        ? { entry: entries[0], number: 2, direction: 1 }
        : undefined;
      const next = city.visitRoom(id, page, () => entries);
      try {
        next.path.skip();
        next.render(300, 0, true);
        assert.ok(scene.getObjectByName("print") === print);
        assert.equal(print.material.map, sheet);
        assert.equal(countMeshes(), built);
        assert.equal(next.detail.row, 0);
        if (id === "desk") {
          assert.equal(!!scene.getObjectByName("journal-article"), !!count);
          next.detail.open(next.detail.laptop);
          next.detail.render(0, aspect, true);
          assert.ok(next.detail.query(1));
          assert.ok(Array.isArray(print.material));
          // Simulate navigating away during the close-up.
        } else {
          if (id === "plaza") assert.equal(next.library.entry, entries[0]);
          next.path.exit();
          next.render(400, 0, true);
        }
      } finally {
        next.dispose();
      }
      assert.equal(print.material.map, sheet);
      assert.equal(print.geometry.groups.length, 0);
    }
    city.arrive(pose);
    assert.equal(
      freed,
      1,
      id + " should release its sheet on leaving the island",
    );
    city.render(0, 500, true);
    assert.equal(freed, 1);
  }

  await t.test(
    "the glazed buildings show the same furnished room before F, throughout the walk and on leaving",
    () => {
      const queue = new Map();
      let ticket = 0;
      const idle = global.requestIdleCallback,
        cancel = global.cancelIdleCallback;
      global.requestIdleCallback = (run) => {
        queue.set(++ticket, run);
        return ticket;
      };
      global.cancelIdleCallback = (id) => queue.delete(id);
      try {
        for (const id of ["desk", "lab", "plaza"]) {
          const site = lib("zones").zones.find((s) => s.id === id);
          const landing = lib("atlas").landing(site);
          const bridge =
            id === "desk" &&
            lib("archipelago").bridges.find((b) => b.site.id === id);
          if (bridge) {
            const d = bridge.start + bridge.length * 0.5;
            city.arrive({ ...landing, x: d * bridge.x, z: d * bridge.z });
          } else city.arrive(landing);
          city.render(0, 0, false);
          let steps = 0;
          while (queue.size && steps++ < 2000) {
            const [key, run] = queue.entries().next().value;
            queue.delete(key);
            run({ didTimeout: true, timeRemaining: () => 20 });
          }
          if (bridge) {
            assert.ok(
              !scene.getObjectByName("print"),
              "the bridge prepares a detached room",
            );
            city.arrive(landing);
            city.render(0, 0, false);
          }
          const print = scene.getObjectByName("print");
          assert.ok(print, id + " is furnished before entry");
          const inside = print.parent;
          scene.updateMatrixWorld(true);
          const origin = inside.localToWorld(new T.Vector3(0.28, 1.67, 7));
          const inward = new T.Vector3(0, -0.085, -1).transformDirection(
            inside.matrixWorld,
          );
          const ray = new T.Raycaster(origin, inward);
          const hits = ray.intersectObject(inside, true);
          assert.ok(
            hits.length && hits[0].distance > 3.3,
            id + " has a view into the room",
          );
          const walls = ray
            .intersectObject(floor.parent, true)
            .filter(({ object, distance }) => {
              const material = Array.isArray(object.material)
                ? object.material[0]
                : object.material;
              return (
                distance < hits[0].distance &&
                !material.transparent &&
                !material.alphaTest
              );
            });
          assert.equal(
            walls.length,
            0,
            id + " sight line crosses no opaque facade",
          );
          const position = inside.matrixWorld.clone();
          const doors =
            scene.getObjectByName("Pavilion doors").instanceMatrix.array;
          const shut = doors.slice();
          const visit = city.visitRoom(id, undefined, () => []);
          let motion = 0;
          try {
            function walk(done) {
              for (let frame = 0; frame < 240 && !done(); frame++) {
                visit.render((frame * 1000) / 60, 1 / 60, false);
                assert.ok(scene.getObjectByName("print") === print);
                inside.updateWorldMatrix(true, false);
                assert.ok(inside.matrixWorld.equals(position));
                if (visit.path.aperture > 0.1 && visit.path.aperture < 0.4) {
                  assert.ok(doors.some((v, i) => v !== shut[i]));
                  motion++;
                }
              }
              assert.ok(done(), id + " walk completed");
            }
            walk(() => visit.path.inside);
            assert.ok(motion > 0);
            motion = 0;
            visit.path.exit();
            walk(() => visit.path.finished);
            assert.ok(motion > 0);
            assert.deepEqual(doors, shut);
          } finally {
            visit.dispose();
          }
          assert.ok(scene.getObjectByName("print") === print);
          city.arrive(pose);
          assert.ok(!scene.getObjectByName("print"));
        }
      } finally {
        if (idle) global.requestIdleCallback = idle;
        else delete global.requestIdleCallback;
        if (cancel) global.cancelIdleCallback = cancel;
        else delete global.cancelIdleCallback;
      }
    },
  );

  await t.test(
    "a turn away from the well settles without slow camera jumps or delayed sharpness",
    () => {
      const { Cadence } = lib("cadence");
      const start = { ...lib("movement").spawn, z: 6.2, yaw: Math.PI };
      for (const [hz, aspect] of [
        [60, 16 / 9],
        [90, 390 / 844],
        [144, 16 / 9],
      ]) {
        for (const limited of [false, true]) {
          const c = new Cadence(),
            frame = 1000 / hz;
          cam.aspect = aspect;
          cam.updateProjectionMatrix();
          city.arrive(start);
          city.render(0, 0, false);
          const origin = cam.position.clone();
          city.rotate(Math.PI / 0.0035, 0);
          let sharp,
            moved,
            spring = 0,
            largest = 0;
          const previous = cam.matrixWorld.clone(),
            point = cam.position.clone();
          for (let i = 0; i < 3 * hz; i++) {
            const now = i * frame;
            const active = city.moving();
            const dt = c.tick(
              now,
              i ? frame : 0,
              active,
              false,
              "auto",
              true,
              limited,
              false,
              city.recovering,
            );
            if (dt < 0) continue;
            if (city.recovering && !active && !c.resting) {
              assert.equal(c.wait, 0);
              assert.equal(c.motionInterval, 0);
              spring++;
            }
            city.render(dt, now, false);
            if (c.resting) sharp ??= now;
            if (c.wait > 0)
              largest = Math.max(largest, cam.position.distanceTo(point));
            point.copy(cam.position);
            if (!previous.equals(cam.matrixWorld)) moved = now;
            previous.copy(cam.matrixWorld);
          }
          assert.ok(spring > 10 && cam.position.distanceTo(origin) > 5);
          assert.ok(largest < 0.02, "ambient camera step " + largest);
          assert.ok(
            sharp >= (limited ? 630 : 780) && sharp < (limited ? 700 : 850),
          );
          assert.ok(
            moved < 1500,
            "stationary HUD still updating after " + moved,
          );
          assert.ok(!city.moving() && !city.recovering);
          city.rotate(-240, 15);
          city.render(frame / 1000, 3000, true);
          assert.ok(!city.moving() && !city.recovering);
        }
      }
      city.arrive(pose);
    },
  );

  await t.test(
    "the dance pause coasts only when stationary and always finishes the return",
    () => {
      const { Cadence } = lib("cadence");
      const { dance } = city.walker;
      for (const [hz, mode, reduced] of [
        [60, "auto", false],
        [144, "auto", true],
        [240, "auto", false],
        [60, "light", false],
        [144, "sharp", false],
      ]) {
        const clock = new Cadence(),
          frame = 1000 / hz;
        city.reset();
        city.render(0, 0, true);
        dance.press();
        let held = 0,
          release,
          done;
        for (let i = 0; i < hz * 3; i++) {
          const now = i * frame;
          const coasting = city.holdingDance && mode !== "sharp";
          const dt = clock.tick(
            now,
            i ? frame : 0,
            city.moving(),
            reduced,
            mode,
            !reduced,
            true,
            false,
            city.recovering,
            city.holdingDance,
          );
          assert.ok(!clock.resting && clock.wait !== Infinity);
          if (coasting) {
            assert.equal(clock.motionInterval, 0);
            assert.ok(clock.wait > 0);
          } else assert.equal(clock.wait, 0);
          if (dt < 0) continue;
          if (city.holdingDance) held++;
          city.render(dt, now, reduced);
          if (dance.time >= 1.36 && !dance.holdingPose) release ??= now;
          if (!dance.busy) {
            done = now;
            break;
          }
        }
        assert.ok(held > 0 && held <= Math.ceil(0.26 * hz));
        assert.ok(release >= 1599 && release < 1670, String(release));
        assert.ok(done >= 2059 && done < 2100, String(done));
        assert.equal(dance.move, 0);
      }
      city.reset();
    },
  );

  await t.test(
    "camera, movement, jump and the next dance figure interrupt a held pose on the first refresh",
    () => {
      const { Cadence } = lib("cadence");
      const w = city.walker;
      for (const start of [
        () => city.rotate(120, 0),
        () => city.lens.change(1.1),
        () => w.keys.add("w", 1000),
        () => w.jump(),
        () => w.dance.press(),
      ]) {
        city.reset();
        city.render(0, 0, true);
        w.dance.press();
        w.dance.advance(1.4);
        assert.ok(city.holdingDance && city.moving());
        const clock = new Cadence();
        const tick = (now, ms) =>
          clock.tick(
            now,
            ms,
            city.moving(),
            false,
            "auto",
            true,
            false,
            false,
            city.recovering,
            city.holdingDance,
          );
        tick(1000, 0);
        assert.ok(clock.wait > 35);
        start();
        assert.ok(!city.holdingDance && city.moving());
        assert.equal(tick(1005, 5), 0.005);
        assert.equal(clock.wait, 0);
      }
      city.reset();
    },
  );

  await t.test(
    "blocked controls let the plaza idle and wake on the next change of direction",
    () => {
      const { Cadence } = lib("cadence");
      const w = city.walker;
      const { start, length, x, z, half } = lib("archipelago").bridges[1];
      const distance = start + length / 2;
      const rail = {
        ...lib("movement").spawn,
        x: x * distance - z * half,
        z: z * distance + x * half,
        yaw: Math.atan2(z, -x),
      };
      for (const [hz, reduced] of [
        [60, false],
        [144, true],
      ]) {
        for (const hold of ["rmb", "opposed", "wall", "rail", "touchSprint"]) {
          const clock = new Cadence();
          // A running approach now slides. Test an actual resting push
          // against the rim so we still catch idle render regressions.
          const spawn = lib("movement").spawn;
          const wall = { ...spawn, z: lib("zones").zones[0].radius };
          city.arrive(hold === "rail" ? rail : hold === "wall" ? wall : spawn);
          if (hold === "rmb" || hold === "touchSprint") w.keys.add(hold);
          else w.keys.add("w", 0);
          if (hold === "opposed") w.keys.add("s", 0);
          if (hold === "rmb") w.dash();
          let paints = 0;
          for (let i = 0; i < hz * 5; i++) {
            const now = (i * 1000) / hz;
            const dt = clock.tick(
              now,
              i ? 1000 / hz : 0,
              city.moving(),
              reduced,
              "auto",
              true,
              false,
              i === 0,
            );
            if (dt < 0) continue;
            city.render(dt, now, reduced);
            if (i >= hz * 3) paints++;
          }
          assert.ok(
            reduced ? paints === 0 : Math.abs(paints - 24) <= 1,
            hold + " paints " + paints,
          );
          assert.ok(!city.moving(), hold);
          if (hold === "opposed") w.keys.delete("s", 5000);
          else if (hold === "wall" || hold === "rail") city.rotate(120, 0);
          else w.keys.add("d", 5000);
          assert.ok(city.moving(), hold);
          const { x: px, z: pz } = w.pose;
          city.render(1 / 60, 5000, reduced);
          assert.ok(Math.hypot(px - w.pose.x, pz - w.pose.z) > 0, hold);
        }
      }
      city.reset();
    },
  );
  await t.test(
    "walking out of the well releases the heel margin without a second pitch spike",
    () => {
      const w = city.walker;
      const last = new T.Quaternion(), heel = new T.Vector3();
      for (const aspect of [16 / 9, 390 / 844]) {
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
        for (const { x, z, site } of lib("archipelago").bridges) {
          const yaw = Math.atan2(-x, -z);
          city.arrive({ x: x * 5.28, z: z * 5.28, yaw, heading: yaw + Math.PI });
          city.render(0, 0, false);
          last.copy(cam.quaternion);
          w.keys.add("w");
          let previous = 0;
          for (let i = 1; i <= 82; i++) {
            city.render(1 / 60, i * 1000 / 60, false);
            const degrees = last.angleTo(cam.quaternion) * 180 / Math.PI;
            last.copy(cam.quaternion);
            assert.ok(degrees < 2.05, site.id + " pitch step " + degrees);
            assert.ok(Math.abs(degrees - previous) < 0.4, site.id + " pitch jerk");
            previous = degrees;
            heel.set(w.pose.x - 0.64 * x, -0.08, w.pose.z - 0.64 * z).project(cam);
            assert.ok(heel.y > -0.73, site.id + " trailing foot " + heel.y);
          }
          assert.ok(w.pose.x * x + w.pose.z * z > 14);
          w.suspendControls();
        }
      }
    },
  );
  await t.test(
    "bridge approaches frame the doorway and boots, including P or F midway through a double dash",
    () => {
      const w = city.walker;
      for (const a of [16 / 9, 390 / 844])
        for (const { x, z, site, start, length } of lib("archipelago")
          .bridges) {
          const yaw = Math.atan2(-x, -z),
            d = 5.28;
          cam.aspect = a;
          cam.updateProjectionMatrix();
          city.arrive({ x: x * d, z: z * d, yaw, heading: yaw + Math.PI });
          city.render(0, 0, false);
          w.keys.add("w");
          w.dash();
          w.dash();
          const depth = 3.15 * lib("zones").pavilionScale;
          const door = new T.Vector3(
            site.x - x * depth,
            lib("pavilion-size").pavilionHeight(1.62),
            site.z - z * depth,
          );
          let crossed = false;
          const steps = Math.ceil(
            60 * (Math.hypot(site.x, site.z) / lib("movement").RUN + 1),
          );
          for (let i = 0; i < steps; i++) {
            city.render(1 / 60, (i * 1000) / 60, false);
            const distance = w.pose.x * x + w.pose.z * z;
            if (distance < start) continue;
            const centre = door.clone().project(cam);
            const foot = new T.Vector3(w.pose.x, -0.07, w.pose.z).project(cam);
            assert.ok(
              Math.abs(centre.x) < 1e-6 &&
                Math.abs(centre.y) < 0.9 &&
                centre.z < 1,
              site.id,
            );
            assert.ok(Math.abs(foot.y) < 0.85);
            const photo = city.frame();
            const frozen = photo.place(a);
            assert.ok(frozen.position.distanceTo(cam.position) < 1e-5);
            assert.ok(frozen.quaternion.angleTo(cam.quaternion) < 1e-6);
            if (w.active === site.id) {
              crossed = true;
              // The larger terrace starts before the interaction zone.
              assert.ok(distance > start + length);
              const gap = Math.hypot(site.x, site.z) - distance - site.radius;
              assert.ok(gap > 0 && gap <= lib("zones").interactionDistance);
              w.suspendControls();
              const pose = { ...w.pose };
              const visit = city.visitRoom(site.id, undefined, () => []);
              try {
                const first = visit.render(1000, 1 / 60, false);
                assert.ok(cam.position.distanceTo(first.position) < 0.02);
                assert.ok(cam.quaternion.angleTo(first.quaternion) < 0.003);
                visit.path.exit();
                visit.render(1100, 0, true);
              } finally {
                visit.dispose();
              }
              assert.deepEqual(w.pose, pose);
              break;
            }
          }
          assert.ok(crossed);
        }
    },
  );
  await t.test(
    "a late interior download holds the exterior shot, handles Esc / failure and resumes on either display",
    async () => {
      const { current, load } = source;
      const kit = current("desk");
      const site = lib("zones").zones.find((s) => s.id === "desk");
      const landing = lib("atlas").landing(site);
      for (const [action, aspect] of [
        ["walk", 16 / 9],
        ["skip", 390 / 844],
        ["reduce", 390 / 844],
        ["reverse", 16 / 9],
        ["offline", 390 / 844],
      ]) {
        city.reset();
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
        let deliver, fail;
        source.current = () => undefined;
        const pending = new Promise((resolve, reject) => {
          deliver = resolve;
          fail = reject;
        });
        source.load = () => pending;
        city.arrive(landing);
        city.render(0, 0, true);
        const start = { ...city.walker.pose };
        const visit = city.visitRoom(site.id, undefined, () => []);
        const reduce = action === "reduce";
        try {
          if (action === "skip") visit.path.skip();
          for (let i = 0; i < 130 && !visit.path.waiting; i++)
            visit.render(i * 16, 1 / 60, reduce);
          assert.ok(visit.path.waiting && !visit.path.inside);
          assert.equal(visit.path.aperture, 0);
          assert.equal(visit.detail, undefined);
          const hold = visit.path.view.clone();
          visit.render(3000, 0.075, reduce);
          assert.ok(hold.matrixWorld.equals(visit.path.view.matrixWorld));
          if (reduce || action === "skip")
            assert.deepEqual(city.walker.pose, start);
          if (action === "offline") {
            fail(new Error("offline"));
            await assert.rejects(pending);
          } else {
            if (action === "reverse") visit.path.exit();
            deliver(kit);
            await pending;
          }
          visit.render(3100, 1 / 60, reduce);
          assert.equal(visit.path.waiting, false);
          if (action === "reverse" || action === "offline") {
            assert.equal(visit.failed, action === "offline");
            assert.equal(visit.path.approaching, false);
            assert.equal(visit.detail, undefined);
          } else {
            if (reduce || action === "skip") assert.ok(visit.path.inside);
            else {
              assert.ok(!visit.path.inside && !visit.path.aperture);
              assert.ok(
                hold.position.distanceTo(visit.path.view.position) < 0.31,
              );
            }
            for (let i = 0; i < 160 && !visit.path.inside; i++) {
              visit.render(3200 + i * 16, 1 / 60, false);
              if (visit.path.aperture > 0) assert.ok(visit.detail);
            }
            assert.ok(visit.path.inside && visit.detail);
            visit.path.exit();
          }
          visit.render(6400, 0, true);
          assert.ok(visit.path.finished);
        } finally {
          visit.dispose();
          source.current = current;
          source.load = load;
        }
        assert.deepEqual(city.walker.pose, start);
      }
      city.reset();
    },
  );
  await t.test(
    "an immediate F keeps the island painter alive during alignment and Esc can reverse without mounting",
    () => {
      for (const action of ["reverse", "reply", "skip", "reduce"]) {
        city.reset();
        const site = lib("zones").zones.find((z) => z.id === "plaza");
        const landing = lib("atlas").landing(site);
        let started = 0,
          stopped = 0;
        painter = {
          postMessage({ id }) {
            assert.equal(id, site.id);
            started++;
          },
          terminate() {
            stopped++;
          },
        };
        city.arrive(landing);
        city.render(0, 0, false);
        const before = { ...city.walker.pose };
        const receive = painter.onmessage;
        const visit = city.visitRoom(site.id, undefined, () => []);
        const image = {
          width: 1024,
          height: 1024,
          close() {
            this.closed = true;
          },
        };
        try {
          for (let i = 0; i < 4; i++) visit.render(i * 16, 1 / 60, false);
          assert.equal(started, 1);
          assert.equal(stopped, 0);
          assert.equal(visit.detail, undefined);
          assert.equal(visit.library, undefined);
          if (action === "reverse") {
            visit.path.exit();
            visit.render(100, 0, true);
            assert.ok(visit.path.finished);
            assert.equal(visit.detail, undefined);
          } else {
            if (action === "reply") {
              receive({ data: { image } });
              assert.ok(image.closed);
              for (let i = 4; i < 60 && !visit.detail; i++)
                visit.render(i * 16, 1 / 60, false);
              assert.ok(visit.detail && !visit.path.inside);
              const map = scene.getObjectByName("print").material.map;
              assert.equal(map.image.sourceBitmap, image);
            }
            if (action !== "reduce") visit.path.skip();
            visit.render(1000, 0, action === "reduce");
            assert.ok(visit.path.inside && visit.detail && visit.library);
            assert.equal(stopped, 1);
            visit.path.exit();
            visit.render(1100, 0, true);
          }
        } finally {
          visit.dispose();
          painter = undefined;
        }
        assert.deepEqual(city.walker.pose, before);
        city.reset();
        assert.equal(stopped, 1);
        if (!image.closed) receive({ data: { image } });
        assert.ok(image.closed);
        assert.equal(scene.getObjectByName("print"), undefined);
      }
    },
  );
  await t.test(
    "turning on every bridge stays within the static island budget",
    () => {
      // Count the ranges submitted by the material batches before Three's
      // additional per-object test. Cover both ends and the centre of each bridge.
      const trim = [
        scene.getObjectByName("Landing inlays"),
        floor.parent.children.find(
          (o) => o.material?.name === "Station glazing",
        ),
      ];
      for (const a of [16 / 9, 390 / 844]) {
        let faces = 0,
          trimFaces = 0,
          draws = 0,
          samples = 0;
        cam.aspect = a;
        cam.updateProjectionMatrix();
        for (const { x, z, start, length } of lib("archipelago").bridges) {
          for (const d of [5.5, start + length / 2, start + length + 0.8]) {
            for (const turn of [0, -0.4, 0.4, Math.PI / 2, Math.PI]) {
              const yaw = Math.atan2(-x, -z) + turn;
              city.arrive({ x: d * x, z: d * z, yaw, heading: yaw + Math.PI });
              city.render(0, 0, true);
              scene.onBeforeRender(null, scene, cam);
              for (const mesh of trim) {
                if (mesh.visible)
                  trimFaces +=
                    Math.min(
                      mesh.geometry.index.count,
                      mesh.geometry.drawRange.count,
                    ) / 3;
              }
              for (const o of floor.parent.children) {
                if (!Array.isArray(o.material)) continue;
                for (const group of o.geometry.groups) {
                  faces += group.count / 3;
                  draws++;
                }
              }
              samples++;
            }
          }
        }
        const maxFaces = a > 1 ? 37500 : 20700;
        assert.ok(
          trimFaces > 0 && trimFaces <= (a > 1 ? 1250 : 1000) * samples,
          "mean glazing and plate triangles " + trimFaces / samples,
        );
        assert.ok(
          faces > 0 && faces <= maxFaces * samples,
          "mean triangles " + faces / samples,
        );
        assert.ok(
          draws > 0 && draws <= 32 * samples,
          "mean draws " + draws / samples,
        );
      }
    },
  );

  await t.test(
    "bridge and facade culling keeps every above-ground triangle touching a landscape or portrait view",
    () => {
      const point = new T.Vector3();
      const box = new T.Box3();
      const lens = new T.PerspectiveCamera(53, 1, 0.1, 200);
      const matrix = new T.Matrix4();
      const frustum = new T.Frustum();
      const batches = floor.parent.children.filter((mesh) =>
        Array.isArray(mesh.material),
      );
      let checked = 0;
      scene.updateMatrixWorld(true);
      for (const { x, z, start, length, site } of lib("archipelago").bridges) {
        const radius = Math.hypot(site.x, site.z);
        for (const d of [start + length / 2, radius - 7, radius + 13]) {
          lens.position.set(x * d, 3, z * d);
          for (const ratio of [16 / 9, 390 / 844])
            for (const sign of [-1, 1]) {
              lens.aspect = ratio;
              lens.updateProjectionMatrix();
              lens.lookAt(site.x + z * sign * 4, 2, site.z - x * sign * 4);
              lens.updateMatrixWorld(true);
              scene.onBeforeRender(null, scene, lens);
              frustum.setFromProjectionMatrix(
                matrix.multiplyMatrices(
                  lens.projectionMatrix,
                  lens.matrixWorldInverse,
                ),
              );
              for (const mesh of batches) {
                const { index, attributes, groups } = mesh.geometry;
                let first = 0;
                for (let i = 0; i <= groups.length; i++) {
                  const last = groups[i]?.start ?? index.count;
                  for (let k = first; k < last; k += 3) {
                    box.makeEmpty();
                    for (let j = k; j < k + 3; j++) {
                      point
                        .fromBufferAttribute(attributes.position, index.getX(j))
                        .applyMatrix4(mesh.matrixWorld);
                      box.expandByPoint(point);
                    }
                    // The shaft has its own occlusion test under the floor.
                    if (box.max.y < -0.1) continue;
                    checked++;
                    if (frustum.intersectsBox(box))
                      assert.fail(
                        "culled visible triangle " + box.min.toArray(),
                      );
                  }
                  if (i < groups.length) first = last + groups[i].count;
                }
              }
            }
        }
      }
      assert.ok(checked > 1e6);
      scene.onBeforeRender(null, scene, cam);
    },
  );

  await t.test(
    "mirrored bridge panels and waymarks fit inside the landing texture budget",
    () => {
      const inlays = scene.getObjectByName("Landing inlays");
      const { width, height } = inlays.material.map.image;
      const { deckY } = lib("deck-bounds");
      assert.ok(width * height <= 1920 * 320);
      const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
      for (const { site, x, z, start, length } of lib("archipelago").bridges) {
        const count = Math.ceil(length / 0.5);
        const pitch = length / count;
        function sample(distance, side, lift, u, v) {
          ray.ray.origin.set(
            x * distance + z * side,
            1,
            z * distance - x * side,
          );
          const hit = ray.intersectObject(inlays)[0];
          const where = [site.id, distance, side].join(" ");
          assert.ok(hit?.face.normal.y > 0.9999, where);
          assert.ok(Math.abs(hit.point.y - deckY - lift) < 1e-5, where);
          assert.ok(Math.abs(hit.uv.x * width - u) < 0.002, where);
          assert.ok(Math.abs(hit.uv.y * height - v) < 0.002, where);
        }
        for (let i = 0; i < count; i++) {
          const d = start + (i + 0.5) * pitch;
          for (const side of [-0.8, 0.8])
            sample(
              d,
              side,
              0.0075,
              width - 64,
              8 + (288 * Math.abs(side)) / 1.49,
            );
          sample(
            d - pitch * 0.25,
            0.48,
            0.0075,
            width - (i % 2 ? 40 : 88),
            8 + (288 * 0.48) / 1.49,
          );
          if (i === Math.floor(count / 3))
            for (const side of [-0.16, 0, 0.16])
              sample(d, side, 0.011, 20, height - 20);
        }
      }
    },
  );

  await t.test(
    "the compass and walkway lights share one opaque map and the live sky clock",
    () => {
      const { material, geometry } = scene.getObjectByName("Landing inlays");
      assert.equal(material.transparent, false);
      assert.ok(material.depthWrite && material.map);
      const shader = { ...T.ShaderLib.basic, uniforms: {} };
      material.onBeforeCompile(shader);
      assert.equal(
        shader.uniforms.skyWeights,
        sky.material.uniforms.skyWeights,
      );
      assert.ok(shader.uniforms.plazaDepth);
      assert.match(shader.fragmentShader, /waylight=.*diffuseColor\.a/);
      const stone = { ...T.ShaderLib.standard, uniforms: {} };
      surface.onBeforeCompile(stone);
      assert.equal(
        shader.uniforms.bridgeStone.value,
        stone.uniforms.strata.value,
      );
      assert.match(
        shader.fragmentShader,
        /textureGrad\(sheet,uv,dx\*slope,dy\*slope\)/,
      );
      const lookups = (s) => s.fragmentShader.match(/texture\(plazaDepth,/g).length;
      assert.equal(lookups(shader), 1);
      assert.equal(lookups(stone), 4);
      assert.match(shader.fragmentShader, /bridgeStripe\(edge,/);
      assert.doesNotMatch(shader.vertexShader, /sampler2DShadow/);
      assert.ok(geometry.attributes.position.count <= 522);
      assert.ok(geometry.index.count / 3 <= 504);
      const buffers = [...Object.values(geometry.attributes), geometry.index];
      assert.ok(
        buffers.reduce((n, attr) => n + attr.array.byteLength, 0) <= 13464,
      );
    },
  );
  await t.test(
    "a narrow view keeps the shared row at every plate boundary and lets a map jump pick a distant landing",
    () => {
      const mesh = scene.getObjectByName("Landing inlays");
      const { index, drawRange } = mesh.geometry;
      const lens = new T.OrthographicCamera(-0.07, 0.07, 0.07, -0.07, 0.1, 5);
      const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
      const remote = lib("atlas").landing(lib("archipelago").bridges[2].site);
      for (const { x, z, start, length } of lib("archipelago").bridges) {
        const count = Math.ceil(length / 0.5);
        for (let j = 0; j < count; j += 8) {
          const d = start + ((j + 0.004) * length) / count;
          const px = d * x + 0.17 * z,
            pz = d * z - 0.17 * x;
          lens.position.set(px, 2, pz);
          lens.lookAt(px, 0, pz);
          lens.updateMatrixWorld();
          scene.onBeforeRender(null, scene, lens);
          assert.ok(mesh.visible && drawRange.count < index.count / 4);
          const saved = { ...drawRange };
          ray.ray.origin.set(px, 2, pz);
          const hit = ray.intersectObject(mesh)[0];
          const offset = hit.faceIndex * 3;
          assert.ok(
            offset >= saved.start && offset < saved.start + saved.count,
          );
          ray.ray.origin.set(remote.x, 2, remote.z);
          const pad = ray.intersectObject(mesh)[0];
          assert.ok(pad && pad.faceIndex * 3 >= 0);
          assert.ok(
            pad.faceIndex * 3 < saved.start ||
              pad.faceIndex * 3 >= saved.start + saved.count,
          );
          assert.deepEqual(drawRange, saved);
        }
      }
      scene.onBeforeRender(null, scene, cam);
    },
  );
  await t.test(
    "landing emblems remain above the surrounding paving after a map jump",
    () => {
      const inlays = scene.getObjectByName("Landing inlays");
      const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
      for (const { site, x, z } of lib("archipelago").bridges) {
        const pad = lib("atlas").landing(site);
        city.arrive(pad);
        city.render(0, 0, true);
        estimate(cam);
        for (const dy of [0, 0.4, 0.72]) {
          ray.ray.origin.set(pad.x - dy * x, 1.2, pad.z - dy * z);
          const hit = ray.intersectObjects([floor.parent, inlays], true)[0];
          assert.ok(hit?.object === inlays, site.id + " " + dy);
          const { width } = inlays.material.map.image;
          assert.ok(
            hit.uv.x * width < width - 128,
            "expected the landing, not a tread",
          );
        }
      }
    },
  );

  await t.test(
    "the well marker clears the radar in all three shoulder views on narrow phones",
    () => {
      const { projectedLabels } = lib("projected-labels");
      const { composeWalk } = lib("walk-options");
      const { zones } = lib("zones");
      const labels = zones.map(() => ({ style: {}, hidden: false }));
      const layout = projectedLabels(cam, labels, [], null);
      city.reset();
      for (const [width, height] of [
        [320, 568],
        [360, 780],
        [390, 844],
        [480, 320],
        [844, 390],
        [1366, 768],
      ]) {
        const radarLeft = Math.floor(width * 0.96) - 104;
        const radarBottom = height < 500 ? 140 : 258;
        Object.assign(layout, { width, height, radarLeft, radarBottom });
        for (const frame of ["left", "center", "right"]) {
          composeWalk(cam, frame, width, height);
          city.render(0, 0, true);
          layout.update(city.walker.pose, 0, null, false, true);
          const well = labels[zones.findIndex((z) => z.id === "core")];
          assert.equal(well.hidden, false, width + " " + frame);
          const [, x, y] = well.style.transform.match(
            /^translate\((\d+)px,(\d+)px\)$/,
          );
          assert.ok(
            +x + (width <= 850 ? 56 : 74) <= radarLeft ||
              +y >= radarBottom + 39,
          );
          assert.ok(+y >= 104 && +y < height * 0.51);
          layout.update(city.walker.pose, 0, "core", false, true);
          assert.ok(well.hidden);
        }
      }
    },
  );

  await t.test(
    "gallery pins stay clickable above the windows on desktop and portrait or landscape phones",
    () => {
      const { projectedLabels } = lib("projected-labels");
      const { zones } = lib("zones");
      for (const [width, height] of [
        [980, 634],
        [390, 844],
        [844, 390],
      ]) {
        const camera = new T.PerspectiveCamera(53, width / height, 0.1, 240);
        const labels = zones.map(() => ({ style: {}, hidden: false }));
        const layout = projectedLabels(camera, labels, [], null);
        Object.assign(layout, { width, height });
        for (const [i, site] of zones.entries()) {
          if (site.id === "core" || site.id === "sky") continue;
          const radius = Math.hypot(site.x, site.z);
          const place = (d, h) =>
            new T.Vector3(
              site.x * (1 - d / radius),
              h,
              site.z * (1 - d / radius),
            );
          const actor = place(12, 0);
          camera.position.copy(place(16, 3.15));
          camera.lookAt(place(12, 2.28));
          camera.updateMatrixWorld();
          layout.update(
            { x: actor.x, z: actor.z, yaw: 0 },
            0,
            null,
            false,
            true,
          );
          const work = place(0, 1.45).project(camera);
          const bottom = ((1 - work.y) * height) / 2;
          const label = labels[i];
          assert.equal(label.hidden, false);
          const y = Number(label.style.transform.match(/,(\d+)px/)[1]);
          const mid = (1 - place(0, 3.2).project(camera).y) * height * 0.5;
          assert.ok(
            y >= (width < 850 ? 104 : 116) && y < mid && y < bottom - 40,
          );
          layout.update(
            { x: actor.x, z: actor.z, yaw: 0 },
            0,
            site.id,
            false,
            true,
          );
          assert.ok(label.hidden);
        }
      }
    },
  );

  await t.test(
    "unchanged label pixels skip style writes and hidden markers skip projection without freezing the compass",
    (t) => {
      const { projectedLabels } = lib("projected-labels");
      const { composeWalk } = lib("walk-options");
      const buttons = () => ({
        hidden: false,
        style: {
          setProperty() {},
          set transform(v) {
            this.writes++;
          },
          writes: 0,
        },
      });
      const labels = lib("zones").zones.map(buttons),
        speech = lib("crew").hosts.map(buttons),
        radar = buttons();
      const layout = projectedLabels(cam, labels, speech, radar);
      const writes = () =>
        [...labels, ...speech].reduce((sum, b) => sum + b.style.writes, 0);
      Object.assign(layout, { width: 1440, height: 900 });
      composeWalk(cam, "center", 1440, 900);
      city.reset();
      city.render(0, 0, true);
      const pose = city.walker.pose;
      layout.update(pose, 0, null, false, true);
      const initial = writes();
      assert.ok(initial > 0);
      assert.equal(radar.style.writes, 1);
      layout.update(pose, 0, null, false, true);
      layout.update(pose, 1e-7, null, false, true);
      assert.equal(writes(), initial);
      assert.equal(radar.style.writes, 1);
      city.rotate(76, 0);
      city.render(0, 0, true);
      const project = t.mock.method(T.Vector3.prototype, "project");
      layout.update(pose, 0, null, false, false);
      assert.equal(project.mock.callCount(), 0);
      assert.equal(radar.style.writes, 2);
      assert.equal(writes(), initial);
      layout.update(pose, 0, null, false, true);
      assert.ok(project.mock.callCount() > 0);
      assert.ok(writes() > initial);
      assert.equal(radar.style.writes, 2);
    },
  );
  await t.test(
    "the archive descent stops drawing the street crowd below the lip and restores it on return",
    () => {
      const heads = scene.children.find(
        (o) => o.isMesh && o.geometry.attributes.haircut,
      );
      const { shaftFlight } = lib("shaft-flight");
      for (const aspect of [16 / 9, 390 / 844]) {
        cam.aspect = aspect;
        cam.clearViewOffset();
        cam.updateProjectionMatrix();
        city.arrive({ ...lib("movement").spawn, z: 5.7 });
        city.render(0, 0, true);
        const before = heads.count;
        assert.ok(before > 0);
        const saved = city.walker.pose;
        const pose = { ...saved };
        const flight = shaftFlight(cam),
          lens = cam.clone();
        const end = new T.PerspectiveCamera(39, aspect, 0.1, 200);
        end.position.set(-7, 0.32, 7);
        end.lookAt(0, 0, 0);
        for (const t of [0, 0.13, 0.25, 0.34, 0.42, 0.51, 0.25, 0]) {
          flight(lens, end, t);
          city.shaft(0.04, false, t, lens);
          if (t > 0.4) assert.equal(heads.count, 0);
          assert.deepEqual(city.walker.pose, pose);
        }
        assert.ok(heads.count > 0);
      }
    },
  );
  await t.test(
    "full camera turns keep the horizon level, return to the walking lens and restore the current daylight fog",
    () => {
      const { Tour } = lib("tour");
      const ground = scene.fog;
      for (const aspect of [390 / 844, 16 / 9]) {
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
        city.arrive({ ...lib("movement").spawn });
        city.render(0, 0, true);
        const pose = { ...city.walker.pose },
          heading = cam.quaternion.clone();
        for (const scenic of [true, false]) {
          const flight = new Tour("core", true, scenic);
          const eye = city.ride(flight, 0, true);
          const original = eye.quaternion.clone();
          const right = new T.Vector3(1, 0, 0);
          for (const sign of [1, -1]) {
            for (let i = 0; i < 64; i++) {
              flight.pan((sign * 2 * Math.PI) / 32 / 0.0031, 0);
              const view = city.ride(flight, 0, true);
              assert.ok(
                Math.abs(right.clone().applyQuaternion(view.quaternion).y) <
                  1e-6,
              );
              if (i === 15) assert.ok(original.angleTo(view.quaternion) > 3.14);
            }
            assert.ok(original.angleTo(eye.quaternion) < 1e-6);
          }
          for (const period of ["dusk", "night", "day"]) {
            city.daylight.choose(period);
            city.ride(flight, 0, true);
            assert.ok(
              Math.abs(
                scene.fog.density - ground.density * (scenic ? 0.49 : 1),
              ) < 1e-7,
            );
            assert.ok(scene.fog.color.equals(ground.color));
          }
          assert.equal(city.compose(null), cam);
          assert.equal(scene.fog, ground);
          assert.ok(cam.quaternion.equals(heading));
          assert.deepEqual(city.walker.pose, pose);
        }
      }
    },
  );
  await t.test(
    "the closed lower panes reveal the same workstation reached after the doors slide away",
    () => {
      const { roomFloor, scaleShell } = lib("pavilion-size");
      for (const id of ["plaza", "desk", "lab"]) {
        const node = new T.Scene(),
          m = new T.MeshBasicMaterial();
        const drive = lib("portals").portals(node, {
          ink: m,
          brass: m,
          white: m,
          grey: m,
          ivory: m,
          orange: m,
        });
        const shell = new T.Group();
        scaleShell(shell);
        node.add(shell);
        drive.mount(shell, id);
        drive.clip({ intersectsBox: () => true });
        const room = lib("room-interior").roomInterior(id, new T.Texture());
        room.position.y = roomFloor;
        node.add(room);
        node.updateMatrixWorld(true);
        const target = new T.Vector3(0, roomFloor + 0.8, -1.27);
        for (const x of [-0.66, 0.66]) {
          const eye = new T.Vector3(x, 1.66, 11.5);
          const ray = new T.Raycaster(eye, target.clone().sub(eye).normalize());
          const desk = ray.intersectObject(room)[0];
          assert.ok(desk && desk.point.z < -0.6);
          for (const aperture of [0, 1]) {
            drive.seek(id, aperture);
            const hit = ray.intersectObject(node)[0];
            assert.equal(
              hit?.object,
              desk.object,
              id + " blocked the work surface",
            );
            assert.ok(hit.point.distanceTo(desk.point) < 1e-6);
          }
        }
        lib("parts").disposeScene(node);
      }
    },
  );

  await t.test(
    "reversing a hidden door slide preserves the opening when the camera returns",
    () => {
      const node = new T.Scene(),
        m = new T.MeshBasicMaterial();
      const drive = lib("portals").portals(node, {
        ink: m,
        brass: m,
        ivory: m,
        orange: m,
        white: m,
        grey: m,
      });
      for (const [id, x] of [
        ["plaza", -40],
        ["desk", 0],
        ["lab", 40],
      ]) {
        const base = new T.Group();
        base.position.x = x;
        node.add(base);
        drive.mount(base, id);
      }
      const mesh = node.getObjectByName("Pavilion doors"),
        transform = new T.Matrix4();
      function select(x, offset) {
        drive.clip({ intersectsBox: (b) => b.min.x <= x && x <= b.max.x });
        assert.equal(mesh.count, 4);
        mesh.getMatrixAt(0, transform);
        assert.ok(Math.abs(transform.elements[12] - (x - offset)) < 0.00001);
      }
      drive.seek("lab", 0.25);
      select(40, 0.745);
      mesh.instanceMatrix.clearUpdateRanges();
      drive.seek("lab", 1);
      select(40, 1.24);
      assert.deepEqual(mesh.instanceMatrix.updateRanges, [
        { start: 0, count: 64 },
      ]);
      select(-40, 0.25);
      drive.seek("lab", 0.25);
      select(0, 0.25);
      select(40, 0.745);
      drive.seek("lab", 0);
      select(40, 0.25);
      lib("parts").disposeScene(node);
    },
  );
  await t.test(
    "narrow views recover every entrance and strip of bridge plating after looking away",
    () => {
      const doors = scene.getObjectByName("Pavilion doors");
      const inlays = scene.getObjectByName("Landing inlays");
      const lens = new T.PerspectiveCamera(8, 390 / 844, 0.04, 180);
      const point = new T.Vector3(),
        transform = new T.Matrix4();
      const inspect = (x, y, z, mesh) => {
        lens.position.set(x, y + 4, z);
        lens.lookAt(x, y, z);
        lens.updateMatrixWorld();
        scene.onBeforeRender(null, scene, lens);
        assert.ok(mesh.visible, mesh.name + " " + x + " " + z);
      };
      const wide = new T.OrthographicCamera(-110, 110, 110, -110, 0.1, 300);
      wide.position.set(0, 100, 0);
      wide.lookAt(0, 0, 0);
      wide.updateMatrixWorld();
      scene.onBeforeRender(null, scene, wide);
      assert.equal(doors.count, 12);
      const anchors = Array.from({ length: 12 }, (_, i) => {
        doors.getMatrixAt(i, transform);
        return new T.Vector3().setFromMatrixPosition(transform);
      });
      for (const p of anchors) {
        inspect(p.x, p.y, p.z, doors);
        assert.equal(doors.count, 4);
        let nearest = Infinity;
        for (let j = 0; j < 4; j++) {
          doors.getMatrixAt(j, transform);
          nearest = Math.min(
            nearest,
            point.setFromMatrixPosition(transform).distanceTo(p),
          );
        }
        assert.ok(nearest < 0.001);
        const version = doors.instanceMatrix.version;
        inspect(p.x, p.y, p.z, doors);
        assert.equal(doors.instanceMatrix.version, version);
      }
      for (const { x, z, start, length } of lib("archipelago").bridges)
        for (let i = 0; i <= 6; i++) {
          const d = start + (length * i) / 6;
          inspect(x * d, 0, z * d, inlays);
        }
      scene.onBeforeRender(null, scene, cam);
    },
  );

  await t.test(
    "the overhead piano camera culls the crowd independently and returns to the live walking lens",
    () => {
      const { pianoSeat } = lib("piano-place");
      const heads = scene.children.find(
        (o) => o.isMesh && o.geometry.attributes.haircut,
      );
      for (const aspect of [16 / 9, 390 / 844]) {
        cam.aspect = aspect;
        cam.clearViewOffset();
        cam.updateProjectionMatrix();
        city.arrive({ ...lib("movement").spawn });
        city.render(0, 0, true);
        estimate(cam);
        assert.equal(city.instrument.nearby(city.walker), false);
        city.arrive(lib("atlas").landing(pianoSeat));
        city.render(0, 0, true);
        estimate(cam);
        assert.ok(city.instrument.nearby(city.walker));
      }
      const distant = scene.getObjectByName("Concert silhouette");
      assert.ok(distant.visible);
      const stage = lib("concert").concert(
        scene,
        city,
        cam,
        { hush: noop, leaveConcert: noop, muted: true },
        noop,
      );
      // A completed concert build arrives between frames. The last
      // outdoor fence must be clear before reading each linked program.
      let reads = 0;
      city.instrument.bind(stage.instrument, () => ++reads === 3);
      const gpu = { hasFrame: true, drained: false };
      city.cacheOutdoor(gpu);
      assert.equal(reads, 0);
      gpu.drained = true;
      for (let i = 1; i <= 3; i++) {
        city.cacheOutdoor(gpu);
        assert.equal(reads, i);
      }
      assert.ok(distant.visible && !stage.instrument.visible);
      const lighting =
        stage.instrument.getObjectByName("Concert keys").material.uniforms;
      assert.equal(lighting.skyWeights, city.skyWeights);
      for (const aspect of [16 / 9, 390 / 844]) {
        cam.aspect = aspect;
        cam.clearViewOffset();
        cam.updateProjectionMatrix();
        city.arrive({ ...lib("atlas").landing(pianoSeat), yaw: 0.58 });
        city.render(0, 0, true);
        const original = heads.count;
        assert.ok(original > 0);
        stage.enter();
        stage.controls.angle();
        stage.controls.angle();
        const overhead = stage.render(0.016, 10, true);
        assert.notEqual(overhead, cam);
        assert.ok(lighting.thumbPads.value.x && lighting.thumbPads.value.y);
        estimate(overhead);
        assert.ok(stage.instrument.visible && !distant.visible);
        const hidden = ["Landing inlays", "Pavilion doors", "Plaza petals"];
        for (const name of hidden)
          assert.equal(scene.getObjectByName(name).visible, false, name);
        assert.equal(heads.count, 0);
        const version = heads.instanceMatrix.version;
        for (let i = 1; i <= 12; i++)
          stage.render(1 / 60, 10 + (1000 * i) / 60, false);
        estimate(overhead);
        for (const name of hidden)
          assert.equal(scene.getObjectByName(name).visible, false, name);
        assert.equal(heads.instanceMatrix.version, version);
        stage.controls.close();
        assert.equal(stage.render(0.016, 250, true), cam);
        assert.equal(lighting.thumbPads.value.lengthSq(), 0);
        assert.equal(heads.count, original);
        const tour = new (lib("tour").Tour)("core", false, true);
        const here = { ...city.walker.pose };
        const keys = stage.instrument.getObjectByName("Concert keys");
        const upload = keys.instanceMatrix.version;
        estimate(city.ride(tour, 1 / 24, false));
        assert.ok(!stage.instrument.visible && distant.visible);
        assert.deepEqual(city.walker.pose, here);
        city.compose(null);
        city.render(0, 270, true);
        estimate(cam);
        assert.ok(stage.instrument.visible && !distant.visible);
        assert.equal(keys.instanceMatrix.version, upload);
      }
    },
  );
});
