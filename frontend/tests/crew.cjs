const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  hosts,
  meeting,
  hostInReach,
  suggestions,
} = require("./.compiled/crew.js");
const { commuter, promenade } = require("./.compiled/promenade.js");
const { Walker, withinReach, spawn } = require("./.compiled/movement.js");
const { landing } = require("./.compiled/atlas.js");
const { zones } = require("./.compiled/zones.js");
const { RouteCamera } = require("./.compiled/boom.js");

test("the three meetings finish away from doors and face the right host at 30, 60 and 144 Hz", () => {
  assert.equal(hostInReach(spawn), undefined);
  for (const host of hosts) {
    const point = meeting(host);
    const pose = landing(point);
    assert.equal(hostInReach(pose), host);
    assert.equal(withinReach(pose), undefined);
    assert.equal(hostInReach({ ...host, z: host.z + 2.68 }), undefined);
    assert.equal(hostInReach({ ...host, z: host.z + 2.68 }, host), host);
    assert.equal(hostInReach({ ...host, z: host.z + 3 }, host), undefined);
    assert.ok(Math.abs(pose.x + Math.sin(pose.heading) * 1.65 - host.x) < 1e-9);
    assert.ok(Math.abs(pose.z + Math.cos(pose.heading) * 1.65 - host.z) < 1e-9);
    for (const start of [
      spawn,
      ...zones.map(landing),
      ...hosts.map((h) => landing(meeting(h))),
    ]) {
      for (const hz of [30, 60, 144]) {
        const walker = new Walker(start);
        walker.walkTo(point);
        const cam = new RouteCamera();
        cam.begin(pose);
        let yaw = start.yaw;
        for (
          let i = 0,
            n =
              hz *
              (walker.remaining / require("./.compiled/movement").RUN + 2.5);
          i < n;
          i++
        ) {
          yaw = cam.step(walker, yaw, 1 / hz, false);
          walker.step(1 / hz);
          if (!walker.goal && Math.abs(Math.cos(yaw - pose.yaw) - 1) < 1e-6)
            break;
        }
        assert.equal(walker.goal, null);
        assert.equal(walker.active, undefined);
        assert.equal(hostInReach(walker.pose), host);
        assert.ok(Math.cos(yaw - pose.yaw) > 0.99999);
      }
    }
  }
});

test("commuters keep a steady stride and clear every pavilion and guide for a full orbit", () => {
  const p = {},
    q = {};
  for (let i = 0; i < 4; i++) {
    for (let frame = 0; frame < 3600; frame += 4) {
      const t = frame / 60;
      const yaw = commuter(i, t, p);
      commuter(i, t + 1 / 60, q);
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      assert.ok(Math.abs(d * 60 - 1.23) < 0.001);
      assert.ok(
        ((q.x - p.x) * Math.sin(yaw) + (q.z - p.z) * Math.cos(yaw)) / d > 0.999,
      );
      for (const z of zones)
        assert.ok(Math.hypot(p.x - z.x, p.z - z.z) > z.radius + 0.5);
      for (const h of hosts) assert.ok(Math.hypot(p.x - h.x, p.z - h.z) > 1.1);
    }
  }
});

// Use the actual floor instances so the measurements include packing,
// root orientation, the route and the shoe solver. Keep all seven in view.
function plazaPass(t) {
  const scene = new T.Scene(),
    people = promenade(scene),
    view = new T.OrthographicCamera(-10, 10, 8, -8, 0.01, 60);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  view.position.set(0, 7, 21);
  view.lookAt(0, 0, 0);
  view.updateMatrixWorld();
  const patch = scene.children.find((m) => m.geometry.attributes.shadowBounds);
  const cloth = scene.children.find(
    (m) => m.geometry.attributes.panel && !m.geometry.attributes.haircut,
  );
  const root = new T.Matrix4();
  function step(p, dt) {
    people.advance(p, dt, false);
    people.show(view);
    assert.equal(patch.count, hosts.length + 4);
    patch.getMatrixAt(hosts.length, root);
    const e = root.elements;
    return { x: e[12], z: e[14], yaw: Math.atan2(e[8], e[10]) };
  }
  return { step, cloth };
}

