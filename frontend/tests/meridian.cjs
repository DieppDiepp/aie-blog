const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const lib = (n) => require("./.compiled/" + n);
const { shutterPose, domeShutters } = lib("astronomy/shutters");
const { domeShell } = lib("astronomy/shell");
const { observatoryRoom } = lib("astronomy/foyer");
const { disposeScene } = lib("parts");
const { roomSpace, indoorWalk } = lib("room-walk");
const { pavilionScale } = lib("zones");
const { scaleShell } = lib("pavilion-size");
const site = lib("zones").zones.find((s) => s.id === "sky");
const space = roomSpace(site);
function build(near = true) {
  const root = new T.Scene(),
    land = new T.Group(),
    gate = new T.Group();
  root.add(land, gate);
  scaleShell(land);
  scaleShell(gate);
  const m = Object.fromEntries(
    "ink brass ivory orange glass copper grey amber white cyan"
      .split(" ")
      .map((k) => [k, new T.MeshStandardMaterial()]),
  );
  const pane = new T.MeshStandardMaterial({ transparent: true });
  domeShell(
    land,
    m,
    pane,
    lib("glazing").skyLighting(new T.Texture(), new T.Vector3(1, 0, 0)),
  );
  const set = domeShutters(gate, land, m, pane);
  const pose = (t) => {
    set(t);
    root.updateMatrixWorld(true);
  };
  if (near) pose(0);
  return { root, land, gate, pose, gateDrive: set, pane };
}
test("the scored glass follows the sliding frames and meets the observatory grid at the closed seam", () => {
  const { root, gate, pose, pane, land } = build();
  const doors = gate.getObjectsByProperty("material", pane);
  const [left, right] = doors.map((d) => d.geometry.attributes.uv);
  const shell = land
    .getObjectsByProperty("material", pane)
    .map((o) => o.geometry.attributes.uv);
  const [crown, wall] = shell;
  assert.equal(crown.getY(crown.count - 1), wall.getY(0));
  assert.equal(wall.getY(wall.count - 1), 192);
  assert.equal(wall.getX(0), right.getX(6));
  assert.equal(wall.getX(wall.count - 1) - 192, left.getX(0));
  for (let i = 0; i < left.count; i += 7) {
    assert.equal(left.getX(i + 6), right.getX(i));
    assert.equal(left.getY(i + 6), right.getY(i));
  }
  const ticks = doors.map((d) => d.geometry.attributes.uv.array.slice());
  const point = (d) =>
    d.localToWorld(
      new T.Vector3().fromBufferAttribute(d.geometry.attributes.position, 3),
    );
  const closed = doors.map(point);
  for (const progress of [0.48, 1, 0.69, 0]) {
    pose(progress);
    for (const [i, door] of doors.entries()) {
      const uv = door.geometry.attributes.uv;
      assert.ok(uv.array instanceof Uint8Array && !uv.normalized);
      assert.deepEqual(uv.array, ticks[i]);
      assert.equal(uv.version, 0);
      const travel = point(door).distanceTo(closed[i]);
      assert.ok(progress ? travel > 0.05 : travel < 1e-5);
    }
  }
  disposeScene(root);
});

test("the far meridian keeps both panes, switches the whole drive atomically and frees it on a U-turn", () => {
  const { root, gate, pose, gateDrive, pane } = build(false);
  const outline = gate.getObjectByName("Meridian outline");
  const panes = gate.getObjectsByProperty("material", pane);
  assert.equal(panes.length, 2);
  const before = panes.map((p) => p.geometry);
  let freed = 0,
    lostGlass = 0;
  pane.addEventListener("dispose", () => lostGlass++);
  let tris = 0,
    draws = 0;
  gate.traverseVisible((m) => {
    if (m.isMesh) {
      draws++;
      tris += (m.geometry.index ?? m.geometry.attributes.position).count / 3;
    }
  });
  assert.ok(draws <= 3 && tris < 1400);
  for (const n of [0, 1, 2, 3]) {
    for (let i = 0; i < n; i++) {
      assert.equal(gateDrive.prepare(), i === 2);
      if (i < 2) {
        assert.equal(outline.parent, gate);
        assert.ok(!gate.getObjectByName("Meridian pinions"));
      }
    }
    pose(1);
    const wheel = gate.getObjectByName("Meridian pinions");
    assert.ok(wheel);
    assert.equal(outline.parent, null);
    wheel.geometry.addEventListener("dispose", () => freed++);
    for (const p of panes) assert.ok(Math.abs(p.parent.rotation.y) > 0.3);
    gateDrive.evict();
    gateDrive.evict();
    assert.equal(freed, n + 1);
    assert.equal(lostGlass, 0);
    assert.equal(outline.parent, gate);
    assert.ok(!gate.getObjectByName("Meridian drive"));
    panes.forEach((p, i) => {
      assert.equal(p.geometry, before[i]);
      assert.equal(Math.abs(p.parent.rotation.y), 0);
    });
    gateDrive.prepare();
    gateDrive.evict();
    assert.equal(outline.parent, gate);
  }
  disposeScene(root);
  assert.equal(lostGlass, 1);
});

