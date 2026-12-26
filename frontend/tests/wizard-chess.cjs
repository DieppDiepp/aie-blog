const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { wizardChess } = require("./.compiled/wizard-chess.js");

function at(board, key) {
  const value = board.pieces.find((p) => p.userData.square === key);
  assert.ok(value, key);
  return value;
}
function near(actual, expected) {
  assert.ok(
    actual.distanceTo(new T.Vector3(...expected)) < 1e-6,
    actual.toArray() + " != " + expected,
  );
}

test("wizard chess fits its footprint, matches the selection plane, and batches by piece", () => {
  const board = wizardChess();
  const { root, pieces } = board;
  root.updateMatrixWorld(true);
  assert.equal(pieces.length, 32);
  assert.equal(new Set(pieces.map((p) => p.userData.square)).size, 32);
  assert.equal(new Set(pieces.map((p) => p.children[0].geometry)).size, 12);
  near(at(board, "a1").position, [-1.26, 1.05, 1.26]);
  near(at(board, "h8").position, [1.26, 1.05, -1.26]);
  assert.equal(at(board, "d1").userData.piece, "Q");
  assert.equal(at(board, "e8").userData.piece, "k");
  for (const p of pieces) {
    assert.equal(p.children.length, 1);
    const [mesh] = p.children;
    assert.ok(mesh.isMesh && !Array.isArray(mesh.material));
    assert.deepEqual(mesh.userData, p.userData);
    const bounds = new T.Box3().setFromObject(p);
    assert.ok(bounds.min.y >= 1.049 && bounds.min.y <= 1.052);
    assert.ok(
      bounds.max.x <= p.position.x + 0.18 &&
        bounds.min.x >= p.position.x - 0.18,
    );
    assert.ok(
      bounds.max.z <= p.position.z + 0.18 &&
        bounds.min.z >= p.position.z - 0.18,
    );
    const hits = new T.Raycaster(
      p.position.clone().add(new T.Vector3(0, 2, 0)),
      new T.Vector3(0, -1, 0),
    ).intersectObjects(pieces, true);
    assert.equal(hits[0]?.object.userData.square, p.userData.square);
  }
  const center = new T.Raycaster(
    new T.Vector3(0.18, 3, 0.18),
    new T.Vector3(0, -1, 0),
  );
  assert.ok(
    Math.abs(center.intersectObject(root, true)[0].point.y - 1.05) < 1e-6,
  );
  let draws = 0,
    triangles = 0;
  const v = new T.Vector3();
  root.traverseVisible((m) => {
    if (!m.isMesh) return;
    draws++;
    const g = m.geometry;
    triangles += (g.index ?? g.attributes.position).count / 3;
    for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(
        m.matrixWorld,
      );
      assert.ok(Math.hypot(v.x, v.z) <= 2.43 && v.y >= -1e-5);
    }
  });
  assert.ok(
    draws <= 34 && triangles < 65000,
    draws + " draws and " + triangles + " triangles",
  );
});

test("all 64 stones keep their colour, pick height and bevel alignment across lenses", () => {
  const board = wizardChess(true);
  board.root.updateMatrixWorld(true);
  let frame;
  board.root.traverse((o) => {
    if (o.isMesh && o.material.customProgramCacheKey() === "Chessboard inlay")
      frame = o;
  });
  assert.ok(frame);
  const g = frame.geometry;
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
  const colors = [0xe2c79b, 0x24545a].map((v) =>
    new T.Color(v).toArray().map((c) => Math.round(c * 255)),
  );
  for (const distance of [18, 80, 32, 4]) {
    board.detail(distance);
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        const x = (i - 3.5) * 0.36,
          z = (j - 3.5) * 0.36;
        ray.ray.origin.set(x, 2, z);
        const hit = ray.intersectObject(frame)[0];
        near(hit.point, [x, 1.05, z]);
        assert.ok(hit.face.normal.y > 0.999);
        const k = hit.face.a * 3;
        assert.deepEqual(
          Array.from(g.attributes.color.array.subarray(k, k + 3)),
          colors[(i + j) % 2],
        );
      }
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      ray.ray.origin.set(0.18 + 0.1782 * dx, 2, 0.18 + 0.1782 * dz);
      const hit = ray.intersectObject(frame)[0];
      assert.ok(
        Math.abs(hit.point.y - (distance > 28 ? 1.0445 : 1.04725)) < 1e-6,
      );
      if (distance <= 28) {
        assert.ok(hit.face.normal.y > 0.2 && hit.face.normal.y < 0.24);
        assert.ok(hit.face.normal.x * dx + hit.face.normal.z * dz > 0.96);
      }
    }
    assert.equal(g.index.version, 0);
  }
  require("./.compiled/parts").disposeScene(board.root);
});

