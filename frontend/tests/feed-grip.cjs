const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  poseAt,
  duration,
  inspectionTime,
  inspectionStops,
  extractionLabel,
} = require("./.compiled/extraction.js");
const { feedGrip } = require("./.compiled/feed-grip.js");
const { bookLocks } = require("./.compiled/book-locks.js");
const { indexDrive } = require("./.compiled/index-drive.js");
const { ArchiveView } = require("./.compiled/archive-view.js");
const { suspension } = require("./.compiled/suspension.js");

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " != " + b);

test("the paired shutters round the guides without touching the book or shifting the other three gates", () => {
  const { tambour } = require("./.compiled/tambour.js");
  const rack = new T.Group();
  const gate = tambour(rack);
  const [bands, lips, rollers] = rack.children;
  assert.equal(rack.children.length, 3);
  const records = [bands, lips, rollers].map((m) => {
    assert.ok(m.isInstancedMesh);
    m.geometry.computeBoundingBox();
    return { m, active: m.count / 4, closed: m.instanceMatrix.array.slice() };
  });
  const matrix = new T.Matrix4();
  const position = new T.Vector3();
  const at = (m, i) => {
    m.getMatrixAt(i, matrix);
    return position.setFromMatrixPosition(matrix).clone();
  };
  const yaw = new T.Vector3(0, 1, 0);
  for (const { m, active } of records) {
    for (let j = 0; j < active; j++) {
      const front = at(m, j);
      for (let k = 1; k < 4; k++) {
        const expected = front.clone().applyAxisAngle(yaw, (k * Math.PI) / 2);
        close(expected.distanceTo(at(m, k * active + j)), 0);
      }
    }
  }
  const edges = new T.Box3();
  const projected = new T.Vector3();
  const frames = [];
  for (let ms = 760; ms <= 1150; ms += 2) {
    const p = poseAt(ms);
    gate.set(p.shutter);
    close(gate.rollers[0].rotation.y, -gate.rollers[2].rotation.y);
    close(
      gate.rollers[2].rotation.y * 0.06,
      p.shutter * (0.244 + (0.069 * Math.PI) / 2),
    );
    for (const { m, active, closed } of records) {
      for (let i = 0; i < active; i++) {
        m.getMatrixAt(i, matrix);
        close(matrix.determinant(), 1);
        if (m === rollers) continue;
        edges.copy(m.geometry.boundingBox).applyMatrix4(matrix);
        assert.ok(edges.min.x > -0.336 && edges.max.x < 0.336);
        if (p.card + 0.59 >= edges.min.z)
          assert.ok(edges.max.x < -0.273 || edges.min.x > 0.273);
      }
      assert.deepEqual(
        m.instanceMatrix.array.subarray(active * 16),
        closed.subarray(active * 16),
      );
      if (ms > 760)
        assert.equal(m.instanceMatrix.updateRanges[0].count, active * 16);
    }
    for (let side = 0; side < 2; side++) {
      projected.copy(at(lips, side));
      for (let i = 0; i < 8; i++) {
        const next = at(bands, side * 8 + i);
        const gap = projected.distanceTo(next);
        assert.ok(gap > 0.0374 && gap < 0.03801);
        projected.copy(next);
      }
    }
    frames.push(records.map(({ m }) => m.instanceMatrix.array.slice()));
  }
  const version = bands.instanceMatrix.version;
  gate.set(1);
  assert.equal(version, bands.instanceMatrix.version);
  for (let ms = 1150; ms >= 760; ms -= 2) {
    gate.set(poseAt(ms).shutter);
    const pose = frames.pop();
    records.forEach(({ m }, i) =>
      assert.deepEqual(m.instanceMatrix.array, pose[i]),
    );
  }
});

