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

test("cinematic foliage swaps all islands without moving the streaming origin or doubling the draw calls", (t) => {
  const scene = new T.Scene(),
    idle = slots();
  let wakes = 0;
  const grove = lib("forest").forest(scene, () => wakes++, idle.defer);
  const art = t.mock.method(lib("forest-art"), "forestTree");
  const batches = scene.children.slice();
  const far = batches.map((m) => m.geometry);
  const matrices = batches.map((m) => m.instanceMatrix);
  const target = new T.Vector3(0, 1, 11);
  const cam = new T.PerspectiveCamera(39, 16 / 9, 0.1, 300);
  cam.position.set(0, 42, 108);
  cam.lookAt(0, 4, 0);
  cam.updateMatrixWorld();
  function frame() {
    grove.view(cam, target);
    return batches.map((m) => (m.visible ? m.count : 0));
  }
  const original = frame();
  assert.ok(original.filter((n) => n > 0).length >= 6);
  grove.fly(0.05, false);
  assert.equal(art.mock.callCount(), 0);
  idle.take()(-1);
  const cancelled = idle.take();
  const piece = art.mock.calls[0].result;
  let releases = 0;
  piece.addEventListener("dispose", () => releases++);
  grove.land();
  cancelled(Infinity);
  assert.equal(releases, 1);
  assert.equal(wakes, 0);
  assert.deepEqual(frame(), original);
  assert.equal(idle.count, 0);
  grove.fly(0, true);
  const frozen = grove.wind.value;
  for (let i = 0; i < 4; i++) grove.fly(0.1, true);
  assert.equal(grove.wind.value, frozen);
  assert.equal(idle.count, 1);
  idle.flush();
  assert.equal(art.mock.callCount(), 13);
  assert.equal(wakes, 1);
  assert.equal(grove.local, -1);
  assert.equal(scene.children.length, 12);
  assert.deepEqual(frame(), original);
  let bytes = 0,
    faces = 0;
  for (const [i, b] of batches.entries()) {
    assert.equal(b.instanceMatrix, matrices[i]);
    assert.notEqual(b.geometry, far[i]);
    const g = b.geometry;
    g.addEventListener("dispose", () => releases++);
    faces += (g.index.count / 3) * 26;
    for (const a of [g.index, ...Object.values(g.attributes)])
      bytes += a.array.byteLength;
  }
  assert.ok(faces < 56000 && bytes < 98000);
  for (let i = 0; i < 50; i++) grove.fly(0.05, false);
  assert.equal(idle.count, 0);
  assert.ok(grove.wind.value > frozen + 2.4);
  assert.equal(art.mock.callCount(), 13);
  grove.land();
  assert.equal(releases, 13);
  for (const [i, m] of batches.entries()) assert.equal(m.geometry, far[i]);
  assert.deepEqual(frame(), original);
  grove.dispose();
  assert.equal(releases, 13);
  disposeScene(scene);
});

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
  idle.take()(-1); // the corner, before the flower beds
  idle.take()(-1); // a partial bank
  const late = idle.take();
  forest.advance(hub, 0, true);
  late(Infinity);
  assert.equal(idle.count, 0);
  assert.ok(
    !scene.getObjectByName("woodland-decor-" + woods[0].bridge.site.id),
  );
  assert.equal(scene.getObjectByName("Meadow companions"), undefined);
  // Cancelling later, between the first two pets, must also release
  // the completed prop without letting the old household return.
  forest.advance(woods[0].bridge.site, 0, true);
  const name = "woodland-decor-" + woods[0].bridge.site.id;
  let count = 0;
  while (!scene.getObjectByName(name)) {
    assert.ok(++count < 16);
    idle.take()(-1);
  }
  assert.ok(count > 6);
  idle.take()(-1);
  const delayed = idle.take();
  forest.advance(hub, 0, true);
  delayed(Infinity);
  assert.equal(idle.count, 0);
  assert.equal(scene.getObjectByName(name), undefined);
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

test("a bridge queues woodland links before the verge enters view, even on a rapid turn", async () => {
  const { forest } = lib("forest");
  const { primeHorizon } = lib("plaza-shade");
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const idle = slots();
  const programs = [], batches = [], reads = [];
  const renderer = {
    info: { programs },
    extensions: { has: () => false },
    getContext: () => ({ isContextLost: () => false }),
    compile(batch, lens, world) {
      assert.equal(world, scene);
      assert.equal(lens, camera);
      batches.push(batch.children);
      for (const mesh of batch.children)
        programs.push({ getUniforms: () => reads.push(mesh) });
    },
  };
  const grove = forest(scene, () => {}, idle.defer, undefined,
    (leaves) => primeHorizon(renderer, scene, camera, leaves));
  const available = { hasFrame: true, drained: true };
  const busy = { hasFrame: true, drained: false };
  const noPoll = { hasFrame: true, get drained() { assert.fail("extra poll"); } };
  const { bridge } = woods.find((w) => w.bridge.site.id === "desk");
  const move = (gap) => grove.advance(
    onIsland(bridge, 0, bridge.radius + gap), 0.02, false,
  );
  const animals = () => scene.getObjectByName("Meadow companions");
  const decor = () => scene.getObjectByName("woodland-decor-desk");
  move(17.5);
  assert.equal(idle.count, 0);
  move(16);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(grove.cachePrograms(noPoll), false);
  idle.flush();
  assert.equal(grove.local, -1);
  assert.equal(animals(), undefined);
  assert.equal(decor(), undefined);
  assert.equal(grove.cachePrograms({ hasFrame: false, drained: true }), false);
  assert.equal(batches.length, 0);
  assert.ok(grove.cachePrograms(noPoll));
  assert.deepEqual(batches[0].map((m) => m.name),
    ["woodland-decor-desk", "Meadow companions", "Meadow shadows"]);
  assert.ok(grove.cachePrograms(busy));
  assert.equal(reads.length, 0);
  for (const count of [1, 2, 3]) {
    assert.ok(grove.cachePrograms(available));
    assert.equal(reads.length, count);
  }
  assert.equal(grove.cachePrograms(noPoll), false);
  assert.deepEqual(reads, batches[0]);
  move(14.4);
  assert.equal(animals(), undefined);
  move(14.3);
  assert.equal(grove.local, woods.findIndex((w) => w.bridge === bridge));
  assert.equal(decor(), batches[0][0]);
  assert.equal(animals(), batches[0][1]);
  move(17.9);
  assert.equal(animals(), batches[0][1]);
  move(18.1);
  assert.equal(animals(), undefined);

  // Turn away with unread links. Detached meshes must also be released.
  move(16);
  idle.flush();
  assert.ok(grove.cachePrograms(noPoll));
  let disposed = 0;
  for (const mesh of batches[1])
    mesh.material.addEventListener("dispose", () => disposed++);
  move(19);
  assert.equal(disposed, 3);
  assert.equal(grove.cachePrograms(noPoll), false);
  // A dash into the visible region never waits for a slow driver.
  move(16);
  idle.flush();
  assert.ok(grove.cachePrograms(noPoll));
  assert.ok(grove.cachePrograms(busy));
  move(10);
  assert.equal(animals(), batches[2][1]);
  assert.equal(grove.cachePrograms(noPoll), false);
  move(19);
  move(0);
  idle.flush();
  assert.ok(animals());
  assert.equal(grove.cachePrograms(noPoll), false);
  assert.equal(reads.length, 3);
  assert.equal(batches.length, 3);
  grove.dispose();
  disposeScene(scene);
});

const panorama = new T.Frustum(
  ...Array.from({ length: 6 }, () => new T.Plane(new T.Vector3(1, 0, 0), 1000)),
);

// Read the actual shader window. Matrix indices in the geometry stay
// absolute so a sudden turn only changes the index run and the base.
function petJoints(mesh) {
  const { firstJoint, articulation } = mesh.material.uniforms;
  const rows = articulation.value;
  const first = firstJoint.value;
  assert.ok(rows instanceof Float32Array && rows.length % 12 === 0);
  const { index, attributes, drawRange } = mesh.geometry;
  assert.equal(attributes.joint.getX(index.getX(drawRange.start)), first);
  assert.equal(
    attributes.joint.getX(index.getX(drawRange.start + drawRange.count - 1)),
    first + rows.length / 12 - 1,
  );
  const matrices = [];
  for (let i = 0; i < rows.length; i += 12)
    matrices[first + i / 12] = new T.Matrix4().set(
      ...rows.subarray(i, i + 12),
      0,
      0,
      0,
      1,
    );
  return matrices;
}

test("streamed verge roots meet the painted contact marks and stay outside water and the walk under gusts", () => {
  const { assembly } = lib("assembly");
  const { woodlandDecor, vergeReach } = lib("woodland-decor");
  const { paintVerge, vergeBeds } = lib("verge");
  const { deckY } = lib("deck-bounds");
  const { terrainHeight } = lib("terrain");
  const { inSpring } = lib("spring-water");
  const { Crosswind } = lib("crosswind");
  const air = new Crosswind();
  let bytes = 0,
    triangles = 0;
  for (const { bridge } of woods) {
    const { mesh } = assembly(
      woodlandDecor(bridge, air.clock, air.force),
    ).finish();
    mesh.updateMatrixWorld();
    const g = mesh.geometry;
    const { position, color, normal } = g.attributes;
    const sphere = g.boundingSphere.clone().applyMatrix4(mesh.matrixWorld);
    const shader = { ...T.ShaderLib.lambert, uniforms: {} };
    mesh.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.vergeForce, air.force);
    assert.equal(shader.uniforms.vergeTime, air.clock);
    assert.match(shader.vertexShader, /vColor\.a=1\./);
    assert.doesNotMatch(shader.vertexShader, /sampler\w+Shadow/);
    assert.ok(
      color.normalized &&
        color.itemSize === 4 &&
        normal.array instanceof Int8Array,
    );
    triangles += g.index.count / 3;
    for (const a of [g.index, ...Object.values(g.attributes)])
      bytes += a.array.byteLength;

    const roots = [],
      p = new T.Vector3();
    let moving = 0;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const stiffness = color.array[i * 4 + 3] >> 3;
      const reach = (1 - stiffness / 31) * vergeReach;
      if (!reach) {
        if (p.y < deckY + terrainHeight(p.x, p.z)) roots.push(p.clone());
        continue;
      }
      moving++;
      // Cover the largest sideways sway and deepest dip together,
      // even though they occur on opposite beats of the gust.
      const lowest = p.y - 0.26 * reach;
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4;
        const x = p.x + reach * Math.cos(a),
          z = p.z + reach * Math.sin(a);
        const side =
          (x - bridge.site.x) * bridge.z - (z - bridge.site.z) * bridge.x;
        assert.ok(Math.abs(side) > bridge.half);
        assert.ok(
          !inSpring(x, z) && lowest > deckY + terrainHeight(x, z),
          "submerged petal or frond",
        );
        assert.ok(sphere.containsPoint(new T.Vector3(x, p.y, z)));
        assert.ok(sphere.containsPoint(new T.Vector3(x, lowest, z)));
      }
    }
    // Count every planted blade after packing, including the shorter
    // two-face leaves. A fixed vertex minimum would penalize simplification.
    let expected = 0;
    for (const { plants } of vergeBeds(bridge)) {
      for (const { flower, grass, size } of plants) {
        if (grass) expected += 4;
        else if (flower) {
          const petals = bridge.site.id === "sky" && size >= 0.235 ? 8 : 6;
          expected += petals + 5; // knee, heart and three leaf corners
        } else {
          const blades = size < 0.34 ? 3 : 4;
          expected += 4 + (blades - 1) * (size < 0.31 ? 3 : 4);
        }
      }
    }
    assert.equal(moving, expected);
    let circles,
      fills = 0;
    paintVerge(
      {
        beginPath() {
          circles = [];
        },
        moveTo() {},
        ellipse(u, v) {
          circles.push(onIsland(bridge, u, v));
        },
        fill() {
          fills++;
        },
      },
      bridge,
      "#375232",
    );
    assert.equal(fills, 2);
    assert.ok(circles.length > 200);
    for (const mark of circles) {
      // The two stem corners straddle the planting point on a slope.
      const y = deckY + terrainHeight(mark.x, mark.z) - 0.018;
      assert.ok(
        roots.some(
          (root) => Math.abs(root.y - y) < 0.001 && dist(root, mark) < 0.015,
        ),
        "missing planted root under the contact shadow",
      );
    }
    disposeScene(mesh);
  }
  assert.ok(bytes <= 243000 && triangles <= 11200);
});

test("grass fans stay paired on one root with opposite tip codes and one contact per clump", () => {
  const { assembly } = lib("assembly");
  const { woodlandDecor } = lib("woodland-decor");
  const { paintVerge, vergeBeds } = lib("verge");
  const { corner } = lib("verge-light");
  let tufts = 0, ellipses = 0;
  for (const { bridge } of woods) {
    const beds = Array.from(vergeBeds(bridge));
    assert.deepEqual(beds, Array.from(vergeBeds(bridge)));
    const plants = beds.flatMap((bed) => bed.plants);
    const clumps = plants.filter((plant) => plant.grass);
    const { mesh } = assembly(woodlandDecor(bridge)).finish();
    const { attributes, index } = mesh.geometry;
    const { color, position } = attributes;
    mesh.updateMatrixWorld();
    const code = (i) => color.array[4 * i + 3];
    const grass = (i) => code(i) < 160 && (code(i) & 7) === corner.plain;
    const roots = new Map();
    const point = (i) =>
      new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (!ids.some(grass)) continue;
      const [base, left, right] = ids;
      assert.equal(code(base), 255);
      assert.ok(grass(left) && grass(right));
      assert.ok([14, 18].includes(code(left) >> 3));
      assert.equal(code(right) - code(left), 8);
      const a = point(base), b = point(left), c = point(right);
      assert.ok(a.y < b.y && a.y < c.y);
      assert.ok(new T.Triangle(a, b, c).getNormal(new T.Vector3()).y > 0);
      const widths = roots.get(base) ?? [];
      widths.push(b.sub(c).setY(0).normalize());
      roots.set(base, widths);
    }
    assert.equal(roots.size, clumps.length);
    assert.ok(roots.size >= 120);
    tufts += roots.size;
    let circle = 0;
    paintVerge({
      beginPath() {},
      moveTo() {},
      ellipse() { circle++; },
      fill() {},
    }, bridge, "#335533");
    assert.equal(circle, plants.length + plants.filter((p) => !p.grass && !p.flower).length);
    ellipses += circle;
    for (const [base, widths] of roots) {
      const foot = point(base);
      assert.equal(widths.length, 2);
      assert.ok(Math.abs(widths[0].dot(widths[1])) < 0.03);
      assert.ok(clumps.some(({ u, v }) => dist(foot, onIsland(bridge, u, v)) < 0.001));
    }
    disposeScene(mesh);
  }
  assert.equal(tufts, 534);
  assert.ok(ellipses <= 1340);
});

test("each painted wildflower has one continuous cup with opposite petal edges and an attached stem", () => {
  const { assembly } = lib("assembly");
  const { woodlandDecor } = lib("woodland-decor");
  const { vergeBeds } = lib("verge");
  const { corner } = lib("verge-light");
  for (const { bridge } of woods) {
    const { mesh } = assembly(woodlandDecor(bridge)).finish();
    mesh.updateMatrixWorld();
    const { attributes, index } = mesh.geometry;
    const { color, position } = attributes;
    const code = (i) => color.array[i * 4 + 3];
    const kind = (i) => code(i) & 7;
    const point = (i) =>
      new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const cups = new Map();
    for (let i = 0; i < position.count; i++) {
      if (kind(i) === corner.heart)
        cups.set(i, { stems: 0, petals: new Map() });
    }
    const flowers = Array.from(vergeBeds(bridge))
      .flatMap((bed) => bed.plants)
      .filter((plant) => plant.flower);
    assert.equal(cups.size, flowers.length);
    let leaves = 0;
    for (let j = 0; j < index.count; j += 3) {
      const ids = Array.from(index.array.subarray(j, j + 3));
      const tags = ids.map(kind);
      const hub = ids.find((i) => cups.has(i));
      if (tags.includes(corner.petalL) || tags.includes(corner.petalR)) {
        assert.deepEqual(tags.sort(), [corner.heart, corner.petalL, corner.petalR]);
        assert.ok(new T.Triangle(...ids.map(point)).getArea() > 0.0004);
        const { petals } = cups.get(hub);
        for (const i of ids) {
          if (i === hub) continue;
          assert.equal(code(i) >> 3, code(hub) >> 3);
          petals.set(i, (petals.get(i) || 0) + 1);
        }
      } else if (hub !== undefined) {
        assert.equal(tags.filter((tag) => tag === corner.plain).length, 2);
        cups.get(hub).stems++;
      } else if (tags.includes(corner.tip)) {
        leaves++;
        assert.ok(tags.includes(corner.leafR));
        assert.ok(tags.includes(corner.ridge) || tags.includes(corner.leafL));
      }
    }
    let i = 0;
    for (const { stems, petals } of cups.values()) {
      const { size } = flowers[i++];
      assert.equal(stems, 2);
      assert.equal(petals.size, bridge.site.id === "sky" && size >= 0.235 ? 8 : 6);
      for (const faces of petals.values()) assert.equal(faces, 2);
    }
    const foliage = Array.from(vergeBeds(bridge)).flatMap((bed) => bed.plants);
    const expected = foliage.reduce(
      (sum, p) => sum + (p.flower ? 1 : p.grass ? 0 : p.size < 0.34 ? 3 : 4),
      0,
    );
    assert.equal(leaves, expected, "each broad leaf retains its terminal fold");
    disposeScene(mesh);
  }
});