test("a passer-by bends around either side of a traveller and keeps the loaded sole on the path", (t) => {
  const { deckY } = require("./.compiled/deck-bounds");
  const matrix = new T.Matrix4(),
    pad = new T.Vector3();
  for (const hz of [30, 60, 120]) {
    for (const offset of [-0.7, 0, 0.7]) {
      const { step, cloth } = plazaPass(t);
      const p = {};
      commuter(0, 3.25, p);
      const scale = 1 + offset / Math.hypot(p.x, p.z);
      p.x *= scale;
      p.z *= scale;
      let last = step(p, 0);
      const soles = [];
      const { panel } = cloth.geometry.attributes;
      for (let i = 0; i < cloth.count; i++) {
        if (panel.getX(i) === 0.9375 && panel.getY(i) === 0.3125)
          soles.push(i);
      }
      assert.equal(soles.length, 14);
      const feet = soles
        .slice(hosts.length * 2, hosts.length * 2 + 2)
        .map((index) => ({ index, pads: [null, null] }));
      let contacts = 0;
      for (let f = 1; f <= 6.5 * hz; f++) {
        const a = step(p, 1 / hz);
        const dx = a.x - last.x,
          dz = a.z - last.z;
        const pace = hz * Math.hypot(dx, dz);
        assert.ok(Math.hypot(a.x - p.x, a.z - p.z) > 0.82);
        assert.ok(pace > 1 && pace < 1.5, "unexpected lunge");
        assert.ok(Math.cos(a.yaw - Math.atan2(dx, dz)) > 0.999, "crabbing");
        for (const foot of feet) {
          cloth.getMatrixAt(foot.index, matrix);
          for (let j = 0; j < 2; j++) {
            pad.set(0, -0.5, j - 0.5).applyMatrix4(matrix);
            if (Math.abs(pad.y - deckY) > 1e-6) foot.pads[j] = null;
            else if (!foot.pads[j]) foot.pads[j] = pad.clone();
            else {
              contacts++;
              assert.ok(pad.distanceTo(foot.pads[j]) < 0.02, "sliding shoe");
            }
          }
        }
        if (f === 3 * hz) assert.deepEqual(step(p, 0), a);
        last = a;
      }
      assert.ok(contacts > 3 * hz);
      const nominal = {};
      commuter(0, 6.5, nominal);
      assert.ok(Math.hypot(last.x - nominal.x, last.z - nominal.z) < 1e-5);
    }
  }
});

test("crossing the ring at a run or stopping on it leaves room for the passer-by", (t) => {
  const { RUN } = require("./.compiled/movement");
  const point = {};
  const bearing = commuter(0, 1, point) - Math.PI / 2;
  for (const direction of [-1, 1]) {
    for (const stop of [true, false]) {
      const { step } = plazaPass(t);
      const p = {};
      for (let i = 0; i <= 150; i++) {
        const elapsed = i / 60 - 1;
        const r = RUN * direction * (stop ? Math.min(elapsed, 0) : elapsed);
        p.x = point.x + r * Math.sin(bearing);
        p.z = point.z + r * Math.cos(bearing);
        const a = step(p, i ? 1 / 60 : 0);
        assert.ok(Math.hypot(a.x - p.x, a.z - p.z) > 0.57, "overlap");
        const nominal = {};
        commuter(0, i / 60, nominal);
        assert.ok(Math.hypot(a.x - nominal.x, a.z - nominal.z) <= 0.921);
      }
    }
  }
});

test("freezing pedestrians for photos or dialogue keeps transforms stable and does not move the walk camera", () => {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera();
  camera.position.set(0, 2, 18);
  camera.updateMatrixWorld();
  const people = promenade(scene);
  function matrices() {
    return scene.children.map((m) =>
      Array.from(m.instanceMatrix.array.subarray(0, m.count * 16)),
    );
  }
  people.advance(spawn, 0, true);
  people.show(camera);
  const a = matrices();
  people.advance(spawn, 1, true);
  people.show(camera);
  assert.deepEqual(matrices(), a);
  for (const h of hosts) {
    const view = people.frame(h, 0.45);
    const v = new T.Vector3(h.x, 1.62, h.z).project(view);
    assert.ok(
      Math.abs(v.x) < 0.001 && v.y < 0.8 && v.y > 0.2 && v.z > 0 && v.z < 1,
    );
    assert.notDeepEqual(matrices(), a);
  }
  people.show(camera);
  assert.deepEqual(matrices(), a);
  people.advance(spawn, 0.06, false);
  people.show(camera);
  assert.notDeepEqual(matrices(), a);
  assert.deepEqual(camera.position.toArray(), [0, 2, 18]);
});

