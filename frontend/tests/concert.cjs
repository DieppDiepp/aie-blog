const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  T = require("three");
const lib = (n) => require("./.compiled/" + n);
const { Walker, spawn } = lib("movement"),
  { piano, pianoSeat, byPiano } = lib("piano-place");
const { landing, pickDestination, toAtlas } = lib("atlas");
const { Thoughts, Aside, lines } = lib("aside");
test("piano terrace matches the atlas, taps and assisted paths on every island", () => {
  assert.deepEqual(
    pickDestination(toAtlas(piano.x), toAtlas(piano.z), 1000),
    pianoSeat,
  );
  assert.deepEqual(
    lib("touch").pickWalk({ ...piano, y: 5 }, { x: 0, y: -1, z: 0 }, spawn),
    pianoSeat,
  );
  const goal = landing(pianoSeat);
  assert.ok(byPiano(goal) && lib("archipelago").onLand(goal.x, goal.z));
  for (const from of [
    spawn,
    ...lib("zones").zones.map(landing),
    landing(lib("chess-place").chessSeat),
  ]) {
    const w = new Walker({ ...from });
    w.walkTo(goal);
    for (let i = 0; i < 1650 && w.goal; i++) {
      w.step(1 / 60);
      assert.ok(
        Math.hypot(w.pose.x - piano.x, w.pose.z - piano.z) >
          piano.radius - 1e-6,
      );
    }
    assert.ok(byPiano(w.pose) && !w.goal, JSON.stringify(w.pose));
  }
});
test("the piano anticipates a walk, dash or close photo without preparing a blind opening", () => {
  const scene = new T.Scene();
  const vista = lib("piano-vista").pianoVista(scene);
  const walker = new Walker({ ...spawn });
  const view = new T.PerspectiveCamera(53, 16 / 9, 0.1, 300);
  const lens = new T.Frustum(),
    matrix = new T.Matrix4();
  function sample() {
    view.updateProjectionMatrix();
    view.updateMatrixWorld();
    lens.setFromProjectionMatrix(
      matrix.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse),
    );
    vista.view(view, lens);
  }
  for (const aspect of [16 / 9, 390 / 844, 21 / 9]) {
    view.aspect = aspect;
    view.position.set(0, 2.7, 17.9);
    view.lookAt(0, 1.3, spawn.z);
    sample();
    assert.equal(vista.nearby(walker), false);
    assert.equal(vista.nearby(), false);
    view.lookAt(piano.x, 1, piano.z);
    sample();
    assert.ok(vista.nearby());
  }
  view.position.set(piano.x, 1, piano.z + 32);
  view.lookAt(piano.x, 1, piano.z);
  sample();
  assert.equal(vista.nearby(), false);
  view.zoom = 2;
  sample();
  assert.ok(vista.nearby());
  view.zoom = 1;
  sample();
  walker.velocity.x = -10;
  assert.equal(vista.nearby(walker), false);
  walker.velocity.x = 10;
  assert.equal(vista.nearby(walker), true);
  walker.velocity.x = 0;
  walker.walkTo(landing(pianoSeat));
  assert.equal(vista.nearby(walker), true);
  walker.relocate(landing(pianoSeat));
  assert.ok(vista.nearby(walker));
  assert.equal(vista.nearby(), false);
  lib("parts").disposeScene(scene);
});

test("a first pan keeps a subpixel keyboard in one draw, but the route and zoom still prepare the concert", (t) => {
  const scene = new T.Scene(), view = new T.PerspectiveCamera(53, 16 / 9, 0.1, 300);
  t.after(() => lib("parts").disposeScene(scene));
  const vista = lib("piano-vista").pianoVista(scene);
  const walker = new Walker({ ...spawn });
  const aim = new T.Vector3(piano.x, lib("deck-bounds").deckY + 0.9, piano.z);
  function sample(height, distance, zoom = 1) {
    view.position.copy(aim);
    view.position.z += distance;
    view.zoom = zoom;
    view.updateProjectionMatrix();
    view.updateMatrixWorld();
    vista.view(view, new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse),
    ), height);
  }
  for (const height of [310, 568, 720]) {
    sample(height, 16.4);
    assert.equal(vista.nearby(walker), false, "resolution " + height);
    assert.equal(vista.nearby(), false);
  }
  walker.walkTo(landing(pianoSeat));
  assert.ok(vista.nearby(walker));
  sample(1080, 16.4);
  assert.ok(vista.nearby());
  sample(568, 16.4, 2);
  assert.ok(vista.nearby());
  const root = new T.Group();
  vista.bind(root);
  for (const [height, d, show] of [
    [568, 16, false], [568, 10, true], [568, 12, true],
    [568, 14, false], [1080, 16, true], [310, 16, false],
    [undefined, 16, true],
  ]) {
    sample(height, d);
    assert.equal(root.visible, show);
    assert.equal(vista.caster.visible, !show);
  }
});