test("verge lighting keeps the static props, leaf ribs and pollen in one vertex-lit draw without extra maps", () => {
  const { assembly } = lib("assembly");
  const { woodlandDecor } = lib("woodland-decor");
  const { mesh } = assembly(woodlandDecor(woods[0].bridge)).finish();
  assert.ok(mesh.material.isMeshLambertMaterial);
  assert.deepEqual(mesh.geometry.groups, []);
  assert.deepEqual(Object.keys(mesh.geometry.attributes).sort(), [
    "color", "normal", "position",
  ]);
  const shader = { ...T.ShaderLib.lambert, uniforms: {} };
  mesh.material.onBeforeCompile(shader);
  assert.deepEqual(Object.keys(shader.uniforms).sort(), [
    "vergeForce", "vergePetal", "vergeTime",
  ]);
  assert.match(shader.vertexShader, /getHemisphereLightIrradiance/);
  assert.match(shader.vertexShader, /floor\(packedBud\*\.125\)\/31\./);
  assert.match(shader.fragmentShader, /pollen/);
  assert.match(shader.fragmentShader, /rib=along/);
  assert.doesNotMatch(shader.fragmentShader, /#include <lights_fragment_|sampler2D/);
  disposeScene(mesh);
});

test("four verge profiles share a shader and keep all 444 flower heads within the cutout budget", () => {
  const { assembly } = lib("assembly");
  const { woodlandDecor } = lib("woodland-decor");
  const { corner } = lib("verge-light");
  const shapes = {},
    programs = new Set();
  let area = 0,
    heads = 0;
  for (const { bridge } of woods) {
    const { mesh } = assembly(woodlandDecor(bridge)).finish();
    const shader = { ...T.ShaderLib.lambert, uniforms: {} };
    mesh.material.onBeforeCompile(shader);
    programs.add(shader.fragmentShader);
    const shape = shader.uniforms.vergePetal.value;
    shapes[bridge.site.id] = shape;
    // Even the deepest cleft must leave the heart intact. No petal
    // reaches the straight outer edge of its triangle.
    assert.ok(shape.x > 1 && shape.y >= 0 && shape.y < 1);
    assert.ok(shape.z >= 0 && shape.z <= 1);
    mesh.updateMatrixWorld();
    const { attributes, index } = mesh.geometry;
    const { color, position } = attributes;
    const code = (i) => color.array[4 * i + 3];
    // Count the area of the new narrow grass fans too. Rigid surfaces
    // and the moving knee of a flower stem are the only uncut corners.
    const cut = (i) =>
      code(i) < 248 && ((code(i) & 7) !== corner.plain || code(i) < 160);
    for (let i = 0; i < color.count; i++)
      if (cut(i) && (code(i) & 7) === corner.heart) heads++;
    const triangle = new T.Triangle();
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i),
        b = index.getX(i + 1),
        c = index.getX(i + 2);
      // Petal and leaf faces have at least two flexible corners.
      // The stem shares only the heart with the cup.
      if (Number(cut(a)) + Number(cut(b)) + Number(cut(c)) < 2) continue;
      triangle.a.fromBufferAttribute(position, a).applyMatrix4(mesh.matrixWorld);
      triangle.b.fromBufferAttribute(position, b).applyMatrix4(mesh.matrixWorld);
      triangle.c.fromBufferAttribute(position, c).applyMatrix4(mesh.matrixWorld);
      area += triangle.getArea();
    }
    disposeScene(mesh);
  }
  assert.equal(programs.size, 1);
  assert.equal(heads, 444);
  assert.ok(shapes.plaza.x < shapes.desk.x && shapes.desk.x < shapes.lab.x);
  assert.ok(shapes.sky.x > shapes.lab.x && shapes.sky.z > shapes.lab.z);
  assert.ok(shapes.desk.y > shapes.plaza.y);
  // Proxy for potential overdraw, formerly 118.3 square metres.
  assert.ok(area > 90 && area < 100);
});

test("map arrivals keep the four roadside props out of the centre and inside their walk colliders", () => {
  const { assembly } = lib("assembly");
  const { woodlandDecor } = lib("woodland-decor");
  const { vistas } = lib("island-paths");
  const { boomLimit, frameBoom } = lib("boom");
  const { walkReach, walkFocus } = lib("lens");
  const { terrainHeight } = lib("terrain");
  const { deckY } = lib("deck-bounds");
  const { vergeLayout } = lib("verge");
  for (const { bridge, prop } of woods) {
    const { corner } = vergeLayout(bridge);
    assert.ok(dist(prop, onIsland(bridge, corner.u, corner.v)) < 0.001);
    const { mesh } = assembly(woodlandDecor(bridge)).finish();
    mesh.updateMatrixWorld();
    const { position, color } = mesh.geometry.attributes;
    const points = [];
    // The miniature is the first streamed section. Stop before the
    // first planted bed, independent of the sorted drawing order.
    for (let i = 0; i < position.count; i++) {
      const p = new T.Vector3()
        .fromBufferAttribute(position, i)
        .applyMatrix4(mesh.matrixWorld);
      if (dist(p, prop) > 2) break;
      assert.equal(color.array[4 * i + 3] >> 3, 31);
      assert.ok(dist(p, prop) < prop.radius, bridge.site.id);
      points.push(p);
    }
    assert.ok(points.length > 100);
    assert.ok(points.some((p) => p.y < deckY + terrainHeight(p.x, p.z)));
    const pin = vistas.find((v) => v.vista.anchor.site === bridge.site.id);
    const ux = Math.sin(pin.vista.yaw),
      uz = Math.cos(pin.vista.yaw);
    for (const aspect of [16 / 10, 16 / 9, 390 / 844]) {
      const camera = new T.PerspectiveCamera(53, aspect, 0.03, 160);
      const reach = walkReach(aspect, 1);
      const pitch = -0.235;
      const length = boomLimit(pin, ux, uz, reach * Math.cos(pitch));
      const focus = new T.Vector3(
        pin.x,
        terrainHeight(pin.x, pin.z) + walkFocus(reach),
        pin.z,
      );
      frameBoom(camera, focus, ux, uz, length, reach, pitch);
      camera.updateMatrixWorld();
      const side = Math.sign(corner.u);
      // Keep the centre clear in landscape. The crate should be entirely
      // outside a 16:10 shot. No miniature should cover the narrow mobile view.
      const clearance =
        aspect < 1 ? 1 : (bridge.site.id === "lab" ? 1.6 : 0.76) / aspect;
      for (const p of points) {
        const screen = p.clone().project(camera);
        assert.ok(side * screen.x > clearance, bridge.site.id + " " + aspect);
      }
    }
    disposeScene(mesh);
  }
});

test("the verge reserves rigid paint for whole triangles and keeps each spotted cap over a planted stem", () => {
  const { assembly } = lib("assembly");
  const { woodlandDecor } = lib("woodland-decor");
  const { finish, corner } = lib("verge-light");
  const { vergeLayout, toadstools } = lib("verge");
  const { deckY } = lib("deck-bounds");
  const { terrainHeight } = lib("terrain");
  for (const { bridge } of woods) {
    const { mesh } = assembly(woodlandDecor(bridge)).finish();
    mesh.updateMatrixWorld();
    const { index, attributes } = mesh.geometry;
    const { color, position } = attributes;
    const paint = (i) => color.array[i * 4 + 3];
    const rigid = (code) => code >= 248 && code < 255;
    const counts = new Map();
    const caps = [],
      roots = [];
    for (let i = 0; i < index.count; i += 3) {
      const codes = [0, 1, 2].map((j) => paint(index.array[i + j]));
      if (!codes.some(rigid)) continue;
      assert.ok(codes.every((code) => code === codes[0]));
      const kind = codes[0] & 7;
      assert.ok(Object.values(finish).includes(kind));
      counts.set(kind, (counts.get(kind) || 0) + 1);
    }
    assert.ok(counts.get(finish.timber) > 0 && counts.get(finish.cap) > 0);
    assert.equal(counts.has(finish.roof), bridge.site.id === "desk");
    for (let i = 0; i < position.count; i++) {
      const code = paint(i);
      if (code >> 3 !== 31) continue;
      const p = new T.Vector3()
        .fromBufferAttribute(position, i)
        .applyMatrix4(mesh.matrixWorld);
      if ((code & 7) === finish.cap) caps.push(p);
      if ((code & 7) === corner.plain && p.y < deckY + terrainHeight(p.x, p.z))
        roots.push(p);
    }
    const shade = [];
    lib("island-paving").paintIsland(
      new Proxy(
        {
          createRadialGradient() {
            return { addColorStop() {} };
          },
          ellipse(x, z, radius) {
            shade.push({ ...onIsland(bridge, x, z), radius });
          },
        },
        { get: (obj, key) => (key in obj ? obj[key] : () => {}) },
      ),
      bridge,
    );
    for (const cluster of vergeLayout(bridge).clusters) {
      for (const [x, z, h] of toadstools) {
        const foot = onIsland(bridge, cluster.u + x, cluster.v + z);
        const y = deckY + terrainHeight(foot.x, foot.z);
        assert.ok(
          shade.some((p) => p.radius >= 0.3 * h && dist(foot, p) < 0.12 * h),
        );
        assert.ok(
          roots.some(
            (p) => dist(foot, p) < 0.24 * h && Math.abs(y - p.y - 0.06) < 0.001,
          ),
        );
        assert.ok(
          caps.some(
            (p) => dist(foot, p) < 0.3 * h && Math.abs(y + h - p.y) < 0.001,
          ),
        );
      }
    }
    disposeScene(mesh);
  }
});

test("the walking lens keeps every visible pet and flower, including the first frame after a turn", () => {
  const { assembly } = lib("assembly"),
    kit = lib("wildlife");
  const camera = new T.PerspectiveCamera(53, 1, 0.1, 180);
  const lens = new T.Frustum(),
    matrix = new T.Matrix4(),
    p = new T.Vector3();
  let vergeTriangles = 0;
  for (const [id, { bridge }] of woods.entries()) {
    const decor = assembly(kit.woodlandDecor(bridge)).finish();
    const pets = assembly(kit.assemblePets(bridge, id)).finish();
    const reference = assembly(kit.assemblePets(bridge, id)).finish();
    let fullBytes = 0,
      visibleBytes = 0;
    const body = pets.root.children[0].geometry,
      plants = decor.mesh.geometry;
    decor.mesh.updateMatrixWorld();
    assert.ok(plants.attributes.position.normalized);
    assert.ok(plants.attributes.position.array instanceof Int16Array);
    const total = plants.index.count / 3;
    assert.ok(total >= 2700 && total <= 2900, bridge.site.id + " verge " + total);
    const original = plants.index.array.slice();
    const world = Array.from(
      { length: plants.attributes.position.count },
      (_, i) =>
        new T.Vector3()
          .fromBufferAttribute(plants.attributes.position, i)
          .applyMatrix4(decor.mesh.matrixWorld),
    );
    let skipped = 0,
      all = 0,
      partial = 0,
      reveals = 0;
    let hidden = false;
    for (const aspect of [16 / 9, 390 / 844]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      for (let k = 0; k < 60; k++) {
        const a = k * 0.38 + (k % 2) * Math.PI;
        const at = onIsland(
          bridge,
          Math.sin(0.13 * k) * 4,
          18 + Math.cos(k * 0.11) * 11,
        );
        camera.position.set(
          at.x + 4 * Math.sin(a),
          2.1,
          at.z + 4 * Math.cos(a),
        );
        camera.lookAt(at.x, 1.1, at.z);
        camera.updateMatrixWorld();
        lens.setFromProjectionMatrix(
          matrix.multiplyMatrices(
            camera.projectionMatrix,
            camera.matrixWorldInverse,
          ),
        );
        for (const team of [pets, reference]) team.advance(at, 0.085, false);
        reference.view(panorama);
        pets.view(lens);
        const expected = petJoints(reference.root.children[0]);
        const actual = pets.root.visible
          ? petJoints(pets.root.children[0])
          : [];
        if (pets.root.visible) {
          const shadow = pets.root.children[1],
            mask = shadow.material.uniforms.familyMask.value;
          const ref =
            reference.root.children[1].geometry.attributes.crown.data.array;
          const current = shadow.geometry.attributes.crown.data.array;
          for (const [id, j] of [0, 44, 14, 20, 26, 32, 38].entries()) {
            assert.equal(!!(mask & (1 << id)), !!actual[j]);
            if (actual[j])
              assert.deepEqual(
                current.subarray(id * 16, id * 16 + 16),
                ref.subarray(id * 16, id * 16 + 16),
              );
          }
          fullBytes += expected.length * 64;
          visibleBytes +=
            pets.root.children[0].material.uniforms.articulation.value
              .byteLength + 4;
        }
        decor.view(lens);
        const from = body.drawRange.start,
          to = pets.root.visible ? from + body.drawRange.count : from;
        const first = plants.drawRange.start,
          end = decor.mesh.visible ? first + plants.drawRange.count : first;
        vergeTriangles += (end - first) / 3;
        all += body.index.count + plants.index.count;
        skipped +=
          body.index.count - (to - from) + plants.index.count - (end - first);
        if (to > from && to - from < body.index.count) partial++;
        if (hidden && pets.root.visible) reveals++;
        hidden = !pets.root.visible;
        // Resolve the actual palette matrices, not the untransformed
        // mesh bounds. A stale pose is visible immediately on a U-turn.
        for (let i = 0; i < body.index.count; i++) {
          const v = body.index.array[i],
            j = body.attributes.joint.getX(v);
          if (i >= from && i < to) {
            assert.ok(actual[j].equals(expected[j]), "joint lag");
          } else {
            p.fromBufferAttribute(body.attributes.position, v).applyMatrix4(
              expected[j],
            );
            if (lens.containsPoint(p)) assert.fail("visible animal was culled");
          }
        }
        for (let i = 0; i < plants.index.count; i++)
          if ((i < first || i >= end) && lens.containsPoint(world[original[i]]))
            assert.fail("visible grass was culled");
      }
    }
    assert.ok(
      skipped / all > 0.25 && partial > 10 && reveals > 1,
      bridge.site.id,
    );
    assert.ok(
      visibleBytes < 0.64 * fullBytes,
      "rebase joint window on " + bridge.site.id,
    );
    assert.deepEqual(plants.index.array, original);
    for (const obj of [decor.mesh, pets.root, reference.root])
      disposeScene(obj);
  }
  assert.ok(vergeTriangles <= 580000, "verge work over 480 views: " + vergeTriangles);
});

test("cats and dogs blink independently, hiding their eye highlights until they reopen", () => {
  const { petModel } = lib("pet-models");
  const blink = [];
  for (const kind of ["cat", "dog"]) {
    const { root, pose } = petModel(kind, 0);
    const head = root.children[0].children[0],
      eyes = head.children[0],
      glints = eyes.children[0];
    const ray = new T.Raycaster();
    let first,
      reopened = false;
    for (let i = 0; i <= 180; i++) {
      pose(i / 60, 0, 0, 0);
      root.updateMatrixWorld(true);
      const shut = eyes.scale.y < 0.12;
      if (shut && first === undefined) first = i;
      if (first !== undefined && eyes.scale.y === 1) reopened = true;
      if (!shut && i !== 0 && !reopened) continue;
      for (const side of [-1, 1]) {
        const spot = glints.localToWorld(
          new T.Vector3(side * 0.065 - 0.005, 0.009, 0),
        );
        const axis = new T.Vector3(0, 0, -1).transformDirection(
          head.matrixWorld,
        );
        ray.set(spot.addScaledVector(axis, -1), axis);
        const hit = ray.intersectObject(head)[0];
        assert.ok(hit?.object === (shut ? eyes : glints), kind + " frame " + i);
      }
      if (reopened) break;
    }
    assert.ok(first > 0 && reopened);
    blink.push(first);
    disposeScene(root);
  }
  assert.notEqual(blink[0], blink[1]);
});

test("the island cat approaches a stationary player, stays under the stroking hand, then resumes patrol", () => {
  const { bridge } = woods[0],
    pets = lib("assembly")
      .assembly(lib("wildlife").assemblePets(bridge, 0))
      .finish();
  const scene = new T.Scene(),
    r = lib("visitorModel").explorer(scene);
  const m = new (lib("companion-moments").CompanionMoments)();
  m.enabled = true;
  const step = lib("visitor").animateVisitor(r, m);
  pets.advance(bridge.site, 0, false);
  const mat = new T.Matrix4();
  const at = () => {
    pets.root.children[1].getMatrixAt(0, mat);
    return new T.Vector3().setFromMatrixPosition(mat);
  };
  const p = at();
  const w = new Walker({
    ...lib("movement").spawn,
    x: p.x - 0.24,
    z: p.z - 1.17,
    heading: 0,
  });
  const original = { ...w.pose };
  const away = panorama.clone();
  away.planes[0].constant = -1000;
  let strokes = 0,
    previous = p;
  for (let i = 0; i < 230; i++) {
    pets.advance(w.pose, 0.04, false, 0);
    m.welcome = pets.welcome;
    step(w, i * 40, 0.04, false);
    const hidden = i >= 60 && i < 84;
    pets.view(hidden ? away : panorama, m);
    assert.equal(pets.root.visible, !hidden);
    const cat = at();
    assert.ok(dist(previous, cat) < 0.076);
    if (m.pet > 0.995) {
      const brace = r.limbs[0].forearm
        .localToWorld(new T.Vector3(0, -0.38, 0))
        .sub(r.body.position);
      assert.ok(
        brace.distanceTo(new T.Vector3(-0.085, 0.556, 0.307)) < 0.055,
        JSON.stringify(brace),
      );
      assert.ok(r.fabric.uniforms.gather.value > 0.99);
      const pad = r.limbs[1].forearm.localToWorld(
        new T.Vector3(0, -0.405, 0.02),
      );
      const top = cat.clone().add(new T.Vector3(0, 0.58, -0.205));
      assert.ok(pad.distanceTo(top) < 0.09, JSON.stringify({ pad, top }));
      if (!hidden) {
        // Probe the actual animated head, including on the first frame
        // after it returns to view in the middle of a stroke.
        const [, head, eyes] = petJoints(pets.root.children[0]);
        const crown = new T.Vector3(0, 0.133, 0).applyMatrix4(head);
        assert.ok(
          pad.distanceTo(crown) < 0.021,
          "crown gap " + pad.distanceTo(crown),
        );
        assert.ok(new T.Vector3().setFromMatrixColumn(eyes, 1).length() < 0.11);
      }
      strokes++;
    }
    previous = cat;
  }
  assert.ok(strokes > 60);
  assert.equal(pets.welcome, 0);
  assert.equal(r.fabric.uniforms.gather.value, 0);
  assert.equal(r.skirt.scale.y, 1.237);
  assert.deepEqual(w.pose, original);
  assert.ok(dist(at(), p) > 0.15);
  disposeScene(scene);
  disposeScene(pets.root);
});

