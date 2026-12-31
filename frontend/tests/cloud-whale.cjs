const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { cloudWhale } = require("./.compiled/cloud-whale.js");
test("a single distant whale surfaces intermittently, stays outside the deck and pauses for reduced motion", () => {
  const scene = new T.Scene();
  const advance = cloudWhale(scene, {
    skyWeights: { value: new T.Vector3(1, 0, 0) },
  });
  assert.equal(scene.children.length, 1);
  const [w] = scene.children;
  assert.ok(w.geometry.index.count / 3 < 1200);
  assert.equal(w.visible, false);
  advance(9, true);
  advance(4, false);
  assert.equal(w.visible, false);
  advance(8.5, false);
  assert.ok(w.visible && w.position.y > 16);
  const first = w.position.clone();
  advance(42, true);
  assert.equal(w.visible, false);
  advance(0, false);
  assert.deepEqual(w.position, first);
  advance(10, false);
  assert.equal(w.visible, false);
  advance(77, false);
  assert.ok(w.visible && w.position.distanceTo(first) > 90);
  for (let i = 0; i < 900; i++) {
    advance(0.1, false);
    if (w.visible) assert.ok(Math.hypot(w.position.x, w.position.z) > 70);
  }
});

const { cloudSea } = require("./.compiled/cloud-sea.js");
const {
  passage,
  vent,
  duration,
  firstDelay,
  period,
  blowTime,
} = require("./.compiled/whale-path.js");
const { disposeScene } = require("./.compiled/parts.js");
test("the whale shares every tip, keeps outward normals and fits its first upload", (t) => {
  const scene = new T.Scene();
  t.after(() => disposeScene(scene));
  const advance = cloudWhale(scene, {
    skyWeights: { value: new T.Vector3(1, 0, 0) },
  });
  const whale = scene.getObjectByName("Cloud whale");
  const g = whale.geometry;
  const { position, normal, mark } = g.attributes;
  const bytes = [g.index, position, normal, mark]
    .reduce((sum, attr) => sum + attr.array.byteLength, 0);
  assert.ok(bytes <= 15000, "whale bytes " + bytes);
  assert.ok(position.isFloat16BufferAttribute);
  assert.ok(normal.normalized && normal.array instanceof Int16Array);
  assert.ok(mark.array instanceof Int8Array && mark.count === position.count);
  const triangle = new T.Triangle();
  const v = new T.Vector3();
  const uses = new Uint16Array(position.count);
  for (let i = 0; i < g.index.count; i += 3) {
    let j = i;
    for (const p of [triangle.a, triangle.b, triangle.c]) {
      const k = g.index.getX(j++);
      uses[k]++;
      p.fromBufferAttribute(position, k);
    }
    assert.ok(triangle.getArea() > 1e-6, "collapsed triangle " + i / 3);
  }
  let nose = 0, pectorals = 0;
  for (let i = 0; i < position.count; i++) {
    assert.ok(uses[i] > 0);
    const p = triangle.a.fromBufferAttribute(position, i);
    assert.ok(g.boundingSphere.containsPoint(p));
    v.fromBufferAttribute(normal, i);
    assert.ok(Math.abs(v.length() - 1) < 0.0001);
    if (p.x > 16.42) {
      nose++;
      assert.ok(v.x > 0.86 && uses[i] === 24);
    }
    if (Math.abs(p.z) > 8.7) {
      pectorals++;
      assert.ok(v.z * p.z > 0 && uses[i] === 10);
      assert.ok(Math.abs(p.z - mark.getY(i) / 14) < 0.05);
    }
  }
  assert.equal(nose, 1);
  assert.equal(pectorals, 2);
  advance(1.9, false);
  assert.equal(advance.approach(), undefined);
  advance(0.2, false);
  assert.equal(advance.approach(), whale);
  advance(5, true);
  assert.equal(advance.approach(), undefined);
  assert.ok(!whale.visible);
  advance(3, false);
  assert.ok(whale.visible && !advance.approach());
});

test("the reader looks over the journal at the passing whale and returns to the same page", () => {
  const { Walker, spawn } = require("./.compiled/movement");
  const { Thoughts } = require("./.compiled/aside");
  const { CompanionMoments } = require("./.compiled/companion-moments");
  const { animateVisitor } = require("./.compiled/visitor");
  const { explorer } = require("./.compiled/visitorModel");
  for (const hz of [24, 60, 144]) {
    const scene = new T.Scene();
    const advance = cloudWhale(scene, {
      skyWeights: { value: new T.Vector3(1, 0, 0) },
    });
    const walker = new Walker({ ...spawn });
    const rig = explorer(scene),
      control = explorer(scene);
    const moments = new CompanionMoments(),
      other = new CompanionMoments();
    moments.enabled = other.enabled = true;
    const pose = animateVisitor(rig, moments),
      baseline = animateVisitor(control, other);
    const thoughts = new Thoughts(),
      remarks = [];
    const say = (key) => !!remarks.push(key);
    const dt = 1 / hz;
    let book, turn;
    for (let i = 0; i <= 14 * hz; i++) {
      const time = i / hz,
        delta = i ? dt : 0;
      moments.whale.sighting = advance(delta, false);
      pose(walker, 1000 * time, delta, false);
      baseline(walker, 1000 * time, delta, false);
      thoughts.step(walker, delta, null, say, moments.whale.cue);
      if (i === 8 * hz) {
        book = moments.volume;
        assert.ok(book.visible && moments.reading > 0.06);
      }
      if (i < 8 * hz) continue;
      assert.equal(moments.volume, book);
      assert.ok(book.visible);
      assert.equal(rig.gaze.z, control.gaze.z);
      assert.deepEqual(book.position, other.volume.position);
      assert.ok(book.quaternion.equals(other.volume.quaternion));
      if (moments.whale.cue === "breath") {
        assert.ok(
          time >= firstDelay + blowTime - 1e-6 &&
            time <= firstDelay + blowTime + dt + 1e-6,
        );
        assert.ok(
          rig.gaze.y > 0 && rig.head.rotation.x > -0.06,
          "eyes lead the chin",
        );
      }
      if (i === 10 * hz) {
        turn = rig.head.rotation.y;
        assert.ok(rig.head.rotation.x < -0.11 && turn > 0.16);
        assert.ok(rig.gaze.y > 0.36 && rig.mood.x > 0.6);
      }
      if (i === 12 * hz)
        assert.ok(rig.head.rotation.y < turn - 0.07, "follow the moving body");
    }
    assert.deepEqual(remarks, ["whale"]);
    assert.deepEqual(walker.pose, spawn);
    assert.deepEqual(rig.gaze, control.gaze);
    assert.ok(rig.head.quaternion.equals(control.head.quaternion));
    assert.equal(moments.whale.active, false);
    disposeScene(scene);
  }
});

