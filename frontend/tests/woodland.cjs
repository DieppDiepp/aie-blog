const assert = require("node:assert/strict");
const test = require("node:test");
const T = require("three");
const lib = (name) => require("./.compiled/" + name);
const { woods, onIsland } = lib("woodland");
const { Walker, resolve } = lib("movement");
const { landing } = lib("atlas");
const { disposeScene } = lib("parts");
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test("each forest leaves the doors, water and scenic camera open and has safe room for trunk detours", () => {
  const { walkObstacles, vistas } = lib("island-paths");
  const { tarn } = lib("terrain");
  for (const { bridge, trees, solids } of woods) {
    const pool = tarn(bridge),
      { site } = bridge;
    const anchor = vistas.find((v) => v.vista.anchor.site === site.id).vista
      .anchor;
    const mouth = onIsland(bridge, 0, bridge.radius);
    const dx = mouth.x - anchor.x,
      dz = mouth.z - anchor.z;
    assert.equal(trees.length, 78);
    for (const tree of trees) {
      const u = (tree.z - site.z) * bridge.x - (tree.x - site.x) * bridge.z;
      const v = -(tree.x - site.x) * bridge.x - (tree.z - site.z) * bridge.z;
      assert.ok(v <= 0 || Math.abs(u) >= 6.49);
      assert.ok(Math.hypot((u - pool.x) / pool.rx, (v - pool.z) / pool.rz) > 1);
      const t = Math.max(
        0,
        Math.min(
          1,
          ((tree.x - anchor.x) * dx + (tree.z - anchor.z) * dz) /
            (dx * dx + dz * dz),
        ),
      );
      assert.ok(
        dist(tree, { x: anchor.x + dx * t, z: anchor.z + dz * t }) >= 5.49,
      );
    }
    for (const p of solids) {
      assert.ok(dist(p, site) + p.radius + 0.8 < bridge.radius - 0.2);
      for (const q of [...solids, ...walkObstacles])
        if (p !== q) assert.ok(dist(p, q) > p.radius + q.radius + 0.81);
      const end = landing({ ...p, id: "pin" });
      assert.ok(dist(end, p) > p.radius);
      const pos = { x: p.x, z: p.z };
      assert.equal(resolve(pos), p);
      assert.ok(Math.abs(dist(pos, p) - p.radius) < 1e-6);
    }
  }
});

test("the movement grid covers a whole dash substep at every trunk, wall and cell edge", () => {
  const { walkObstacles, nearbyObstacles } = lib("island-paths");
  const { sweepMargin } = lib("archipelago");
  const zones = [...walkObstacles, ...woods.flatMap((w) => w.solids)];
  assert.ok(sweepMargin >= 27 / 120);
  let worst = 0;
  for (const zone of zones) {
    for (let i = 0; i < 64; i++) {
      const angle = (i * Math.PI) / 32;
      for (const radius of [0, zone.radius - 1e-7, zone.radius + 27 / 120]) {
        const p = {
          x: zone.x + Math.cos(angle) * radius,
          z: zone.z + Math.sin(angle) * radius,
        };
        const nearby = nearbyObstacles(p);
        assert.ok(nearby.includes(zone));
        worst = Math.max(worst, nearby.length);
        if (radius < zone.radius) assert.equal(resolve(p), zone);
      }
    }
  }
  assert.ok(worst <= 8, "local candidate count " + worst);
  assert.equal(nearbyObstacles({ x: 0, z: 11 }).length, 0);
});

test("assisted walks from either side of every new solid go around it without catching", () => {
  for (const { solids } of woods)
    for (const p of solids) {
      for (const sign of [-1, 1]) {
        const a = { x: p.x + sign * 1.48, z: p.z },
          b = { x: p.x - sign * 1.48, z: p.z };
        const w = new Walker({ ...a, yaw: 0, heading: 0 });
        w.walkTo(b);
        assert.ok(w.waypoints.length >= 3);
        for (let i = 0; i < 110 && w.goal; i++) {
          w.step(sign > 0 ? 1 / 30 : 1 / 60);
          assert.ok(dist(w.pose, p) >= p.radius - 1e-6);
        }
        assert.ok(dist(w.pose, b) < 0.2, JSON.stringify([p, w.pose, b]));
      }
    }
});