test("each guide points to real posts by slug and the observatory follows the public feed without reordering it", () => {
  const { existsSync } = require("node:fs");
  const articles = hosts
    .flatMap((h) => h.topics)
    .map((slug) => ({ slug }))
    .reverse();
  for (const a of articles)
    assert.ok(existsSync("content/posts/" + a.slug + "/index.mdx"), a.slug);
  const news = [1, 3, 2].map((i) => ({
    storyId: i,
    updated: i,
    slug: "community:" + i,
  }));
  const combined = Object.freeze([...news, ...articles]);
  for (const host of hosts) {
    const result = suggestions(host, combined);
    assert.deepEqual(
      result.map((a) => a.slug),
      [
        ...host.topics,
        ...(host.id === "sao" ? ["community:3", "community:2"] : []),
      ],
    );
    assert.deepEqual(suggestions(host, []), []);
    assert.deepEqual(suggestions(host, [{ slug: "other" }]), [
      { slug: "other" },
    ]);
  }
});

test("island views thin fine accents per walker without reuploading stationary faces, uniforms or shadows", () => {
  const scene = new T.Scene(),
    people = promenade(scene);
  people.advance(spawn, 0, true);
  const camera = new T.PerspectiveCamera(53, 16 / 9, 0.1, 240);
  function shot(distance, zoom = 1, photo = false) {
    camera.position.set(0, 1.5, distance);
    camera.lookAt(0, 1.5, 0);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    people.show(camera, undefined, false, undefined, photo);
    return scene.children.reduce((n, o) => n + o.count, 0);
  }
  const stable = scene.children.filter(
    (m) => m.geometry.attributes.panel || m.geometry.attributes.shadowBounds,
  );
  const versions = () =>
    stable.flatMap((m) =>
      [
        m.instanceMatrix,
        m.instanceColor,
        ...Object.values(m.geometry.attributes),
      ]
        .filter(Boolean)
        .map((a) => (a.data ?? a).version),
    );
  const capture = () =>
    scene.children.map((m) =>
      [m.instanceMatrix, m.instanceColor, m.geometry.attributes.crewAlpha]
        .filter(Boolean)
        .map((a) => a.array.slice(0, m.count * a.itemSize)),
    );
  const near = shot(34),
    full = capture(),
    before = versions();
  const mixed = shot(53);
  const remote = shot(85);
  assert.ok(remote < mixed && mixed < near);
  // Both counts fall when the cuffs share the sleeve panel. Budget
  // each range directly so reducing close-ups doesn't penalise far views.
  assert.ok(remote <= 237 && near <= 339);
  assert.deepEqual(versions(), before);
  assert.equal(shot(85, 2.6), near);
  assert.deepEqual(capture(), full);
  assert.deepEqual(versions(), before);
  assert.equal(shot(85), remote);
  assert.equal(shot(85, 1, true), near);
  assert.deepEqual(capture(), full);
  // Mai is the closest at ~49 m. Keep her trim until crossing the far
  // threshold, and wait to add it back across the nearer threshold.
  const approaching = shot(58);
  assert.ok(approaching > remote && approaching < near);
  assert.equal(shot(76), remote);
  assert.equal(shot(58), remote);
  assert.ok(shot(51) > remote);
  assert.equal(shot(34), near);
  assert.deepEqual(capture(), full);
  assert.deepEqual(versions(), before);
});

test("four island orbits keep all seven shadows and faces with compact distant submissions", () => {
  for (const aspect of [16 / 9, 390 / 844]) {
    const scene = new T.Scene(),
      people = promenade(scene);
    const camera = new T.PerspectiveCamera(53, aspect, 0.1, 250);
    const head = scene.children.find((o) => o.geometry.attributes.haircut);
    const shadow = scene.children.find(
      (o) => o.geometry.attributes.shadowBounds,
    );
    for (let i = 0; i < 360; i++) {
      const a = (i * Math.PI) / 45;
      camera.position.set(88 * Math.sin(a), 2, 88 * Math.cos(a));
      camera.lookAt(0, 1.34, 0);
      camera.updateMatrixWorld();
      people.advance(spawn, 1 / 60, false);
      people.show(camera);
      assert.equal(head.count, 7);
      assert.equal(shadow.count, 7);
      let faces = 0,
        bytes = 0;
      for (const m of scene.children) {
        const g = m.geometry;
        faces += (m.count * Math.min(g.drawRange.count, g.index.count)) / 3;
        bytes += m.instanceMatrix.updateRanges.reduce(
          (n, r) => n + 4 * r.count,
          0,
        );
      }
      assert.ok(faces <= 6600, faces + " triangles");
      assert.ok(bytes <= 15200, bytes + " bytes");
    }
  }
});

