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

test("the bridge streams one household, keeps it across a turn and drops it on the way back", async () => {
  const scene = new T.Scene();
  let wakes = 0;
  const forest = lib("forest").forest(scene, () => wakes++);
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
  assert.equal(scene.getObjectByName("Meadow companions"), undefined);
  for (const { bridge, trees } of woods) {
    const near = trees[0];
    forest.advance(near, 0, true);
    forest.advance(near, 0, true);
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
  disposeScene(scene);
});

test("pets share one lit batch, the chicks follow the hen and reduced motion freezes all joints", () => {
  for (const [index, { bridge }] of woods.entries()) {
    const pets = lib("wildlife").inhabitants(bridge, index);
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