function slots() {
  const pending = new Set();
  return {
    defer(run) {
      pending.add(run);
      return () => pending.delete(run);
    },
    take() {
      const [first] = pending;
      assert.ok(first);
      pending.delete(first);
      return first;
    },
    get count() {
      return pending.size;
    },
    flush() {
      let steps = 0;
      while (pending.size) {
        assert.ok(++steps < 24);
        this.take()(-1);
      }
      return steps;
    },
  };
}

test("the bridge streams one household, keeps it across a turn and drops it on the way back", async () => {
  const scene = new T.Scene();
  let wakes = 0;
  const idle = slots();
  const forest = lib("forest").forest(scene, () => wakes++, idle.defer);
  assert.ok(!require.cache[require.resolve("./.compiled/pet-models")]);
  const camera = new T.PerspectiveCamera(58, 16 / 9, 0.1, 150);
  const look = (at) => {
    camera.position.set(at.x, 2, at.z + 3);
    camera.lookAt(at.x, 3, at.z);
    camera.updateMatrixWorld();
    forest.view(camera, new T.Vector3(at.x, 1.5, at.z));
  };
  const hub = { x: 0, z: 6 };
  forest.advance(woods[0].bridge.site, 0, true);
  forest.advance(hub, 0, true);
  await new Promise((r) => setImmediate(r));
  assert.equal(wakes, 0);
  assert.equal(idle.count, 0);
  forest.advance(woods[0].bridge.site, 0, true);
  assert.equal(idle.count, 1);
  for (let i = 0; i < 3; i++) idle.take()(-1); // tree variants
  idle.take()(-1); // prop
  idle.take()(-1); // first pet
  const late = idle.take();
  forest.advance(hub, 0, true);
  late(Infinity);
  assert.equal(idle.count, 0);
  assert.ok(
    !scene.getObjectByName("woodland-decor-" + woods[0].bridge.site.id),
  );
  assert.equal(scene.getObjectByName("Meadow companions"), undefined);
  for (const { bridge, trees } of woods) {
    const near = trees[0];
    forest.advance(near, 0, true);
    forest.advance(near, 0, true);
    assert.equal(scene.getObjectByName("Meadow companions"), undefined);
    assert.equal(idle.count, 1);
    assert.ok(idle.flush() >= 8);
    look(near);
    const mesh = scene.getObjectByName("Meadow companions");
    assert.ok(
      mesh && scene.getObjectByName("woodland-decor-" + bridge.site.id),
    );
    const detail = scene.children.filter((o) => o.name.startsWith("Canopy "));
    assert.ok(detail.length > 0 && detail.length <= 3);
    const versions = detail.map((o) => o.instanceMatrix.version);
    look(near);
    assert.deepEqual(
      detail.map((o) => o.instanceMatrix.version),
      versions,
    );
    let disposals = 0;
    mesh.geometry.addEventListener("dispose", () => disposals++);
    forest.advance(onIsland(bridge, 0, bridge.radius + 15), 0, true);
    assert.equal(scene.getObjectByName("Meadow companions"), mesh);
    forest.advance(hub, 0, true);
    look(hub);
    assert.equal(disposals, 1);
    assert.ok(
      !scene.children.some((o) =>
        /^(Canopy |Meadow |woodland-decor)/.test(o.name),
      ),
    );
  }
  forest.advance(woods[0].bridge.site, 0, true);
  assert.equal(idle.count, 1);
  forest.dispose();
  assert.equal(idle.count, 0);
  disposeScene(scene);
});

