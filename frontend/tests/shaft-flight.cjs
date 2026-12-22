const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { shaftFlight, machineDepth } = require("./.compiled/shaft-flight.js");
const { suspension } = require("./.compiled/suspension.js");
const { archiveWell } = require("./.compiled/archive-well.js");
const { group, lit, bake } = require("./.compiled/parts.js");
function shelf(aspect) {
  const end = new T.PerspectiveCamera(39, aspect, 0.1, 200);
  end.position.set(-10.2 * Math.sin(0.78), 0.32, 10.2 * Math.cos(0.78));
  end.lookAt(0, 0, 0);
  end.zoom = 0.77;
  end.setViewOffset(aspect, 1, 0.02 * aspect, 0.074, aspect, 1);
  return end;
}

test("both ends of the shaft match the original walk and cropped archive cameras", () => {
  for (const aspect of [16 / 9, 390 / 844]) {
    const end = shelf(aspect);
    for (const angle of [-Math.PI, -1.7, 0.12, 1.85, 3.09]) {
      const start = new T.PerspectiveCamera(53, aspect, 0.04, 144);
      start.setViewOffset(aspect, 1, -0.08 * aspect, 0, aspect, 1);
      start.position.set(9 * Math.sin(angle), 2, 9 * Math.cos(angle));
      start.rotation.set(-0.19, angle + Math.PI, 0, "YXZ");
      const move = shaftFlight(start),
        view = start.clone();
      move(view, end, 1);
      assert.deepEqual(view.position.toArray(), [
        end.position.x,
        end.position.y - machineDepth,
        end.position.z,
      ]);
      assert.deepEqual(view.projectionMatrix, end.projectionMatrix);
      assert.ok(view.quaternion.angleTo(end.quaternion) < 1e-6);
      const samples = [];
      for (let frame = 240; frame >= 0; frame--) {
        const last = view.quaternion.clone();
        move(view, end, frame / 240);
        assert.ok(view.quaternion.angleTo(last) < 0.2);
        samples[frame] = view.matrixWorld.clone();
        const r = Math.hypot(view.position.x, view.position.z),
          y = view.position.y;
        if (r > 4.6 && r < 4.9 && y > 0) assert.ok(y > 1.5);
        if (y <= 0 && y >= -6.1) assert.ok(r > 1.8 && r < 2.6);
        if (y <= -6.1 && y >= -6.95) assert.ok(r < 3.1);
        if (y <= -9.7) assert.ok(r > 6);
      }
      assert.deepEqual(view.projectionMatrix, start.projectionMatrix);
      assert.ok(view.quaternion.angleTo(start.quaternion) < 1e-6);
      for (let frame = 0; frame <= 240; frame++) {
        move(view, end, frame / 240);
        assert.deepEqual(view.matrixWorld, samples[frame]);
      }
    }
  }
});