test("table and six carvings reuse their painted moulds within each build", (t) => {
  const parts = require("./.compiled/parts"),
    bake = parts.bake;
  const sizes = [];
  t.mock.method(parts, "bake", (root, ...args) => {
    const buffers = new Set();
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (const attr of [
        o.geometry.index,
        ...Object.values(o.geometry.attributes),
      ])
        if (attr) buffers.add(attr.array.buffer);
    });
    sizes.push([...buffers].reduce((n, b) => n + b.byteLength, 0));
    return bake(root, ...args);
  });
  const board = wizardChess(true);
  assert.equal(sizes.length, 1);
  assert.ok(sizes[0] > 0 && sizes[0] < 130000);
  board.detail(0);
  assert.equal(sizes.length, 7);
  assert.ok(sizes.slice(1).reduce((a, b) => a + b, 0) < 212000);
  parts.disposeScene(board.root);
});

test("a distant table uses three draws and preserves the position across detail changes", () => {
  const board = wizardChess();
  board.detail(18);
  let draws = 0,
    proxy;
  board.root.traverseVisible((m) => {
    if (m.isMesh) draws++;
    if (m.isInstancedMesh) proxy = m;
  });
  assert.equal(draws, 3);
  assert.equal(proxy.count, 32);
  board.setPosition("4k3/8/3P4/8/8/8/8/4K3 b - - 0 1");
  board.detail(9);
  assert.ok(proxy.visible);
  assert.equal(proxy.count, 3);
  const matrix = new T.Matrix4();
  proxy.getMatrixAt(1, matrix);
  near(new T.Vector3().setFromMatrixPosition(matrix), [-0.18, 1.05, -0.54]);
  board.detail(4);
  assert.ok(!proxy.visible);
  assert.ok(at(board, "d6").visible);
  board.detail(9);
  assert.ok(!proxy.visible);
});