test("the meadow shadow follows the rendered muzzle, wagging tail, beak and individual steps without another light pass", () => {
  const { bridge } = woods[0],
    land = new T.Group(),
    floor = new T.MeshBasicMaterial();
  const sun = lib("sun-pass").plazaSun(
    {},
    land,
    floor,
    new T.Vector3(-16, 24, -9),
    false,
  );
  const pets = lib("assembly")
    .assembly(lib("wildlife").assemblePets(bridge, 0, sun))
    .finish();
  const [mesh, shadow] = pets.root.children;
  const uniforms = shadow.material.uniforms;
  assert.equal(uniforms.slope.value, sun.slope);
  assert.equal(uniforms.sunStrength, sun.strength);
  assert.equal(mesh.material.uniforms.sunStrength, sun.strength);
  assert.equal(mesh.material.uniforms.shadeMap.value, sun.shadeMap);
  // ANGLE can lower a shadow lookup to SampleCmp even with explicit LOD.
  // That fails with X4532 on Direct3D 11 vertex shaders.
  const { vertexShader, fragmentShader } = mesh.material;
  assert.doesNotMatch(vertexShader, /sampler\w+Shadow|\bshadeMap\b/);
  assert.match(vertexShader, /projectPlaza\(world\)/);
  assert.match(fragmentShader, /sampler2DShadow\s+shadeMap\b/);
  assert.equal(fragmentShader.match(/texture\(shadeMap,/g)?.length, 1);
  const { crown, plume, pressure, stride } = shadow.geometry.attributes;
  const buf = crown.data;
  assert.equal(buf.array.byteLength, 224);
  const anchor = new T.Matrix4(),
    local = new T.Vector3(),
    expected = new T.Vector3();
  const starts = [0, 44, 14, 20, 26, 32, 38];
  let plants = 0,
    air = 0;
  for (let i = 0; i < 340; i++) {
    pets.advance(bridge.site, 0.08, false);
    pets.view(panorama);
    assert.equal(uniforms.familyMask.value, 127);
    const pose = petJoints(mesh);
    for (const [id, base] of starts.entries()) {
      shadow.getMatrixAt(id, anchor);
      // The projected patch tilts with the bank. The rig stays upright.
      anchor.elements[1] = anchor.elements[5] = 0;
      anchor.elements[13] =
        lib("terrain").terrainHeight(anchor.elements[12], anchor.elements[14]) +
        lib("deck-bounds").deckY;
      const scale = Math.hypot(anchor.elements[0], anchor.elements[2]);
      const mammal = id < 2;
      assert.equal(plume.getW(id), +mammal);
      function checkJoint(attr, at, y, z) {
        local
          .set(attr.getX(id), -attr.getY(id), attr.getZ(id) * scale)
          .applyMatrix4(anchor);
        expected.set(0, y, z).applyMatrix4(pose[at]);
        assert.ok(
          expected.distanceTo(local) < 0.000047,
          "detached contact at joint " + at,
        );
      }
      checkJoint(crown, base + 1, 0, 0.035);
      if (mammal) checkJoint(plume, base + 5, 0.17, 0);
      else checkJoint(plume, base, 0.075, -0.184);
      const forward = new T.Vector3()
        .setFromMatrixColumn(anchor, 1)
        .multiplyScalar(-1 / scale);
      for (const [k, j] of (mammal ? [7, 9, 11, 13] : [4, 5]).entries()) {
        expected
          .set(0, mammal ? -0.15 : 0.018, mammal ? 0.006 : 0.029)
          .applyMatrix4(pose[base + j]);
        const lift =
          (expected.y - anchor.elements[13]) / scale - (mammal ? 0.045 : 0.018);
        const offset =
          expected.sub(local.setFromMatrixPosition(anchor)).dot(forward) /
          scale;
        assert.ok(Math.abs(offset - stride.getComponent(id, k)) < 0.00004);
        const amount = pressure.getComponent(id, k);
        assert.ok(
          Math.abs(1 - T.MathUtils.smoothstep(lift, 0.004, 0.058) - amount) <
            0.00006,
        );
        if (lift > 0.058) {
          assert.equal(amount, 0);
          air++;
        }
        if (lift < 0.004) {
          assert.equal(amount, 1);
          plants++;
        }
      }
    }
  }
  assert.ok(air > 10 && plants > 1000);
  const version = buf.version;
  const data = buf.array.slice();
  sun.illuminate(0, 1);
  pets.advance(bridge.site, 0.1, true);
  pets.view(panorama);
  assert.ok(uniforms.sunStrength.value < 0.1);
  assert.equal(buf.version, version);
  assert.deepEqual(buf.array, data);
  disposeScene(pets.root);
  floor.dispose();
});

test("pets share one lit batch, the chicks follow the hen and reduced motion freezes all joints", () => {
  const { terrainHeight } = lib("terrain");
  const { deckY } = lib("deck-bounds");
  for (const [index, { bridge }] of woods.entries()) {
    const pets = lib("assembly")
      .assembly(lib("wildlife").assemblePets(bridge, index))
      .finish();
    const [mesh, shadow] = pets.root.children;
    assert.equal(shadow.count, 7);
    const position = mesh.geometry.attributes.position;
    assert.ok(position.normalized && position.array instanceof Int16Array);
    const bytes = [
      mesh.geometry.index,
      ...Object.values(mesh.geometry.attributes),
    ].reduce((sum, a) => sum + a.array.byteLength, 0);
    assert.ok(bytes <= 80000, "animal buffer bytes " + bytes);
    assert.ok(mesh.geometry.index.count <= 6000 * 3);
    assert.ok(
      mesh.material.isShaderMaterial &&
        mesh.material.lights &&
        mesh.material.fog,
    );
    assert.match(mesh.material.vertexShader, /vec4\(position,1\.\)\*rows/);
    assert.doesNotMatch(mesh.material.vertexShader, /shadeMap|shadowLoss/);
    assert.doesNotMatch(mesh.material.fragmentShader, /shadeMap|shadowLoss/);
    const { joint, normal } = mesh.geometry.attributes;
    assert.ok(normal.normalized && normal.array instanceof Int8Array);
    const { Finish } = lib("pet-models");
    const tags = new Set();
    let maximum = 0;
    for (let i = 0; i < mesh.geometry.index.count; i += 3) {
      const a = mesh.geometry.index.getX(i);
      maximum = Math.max(maximum, joint.getX(a));
      tags.add(joint.getY(a));
      for (let k = 1; k <= 2; k++) {
        const b = mesh.geometry.index.getX(i + k);
        assert.equal(joint.getX(a), joint.getX(b));
        assert.equal(joint.getY(a), joint.getY(b));
      }
    }
    for (const tag of Object.values(Finish))
      if (typeof tag === "number") assert.ok(tags.has(tag), Finish[tag]);
    assert.ok(maximum < 60);
    const pos = () =>
      Array.from({ length: 7 }, (_, i) => {
        const m = new T.Matrix4();
        shadow.getMatrixAt(i, m);
        return new T.Vector3().setFromMatrixPosition(m);
      });
    const at = bridge.site;
    pets.advance(at, 0, false);
    pets.view(panorama);
    let last = pos();
    const travelled = last.map(() => 0);
    for (let i = 0; i < 360; i++) {
      pets.advance(at, 0.1, false);
      pets.view(panorama);
      const all = pos();
      all.forEach((p, i) => {
        travelled[i] += dist(p, last[i]);
      });
      last = all;
      for (const [id, p] of all.entries()) {
        assert.ok(Number.isFinite(p.y) && dist(p, at) > 7);
        // Sample the contact patch around all four paws or both toes.
        // This also catches an identity Y column on a sideways patch.
        const a = shadow.instanceMatrix.array,
          k = id * 16;
        const radius = id < 2 ? 0.33 : 0.27;
        for (const column of [0, 4])
          for (const r of [-radius, radius]) {
            const floor =
              terrainHeight(
                p.x + r * a[k + column],
                p.z + r * a[k + column + 2],
              ) + deckY;
            const height = p.y + r * a[k + column + 1] - floor;
            assert.ok(
              height > 0.001 && height < 0.035,
              "contact plane " + height,
            );
          }
        const ground = terrainHeight(p.x, p.z) + deckY;
        assert.ok(
          p.y - ground > 0.0049 && p.y - ground < 0.0241,
          "shadow contact " + (p.y - ground),
        );
        assert.ok(mesh.geometry.boundingSphere.containsPoint(p));
      }
      for (const chick of all.slice(3)) assert.ok(dist(chick, all[2]) < 2.6);
    }
    // A full circuit can end within centimetres of the starting point.
    assert.ok(travelled.every((m) => m > 8 && m < 28));
    const frozen = petJoints(mesh);
    assert.equal(frozen.length, maximum + 1);
    pets.advance(at, 0.1, true);
    pets.view(panorama);
    assert.deepEqual(petJoints(mesh), frozen);
    disposeScene(pets.root);
  }
});

test("the eleven natural outcrops skirt the walking surface without gaps after packing", (t) => {
  const { clearings, terrainHeight } = lib("terrain");
  const { deckY } = lib("deck-bounds");
  const { hillPart: k } = lib("hill-motion");
  const a = new T.Vector3(), b = new T.Vector3(), p = new T.Vector3();
  for (const { bridge } of woods) {
    const { mesh } = lib("island-stories").islandStory(bridge);
    t.after(() => disposeScene(mesh));
    lib("plaza-batches").packPosition(mesh);
    mesh.updateMatrixWorld();
    const { index, attributes: { position, color }, userData } = mesh.geometry;
    const substrate = { sky: 0, lab: 1, desk: 2, plaza: 2 }[bridge.site.id];
    const rock = (i) => color.array[4 * i + 3] === k.vault &&
      color.array[4 * i + 2] < 3;
    const hills = clearings(bridge).map((h) => ({ ...h, edges: 0 }));
    for (let j = 0; j < index.count; j += 3) {
      const face = [index.getX(j), index.getX(j + 1), index.getX(j + 2)];
      if (!face.some(rock)) continue;
      assert.ok(face.every(rock) && j < userData.shadowCount);
      for (const i of face) {
        assert.equal(color.array[4 * i + 2], substrate);
        p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        assert.ok(hills.some((hill) => dist(hill, p) < hill.radius));
      }
      const rim = face.filter((i) => color.array[4 * i + 1] === 0);
      if (rim.length !== 2) continue;
      a.fromBufferAttribute(position, rim[0]).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(position, rim[1]).applyMatrix4(mesh.matrixWorld);
      const hill = hills.find((h) => dist(a, h) < h.radius);
      assert.ok(dist(a, hill) > 0.94 * hill.radius);
      hill.edges++;
      // Check the chord as well as the roots on either side of a slope.
      for (let n = 0; n <= 8; n++) {
        p.lerpVectors(a, b, n / 8);
        const burial = deckY + terrainHeight(p.x, p.z) - p.y;
        assert.ok(burial > 0.18 && burial < 0.38, "depth " + burial);
      }
    }
    for (const [i, hill] of hills.entries()) {
      if (!i && bridge.site.id === "plaza") continue; // brass book dais
      assert.ok(hill.edges >= 10, bridge.site.id + " missing bank " + i);
    }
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
    // Keep all dry beds. Each of the four floating clusters now
    // needs 66 triangles after removing its second ring of vertices.
    // Each shore saves 30 triangles on reeds and spends 18 on stones.
    const dryFaces = { lab: 2657, desk: 2617, plaza: 2631, sky: 2646 };
    assert.equal(first.index.count / 3, dryFaces[bridge.site.id] + 4 * 66);
    assert.ok(g.userData.farCount < (g.index.count + first.index.count) * 0.62);
    total += g.index.count + first.index.count;
    first.dispose();
    second.dispose();
    disposeScene(story.mesh);
  }
  assert.ok(bytes <= 245000, "opening bytes " + bytes);
  // Includes the four water gardens in the same streamed buffers.
  assert.equal(total, 24323 * 3);
});

function windmill() {
  const bridge = woods.find((w) => w.bridge.site.id === "lab").bridge;
  const { mesh, frame } = lib("island-stories").islandStory(bridge);
  lib("plaza-batches").packPosition(mesh);
  mesh.updateMatrixWorld();
  const g = mesh.geometry;
  const { color, position } = g.attributes;
  const tag = (i) => color.array[4 * i + 3];
  const point = (i) => new T.Vector3()
    .fromBufferAttribute(position, i)
    .applyMatrix4(mesh.matrixWorld);
  const at = (i) => {
    const p = point(i).sub(frame.origin);
    const { x, y: z } = frame.face;
    return new T.Vector3(p.x * z - p.z * x, p.y, p.x * x + p.z * z);
  };
  return { bridge, mesh, g, tag, point, at };
}

test("bowed cloth stays on the axle and every painted bay or vane has continuous coordinates", (t) => {
  const { mesh, g, tag, at } = windmill();
  t.after(() => disposeScene(mesh));
  const { hillPart: k, millHub } = lib("hill-motion");
  const { farCount, shadowCount } = g.userData;
  assert.equal(g.userData.shadowStart, 0);
  const stations = new Map();
  let cloth = 0, tower = 0;
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const id = tag(i);
    if (id < k.sail || id >= k.cascade) continue;
    const p = at(i);
    const code = id - k.sail;
    const row = Math.floor(code / 3);
    const across = code % 3;
    stations.set(code, (stations.get(code) ?? 0) + 1);
    const z = p.z - millHub.depth;
    // The hem stays inside the spar, the middle billows forward,
    // and the trailing edge sweeps back, clear of the widest eave.
    if (across === 0) {
      assert.ok(Math.abs(z) < 0.01);
      assert.ok(Math.abs(Math.hypot(p.x, p.y - millHub.height) -
        (1.03 + 5.61 * row / 7)) < 0.004);
    } else if (across === 1) assert.ok(z > 0.04);
    else assert.ok(z < -0.09);
    assert.ok(p.z > 2.68);
  }
  assert.equal(stations.size, 24);
  for (const count of stations.values()) assert.equal(count, 4);
  for (let j = 0; j < g.index.count; j += 3) {
    const ids = Array.from(g.index.array.subarray(j, j + 3));
    const tags = ids.map(tag);
    if (tags[0] < k.tower || tags[0] >= k.cascade) continue;
    const face = new T.Triangle(...ids.map(at));
    assert.ok(face.getArea() > 0.002);
    if (tags[0] < k.sail) {
      assert.ok(tags.every((v) => v >= k.tower && v < k.sail));
      assert.ok(j < shadowCount);
      const n = face.getNormal(new T.Vector3());
      const c = face.getMidpoint(new T.Vector3());
      assert.ok(n.x * c.x + n.z * c.z > 0);
      tower++;
    } else {
      assert.ok(tags.every((v) => v >= k.sail && v < k.cascade));
      assert.ok(j >= shadowCount && j < farCount);
      const u = tags.map((v) => (v - k.sail) % 3);
      const v = tags.map((v) => Math.floor((v - k.sail) / 3));
      assert.equal(Math.max(...u) - Math.min(...u), 1);
      assert.equal(Math.max(...v) - Math.min(...v), 1);
      assert.ok(face.getNormal(new T.Vector3()).z > 0.65);
      cloth++;
    }
  }
  assert.equal(cloth, 4 * 7 * 4);
  assert.equal(tower, 12 * 37);
});

test("both octagonal catch basins have buried feet and a lip that closes over the water", (t) => {
  const { mesh, g, tag, at } = windmill();
  t.after(() => disposeScene(mesh));
  const { hillPart: k } = lib("hill-motion");
  const { color, position } = g.attributes;
  const bowls = [[], []];
  for (let i = 0; i < position.count; i++) {
    if (tag(i) !== k.vault || color.array[i * 4 + 2] < 3) continue;
    const p = at(i);
    bowls[Number(p.x > 0)].push(p);
  }
  for (const points of bowls) {
    assert.equal(points.length, 4 * 8 + 2);
    for (let i = 0; i < 8; i++) {
      const foot = points[i], lip = points[i + 25], inner = points.at(-1);
      assert.ok(foot.y < -0.15);
      assert.ok(lip.y > 1.024 && inner.y < 1.019);
      const edge = inner.clone().lerp(lip, (1.019 - inner.y) / (lip.y - inner.y));
      const r = Math.hypot(Math.abs(edge.x) - 3.11, edge.z - 0.76);
      assert.ok(r > 0.69 && r < 0.74, "water must overlap rim " + r);
    }
  }
});

test("all eight streams reach their own pool and clear the tower and turning wheel", (t) => {
  const { mesh, g, tag, at } = windmill();
  t.after(() => disposeScene(mesh));
  const { hillPart: k } = lib("hill-motion");
  const hits = [0, 0], lips = [0, 0], wet = [0, 0];
  const close = (a, b) => Math.abs(a - b) < 0.004;
  const vertices = new Set();
  for (let i = 0; i < g.index.count; i++) {
    const id = g.index.getX(i);
    if (tag(id) !== k.cascade) continue;
    assert.ok(i >= g.userData.shadowCount && i < g.userData.farCount);
    vertices.add(id);
  }
  for (const id of vertices) {
    const p = at(id);
    const side = p.x > 0 ? 1 : 0;
    const top = side ? 5.74 : 8.91;
    const x = Math.abs(p.x);
    assert.ok(p.z < 1.54);
    if (close(p.y, 0.924)) {
      assert.ok(Math.hypot(x - 3.11, p.z - 0.76) < 0.29);
      assert.ok(x > 2.49);
      hits[side]++;
    } else if (close(p.y, top + 0.018)) {
      assert.ok(x > 3.27 && x < 4.05 && close(p.z, 0.39));
      lips[side]++;
    } else if (p.y < 1.1) {
      assert.ok(p.y > 1.01);
      assert.ok(Math.hypot(x - 3.11, p.z - 0.76) < 0.745);
      wet[side]++;
    }
  }
  assert.deepEqual(hits, [8, 8]);
  assert.deepEqual(lips, [8, 8]);
  assert.deepEqual(wet, [9, 9]);
});

test("all five hill palms keep two ranks of leaves and a fixed base in the same landmark draw", (t) => {
  const { mesh, g, tag, point } = windmill();
  t.after(() => disposeScene(mesh));
  const k = lib("hill-motion").hillPart;
  const bytes = [g.index, ...Object.values(g.attributes)].reduce(
    (n, a) => n + a.array.byteLength, 0,
  );
  assert.ok(bytes < 40000 && g.index.count <= 2600 * 3);
  assert.ok(g.userData.farCount <= 2466 * 3);
  assert.ok(g.userData.shadowCount <= 2062 * 3);
  const blades = new Map();
  const palm = (id) => tag(id) >= k.palm && tag(id) < k.tower;
  for (let i = 0; i < g.attributes.position.count; i++) {
    if (!palm(i)) continue;
    const stage = tag(i) - k.palm;
    if (stage === 0) {
      blades.set(i, [0, 0]);
      continue;
    }
    const root = [...blades.keys()].at(-1);
    assert.notEqual(root, undefined);
    const height = point(i).y - point(root).y;
    if (stage === 5) {
      assert.ok(Math.abs(height) > 0.54);
      blades.get(root)[height > 0 ? 1 : 0]++;
    } else assert.ok(height > 0.05);
  }
  assert.equal(blades.size, 5);
  for (const pair of blades.values()) assert.deepEqual(pair, [7, 4]);
  let faces = 0;
  for (let i = 0; i < g.index.count; i += 3) {
    const tri = Array.from(g.index.array.subarray(i, i + 3));
    if (!tri.some(palm)) continue;
    assert.ok(tri.every(palm));
    assert.ok(i < g.userData.shadowCount);
    const n = new T.Triangle(...tri.map(point)).getNormal(new T.Vector3());
    assert.ok(n.y > 0);
    faces++;
  }
  assert.equal(faces, 5 * 11 * 4);
});

test("circling the mill, orrery, cherry and book skips distant hills without losing the active mechanism", (t) => {
  const camera = new T.PerspectiveCamera(53, 1, 0.04, 300);
  const frustum = new T.Frustum(), projection = new T.Matrix4();
  for (const { bridge } of woods) {
    const { id } = bridge.site;
    const { mesh, frame, clip } = lib("island-stories").islandStory(bridge);
    t.after(() => disposeScene(mesh));
    const g = mesh.geometry;
    const target = frame.origin.clone();
    target.y += 6;
    // Only the shrine and the smaller cherry have later near ranges.
    // The last loose petal marks the end of the main tree.
    let heroEnd = g.index.count;
    if (id === "desk") {
      const { drift } = lib("hill-motion").hillPart;
      const color = g.attributes.color.array;
      while (heroEnd && color[g.index.getX(heroEnd - 1) * 4 + 3] !== drift) heroEnd--;
      assert.ok(heroEnd > g.userData.farCount);
    }
    for (const aspect of [16 / 9, 390 / 844]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      let total = 0;
      for (let i = 0; i < 72; i++) {
        const a = (Math.PI * i) / 36;
        camera.position.set(
          target.x + 12 * Math.sin(a), 5, target.z + 12 * Math.cos(a),
        );
        camera.lookAt(target);
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(
          projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        );
        clip(camera.position, frustum);
        const { start, count } = g.drawRange;
        assert.ok(mesh.visible && start < g.userData.shadowCount);
        assert.ok(start + count >= heroEnd && start + count <= g.index.count);
        total += count;
      }
      const ratio = total / (72 * g.index.count);
      assert.ok(ratio < (aspect > 1 ? 0.84 : 0.77), id + " " + ratio);
      if (id === "plaza") assert.ok(total / 3 < (aspect > 1 ? 169000 : 143000));
      if (id === "sky") assert.ok(total / 3 < (aspect > 1 ? 154000 : 140000));
      if (id === "desk") assert.ok(total / 3 < (aspect > 1 ? 237000 : 214000));
    }
    assert.equal(g.index.version, 0);
  }
});