test("the spout is local to one frame and never queues a remark behind a mute or another view", () => {
  const { Walker, spawn } = require("./.compiled/movement");
  const { Thoughts } = require("./.compiled/aside");
  const { CompanionMoments } = require("./.compiled/companion-moments");
  const { animateVisitor } = require("./.compiled/visitor");
  const scene = new T.Scene();
  const rig = require("./.compiled/visitorModel").explorer(scene);
  const m = new CompanionMoments(),
    pose = animateVisitor(rig, m);
  const advance = cloudWhale(scene, {
    skyWeights: { value: new T.Vector3(1, 0, 0) },
  });
  const w = new Walker({ ...spawn }),
    thoughts = new Thoughts(),
    said = [];
  const say = (k) => !!said.push(k);
  m.enabled = true;
  m.whale.sighting = advance(firstDelay + blowTime + 0.01, false);
  pose(w, 0, 0.04, false);
  assert.equal(m.whale.cue, "breath");
  // Muted on the only frame with a breath. Do not replay on focus.
  m.whale.sighting = advance(0, false);
  pose(w, 0, 0, false);
  thoughts.step(w, 0, null, say, m.whale.cue);
  assert.deepEqual(said, []);
  // The second lane is behind the starting pose.
  m.whale.sighting = advance(period, false);
  pose(w, 40, 0.04, false);
  assert.ok(m.whale.sighting.breath);
  assert.equal(m.whale.cue, undefined);
  m.enabled = false;
  m.whale.sighting = advance(period, false);
  pose(w, 80, 0.04, false);
  assert.equal(m.whale.active, false);
  m.enabled = true;
  m.whale.sighting = advance(0.04, false);
  pose(w, 120, 0.04, false);
  thoughts.step(w, 0.04, null, say, m.whale.cue);
  assert.deepEqual(said, []);
  m.whale.sighting = advance(0.04, true);
  pose(w, 160, 0.04, true);
  assert.equal(m.whale.sighting, undefined);
  assert.equal(m.whale.active, false);
  assert.equal(rig.gaze.length(), 0);
  disposeScene(scene);
});

test("the spine follows the tangent through the crest and the paired jets leave the back in the same frame", () => {
  for (let i = 0; i <= 100; i++) {
    const t = i / 100,
      p = passage(t);
    const a = passage(t - 0.00001),
      b = passage(t + 0.00001);
    assert.ok(Math.abs(p.pitch - Math.atan2(b.y - a.y, b.x - a.x)) < 1e-8);
    assert.ok(p.bend > 0 && p.bend < 0.04);
  }
  for (const s of [blowTime, blowTime + 0.425, blowTime + 0.85]) {
    const t = s / duration;
    const left = new T.Vector3(...vent(t, -1)),
      right = new T.Vector3(...vent(t, 1));
    assert.ok(Math.abs(left.distanceTo(right) - 0.58) < 1e-6);
    const p = passage(t);
    assert.ok(left.y > p.y + 2 && left.x > p.x + 3);
  }
  assert.ok(passage(0).y < -16 && passage(1).y < -16);
});

function fallsFixture(h, wind) {
  const land = new T.Group();
  h.scene.add(land);
  const stone = new T.DataTexture();
  const finish = {
    ink: new T.MeshStandardMaterial(),
    copper: new T.MeshStandardMaterial(),
    ivory: new T.MeshStandardMaterial(),
    amber: new T.MeshBasicMaterial(),
  };
  const clip = require("./.compiled/spillways").spillways(
    h.scene,
    h.sky,
    h.clouds.material.uniforms.journey,
    stone,
    land,
    finish,
    wind,
  );
  const water = h.scene.getObjectByName("Skyship falls");
  return { water, clip, stone, land };
}