test("the distant set skips joint updates and restores the current squares before the first close frame", (t) => {
  const board = wizardChess(true);
  const pawn = at(board, "a7");
  const measure = t.mock.method(pawn, "updateMatrixWorld");
  board.root.updateMatrixWorld(true);
  while (!board.prepare()) board.root.updateMatrixWorld(true);
  assert.equal(measure.mock.callCount(), 0);
  board.root.position.set(-8.6, 0, 15.2);
  board.root.rotation.y = Math.PI / 2;
  board.detail(0);
  board.root.updateMatrixWorld();
  assert.equal(measure.mock.callCount(), 1);
  function check() {
    const expected = pawn.position.clone().applyMatrix4(board.root.matrixWorld);
    const position = new T.Vector3().setFromMatrixPosition(
      pawn.children[0].matrixWorld,
    );
    assert.ok(position.distanceTo(expected) < 1e-7);
  }
  check();
  board.detail(20);
  board.root.position.z += 1;
  board.root.updateMatrixWorld(true);
  assert.equal(measure.mock.callCount(), 1);
  board.evict();
  board.detail(0);
  board.root.updateMatrixWorld();
  assert.equal(measure.mock.callCount(), 2);
  check();
  board.setPosition("4k3/8/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(pawn.parent, null);
});

test("a freshly loaded promenade draws all six ranks with one shared mesh and no close-up sculptures", () => {
  const board = wizardChess(true);
  const figures = board.root.getObjectByName("Promenade chessmen");
  assert.ok(figures.isInstancedMesh && figures.visible);
  assert.equal(figures.count, 32);
  assert.ok(board.pieces.every((p) => !p.visible && !p.children.length));
  const sample = new T.Mesh(figures.geometry, figures.material);
  const heights = {
    p: 0.2758,
    k: 0.5106,
    b: 0.4615,
    q: 0.454,
    r: 0.36,
    n: 0.41,
  };
  const transform = new T.Matrix4(),
    vertex = new T.Vector3();
  for (const [i, piece] of board.pieces.entries()) {
    const code = piece.userData.piece;
    figures.getMorphAt(i, sample);
    figures.getMatrixAt(i, transform);
    near(
      new T.Vector3().setFromMatrixPosition(transform),
      piece.position.toArray(),
    );
    let height = 0;
    for (let j = 0; j < sample.geometry.attributes.position.count; j++) {
      sample.getVertexPosition(j, vertex);
      height = Math.max(height, vertex.y);
    }
    assert.ok(Math.abs(height - heights[code.toLowerCase()]) < 1e-4, code);
    if (code.toLowerCase() === "n") {
      sample.getVertexPosition(6, vertex).applyMatrix4(transform);
      assert.equal(vertex.z > piece.position.z, code === "n");
    }
  }
  let triangles = 0,
    draws = 0,
    bytes = 0;
  board.root.traverseVisible((mesh) => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry;
    if (!mesh.isInstancedMesh) assert.ok(g.boundingSphere);
    triangles +=
      (Math.min(g.drawRange.count, (g.index ?? g.attributes.position).count) /
        3) *
      (mesh.isInstancedMesh ? mesh.count : 1);
    draws++;
    for (const a of [
      ...Object.values(g.attributes),
      g.index,
      ...Object.values(g.morphAttributes).flat(),
    ])
      if (a) bytes += a.array.byteLength;
  });
  assert.equal(draws, 3);
  assert.ok(triangles < 9000 && bytes < 300000, { triangles, bytes });
  const released = new Set();
  for (let i = 1; i <= 12; i++) {
    assert.equal(board.prepare(), false);
    const models = new Set(
      board.pieces.map((p) => p.children[0]?.geometry).filter(Boolean),
    );
    assert.equal(models.size, i);
    assert.ok(board.pieces.every((p) => !p.visible));
    for (const g of models)
      if (!g.userData.bound) {
        g.userData.bound = true;
        assert.ok(g.boundingSphere);
        const warmed = g.boundingSphere.clone();
        g.computeBoundingSphere();
        assert.deepEqual(warmed, g.boundingSphere);
        g.addEventListener("dispose", () => released.add(g));
      }
  }
  assert.equal(board.prepare(), true);
  board.detail(0);
  assert.ok(board.pieces.every((p) => p.visible && p.children.length === 1));
  board.detail(21);
  let freed = false;
  figures.morphTexture.addEventListener("dispose", () => {
    freed = true;
  });
  require("./.compiled/parts").disposeScene(board.root);
  assert.equal(released.size, 12);
  assert.equal(freed, true);
});
test("both teams share carved data with independent GPU lifetimes, even when the first team disappears", () => {
  const { disposeScene } = require("./.compiled/parts");
  const board = wizardChess(true);
  board.detail(0);
  const buffers = new Set();
  let bytes = 0;
  for (const p of board.pieces) {
    const g = p.children[0].geometry;
    for (const a of [...Object.values(g.attributes), g.index]) {
      if (!a || buffers.has(a.array.buffer)) continue;
      buffers.add(a.array.buffer);
      bytes += a.array.buffer.byteLength;
    }
  }
  assert.ok(bytes < 400000, bytes);
  const refs = new Map();
  for (const p of board.pieces)
    refs.set(p.userData.piece, p.children[0].geometry);
  for (const code of "rnbqkp") {
    const dark = refs.get(code),
      light = refs.get(code.toUpperCase());
    assert.notEqual(dark.boundingSphere, light.boundingSphere);
    assert.deepEqual(dark.boundingSphere, light.boundingSphere);
    for (const attr of ["position", "normal", "polish"]) {
      assert.notEqual(dark.attributes[attr], light.attributes[attr]);
      assert.equal(dark.attributes[attr].array, light.attributes[attr].array);
    }
    assert.notEqual(dark.index, light.index);
    assert.equal(dark.index.array, light.index.array);
    assert.notDeepEqual(
      dark.attributes.color.array,
      light.attributes.color.array,
    );
  }
  let releases = 0;
  refs.get("r").addEventListener("dispose", () => releases++);
  board.evict();
  assert.equal(releases, 0);
  board.setPosition("4k3/8/8/8/8/8/8/R3K3 b - - 0 1");
  assert.equal(releases, 1);
  assert.equal(at(board, "a1").children[0].geometry, refs.get("R"));
  board.setPosition("r3k3/8/8/8/8/8/8/R3K3 w - - 0 1");
  const rook = at(board, "a8").children[0].geometry;
  assert.notEqual(rook, refs.get("r"));
  assert.deepEqual(
    rook.attributes.color.array,
    refs.get("r").attributes.color.array,
  );
  assert.equal(
    rook.attributes.position.array,
    refs.get("R").attributes.position.array,
  );
  board.detail(20);
  board.evict();
  assert.ok(board.pieces.every((p) => !p.children.length));
  board.detail(0);
  assert.equal(board.pieces.length, 4);
  assert.notEqual(at(board, "a1").children[0].geometry, refs.get("R"));
  assert.equal(at(board, "a8").children[0].userData.piece, "r");
  disposeScene(board.root);
});