test("the mill integrates wind without reversing at a lull or moving in reduced motion", () => {
  const { Crosswind, windStrength } = lib("crosswind");
  const air = new Crosswind(),
    turn = air.millTurn.value;
  const dt = 1 / 60;
  for (let i = 0; i < 3600; i++) {
    const previous = turn.clone();
    air.advance(dt, false);
    assert.ok(Math.abs(turn.lengthSq() - 1) < 1e-12);
    const speed = -Math.atan2(previous.cross(turn), previous.dot(turn)) / dt;
    assert.ok(
      speed > 0 &&
        Math.abs(speed - (0.14 + 0.45 * windStrength((i + 0.5) * dt))) <
          0.00002,
    );
  }
  const before = turn.clone();
  air.advance(30, true);
  assert.ok(turn.equals(before));
  const jump = new Crosswind();
  jump.advance(60, false);
  assert.ok(jump.millTurn.value.distanceTo(turn) < 1e-9);
});

test("the atlas keeps both page edges on the binding after packing and turns outside the shadow pass", (t) => {
  const { hillPart: k } = lib("hill-motion");
  const { codex, tiltSin, tiltCos } = lib("arcade-finish");
  const { bridge } = woods.find((w) => w.bridge.site.id === "plaza");
  const { mesh, frame } = lib("island-stories").islandStory(bridge);
  t.after(() => disposeScene(mesh));
  lib("plaza-batches").packPosition(mesh);
  mesh.updateMatrixWorld();
  const { index, attributes: { position, color }, userData } = mesh.geometry;
  const tag = (i) => color.array[4 * i + 3];
  const sheet = (i) => color.array[4 * i + 2];
  const pages = Array(9).fill(0), pinned = [0, 0, 0];
  const p = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    if (tag(i) !== k.sheet) continue;
    const id = sheet(i);
    pages[id]++;
    if (id > 2) continue;
    const u = color.array[4 * i] / 255, v = color.array[4 * i + 1] / 255;
    if (u === 0) pinned[id]++;
    p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).sub(frame.origin);
    const x = p.x * frame.face.y - p.z * frame.face.x;
    const forward = p.x * frame.face.x + p.z * frame.face.y;
    const height = p.y - codex.height;
    const y = height * tiltCos + forward * tiltSin;
    const z = forward * tiltCos - height * tiltSin;
    const bow = Math.sin(Math.PI * u);
    assert.ok(Math.abs(x - (id ? 1 : -1) * codex.width * u) < .006);
    assert.ok(Math.abs(y - (2 * v - 1) * codex.halfHeight - .061 * bow) < .004);
    assert.ok(Math.abs(z - (id === 2 ? .628 : .59) * u - .196 * bow) < .004);
  }
  assert.deepEqual(pages, [14, 14, 26, 6, 6, 6, 6, 6, 6]);
  assert.deepEqual(pinned, [2, 2, 2]);
  const { shadowStart, shadowCount, farCount } = userData;
  let triangles = 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    if (tag(a) !== k.sheet && tag(a) !== k.silk) continue;
    assert.ok(i < shadowStart || i >= shadowStart + shadowCount);
    if (tag(a) !== k.sheet) continue;
    assert.ok(i < farCount);
    for (let j = 1; j <= 2; j++) {
      const b = index.getX(i + j);
      assert.equal(tag(b), k.sheet);
      assert.equal(sheet(b), sheet(a));
    }
    triangles++;
  }
  assert.equal(triangles, 72);
});

test("cherry petals fall from a common origin and the wishes stay tied to all five cords", (t) => {
  const { hillPart: k } = lib("hill-motion");
  const { bridge } = woods.find((w) => w.bridge.site.id === "desk");
  const { mesh, frame } = lib("island-stories").islandStory(bridge);
  t.after(() => disposeScene(mesh));
  lib("plaza-batches").packPosition(mesh);
  mesh.updateMatrixWorld();
  const { index, attributes: { position, color }, userData } = mesh.geometry;
  const { shadowStart, shadowCount, farCount } = userData;
  const tag = (i) => color.array[4 * i + 3];
  const points = (i) => new T.Vector3().fromBufferAttribute(position, i)
    .applyMatrix4(mesh.matrixWorld).sub(frame.origin);
  const seeds = new Map(), roots = new Map();
  const cords = [], shades = new Set();
  assert.equal(shadowStart, 0);
  for (let i = 0; i < position.count; i++) {
    const id = tag(i);
    const [u, v, seed] = color.array.subarray(4 * i, 4 * i + 3);
    if (id === k.drift) {
      const point = points(i);
      assert.ok(point.y > 7 && point.y < 14 && Math.hypot(point.x, point.z) < 9.2);
      if (!seeds.has(seed)) seeds.set(seed, []);
      seeds.get(seed).push(point.sub(new T.Vector3(
        .14 * (u / 255 - .5) * frame.face.y, .19 * (v / 255 - .5),
        -.14 * (u / 255 - .5) * frame.face.x,
      )));
    }
    if (id === k.wish && !v) {
      if (!roots.has(seed)) roots.set(seed, []);
      roots.get(seed).push(points(i));
    }
    if (id >= k.lantern && id < k.crown && seed === 255) shades.add(id);
  }
  assert.equal(seeds.size, 72);
  assert.equal(shades.size, 5);
  for (const group of seeds.values()) {
    assert.equal(group.length, 4);
    for (const p of group) assert.ok(p.distanceTo(group[0]) < .003);
  }
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const parts = ids.map(tag);
    if (parts.includes(k.fixed) && parts.some((id) => shades.has(id)))
      for (const j of ids) if (tag(j) === k.fixed) cords.push(points(j));
    if (parts.some((id) => id >= k.trail && id <= k.drift)) {
      assert.ok(i >= shadowCount);
      assert.ok(parts.every((id) => id === parts[0]));
      if (parts[0] !== k.trail) assert.ok(i >= farCount);
      const pigment = color.array[4 * ids[0] + 2];
      assert.ok(ids.every((j) => color.array[4 * j + 2] === pigment));
    }
  }
  assert.equal(roots.size, 10);
  for (const pair of roots.values()) {
    assert.equal(pair.length, 2);
    const knot = pair[0].lerp(pair[1], .5);
    assert.ok(cords.some((p) => p.distanceTo(knot) < .026));
  }
  assert.ok(index.count <= 4230 * 3 && farCount <= 3710 * 3);
  const bytes = [index, position, color, mesh.geometry.attributes.normal]
    .reduce((n, a) => n + a.array.byteLength, 0);
  assert.ok(bytes <= 69307);
});

test("the packed celestial atlas is a closed sphere clear of all three moving dials", (t) => {
  const { hillPart: k, skyHeight } = lib("hill-motion");
  const { bands, globeRadius, orbitSteps } = lib("winter-light");
  const { bridge } = woods.find((w) => w.bridge.site.id === "sky");
  const { mesh, frame } = lib("island-stories").islandStory(bridge);
  t.after(() => disposeScene(mesh));
  lib("plaza-batches").packPosition(mesh);
  mesh.updateMatrixWorld();
  const { index, attributes: { position, color } } = mesh.geometry;
  const center = frame.origin.clone();
  center.y += skyHeight;
  const at = (i) => new T.Vector3().fromBufferAttribute(position, i)
    .applyMatrix4(mesh.matrixWorld).sub(center);
  const tag = (i) => color.array[4 * i + 3];
  const finish = (i) => color.array[4 * i + 2];
  const ocean = (i) => tag(i) === k.globe && finish(i) === 255;

  // Check both poles and every transition between different vertex counts.
  const seams = new Map(), sphere = new Set();
  let faces = 0;
  for (let i = 0; i < index.count; i += 3) {
    const tri = Array.from(index.array.subarray(i, i + 3));
    if (!tri.some(ocean)) continue;
    assert.ok(tri.every(ocean));
    const [a, b, c] = tri.map(at);
    assert.ok(b.sub(a).cross(c.sub(a)).dot(a) > 1e-6);
    faces++;
    tri.forEach((p, j) => {
      const q = tri[(j + 1) % 3];
      const edge = Math.min(p, q) * position.count + Math.max(p, q);
      seams.set(edge, (seams.get(edge) || 0) + 1);
      sphere.add(p);
    });
  }
  for (const n of seams.values()) assert.equal(n, 2);
  assert.equal(sphere.size - seams.size + faces, 2);
  for (const i of sphere) assert.ok(Math.abs(at(i).length() - globeRadius) < 0.003);

  // A turn preserves distance to the pivot. Allow for the inward bow
  // of a chord as well as the full length of the star-shaped markers.
  const rails = [k.equator, k.ecliptic, k.meridian];
  const marks = rails.map(() => []);
  const reach = 0.346;
  bands.forEach(({ r }, j) => {
    const inner = (r - reach) * Math.cos(Math.PI / orbitSteps);
    assert.ok(inner > (bands[j + 1] ? bands[j + 1].r + reach : globeRadius));
  });
  for (let i = 0; i < position.count; i++) {
    const p = at(i), d = Math.hypot(p.x, p.z);
    const j = rails.indexOf(tag(i));
    if (j >= 0) {
      assert.ok(Math.abs(p.length() - bands[j].r) < reach);
      if (!finish(i)) marks[j].push(i);
    } else if (tag(i) === k.stars) {
      assert.ok(d > bands[0].r + reach && d < 5.3);
    } else if (tag(i) === k.aurora) {
      assert.ok(d - 0.14 > 5.3);
    } else if (tag(i) === k.globe && !ocean(i) && d < 6) {
      assert.ok(-p.y > bands[0].r + reach);
    }
  }
  for (const rim of marks) {
    assert.equal(rim.length, 2 * (orbitSteps + 1));
    rim.forEach((i, n) => assert.equal(color.array[4 * i], n >> 1));
    for (let i = 0; i < 2; i++)
      assert.ok(at(rim[i]).distanceTo(at(rim[2 * orbitSteps + i])) < 0.002);
  }
  assert.ok(index.count <= 2750 * 3 && mesh.geometry.userData.farCount <= 2520 * 3);
});