function horizon() {
  const scene = new T.Scene();
  const sky = {
    skyWeights: { value: new T.Vector3(1, 0, 0) },
    journey: { value: 0 },
  };
  let ready,
    wakes = 0,
    calls = 0;
  const sea = cloudSea(scene, sky, () => wakes++, {
    load(path, done) {
      assert.equal(path, "/station/nimbus.webp");
      ready = done;
    },
  });
  const advance = cloudWhale(scene, sky, sea, () => calls++);
  const [clouds, whale] = scene.children;
  return {
    scene,
    sky,
    clouds,
    whale,
    advance,
    ready,
    get calls() {
      return calls;
    },
    get wakes() {
      return wakes;
    },
  };
}
test("clouds, hull and falls share one pausable journey and cull unchanged sectors without another upload", (t) => {
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const journey = h.clouds.material.uniforms.journey;
  const { stone } = fallsFixture(h);
  const clip = require("./.compiled/flight-hull").flightHull(
    h.scene,
    h.sky,
    journey,
    stone,
  );
  t.after(() => stone.dispose());
  const hull = h.scene.getObjectByName("Skyship hull"),
    spars = h.scene.getObjectByName("Bridge spars");
  for (const mesh of [
    hull,
    spars,
    h.scene.getObjectByName("Island drives"),
    h.scene.getObjectByName("Skyship falls"),
  ]) {
    assert.ok(mesh.material.uniforms.journey === journey);
  }
  const camera = new T.OrthographicCamera(-130, 130, 50, -50, 0.01, 300);
  camera.position.z = 130;
  function look() {
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    clip(
      new T.Frustum().setFromProjectionMatrix(
        new T.Matrix4().multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      ),
    );
  }
  look();
  assert.equal(hull.count, 48);
  assert.equal(spars.count, 8);
  const version = hull.instanceMatrix.version;
  look();
  assert.equal(hull.instanceMatrix.version, version);
  camera.zoom = 12;
  look();
  assert.ok(hull.count > 0 && hull.count < 48);
  camera.zoom = 1;
  look();
  assert.equal(hull.count, 48);
  h.advance(1, false);
  assert.equal(journey.value, 0.5);
  h.advance(10, true);
  assert.equal(journey.value, 0.5);
  h.advance(95, false);
  assert.equal(journey.value, 0);
});
test("cladding preserves draw order and pending edits when a second lens reuses the hidden tail", (t) => {
  const scene = new T.Scene();
  t.after(() => disposeScene(scene));
  const clip = require("./.compiled/flight-hull").shipSections(
    scene,
    new T.BoxGeometry(),
    new T.ShaderMaterial({ transparent: true }),
    [1, 2, 3, 4, 5, 6].map((x) => new T.Matrix4().makeTranslation(x, 0, 0)),
    "panels",
    (_, m) => [
      new T.Box3().setFromCenterAndSize(
        new T.Vector3().setFromMatrixPosition(m),
        new T.Vector3(),
      ),
    ],
  );
  const [panels] = scene.children;
  const attr = panels.instanceMatrix;
  function show(...indices) {
    clip({ intersectsBox: (box) => indices.includes(box.min.x) });
    assert.equal(panels.visible, indices.length > 0);
    assert.deepEqual(
      Array.from({ length: panels.count }, (_, i) => attr.array[i * 16 + 12]),
      indices,
    );
  }
  show(1, 3, 5);
  attr.clearUpdateRanges();
  const version = attr.version;
  show(1);
  show();
  show(1, 3, 5);
  assert.equal(attr.version, version);
  show(1, 3, 6);
  assert.deepEqual(attr.updateRanges, [{ start: 32, count: 16 }]);
  show();
  show(2, 3, 6);
  assert.deepEqual(attr.updateRanges, [{ start: 0, count: 48 }]);
});

test("every cladding triangle stays in a single culling box when turning past the ends of a spar", (t) => {
  const h = horizon();
  const stone = new T.DataTexture();
  t.after(() => {
    stone.dispose();
    disposeScene(h.scene);
  });
  const clip = require("./.compiled/flight-hull").flightHull(
    h.scene,
    h.sky,
    h.clouds.material.uniforms.journey,
    stone,
  );
  const lens = new T.Frustum();
  const boxes = [];
  // Decline both halves to collect every bound, then expose the whole ship.
  lens.intersectsBox = (box) => {
    boxes.push(box);
    return false;
  };
  clip(lens);
  lens.intersectsBox = () => true;
  clip(lens);
  const m = new T.Matrix4(),
    v = new T.Vector3();
  let first = 0;
  for (const name of ["Skyship hull", "Bridge spars", "Island drives"]) {
    const mesh = h.scene.getObjectByName(name);
    const {
      index,
      attributes: { position },
    } = mesh.geometry;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      const a = boxes[first++],
        b = boxes[first++];
      const points = Array.from({ length: position.count }, (_, j) =>
        v.fromBufferAttribute(position, j).applyMatrix4(m).clone(),
      );
      for (let k = 0; k < index.count; k += 3) {
        const p = points[index.getX(k)],
          q = points[index.getX(k + 1)],
          r = points[index.getX(k + 2)];
        const covers = (box) =>
          box.containsPoint(p) && box.containsPoint(q) && box.containsPoint(r);
        assert.ok(
          covers(a) || covers(b),
          name + " " + i + " triangle " + k / 3,
        );
      }
    }
  }
  assert.equal(first, boxes.length);
});

test("island floors cover the projected plating, including the corners of the moving water bounds", (t) => {
  const { bridges } = require("./.compiled/archipelago");
  const { islandDeck } = require("./.compiled/island-deck");
  const { deckY } = require("./.compiled/deck-bounds");
  const { terrainHeight } = require("./.compiled/terrain");
  const { flightHull, islandScreen } = require("./.compiled/flight-hull");
  const h = horizon(),
    falls = fallsFixture(h);
  const hull = flightHull(
    h.scene,
    h.sky,
    h.clouds.material.uniforms.journey,
    falls.stone,
  );
  const [ground, garden] = islandDeck();
  t.after(() => {
    garden.dispose();
    falls.stone.dispose();
    disposeScene(h.scene);
  });
  const floor = new T.Mesh(ground, new T.MeshBasicMaterial());
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = deckY;
  h.scene.add(floor);
  floor.updateMatrixWorld();
  const { position } = ground.attributes;
  const vertices = [new T.Vector3(), new T.Vector3(), new T.Vector3()],
    normal = new T.Vector3();
  for (let i = 0; i < ground.index.count; i += 3) {
    vertices.forEach((v, j) =>
      v.fromBufferAttribute(position, ground.index.getX(i + j)),
    );
    T.Triangle.getNormal(...vertices, normal);
    assert.ok(
      vertices.every((v) => v.z >= 0) &&
        normal.z > 0 &&
        Math.hypot(normal.x, normal.y) < 1.5 * normal.z,
      "near-plane slope bound",
    );
  }
  const screen = islandScreen(),
    cam = new T.PerspectiveCamera(53, 16 / 9, 0.1, 300);
  const all = new T.Frustum();
  all.intersectsBox = () => true;
  const point = new T.Vector3(),
    ray = new T.Raycaster();
  const sample = (x, y, z) => {
    cam.position.set(x, y, z);
    cam.updateMatrixWorld();
    return screen(cam);
  };
  assert.equal(screen(new T.OrthographicCamera()), undefined);
  for (const r of [0, 8, 20]) assert.equal(sample(0, 2, r), undefined);
  for (const { site } of bridges) {
    for (const height of [-1, 0, 0.14])
      assert.equal(sample(site.x, height, site.z), undefined);
    const x = site.x + 12,
      z = site.z - 7;
    const hill = terrainHeight(x, z);
    assert.equal(sample(x, hill + 0.09, z), undefined);
    cam.setViewOffset(1920, 1080, 1400, 60, 500, 800);
    const exposed = sample(x, hill + 1.32, z);
    const nearRadius = Math.max(
      ...[-1, 1].flatMap((u) =>
        [-1, 1].map((v) =>
          new T.Vector3(u, v, -1).unproject(cam).distanceTo(cam.position),
        ),
      ),
    );
    const blocks = new Set();
    const check = (box) => {
      if (exposed(box)) return true;
      blocks.add(box);
      return false;
    };
    hull(all, check);
    falls.clip(all, check);
    assert.ok(blocks.size > 0);
    for (const box of blocks) {
      for (let i = 0; i < 8; i++) {
        point.set(
          (i & 1 ? box.max : box.min).x,
          (i & 2 ? box.max : box.min).y,
          (i & 4 ? box.max : box.min).z,
        );
        ray.far = point.distanceTo(cam.position);
        ray.set(cam.position, point.sub(cam.position).normalize());
        const hit = ray.intersectObject(floor, false)[0];
        assert.ok(
          hit && hit.distance > nearRadius,
          "the actual hillside is between the near plane and the rejected corner",
        );
      }
    }
    cam.clearViewOffset();
    cam.near = 2;
    cam.updateProjectionMatrix();
    assert.equal(sample(x, hill + 1.32, z), undefined);
    cam.near = 0.1;
    cam.updateProjectionMatrix();
  }
});