test("pets share one lit batch, the chicks follow the hen and reduced motion freezes all joints", () => {
  for (const [index, { bridge }] of woods.entries()) {
    const pets = lib("assembly")
      .assembly(lib("wildlife").assemblePets(bridge, index))
      .finish();
    const [mesh, shadow] = pets.root.children;
    assert.equal(shadow.count, 7);
    assert.ok(mesh.geometry.index.count <= 6000 * 3);
    const shader = {
      uniforms: {},
      vertexShader: T.ShaderLib.lambert.vertexShader,
    };
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /pivot\*vec4\(position/);
    assert.doesNotMatch(shader.vertexShader, /#include <begin_vertex>/);
    const joints = shader.uniforms.articulation.value;
    assert.ok(joints.length <= 60);
    assert.equal(
      Math.max(...mesh.geometry.attributes.joint.array),
      joints.length - 1,
    );
    const pos = () =>
      Array.from({ length: 7 }, (_, i) => {
        const m = new T.Matrix4();
        shadow.getMatrixAt(i, m);
        return new T.Vector3().setFromMatrixPosition(m);
      });
    const at = bridge.site;
    pets.advance(at, 0, false);
    let last = pos();
    const travelled = last.map(() => 0);
    for (let i = 0; i < 360; i++) {
      pets.advance(at, 0.1, false);
      const all = pos();
      all.forEach((p, i) => {
        travelled[i] += dist(p, last[i]);
      });
      last = all;
      for (const p of all) {
        assert.ok(Number.isFinite(p.y) && dist(p, at) > 7);
        assert.ok(mesh.geometry.boundingSphere.containsPoint(p));
      }
      for (const chick of all.slice(3)) assert.ok(dist(chick, all[2]) < 2.6);
    }
    // A full circuit can end within centimetres of the starting point.
    assert.ok(travelled.every((m) => m > 8 && m < 28));
    const frozen = joints.map((m) => m.clone());
    pets.advance(at, 0.1, true);
    assert.deepEqual(joints, frozen);
    disposeScene(pets.root);
  }
});

test("the four silhouette buffers stay light and returning reproduces every flower", () => {
  const { islandStory } = lib("island-stories"),
    { packPosition } = lib("plaza-batches");
  const { assembly } = lib("assembly");
  let bytes = 0,
    total = 0;
  for (const { bridge } of woods) {
    const story = islandStory(bridge);
    packPosition(story.mesh);
    const g = story.mesh.geometry;
    for (const a of [g.index, ...Object.values(g.attributes)])
      bytes += a.array.byteLength;
    const first = assembly(story.meadow()).finish().geometry;
    const second = assembly(story.meadow()).finish().geometry;
    assert.deepEqual(first.index.array, second.index.array);
    for (const k of ["position", "color", "normal"])
      assert.deepEqual(first.attributes[k].array, second.attributes[k].array);
    assert.ok(first.index.count >= 9000);
    assert.ok(g.userData.farCount < (g.index.count + first.index.count) * 0.62);
    total += g.index.count + first.index.count;
    first.dispose();
    second.dispose();
    disposeScene(story.mesh);
  }
  assert.ok(bytes <= 305000, "opening bytes " + bytes);
  assert.equal(total, 28572 * 3);
});

test("turns trim the landmark draw without dropping any packed triangle in the view", () => {
  const camera = new T.PerspectiveCamera(53, 1, 0.04, 300),
    frustum = new T.Frustum(),
    projection = new T.Matrix4();
  const point = new T.Vector3(),
    bounds = new T.Box3();
  for (const { bridge } of woods) {
    const story = lib("island-stories").islandStory(bridge),
      { mesh } = story;
    lib("plaza-batches").packPosition(mesh);
    mesh.updateMatrixWorld();
    const g = mesh.geometry,
      index = g.index.array,
      pos = g.attributes.position;
    const vertices = Array.from({ length: pos.count }, (_, i) =>
      new T.Vector3()
        .fromBufferAttribute(pos, i)
        .applyMatrix4(mesh.matrixWorld),
    );
    let hidden = 0,
      trimmed = 0,
      shown = 0;
    for (const aspect of [16 / 9, 390 / 844])
      for (const radius of [19, 60]) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        for (let i = 0; i < 18; i++) {
          const a = (Math.PI * i) / 9;
          camera.position.set(
            bridge.site.x + radius * Math.sin(a),
            3,
            bridge.site.z + radius * Math.cos(a),
          );
          camera.lookAt(point.set(bridge.site.x, 5, bridge.site.z));
          if (i % 4 === 1) camera.rotateY(1.28);
          camera.updateMatrixWorld();
          frustum.setFromProjectionMatrix(
            projection.multiplyMatrices(
              camera.projectionMatrix,
              camera.matrixWorldInverse,
            ),
          );
          story.clip(camera.position, frustum);
          const { start, count } = g.drawRange,
            end = start + count;
          assert.equal(story.near, radius === 19);
          assert.equal(mesh.visible, count > 0);
          const max = story.near ? index.length : g.userData.farCount;
          assert.ok(
            start >= 0 && end <= max && start % 3 === 0 && end % 3 === 0,
          );
          if (!mesh.visible) hidden++;
          else if (count < max) trimmed++;
          else shown++;
          for (let j = 0; j < max; j += 3) {
            if (j >= start && j < end) continue;
            bounds.makeEmpty();
            for (let k = 0; k < 3; k++)
              bounds.expandByPoint(vertices[index[j + k]]);
            assert.ok(
              !frustum.intersectsBox(bounds),
              bridge.site.id + " lost triangle " + j / 3,
            );
          }
        }
      }
    assert.ok(hidden && trimmed && shown, bridge.site.id);
    assert.equal(g.index.version, 0);
    disposeScene(mesh);
  }
});