test("observatory catches lift out of their sockets before turning and the rack retraces both pinions", () => {
  const { root, gate, pose } = build();
  const lever = gate.getObjectByName("Meridian locks");
  const wheel = gate.getObjectByName("Meridian pinions");
  const read = (mesh, i) => {
    const m = new T.Matrix4();
    mesh.getMatrixAt(i, m);
    return m;
  };
  const locked = [0, 1].map((i) => read(lever, i));
  const atRest = read(wheel, 0);
  pose(0.085);
  for (const i of [0, 1]) {
    const centre = (m) => new T.Vector3().setFromMatrixPosition(m);
    assert.ok(
      Math.abs(centre(locked[i]).distanceTo(centre(read(lever, i))) - 0.067) <
        1e-6,
    );
  }
  pose(0.3);
  assert.ok(read(wheel, 0).equals(atRest));
  assert.equal(shutterPose(0.3).release, 1);
  const leaves = gate.getObjectsByProperty("name", "Spherical door");
  assert.equal(leaves.length, 2);
  let previous = 0;
  for (const t of [0.3, 0.4, 0.6, 0.77, 1]) {
    pose(t);
    const { angle, spin } = shutterPose(t);
    assert.ok(angle >= previous);
    assert.ok(Math.abs(spin - (angle * 160) / 12) < 1e-8);
    assert.equal(leaves[0].rotation.y, -angle);
    assert.equal(leaves[1].rotation.y, angle);
    previous = angle;
  }
  assert.ok(Math.abs(previous - (9 * Math.PI) / 80) < 1e-8);
  assert.ok(!read(wheel, 0).equals(atRest));
  const version = lever.instanceMatrix.version;
  pose(1);
  assert.equal(lever.instanceMatrix.version, version);
  pose(0.5);
  pose(0);
  assert.ok(read(wheel, 0).equals(atRest));
  for (const i of [0, 1]) assert.ok(read(lever, i).equals(locked[i]));
  disposeScene(root);
});
test("the real shell, doors and suspended telescope leave the visitor corridor clear", () => {
  const { root, gate, pose } = build();
  const hit = (x, y) =>
    new T.Raycaster(
      new T.Vector3(x, y, 4.1 * pavilionScale),
      new T.Vector3(0, 0, -1),
      0,
      3.4 * pavilionScale,
    ).intersectObjects(root.children, true).length;
  for (const x of [-0.3, 0.3]) assert.ok(hit(x, 1.54) > 0);
  pose(1);
  for (const x of [-0.58, 0, 0.58])
    for (const y of [1.1, 1.7, 2.42])
      assert.equal(hit(x, y), 0, JSON.stringify({ x, y }));
  let triangles = 0,
    draws = 0;
  gate.traverse((m) => {
    if (m.isMesh) {
      draws++;
      triangles +=
        ((m.geometry.index ?? m.geometry.attributes.position).count / 3) *
        (m.count ?? 1);
    }
  });
  assert.ok(triangles < 10000 && draws <= 6);
  disposeScene(root);
});
test("a camera crosses only the open aperture, including interrupted walks and skipped returns", () => {
  for (const aspect of [390 / 844, 16 / 9])
    for (const hz of [24, 60, 144])
      for (const turn of [0.47, 1, 0]) {
        const start = lib("atlas").landing(site);
        const walker = new (lib("movement").Walker)({ ...start });
        const cam = new T.PerspectiveCamera(53, aspect, 0.05, 140);
        space.place(cam.position, 0, 11);
        cam.position.y = 3;
        cam.lookAt(site.x, 1.44, site.z);
        cam.updateMatrixWorld();
        const path = indoorWalk(site, walker, cam);
        if (turn === 0) path.skip();
        let last = 0;
        const advance = () => {
          const view = path.tick(1 / hz, false);
          const { x, z } = space.local(view.position);
          if (z < 3.7 * pavilionScale) {
            assert.equal(path.aperture, 1);
            if (z > 2.45 * pavilionScale) assert.ok(Math.abs(x) < 0.1);
            assert.ok(view.position.y < 2.86);
          }
        };
        for (let i = 0; i < 5 * hz && !path.inside; i++) {
          advance();
          assert.ok(path.aperture >= last);
          last = path.aperture;
          if (turn === 0.47 && last >= turn) break;
        }
        assert.equal(path.inside, turn !== 0.47);
        path.exit();
        if (turn === 0) path.tick(0, true);
        for (let i = 0; i < 5 * hz && !path.finished; i++) {
          advance();
          assert.ok(path.aperture <= last);
          last = path.aperture;
        }
        assert.ok(path.finished);
        assert.equal(path.aperture, 0);
        assert.ok(
          Math.hypot(walker.pose.x - start.x, walker.pose.z - start.z) < 1e-6,
        );
      }
});
test("the parked two-draw solar system keeps the last real orbit between visits", () => {
  const scene = new T.Scene(),
    base = new T.Group();
  base.position.set(site.x, 0, site.z);
  base.rotation.y = space.yaw;
  const { room, enter, leave } = observatoryRoom(
    scene,
    base,
    6,
    lib("room-interior").roomInterior("sky", new T.Texture()),
  );
  const spheres = room.getObjectByName("Parked planets");
  const device = enter();
  function same() {
    scene.updateMatrixWorld(true);
    const planets = device.model.children.filter((g) =>
      Number.isInteger(g.userData.topic),
    );
    assert.equal(planets.length, 6);
    for (const p of planets) {
      const m = new T.Matrix4();
      spheres.getMatrixAt(p.userData.topic, m);
      const point = new T.Vector3()
        .setFromMatrixPosition(m)
        .applyMatrix4(spheres.matrixWorld);
      assert.ok(point.distanceTo(p.getWorldPosition(new T.Vector3())) < 1e-5);
    }
  }
  same();
  device.update(1, 2.2, 1, false, 2.27);
  leave();
  same();
  assert.equal(device.root.visible, false);
  assert.equal(spheres.parent.visible, true);
  assert.equal(enter(), device);
  assert.equal(spheres.parent.visible, false);
  disposeScene(scene);
});