test("an island lens reuses the distant cast without changing faces, bones, shadow uploads or photo detail", () => {
  const scene = new T.Scene(),
    people = promenade(scene);
  const camera = new T.PerspectiveCamera(53, 16 / 9, 0.1, 250);
  people.advance(spawn, 0, true);
  const profiles = scene.children
    .filter((m) => Number.isFinite(m.geometry.drawRange.count))
    .map((m) => m.geometry);
  function shot(distance, zoom = 1, photo = false) {
    camera.position.set(0, 1.5, distance);
    camera.lookAt(0, 1.5, 0);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    people.show(camera, undefined, false, undefined, photo);
    return profiles.map((g) => ({ ...g.drawRange }));
  }
  const versions = () =>
    scene.children.flatMap((m) =>
      [
        m.instanceMatrix,
        m.instanceColor,
        m.geometry.index,
        ...Object.values(m.geometry.attributes),
      ]
        .filter(Boolean)
        .map((a) => (a.data ?? a).version),
    );
  const medium = shot(65),
    before = versions();
  assert.deepEqual(shot(83), medium);
  const far = shot(90);
  assert.deepEqual(shot(83), far);
  assert.deepEqual(shot(79), far);
  assert.deepEqual(shot(76), medium);
  assert.deepEqual(shot(90), far);
  assert.deepEqual(shot(90, 1.3), medium);
  assert.deepEqual(versions(), before);
  let reduced = 0;
  for (const [i, g] of profiles.entries()) {
    if (g.attributes.haircut) assert.deepEqual(far[i], medium[i]);
    else {
      assert.equal(far[i].start, medium[i].start + medium[i].count);
      assert.ok(far[i].count < medium[i].count);
      reduced++;
    }
    assert.equal(far[i].start + far[i].count, g.index.count);
  }
  assert.equal(reduced, 2);
  assert.deepEqual(shot(90), far);
  assert.ok(shot(90, 1, true).every((r) => r.start === 0));
  assert.deepEqual(shot(90), far);
  assert.ok(shot(90, 12).every((r) => r.start === 0));
});

test("the wide lens shares distant outlines until a zoom, photograph or conversation needs the fine seams", () => {
  const scene = new T.Scene(),
    people = promenade(scene);
  const camera = new T.PerspectiveCamera(53, 1.7, 0.1, 200);
  people.advance(spawn, 0, true);
  camera.position.set(0, 2, 18);
  camera.lookAt(0, 1.66, 11);
  camera.updateMatrixWorld();
  const count = () =>
    scene.children.reduce(
      (sum, o) =>
        sum +
        (Math.min(o.geometry.drawRange.count, o.geometry.index.count) *
          o.count) /
          3,
      0,
    );
  const profiles = scene.children
    .map((o) => o.geometry)
    .filter((g) => Number.isFinite(g.drawRange.count));
  assert.equal(profiles.length, 3);
  const high = profiles.map((g) => g.drawRange.count);
  people.show(camera);
  const far = count();
  assert.equal(far, 8566);
  for (const [i, g] of profiles.entries()) {
    assert.equal(g.drawRange.start, high[i]);
    assert.ok(g.drawRange.count + high[i] <= g.index.count);
    assert.ok(Math.max(...g.index.array) < g.attributes.position.count);
  }
  people.show(camera, undefined, false, undefined, true);
  const full = count();
  assert.equal(full, 12970);
  people.show(camera);
  assert.equal(count(), far);
  camera.zoom = 1.2;
  camera.updateProjectionMatrix();
  people.show(camera);
  assert.equal(count(), far);
  camera.zoom = 1.6;
  camera.updateProjectionMatrix();
  people.show(camera);
  for (const g of profiles) assert.equal(g.drawRange.start, 0);
  camera.zoom = 1.2;
  camera.updateProjectionMatrix();
  people.show(camera);
  assert.equal(count(), full);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  people.show(camera);
  assert.equal(count(), far);
  people.frame(hosts[0], 0.5);
  for (const [i, g] of profiles.entries()) {
    assert.equal(g.drawRange.start, 0);
    assert.equal(g.drawRange.count, high[i]);
    assert.equal(g.index.version, 0);
  }
});
test("the cast of an off-camera guide stays on the floor as her shadow crosses the edge of the frame", () => {
  const scene = new T.Scene(),
    people = promenade(scene);
  const camera = new T.OrthographicCamera(-0.16, 0.16, 0.16, -0.16, 0.05, 30);
  const host = hosts[0];
  const patch = scene.children.find((o) => o.geometry.attributes.shadowBounds);
  const faces = scene.children.find((o) => o.geometry.attributes.haircut);
  people.advance(spawn, 0, true);
  function look(x, z) {
    camera.position.set(host.x + x, 5, host.z + z);
    camera.rotation.set(-Math.PI / 2, 0, 0);
    camera.updateMatrixWorld();
    people.show(camera, host);
  }
  look(0, 0);
  assert.equal(faces.count, 1);
  assert.equal(patch.count, 1);
  const spine = patch.geometry.attributes.joint0;
  // Use the real projected head, well beyond the standing silhouette.
  const x = spine.getZ(0),
    z = spine.getW(0);
  assert.ok(Math.hypot(x, z) > 1.24);
  look(x, z);
  assert.equal(faces.count, 0);
  assert.equal(patch.count, 1);
  assert.equal(patch.visible, true);
  assert.equal(spine.getZ(0), x);
  assert.equal(spine.getW(0), z);
  look(-x, -z);
  assert.equal(patch.count, 0);
  look(0, 0);
  assert.equal(faces.count, 1);
  assert.equal(patch.count, 1);
  camera.position.set(host.x, 1.6, host.z + 3);
  camera.rotation.set(0, 0, 0);
  camera.updateMatrixWorld();
  people.show(camera, host);
  assert.equal(faces.count, 1);
  assert.equal(patch.count, 0);
});