test("only one hillside meadow is built in idle slices, clipped, reused and retired safely", () => {
  const idle = slots(),
    land = new T.Group();
  const stories = woods.map((w) => lib("island-stories").islandStory(w.bridge));
  let woke = 0,
    materialReleased = 0;
  for (const { mesh } of stories)
    mesh.material.addEventListener("dispose", () => materialReleased++);
  const stream = lib("meadow-stream").meadowStream(
    land,
    stories,
    () => woke++,
    idle.defer,
  );
  stream.approach(0);
  idle.take()(-1);
  const stale = idle.take();
  stream.approach(1);
  stale(Infinity);
  assert.equal(woke, 0);
  assert.equal(land.children.length, 0);
  stream.approach(1);
  assert.equal(idle.count, 1);
  assert.ok(idle.flush() > 10);
  assert.equal(woke, 1);
  const [mesh] = land.children;
  assert.equal(land.children.length, 1);
  assert.equal(mesh.material[0], stories[1].mesh.material);
  let released = 0;
  mesh.geometry.addEventListener("dispose", () => released++);
  const camera = new T.PerspectiveCamera(88, 1, 0.1, 150);
  const { site } = woods[1].bridge;
  camera.position.set(site.x, 60, site.z);
  const aim = (y) => {
    camera.lookAt(site.x, y, site.z + 0.02);
    camera.updateMatrixWorld();
    const f = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    stories[1].clip(camera.position, f);
    stream.view(f);
    return mesh.geometry.groups.reduce((n, p) => n + p.count, 0);
  };
  assert.equal(aim(0), mesh.geometry.index.count);
  camera.position.x = site.x + 60;
  aim(0);
  assert.equal(mesh.visible, false);
  camera.position.x = site.x;
  assert.equal(aim(90), 0);
  assert.equal(mesh.visible, true);
  assert.equal(aim(0), mesh.geometry.index.count);
  stream.approach(1);
  assert.equal(idle.count, 0);
  stream.approach(-1);
  assert.equal(released, 1);
  assert.equal(materialReleased, 0);
  assert.equal(land.children.length, 0);
  stream.approach(3);
  stream.dispose();
  assert.equal(idle.count, 0);
  assert.equal(woke, 1);
  for (const { mesh } of stories) disposeScene(mesh);
});

test("turns and teleports never build trees in the view pass or lose a visible instance during the swap", (t) => {
  const scene = new T.Scene(),
    idle = slots(),
    art = lib("forest-art");
  let wakes = 0;
  const forest = lib("forest").forest(scene, () => wakes++, idle.defer);
  const build = t.mock.method(art, "forestTree");
  const hub = { x: 0, z: 0 };
  const nearby = () =>
    scene.children.filter((o) => o.name.startsWith("Canopy "));
  for (const [i, { trees }] of woods.entries()) {
    const p = trees[0],
      at = new T.Vector3(p.x, 1, p.z);
    const cam = new T.PerspectiveCamera(
      53,
      i % 2 ? 390 / 844 : 16 / 9,
      0.1,
      200,
    );
    function sample(sign = 1) {
      cam.position.set(p.x, 3, p.z + 7 * sign);
      cam.lookAt(at);
      cam.updateMatrixWorld();
      const before = build.mock.callCount();
      forest.view(cam, at);
      assert.equal(build.mock.callCount(), before);
      const matrices = [];
      for (const mesh of scene.children) {
        if (!mesh.isInstancedMesh || !mesh.visible) continue;
        for (let j = 0; j < mesh.count; j++)
          matrices.push(
            Array.from(
              mesh.instanceMatrix.array.subarray(j * 16, j * 16 + 16),
            ).join(","),
          );
      }
      assert.ok(matrices.length > 0);
      return matrices.sort();
    }
    forest.advance(p, 0, true);
    const forward = sample(),
      backward = sample(-1);
    assert.equal(nearby().length, 0);
    const before = build.mock.callCount();
    idle.take()(-1);
    assert.equal(build.mock.callCount(), before + 1);
    assert.deepEqual(sample(-1), backward);
    let released = 0;
    nearby()[0].geometry.addEventListener("dispose", () => released++);
    const late = idle.take();
    forest.advance(hub, 0, true);
    forest.advance(p, 0, true);
    late(Infinity);
    assert.equal(released, 1);
    assert.equal(nearby().length, 0);
    assert.equal(idle.count, 1);
    for (let variant = 1; variant <= 3; variant++) {
      idle.take()(-1);
      assert.equal(nearby().length, variant);
      assert.deepEqual(sample(-1), backward);
      assert.equal(
        nearby().some((mesh) => mesh.visible),
        variant === 3,
      );
    }
    assert.equal(wakes, i + 1);
    assert.deepEqual(sample(), forward);
    assert.ok(nearby().some((mesh) => mesh.visible));
    forest.advance(hub, 0, true);
    forest.advance(p, 0, true);
    assert.deepEqual(sample(), forward);
    forest.advance(hub, 0, true);
    assert.equal(idle.count, 0);
    assert.equal(nearby().length, 0);
  }
  forest.dispose();
  disposeScene(scene);
});