test("the flight lens drops carving work while the player stays beside the table", () => {
  const { chessSession } = require("./.compiled/chess-session");
  const { table } = require("./.compiled/chess-place");
  const scene = new T.Scene();
  const walk = new T.PerspectiveCamera(53, 16 / 9, 0.1, 200);
  const flight = new T.PerspectiveCamera(39, 9 / 16, 0.1, 300);
  const noop = () => {};
  const session = chessSession(scene, walk, { play: noop }, noop, noop, noop);
  const proxy = scene.getObjectByName("Promenade chessmen");
  function frame(camera, distance, photo = false) {
    camera.position.set(table.x, 1.05, table.z + distance);
    camera.lookAt(table.x, 1.05, table.z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    session.nearby(camera, photo);
    let calls = 0,
      triangles = 0;
    scene.traverseVisible((o) => {
      if (!o.isMesh) return;
      calls++;
      const g = o.geometry;
      triangles +=
        (Math.min(g.drawRange.count, (g.index ?? g.attributes.position).count) /
          3) *
        (o.isInstancedMesh ? o.count : 1);
    });
    return { calls, triangles };
  }
  const seated = frame(walk, 5, true);
  assert.equal(seated.calls, 34);
  const carvings = new Set();
  scene.traverse((o) => {
    if (o.userData.square && o.isMesh) carvings.add(o.geometry);
  });
  assert.equal(carvings.size, 12);
  let disposed = 0;
  for (const g of carvings) g.addEventListener("dispose", () => disposed++);
  const far = frame(flight, 110);
  assert.equal(far.calls, 3);
  assert.ok(far.triangles > 0 && far.triangles <= 3500);
  assert.equal(proxy.count, 32);
  const version = proxy.instanceMatrix.version;
  const middle = frame(walk, 16);
  assert.equal(middle.calls, 3);
  assert.ok(middle.triangles > far.triangles && middle.triangles <= 8300);
  // Lens zoom and a dead band prevent flicker on the boundary.
  assert.deepEqual(frame(walk, 26), middle);
  const bridge = frame(walk, 30);
  assert.equal(bridge.calls, 3);
  assert.ok(bridge.triangles > far.triangles && bridge.triangles <= 4800);
  assert.deepEqual(frame(walk, 26), bridge);
  assert.deepEqual(frame(walk, 54), bridge);
  assert.deepEqual(frame(walk, 60), far);
  assert.deepEqual(frame(walk, 54), far);
  assert.deepEqual(frame(walk, 48), bridge);
  // A vertical crop changes projected height without changing zoom.
  walk.setViewOffset(1600, 900, 600, 337, 400, 225);
  assert.deepEqual(frame(walk, 64, true), middle);
  walk.clearViewOffset();
  assert.deepEqual(frame(walk, 64), far);
  walk.zoom = 2;
  assert.deepEqual(frame(walk, 26), middle);
  assert.equal(proxy.instanceMatrix.version, version);
  assert.deepEqual(frame(walk, 5), seated);
  assert.equal(disposed, 0);
  session.dispose();
  require("./.compiled/parts").disposeScene(scene);
});

test("all three promenade ranges preserve the rank silhouettes without degenerate pole triangles", () => {
  const board = wizardChess(true);
  const proxy = board.root.getObjectByName("Promenade chessmen");
  const g = proxy.geometry,
    sample = new T.Mesh(g, proxy.material);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  const profiles = new Map();
  assert.ok(g.index.array instanceof Uint8Array);
  for (const distance of [18, 32, 80]) {
    board.detail(distance);
    const { start, count } = g.drawRange;
    assert.ok(start >= 0 && start + count <= g.index.count && count % 3 === 0);
    const ranks = new Set();
    for (const [i, piece] of board.pieces.entries()) {
      const rank = piece.userData.piece.toLowerCase();
      if (ranks.has(rank)) continue;
      ranks.add(rank);
      proxy.getMorphAt(i, sample);
      const bounds = new T.Box3();
      for (let j = start; j < start + count; j += 3) {
        sample.getVertexPosition(g.index.getX(j), a);
        sample.getVertexPosition(g.index.getX(j + 1), b);
        sample.getVertexPosition(g.index.getX(j + 2), c);
        bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-12, rank);
      }
      if (profiles.has(rank))
        assert.ok(bounds.equals(profiles.get(rank)), rank);
      else profiles.set(rank, bounds);
    }
    assert.equal(ranks.size, 6);
  }
  require("./.compiled/parts").disposeScene(board.root);
});