test("hill mechanisms move as one at both resolutions and leave only fixed silhouettes in the sun map", () => {
  const { hillPart: k, millHub, skyHeight } = lib("hill-motion");
  const expected = {
    lab: [k.rotor, k.cascade, k.palm, k.tower, k.sail],
    sky: [k.globe, k.equator, k.ecliptic, k.meridian, k.aurora, k.stars],
    desk: [k.crown, k.trail, k.pendant, k.wish, k.drift, k.lantern, k.lantern + 4],
    plaza: [k.folio, k.books, k.books + 2, k.lantern],
  };
  const { sunPass } = lib("sun-pass");
  const axis = new T.Vector3(),
    center = new T.Vector3(),
    v = new T.Vector3();
  const floor = new T.MeshBasicMaterial();
  for (const { bridge } of woods) {
    const { mesh, frame } = lib("island-stories").islandStory(bridge);
    const land = new T.Group();
    land.add(mesh);
    lib("plaza-batches").packPosition(mesh);
    mesh.updateMatrixWorld();
    assert.equal(mesh.frustumCulled, false);
    const g = mesh.geometry,
      { color, position } = g.attributes;
    const { shadowStart, shadowCount, farCount } = g.userData;
    const tag = (i) => color.array[i * 4 + 3];
    const ids = new Set(),
      close = new Set(),
      far = new Set();
    for (let i = 0; i < g.index.count; i++) {
      const id = tag(g.index.getX(i));
      assert.ok(id > k.grass);
      ids.add(id);
      (i < farCount ? far : close).add(id);
      if (i >= shadowStart && i < shadowStart + shadowCount) {
        assert.ok(
          id === k.fixed || id === k.crown || id === k.globe ||
            id === k.vault || (id === k.ivy && color.array[4 * g.index.getX(i) + 2] === 255) ||
            (id >= k.palm && id < k.sail),
          bridge.site.id + " casts a moving part",
        );
      }
    }
    for (const id of expected[bridge.site.id])
      assert.ok(ids.has(id), bridge.site.id + " missing " + id);
    for (const id of [k.rotor, k.equator, k.ecliptic, k.meridian, k.folio]) {
      if (ids.has(id)) assert.ok(close.has(id) && far.has(id));
    }
    assert.ok(shadowCount > 0 && shadowCount < farCount);
    assert.equal(shadowStart, 0);
    g.setDrawRange(0, 0);
    const pass = sunPass(land, floor, new T.Vector2());
    assert.equal(pass.scene.children[0].geometry, g);
    assert.deepEqual(g.drawRange, { start: shadowStart, count: shadowCount });
    pass.release();
    assert.deepEqual(g.drawRange, { start: 0, count: 0 });
    assert.equal(g.index.version, 0);
    // Test the entire swept circle analytically, including the quantized
    // tips of the spars and the close-up graduation marks on every ring.
    axis.set(frame.face.x, 0, frame.face.y);
    assert.ok(Math.abs(axis.length() - 1) < 1e-9);
    center.copy(frame.origin).addScaledVector(axis, millHub.depth);
    center.y += millHub.height;
    for (let i = 0; i < position.count; i++) {
      const id = tag(i);
      const canvas = id >= k.sail && id < k.cascade;
      if ((!canvas && id < k.stars) || id === k.fixed) continue;
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (id === k.rotor || canvas) {
        v.sub(center);
        const depth = v.dot(axis);
        assert.ok(Math.abs(depth) < 0.8);
        const reach = v.addScaledVector(axis, -depth).length();
        assert.ok(reach < 7.05 && millHub.height - reach > 2.5);
      } else {
        v.sub(frame.origin);
        assert.ok(Math.hypot(v.x, v.z) < 5.3);
        if (id !== k.stars) assert.ok(Math.abs(v.y - skyHeight) < 4.9);
      }
    }
    disposeScene(land);
  }
  floor.dispose();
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

test("hillside fans grow from their painted beds, stay in the earth across slopes and clear the springs in a gust", () => {
  const { wildPatches, paintPatches } = lib("meadow-patches"),
    { islandStory } = lib("island-stories"),
    { assembly } = lib("assembly"),
    { packPosition } = lib("plaza-batches");
  const { terrainHeight } = lib("terrain"),
    { deckY } = lib("deck-bounds"),
    { inSpring } = lib("spring-water"),
    { meadowReach } = lib("branch-light");
  const { blade, grass } = lib("hill-motion").hillPart;
  let tufts = 0;
  for (const { bridge } of woods) {
    const story = islandStory(bridge),
      { geometry: g } = assembly(story.meadow()).finish();
    const m = new T.Mesh(g, story.mesh.material);
    packPosition(m);
    m.updateMatrixWorld();
    const { position: p, color: c } = g.attributes;
    const tag = (i) => c.array[i * 4 + 3],
      at = (i) =>
        new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
    const patches = Array.from(wildPatches(bridge));
    const covers = patches.filter((b) => !b.stone);
    const passes = [];
    paintPatches(
      {
        beginPath() {
          passes.push([]);
        },
        moveTo() {},
        fill() {},
        ellipse(u, v, r) {
          passes.at(-1).push([u, v]);
          for (let j = 0; j < 16; j++) {
            const t = (j * Math.PI) / 8;
            const pos = onIsland(
              bridge,
              u + r * Math.sin(t),
              v + r * Math.cos(t),
            );
            assert.ok(!inSpring(pos.x, pos.z), "shadow covers water");
          }
        },
      },
      bridge,
      "#456241",
    );
    const sites = patches.map(({ u, v }) => [u, v]);
    assert.deepEqual(passes, [sites, sites]);
    let fans = 0;
    for (let i = 0; i < p.count; i++) {
      if (tag(i) < blade || tag(i) > grass) continue;
      const patch = covers[Math.floor(fans++ / 5)],
        site = onIsland(bridge, patch.u, patch.v);
      assert.equal((tag(i) - blade) % 4, 0);
      assert.equal(tag(i) >= blade + 12, patch.reed);
      for (let j = 1; j < 4; j++) assert.equal(tag(i + j), tag(i) + j);
      const a = at(i),
        b = at(i + 1),
        l = at(i + 2),
        r = at(i + 3);
      assert.ok(dist(site, a) < 0.4 && dist(site, b) < 0.4);
      assert.ok(a.clone().sub(b).dot(l.clone().sub(r)) > 0, "twisted fan");
      for (const f of [0, 0.25, 0.5, 0.75, 1]) {
        const foot = a.clone().lerp(b, f),
          tip = l.clone().lerp(r, f);
        assert.ok(
          foot.y < deckY + terrainHeight(foot.x, foot.z),
          "floating roots",
        );
        for (let j = 0; j < 8; j++) {
          const t = (j * Math.PI) / 4,
            x = tip.x + Math.cos(t) * meadowReach,
            z = tip.z + Math.sin(t) * meadowReach;
          assert.ok(
            tip.y - 0.045 > deckY + terrainHeight(x, z) && !inSpring(x, z),
          );
        }
      }
      i += 3;
    }
    assert.equal(fans, 5 * covers.length);
    tufts += covers.length;
    g.dispose();
    disposeScene(story.mesh);
  }
  assert.equal(tufts, 480);
});

test("petals share a moving calyx with a rooted stalk and keep a closed, upward-facing rim", () => {
  const { islandStory } = lib("island-stories"),
    { assembly } = lib("assembly"),
    { packPosition } = lib("plaza-batches"),
    { flower, blade, fixed } = lib("hill-motion").hillPart;
  const { deckY } = lib("deck-bounds"),
    { terrainHeight } = lib("terrain");
  const counts = { 4: 0, 6: 0 };
  for (const { bridge } of woods) {
    const story = islandStory(bridge);
    const { geometry: g } = assembly(story.meadow()).finish();
    const mesh = new T.Mesh(g, story.mesh.material);
    packPosition(mesh);
    mesh.updateMatrixWorld();
    const { position, color } = g.attributes;
    const tag = (i) => color.array[i * 4 + 3];
    const at = (i) =>
      new T.Vector3()
        .fromBufferAttribute(position, i)
        .applyMatrix4(mesh.matrixWorld);
    const heads = new Map(),
      tints = new Set();
    for (let i = 0; i < g.index.count; i += 3) {
      const [a, b, c] = g.index.array.subarray(i, i + 3);
      const bud = tag(c);
      if (bud < flower || bud >= blade) continue;
      assert.equal((bud - flower) % 3, 0);
      assert.ok(bud > flower && bud + 2 < blade);
      if (!heads.has(c))
        heads.set(c, { roots: new Set(), rim: new Map(), sides: 0 });
      const { roots, rim } = heads.get(c);
      const l = at(a),
        r = at(b),
        center = at(c);
      const face = new T.Triangle(l, r, center);
      assert.ok(face.getArea() > 0.0001);
      assert.ok(face.getNormal(new T.Vector3()).y > 0);
      if (tag(a) === fixed) {
        assert.equal(tag(b), fixed);
        assert.ok(l.y < deckY + terrainHeight(l.x, l.z));
        assert.ok(r.y < deckY + terrainHeight(r.x, r.z));
        roots.add(a);
        roots.add(b);
        heads.get(c).sides++;
      } else {
        // One signed pair per face, both using the centre's wind weight.
        assert.deepEqual([tag(a), tag(b)].sort(), [bud + 1, bud + 2]);
        assert.ok(l.y > center.y && r.y > center.y);
        assert.ok(!rim.has(a));
        rim.set(a, b);
        if (tag(a) === bud + 1)
          tints.add(color.array.slice(a * 4, a * 4 + 3).join());
      }
    }
    for (const { roots, rim, sides } of heads.values()) {
      assert.equal(sides, rim.size === 6 ? 3 : 2);
      assert.equal(roots.size, 3);
      assert.ok(rim.size === 4 || rim.size === 6);
      counts[rim.size]++;
      const first = rim.keys().next().value;
      let next = first;
      do {
        const k = next;
        next = rim.get(k);
        assert.ok(rim.delete(k));
      } while (next !== first);
      assert.equal(rim.size, 0);
    }
    assert.ok(tints.size >= 3);
    g.dispose();
    disposeScene(story.mesh);
  }
  assert.deepEqual(counts, { 4: 292, 6: 146 });
});

test("floating leaves keep their slits, petal folds and pollen seams after packing", () => {
  const { pad, lily, pollen, flower } = lib("hill-motion").hillPart;
  const { deckY } = lib("deck-bounds");
  for (const { bridge } of woods) {
    const story = lib("island-stories").islandStory(bridge);
    const { geometry: g, beds } = lib("assembly").assembly(story.meadow()).finish();
    const mesh = new T.Mesh(g, story.mesh.material);
    lib("plaza-batches").packPosition(mesh);
    mesh.updateMatrixWorld();
    const { color, position } = g.attributes;
    const tag = (i) => color.array[4 * i + 3];
    const at = (i) =>
      new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    for (const bed of beds) {
      if (!bed.floating) {
        // Short reeds must not enter the reserved corner range.
        for (let i = bed.start; i < bed.end; i++) {
          const code = tag(g.index.getX(i));
          assert.ok(code < pad || code >= flower);
        }
        continue;
      }
      let i = bed.start;
      function face(x, y, z) {
        const [a, b, c] = g.index.array.subarray(i, i + 3);
        i += 3;
        assert.deepEqual([tag(a), tag(b), tag(c)], [x, y, z]);
        const tri = new T.Triangle(at(a), at(b), at(c));
        assert.ok(tri.getNormal(new T.Vector3()).y > 0);
        assert.ok(tri.a.y > deckY + 0.009);
        return [a, b, c];
      }
      function fan(code, sectors, slit) {
        let hub, first, last;
        for (let j = 0; j < sectors; j++) {
          const [a, b, c] = face(code, code + j + 1, code + j + 2);
          if (!j) [hub, first] = [a, b];
          else assert.equal(b, last);
          assert.equal(a, hub);
          last = c;
        }
        const gap = at(first).distanceTo(at(last));
        assert.ok(slit ? gap > 0.04 : gap < 0.002);
      }
      for (let leaf = 0; leaf < 3; leaf++) fan(pad, 12, true);
      for (const count of [7, 5]) {
        const base = g.index.getX(i);
        for (let petal = 0; petal < count; petal++) {
          const [root, l, r] = face(lily, lily + 1, lily + 2);
          const [a, tip, b] = face(lily + 1, lily + 3, lily + 2);
          assert.equal(root, base);
          assert.deepEqual([a, b], [l, r]);
          assert.ok(at(tip).y > Math.max(at(l).y, at(r).y));
        }
      }
      fan(pollen, 6, false);
      assert.equal(i, bed.end);
    }
    g.dispose();
    disposeScene(story.mesh);
  }
});

test("shore reeds fold towards the water with upward normals and stones stay seated in their shadows", () => {
  const { islandStory } = lib("island-stories"),
    { assembly } = lib("assembly"),
    { packPosition } = lib("plaza-batches"),
    { reedBeds } = lib("reed-beds"),
    { fixed, rush, vault } = lib("hill-motion").hillPart;
  const { deckY } = lib("deck-bounds"),
    { terrainHeight } = lib("terrain");
  let shoots = 0, pebbles = 0;
  for (const { bridge } of woods) {
    const story = islandStory(bridge);
    const { geometry: g, beds } = assembly(story.meadow()).finish();
    const mesh = new T.Mesh(g, story.mesh.material);
    packPosition(mesh);
    mesh.updateMatrixWorld();
    const { position, normal, color } = g.attributes;
    const tag = (i) => color.array[i * 4 + 3];
    const at = (i) =>
      new T.Vector3()
        .fromBufferAttribute(position, i)
        .applyMatrix4(mesh.matrixWorld);
    const ids = g.index.array;
    const coast = Array.from(reedBeds(bridge));
    for (const { start, end } of beds) {
      const rock = tag(ids[start]) === vault;
      const reed = tag(ids[start + 1]) < rush + 32;
      if (!rock && !reed) continue;
      assert.equal(end - start, (rock ? 15 : 10) * 3);
      const group = Array.from(new Set(ids.subarray(start, end))).sort((a, b) => a - b);
      const roots = group.slice(0, rock ? 5 : 1);
      const hub = new T.Vector3();
      for (const i of roots) {
        const p = at(i);
        assert.equal(tag(i), rock ? vault : fixed);
        assert.ok(p.y < deckY + terrainHeight(p.x, p.z));
        hub.add(p);
      }
      hub.divideScalar(roots.length);
      const spot = coast.findIndex(
        (s) => s.rock === rock && dist(hub, onIsland(bridge, s.u, s.v)) < 0.06,
      );
      assert.ok(spot >= 0, "bank mesh left its painted shadow");
      coast.splice(spot, 1);
      if (rock) {
        pebbles++;
        // Only the three stone pigments of the vault tag are rigid.
        const mineral = { sky: 0, lab: 1, plaza: 2, desk: 2 }[bridge.site.id];
        assert.ok(
          group.every((i) => tag(i) === vault && color.array[i * 4 + 2] === mineral),
        );
        assert.equal(group.length, 11);
        const dome = group.at(-1);
        for (const i of group.slice(5, 10)) {
          assert.ok(at(dome).y > at(i).y, "flat pebble");
          assert.ok(normal.getY(i) > 0, "inverted shoulder");
        }
        assert.ok(normal.getY(dome) > 0.85);
        continue;
      }
      shoots++;
      assert.equal(group.length, 15);
      for (const i of group.slice(1)) {
        assert.ok(tag(i) > rush && tag(i) < rush + 32);
        assert.ok(normal.getY(i) > 0, "leaf shaded from below");
      }
      for (let i = start; i < end; i += 3) {
        const corners = Array.from(ids.subarray(i, i + 3), at);
        const face = new T.Triangle(...corners);
        assert.ok(face.getNormal(new T.Vector3()).y > 0, "inverted reed face");
      }
      let cursor = start;
      for (let j = 0; j < 4; j++) {
        const [base, r, l, a, b, next] = ids.subarray(cursor, cursor + 6);
        assert.deepEqual([base, a, b], [roots[0], l, r]);
        assert.equal((tag(l) - rush) % 4, 0);
        assert.equal(tag(r), tag(l) + 1);
        cursor += 6;
        if (j < 2) {
          assert.equal(tag(next), tag(l) + 2);
          assert.ok(at(next).y > Math.max(at(l).y, at(r).y));
        } else {
          const [roll, right, tip] = ids.subarray(cursor, cursor + 3);
          assert.deepEqual([roll, right], [next, r]);
          assert.equal(tag(roll), tag(l) + 3);
          assert.equal(tag(tip), tag(l) + 2);
          assert.ok(at(tip).y < Math.min(at(roll).y, at(r).y));
          cursor += 3;
        }
      }
      assert.equal(cursor, end);
    }
    assert.equal(coast.length, 0);
    g.dispose();
    disposeScene(story.mesh);
  }
  assert.equal(shoots, 60);
  assert.equal(pebbles, 36);
});

test("shore fans share the hillside interpolant and leave no stiffness tags on landmarks", () => {
  const { hillPart, rushLeaf, hillPigment } = lib("hill-motion");
  assert.match(hillPigment, /rushBlade\(vTuft\)/);
  assert.doesNotMatch(rushLeaf, /\b(?:sampler\w*|texture\w*|uniform|varying)\b/);
  for (const { bridge } of woods) {
    const { mesh } = lib("island-stories").islandStory(bridge);
    const bytes = mesh.geometry.attributes.color.array;
    for (let i = 3; i < bytes.length; i += 4)
      assert.ok(bytes[i] >= hillPart.pad, "reed tags are reserved for the streamed shore");
    disposeScene(mesh);
  }
});

test("stems stay rooted above the terrain, the reed beds leave the springs clear and gusts fit the same draw ranges", () => {
  const { islandStory } = lib("island-stories"),
    { assembly } = lib("assembly"),
    { packPosition } = lib("plaza-batches"),
    { clipMeadow } = lib("meadow-layout"),
    { meadowWind, meadowReach } = lib("branch-light"),
    { terrainHeight } = lib("terrain"),
    { deckY } = lib("deck-bounds"),
    { inSpring } = lib("spring-water");
  const eye = new T.PerspectiveCamera(53, 1, 0.04, 260),
    lens = new T.Frustum(),
    vp = new T.Matrix4(),
    at = new T.Vector3();
  const totals = [0, 0],
    draws = [0, 0];
  let bytes = 0;
  for (const { bridge } of woods) {
    const { site } = bridge;
    const story = islandStory(bridge);
    const { geometry: g, beds } = assembly(story.meadow()).finish();
    const mat = story.mesh.material;
    lib("island-gardens").gardenSight(mat);
    const air = new (lib("crosswind").Crosswind)(),
      leaf = new T.Texture();
    const pressure = new T.Uniform(new T.Vector4());
    const stone = new T.Texture();
    meadowWind(mat, air, story.frame, leaf, stone, pressure);
    const shader = { ...T.ShaderLib.lambert, uniforms: {} };
    mat.onBeforeCompile(shader);
    assert.ok(shader.uniforms.gardenFocus);
    assert.equal(shader.uniforms.groveWind, air.clock);
    assert.equal(shader.uniforms.crosswind, air.force);
    assert.equal(shader.uniforms.millTurn, air.millTurn);
    assert.equal(shader.uniforms.meadowStep, pressure);
    assert.match(shader.fragmentShader, /vTuft\.y<0\./);
    assert.match(shader.vertexShader, /mix\(lean,MEADOW_REACH\*away,press\)/);
    assert.equal(shader.uniforms.hillOrigin.value, story.frame.origin);
    assert.equal(shader.uniforms.hillFace.value, story.frame.face);
    assert.equal(shader.uniforms.hillLeaf.value, leaf);
    assert.equal(shader.uniforms.strata.value, stone);
    assert.match(shader.fragmentShader, /if\(fine>0\.\)\{\s+vec4 rock=textureGrad\(strata/);
    stone.dispose();
    assert.match(shader.vertexShader, /objectNormal=hillRotate/);
    assert.match(shader.vertexShader, /vColor\.a=1\./);
    assert.match(shader.fragmentShader, /textureLod\(hillLeaf,uv,pixel/);
    assert.match(shader.vertexShader, /petalFall\(corner/);
    assert.match(shader.fragmentShader, /dFdx\(uv\),dy=dFdy\(uv\)/);
    leaf.dispose();
    assert.match(shader.fragmentShader, /fwidth\(strand\)/);
    assert.match(
      shader.fragmentShader,
      /#define AIE_GRASS_FAN \(vColor.a < -2.5\)/,
    );
    assert.match(shader.fragmentShader, /if \(AIE_GRASS_FAN\) d\.x\*=/);
    assert.match(shader.fragmentShader, /gardenAlpha=meadowVisibility\(d,t,h\)/);
    assert.match(shader.vertexShader, /lift=rushLift\(world\.y-meadowStep\.w,d2,lift\)/);
    assert.match(shader.vertexShader, /flex=vTuft\.y\*/);
    const { fixed, grass, blade, vault } = lib("hill-motion").hillPart;
    const stiff = g.attributes.color;
    for (let i = 0; i < stiff.count; i++) {
      const tag = stiff.array[i * 4 + 3];
      assert.ok(
        tag === fixed || tag <= grass || (tag === vault && stiff.array[i * 4 + 2] <= 2),
        "grass interpreted as machinery",
      );
    }
    const m = new T.Mesh(g, mat);
    packPosition(m);
    m.updateMatrixWorld();
    const normal = g.attributes.normal,
      p = g.attributes.position;
    assert.ok(normal.normalized && normal.array instanceof Int8Array);
    for (const attr of [g.index, ...Object.values(g.attributes)])
      bytes += attr.array.byteLength;
    let moving = 0,
      end = 0;
    assert.equal(beds.filter((bed) => bed.floating).length, 4);
    for (const bed of beds) {
      assert.equal(bed.start, end);
      end = bed.end;
      assert.ok(end > bed.start && end % 3 === 0);
      for (let i = bed.start; i < end; i++) {
        const v = g.index.getX(i);
        at.fromBufferAttribute(p, v).applyMatrix4(m.matrixWorld);
        const lift = at.y - deckY - terrainHeight(at.x, at.z);
        if (bed.floating) {
          assert.ok(lift > 0.01 && lift < 0.26, "bloom seats on the water");
          assert.ok(
            inSpring(at.x, at.z),
            "floating leaf must stay inside the pool",
          );
        } else if (lift > 0.001) assert.ok(!inSpring(at.x, at.z));
        const code = stiff.array[v * 4 + 3];
        const pinned = code >= blade && code <= grass && (code - blade) % 4 < 2;
        if (pinned) assert.ok(lift < 0);
        else if (code !== fixed && code !== vault) {
          if (!bed.floating) moving++;
          assert.ok(lift > 0, "buried tip");
        }
        assert.ok(bed.box.containsPoint(at.addScalar(-meadowReach)));
        assert.ok(bed.box.containsPoint(at.addScalar(2 * meadowReach)));
      }
    }
    assert.ok(moving > 2000);
    assert.equal(end, g.index.count);
    const clip = clipMeadow(g, beds);
    for (const [mode, aspect] of [16 / 9, 390 / 844].entries()) {
      eye.aspect = aspect;
      eye.updateProjectionMatrix();
      for (let j = 0; j < 8; j++)
        for (let i = 0; i < 16; i++) {
          const a = (j * Math.PI) / 4,
            b = (i * Math.PI) / 8;
          const x = site.x + 19 * Math.cos(a),
            z = site.z + 19 * Math.sin(a);
          eye.position.set(x, 2.9 + terrainHeight(x, z), z);
          eye.lookAt(
            x + 6 * Math.cos(b),
            eye.position.y - 1.4,
            z + 6 * Math.sin(b),
          );
          eye.updateMatrixWorld();
          lens.setFromProjectionMatrix(
            vp.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse),
          );
          clip(lens);
          for (const bed of beds)
            if (lens.intersectsBox(bed.box))
              assert.ok(
                g.groups.some(
                  (span) =>
                    span.start <= bed.start &&
                    span.start + span.count >= bed.end,
                ),
              );
          draws[mode] += g.groups.length;
          for (const span of g.groups) totals[mode] += span.count / 3;
        }
    }
    g.dispose();
    disposeScene(story.mesh);
  }
  assert.ok(bytes <= 293671);
  assert.ok(totals[0] < 1100 * 512 && totals[1] < 560 * 512, totals.join(","));
  assert.ok(draws.every((v) => v < 1.15 * 512));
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

test("the deck folds four symmetric courts onto the same plinth without mixing warm and cool reflections", () => {
  const corner = woods.find(({ bridge }) => bridge.site.id === "lab").bridge
    .site;
  const signs = new Set();
  for (const {
    bridge: { site },
  } of woods) {
    assert.equal(Math.abs(site.x), corner.x);
    assert.equal(Math.abs(site.z), corner.z);
    assert.equal(site.x < 0, site.id === "desk" || site.id === "plaza");
    signs.add(Math.sign(site.x) + "," + Math.sign(site.z));
  }
  assert.equal(signs.size, 4);
});

test("four island walks register their close bevels on the baked treads with just two continuous guide rails", () => {
  const { paintIsland } = lib("island-paving");
  const { walkwayFinish } = lib("walkway");
  const { walkwayLayout } = lib("walkway-layout");
  const reference = woods.find(({ bridge }) => bridge.site.id === "lab").bridge;
  assert.doesNotMatch(walkwayFinish, /\b(?:texture\w*|dFdx|dFdy|fwidth)\s*\(/);
  let fills = 0;
  for (const { bridge } of woods) {
    const { site, half } = bridge;
    const { pitch, length, stripe, rows } = walkwayLayout(bridge);
    const rects = [];
    paintIsland(
      new Proxy(
        {
          fillRect(x, y, w, h) {
            rects.push({ x, y, w, h });
          },
          createRadialGradient() {
            return { addColorStop() {} };
          },
        },
        { get: (target, key) => (key in target ? target[key] : () => {}) },
      ),
      bridge,
    );
    const start = rects.findIndex(
      (r) => r.x === -half && r.y === site.radius && r.w === 2 * half,
    );
    assert.ok(start >= 0);
    const run = rects.slice(start + 1);
    assert.equal(run.length, rows + 2);
    assert.equal(rows, site.id === "desk" ? 82 : 27);
    assert.equal(site.radius, reference.site.radius);
    assert.equal(half, reference.half);
    assert.ok(Math.abs(length + site.radius - bridge.radius - 0.16) < 1e-8);
    const axisX = Math.sign(site.x) * Math.abs(reference.x);
    const axisZ = Math.sign(site.z) * Math.abs(reference.z);
    for (const [i, rail] of run.slice(-2).entries()) {
      const center = rail.x + rail.w / 2;
      assert.ok(Math.abs(center - (2 * i - 1) * stripe) < 1e-8);
      assert.equal(rail.h, length);
      for (let j = 0; j < rows; j++) {
        const at = onIsland(bridge, center, run[j].y);
        const x = site.x - at.x,
          z = site.z - at.z;
        assert.ok(
          Math.abs(x * axisX + z * axisZ - site.radius - j * pitch) < 1e-6,
        );
        assert.ok(Math.abs(Math.abs(z * axisX - x * axisZ) - stripe) < 1e-6);
      }
    }
    fills += run.length;
  }
  assert.equal(fills, 171);
});

test("the deck paints just the waterline into the contact atlas, before the lily pads and independent of day tint", () => {
  const { paintIsland } = lib("island-paving");
  const { shoals } = lib("spring-water");
  const gradients = new Set();
  assert.doesNotMatch(shoals, /albedo/);
  for (const { bridge } of woods) {
    let outline, water, alpha, path, shelf, clipped, lastOval;
    const pads = [];
    let stones = 0;
    const stack = [];
    const c = new Proxy(
      {
        globalAlpha: 1,
        globalCompositeOperation: "source-over",
        save() {
          stack.push([
            this.globalAlpha,
            this.globalCompositeOperation,
            this.fillStyle,
          ]);
        },
        restore() {
          [this.globalAlpha, this.globalCompositeOperation, this.fillStyle] =
            stack.pop();
        },
        createRadialGradient(x, y, r, u, v, end) {
          if (r !== 0.12 || end !== 1.06) return { addColorStop() {} };
          assert.ok(outline && !water);
          const colors = [];
          shelf = colors;
          return {
            addColorStop(offset, color) {
              colors.push([offset, color]);
            },
          };
        },
        beginPath() {
          path = [];
        },
        moveTo(u, v) {
          path.push([u, v]);
        },
        lineTo(u, v) {
          path.push([u, v]);
        },
        fill() {
          if (this.fillStyle === "#1036566b") {
            assert.ok(shelf && !water);
            stones += path.length;
          }
          if (this.fillStyle === "#76cbb7") outline = path;
          if (this.globalCompositeOperation === "destination-out") {
            assert.ok(!water);
            water = path;
            alpha = 1 - this.globalAlpha;
          }
          if (
            this.fillStyle === "#ccffff70" ||
            this.fillStyle === "#0d233bc4"
          ) {
            assert.ok(
              water && clipped === water,
              "leaves and glints clipped to the contact mask",
            );
            if (this.fillStyle === "#0d233bc4") pads.push(lastOval);
          }
        },
        ellipse(x, z) {
          lastOval = [x, z];
        },
        clip() {
          clipped = path;
        },
      },
      { get: (target, key) => (key in target ? target[key] : () => {}) },
    );
    paintIsland(c, bridge);
    assert.equal(stack.length, 0);
    assert.ok(alpha > 0.95 && alpha < 0.965);
    assert.deepEqual(
      shelf.map(([offset]) => offset),
      [0, 0.52, 0.84, 1],
    );
    gradients.add(shelf[0][1]);
    assert.equal(stones, 34);
    assert.equal(water.length, 65);
    assert.deepEqual(water, outline);
    const pool = lib("terrain").tarn(bridge);
    const flowers = Array.from(lib("reed-beds").springBlooms(bridge));
    assert.equal(flowers.length, 4);
    assert.equal(pads.length, 12);
    for (const { pads: leaves } of flowers) {
      for (const { u, v, radius } of leaves) {
        const [x, z] = pads.shift();
        assert.ok(Math.abs(x - (u - pool.x + 0.035)) < 1e-6);
        assert.ok(Math.abs(z - (v - pool.z + 0.042)) < 1e-6);
        // Check the full circle, including filtering and wind at its edge.
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI) / 12;
          const p = onIsland(
            bridge,
            u + (radius + 0.15) * Math.cos(a),
            v + (radius + 0.15) * Math.sin(a),
          );
          assert.ok(lib("spring-water").inSpring(p.x, p.z));
        }
      }
    }
    for (const [u, v] of water) {
      assert.ok(Math.hypot(pool.x + u, pool.z + v) < 29);
    }
  }
  assert.equal(gradients.size, 4);
});

test("the four gardens leave the approach clear and neighbouring blooms separate in gusts", () => {
  const { springBlooms, reedBeds } = lib("reed-beds");
  const { meadowReach } = lib("branch-light");
  const layouts = new Set();
  for (const { bridge } of woods) {
    for (const { u } of reedBeds(bridge)) assert.ok(Math.abs(u) >= 4.28);
    const clumps = Array.from(springBlooms(bridge));
    layouts.add(JSON.stringify(clumps.map(({ pads }) => pads[0].v)));
    for (const [i, { pads }] of clumps.entries()) {
      assert.equal(pads.length, 3);
      for (const other of clumps.slice(i + 1))
        for (const a of pads)
          for (const b of other.pads) {
            const distance = Math.hypot(a.u - b.u, a.v - b.v);
            assert.ok(
              distance > 1.03 * (a.radius + b.radius) + 2 * meadowReach,
            );
          }
    }
  }
  assert.equal(layouts.size, 4);
});

test("spring contacts follow the scalloped shores on every rotated island", () => {
  const { inSpring } = lib("spring-water");
  for (const { bridge } of woods) {
    const pool = lib("terrain").tarn(bridge);
    assert.equal(inSpring(bridge.site.x, bridge.site.z), false);
    for (let i = 0; i < 64; i++) {
      const a = (i * Math.PI) / 32;
      for (const scale of [0.99, 1.04]) {
        const r =
          scale * (0.93 + 0.06 * Math.cos(4 * a) + 0.07 * Math.sin(3 * a));
        const p = onIsland(
          bridge,
          pool.x + r * pool.rx * Math.cos(a),
          pool.z + r * pool.rz * Math.sin(a),
        );
        assert.equal(inSpring(p.x, p.z), scale < 1);
      }
    }
  }
});

test("the four nearest real trunks on each bank share one compact reflection table", () => {
  const { springStands, bankReflection } = lib("spring-reflection");
  const { terrainHeight, tarn } = lib("terrain");
  const stands = springStands();
  assert.ok(stands instanceof Float32Array);
  assert.equal(stands.byteLength, 256);
  assert.doesNotMatch(bankReflection, /sampler|texture\w*\(|\bfor\s*\(/);
  const visited = new Set();
  for (const { bridge, trees } of woods) {
    const { x, z } = tarn(bridge);
    const center = onIsland(bridge, x, z);
    const closest = [...trees]
      .sort((a, b) => dist(center, a) - dist(center, b))
      .slice(0, 4);
    const index = (center.x > 0 ? 1 : 0) + (center.z > 0 ? 2 : 0);
    visited.add(index);
    for (const [i, tree] of closest.entries()) {
      const start = index * 16 + i;
      assert.equal(stands[start], Math.fround(tree.x));
      assert.equal(stands[start + 4], Math.fround(tree.z));
      assert.equal(stands[start + 8], Math.fround(terrainHeight(tree.x, tree.z)));
      assert.equal(stands[start + 12], Math.fround(1 / tree.scale));
    }
  }
  assert.equal(visited.size, 4);
});

test("the close wet shelf stays inside its cheap culling band and clear of all painted pads", () => {
  const { springEdge } = lib("spring-water");
  const { shoreRadius, tarn, waterline } = lib("terrain");
  const { springBlooms } = lib("reed-beds");
  assert.doesNotMatch(springEdge, /sampler|\b(?:sin|cos|atan|texture\w*|dFdx|dFdy|fwidth)\(/);
  for (const { bridge } of woods) {
    const pool = tarn(bridge);
    const scale = (pool.rx + pool.rz) / 2;
    const pads = Array.from(springBlooms(bridge)).flatMap((bed) => bed.pads);
    for (let i = 0; i < 256; i++) {
      const a = (i * Math.PI) / 128;
      const dx = Math.cos(a),
        dz = Math.sin(a);
      for (const offset of [-0.61, 0.61]) {
        const r = waterline * shoreRadius(a) + offset / scale;
        const p = onIsland(
          bridge,
          pool.x + dx * r * pool.rx,
          pool.z + dz * r * pool.rz,
        );
        const radius = dist(p, bridge.site);
        assert.ok(radius > 14 && radius < 29);
        assert.ok(r * r > 0.36 && r * r < 1.63);
      }
      for (const pad of pads) {
        const u = (pad.u + pad.radius * dx - pool.x) / pool.rx;
        const v = (pad.v + pad.radius * dz - pool.z) / pool.rz;
        const edge = waterline * shoreRadius(Math.atan2(v, u));
        assert.ok((edge - Math.hypot(u, v)) * scale > 0.61);
      }
    }
  }
});

test("spring reflections meet the moving heels, toes and guide through either camera", () => {
  const { visitor } = lib("visitor");
  const { deckY } = lib("deck-bounds");
  const { springWater } = lib("spring-water");
  const { spawn, RUN } = lib("movement");
  const map = new T.Texture();
  const water = springWater(
    lib("glazing").skyLighting(map, new T.Vector3(1, 0, 0)),
    { value: 0 },
  );
  const scene = new T.Scene(),
    sun = new T.Vector3(-16, 24, -9),
    actor = visitor(
      scene,
      sun,
      map,
      undefined,
      undefined,
      undefined,
      water.mirror.capture,
    );
  const { springFrame, springImage, springWeight } = water.uniforms;
  const frame = springFrame.value,
    texture = springImage.value,
    pixels = texture.image.data;
  const camera = new T.PerspectiveCamera(53, 1.6, 0.1, 300);
  for (const { bridge } of woods) {
    const pool = lib("terrain").tarn(bridge);
    const { x, z } = onIsland(bridge, pool.x, pool.z);
    const w = new Walker({ ...spawn, x, z, heading: 0.4 });
    for (let i = 0; i < 12; i++) {
      actor(w, 20 * i, 0.02, false, undefined, {
        pose: w.pose,
        speed: RUN,
        stride: (Math.PI * i) / 6,
        striding: true,
      });
      for (const side of [-1, 1]) {
        camera.position.set(x + 4 * side, 2.7, z + 3);
        camera.lookAt(x, 0.85, z);
        camera.updateMatrixWorld();
        water.mirror.sight(camera, true);
        assert.equal(springWeight.value, 1);
        assert.ok(frame.toArray().every(Number.isFinite));
        const version = texture.version;
        water.mirror.sight(camera, true);
        assert.equal(texture.version, version, "repainted an unchanged pose");
        // Intersect the ray from a virtual eye below the pool with the
        // real joint. Its surface point must coincide with the image.
        function check(point, index) {
          const eye = camera.position.clone();
          eye.y = 2 * deckY - eye.y;
          const hit = eye.clone().lerp(
            point,
            (deckY - eye.y) / (point.y - eye.y),
          );
          hit.applyMatrix4(camera.matrixWorldInverse);
          const scale = -frame.z / hit.z;
          const u = 0.5 + (hit.x * scale - frame.x) * frame.w;
          const v = 0.5 + (hit.y * scale - frame.y) * frame.w;
          const { width, height } = texture.image;
          const col = Math.floor(u * width);
          const row = Math.floor(v * height);
          const alpha = pixels[4 * (row * width + col) + 3];
          assert.ok(alpha > 24, "detached reflection at " + index);
        }
        for (const [j, { boot, calf }] of actor.rig.limbs.entries()) {
          check(calf.getWorldPosition(new T.Vector3()), 6 + 6 * j);
          check(boot.localToWorld(new T.Vector3(0, -0.064, -0.046)), 7 + 6 * j);
          check(boot.localToWorld(new T.Vector3(0, -0.075, 0.16)), 8 + 6 * j);
        }
        check(actor.rig.bot.getWorldPosition(new T.Vector3()), 15);
      }
    }
    // Hiding the subject for a photo must work between animation ticks.
    water.mirror.sight(camera, false);
    assert.equal(springWeight.value, 0);
    water.mirror.sight(camera, true);
    assert.equal(springWeight.value, 1);
    water.uniforms.strike.value.w = 1;
    water.advance(0.02, true, w, actor.rig.limbs);
    water.mirror.sight(camera, true);
    assert.equal(springWeight.value, 1);
    assert.equal(water.uniforms.strike.value.w, 0);
    water.reset(w.stride);
    water.mirror.sight(camera, true);
    assert.equal(springWeight.value, 0);
  }
  assert.equal(texture.image.data, pixels);
  assert.equal(pixels.byteLength, 48 * 48 * 4);
  assert.ok(texture.version > 12, "frozen image");
  assert.equal(water.mirror.capture(spawn), undefined);
  let disposed = false;
  texture.addEventListener("dispose", () => (disposed = true));
  water.mirror.dispose();
  assert.ok(disposed);
  disposeScene(scene);
  map.dispose();
});

test("the dry bridge approach skips reflection uploads but a photo over the pond can see the same pose", () => {
  const { springWater } = lib("spring-water");
  const map = new T.Texture();
  const water = springWater(
    lib("glazing").skyLighting(map, new T.Vector3(1, 0, 0)),
    { value: 0 },
  );
  const { springWeight, springImage, strike, previous } = water.uniforms;
  const camera = new T.PerspectiveCamera(53, 1.6, 0.1, 300);
  function aim(eye, at, height) {
    camera.position.set(eye.x, height, eye.z);
    camera.lookAt(at.x, 0.8, at.z);
    camera.updateMatrixWorld();
    water.mirror.sight(camera, true);
    return springWeight.value;
  }
  function stand(at) {
    const pose = water.mirror.capture(at);
    for (let i = 0; i < 20; i++)
      pose.set([at.x, 0.1 + i * 0.08, at.z], 3 * i);
    pose[1] = 0.9;
    pose[7] = 1.7;
    return pose;
  }
  for (const { bridge } of woods) {
    const pool = lib("terrain").tarn(bridge);
    const texture = springImage.value;
    const version = texture.version;
    // Walking along the boards changes pose and perspective every step.
    for (let offset = 6; offset >= -6; offset--) {
      const at = onIsland(bridge, 0, pool.z + offset);
      const pose = stand(at);
      pose[15] += 0.22 * Math.sin(offset);
      const eye = onIsland(bridge, 0, pool.z + offset + 4.5);
      assert.equal(aim(eye, at, 2.55), 0);
    }
    assert.equal(texture.version, version, "uploaded a dry frame");

    const path = onIsland(bridge, 0, pool.z);
    stand(path);
    const overWater = onIsland(bridge, pool.x, pool.z);
    assert.equal(aim(overWater, path, 1.2), 1);
    assert.ok(texture.version > version);
    const photo = texture.version;
    const behind = onIsland(bridge, 0, pool.z + 4.5);
    assert.equal(aim(behind, path, 2.55), 0);
    assert.equal(aim(overWater, path, 1.2), 1);
    assert.equal(texture.version, photo, "discarded a reusable pose");

    // Allow extra displacement while the two previous steps decay.
    const u = Math.sign(pool.x);
    const shoulder = onIsland(bridge, u, pool.z);
    const lens = onIsland(bridge, u, pool.z + 4.5);
    stand(shoulder);
    assert.equal(aim(lens, shoulder, 2.55), 0);
    strike.value.w = previous.value.w = 1;
    assert.equal(aim(lens, shoulder, 2.55), 1);
    water.reset(0);
  }
  water.mirror.dispose();
  map.dispose();
});

test("the four coves keep reflected joints at glancing angles and with a rolled lens", () => {
  const { deckY } = lib("deck-bounds");
  const { springWater, inSpring } = lib("spring-water");
  const { waterline, shoreRadius, tarn } = lib("terrain");
  const map = new T.Texture();
  const { mirror, uniforms } = springWater(
    lib("glazing").skyLighting(map, new T.Vector3(1, 0, 0)),
    { value: 0 },
  );
  const camera = new T.PerspectiveCamera(53, 1.6, 0.1, 300);
  for (const { bridge } of woods) {
    const pool = tarn(bridge);
    const centre = onIsland(bridge, pool.x, pool.z);
    // Cast from the reflected head to a real point just inside the
    // irregular waterline, then place the lens on the same ray.
    for (let i = 0; i < 24; i++) {
      const angle = (i * Math.PI) / 12;
      const r = waterline * shoreRadius(angle) - 0.001;
      const hit = onIsland(
        bridge,
        pool.x + pool.rx * r * Math.cos(angle),
        pool.z + pool.rz * r * Math.sin(angle),
      );
      assert.ok(inSpring(hit.x, hit.z));
      const outward = new T.Vector3(hit.x - centre.x, 0, hit.z - centre.z)
        .normalize()
        .applyAxisAngle(new T.Vector3(0, 1, 0), i % 2 ? 0.5 : -0.5);
      const at = new T.Vector3(hit.x, 1.7, hit.z).addScaledVector(outward, 3);
      const pose = mirror.capture(at);
      for (let j = 0; j < 20; j++) pose.set([at.x, 0.9, at.z], j * 3);
      at.toArray(pose, 6);
      at.y = 2 * deckY - at.y;
      const contact = new T.Vector3(hit.x, deckY, hit.z);
      camera.position.copy(at).lerp(contact, 1.2 + (i % 4) * 0.52);
      camera.lookAt(contact);
      camera.rotateZ(angle);
      camera.updateMatrixWorld();
      mirror.sight(camera, true);
      assert.ok(uniforms.springWeight.value > 0, bridge.site.id + " " + i);
    }
  }
  mirror.dispose();
  map.dispose();
});

test("the pond image fades at the bank approach and never draws through the back of a lens", () => {
  const { springMirror, reflectedVisitor } = lib("spring-mirror");
  const mirror = springMirror(
    [{ x: 3, z: 0, across: { x: 4, z: 0 }, along: { x: 0, z: 6 } }],
    () => 0,
  );
  const camera = new T.PerspectiveCamera();
  const { springWeight, springImage } = mirror.uniforms;
  const pose = mirror.capture({ x: 3, z: 0 });
  for (let i = 0; i < 20; i++) pose.set([3, i / 12, 0], i * 3);
  function sight(z) {
    camera.position.set(3, 1, z);
    camera.updateMatrixWorld();
    mirror.sight(camera, true);
    return springWeight.value;
  }
  assert.equal(sight(6), 1);
  assert.equal(sight(-6), 0);
  assert.equal(sight(0), 0);
  assert.equal(sight(25), 0);
  assert.equal(mirror.capture({ x: 13, z: 0 }), pose);
  assert.ok(sight(6) > 0 && sight(6) < 1);
  assert.equal(mirror.capture({ x: 15, z: 0 }), undefined);
  assert.equal(sight(6), 0);
  const { width, height, data } = springImage.value.image;
  for (let i = 0; i < width * height; i++) {
    const x = i % width,
      y = Math.floor(i / width);
    if (!x || !y || x === width - 1 || y === height - 1)
      assert.equal(data[4 * i + 3], 0, "colour streak outside the pool image");
  }
  assert.equal(reflectedVisitor.match(/textureLod\(/g).length, 1);
  assert.doesNotMatch(reflectedVisitor, /dFdx|dFdy|fwidth|\bfor\s*\(/);
  mirror.dispose();
  assert.ok(lib("spring-water").shoals.includes(reflectedVisitor));
});

test("spring waves follow planted boots, fade and reset on dry land, warp and reduced motion", () => {
  const { springWater } = lib("spring-water");
  const sky = lib("glazing").skyLighting(
    new T.Texture(),
    new T.Vector3(1, 0, 0),
  );
  const journey = { value: 0.5 };
  const air = new (lib("crosswind").Crosswind)();
  const water = springWater(sky, journey, air.force);
  assert.equal(water.uniforms.crosswind, air.force);
  assert.equal(water.uniforms.journey, journey);
  assert.equal(water.uniforms.skyWeights, sky.skyWeights);
  const {
    strike: { value: wave },
    previous: { value: old },
  } = water.uniforms;
  const { bridge } = woods[0],
    pool = lib("terrain").tarn(bridge);
  const pose = onIsland(bridge, pool.x, pool.z);
  const body = new T.Group();
  body.position.set(pose.x, 0, pose.z);
  body.rotation.y = Math.PI / 2;
  const limbs = [1, -1].map((s) => {
    const boot = new T.Group();
    boot.position.set(0.2 * s, 0, 0.32);
    body.add(boot);
    return { s, boot };
  });
  const walker = {
    pose,
    stride: Math.PI,
    speed: 3,
    landed: false,
    airborne: false,
    dashing: false,
  };
  const tick = (dt = 0.03, reduce = false) =>
    water.advance(dt, reduce, walker, limbs);
  tick();
  assert.equal(water.wet, true);
  assert.ok(Math.abs(wave.x - pose.x - 0.32) < 1e-6);
  assert.ok(Math.abs(wave.y - pose.z - 0.2) < 1e-6);
  assert.ok(wave.w > 0 && wave.w < 1);
  tick();
  assert.equal(water.wet, false);
  assert.equal(old.w, 0);
  assert.equal(wave.z, 0.03);
  walker.stride += Math.PI;
  tick();
  assert.ok(Math.abs(wave.y - pose.z + 0.2) < 1e-6);
  assert.ok(old.w > 0);
  for (const key of ["airborne", "dashing"]) {
    walker[key] = true;
    walker.stride += Math.PI;
    tick();
    assert.equal(water.wet, false);
    assert.ok(wave.z > 0);
    walker[key] = false;
  }
  walker.landed = true;
  tick();
  assert.equal(water.wet, true);
  assert.equal(wave.w, 1);
  assert.equal(wave.x, pose.x);
  walker.landed = false;
  tick(1.3);
  assert.equal(wave.w + old.w, 0);
  walker.stride += Math.PI;
  tick();
  assert.ok(wave.w > 0);
  walker.stride += Math.PI;
  tick(0.03, true);
  assert.equal(water.wet, true);
  assert.equal(wave.w + old.w, 0);
  tick();
  assert.equal(wave.w, 0);
  walker.stride += Math.PI;
  tick();
  water.reset(walker.stride);
  assert.equal(water.wet, false);
  body.position.set(0, 0, 0);
  walker.stride += Math.PI;
  tick();
  assert.equal(water.wet, false);
  assert.equal(wave.w + old.w, 0);
});

test("the sun pass borrows all 312 trees even before the first view and leaves live instance buffers untouched", () => {
  const scene = new T.Scene(),
    idle = slots(),
    leaf = new T.Texture(),
    needles = new T.Texture(),
    bark = new T.Texture();
  const grove = lib("forest").forest(scene, () => {}, idle.defer, {
    leaf,
    needles,
    bark,
  });
  const source = scene.children.slice();
  const { sunPass } = lib("sun-pass");
  const pass = sunPass(
    new T.Group(),
    new T.MeshBasicMaterial(),
    new T.Vector2(2 / 3, 3 / 8),
    { cast: grove.cast, leaf, needles },
  );
  const proxies = pass.scene.children;
  const xs = proxies.flatMap((m) =>
    Array.from(
      { length: m.count },
      (_, i) => m.instanceMatrix.array[16 * i + 12],
    ),
  );
  const expected = woods.flatMap((h) => h.trees.map((t) => Math.fround(t.x)));
  assert.deepEqual(
    xs.sort((a, b) => a - b),
    expected.sort((a, b) => a - b),
  );
  let removed = 0,
    released = 0;
  assert.equal(proxies.length, 12);
  const { palmSpan, palmLeaflet } = lib("palm-leaf");
  const shade = proxies[0].material;
  assert.ok(shade.vertexShader.includes(palmSpan));
  assert.ok(shade.fragmentShader.includes(palmLeaflet));
  assert.match(shade.fragmentShader, /palmLeaflet\(sprig\.xy,sprig\.w\)/);
  for (const [index, m] of proxies.entries()) {
    assert.ok(m.geometry === source[index].geometry);
    assert.ok(m.instanceMatrix !== source[index].instanceMatrix);
    assert.equal(source[index].instanceMatrix.version, 0);
    assert.ok(!m.frustumCulled);
    assert.ok(m.material.uniforms.leaf.value === leaf);
    assert.equal(m.material.uniforms.needles.value, needles);
    m.addEventListener("dispose", () => removed++);
    m.geometry.addEventListener("dispose", () => released++);
  }
  pass.release();
  assert.equal(removed, 12);
  assert.equal(released, 0);
  const paint = source[0].material;
  const shader = { ...T.ShaderLib.lambert, uniforms: {} };
  paint.onBeforeCompile(shader);
  const { groveLeaf, groveBark, groveWind, gardenFocus } = shader.uniforms;
  assert.ok(
    groveLeaf.value === leaf && groveBark.value === bark && gardenFocus,
  );
  assert.equal(shader.uniforms.groveNeedles.value, needles);
  assert.equal(
    shader.fragmentShader.match(/texture2D\(groveNeedles,/g).length,
    1,
  );
  assert.match(shader.fragmentShader, /gardenFocus/);
  assert.match(shader.vertexShader, /groveWind/);
  assert.ok(shader.vertexShader.includes(palmSpan));
  assert.ok(shader.fragmentShader.includes(palmLeaflet));
  assert.match(shader.vertexShader, /float fern=twig.z==5.\?reed:0./);
  assert.match(shader.vertexShader, /vBlade=abs\(vTwig.y\)/);
  assert.match(shader.fragmentShader, /float pixel=fwidth\(rib\)/);
  assert.match(shader.fragmentShader, /palmLeaflet\(vTwig\.xy,vBlade\)/);
  assert.doesNotMatch(shader.fragmentShader, /vLocal|<lights_fragment_begin>/);
  assert.match(shader.fragmentShader, /textureLod\(groveLeaf,vTwig\.xy,level\)/);
  assert.equal(shader.fragmentShader.match(/texture\w*\(groveLeaf,/g).length, 1);
  assert.equal(shader.fragmentShader.match(/texture2D\(groveBark,/g).length, 1);
  assert.match(shader.fragmentShader, /smoothstep\([^)]+,bark\.a\)/);
  assert.doesNotMatch(shader.fragmentShader, /#define AIE_GRASS_FAN/);
  assert.match(shader.vertexShader, /vBlade=dot\(vNormal,/);
  assert.match(shader.vertexShader, /vNormal=normalMatrix\*radial/);
  assert.match(shader.fragmentShader, /normal\*=faceDirection/);
  // No tree can reach either of the archive's point lights, even
  // on the inner shore with its widest crown bent into the wind.
  for (const { trees } of woods)
    for (const { x, z, scale } of trees)
      assert.ok(Math.hypot(x, z) - 4.6 * scale > 12);
  const at = woods[0].trees[0];
  grove.advance(at, 0.1, false);
  const initial = groveWind.value;
  assert.ok(initial > 0);
  grove.advance(at, 0.1, true);
  assert.equal(groveWind.value, initial);
  grove.dispose();
  disposeScene(scene);
});
test("the twelve near trunks flare continuously into soil and support wind-pinned fern fans within the previous mesh budget", () => {
  const { forestTree } = lib("forest-art");
  let bytes = 0,
    triangles = 0;
  for (const { bridge } of woods)
    for (const variant of [0, 1, 2]) {
      const g = forestTree(bridge.site.id, variant, true);
      const { position, twig, normal, color } = g.attributes;
      triangles += g.index.count / 3;
      for (const a of [g.index, ...Object.values(g.attributes)])
        bytes += a.array.byteLength;
      const point = (a, i) => new T.Vector3().fromBufferAttribute(a, i);
      const collar = [],
        stems = new Map();
      for (let i = 0; i < position.count; i++) {
        const tag = twig.getZ(i);
        if ((tag === 1 || tag === 10) && position.getY(i) < 1.2) {
          if (twig.getX(i) === 0) collar.push([]);
          collar.at(-1).push(i);
        }
        if (tag === 5 && twig.getX(i) === 0) {
          assert.ok(
            position.getY(i) < 0 &&
              Math.hypot(position.getX(i), position.getZ(i)) < 0.35,
          );
          stems.set(i, 0);
        }
      }
      assert.equal(collar.length, 3);
      const radius = (i) => Math.hypot(position.getX(i), position.getZ(i));
      for (const row of collar) {
        const left = row[0],
          right = row.at(-1);
        assert.equal(twig.getX(right), 255);
        assert.equal(twig.getY(left), twig.getY(right));
        for (const attr of [position, normal, color])
          assert.deepEqual(point(attr, left), point(attr, right));
      }
      const [base, flare, shaft] = collar;
      const profile = flare.map(radius);
      assert.ok(Math.max(...profile) - Math.min(...profile) > 0.16);
      for (let i = 0; i < base.length; i++) {
        assert.ok(position.getY(base[i]) < -0.5 && position.getY(flare[i]) > 0);
        assert.ok(
          radius(base[i]) > radius(flare[i]) &&
            radius(flare[i]) > radius(shaft[i]),
        );
      }
      // A row may meet its neighbour only through shared, outward-facing
      // triangles. A detached spike could otherwise pass a bounds test.
      const faces = [];
      for (let j = 0; j < g.index.count; j += 3) {
        const face = Array.from(g.index.array.subarray(j, j + 3));
        for (const v of face) if (stems.has(v)) stems.set(v, stems.get(v) + 1);
        if (!face.some((i) => flare.includes(i))) continue;
        const [a, b, c] = face.map((i) => point(position, i));
        const n = T.Triangle.getNormal(a, b, c, new T.Vector3());
        assert.ok(n.x * a.x + n.z * a.z > 0);
        faces.push(face);
      }
      assert.equal(stems.size, 3);
      for (const connected of stems.values()) assert.equal(connected, 3);
      for (const row of [base, shaft]) {
        for (let j = 1; j < row.length; j++) {
          const quad = new Set([row[j - 1], row[j], flare[j - 1], flare[j]]);
          assert.equal(
            faces.filter((face) => face.every((i) => quad.has(i))).length,
            2,
          );
        }
      }
      g.dispose();
    }
  assert.ok(bytes <= 161808 && triangles <= 4248);
});

test("all 312 trunk rims and fern anchors enter the hillside, including between root ridges", () => {
  const { forestTree } = lib("forest-art");
  const { terrainHeight } = lib("terrain");
  let count = 0;
  for (const { bridge, trees } of woods) {
    for (const v of [0, 1, 2]) {
      const geo = forestTree(bridge.site.id, v, true);
      const { position, twig } = geo.attributes;
      const rim = [], anchors = [], crest = [];
      for (let i = 0; i < position.count; i++) {
        const tag = twig.getZ(i);
        if ((tag === 1 || tag === 10) && position.getY(i) < -0.5) rim.push(i);
        if (tag !== 5) continue;
        if (!twig.getX(i)) anchors.push(i);
        if (twig.getX(i) > 127 && twig.getX(i) < 255) crest.push(i);
      }
      assert.ok(rim.length >= 7);
      assert.equal(anchors.length, 3);
      assert.equal(crest.length, 18);
      for (const { x, z, angle, scale, variant } of trees) {
        if (variant !== v) continue;
        count++;
        const pose = new T.Matrix4().makeRotationY(angle);
        pose.scale(new T.Vector3(scale, scale, scale));
        pose.setPosition(x, terrainHeight(x, z), z);
        const point = (i) =>
          new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(pose);
        const clearance = (p) => p.y - terrainHeight(p.x, p.z);
        // The terrain is piecewise linear. A hillside crease can expose
        // the middle of an edge even when both corners are underground.
        const sample = new T.Vector3();
        for (let k = 1; k < rim.length; k++) {
          const a = point(rim[k - 1]), b = point(rim[k]);
          for (let n = 0; n <= 16; n++)
            assert.ok(clearance(sample.lerpVectors(a, b, n / 16)) < -0.04);
        }
        for (const i of anchors) assert.ok(clearance(point(i)) < -0.04);
        // Let low leaves meet the uphill bank. Most still clear the soil.
        assert.ok(crest.filter((i) => clearance(point(i)) > 0.06).length >= 12);
      }
      geo.dispose();
    }
  }
  assert.equal(count, 312);
});

test("the walking ferns use nine continuous, two-shouldered fronds per tree with a pinned midrib", () => {
  const { forestTree } = lib("forest-art");
  let area = 0;
  for (const { bridge } of woods) {
    for (const v of [0, 1, 2]) {
      const g = forestTree(bridge.site.id, v, true);
      const { position, twig } = g.attributes;
      const tip = new Set(), first = new Set(), bends = [];
      const point = (i) => new T.Vector3().fromBufferAttribute(position, i);
      const uv = (i) => new T.Vector2(twig.getX(i), twig.getY(i) - 128);
      const indices = g.index.array;
      let faces = 0;
      for (let i = 0; i < indices.length; i += 3) {
        if (twig.getZ(indices[i]) !== 5) continue;
        const ids = Array.from(indices.subarray(i, i + 3));
        const face = new T.Triangle(...ids.map(point));
        assert.ok(face.getNormal(new T.Vector3()).y > 0.15);
        area += face.getArea();
        const [a, b, c] = ids.map(uv);
        assert.ok(Math.abs(b.sub(a).cross(c.sub(a))) > 12000);
        for (const j of ids) {
          const { x, y } = uv(j);
          if (x === 0 || x === 255) {
            assert.equal(y, 0);
            (x ? tip : first).add(j);
            if (x) {
              const shoulders = ids.filter((k) => k !== j);
              const crest = (point(shoulders[0]).y + point(shoulders[1]).y) / 2;
              bends.push(1 - point(j).y / crest);
            }
          }
        }
        faces++;
      }
      // Three younger fronds stand tall while the six older ones curl
      // towards the ground by different amounts, even within one tree.
      const outer = bends.filter((b) => b > 0.55);
      assert.equal(outer.length, 6);
      assert.ok(Math.max(...outer) - Math.min(...outer) > 0.08);
      assert.equal(bends.filter((b) => b > 0 && b < 0.52).length, 3);
      assert.equal(first.size, 3);
      assert.equal(tip.size, 9);
      assert.equal(faces, 36);
      g.dispose();
    }
  }
  // The former upright sprays plus spikes occupied 86.37 square metres.
  assert.ok(area > 54 && area < 76);
});

test("walk, aerial and distant tree resolutions fit their walking cull even in a gust, with per-face wood and leaf tags", () => {
  const { forestTree } = lib("forest-art");
  const p = new T.Vector3(),
    centre = new T.Vector3(0, 5.1, 0);
  let bytes = 0;
  for (const { bridge } of woods) {
    for (const v of [0, 1, 2]) {
      for (const close of [true, false, "aerial"]) {
        const g = forestTree(bridge.site.id, v, close);
        const { lower, upper, radius, height, tip } = lib(
          "forest-art",
        ).treeProfile(bridge.site.id, v);
        const { twig, normal, position } = g.attributes;
        assert.equal(twig.count, position.count);
        assert.equal(normal.count, position.count);
        assert.ok(normal.normalized && normal.array instanceof Int16Array);
        if (!close)
          for (const a of [...Object.values(g.attributes), g.index])
            bytes += a.array.byteLength;
        assert.ok(g.index.count / 3 < 450);
        const tags = new Set();
        for (let j = 0; j < g.index.count; j += 3) {
          const kind = twig.getZ(g.index.getX(j));
          tags.add(kind);
          for (let k = j; k < j + 3; k++)
            assert.equal(twig.getZ(g.index.getX(k)), kind);
        }
        const { id } = bridge.site;
        const core = id === "sky" ? 8 : id === "plaza" && v === 2 ? 6 : 2;
        const spray = id === "lab" && v !== 2 ? 4 : core + 1;
        const palm = id === "lab" && v !== 2;
        assert.ok(tags.has(spray) && tags.has(palm ? 10 : 1));
        if (!close && !palm) assert.ok(tags.has(core));
        for (let i = 0; i < position.count; i++) {
          p.fromBufferAttribute(position, i);
          // Conservative allowance for the strongest breeze on the smallest tree.
          const swing = 0.14 / 0.8;
          // Allow independent extremes of the stem and leaf oscillators,
          // even when the breeze points across the narrowest silhouette.
          const dy = 0.04,
            r = Math.hypot(p.x, p.z) + 0.17;
          assert.ok(p.y - dy >= -0.65 && p.y + dy <= height);
          assert.ok(r <= radius);
          assert.ok(
            r <= 1.9 + ((radius - 1.9) * (p.y - dy + 0.65)) / (lower + 0.65),
          );
          assert.ok(
            r <=
              tip + ((radius - tip) * (height - p.y - dy)) / (height - upper),
          );
          assert.ok(
            p.distanceTo(centre) + swing < 6.95,
            bridge.site.id + " variant " + v,
          );
          assert.ok(
            Math.hypot(p.x, p.z) + swing < 4.6 && p.y >= -0.64 && p.y < 11.95,
          );
        }
        g.dispose();
      }
    }
  }
  assert.ok(bytes <= 18798);
});

test("palm stems keep their lean between walking, distant and flight meshes", () => {
  const { forestTree } = lib("forest-art");
  function axis(g) {
    const { position, twig } = g.attributes;
    const rings = [];
    for (let i = 0; i < twig.count; i++) {
      // Count the duplicated bark seam only once.
      if (twig.getZ(i) !== 10 || twig.getX(i) === 255) continue;
      if (twig.getX(i) === 0) rings.push([]);
      rings.at(-1).push(new T.Vector3().fromBufferAttribute(position, i));
    }
    const centres = rings.map((ring) =>
      ring.reduce((sum, p) => sum.add(p), new T.Vector3()).divideScalar(ring.length),
    );
    g.dispose();
    return (y) => {
      const end = centres.findIndex((p) => p.y >= y);
      assert.ok(end > 0);
      const a = centres[end - 1], b = centres[end];
      return a.clone().lerp(b, (y - a.y) / (b.y - a.y));
    };
  }
  for (const variant of [0, 1]) {
    const axes = [true, false, "aerial"].map((detail) =>
      axis(forestTree("lab", variant, detail)),
    );
    for (let i = 0; i <= 76; i++) {
      const centres = axes.map((at) => at(i / 10));
      for (const a of centres)
        for (const b of centres)
          assert.ok(a.distanceTo(b) < 0.1, "stem jumped at height " + i / 10);
    }
  }
});

test("all three palm fruits attach to the trunk below the moving fans", () => {
  const { forestTree } = lib("forest-art");
  for (const v of [0, 1]) {
    const g = forestTree("lab", v, true);
    const { position, twig } = g.attributes;
    const point = (i) => new T.Vector3().fromBufferAttribute(position, i);
    let root;
    for (let i = 0; i < twig.count; i++)
      if (twig.getZ(i) === 4 && twig.getX(i) === 0) root = point(i);
    assert.ok(root);
    const attachments = new Set();
    for (const i of g.index.array) {
      if (twig.getZ(i) !== 0) continue;
      const p = point(i);
      // The 0.185 m collar has six sides. Leave room for its lean.
      if (p.y > root.y - 0.1 && p.y < root.y &&
          Math.hypot(p.x - root.x, p.z - root.z) < 0.14)
        attachments.add(i);
    }
    assert.equal(attachments.size, 3);
    g.dispose();
  }
});

test("both palm fans keep all fifteen anchors and tips across views, with continuous signed wing UVs", () => {
  const { forestTree } = lib("forest-art");
  const area = new Map([[false, 0], [true, 0], ["aerial", 0]]);
  for (const variant of [0, 1]) {
    let reference;
    for (const detail of [false, true, "aerial"]) {
      const g = forestTree("lab", variant, detail);
      const { position, twig } = g.attributes;
      const tip = [];
      const base = [];
      const point = (i) => new T.Vector3().fromBufferAttribute(position, i);
      const sails = new Set();
      for (let i = 0; i < twig.count; i++) {
        const kind = twig.getZ(i);
        if (kind !== 4) continue;
        const u = twig.getX(i),
          side = twig.getY(i) - 128;
        if (u === 0) base.push(i);
        if (u === 255) tip.push(point(i).toArray());
        if (u === 0 || u === 255) assert.equal(side, 0);
        if (side !== 0) {
          const x = u / 255;
          assert.ok(Math.abs(Math.abs(side) - 127 * 4 * x * (1 - x)) < 1.5);
        }
      }
      assert.equal(base.length, 1);
      assert.equal(tip.length, 15);
      assert.equal(tip.filter(([, y]) => y > 8).length, 6);
      // A pair of flat rings made the crown read like a folded umbrella.
      for (const upper of [true, false]) {
        const heights = tip.map((p) => p[1]).filter((y) => (y > 8) === upper);
        assert.ok(Math.max(...heights) - Math.min(...heights) > 1.5);
      }
      const anchor = point(base[0]).toArray();
      if (!reference) reference = [anchor, ...tip];
      else assert.deepEqual([anchor, ...tip], reference);

      // The two half-blades share edges. Every face must span an area
      // both in metres and in the packed cutout used in the solar pass.
      for (let j = 0; j < g.index.count; j += 3) {
        const [a, b, c] = g.index.array.subarray(j, j + 3);
        if (twig.getZ(a) !== 4) continue;
        for (const i of [a, b, c]) sails.add(i);
        const u = (i) => twig.getX(i) - twig.getX(a);
        const v = (i) => twig.getY(i) - twig.getY(a);
        assert.ok(Math.abs(u(b) * v(c) - u(c) * v(b)) > 500);
        const face = new T.Triangle(point(a), point(b), point(c)).getArea();
        assert.ok(face > 0.005);
        area.set(detail, area.get(detail) + face);
      }
      assert.ok(sails.has(base[0]));
      const bytes = [g.index, ...Object.values(g.attributes)].reduce(
        (n, a) => n + a.array.byteLength,
        0,
      );
      assert.ok(g.index.array instanceof Uint8Array);
      const [faces, limit] = detail === true ? [264, 6912]
        : detail ? [84, 2556] : [42, 1446];
      assert.ok(bytes <= limit && g.index.count <= 3 * faces);
      g.dispose();
    }
  }
  // Potential cutout work for both prototypes, before instance scaling.
  assert.ok(area.get(false) < 67);
  assert.ok(area.get("aerial") < 80);
  assert.ok(area.get(true) < 88);
});

test("distant stems and forks keep bark coordinates above and below the crown", () => {
  const { forestTree } = lib("forest-art");
  for (const { bridge: { site: { id } } } of woods) {
    for (let v = 0; v < 3; v++) {
      const g = forestTree(id, v, false);
      const { twig } = g.attributes;
      const stem = id === "lab" && v !== 2 ? 10 : 1;
      const levels = new Set();
      for (let i = 0; i < twig.count; i++) {
        const tag = twig.getZ(i);
        assert.notEqual(tag, 0, id + " has an unpainted branch");
        if (tag === stem) levels.add(twig.getY(i));
      }
      assert.ok(levels.has(0) && levels.size >= 2);
      g.dispose();
    }
  }
});

test("spruce and cypress have overlapping boughs above a short distant trunk", () => {
  const { forestTree } = lib("forest-art");
  for (const [id, v] of [
    ["sky", 0],
    ["sky", 1],
    ["sky", 2],
    ["plaza", 2],
  ]) {
    const g = forestTree(id, v, false);
    const { position, twig } = g.attributes;
    const tiers = [];
    let stem = -Infinity;
    for (let i = 0; i < twig.count; i++) {
      const kind = twig.getZ(i);
      if (kind === 1) stem = Math.max(stem, position.getY(i));
      if (kind !== (id === "sky" ? 8 : 6)) continue;
      const tier = Math.floor(tiers.length / 4);
      const radial = Math.hypot(position.getX(i), position.getZ(i));
      tiers.push({
        tier,
        radial,
        y: position.getY(i),
        upper: twig.getY(i) > 128,
      });
    }
    assert.equal(tiers.length, 20);
    let roof = -Infinity;
    for (let k = 0; k < 5; k++) {
      const layer = tiers.filter((t) => t.tier === k);
      const low = layer.filter((t) => !t.upper);
      const high = layer.filter((t) => t.upper);
      const bottom = Math.max(...low.map((t) => t.y));
      if (k === 0) assert.ok(bottom < stem);
      else assert.ok(bottom < roof);
      roof = Math.min(...high.map((t) => t.y));
      assert.ok(
        Math.max(...high.map((t) => t.radial)) <
          Math.min(...low.map((t) => t.radial)),
      );
      if (k === 0) assert.ok(stem < roof);
    }
    g.dispose();
  }
});

test("the 104 distant evergreens reduce cutout area with two intact sprays per tier", () => {
  const { forestTree } = lib("forest-art");
  const triangle = new T.Triangle();
  let area = 0;
  let count = 0;
  for (const { bridge, trees } of woods) {
    const { id } = bridge.site;
    const variants = id === "sky" ? [0, 1, 2] : id === "plaza" ? [2] : [];
    for (const variant of variants) {
      const g = forestTree(id, variant, false);
      const { position, twig } = g.attributes;
      const instances = trees.filter((tree) => tree.variant === variant).length;
      count += instances;
      let shoots = 0;
      for (let t = 0; t < g.index.count; t += 3) {
        if (twig.getZ(g.index.getX(t)) < 6) continue;
        const { a, b, c } = triangle;
        a.fromBufferAttribute(position, g.index.getX(t));
        b.fromBufferAttribute(position, g.index.getX(t + 1));
        c.fromBufferAttribute(position, g.index.getX(t + 2));
        const face = triangle.getArea();
        assert.ok(face > 0.5);
        area += face * instances;
        shoots++;
      }
      assert.equal(shoots, 5 * 2 * 2);
      g.dispose();
    }
  }
  assert.equal(count, 104);
  // Unscaled triangle area, a proxy for potential overdraw. The folded
  // tiers covered 8,785 square metres at the same prototype scale.
  assert.ok(area < 8350);
});

test("156 distant broadleaf crowns keep their branch tips, shade the hanging leaves and limit cutout area", () => {
  const { forestTree } = lib("forest-art");
  let area = 0,
    count = 0;
  for (const { bridge, trees } of woods) {
    const id = bridge.site.id;
    for (const v of [0, 1, 2]) {
      const palm = id === "lab" && v !== 2;
      const conifer = id === "sky" || (id === "plaza" && v === 2);
      if (palm || conifer) continue;
      const copies = trees.filter((t) => t.variant === v).length;
      count += copies;
      const far = forestTree(id, v, false);
      const { position, twig, color } = far.attributes;
      const point = (i) => new T.Vector3().fromBufferAttribute(position, i);
      const tips = [];
      let droops = 0;
      for (let i = 0; i < twig.count; i++) {
        const kind = twig.getZ(i);
        if (kind === 1 && position.getY(i) > 6) {
          const tip = point(i);
          if (Math.hypot(tip.x, tip.z) > 1) tips.push(tip);
        }
        if (kind !== 3) continue;
        // Free ends have high V regardless of which way the spray hangs.
        const root = point(i).lerp(point(i + 1), 0.5);
        const end = point(i + 2).lerp(point(i + 3), 0.5);
        assert.ok(twig.getY(i) < 26 && twig.getY(i + 2) > 229);
        if (end.y < root.y) {
          droops++;
          assert.ok(color.getY(i) > color.getY(i + 2));
          assert.ok(
            point(i).distanceTo(point(i + 1)) >
              point(i + 2).distanceTo(point(i + 3)),
          );
        }
        i += 3;
      }
      assert.equal(droops, 4);
      assert.equal(tips.length, 2);
      for (const detail of [true, "aerial"]) {
        const near = forestTree(id, v, detail);
        const p = near.attributes.position,
          tags = near.attributes.twig,
          sample = new T.Vector3();
        for (const tip of tips) {
          // The detailed bough ends in a ring of radius 0.035 or 0.04.
          let distance = Infinity;
          for (let i = 0; i < p.count; i++) {
            if (tags.getZ(i) !== 1) continue;
            sample.fromBufferAttribute(p, i);
            distance = Math.min(distance, tip.distanceTo(sample));
          }
          assert.ok(distance < 0.041);
        }
        near.dispose();
      }
      for (let j = 0; j < far.index.count; j += 3) {
        const [a, b, c] = [0, 1, 2].map((i) => far.index.getX(j + i));
        if (twig.getZ(a) === 1) continue;
        area += copies * new T.Triangle(point(a), point(b), point(c)).getArea();
      }
      far.dispose();
    }
  }
  assert.equal(count, 156);
  // Unscaled leaf area was 15,593 m². Bound overdraw as well as triangles.
  assert.ok(area > 14500 && area < 15400);
});

test("walking silhouettes map every core triangle into the foliage atlas within the distant forest budget", () => {
  const { forestTree } = lib("forest-art");
  let triangles = 0,
    bytes = 0;
  for (const { bridge, trees } of woods) {
    const id = bridge.site.id;
    for (const v of [0, 1, 2]) {
      const palm = id === "lab" && v !== 2;
      const conifer = id === "sky" || (id === "plaza" && v === 2);
      const coreTag = id === "sky" ? 8 : conifer ? 6 : 2;
      const g = forestTree(id, v, false);
      const { position, twig } = g.attributes;
      const index = g.index;
      assert.ok(Math.max(...index.array) < Math.min(255, position.count));
      const u = [],
        vCoord = [];
      let core = 0,
        edges = 0;
      for (let j = 0; j < index.count; j += 3) {
        const kind = twig.getZ(index.getX(j));
        if (kind === coreTag || (palm && kind === 4)) {
          // A zero-area UV triangle reads a stripe or a single transparent
          // corner on the entire branch, including in the sun pass.
          const a = index.getX(j),
            b = index.getX(j + 1),
            c = index.getX(j + 2);
          const ux = twig.getX(b) - twig.getX(a),
            uy = twig.getY(b) - twig.getY(a);
          const vx = twig.getX(c) - twig.getX(a),
            vy = twig.getY(c) - twig.getY(a);
          assert.ok(Math.abs(ux * vy - uy * vx) > 8000, id + " canopy UVs");
          core++;
        }
        if (kind !== (palm ? 4 : coreTag + 1)) continue;
        edges++;
        for (let k = j; k < j + 3; k++) {
          u.push(twig.getX(index.getX(k)));
          vCoord.push(twig.getY(index.getX(k)));
        }
      }
      if (palm) assert.equal(edges, 30);
      assert.ok(core > 0 && edges >= (conifer ? 10 : 16));
      // Both wind weight and cutout UVs have to span the blade or spray.
      for (const axis of [u, vCoord])
        assert.ok(Math.min(...axis) < 26 && Math.max(...axis) > 229);
      triangles +=
        (index.count / 3) * trees.filter((t) => t.variant === v).length;
      for (const attr of [...Object.values(g.attributes), index])
        bytes += attr.array.byteLength;
      g.dispose();
    }
  }
  assert.ok(triangles > 0 && triangles <= 10348);
  assert.ok(bytes <= 15882);
});

test("a trunk covers the camera arm as one object, never trees across the path or beyond the walker", () => {
  // Same 256 x 256 boom, scale and quadrant sweep as the old vertex pass.
  const { blocksTraveller } = lib("forest");
  const eye = new T.Vector3();
  const aim = new T.Vector3();
  for (let row = 0; row < 256; row++) {
    aim.set(row % 2 ? 6 : -6, 1.3, row & 2 ? 3 : -3);
    const scale = .8 + .76 * row / 256;
    for (let i = 1; i <= 256; i++) {
      const t = .11 + .8 * i / 256;
      const x = -t * aim.x, y = -t * aim.y - 1.8, z = -t * aim.z;
      assert.ok(blocksTraveller(eye, aim, { x, y, z, scale }, false));
      assert.ok(!blocksTraveller(eye, aim, { x, y, z: z - 1.4, scale }, true));
      assert.ok(!blocksTraveller(eye, aim, { x, y: y - 14, z, scale }, true));
      assert.ok(!blocksTraveller(eye, aim, {
        x: -1.3 * aim.x, y: -1.3 * aim.y, z: -1.3 * aim.z, scale,
      }, true));
    }
  }
});

test("the mill acacia clears on a stationary shoulder shot and returns cleanly after a turn", () => {
  const idle = slots(), scene = new T.Scene();
  const grove = lib("forest").forest(scene, () => {}, idle.defer, {
    leaf: new T.Texture(), needles: new T.Texture(), bark: new T.Texture(),
  });
  const lab = woods.find((w) => w.bridge.site.id === "lab");
  const tree = lab.trees.find((p) => dist(p, { x: 43.15, z: 44.272 }) < .01);
  const at = new T.Vector3(39.9471, 4.51895, 45.2886);
  const camera = new T.PerspectiveCamera(53, 16 / 9, .1, 180);
  function aim(yaw) {
    camera.position.set(
      at.x + 6.875 * Math.sin(yaw), 5.53692, at.z + 6.875 * Math.cos(yaw),
    );
    camera.lookAt(at);
    camera.updateMatrixWorld();
  }
  function coverage() {
    for (const m of scene.children) {
      if (!m.visible || !m.isInstancedMesh) continue;
      for (let i = 0; i < m.count; i++) {
        if (m.instanceMatrix.array[16 * i + 12] !== Math.fround(tree.x)) continue;
        return m.geometry.getAttribute("trunkFade")?.getX(i) ?? 0;
      }
    }
    return 1; // A fully screened tree no longer submits any triangles.
  }
  function step(reduce = false) {
    grove.advance(at, 1 / 60, reduce);
    grove.view(camera, at);
    return coverage();
  }
  aim(2.23);
  assert.equal(step(), 0);
  aim(2.114);
  let value = step();
  assert.ok(value > 0 && value < 1, "start fading without a pop");
  grove.view(camera, at);
  assert.equal(coverage(), value, "a second pass consumes no extra time");
  idle.flush(); // swap from the distant mesh during the fade
  const previous = value;
  value = step();
  assert.ok(value > previous && value < 1, "continue on the near mesh");
  const revision = grove.revision;
  for (let i = 0; i < 12; i++) {
    const next = step();
    assert.ok(next >= value);
    value = next;
  }
  assert.equal(value, 1);
  assert.equal(grove.revision, revision, "no stationary frustum recheck");
  const shadow = new T.ShaderMaterial();
  const casters = grove.cast(shadow);
  assert.ok(casters.some((m) => m.instanceMatrix.array.some(
    (v, i) => i % 16 === 12 && v === Math.fround(tree.x),
  )));
  for (const m of casters) m.dispose();
  shadow.dispose();

  // Within the 8 cm release band a small correction must not flicker.
  aim(2.16);
  assert.equal(step(), 1);
  aim(2.23);
  value = step();
  assert.ok(value > 0 && value < 1);
  for (let i = 0; i < 12; i++) {
    const next = step();
    assert.ok(next <= value);
    value = next;
  }
  assert.equal(value, 0);
  // Once visible again, a small correction into that band stays solid.
  aim(2.16);
  assert.equal(step(), 0);
  const fades = scene.children
    .filter((m) => m.isInstancedMesh)
    .map((m) => m.geometry.getAttribute("trunkFade"));
  assert.equal(fades.reduce((n, a) => n + a.array.byteLength, 0), 312 + 78);
  const versions = fades.map((a) => a.version);
  for (let i = 0; i < 15; i++) step();
  assert.deepEqual(fades.map((a) => a.version), versions);
  // Turning back before the trunk disappears reverses the same fade.
  aim(2.114);
  step();
  const partial = step();
  aim(2.23);
  value = step();
  assert.ok(value > 0 && value < partial);
  camera.aspect = 390 / 844;
  camera.updateProjectionMatrix();
  aim(2.114);
  assert.equal(step(true), 1);
  aim(2.23);
  assert.equal(step(true), 0);
  grove.dispose();
  disposeScene(scene);
});

test("island culling matches testing all 312 crowns on fast turns and distant views", () => {
  const { terrainHeight } = lib("terrain");
  const { deckY } = lib("deck-bounds");
  const scene = new T.Scene(),
    forest = lib("forest").forest(scene, () => {});
  // Independent reference in world coordinates. Keep the original
  // box as an upper bound on submissions even for very steep lenses.
  const trees = woods.flatMap(({ bridge, trees }) =>
    trees.map(({ x, z, scale, variant }) => {
      assert.ok(scale >= 0.8);
      const { lower, upper, radius, height, tip } = lib(
        "forest-art",
      ).treeProfile(bridge.site.id, variant);
      const base = deckY + terrainHeight(x, z);
      return {
        rings: [
          [-0.65, 1.9],
          [lower, radius],
          [upper, radius],
          [height, tip],
        ].map(([y, r]) => ({
          center: new T.Vector3(x, base + y * scale, z),
          radius: r * scale,
        })),
        x: Math.fround(x),
        box: new T.Box3().setFromCenterAndSize(
          new T.Vector3(x, deckY + terrainHeight(x, z) + 5.725 * scale, z),
          new T.Vector3(9.2, 12.75, 9.2).multiplyScalar(scale),
        ),
        bounds: new T.Sphere(
          new T.Vector3(x, deckY + terrainHeight(x, z) + 5.1 * scale, z),
          6.95 * scale,
        ),
      };
    }),
  );
  const at = new T.Vector3();
  let previous = 0,
    submitted = 0;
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
        const expected = [];
        for (const t of trees) {
          if (!lens.intersectsSphere(t.bounds)) continue;
          const old = lens.intersectsBox(t.box);
          if (old) previous++;
          if (
            lens.planes.every((plane) =>
              t.rings.some(
                (ring) =>
                  plane.distanceToPoint(ring.center) >=
                  -ring.radius * Math.hypot(plane.normal.x, plane.normal.z),
              ),
            )
          ) {
            assert.ok(old);
            expected.push(t.x);
            submitted++;
          }
        }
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
  assert.ok(
    submitted < 0.94 * previous,
    "trees sent to GPU " + submitted + " / " + previous,
  );
  forest.dispose();
  disposeScene(scene);
});

test("slow pans update only changed tree slots and skipped uploads survive fast turns", () => {
  const scene = new T.Scene(),
    idle = slots();
  const grove = lib("forest").forest(scene, () => {}, idle.defer);
  const { x, z } = woods[0].trees[7];
  const at = new T.Vector3(x, 1, z);
  grove.advance(at, 0, true);
  idle.flush();
  // Mirror only the ranges that would reach a buffer already on the GPU.
  const batches = scene.children
    .filter((m) => m.isInstancedMesh)
    .map((mesh) => ({
      mesh,
      attr: mesh.instanceMatrix,
      copy: mesh.instanceMatrix.array.slice(),
      version: 0,
    }));
  assert.equal(batches.length, 15);
  let copied = 0,
    full = 0,
    updates = 0;
  for (const aspect of [16 / 9, 390 / 844]) {
    const camera = new T.PerspectiveCamera(53, aspect, 0.1, 200);
    for (let i = 0; i < 450; i++) {
      const pan = i < 360;
      const yaw = ((i * Math.PI) / 180) * (pan ? 1 : 137);
      camera.position.set(x + 7 * Math.sin(yaw), 2.3, z + 7 * Math.cos(yaw));
      camera.lookAt(at);
      camera.updateMatrixWorld();
      grove.view(camera, at);
      if (!pan && i % 3 !== 2) continue;
      for (const batch of batches) {
        const { mesh, attr, copy } = batch;
        if (!mesh.visible) continue;
        if (attr.version !== batch.version) {
          assert.equal(attr.updateRanges.length, 1);
          const [{ start, count }] = attr.updateRanges;
          assert.equal((start | count) % 16, 0);
          copy.set(attr.array.subarray(start, start + count), start);
          if (pan) {
            copied += count;
            full += attr.array.length;
            updates++;
          }
          attr.clearUpdateRanges();
          batch.version = attr.version;
        }
        const end = mesh.count * 16;
        assert.deepEqual(copy.subarray(0, end), attr.array.subarray(0, end));
      }
    }
  }
  assert.ok(
    updates > 100 && copied < full * 0.15,
    "tree matrix fraction " + copied / full,
  );
  grove.dispose();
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
  assert.equal(count, 4); // Only the island spheres, no per-tree box or sphere.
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
  assert.equal(turned, 4);
  at.x += 1;
  forest.view(camera, at);
  assert.equal(check.mock.callCount(), count * 2 + turned * 2);
  forest.advance(woods[0].bridge.site, 0, true);
  forest.view(camera, at);
  assert.equal(check.mock.callCount(), count * 2 + turned * 2 + 3);
  forest.dispose();
  disposeScene(scene);
});