test("turning over the islands skips buried ship sectors without extra uploads at rest", (t) => {
  const { flightHull, islandScreen } = require("./.compiled/flight-hull");
  const h = horizon(),
    { stone, water, clip } = fallsFixture(h);
  const hull = flightHull(
    h.scene,
    h.sky,
    h.clouds.material.uniforms.journey,
    stone,
  );
  t.after(() => {
    stone.dispose();
    disposeScene(h.scene);
  });
  const meshes = [
    h.scene.getObjectByName("Skyship hull"),
    h.scene.getObjectByName("Bridge spars"),
    h.scene.getObjectByName("Island drives"),
    water,
  ];
  const lens = new T.Frustum(),
    matrix = new T.Matrix4(),
    screen = islandScreen();
  const draw = (mask) => {
    hull(lens, mask);
    clip(lens, mask);
    return meshes.reduce(
      (sum, o) => sum + (o.count * o.geometry.index.count) / 3,
      0,
    );
  };
  for (const aspect of [16 / 9, 390 / 844]) {
    const cam = new T.PerspectiveCamera(53, aspect, 0.1, 300);
    let full = 0,
      trimmed = 0;
    for (const { site } of require("./.compiled/archipelago").bridges) {
      cam.position.set(site.x, 2.1, site.z);
      for (let i = 0; i < 16; i++) {
        cam.rotation.set(-0.19, (Math.PI * i) / 8, 0, "YXZ");
        cam.updateMatrixWorld();
        lens.setFromProjectionMatrix(
          matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
        );
        full += draw();
        trimmed += draw(screen(cam));
        const before = meshes.map((o) => o.instanceMatrix.version);
        draw(screen(cam));
        assert.deepEqual(
          meshes.map((o) => o.instanceMatrix.version),
          before,
        );
      }
    }
    assert.ok(trimmed > 0 && trimmed < 0.85 * full, trimmed + " of " + full);
  }
});