test("a busy driver cannot strand a pianist or leave an empty terrace", (t) => {
  const scene = new T.Scene(), view = new T.PerspectiveCamera(53, 1, 0.1, 300);
  t.after(() => lib("parts").disposeScene(scene));
  const vista = lib("piano-vista").pianoVista(scene);
  const root = new T.Group(), frustum = new T.Frustum();
  view.position.set(piano.x, 1, piano.z + 12);
  view.updateMatrixWorld();
  for (const seated of [false, true]) {
    vista.bind(root, () => assert.fail("uniform lookup on a busy queue"));
    for (let i = 0; i < (seated ? 1 : 6); i++) {
      assert.ok(vista.cachePrograms({ drained: false }));
      vista.view(view, frustum, 1080);
      assert.ok(vista.caster.visible && !root.visible);
    }
    vista.view(view, frustum, seated ? undefined : 1080);
    assert.ok(root.visible && !vista.caster.visible);
    assert.equal(vista.cachePrograms({ drained: true }), false);
  }
});

test("building the concert in slices never shows a partial instrument or remounts a cancelled one", () => {
  const scene = new T.Scene(),
    walker = new Walker({ ...spawn });
  let waiting,
    looking = false,
    cancellations = 0;
  const instrument = { nearby: () => looking };
  const deferred = (run) => {
    assert.equal(waiting, undefined);
    waiting = run;
    return () => {
      waiting = undefined;
      cancellations++;
    };
  };
  function idle() {
    const run = waiting;
    waiting = undefined;
    run(0);
  }
  const ready = [];
  const start = () =>
    lib("concert").prepareConcert(
      [
        scene,
        { walker, instrument },
        new T.PerspectiveCamera(),
        { muted: true },
        () => {},
      ],
      (stage) => ready.push(stage),
      assert.fail,
      deferred,
    );
  const first = start();
  const scores = lib("recital").prepareScores;
  idle();
  const stale = waiting;
  first.clear();
  stale(Infinity);
  assert.equal(ready.length, 0);
  assert.equal(scene.children.length, 0);
  start();
  idle();
  walker.relocate({ ...spawn, x: 60 });
  idle();
  assert.deepEqual(ready, [undefined]);
  assert.equal(scene.children.length, 0);
  // A zoom lens can be next to the keyboard with the player still on
  // the far island. Keep the build while the lens asks for detail.
  looking = true;
  const last = start();
  const stolen = waiting;
  assert.ok(last.advance(0));
  stolen(Infinity);
  let steps = 0;
  while (waiting) {
    assert.equal(scene.children.length, 0);
    assert.ok(++steps < 80);
    if (steps % 2) idle();
    else assert.ok(last.advance(0));
  }
  assert.ok(steps > 10 && cancellations > 3);
  assert.equal(last.advance(Infinity), false);
  assert.equal(ready.length, 2);
  assert.ok(ready[1].controls);
  assert.ok(scores().next().done, "fingering is ready before interaction");
  assert.equal(scene.children.length, 1);
  const grand = scene.getObjectByName("Celestial grand");
  assert.equal(grand.children.length, 3);
  const boards = grand.children.filter((m) => !m.isInstancedMesh);
  assert.equal(
    boards.reduce((sum, m) => sum + m.geometry.index.count / 3, 0),
    5768,
  );
  assert.ok(
    boards.reduce((sum, m) => sum + m.geometry.attributes.position.count, 0) <=
      8200,
  );
  assert.equal(grand.getObjectByName("Concert keys").count, 88);
  lib("parts").disposeScene(scene);
});

test("the distant and full piano share live sky and plaza shadow uniforms", (t) => {
  const scene = new T.Scene();
  const floor = new T.MeshStandardMaterial();
  const sky = lib("glazing").skyLighting(new T.Texture(), new T.Vector3(0, 0, 1));
  const light = lib("sun-pass").plazaSun(
    {}, new T.Group(), floor, new T.Vector3(-16, 24, -9), false,
  );
  t.after(() => {
    floor.dispose();
    sky.skyAtlas.value.dispose();
    lib("parts").disposeScene(scene);
  });
  const distant = lib("piano-vista").pianoVista(scene).caster;
  const grand = lib("grand-piano").grandPiano(scene, piano.x, piano.z);
  for (const m of [distant.material, grand.lacquer]) {
    lib("piano-lacquer").pianoLacquer(m, sky);
    light.receive(m, "wall");
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    m.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.skyAtlas, sky.skyAtlas);
    assert.equal(shader.uniforms.skyWeights, sky.skyWeights);
    assert.equal(shader.uniforms.plazaDepth.value, light.shadeMap);
    assert.ok(shader.fragmentShader.includes("skyColor(skyProjection(ray))"));
    assert.equal(shader.fragmentShader.includes("fwidth(radius)"), m === distant.material);
    assert.equal(shader.fragmentShader.includes("vec3 pianoEnamel("), m === distant.material);
  }
});

test("the concert reuses matching hardware and only the lacquer carries packed normals", (t) => {
  const parts = lib("parts");
  const bake = parts.bakeSteps;
  const buffers = new Set();
  t.mock.method(parts, "bakeSteps", (root, ...args) => {
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry;
      for (const a of [g.index, ...Object.values(g.attributes)])
        if (a) buffers.add(a.array.buffer);
    });
    return bake(root, ...args);
  });
  const scene = new T.Scene();
  t.after(() => parts.disposeScene(scene));
  const { root } = lib("grand-piano").grandPiano(scene, piano.x, piano.z);
  const bytes = [...buffers].reduce((n, b) => n + b.byteLength, 0);
  assert.ok(bytes > 0 && bytes <= 103000, "grand source bytes " + bytes);
  const dial = root.children.find((m) => m.material.isMeshBasicMaterial);
  const shell = root.children.find(
    (m) => m.material.isMeshStandardMaterial && !m.isInstancedMesh,
  );
  assert.deepEqual(Object.keys(dial.geometry.attributes).sort(), [
    "color",
    "position",
  ]);
  assert.ok(shell.geometry.attributes.normal.array instanceof Int16Array);
  for (const { geometry } of [dial, shell]) {
    const { color, position } = geometry.attributes;
    assert.equal(color.count, position.count);
    assert.ok(color.normalized && color.array instanceof Uint16Array);
    assert.ok(
      color.array.every((value) => value > 0),
      "unpainted piano vertex",
    );
    assert.ok(
      geometry.boundingSphere,
      "first view must not scan the instrument",
    );
    const prepared = geometry.boundingSphere.clone();
    geometry.computeBoundingSphere();
    assert.ok(prepared.equals(geometry.boundingSphere));
  }
});