test("four full promenade turns keep the moving crowd within the landscape and portrait budgets", () => {
  const samples = 1440;
  const player = new T.Vector3(0, 0, 11);
  for (const [aspect, limit, matrixBytes] of [
    [16 / 9, 6030, 8270],
    [390 / 844, 1420, 2570],
  ]) {
    const scene = new T.Scene(),
      people = promenade(scene);
    const camera = new T.PerspectiveCamera(53, aspect, 0.1, 200);
    let triangles = 0,
      bytes = 0,
      draws = 0;
    for (let t = 0; t < samples; t++) {
      const a = (t * Math.PI) / 180;
      camera.position.set(6.5 * Math.sin(a), 1.74, 11 + 6.5 * Math.cos(a));
      camera.lookAt(0, 1.5, 11);
      camera.updateMatrixWorld();
      people.advance(player, 1 / 60, false);
      people.show(camera, undefined, false, player);
      for (const o of scene.children) {
        if (!o.visible) continue;
        draws++;
        for (const range of o.instanceMatrix.updateRanges)
          bytes += 4 * range.count;
        const g = o.geometry;
        triangles += (o.count * Math.min(g.index.count, g.drawRange.count)) / 3;
      }
    }
    assert.ok(
      bytes / samples <= matrixBytes,
      bytes / samples + " bytes per frame",
    );
    const average = triangles / samples;
    assert.ok(average > limit * 0.75 && average < limit, average);
    assert.ok(draws <= samples * (aspect > 1 ? 5 : 4));
  }
});

test("the phone portrait, overview and a view turned away submit different visible batches", () => {
  const scene = new T.Scene();
  const people = promenade(scene);
  people.advance(spawn, 0, true);
  const camera = new T.PerspectiveCamera(53, 1.7, 0.1, 200);
  const count = () => scene.children.reduce((sum, m) => sum + m.count, 0);
  camera.position.set(0, 2, 18);
  camera.lookAt(0, 1.66, 11);
  camera.updateMatrixWorld();
  people.show(camera);
  const wide = count();
  people.frame(hosts[1], 0.5);
  const portrait = count();
  assert.ok(portrait > 0 && wide > portrait * 2);
  camera.lookAt(0, 2, 21);
  camera.updateMatrixWorld();
  people.show(camera);
  assert.equal(count(), 0);
  camera.lookAt(0, 1.66, 11);
  camera.updateMatrixWorld();
  people.show(camera);
  assert.equal(count(), wide);
});