test("the three fins are sealed below and their broad faces reflect without a diagonal crease", () => {
  const { crownAssembly } = require("./.compiled/crown.js");
  const { packPosition } = require("./.compiled/plaza-batches.js");
  const { metal, disposeScene } = require("./.compiled/parts.js");
  const parts = new T.Group();
  const palette = Object.fromEntries(
    [
      "ivory", "ink", "grey", "glass", "orange", "brass", "copper", "amber", "white",
    ].map((name) => [name, name === "amber" ? lit(0xffcc55) : metal(0xdaceb9)]),
  );
  crownAssembly(parts, palette);
  const fins = parts.children.filter((g) =>
    g.getObjectByProperty("material", palette.orange),
  );
  assert.equal(fins.length, 3);
  const ab = new T.Vector3(),
    ac = new T.Vector3(),
    cross = new T.Vector3();
  for (const fin of fins) {
    const closure = new T.Vector3();
    for (const mesh of fin.children) {
      if (mesh.material === palette.orange) continue;
      const { index, attributes } = mesh.geometry;
      const at = (i) =>
        new T.Vector3().fromBufferAttribute(attributes.position, index.getX(i));
      // The signed area vectors of a closed shell cancel, including
      // both returns of each recessed channel and the underside.
      for (let i = 0; i < index.count; i += 3) {
        const a = at(i);
        ab.subVectors(at(i + 1), a);
        ac.subVectors(at(i + 2), a);
        closure.add(cross.crossVectors(ab, ac));
      }
    }
    assert.ok(closure.length() < 0.0001, "open socket");
  }

  bake(parts, "compact");
  let faces = 0,
    broad = 0,
    bytes = 0;
  const ceramic = parts.getObjectByProperty("material", palette.ivory);
  const ray = new T.Raycaster();
  const n = new T.Vector3(),
    other = new T.Vector3();
  for (const mesh of parts.children) packPosition(mesh);
  parts.updateMatrixWorld();
  for (const mesh of parts.children) {
    const { index, attributes } = mesh.geometry;
    const { position: p, normal } = attributes;
    for (const attr of [index, ...Object.values(attributes)])
      bytes += attr.array.byteLength;
    faces += index.count / 3;
    if (!normal) continue;
    const at = (i) =>
      new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < index.count; i += 3) {
      const ids = index.array.subarray(i, i + 3);
      const a = at(ids[0]),
        b = at(ids[1]),
        c = at(ids[2]);
      cross.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a)).normalize();
      for (const k of ids) {
        n.fromBufferAttribute(normal, k);
        assert.ok(cross.dot(n) > 0.93, "inverted face or crease after packing");
      }
      if (mesh.material === palette.orange) {
        ray.set(a.add(b).add(c).multiplyScalar(1 / 3), cross.negate());
        const hit = ray.intersectObject(ceramic)[0];
        assert.ok(
          hit && hit.distance > 0.003 && hit.distance < 0.02,
          "lifted badge",
        );
      }
      if (mesh !== ceramic) continue;
      for (let j = 0; j < 3; j++) {
        const l = ids[j],
          r = ids[(j + 1) % 3];
        if (p.getY(l) !== p.getY(r) || at(l).distanceTo(at(r)) < 0.15) continue;
        broad++;
        n.fromBufferAttribute(normal, l);
        other.fromBufferAttribute(normal, r);
        assert.ok(n.distanceTo(other) < 0.0001);
      }
    }
  }
  assert.ok(broad > 180);
  assert.ok(faces <= 2800 && bytes < 63000 && parts.children.length <= 8);
  disposeScene(parts);
});

test("the flight passes through the actual annular opening and clears the cryostat hoses", () => {
  const world = new T.Scene(),
    land = group(world);
  const palette = Object.fromEntries(
    [
      "ivory",
      "ink",
      "grey",
      "orange",
      "glass",
      "copper",
      "brass",
      "amber",
      "white",
    ].map((key) => [key, lit(0xffccaa)]),
  );
  const motor = archiveWell(world, land, palette, lit(0xabcdef));
  motor(0, true, true);
  bake(land, "compact");
  const hall = new T.Scene();
  hall.position.y = -machineDepth;
  suspension(hall);
  world.add(hall);
  world.updateMatrixWorld();
  world.traverse((m) => {
    if (m.material) m.material.side = T.DoubleSide;
  });
  const start = new T.PerspectiveCamera();
  start.position.set(0, 1.7, 12.35);
  const move = shaftFlight(start),
    view = start.clone(),
    end = shelf(1);
  const last = start.position.clone();
  const ray = new T.Raycaster();
  for (let i = 1; i <= 100; i++) {
    move(view, end, i / 100);
    motor(0.033, false, true, i / 100);
    world.updateMatrixWorld();
    const delta = view.position.clone().sub(last);
    ray.far = delta.length();
    ray.set(last, delta.normalize());
    const hit = ray.intersectObject(world)[0];
    assert.ok(!hit, "camera crossed " + hit?.point.toArray() + " at " + i);
    last.copy(view.position);
  }
});