test("the flush enamel scale has one watertight rim and one top under the pedal and bench", (t) => {
  const scene = new T.Scene();
  const { root, inlay } = lib("grand-piano").grandPiano(scene, piano.x, piano.z);
  t.after(() => lib("parts").disposeScene(scene));
  root.updateMatrixWorld(true);
  const meshes = root.children.filter((m) => !m.isInstancedMesh);
  let bytes = 0;
  for (const { geometry } of meshes)
    for (const attr of [geometry.index, ...Object.values(geometry.attributes)])
      bytes += attr.array.byteLength;
  assert.ok(bytes < 219000, "concert casework " + bytes);
  const floor = meshes.find((m) => m.material === inlay);
  const { position } = floor.geometry.attributes;
  const index = floor.geometry.index;
  let area = 0;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) =>
      new T.Vector3().fromBufferAttribute(position, index.getX(i + k)),
    );
    if (Math.min(a.y, b.y, c.y) >= 0.02) continue;
    assert.ok(Math.max(a.y, b.y, c.y) <= 0.00801);
    const up = b.sub(a).cross(c.sub(a)).y;
    assert.ok(up > 0, "all faces seen from above");
    area += up / 2;
  }
  assert.ok(Math.abs(area / (Math.PI * 1.738 ** 2) - 1) < 0.0015);
  const ray = new T.Raycaster();
  for (let i = 0; i < 144; i++) {
    const a = (i + 0.32) * Math.PI / 72;
    const r = [0.792, 1.465, 1.55, 1.622, 1.715, 1.73][i % 6];
    ray.set(
      new T.Vector3(piano.x + r * Math.cos(a), 0.02, piano.z + r * Math.sin(a)),
      new T.Vector3(0, -1, 0),
    );
    const hits = ray.intersectObject(floor);
    assert.equal(hits.length, 1);
    assert.ok(Math.abs(hits[0].point.y - root.position.y - 0.008) < 1e-6);
  }
});