test("both bronze inserts meet the real book hinge before hauling and let go before indexing", () => {
  const tray = new T.Group();
  const { root, forks, set } = feedGrip(tray);
  const card = new T.Group();
  tray.add(card);
  card.rotation.y = -Math.PI / 2;
  const locks = bookLocks(card);
  locks.set(0, 0);
  const pin = locks.wings[1].hinge;
  const batches = [];
  let cost = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    batches.push(o);
    cost +=
      ((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) *
      (o.count ?? 1);
  });
  const links = batches.find((o) => o.isInstancedMesh);
  assert.equal(links.count, 4);
  assert.ok(batches.length <= 5 && cost <= 3600);
  function sample(ms) {
    const p = poseAt(ms);
    tray.position.z = p.tray;
    card.position.z = p.card - p.tray;
    set(p);
    tray.updateMatrixWorld(true);
    const center = pin.localToWorld(new T.Vector3(0, -0.512, 0));
    if (p.haul > 0 && p.haul < 1) assert.equal(p.grip, 1);
    if (p.pivot) assert.equal(p.grip, 0);
    if (p.covers) assert.equal(p.stow, 1);
    for (const { side, jaw, upper, lower } of forks) {
      const a = new T.Vector3(0, 0, 0.43).applyMatrix4(upper.matrix);
      const b = new T.Vector3(0, 0, 0.43).applyMatrix4(lower.matrix);
      close(a.x, b.x);
      close(a.z, b.z);
      close(a.distanceTo(upper.position), 0.43);
      close(b.distanceTo(lower.position), 0.43);
      close(jaw.position.x, lower.position.x);
      close(jaw.position.z, lower.position.z);
      if (p.grip === 1) {
        // Cast into the actual knuckle from the jaw side. Its surface
        // must coincide with one of the cast pad's vertices.
        const ray = new T.Raycaster(
          center.clone().add(new T.Vector3(side * 0.22, 0, 0)),
          new T.Vector3(-side, 0, 0),
        );
        const hit = ray.intersectObject(pin, true)[0];
        assert.ok(hit);
        const shoe = jaw.children[0];
        const attr = shoe.geometry.attributes.position;
        let gap = Infinity;
        const v = new T.Vector3();
        for (let i = 0; i < attr.count; i++) {
          v.fromBufferAttribute(attr, i).applyMatrix4(shoe.matrixWorld);
          if (Math.abs(v.y - center.y) > 0.052) continue;
          gap = Math.min(gap, Math.hypot(v.x - hit.point.x, v.z - hit.point.z));
        }
        close(gap, 0);
      }
    }
    return [
      ...links.instanceMatrix.array,
      root.position.z,
      ...forks.flatMap((f) => f.jaw.matrixWorld.toArray()),
    ];
  }
  const frames = Array.from({ length: 301 }, (_, i) => sample(i * 10));
  for (let i = 300; i >= 0; i--) assert.deepEqual(sample(i * 10), frames[i]);
  sample(1170);
  const before = links.instanceMatrix.version;
  sample(1170);
  assert.equal(links.instanceMatrix.version, before);
  sample(2070);
  links.computeBoundingBox();
  const bounds = new T.Box3().setFromObject(root, true);
  assert.ok(
    bounds.max.z < tray.position.z - 0.26,
    "the folded assembly clears the cover sweep",
  );
  assert.ok(bounds.min.z > 4.64, "the rear stops stay outside the rack");
});

test("both jaws and the two index wheels are in shot through the handoff from either entrance", () => {
  const tray = new T.Group();
  const grip = feedGrip(tray),
    drive = indexDrive(tray);
  for (const aspect of [320 / 844, 390 / 844, 1, 844 / 390, 16 / 9])
    for (const direct of [true, false]) {
      const lens = new ArchiveView();
      const c = new T.PerspectiveCamera(39, aspect, 0.1, 200);
      function visible(part, ms) {
        const point = part.getWorldPosition(new T.Vector3());
        const p = point.clone().project(c);
        assert.ok(
          Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.94 && Math.abs(p.z) < 1,
        );
        const ray = new T.Raycaster(
          c.position,
          point.sub(c.position).normalize(),
        );
        assert.equal(
          ray.intersectObject(tray, true)[0]?.object.parent === part,
          true,
          "blocked at " + ms,
        );
      }
      for (let ms = 1150; ms <= 2070; ms += 20) {
        const p = poseAt(ms);
        grip.set(p);
        tray.position.z = p.tray;
        const yaw = lens.frame(c, p.display, 0, true, direct ? p.dolly : 1, p);
        drive.set(p, yaw);
        tray.updateMatrixWorld(true);
        c.updateMatrixWorld();
        if (ms >= 1170 && ms <= 1410)
          for (const { jaw } of grip.forks) visible(jaw, ms);
        if (ms > 1510) for (const { gear } of drive.sides) visible(gear, ms);
      }
      assert.equal(lens.lens.zoom, 1);
      assert.equal(c.zoom, 1);
    }
});