test("narrow turning views avoid drawing the empty corners beside the diagonal bridges", (t) => {
  const h = horizon(),
    stone = new T.DataTexture();
  t.after(() => {
    stone.dispose();
    disposeScene(h.scene);
  });
  const clip = require("./.compiled/flight-hull").flightHull(
    h.scene,
    h.sky,
    h.clouds.material.uniforms.journey,
    stone,
  );
  const camera = new T.PerspectiveCamera(53, 390 / 844, 0.1, 200);
  const view = new T.Frustum(),
    matrix = new T.Matrix4();
  const spar = h.scene.getObjectByName("Bridge spars");
  const hull = h.scene.getObjectByName("Skyship hull");
  const drives = h.scene.getObjectByName("Island drives");
  let drawn = 0;
  for (const { x, z } of require("./.compiled/archipelago").bridges) {
    camera.position.set(x * 22, 2.1, z * 22);
    for (let i = 0; i < 36; i++) {
      camera.rotation.set(-0.15, (Math.PI * 2 * i) / 36, 0, "YXZ");
      camera.updateMatrixWorld();
      view.setFromProjectionMatrix(
        matrix.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
      clip(view);
      drawn +=
        (spar.count * spar.geometry.index.count) / 3 +
        (hull.count * hull.geometry.index.count) / 3 +
        (drives.count * drives.geometry.index.count) / 3;
    }
  }
  assert.ok(
    drawn > 0 && drawn / 144 < 1650,
    "ship triangles per portrait view " + drawn / 144,
  );
});

test("the four drives close against the gallery skirt without crossing the archive", (t) => {
  const h = horizon();
  const stone = new T.DataTexture();
  t.after(() => {
    stone.dispose();
    disposeScene(h.scene);
  });
  const clip = require("./.compiled/flight-hull").flightHull(
    h.scene,
    h.sky,
    h.clouds.material.uniforms.journey,
    stone,
  );
  const drive = h.scene.getObjectByName("Island drives");
  const hull = h.scene.getObjectByName("Skyship hull");
  assert.equal(drive.material, hull.material);
  assert.equal(drive.material, clip.paint);
  assert.equal(drive.visible, false);
  const all = { intersectsBox: () => true };
  clip(all);
  assert.equal(drive.count, 16);
  const { position: p } = drive.geometry.attributes;
  const shell = hull.geometry.attributes.position;
  const lip = new T.Vector3().fromBufferAttribute(shell, shell.count - 1);
  const radius = Math.hypot(lip.x, lip.z);
  const top = new T.Vector3().fromBufferAttribute(p, 0);
  const bottom = new T.Vector3().fromBufferAttribute(p, 1);
  const tLip = (lip.y - top.y) / (bottom.y - top.y);
  assert.ok(tLip > 0 && tLip < 1);
  // A chord of the coarser collar must emerge outside even the most
  // distant corner of the 48-sided shell by the lower edge of its lip.
  const r = top.z + (bottom.z - top.z) * tLip;
  assert.ok(r * Math.cos(Math.PI / 24) > radius + 0.05);
  assert.ok(top.z < radius - 0.05);
  const { bridges } = require("./.compiled/archipelago");
  const m = new T.Matrix4();
  const point = new T.Vector3();
  for (let i = 0; i < drive.count; i++) {
    drive.getMatrixAt(i, m);
    const { site } = bridges[i >> 2];
    const tip = point.fromBufferAttribute(p, p.count - 2).applyMatrix4(m);
    assert.deepEqual(tip.toArray(), [site.x, -24, site.z]);
    for (let j = 0; j < p.count; j++) {
      point.fromBufferAttribute(p, j).applyMatrix4(m);
      assert.ok(point.y < -11 && Math.hypot(point.x, point.z) > 38);
    }
  }
  const version = drive.instanceMatrix.version;
  clip(all, (box) => box.max.y > -10);
  assert.equal(drive.visible, false);
  clip(all);
  assert.equal(drive.instanceMatrix.version, version);
  assert.ok(drive.count * drive.geometry.index.count / 3 <= 1100);
});

test("hull panels decode whole end seams, constant finish codes per triangle and unit lighting normals", (t) => {
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const stone = new T.DataTexture();
  t.after(() => stone.dispose());
  const sky = { ...h.sky, skyAtlas: { value: new T.Texture() } };
  t.after(() => sky.skyAtlas.value.dispose());
  require("./.compiled/flight-hull").flightHull(
    h.scene,
    sky,
    h.clouds.material.uniforms.journey,
    stone,
  );
  for (const [name, panels] of [
    ["Skyship hull", 6],
    ["Bridge spars", 5],
    ["Island drives", 6],
  ]) {
    const mesh = h.scene.getObjectByName(name);
    assert.equal(mesh.material.uniforms.skyAtlas, sky.skyAtlas);
    assert.equal(mesh.material.uniforms.skyWeights, sky.skyWeights);
    assert.equal(mesh.material.uniforms.strata.value, stone);
    const {
      attributes: { uv, normal },
      index,
    } = mesh.geometry;
    assert.ok(uv.array instanceof Uint8Array && !uv.normalized);
    assert.ok(normal.array instanceof Int8Array && normal.normalized);
    const codes = new Set();
    const vector = new T.Vector3();
    for (let i = 0; i < uv.count; i++) {
      assert.equal(uv.getX(i), Math.floor((i % 14) / 2) * panels);
      assert.ok(
        Math.abs(vector.fromBufferAttribute(normal, i).length() - 1) < 0.008,
      );
    }
    for (let i = 0; i < index.count; i += 3) {
      const code = (j) => Math.floor(uv.getY(index.getX(i + j)) * 0.5);
      codes.add(code(0));
      assert.equal(code(0), code(1));
      assert.equal(code(0), code(2));
    }
    const expected =
      name === "Island drives"
        ? [2, 3, 5, 11]
        : name === "Bridge spars"
          ? [1, 2, 3, 4, 5, 6, 11]
          : [0, 1, 2, 3, 4, 5, 6, 11];
    assert.deepEqual(codes, new Set(expected));
  }
});

test("the six spillways meet their outlets and follow a shared gravity curve on both deck levels", (t) => {
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const air = new (require("./.compiled/crosswind").Crosswind)();
  const { water, clip, land, stone } = fallsFixture(h, air.force);
  assert.equal(water.material.uniforms.crosswind, air.force);
  t.after(() => stone.dispose());
  assert.ok(water.isInstancedMesh);
  assert.equal(water.material.uniforms.strata.value, stone);
  assert.equal(water.material.uniforms.skyWeights, h.sky.skyWeights);
  assert.equal(water.material.forceSinglePass, true);
  assert.equal(water.material.depthWrite, false);
  assert.ok(water.renderOrder > h.clouds.renderOrder && water.renderOrder < 0);
  const { position, uv } = water.geometry.attributes;
  const lens = new T.Frustum();
  const bounds = [];
  lens.intersectsBox = (b) => {
    bounds.push(b);
    return true;
  };
  clip(lens);
  assert.equal(water.count, 6);
  assert.equal(land.children.length, 6);
  const m = new T.Matrix4();
  const p = new T.Vector3();
  for (let i = 0; i < water.count; i++) {
    const gate = land.children[i];
    water.getMatrixAt(i, m);
    const depth = m.elements[5];
    assert.equal(depth, i < 4 ? 18 : 14);
    assert.ok(
      new T.Vector3().setFromMatrixPosition(m).distanceTo(gate.position) < 1e-5,
    );
    let lip = false;
    for (let j = 0; j < position.count; j++) {
      const f = uv.getY(j);
      p.fromBufferAttribute(position, j).applyMatrix4(m);
      if (f === 0 && uv.getX(j) === 0) {
        lip = true;
        assert.ok(p.distanceTo(gate.position) < 1e-5);
      }
      const age = Math.max(0, f) * Math.sqrt((2 * depth) / 9.81);
      assert.ok(Math.abs(p.y - gate.position.y + 4.905 * age * age) < 1e-5);
      const t = Math.max(0, f);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          // Test both extrema of the local flutter and the world-space
          // gust together, including combinations larger than a unit wind.
          p.fromBufferAttribute(position, j);
          p.x += sx * 0.079 * t * t;
          p.z += sz * 0.15 * t;
          p.applyMatrix4(m);
          p.x += sx * 0.76 * t ** 3;
          p.z += (3.5 + sz * 0.76) * t ** 3;
          assert.ok(bounds[i].containsPoint(p));
          if (f === 0 && uv.getX(j) === 0)
            assert.ok(p.distanceTo(gate.position) < 1e-5);
        }
    }
    assert.ok(lip);
  }
  const bytes = [
    water.geometry.index,
    position,
    uv,
    water.instanceMatrix,
  ].reduce((n, a) => n + a.array.byteLength, 0);
  assert.ok(bytes < 2500 && water.geometry.index.count / 3 <= 84);
});