test("the twelve floor stones follow the lid, damper and reduced motion across shader restoration", (t) => {
  const scene = new T.Scene();
  const { inlay, play } = lib("grand-piano").grandPiano(scene, piano.x, piano.z);
  const floor = new T.MeshStandardMaterial();
  const sun = lib("sun-pass").plazaSun(
    {}, new T.Group(), floor, new T.Vector3(-16, 24, -9), true,
  );
  t.after(() => {
    floor.dispose();
    lib("parts").disposeScene(scene);
  });
  sun.receive(inlay, "ground", "onPlinth");
  const compile = () => {
    const shader = { ...T.ShaderLib.basic, uniforms: {} };
    inlay.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.plazaDepth.value, sun.shadeMap);
    assert.match(shader.fragmentShader, /if\(onPlinth\)\s*\{\s*float blocked=plazaLight/);
    // Three also declares a disabled lightMap branch in its Basic template.
    assert.ok(shader.fragmentShader.includes("pianoEnamel(p,r,normalize(roseEye))"));
    const rose = shader.fragmentShader.split("vec3 recitalRose(")[1].split("void main()")[0];
    assert.doesNotMatch(rose, /texture\w*\(/);
    assert.equal(shader.uniforms.skyAtlas, undefined);
    assert.equal(inlay.lightMap, null);
    return shader.uniforms.recitalNotes;
  };
  const state = compile();
  assert.equal(state.value, 0);
  for (let i = 0; i < 12; i++) {
    const bit = 1 << i;
    const harmony = 1 << ((i + 7) % 12);
    play([60 + i, 72 + i], 1 / 60, false, { ringing: bit | harmony });
    assert.equal(state.value, bit | (harmony << 12));
    assert.equal(compile(), state);
    play([], 1 / 60, false, { ringing: bit });
    assert.equal(state.value, bit << 12);
    play([60 + i], 1 / 60, true, { ringing: bit | harmony });
    assert.equal(state.value, 0);
    play([60 + i], 1 / 60, false, { seconds: -1, ringing: bit });
    assert.equal(state.value, 0);
  }
  play([60, 64, 67], 1 / 60, false);
  assert.equal(state.value, 145);
  play([], 0, true);
  assert.equal(state.value, 0);
});

test("the distant piano shares the lid, keyboard, bench and plinth with the playable grand", () => {
  const scene = new T.Scene();
  const vista = lib("piano-vista").pianoVista(scene);
  const shape = scene.getObjectByName("Concert silhouette");
  const g = shape.geometry;
  const bytes = [g.index, ...Object.values(g.attributes)].reduce(
    (n, a) => n + a.array.byteLength,
    0,
  );
  assert.ok(
    shape.visible && shape.isMesh && g.index.count <= 1440 && bytes <= 7788,
  );
  const { root } = lib("grand-piano").grandPiano(scene, piano.x, piano.z);
  vista.bind(root);
  scene.updateMatrixWorld();
  const ray = new T.Raycaster();
  // The underside is the face seen on approach from the knowledge well.
  const { hinge } = lib("piano-case");
  for (const side of [-1, 1]) {
    const axis = new T.Vector3(0, 0, 1);
    const normal = new T.Vector3(0, side, 0).applyAxisAngle(axis, hinge.angle);
    const origin = new T.Vector3(0.16 + 0.33 - hinge.x, side * 0.1, 0.06)
      .applyAxisAngle(axis, hinge.angle)
      .add(new T.Vector3(piano.x + hinge.x, lib("deck-bounds").deckY + hinge.y, piano.z));
    ray.set(origin, normal.negate());
    const hit = ray.intersectObject(shape)[0];
    assert.ok(hit?.face && g.attributes.color.getX(hit.face.a) > 0.65, "brass face " + side);
  }
  for (const [x, z] of [
    [0, -1.09],
    [0.012, -0.64],
    [-0.33, 0],
    [0.5, 0],
    [0.41, 1.25],
    [0, 1.65],
  ]) {
    ray.set(
      new T.Vector3(piano.x + x, 3, piano.z + z),
      new T.Vector3(0, -1, 0),
    );
    const surface = ray.intersectObject(shape)[0];
    const target = ray.intersectObject(root, true)[0];
    assert.ok(
      surface && target && Math.abs(surface.point.y - target.point.y) < 0.006,
      "profile " + x + " " + z,
    );
  }
  const view = new T.PerspectiveCamera(53, 1, 0.1, 300);
  function see(distance, full, zoom = 1) {
    view.position.set(piano.x, 1, piano.z - distance);
    view.zoom = zoom;
    view.updateProjectionMatrix();
    view.updateMatrixWorld();
    vista.view(
      view,
      new T.Frustum().setFromProjectionMatrix(
        new T.Matrix4().multiplyMatrices(
          view.projectionMatrix,
          view.matrixWorldInverse,
        ),
      ),
    );
    assert.equal(root.visible, full);
    assert.equal(shape.visible, !full);
  }
  see(100, false);
  see(20, false);
  see(16, true);
  see(20, true);
  see(24, false);
  see(32, true, 2);
  see(32, false);
  lib("parts").disposeScene(scene);
});

function concertRig() {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(53, 16 / 9, 0.1, 300);
  camera.rotation.order = "YXZ";
  const actor = lib("visitorModel").explorer(scene),
    animate = lib("visitor").animateVisitor(actor),
    walker = new Walker(landing(pianoSeat));
  const city = {
    actor,
    walker,
    reaction: animate.reaction,
    render(dt, time, reduced, staging) {
      walker.step(dt);
      animate(walker, time, dt, reduced, undefined, staging?.steps);
      staging?.pose();
    },
  };
  const session = lib("concert").concert(
    scene,
    city,
    camera,
    { hush() {}, leaveConcert() {}, muted: true },
    () => {},
  );
  return { scene, camera, walker, actor, session, animate };
}

test("the pianist walks around the case, gathers before sitting and can turn back without snapping", () => {
  const { scene, walker, actor, session, animate } = concertRig();
  const at = new T.Vector3(),
    facing = new T.Quaternion();
  for (const hz of [30, 60])
    for (const radius of [1.94, 4.14])
      for (let i = 0; i < 12; i++)
        for (const cancel of [false, true]) {
          const yaw = (i * Math.PI) / 6;
          walker.relocate({
            x: piano.x + radius * Math.sin(yaw),
            z: piano.z + radius * Math.cos(yaw),
            yaw,
            heading: yaw + Math.PI,
          });
          const home = { ...walker.pose };
          animate(walker, 0, 1 / hz, false);
          facing.copy(actor.body.quaternion);
          at.copy(actor.body.position);
          session.enter();
          let closing = false,
            bent = false;
          for (let j = 0; j < 6 * hz && session.active; j++) {
            session.render(1 / hz, (1000 * j) / hz, false);
            const { position, quaternion } = actor.body;
            assert.ok(facing.angleTo(quaternion) * hz < 8.6, "abrupt pivot");
            const speed = at.distanceTo(position) * hz;
            assert.ok(speed < 4.1, "sudden acceleration");
            if (
              speed > 1.3 &&
              actor.limbs.some((l) => l.calf.rotation.x > 0.93)
            )
              bent = true;
            const x = Math.abs(position.x - piano.x),
              z = position.z - piano.z;
            assert.ok(x > 0.87 || z < -0.76 || z > 1.63, "inside case");
            if (actor.torso.position.y > 0.97)
              assert.ok(
                x > 0.34 || Math.abs(z + 1.09) > 0.18,
                "standing inside bench",
              );
            at.copy(position);
            facing.copy(quaternion);
            if (!closing && (!session.moving || (cancel && j >= hz * 0.53))) {
              closing = true;
              session.controls.close();
            }
          }
          assert.ok(!session.active);
          if (!cancel) assert.ok(bent, "ankle recovery should bend the knee");
          assert.deepEqual(walker.pose, home);
          animate(walker, 6000, 1 / hz, false);
          assert.ok(facing.angleTo(actor.body.quaternion) < 1e-6);
          assert.ok(at.distanceTo(actor.body.position) < 1e-6);
        }
  lib("parts").disposeScene(scene);
});

test("the moving lens keeps the head in frame and clears the lid from both sides of the piano", () => {
  const { frameBoom, boomLimit } = lib("boom"),
    { walkFocus, walkReach } = lib("lens");
  const { scene, camera, walker, actor, session } = concertRig();
  const eye = new T.Vector3();
  for (const aspect of [16 / 9, 390 / 844])
    for (const yaw of [0, 0.785, Math.PI / 2, Math.PI, -Math.PI / 2])
      for (const offset of [0, 1, 2.9]) {
        walker.relocate({
          x: piano.x + Math.sin(yaw) * 2.8,
          z: piano.z + Math.cos(yaw) * 2.8,
          yaw: yaw + offset,
          heading: yaw + Math.PI,
        });
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        const p = walker.pose,
          d = walkReach(aspect, offset ? 2.5 : 1),
          ux = Math.sin(p.yaw),
          uz = Math.cos(p.yaw);
        frameBoom(
          camera,
          new T.Vector3(p.x, walkFocus(d), p.z),
          ux,
          uz,
          boomLimit(p, ux, uz, d * Math.cos(0.147)),
          d,
          0.147,
        );
        camera.updateMatrixWorld();
        session.enter();
        for (let j = 0; j < 150 && session.active; j++) {
          const view = session.render(1 / 30, (j * 1000) / 30, false);
          actor.head.localToWorld(eye.set(0, 0.125, 0));
          const at = view.position;
          assert.ok(at.distanceTo(eye) > 0.5);
          assert.ok(
            Math.abs(at.x - piano.x) >= 0.87 ||
              at.z - piano.z <= -0.76 ||
              at.z - piano.z >= 1.63 ||
              at.y >= 1.96,
          );
          eye.project(view);
          assert.ok(
            Math.abs(eye.x) < 1 && Math.abs(eye.y) < 1 && eye.z < 1,
            JSON.stringify(eye),
          );
          if (!session.moving) session.controls.close();
        }
        assert.equal(session.active, false);
      }
  lib("parts").disposeScene(scene);
});

test("the overhead shot clears the case and the pianist's head above every key, including the bass", () => {
  const { scene, camera, actor, session } = concertRig();
  const { keyX, sharp, deck } = lib("grand-piano");
  const grand = scene.getObjectByName("Celestial grand");
  const obstacles = grand.children.filter((o) => !o.isInstancedMesh);
  for (const joint of [actor.head, actor.torso, actor.pony]) {
    for (const o of joint.children) if (o.isMesh) obstacles.push(o);
  }
  const ray = new T.Raycaster(),
    point = new T.Vector3(),
    dir = new T.Vector3();
  for (const aspect of [16 / 9, 844 / 390, 1, 390 / 844]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    session.enter();
    session.controls.angle();
    session.controls.angle();
    for (const visible of [true, false]) {
      session.controls.showList(visible);
      const v = session.render(0, 0, true);
      assert.ok(!session.moving);
      scene.updateMatrixWorld(true);
      for (let n = 21; n <= 108; n++) {
        point.set(
          piano.x + keyX(n),
          deck + (sharp(n) ? 0.818 : 0.803),
          piano.z - (sharp(n) ? 0.57 : 0.63),
        );
        dir.subVectors(point, v.position);
        ray.far = dir.length() - 0.01;
        ray.set(v.position, dir.normalize());
        assert.equal(
          ray.intersectObjects(obstacles, false).length,
          0,
          "obscured key " + n + " aspect " + aspect,
        );
        point.project(v);
        assert.ok(Math.abs(point.x) < 0.94 && Math.abs(point.y) < 0.75);
        if (visible) assert.ok(aspect > 1 ? point.x < 0.12 : point.y > 0.18);
      }
      if (!visible) {
        assert.equal(v.view.offsetX, 0);
        assert.equal(v.view.offsetY, 0);
      }
    }
    session.controls.close();
    assert.equal(session.render(0, 0, true), camera);
  }
  lib("parts").disposeScene(scene);
});

test("camera changes use a direct, frame-rate independent orbit even on a second tap", () => {
  const { scene, camera, actor, session } = concertRig();
  const controls = session.controls;
  const head = new T.Vector3(),
    velocity = new T.Vector3(),
    previous = new T.Vector3();
  for (const aspect of [16 / 9, 390 / 844]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    let reference;
    for (const hz of [30, 60, 120]) {
      session.enter();
      controls.angle();
      const first = session.render(0, 0, true);
      const position = first.position.clone();
      const q = first.quaternion.clone();
      previous.set(0, 0, 0);
      const path = [];
      controls.angle();
      for (let frame = 0; frame < hz * 4; frame++) {
        if (frame === hz * 1.5 || frame === hz * 1.8 || frame === hz * 2.2)
          controls.angle();
        if (frame === hz * 1.5) controls.showList(false);
        if (frame === hz * 1.6) controls.showList(true);
        if (frame === hz * 2.2) controls.showList(false);
        if (frame === hz * 2.4) controls.showList(true);
        const v = session.render(1 / hz, (1000 * (frame + 1)) / hz, false);
        assert.ok(v.view.offsetY >= -1e-6 && v.view.offsetY <= 155.000001);
        assert.ok(
          v.view.offsetX >= -1e-6 &&
            v.view.offsetX <= v.view.width * 0.195 + 1e-6,
        );
        velocity.subVectors(v.position, position).multiplyScalar(hz);
        const acceleration = velocity.distanceTo(previous) * hz;
        assert.ok(
          acceleration < (frame < hz * 1.5 ? 55 : 130),
          "camera acceleration " + acceleration,
        );
        assert.ok(q.angleTo(v.quaternion) * hz < 4.7);
        actor.head.localToWorld(head.set(0, 0.14, 0.105)).project(v);
        assert.ok(Math.max(Math.abs(head.x), Math.abs(head.y)) < 0.85);
        position.copy(v.position);
        q.copy(v.quaternion);
        previous.copy(velocity);
        if ((frame + 1) % (hz / 10) === 0) path.push(position.clone());
      }
      assert.ok(!session.moving);
      reference ??= path;
      path.forEach((p, j) => assert.ok(p.distanceTo(reference[j]) < 1e-6));
      controls.close();
      session.render(0, 0, true);
    }
  }
  lib("parts").disposeScene(scene);
});

test("recital seats the same rig and restores the walker and lens after an early exit or a full orbit", () => {
  const { scene, camera, walker, actor, session } = concertRig();
  const hand = actor.limbs[0].forearm;
  let time = 0;
  function sample(n, reduced) {
    let view;
    for (let i = 0; i < n && session.active; i++) {
      view = session.render(0.04, (time += 40), reduced);
      assert.ok(view.matrixWorld.elements.every(Number.isFinite));
      assert.ok(actor.body.position.toArray().every(Number.isFinite));
    }
    return view;
  }
  for (const aspect of [16 / 9, 390 / 844]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    for (const n of [5, 24, 100]) {
      const before = { ...walker.pose };
      session.enter();
      session.controls.play(0);
      assert.equal(session.controls.status().index, -1);
      const view = sample(n, false);
      if (n === 100) {
        assert.ok(!session.moving);
        assert.equal(hand.matrixAutoUpdate, false);
        for (let i = 0; i < 3; i++) {
          const head = actor.head
            .localToWorld(new T.Vector3(0, 0.16, 0))
            .project(view);
          assert.ok(
            Math.abs(head.x) < 0.9 && head.x < 0.35 && Math.abs(head.y) < 0.84,
            JSON.stringify(head),
          );
          session.controls.angle();
          sample(42, false);
        }
      }
      session.controls.close();
      assert.equal(sample(100, false), camera);
      assert.equal(session.active, false);
      assert.equal(hand.matrixAutoUpdate, true);
      assert.deepEqual(walker.pose, before);
    }
  }
  session.enter();
  sample(1, true);
  assert.equal(hand.matrixAutoUpdate, false);
  session.controls.close();
  assert.equal(sample(1, true), camera);
  assert.equal(hand.matrixAutoUpdate, true);
  assert.equal(scene.getObjectByName("Celestial grand"), session.instrument);
  lib("parts").disposeScene(scene);
});
test("self-talk loads one local clip, follows speech energy and cancels even during decode", async (t) => {
  const initial = Object.getOwnPropertyDescriptor(global, "document");
  global.document = { hidden: false, hasFocus: () => true };
  t.after(() =>
    initial
      ? Object.defineProperty(global, "document", initial)
      : delete global.document,
  );
  let count = 0,
    decodes = 0,
    stops = 0;
  const mock = t.mock.method(global, "fetch", async (url, options) => {
    assert.equal(options.signal.aborted, false);
    assert.match(url, /^\/station\/voice\/[a-z]+\.mp3\?take=en1$/);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) };
  });
  const ctx = {
    currentTime: 1,
    state: "running",
    decodeAudioData: async () => {
      decodes++;
      return {
        sampleRate: 300,
        getChannelData: () => new Float32Array(40).fill(0.4, 10, 20),
      };
    },
    createBufferSource: () => ({
      context: ctx,
      start() {
        count++;
      },
      stop() {
        stops++;
      },
      connect() {},
      disconnect() {},
    }),
  };
  const gains = [],
    words = [];
  const aside = new Aside(
    ctx,
    { gain: {} },
    { gain: { setTargetAtTime: (v) => gains.push(v) } },
    (s) => words.push(s),
  );
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  assert.equal(aside.speak("core", 0), false);
  assert.equal(mock.mock.callCount(), 0);
  assert.equal(aside.speak("core", 75), true);
  await tick();
  assert.equal(aside.caption, lines.core);
  assert.equal(aside.phrase, undefined, "waiting for the scheduled start");
  ctx.currentTime = 1.035 + 1 / 30;
  const spoken = aside.phrase;
  assert.equal(spoken.line, "core");
  assert.ok(spoken.mouth > 0.95);
  assert.ok(Math.abs(spoken.progress - 0.25) < 1e-6);
  ctx.currentTime += 0.05;
  assert.equal(aside.phrase, spoken);
  assert.equal(spoken.mouth, 0);
  assert.ok(Math.abs(spoken.progress - 0.625) < 1e-6);
  ctx.currentTime += 0.06;
  assert.equal(aside.phrase, undefined);
  assert.equal(aside.speak("wind", 75), false);
  aside.stop();
  assert.deepEqual(gains, [0.36, 1]);
  assert.deepEqual(words, [lines.core, ""]);
  ctx.currentTime += 18;
  assert.equal(aside.speak("core", 75), false);
  assert.ok(aside.speak("piano", 75));
  await Promise.resolve();
  aside.stop();
  await tick();
  assert.equal(aside.caption, "");
  assert.equal(aside.phrase, undefined);
  assert.equal(mock.mock.calls[1].arguments[1].signal.aborted, true);
  assert.equal(decodes, 1, "do not decode an interrupted response");
  ctx.currentTime += 18;
  assert.ok(aside.speak("lab", 75));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(decodes, 2);
  aside.stop();
  await tick();
  assert.equal(aside.caption, "");
  assert.equal(aside.phrase, undefined);
  assert.equal(count, 1);
  assert.equal(stops, 1);
  ctx.currentTime += 20;
  assert.ok(aside.speak("wind", 75));
  ctx.currentTime += 0.8;
  await tick();
  assert.equal(decodes, 2, "the wrist has already left the temple");
  assert.equal(aside.caption, "");
  for (const key of Object.keys(lines)) {
    const path = "public/station/voice/" + key + ".mp3";
    assert.ok(fs.statSync(path).size < 26000 && fs.statSync(path).size > 5000);
  }
});
test("speech follows the same speaker delay as the piano, including the buffered last syllable", async (t) => {
  const original = Object.getOwnPropertyDescriptor(global, "document");
  global.document = { hidden: false, hasFocus: () => true };
  t.after(() =>
    original
      ? Object.defineProperty(global, "document", original)
      : delete global.document,
  );
  t.mock.method(global, "fetch", async () => ({
    ok: true,
    arrayBuffer: async () => new ArrayBuffer(1),
  }));
  const pending = new Map(),
    captions = [],
    gains = [];
  t.mock.method(global, "setTimeout", (fn, ms) => {
    pending.set(fn, ctx.currentTime + ms / 1000);
    return fn;
  });
  t.mock.method(global, "clearTimeout", (fn) => pending.delete(fn));
  function at(now) {
    ctx.currentTime = now;
    for (const [fn, due] of pending)
      if (due <= now + 1e-8) {
        pending.delete(fn);
        fn();
      }
  }
  let source;
  const ctx = {
    currentTime: 1,
    state: "running",
    baseLatency: 0.012,
    outputLatency: 0.16,
    decodeAudioData: async () => ({
      duration: 1,
      sampleRate: 300,
      getChannelData: () =>
        new Float32Array(300).fill(0.4, 0, 10).fill(0.4, 280),
    }),
    createBufferSource: () =>
      (source = {
        start(time) {
          this.at = time;
        },
        stop() {
          this.stopped = true;
        },
        connect() {},
        disconnect() {
          this.detached = true;
        },
      }),
  };
  const aside = new Aside(
    ctx,
    { gain: {} },
    { gain: { setTargetAtTime: (v) => gains.push(v) } },
    (text) => captions.push(text),
  );
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  assert.ok(aside.speak("dance", 75));
  await tick();
  assert.equal(source.at, 1.035);
  const start = source.at + 0.172;
  ctx.outputLatency = 0; // Changing devices must not shift a phrase mid-word.
  at(start - 0.1);
  assert.equal(aside.phrase, undefined);
  assert.equal(aside.caption, "");
  at(start);
  assert.equal(aside.caption, lines.dance);
  assert.ok(aside.phrase.mouth > 0.99);
  at(start + 0.5);
  assert.equal(aside.phrase.mouth, 0);
  assert.ok(Math.abs(aside.phrase.progress - 0.5) < 1e-6);
  at(source.at + 1);
  source.onended();
  assert.ok(source.detached);
  assert.deepEqual(gains, [0.36, 1]);
  at(start + 0.95);
  assert.ok(aside.phrase.mouth > 0.99);
  assert.equal(aside.caption, lines.dance);
  at(start + 1.001);
  assert.equal(aside.phrase, undefined);
  assert.equal(aside.caption, "");
  assert.deepEqual(captions, [lines.dance, ""]);
  assert.equal(pending.size, 0);

  // Cancelling before the first word or during the buffered tail clears
  // both callbacks, even when the queued callback has already been read.
  at(21);
  ctx.outputLatency = 0.16;
  assert.ok(aside.speak("sky", 75));
  await tick();
  const show = [...pending.keys()][0];
  aside.stop();
  assert.ok(source.stopped && source.detached);
  assert.equal(pending.size, 0);
  at(42);
  assert.ok(aside.speak("lab", 75));
  await tick();
  show();
  assert.equal(aside.caption, "");
  at(43.035);
  source.onended();
  assert.equal(aside.caption, lines.lab);
  assert.equal(pending.size, 1);
  aside.stop();
  assert.equal(aside.phrase, undefined);
  assert.equal(pending.size, 0);
  assert.deepEqual(captions, [lines.dance, "", lines.lab, ""]);
  assert.deepEqual(gains, [0.36, 1, 0.36, 1, 0.36, 1]);

  // A busy main thread may deliver onended after the last audible word.
  // Cap implausible device reports and never add the delay twice.
  at(65);
  ctx.outputLatency = 7;
  assert.ok(aside.speak("desk", 75));
  await tick();
  at(source.at + 0.401);
  assert.ok(aside.phrase.mouth > 0.9);
  at(source.at + 1.6);
  source.onended();
  assert.equal(aside.caption, "");
  assert.equal(pending.size, 0);
});