test("dialogue ties each recommendation to its own post and credits a guest even with a reused slug", () => {
  const { guideNote } = require("./.compiled/crew.js");
  const notes = new Set();
  for (const host of hosts) {
    assert.equal(guideNote(host), host.line);
    assert.equal(guideNote(host, { slug: "unlisted" }), host.line);
    for (const slug of host.topics) {
      const note = guideNote(host, { slug });
      assert.notEqual(note, host.line);
      notes.add(note);
      const guest = guideNote(host, { slug, storyId: 42, author: "writer123" });
      assert.notEqual(note, guest);
      assert.match(guest, /@writer123/);
    }
  }
  assert.equal(notes.size, 5);
});

test("walk, portrait and photo cameras restore Mai independently at the same plaza position", () => {
  const scene = new T.Scene();
  const people = promenade(scene);
  const player = new T.Vector3(-6, -0.069, 5);
  const mai = hosts.find((h) => h.id === "sach");
  const heads = scene.children.find((m) => m.geometry.attributes.haircut);
  const { crewAlpha } = heads.geometry.attributes;
  // A single face instance per person, even after crowd compaction.
  function coverage() {
    const m = new T.Matrix4();
    for (let i = 0; i < heads.count; i++) {
      heads.getMatrixAt(i, m);
      if (Math.hypot(m.elements[12] - mai.x, m.elements[14] - mai.z) < 0.35)
        return crewAlpha.getX(i);
    }
    return 0;
  }
  people.advance(player, 0, true);
  for (const aspect of [1360 / 820, 390 / 844]) {
    const lens = new T.PerspectiveCamera(53, aspect, 0.05, 200);
    lens.position.set(
      player.x + 6.95 * Math.sin(0.45),
      1.54,
      player.z + 6.95 * Math.cos(0.45),
    );
    lens.lookAt(player.x, 1.66, player.z);
    lens.updateMatrixWorld();
    people.show(lens, undefined, false, player);
    assert.equal(coverage(), 0);
    people.frame(mai, aspect);
    assert.equal(coverage(), 1);
    people.show(lens, undefined, false, player);
    assert.equal(coverage(), 0);
    people.show(lens);
    assert.equal(coverage(), 1);
    people.show(lens, undefined, true);
    assert.equal(heads.count, 0);
  }
});

function greetingView() {
  const scene = new T.Scene();
  const crowd = promenade(scene);
  const view = new T.PerspectiveCamera(55, 1.8, 0.1, 120);
  view.position.set(0, 2, 24);
  view.lookAt(0, 1.2, 0);
  view.updateMatrixWorld();
  const head = scene.children.find((m) => m.geometry.attributes.haircut);
  const shader = {
    uniforms: {},
    vertexShader: T.ShaderLib.basic.vertexShader,
    fragmentShader: T.ShaderLib.basic.fragmentShader,
  };
  head.material.onBeforeCompile(shader);
  const smile = shader.uniforms.crewSmile.value;
  const show = (photo = false) => {
    crowd.show(view, undefined, false, undefined, photo);
    return smile.toArray();
  };
  return { scene, crowd, head, smile, show };
}

test("passers-by glance to either side, then look ahead again after passing", (t) => {
  const { scene, crowd, head, show } = greetingView();
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const point = { x: 0, z: 0 };
  const matrix = new T.Matrix4();
  let clock = 0;
  function angle(photo) {
    show(photo);
    head.getMatrixAt(hosts.length, matrix);
    return Math.atan2(matrix.elements[8], matrix.elements[10]);
  }
  function approach(across, along, dt = 0.1, reduced = false) {
    if (!reduced) clock += dt;
    const yaw = commuter(0, clock, point);
    crowd.advance(
      {
        x: point.x + across * Math.cos(yaw) + along * Math.sin(yaw),
        z: point.z - across * Math.sin(yaw) + along * Math.cos(yaw),
      },
      dt,
      reduced,
    );
    const active = angle(false);
    const diff = active - angle(true);
    assert.equal(angle(false), active);
    return Math.atan2(Math.sin(diff), Math.cos(diff));
  }
  for (const side of [-1, 1]) {
    let turn;
    for (let i = 0; i < 4; i++) turn = approach(1.6 * side, 1.3);
    assert.ok(turn * side > 0.17 && turn * side < 0.75, String(turn));
    assert.equal(approach(0, -3, 0), turn);
    for (let i = 0; i < 10; i++) turn = approach(1.6 * side, -1.3);
    assert.ok(Math.abs(turn) < 0.001);
    approach(1.6 * side, 1.3);
    assert.equal(approach(1.6 * side, 1.3, 0.1, true), 0);
  }
});