test("the wider plaza falls contract under gravity without oversized transparent tails", (t) => {
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const { water, clip, stone } = fallsFixture(h);
  t.after(() => stone.dispose());
  clip({ intersectsBox: () => true });
  assert.equal(water.count, 6);
  const { index, attributes } = water.geometry;
  const { position, uv } = attributes;
  const matrix = new T.Matrix4();
  const triangle = new T.Triangle();
  let area = 0;
  for (let i = 0; i < water.count; i++) {
    water.getMatrixAt(i, matrix);
    const scale = new T.Vector3().setFromMatrixColumn(matrix, 0).length();
    let mouth = 0, neck = 0, tail = 0;
    for (let k = 0; k < position.count; k++) {
      const age = uv.getY(k);
      const width = Math.abs(position.getX(k)) * scale * 2;
      if (age === 0) mouth = Math.max(mouth, width);
      if (age > 0.4 && age < 0.65) neck = Math.max(neck, width);
      if (age === 1) tail = Math.max(tail, width);
    }
    assert.ok(mouth >= (i < 4 ? 2 : 1.6) && mouth < 2.25);
    assert.ok(neck < mouth && neck > 0.8 * mouth);
    assert.ok(tail > neck && tail <= mouth);
    // Compare the six undeformed sheets in square metres. Counting
    // triangles alone missed the large, nearly invisible final rows.
    for (let k = 0; k < index.count; k += 3) {
      triangle.a.fromBufferAttribute(position, index.getX(k)).applyMatrix4(matrix);
      triangle.b.fromBufferAttribute(position, index.getX(k + 1)).applyMatrix4(matrix);
      triangle.c.fromBufferAttribute(position, index.getX(k + 2)).applyMatrix4(matrix);
      area += triangle.getArea();
    }
  }
  assert.ok(area < 225, "transparent area " + area);
});

test("a narrow view only submits the falls in shot, including the downwind tail", (t) => {
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const { water, clip, stone } = fallsFixture(h);
  t.after(() => stone.dispose());
  const lens = new T.Frustum();
  function aim(x, y, z, w) {
    const cam = new T.OrthographicCamera(-w, w, w, -w, 0.05, 0.5);
    cam.position.set(x, y, z + 0.25);
    cam.updateMatrixWorld();
    lens.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        cam.projectionMatrix,
        cam.matrixWorldInverse,
      ),
    );
    clip(lens);
  }
  aim(0, 0, 0, 1);
  assert.equal(water.visible, false);
  aim(6.85, -0.6, 20.08, 0.1);
  assert.equal(water.count, 1);
  const version = water.instanceMatrix.version;
  aim(7, -12, 25.8, 0.2);
  assert.ok(water.visible);
  assert.equal(water.instanceMatrix.version, version);
  aim(-6.85, -0.6, 20.08, 0.1);
  assert.equal(water.count, 1);
  assert.equal(water.instanceMatrix.version, version + 1);
  assert.ok(water.instanceMatrix.array[12] < 0);
  aim(0, 5, 0, 2);
  assert.equal(water.visible, false);
  assert.equal(water.instanceMatrix.version, version + 1);
});

test("breaches stay in the open channels with the cloud wake centred on the animal", (t) => {
  const { bridges } = require("./.compiled/archipelago");
  const { gardenInner } = require("./.compiled/deck-bounds");
  const { whaleLane } = require("./.compiled/cloud-sea");
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  h.advance(firstDelay, false);
  for (let pass = 0; pass < 10; pass++) {
    for (let i = 1; i < 60; i++) {
      h.advance(duration / 60, false);
      const { position: p } = h.whale;
      const jet = h.clouds.material.uniforms.breach.value;
      const pt = passage(jet.x / duration);
      assert.ok(
        Math.abs(p.x - ((pt.x + jet.w) * jet.z + whaleLane * jet.y)) < 1e-5,
      );
      assert.ok(
        Math.abs(p.z - ((pt.x + jet.w) * jet.y - whaleLane * jet.z)) < 1e-5,
      );
      if (p.y < -3) continue;
      assert.ok(Math.hypot(p.x, p.z) + 9 < gardenInner);
      // Leave the full fluke swing and fin span free of the cliffs.
      for (const { site, radius } of bridges)
        assert.ok(Math.hypot(p.x - site.x, p.z - site.z) > radius + 10);
    }
    h.advance(period - (duration * 59) / 60, false);
  }
});

test("distant cloud banks clear the enlarged gardens and the train's far lens", (t) => {
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const { railRadius } = require("./.compiled/tour");
  const g = h.clouds.geometry;
  const p = g.attributes.origin;
  const drift = Math.hypot(2.35, 1.61, 0.26);
  for (let i = 0; i < g.instanceCount; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    if (p.getY(i) < -12) continue;
    assert.ok(r - drift > railRadius + 8);
    assert.ok(Math.hypot(r + railRadius - 1.14, p.getY(i) - 20) + drift < 280);
  }
});