test("a remark follows its subject, with independent lips and no transfer into a dance pose", () => {
  const { Reactions } = lib("visitor-expression");
  const walker = new Walker({ ...spawn });
  const pose = { ...walker.pose };
  const actor = () => {
    const mood = new T.Vector4(0, 0, 0, 0),
      eyes = new T.Vector3(),
      head = new T.Euler();
    const motion = new Reactions(mood);
    return (line, progress, mouth, dt, reduced = false) => {
      motion.voice = line ? { line, progress, mouth } : undefined;
      eyes.set(0, 0, 3);
      head.set(0, 0, 0);
      motion.step(walker, dt, reduced, eyes, head, 0);
      assert.equal(eyes.z, 3);
      return {
        look: eyes.y,
        pitch: head.x,
        roll: head.z,
        smile: mood.x,
        brow: mood.z,
        gap: mood.w,
      };
    };
  };
  const snapshots = [];
  for (const hz of [24, 60, 120]) {
    const keys = actor(),
      cloud = actor(),
      quiet = actor();
    const dt = 1 / hz;
    let invitation, first;
    for (let i = 0; i <= hz * 1.6; i++) {
      const p = (i * dt) / 2;
      const loud = i % 2;
      const a = keys("piano", p, loud, dt);
      const b = quiet("piano", p, 0, dt);
      const c = cloud("whale", p, loud, dt);
      assert.equal(a.pitch, b.pitch);
      assert.equal(a.roll, b.roll);
      assert.equal(b.gap, 0);
      if (i === hz / 2) {
        first = a;
        assert.ok(c.look > 0.5 && c.pitch < -0.13 && c.brow > 0.75);
        assert.ok(a.look < -0.35 && a.pitch > 0.09);
      }
      invitation = a;
    }
    assert.ok(invitation.look > 0.09 && invitation.pitch < 0.03);
    assert.ok(invitation.roll < -0.07 && invitation.smile > first.smile + 0.38);
    snapshots.push(invitation);
    let relaxed;
    for (let i = 0; i < hz; i++) relaxed = keys(null, 0, 0, dt);
    assert.ok(Math.abs(relaxed.look) < 0.001 && relaxed.gap < 0.001);
    const reduced = cloud("whale", 0.35, 1, dt, true);
    assert.ok(Object.values(reduced).every((v) => v === 0));
  }
  for (const key of ["look", "pitch", "roll", "smile"]) {
    const samples = snapshots.map((s) => s[key]);
    assert.ok(Math.max(...samples) - Math.min(...samples) < 0.025, key);
  }
  const voice = actor();
  for (let i = 0; i < 18; i++) voice("sky", 0.68, 1, 1 / 60);
  walker.danceStep();
  let action;
  for (let i = 0; i < 18; i++) {
    walker.step(1 / 60);
    action = voice("sky", 0.7, 0.5, 1 / 60);
  }
  assert.ok(
    Math.abs(action.look) < 0.01 &&
      Math.abs(action.pitch) < 0.01 &&
      action.brow < 0.03,
  );
  assert.deepEqual(walker.pose, pose);
});