test("inspection keys land on real poses in both directions and stop at the endpoints", () => {
  const stops = [0, ...inspectionStops, duration];
  for (let i = 0; i < stops.length; i++) {
    const ms = stops[i];
    assert.equal(inspectionTime(ms, 1), stops[i + 1] ?? duration);
    assert.equal(inspectionTime(ms, -1), stops[i - 1] ?? 0);
    assert.equal(ms % 10, 0);
  }
  const [, grip, rotation, slot, fan] = inspectionStops.map(poseAt);
  assert.equal(grip.grip, 1);
  assert.ok(grip.haul > 0 && grip.haul < 1);
  assert.ok(rotation.pivot > 0 && rotation.pivot < 1);
  assert.ok(slot.takeUp > 0 && slot.takeUp < 1);
  assert.ok(fan.fan > 0 && fan.fan < 1);
  assert.equal(extractionLabel("slide", 1320), "Kẹp thẻ");
  assert.equal(extractionLabel("slide", 1710), "Kéo khay");
  assert.equal(extractionLabel("return", 1320), "Thu thẻ");
});
test("a close lens can skip the upper hoses and every visible vertex returns on the climb", () => {
  const scene = new T.Scene(),
    clip = suspension(scene);
  scene.updateMatrixWorld(true);
  const c = new T.PerspectiveCamera(39, 1366 / 820, 0.1, 200);
  const lens = new ArchiveView();
  let total = 0;
  const meshes = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const copies = o.isInstancedMesh ? o.count : 1;
    total += (copies * o.geometry.index.count) / 3;
    meshes.push(o);
  });
  function check() {
    c.updateMatrixWorld();
    const frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        c.projectionMatrix,
        c.matrixWorldInverse,
      ),
    );
    clip(frustum);
    let submitted = 0;
    const v = new T.Vector3(),
      m = new T.Matrix4();
    for (const mesh of meshes) {
      const {
        index,
        attributes,
        drawRange: { start, count },
      } = mesh.geometry;
      assert.equal((start + count) % 3, 0);
      assert.equal(mesh.visible, count > 0);
      const copies = mesh.isInstancedMesh ? mesh.count : 1;
      submitted += (copies * count) / 3;
      for (let k = 0; k < copies; k++) {
        if (mesh.isInstancedMesh) mesh.getMatrixAt(k, m);
        else m.identity();
        m.premultiply(mesh.matrixWorld);
        for (let i = 0; i < index.count; i++) {
          if (i >= start && i < start + count) continue;
          v.fromBufferAttribute(
            attributes.position,
            index.getX(i),
          ).applyMatrix4(m);
          assert.ok(!frustum.containsPoint(v), "clipped a visible pipe");
        }
      }
    }
    return submitted;
  }
  lens.frame(c, 0, 0, true, 0);
  assert.equal(check(), total);
  lens.frame(c, 1, 0, true, 1);
  assert.ok(total - check() > 20000);
  for (const y of [17, 11, 7, 4, 1, -4]) {
    c.position.set(1, y, 5);
    c.lookAt(0, y - 3, 0);
    check();
  }
  lens.frame(c, 0, 0, true, 0);
  assert.equal(check(), total);
});

test("mirrored castings bake with front winding on indexed and flat stock without altering the source", () => {
  const { bake, part } = require("./.compiled/parts.js");
  for (const indexed of [true, false]) {
    const root = new T.Group();
    const material = new T.MeshBasicMaterial();
    const plane = new T.PlaneGeometry();
    const stock = indexed ? plane : plane.toNonIndexed();
    const source = stock.index?.array.slice();
    part(root, stock, material, -1, 0, 0);
    part(root, stock, material, 1, 0, 0).scale.z = -1;
    bake(root);
    assert.deepEqual(stock.index?.array, source);
    for (const side of [-1, 1]) {
      const ray = new T.Raycaster(
        new T.Vector3(side, 0, -side),
        new T.Vector3(0, 0, side),
      );
      const hit = ray.intersectObject(root, true)[0];
      assert.ok(hit);
      close(hit.face.normal.z, -side);
      close(hit.normal.z, -side);
    }
  }
});