test("the four cloud outlines preserve every filtered texel of the nimbus atlas", async (t) => {
  // Sharp ships as an optional Next dependency on supported platforms.
  try {
    require.resolve("sharp");
  } catch {
    return t.skip("no image decoder");
  }
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const g = h.clouds.geometry;
  const p = g.attributes.position;
  let fallback = 0;
  for (let i = 0; i < g.index.count; i += 3) {
    const a = new T.Vector3().fromBufferAttribute(p, g.index.getX(i)),
      b = new T.Vector3().fromBufferAttribute(p, g.index.getX(i + 1)),
      c = new T.Vector3().fromBufferAttribute(p, g.index.getX(i + 2));
    const face = b.sub(a).cross(c.sub(a)).z;
    assert.ok(face >= 0);
    fallback += face / 2;
  }
  assert.ok(Math.abs(1 - fallback) < 1e-6);
  for (const [w, hgt] of [
    [1920, 1080],
    [585, 1266],
    [360, 220],
  ]) {
    h.clouds.onBeforeRender({
      getRenderTarget: () => null,
      getCurrentViewport: (v) => v.set(0, 0, w, hgt),
    });
    assert.deepEqual(h.clouds.material.uniforms.bankViewport.value.toArray(), [
      0,
      0,
      w,
      hgt,
    ]);
  }

  const {
    data,
    info: { width, height, channels },
  } = await require("sharp")("public/station/nimbus.webp")
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.deepEqual([width, height, channels], [1024, 768, 4]);
  const w = width / 2,
    tileHeight = height / 2;
  for (let tile = 0; tile < 4; tile++) {
    const attribute = tile < 2 ? g.attributes.hull01 : g.attributes.hull23;
    const outline = Array.from({ length: attribute.count }, (_, i) =>
      (tile % 2
        ? [attribute.getZ(i), attribute.getW(i)]
        : [attribute.getX(i), attribute.getY(i)]
      ).map((n) => n * 0.01),
    );
    for (const block of [8, 16]) {
      const polygon =
        block === 8
          ? outline
          : outline.map(([x, y], i) => [
              x * 0.25 + p.getX(i) * 0.75,
              y * 0.25 + p.getY(i) * 0.75,
            ]);
      const edges = polygon.map(([x, y], i) => {
        const [u, v] = polygon[(i + 1) % polygon.length];
        return (a, b) => (u - x) * (b - y) - (v - y) * (a - x);
      });
      const area = edges.reduce((s, f) => s + f(0, 0), 0) / 2;
      assert.ok(area > 0 && area < (block === 8 ? 0.8 : 0.96));
      // All nonzero mip texels plus their full bilinear footprint must
      // stay inside the outline. WebGL flips this atlas vertically.
      const left = (tile % 2) * w,
        top = (1 - Math.floor(tile / 2)) * tileHeight;
      let opaque = 0,
        min = Infinity;
      // Include footprints from neighbouring tiles. The texture clamps
      // at the outer atlas edge, never at the interior quadrant seams.
      for (
        let y = Math.max(-top, -block);
        y < Math.min(height - top, tileHeight + block);
        y += block
      )
        for (
          let x = Math.max(-left, -block);
          x < Math.min(width - left, w + block);
          x += block
        ) {
          let present = false;
          for (let b = 0; b < block && !present; b++)
            for (let a = 0; a < block; a++)
              if (data[((top + y + b) * width + left + x + a) * 4 + 3]) {
                present = true;
                break;
              }
          if (!present) continue;
          opaque++;
          for (const i of [x - block / 2, x + block * 1.5])
            for (const j of [y - block / 2, y + block * 1.5]) {
              // The untrimmed square itself doesn't sample outside ±.5.
              const u = T.MathUtils.clamp((i / w - 0.5) / 0.985, -0.5, 0.5),
                v = T.MathUtils.clamp(
                  (0.5 - j / tileHeight) / 0.985,
                  -0.5,
                  0.5,
                );
              for (const side of edges) min = Math.min(min, side(u, v));
            }
        }
      assert.ok(
        opaque * block * block > 96000 && min > 0,
        "filtering crossed the edge of tile " + tile + " block " + block,
      );
    }
  }
});
test("one cloud draw, no new uploads per pass, a single breath, still in reduced motion", () => {
  const h = horizon();
  const { geometry: g, material: m } = h.clouds;
  assert.equal(h.clouds.visible, false);
  const map = new T.Texture();
  let lost = 0;
  map.addEventListener("dispose", () => lost++);
  h.ready(map);
  assert.equal(h.wakes, 1);
  assert.equal(h.clouds.visible, true);
  assert.equal(m.uniforms.skyWeights, h.sky.skyWeights);
  const banks = g.instanceCount;
  const emitters = g.attributes.origin.count;
  assert.ok(banks >= 30 && emitters > banks && emitters <= 200);
  const { origin, flow } = g.attributes;
  for (let i = banks; i < emitters; i++) {
    assert.ok(origin.getW(i) > 0 && origin.getW(i) + flow.getW(i) < duration);
  }
  const versions = Object.values(g.attributes).map((a) => a.version);
  h.advance(firstDelay + blowTime - 0.04, false);
  assert.ok(g.instanceCount > banks && g.instanceCount < emitters);
  assert.equal(h.calls, 0);
  const drift = m.uniforms.drift.value;
  h.advance(period * 3, true);
  assert.equal(g.instanceCount, banks);
  assert.equal(m.uniforms.drift.value, drift);
  assert.equal(h.whale.visible, false);
  assert.equal(h.calls, 0);
  h.advance(0.085, false);
  assert.equal(h.calls, 1);
  assert.equal(h.whale.visible, true);
  assert.ok(g.instanceCount > banks && g.instanceCount < emitters);
  for (let i = 0; i < 1200; i++) h.advance(0.1, false);
  assert.equal(h.calls, 2);
  assert.equal(g.instanceCount, banks);
  assert.deepEqual(
    Object.values(g.attributes).map((a) => a.version),
    versions,
  );
  disposeScene(h.scene);
  assert.equal(lost, 1);
});
test("spray ranges include every live emitter across both sides of each time boundary", (t) => {
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const { geometry: g } = h.clouds;
  const banks = g.instanceCount;
  const { origin, flow } = g.attributes;
  let cost = 0;
  let prev = -firstDelay;
  for (let i = 0; i <= duration * 4; i++) {
    for (const offset of [-0.00001, 0, 0.00001]) {
      const sec = i / 4 + offset;
      h.advance(sec - prev, false);
      prev = sec;
      assert.ok(g.instanceCount >= banks && g.instanceCount <= origin.count);
      for (let j = g.instanceCount; j < origin.count; j++) {
        const age = sec - origin.getW(j);
        assert.ok(
          age <= 0 || age >= flow.getW(j),
          "dropped puff " + j + " at " + sec,
        );
      }
      cost += g.instanceCount;
    }
  }
  assert.ok(cost < 0.81 * (duration * 4 + 1) * 3 * origin.count);
  assert.equal(g.instanceCount, banks);
});