test("the promenade shells close across every seam and stay inside their animated bounds", () => {
  const board = wizardChess(true);
  const proxy = board.root.getObjectByName("Promenade chessmen");
  const g = proxy.geometry;
  const sample = new T.Mesh(g, proxy.material);
  const vertex = new T.Vector3(), matrix = new T.Matrix4();
  assert.equal(g.attributes.position.count, 66);
  for (const normal of [g.attributes.normal, ...g.morphAttributes.normal])
    for (let i = 0; i < normal.count; i++)
      assert.ok(
        Math.abs(vertex.fromBufferAttribute(normal, i).length() - 1) < 1e-5,
      );
  for (const distance of [18, 32, 80]) {
    board.detail(distance);
    const { start, count } = g.drawRange;
    const edges = new Map();
    for (let j = start; j < start + count; j += 3) {
      for (let k = 0; k < 3; k++) {
        const a = g.index.getX(j + k), b = g.index.getX(j + (k + 1) % 3);
        const key = Math.min(a, b) * 256 + Math.max(a, b);
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    for (const n of edges.values()) assert.equal(n, 2);
  }

  function checkBounds() {
    assert.ok(proxy.visible);
    for (let i = 0; i < proxy.count; i++) {
      proxy.getMorphAt(i, sample);
      proxy.getMatrixAt(i, matrix);
      for (let j = 0; j < g.attributes.position.count; j++) {
        sample.getVertexPosition(j, vertex).applyMatrix4(matrix);
        assert.ok(proxy.boundingSphere.containsPoint(vertex));
      }
    }
    return proxy.boundingSphere.radius;
  }
  const rest = checkBounds();
  board.detail(0);
  board.move("b1", "a3", 0.5);
  board.detail(18);
  assert.ok(checkBounds() > rest);
  board.setPosition("k6q/8/8/8/8/8/8/Q6K w - - 0 1");
  assert.equal(checkBounds(), rest);
  require("./.compiled/parts").disposeScene(board.root);
});

test("the portrait walk to the library never carves or draws chessmen behind the camera", () => {
  const { chessSession } = require("./.compiled/chess-session");
  const { table, boardY } = require("./.compiled/chess-place");
  const { Walker, spawn } = require("./.compiled/movement");
  const { walkReach, walkFocus } = require("./.compiled/lens");
  const { boomLimit, frameBoom } = require("./.compiled/boom");
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(53, 390 / 844, 0.1, 280);
  const noop = () => {};
  const session = chessSession(scene, camera, { play: noop }, noop, noop, noop);
  const proxy = scene.getObjectByName("Promenade chessmen");
  scene.updateMatrixWorld(true);
  const cone = new T.Frustum(), projection = new T.Matrix4();
  function inFrame() {
    camera.updateMatrixWorld();
    projection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    return cone.setFromProjectionMatrix(projection).intersectsObject(proxy);
  }
  const yaw = 0.91, pitch = 0.147, reach = walkReach(camera.aspect, 1);
  const ux = Math.sin(yaw), uz = Math.cos(yaw);
  const target = new T.Vector3();
  const w = new Walker({
    ...spawn, x: -2.3, z: 9.35, yaw, heading: Math.PI + yaw,
  });
  w.keys.add("w");
  w.keys.add("touchSprint");
  for (let i = 0; i < 240; i++) {
    const { x, z } = w.pose;
    const d = boomLimit(w.pose, ux, uz, reach * Math.cos(pitch));
    target.set(x, walkFocus(reach), z);
    frameBoom(camera, target, ux, uz, d, reach, pitch);
    assert.equal(inFrame(), false, "unexpected draw at step " + i);
    assert.equal(session.nearby(camera, false, w.pose), false);
    assert.ok(proxy.visible);
    w.step(1 / 60);
  }
  assert.ok(w.pose.x < -18);
  scene.traverse((m) => assert.ok(!m.isMesh || !m.userData.square));
  camera.position.set(table.x, 2, table.z + 13);
  camera.lookAt(table.x, boardY, table.z);
  assert.ok(inFrame());
  session.dispose();
  require("./.compiled/parts").disposeScene(scene);
});

test("a distant walk releases even a partial chess set, turns and photographs keep it warm, and a stationary arrival finishes", () => {
  const { chessSession } = require("./.compiled/chess-session");
  const { table } = require("./.compiled/chess-place");
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(53, 16 / 9, 0.1, 160);
  const session = chessSession(
    scene,
    camera,
    { play() {} },
    () => {},
    () => {},
    () => {},
  );
  function aim(distance, back = false) {
    camera.position.set(table.x, 1.8, table.z + distance);
    camera.lookAt(table.x, 1, table.z + (back ? distance + 5 : 0));
    camera.updateMatrixWorld(true);
  }
  function parts() {
    const list = new Set();
    scene.traverse((o) => {
      if (o.isMesh && o.userData.square) list.add(o.geometry);
    });
    return list;
  }
  const away = { x: table.x, z: table.z - 22 };
  const proxy = scene.getObjectByName("Promenade chessmen");
  aim(5);
  assert.ok(session.nearby(camera, false, table));
  assert.equal(parts().size, 1);
  aim(20);
  session.nearby(camera, false, away);
  assert.equal(parts().size, 0);
  aim(5);
  let frames = 0;
  while (session.nearby(camera, false, table)) assert.ok(++frames <= 12);
  assert.equal(frames, 12);
  assert.ok(!proxy.visible);
  const models = parts();
  let released = 0;
  for (const model of models)
    model.addEventListener("dispose", () => released++);
  aim(5, true);
  session.nearby(camera, false, table);
  assert.ok(proxy.visible);
  aim(20);
  session.nearby(camera, true, away);
  session.nearby(camera, false, { x: table.x, z: table.z + 13 });
  assert.equal(released, 0);
  aim(5);
  assert.equal(session.nearby(camera, false, table), false);
  assert.ok(!proxy.visible);
  aim(20);
  session.nearby(camera, false, away);
  session.nearby(camera, false, away);
  assert.equal(released, 12);
  assert.equal(parts().size, 0);
  assert.ok(proxy.visible && proxy.count === 32);
  aim(5);
  session.nearby(camera, true, table);
  assert.equal(parts().size, 12);
  assert.ok(!proxy.visible);
  session.dispose();
  require("./.compiled/parts").disposeScene(scene);
});
test("a promoted piece and a capture during a partially prepared walk cannot leave stale mesh references", () => {
  const board = wizardChess(true);
  board.prepare();
  board.prepare();
  const rook = at(board, "a8").children[0].geometry;
  let retired = false;
  rook.addEventListener("dispose", () => (retired = true));
  board.setPosition("4k3/8/3P4/8/8/8/8/4K3 w - - 0 1");
  assert.ok(retired);
  board.prepare();
  board.setPosition("3Qk3/8/8/8/8/8/8/4K3 b - - 0 1");
  board.detail(0);
  const queen = at(board, "d8");
  assert.equal(queen.children[0].userData.piece, "Q");
  assert.ok(queen.visible && queen.children[0].geometry !== rook);
  assert.equal(board.pieces.length, 3);
  board.detail(20);
  assert.equal(board.root.getObjectByName("Promenade chessmen").count, 3);
  require("./.compiled/parts").disposeScene(board.root);
});
test("the same camera starts carving at the edge of a shifted crop and keeps the set through a pan", () => {
  const { chessSession } = require("./.compiled/chess-session");
  const { table } = require("./.compiled/chess-place");
  const scene = new T.Scene();
  const view = new T.PerspectiveCamera(53, 390 / 844, 0.1, 160);
  const noop = () => {};
  const session = chessSession(scene, view, { play: noop }, noop, noop, noop);
  const models = () => {
    const set = new Set();
    scene.traverse((o) => {
      if (o.isMesh && o.userData.square) set.add(o.geometry);
    });
    return set;
  };
  try {
    for (const x of [4.5, -4.5]) {
      view.position.set(table.x + x, 1.05, table.z + 5);
      view.updateMatrixWorld();
      assert.equal(session.nearby(view), false);
      session.nearby(view, true);
      assert.equal(models().size, 0);
    }
    view.setViewOffset(1688, 844, 1298, 0, 390, 844);
    assert.equal(session.nearby(view), true);
    assert.equal(models().size, 1);
    session.nearby(view, true);
    const set = models();
    assert.equal(set.size, 12);
    view.setViewOffset(1688, 844, 0, 0, 390, 844);
    session.nearby(view);
    assert.ok(scene.getObjectByName("Promenade chessmen").visible);
    assert.deepEqual(models(), set);
    view.setViewOffset(1688, 844, 1298, 0, 390, 844);
    assert.equal(session.nearby(view), false);
    assert.ok(!scene.getObjectByName("Promenade chessmen").visible);
  } finally {
    session.dispose();
    require("./.compiled/parts").disposeScene(scene);
  }
});

test("walking detail follows the lens, including a photo or an instant arrival before warmup", () => {
  const { chessSession } = require("./.compiled/chess-session");
  const { table } = require("./.compiled/chess-place");
  for (const photo of [true, false]) {
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(53, 390 / 844, 0.1, 160);
    const session = chessSession(
      scene,
      camera,
      { play() {} },
      () => {},
      () => {},
      () => {},
    );
    const figures = scene.getObjectByName("Promenade chessmen");
    camera.position.set(table.x, 1.8, table.z + 5);
    camera.lookAt(table.x, 1, table.z + 10);
    camera.updateMatrixWorld(true);
    session.nearby(camera);
    assert.ok(figures.visible);
    camera.lookAt(table.x, 1, table.z);
    camera.updateMatrixWorld(true);
    if (photo) session.nearby(camera, true);
    else {
      session.nearby(camera);
      assert.ok(figures.visible);
      session.enter("w");
      session.controls.resize({ x: 0, y: 0, width: 390, height: 700 });
      const calls = [];
      session.render(
        {
          render() {
            calls.push("paint");
          },
        },
        16,
        390,
        844,
        true,
        (ms, moving) => calls.push([ms, moving]),
      );
      assert.deepEqual(calls, [[16, false], "paint"]);
    }
    assert.equal(figures.visible, false);
    const visible = [];
    scene.traverseVisible((m) => {
      if (m.isMesh && m.userData.square) visible.push(m);
    });
    assert.equal(visible.length, 32);
    session.dispose();
    require("./.compiled/parts").disposeScene(scene);
  }
});
test("FEN updates retain the raycast array and animate captures from the initial squares", () => {
  const board = wizardChess(),
    list = board.pieces;
  board.setPosition("4k3/8/3p4/4P3/8/8/8/4K3 w - - 0 1");
  assert.equal(board.pieces, list);
  assert.equal(list.length, 4);
  const pawn = at(board, "e5"),
    victim = at(board, "d6");
  const start = pawn.position.clone();
  board.move("e5", "d6", 0.5);
  assert.ok(pawn.position.y > 1.05 && victim.scale.x > 0 && victim.scale.x < 1);
  board.move("e5", "d6", 1);
  near(pawn.position, [-0.18, 1.05, -0.54]);
  assert.equal(victim.visible, false);
  board.move("e5", "d6", 0);
  assert.deepEqual(pawn.position, start);
  assert.ok(victim.visible && victim.scale.x === 1);
  board.setPosition("4k3/8/3P4/8/8/8/8/4K3 b - - 0 1");
  assert.equal(list.length, 3);
  assert.equal(at(board, "d6").userData.piece, "P");
  assert.ok(list.every((p) => p.visible && p.scale.x === 1));
  board.setPosition("Q3k3/8/8/8/8/8/8/4K3 b - - 0 1");
  assert.equal(at(board, "a8").children[0].userData.piece, "Q");
});

test("en passant removes the passed pawn, both castling wings move their rook", () => {
  const board = wizardChess();
  board.setPosition("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2");
  board.move("e5", "d6", 1);
  assert.ok(!at(board, "d5").visible);
  board.setPosition("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  board.move("e1", "g1", 1);
  near(at(board, "e1").position, [0.9, 1.05, 1.26]);
  near(at(board, "h1").position, [0.54, 1.05, 1.26]);
  board.move("e8", "c8", 1);
  near(at(board, "e8").position, [-0.54, 1.05, -1.26]);
  near(at(board, "a8").position, [-0.18, 1.05, -1.26]);
});

test("legal targets, last move, selection and check share two instanced overlays", () => {
  const board = wizardChess();
  const marks = board.root.children.filter((m) => m.isInstancedMesh);
  assert.equal(marks.length, 2);
  board.highlight("e2", ["e3", "e4", "e4"], ["a6", "a5"], "e1");
  const outline = marks.find((m) => m.count === 6);
  assert.ok(outline && marks.some((m) => m.count === 2));
  const colors = new Set(),
    locations = new Set();
  for (let i = 0; i < outline.count; i++) {
    const matrix = new T.Matrix4(),
      c = new T.Color();
    outline.getMatrixAt(i, matrix);
    outline.getColorAt(i, c);
    const p = new T.Vector3().setFromMatrixPosition(matrix);
    assert.ok(p.y > 1.05 && p.y < 1.06);
    colors.add(c.getHex());
    locations.add(p.x + "," + p.z);
  }
  assert.equal(colors.size, 4);
  assert.equal(locations.size, 6);
  board.highlight(null, [], []);
  assert.ok(marks.every((m) => !m.visible && !m.count));
});