test("each guide greets the approaching visitor once, independently of frame rate and boundary jitter", () => {
  for (const hz of [30, 60, 144]) {
    for (const [i, host] of hosts.entries()) {
      const { crowd, head, show } = greetingView();
      const at = (distance) => ({
        x: host.x + Math.sin(host.yaw) * distance,
        z: host.z + Math.cos(host.yaw) * distance,
      });
      const visit = (distance) => {
        crowd.advance(at(distance), 1 / hz, false);
        const slots = show();
        assert.ok(slots.every((v, j) => j === i || !v));
        return slots[i];
      };
      assert.equal(visit(5), 0);
      assert.equal(visit(3.7), 0);
      const panels = head.geometry.attributes.panel;
      const before = panels.version;
      let frames = 0;
      for (let j = 1; j <= hz * 2; j++) {
        const active = visit(j % 2 ? 3.83 : 3.77);
        if (active) {
          assert.ok(j / hz > 0.35 && j / hz < 0.75);
          frames++;
        }
      }
      assert.ok(frames / hz > 0.31 && frames / hz < 0.4);
      assert.equal(panels.version, before);
      assert.equal(visit(4.5), 0);
      visit(3.6);
      for (let j = 0; j < hz / 2; j++) visit(3.6);
      assert.equal(visit(3.6), 1);
    }
  }
});

test("on desktop and phone the companion clears each guide's face across the conversation range", (t) => {
  const { explorer } = require("./.compiled/visitorModel.js");
  const { animateVisitor } = require("./.compiled/visitor.js");
  const { CompanionMoments } = require("./.compiled/companion-moments.js");
  const { walkFocus, walkReach } = require("./.compiled/lens.js");
  const { frameBoom, boomLimit } = require("./.compiled/boom.js");
  const scene = new T.Scene();
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const crowd = promenade(scene);
  const head = scene.children.find((o) => o.geometry?.attributes.haircut);
  const rig = explorer(scene);
  const w = new Walker({ ...spawn });
  const moments = new CompanionMoments();
  moments.enabled = true;
  const animate = animateVisitor(rig, moments);
  const lens = new T.PerspectiveCamera(53, 1.6, 0.1, 280);
  const target = new T.Vector3();
  function advance(dt, time, reduced, pitch, boom) {
    moments.company = crowd.advance(w.pose, dt, reduced, pitch, boom);
    animate(w, time * 1000, dt, reduced);
    rig.bot.updateWorldMatrix(true, false);
  }
  function aim(aspect, zoom, pitch = 0.147) {
    lens.aspect = aspect;
    lens.updateProjectionMatrix();
    const { x, z, yaw } = w.pose;
    const u = Math.sin(yaw), v = Math.cos(yaw);
    const reach = walkReach(aspect, zoom);
    target.set(x, walkFocus(reach), z);
    const arm = boomLimit(w.pose, u, v, reach * Math.cos(pitch));
    frameBoom(lens, target, u, v, arm, reach, pitch);
    lens.updateMatrixWorld();
    crowd.show(lens, undefined, false, rig.body.position);
  }
  // Use the actual glass, fin and face vertices, excluding hair and
  // spectacles. The atlas identifies the speaker after instance packing.
  const point = new T.Vector3();
  const face = new T.Box2(), drone = new T.Box2();
  const matrix = new T.Matrix4();
  function bounds(box, mesh, transform, part) {
    const pos = mesh.geometry.attributes.position;
    const tags = mesh.geometry.attributes.headPart;
    box.makeEmpty();
    for (let i = 0; i < pos.count; i++) {
      if (tags && tags.getX(i) !== part) continue;
      point.fromBufferAttribute(pos, i).applyMatrix4(transform).project(lens);
      box.expandByPoint(point);
    }
  }
  function overlap(index) {
    const { panel } = head.geometry.attributes;
    let slot = 0;
    while (slot < head.count &&
      (panel.getX(slot) !== index * 0.25 || panel.getY(slot) !== 0.5)) slot++;
    if (slot === head.count) return -1;
    head.getMatrixAt(slot, matrix);
    bounds(face, head, matrix, 0);
    if (face.max.x < -1 || face.min.x > 1 || face.max.y < -1 || face.min.y > 1) return -1;
    bounds(drone, rig.bot.children[0], rig.bot.matrixWorld);
    return Number(face.intersectsBox(drone));
  }
  let visible = 0, aligned = 0;
  for (const [i, host] of hosts.entries()) {
    for (const d of [1.2, 1.65, 2.48, 2.91]) {
      w.pose = {
        ...landing(meeting(host)),
        x: host.x + Math.sin(host.yaw) * d,
        z: host.z + Math.cos(host.yaw) * d,
      };
      for (let j = -10; j <= 10; j++) {
        w.pose.yaw = host.yaw + j * 0.14;
        for (const pitch of [-0.26, 0.147, 0.31, 0.57, 0.9, 1.18]) {
          for (const aspect of [16 / 9, 390 / 844]) {
            for (const zoom of [1, 1.8, 2.6]) {
              advance(0, 0, true, pitch, walkReach(aspect, zoom));
              aim(aspect, zoom, pitch);
              const blocked = overlap(i);
              if (blocked < 0) continue;
              visible++;
              if (pitch === 0.147 && zoom > 1 && drone.max.x > -1)
                assert.ok(drone.max.y < 0.82, "fin behind navigation");
              if (drone.max.x > face.min.x && drone.min.x < face.max.x) aligned++;
              assert.equal(blocked, 0, [host.name, d, pitch, aspect, zoom, j].join(" "));
            }
          }
        }
      }
    }
  }
  assert.ok(visible > 6000 && aligned > 1050, [visible, aligned].join("/"));
});