test("bank highlights point at each painted halo, blend at dusk and leave moonlight alone", (t) => {
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const u = h.clouds.material.uniforms;
  const renderer = {
    outputColorSpace: T.SRGBColorSpace,
    getCurrentViewport: (v) => v.set(0, 0, 1024, 768),
    getRenderTarget: () => null,
  };
  function bias(day, dusk, night) {
    u.skyWeights.value.set(day, dusk, night);
    h.clouds.onBeforeRender(renderer);
    return u.bankSun.value.clone();
  }
  const day = bias(1, 0, 0),
    dusk = bias(0, 1, 0);
  for (const [sun, pixel] of [
    [day, 2620],
    [dusk, 2490],
  ]) {
    const longitude = Math.atan2(sun.y, -sun.x) / (2 * Math.PI);
    assert.ok(Math.abs((longitude + 1) * 3072 - pixel) < 1e-6);
    const amplitude = Math.hypot(sun.x, sun.y);
    assert.ok(amplitude > 0.04 && sun.z > 0);
    // Keep both sides of the light curve in reach at the extreme corners.
    assert.ok(Math.hypot(1, 0.85 / 2) * amplitude + sun.z / 2 < 0.13);
  }
  const blend = day.clone().multiplyScalar(0.35).addScaledVector(dusk, 0.55);
  assert.ok(bias(0.35, 0.55, 0.1).distanceTo(blend) < 1e-8);
  assert.equal(bias(0, 0, 1).lengthSq(), 0);
});

test("the cloud light curve tracks sky changes on screen and remains linear in the archive target", (t) => {
  const h = horizon();
  t.after(() => disposeScene(h.scene));
  const u = h.clouds.material.uniforms;
  const renderer = {
    outputColorSpace: T.SRGBColorSpace,
    getCurrentViewport: (v) => v.set(0, 0, 1024, 768),
    getRenderTarget: () => null,
  };
  const day = [0.241, 0.362, 0.588],
    sunset = [0.202, 0.105, 0.247],
    dark = [0.011, 0.022, 0.073];
  for (const [x, y, z] of [
    [1, 0, 0],
    [0.35, 0.65, 0],
    [0, 1, 0],
    [0.25, 0.25, 0.5],
    [0, 0, 1],
    [0.1, 0, 0.9],
  ]) {
    u.skyWeights.value.set(x, y, z);
    for (const target of [null, {}, null]) {
      renderer.getRenderTarget = () => target;
      h.clouds.onBeforeRender(renderer);
      for (let i = 0; i < 3; i++) {
        const a = u.shade.value.getComponent(i),
          b = u.lit.value.getComponent(i),
          c = u.glow.value.getComponent(i),
          d = u.wash.value.getComponent(i);
        for (let j = 0; j <= 100; j++) {
          const l = j / 100;
          const expected =
            x * T.MathUtils.lerp(day[i], [1.04, 1, 0.92][i], l) +
            y * T.MathUtils.lerp(sunset[i], [1, 0.635, 0.32][i], l * l) +
            z * T.MathUtils.lerp(dark[i], [0.149, 0.27, 0.52][i], l * l);
          const fit = a + l * (b + l * (c + l * d));
          if (target) assert.ok(Math.abs(fit - expected) < 1e-6);
          else
            assert.ok(
              Math.abs(fit - (1.055 * expected ** (1 / 2.4) - 0.055)) * 255 <
                1.51,
            );
        }
      }
    }
  }
});
test("the sky and lower cloud sheet share the deck tile and paused voyage without taking ownership", () => {
  const scene = new T.Scene(),
    stone = require("./.compiled/limestone").limestone(),
    map = new T.Texture();
  let stoneDisposals = 0,
    mapDisposals = 0;
  stone.addEventListener("dispose", () => stoneDisposals++);
  map.addEventListener("dispose", () => mapDisposals++);
  const sky = require("./.compiled/plaza-sky").addSky(scene, stone, () => map);
  const sea = cloudSea(scene, sky.uniforms, () => {}, { load() {} });
  const advance = cloudWhale(scene, sky.uniforms, sea, () => {});
  const [dome, banks] = scene.children;
  const u = dome.material.uniforms;
  assert.equal(u.journey, banks.material.uniforms.journey);
  assert.equal(u.strata.value, stone);
  assert.equal(stone.wrapS, T.RepeatWrapping);
  assert.equal(stone.wrapT, T.RepeatWrapping);
  assert.equal(sky.uniforms.strata, undefined);
  assert.equal(dome.renderOrder, 100);
  const version = stone.version;
  advance(95.5, false);
  assert.equal(u.journey.value, 47.75);
  advance(12, true);
  assert.equal(u.journey.value, 47.75);
  sky(0, 1);
  assert.equal(u.skyWeights.value.z, 1);
  advance(0.5, false);
  assert.equal(u.journey.value, 0);
  assert.equal(stone.version, version);
  disposeScene(scene);
  assert.equal(mapDisposals, 1);
  assert.equal(stoneDisposals, 0);
  stone.dispose();
});

test("a late cloud texture cannot revive a disposed plaza", () => {
  const h = horizon();
  disposeScene(h.scene);
  let lost = 0;
  const map = new T.Texture();
  map.addEventListener("dispose", () => lost++);
  h.ready(map);
  assert.equal(lost, 1);
  assert.equal(h.wakes, 0);
  assert.equal(h.clouds.visible, false);
});