test("wind speech belongs to a gust at the temple and yields to arrivals and whale breath", () => {
  const w = new Walker({ ...spawn });
  const narration = () => {
    const heard = [],
      thoughts = new Thoughts();
    const step = (gust = false, whale, target = null) =>
      thoughts.step(w, 0.05, target, (key) => !!heard.push(key), whale, gust);
    for (let i = 0; i < 1000; i++) step();
    return { heard, step };
  };
  const normal = narration();
  normal.step(true);
  for (let i = 0; i < 500; i++) normal.step();
  assert.deepEqual(normal.heard, ["signal", "wind"]);
  const calm = narration();
  for (let i = 0; i < 600; i++) calm.step();
  assert.deepEqual(calm.heard, ["signal", "orbit"]);
  const watch = narration();
  watch.step(true, "rising");
  watch.step(true, "breath");
  assert.deepEqual(watch.heard, ["signal", "whale"]);
  const visit = narration();
  visit.step(true, undefined, "piano");
  for (let i = 0; i < 18; i++) visit.step(false, undefined, "piano");
  assert.deepEqual(visit.heard, ["signal", "piano"]);
});

test("a single remark on arrival, with mouth closure in silence and reduced motion", () => {
  const actor = lib("visitorModel").explorer(new T.Scene()),
    animate = lib("visitor").animateVisitor(actor);
  const w = new Walker({ ...spawn }),
    thoughts = new Thoughts(),
    said = [];
  for (let i = 0; i < 100; i++)
    thoughts.step(w, 0.04, "piano", (key) => !!said.push(key));
  assert.deepEqual(said, ["piano"]);
  assert.equal(lib("walk-options").walkOptions({ voice: 0 }).voice, 0);
  const sample = (n, reduce = false) => {
    for (let i = 0; i < n; i++) animate(w, i * 40, 0.04, reduce);
  };
  sample(49);
  assert.ok(actor.mood.x > 0.4);
  animate.reaction.voice = { line: "piano", progress: 0.22, mouth: 0.95 };
  sample(4);
  assert.ok(actor.mood.w > 0.8);
  animate.reaction.voice = undefined;
  sample(10);
  assert.ok(actor.mood.w < 0.02);
  animate.reaction.voice = { line: "piano", progress: 0.71, mouth: 1 };
  sample(1, true);
  assert.equal(actor.mood.length(), 0);
});