test("island culling matches testing all 312 crowns on fast turns and distant views", () => {
  const { terrainHeight } = lib("terrain");
  const { deckY } = lib("deck-bounds");
  const scene = new T.Scene(),
    forest = lib("forest").forest(scene, () => {});
  const trees = woods.flatMap(({ trees }) =>
    trees.map(({ x, z, scale }) => ({
      x: Math.fround(x),
      bounds: new T.Sphere(
        new T.Vector3(x, deckY + terrainHeight(x, z) + 5.1 * scale, z),
        6.95 * scale,
      ),
    })),
  );
  const at = new T.Vector3();
  const sites = [{ x: 0, z: 11 }, ...woods.map((w) => w.trees[7])];
  for (const aspect of [390 / 844, 16 / 9]) {
    const camera = new T.PerspectiveCamera(53, aspect, 0.1, 180);
    for (const { x, z } of sites) {
      at.set(x, 1, z);
      for (let frame = 0; frame < 32; frame++) {
        const yaw = (frame * 13 * Math.PI) / 16;
        camera.position.set(
          x + 7 * Math.sin(yaw),
          2.3 + 1.5 * Math.cos(yaw * 3),
          z + 7 * Math.cos(yaw),
        );
        camera.lookAt(at);
        camera.updateMatrixWorld();
        const lens = forest.view(camera, at);
        const expected = trees
          .filter((t) => lens.intersectsSphere(t.bounds))
          .map((t) => t.x);
        const actual = [];
        for (const mesh of scene.children) {
          if (!mesh.visible || !mesh.isInstancedMesh) continue;
          for (let i = 0; i < mesh.count; i++)
            actual.push(mesh.instanceMatrix.array[i * 16 + 12]);
        }
        assert.deepEqual(
          actual.sort((a, b) => a - b),
          expected.sort((a, b) => a - b),
        );
      }
    }
  }
  forest.dispose();
  disposeScene(scene);
});

test("ambient frames skip tree tests until the lens, region or horizontal position changes", (t) => {
  const scene = new T.Scene(),
    forest = lib("forest").forest(scene, () => {});
  const camera = new T.PerspectiveCamera(45, 1, 0.1, 180);
  camera.updateMatrixWorld();
  const at = new T.Vector3(0, 1, 0);
  const check = t.mock.method(T.Frustum.prototype, "intersectsSphere");
  forest.view(camera, at);
  const count = check.mock.callCount();
  assert.equal(count, 4 + 2 * 78); // Four island tests and just two forests
  at.y += 0.1;
  forest.view(camera, at);
  assert.equal(check.mock.callCount(), count);
  camera.aspect = 2;
  camera.updateProjectionMatrix();
  forest.view(camera, at);
  assert.equal(check.mock.callCount(), count * 2);
  camera.rotation.y = 0.6;
  camera.updateMatrixWorld();
  forest.view(camera, at);
  const turned = check.mock.callCount() - count * 2;
  assert.equal(turned, 4 + 78);
  at.x += 1;
  forest.view(camera, at);
  assert.equal(check.mock.callCount(), count * 2 + turned * 2);
  forest.advance(woods[0].bridge.site, 0, true);
  forest.view(camera, at);
  assert.equal(check.mock.callCount(), count * 2 + turned * 2 + 3 + 2 * 78);
  forest.dispose();
  disposeScene(scene);
});