test("a single answering bow follows a host, with no reaction from passers or reduced motion", () => {
  for (const hz of [30, 60, 144]) {
    const { crowd } = greetingView();
    const point = meeting(hosts[0]);
    const signal = crowd.advance(spawn, 0, false);
    assert.deepEqual(signal, { lift: 0, reach: 0, tuck: 0, reply: 0 });
    let count = 0, active = false, peak = 0, time = 0;
    for (let i = 0; i < 2 * hz; i++) {
      assert.equal(crowd.advance(point, 1 / hz, false), signal);
      assert.equal(signal.lift, 1);
      if (signal.reply > 0 && !active) count++;
      active = signal.reply > 0;
      if (signal.reply > peak) {
        peak = signal.reply;
        time = i / hz;
      }
    }
    assert.equal(count, 1);
    assert.ok(peak > 0.99 && Math.abs(time - 0.867) <= 1 / hz);
    crowd.advance(spawn, 1 / hz, false);
    for (let i = 0; i < hz * 2; i++) {
      crowd.advance(point, 1 / hz, true);
      assert.equal(signal.reply, 0);
      assert.equal(signal.lift, 1);
    }
    const passer = {};
    const solo = greetingView().crowd;
    for (let i = 0; i < hz; i++) {
      commuter(3, (i + 1) / hz, passer);
      const { lift, reply } = solo.advance(passer, 1 / hz, false);
      assert.equal(lift, 1);
      assert.equal(reply, 0);
    }
  }
});

test("a greeting survives a portrait repack and yields to photos, conversation and reduced motion", () => {
  const { crowd, head, smile, show } = greetingView();
  const host = hosts[2];
  const point = meeting(host);
  crowd.advance(point, 1 / 60, false);
  crowd.advance(point, 0.55, false);
  assert.deepEqual(show(), [0, 0, 1]);
  const matrix = new T.Matrix4();
  head.getMatrixAt(2, matrix);
  assert.deepEqual(show(true), [0, 0, 0]);
  const neutral = new T.Matrix4();
  head.getMatrixAt(2, neutral);
  assert.ok(matrix.elements[9] < neutral.elements[9] - 0.1);
  assert.deepEqual(show(), [0, 0, 1]);
  crowd.frame(host, 16 / 9);
  assert.equal(head.count, 1);
  assert.equal(smile.z, 0);
  assert.deepEqual(show(), [0, 0, 1]);
  crowd.advance(point, 1 / 60, true);
  assert.deepEqual(show(), [0, 0, 0]);
  crowd.advance(point, 0.01, false);
  assert.deepEqual(show(), [0, 0, 0]);
  crowd.advance(spawn, 0.3, true);
  crowd.advance(point, 0.3, true);
  crowd.advance(point, 0.55, false);
  assert.deepEqual(show(), [0, 0, 0]);
});
