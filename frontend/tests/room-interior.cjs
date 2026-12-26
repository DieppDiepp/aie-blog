const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { roomInterior } = require("./.compiled/room-interior.js");
const { disposeScene } = require("./.compiled/parts.js");
const { installObservatory } = require("./.compiled/astronomy/observatory.js");
const { tiles } = require("./.compiled/room-art-sheets.js");

const rooms = ["desk", "lab", "sky", "plaza"];
const { pavilionScale } = require("./.compiled/zones");

test("the author room can load its tools and framing without importing a second copy of navigation", async () => {
  const source = require("./.compiled/room-loader").roomLoader();
  const { common, device } = await source.load("desk");
  assert.equal(device.id, "desk");
  assert.equal(typeof device.tools.installJournal, "function");
  assert.equal(typeof common.instrument, "function");
  for (const name of [
    "entry-lens",
    "atlas",
    "archipelago",
    "lab-lift",
    "lab-table",
    "library-carousel",
    "lab-instrument",
  ]) {
    assert.ok(
      !require.cache[require.resolve("./.compiled/" + name)],
      name + " pulled in by study",
    );
  }
});

test("each walkable interior uses four rigid draws and one disposable atlas", () => {
  for (const id of rooms) {
    const atlas = new T.Texture();
    let released = 0;
    atlas.addEventListener("dispose", () => released++);
    const room = roomInterior(id, atlas);
    assert.equal(room.children.length, 4);
    assert.equal(room.getObjectByName("print").material.map, atlas);
    let bytes = 0,
      triangles = 0;
    for (const mesh of room.children) {
      const { attributes, index } = mesh.geometry;
      const n = attributes.position.count;
      if (!mesh.userData.slide && mesh.name !== "print") {
        assert.ok(attributes.position.array instanceof Int16Array);
        assert.ok(attributes.position.normalized);
      }
      assert.ok(index.array instanceof Uint16Array);
      assert.ok(index.array.every((k) => k < n));
      triangles += index.count / 3;
      bytes += index.array.byteLength;
      for (const a of Object.values(attributes)) {
        bytes += a.array.byteLength;
        assert.equal(a.count, n);
        assert.ok(a.array.every(Number.isFinite));
      }
      if (attributes.uv)
        assert.ok(attributes.uv.array.every((c) => c >= 0 && c <= 1));
      if (attributes.normal) {
        const v = new T.Vector3();
        for (let i = 0; i < n; i++)
          assert.ok(
            Math.abs(v.fromBufferAttribute(attributes.normal, i).length() - 1) <
              0.0001,
          );
      }
    }
    assert.ok(triangles < 20000, id + " triangles " + triangles);
    const budget = { desk: 480000, lab: 460000, plaza: 600000, sky: 950000 };
    assert.ok(bytes < budget[id], id + " vertex and index bytes " + bytes);
    disposeScene(room);
    assert.equal(released, 1);
  }
});

test("all interior batches have tight first-frame bounds covering both lab lift stops", (t) => {
  const scan = t.mock.method(T.BufferGeometry.prototype, "computeBoundingBox");
  const point = new T.Vector3();
  for (const id of rooms) {
    const room = roomInterior(id, new T.Texture());
    for (const mesh of room.children) {
      const {
        geometry: g,
        userData: { slide },
      } = mesh;
      const positions = g.attributes.position;
      const label = id + " " + mesh.name;
      assert.ok(g.boundingSphere, label);
      let farthest = 0;
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i);
        const raised =
          slide && i * 3 >= slide.start && i * 3 < slide.start + slide.count;
        for (let stop = 0; stop <= (raised ? 1 : 0); stop++) {
          if (stop) point.y = Math.fround(point.y + slide.rise);
          if (mesh.name !== "print" || slide)
            assert.ok(g.boundingBox.containsPoint(point), label);
          farthest = Math.max(
            farthest,
            g.boundingSphere.center.distanceTo(point),
          );
        }
      }
      assert.ok(
        farthest <= g.boundingSphere.radius + 1e-10,
        label + " clipped",
      );
      assert.ok(g.boundingSphere.radius - farthest < 1e-6, label + " loose");
    }
    disposeScene(room);
  }
  for (const call of scan.mock.calls)
    assert.ok(
      call.this.attributes.position.count < 256,
      "rescanned a full furniture batch",
    );
});

test("adjacent books reuse local corners and normals without bleeding across stamps", (t) => {
  const { furnishing } = require("./.compiled/room-art-batch");
  const { assembly } = require("./.compiled/assembly");
  const book = new T.BoxGeometry();
  const stock = furnishing(new T.Texture());
  const colors = [0x194c58, 0x903128, 0x194c58];
  const size = new T.Vector3(0.052, 0.26, 0.18);
  const rotation = new T.Euler(0.21, -0.39, 0.06, "YXZ");
  const transforms = colors.map((hex, i) => {
    const center = new T.Vector3(0.18 * i, 0.25, -1.32);
    stock.box(
      hex,
      center.x,
      center.y,
      center.z,
      size.x,
      size.y,
      size.z,
      rotation.x,
      rotation.y,
      rotation.z,
    );
    return new T.Matrix4().compose(
      center,
      new T.Quaternion().setFromEuler(rotation),
      size,
    );
  });
  const points = t.mock.method(T.Vector3.prototype, "applyMatrix4");
  const directions = t.mock.method(T.Vector3.prototype, "applyNormalMatrix");
  const room = assembly(stock.build("Books")).finish();
  assert.ok(points.mock.callCount() <= 8 * colors.length);
  assert.ok(directions.mock.callCount() <= 6 * colors.length);
  points.mock.restore();
  directions.mock.restore();
  const { position, normal, color } =
    room.getObjectByName("paint").geometry.attributes;
  const source = book.attributes;
  const v = new T.Vector3();
  for (const [i, transform] of transforms.entries()) {
    const nm = new T.Matrix3().getNormalMatrix(transform);
    const tint = new T.Color(colors[i]);
    for (let j = 0; j < source.position.count; j++) {
      const index = i * source.position.count + j;
      v.fromBufferAttribute(source.position, j).applyMatrix4(transform);
      assert.ok(
        v.distanceTo(new T.Vector3().fromBufferAttribute(position, index)) <
          1e-6,
      );
      v.fromBufferAttribute(source.normal, j).applyNormalMatrix(nm);
      assert.ok(
        v.distanceTo(new T.Vector3().fromBufferAttribute(normal, index)) <
          0.00003,
      );
      assert.ok(
        new T.Vector3(tint.r, tint.g, tint.b).distanceTo(
          new T.Vector3().fromBufferAttribute(color, index),
        ) < 0.00002,
      );
    }
  }
  book.dispose();
  disposeScene(room);
});

test("floor and desk contact shadows land on the fittings within the paint budget", () => {
  const { paintRoom } = require("./.compiled/room-paint");
  const { wallBays } = require("./.compiled/room-layout");
  for (const id of rooms) {
    const stack = [],
      centers = [],
      worktop = [];
    let transform = new T.Matrix4(),
      paints = 0,
      tile = 0,
      woodPaints = 0;
    const stamp = () => {
      if (tile === 0) paints++;
      if (tile === 1) woodPaints++;
    };
    const gradient = () => ({ addColorStop() {} });
    // Track the first two tiles (floor and worktop) in atlas pixels.
    const brush = new Proxy(
      {
        save() {
          stack.push(transform.clone());
        },
        restore() {
          transform = stack.pop();
          if (!stack.length) tile++;
        },
        translate(x, y) {
          transform.multiply(new T.Matrix4().makeTranslation(x, y, 0));
        },
        scale(x, y) {
          transform.multiply(new T.Matrix4().makeScale(x, y, 1));
        },
        rotate(a) {
          transform.multiply(new T.Matrix4().makeRotationZ(a));
        },
        createRadialGradient(x, y, r, X, Y, R) {
          if (tile < 2 && R === 1)
            (tile ? worktop : centers).push(
              new T.Vector3(X, Y, 0).applyMatrix4(transform),
            );
          return gradient();
        },
        createLinearGradient: gradient,
        fill: stamp,
        fillRect(x, y, w, h) {
          stamp();
          if (tile === 1 && w < 1 && h < 1)
            worktop.push(
              new T.Vector3(x + w / 2, y + h / 2, 0).applyMatrix4(transform),
            );
        },
        stroke: stamp,
      },
      { get: (o, k) => o[k] ?? (() => {}) },
    );
    paintRoom(brush, id);
    assert.ok(paints > 0 && paints < 1650, id + " floor paints " + paints);
    const room = roomInterior(id, new T.Texture());
    room.updateMatrixWorld(true);
    const print = room.getObjectByName("print");
    const feet =
      id === "sky"
        ? [
            [0, -1.301],
            [-1.648, -1.364],
          ]
        : [
            [-0.971, -1.217],
            [0.971, -1.217],
          ];
    for (const a of wallBays[id])
      feet.push([
        -Math.sin(a) * 2.59 * pavilionScale,
        -Math.cos(a) * 2.59 * pavilionScale,
      ]);
    function check(x, z, y, shadows) {
      const ray = new T.Raycaster(
        new T.Vector3(x, y, z),
        new T.Vector3(0, -1, 0),
      );
      const hit = ray.intersectObject(print)[0];
      assert.ok(hit, id + " surface at " + [x, y, z]);
      const pixel = new T.Vector3(hit.uv.x * 1024, (1 - hit.uv.y) * 1024, 0);
      assert.ok(
        shadows.some((p) => p.distanceTo(pixel) < 0.01),
        id + " missing contact at " + pixel.toArray(),
      );
    }
    for (const [x, z] of feet) check(x, z, 0.025, centers);
    if (id === "desk") {
      assert.ok(woodPaints > 0 && woodPaints < 1400, "worktop paints " + woodPaints);
      const contacts = [
        [-0.24 + 0.187 * Math.sin(0.095), -1.238 + 0.187 * Math.cos(0.095)],
        [-0.825, -1.103], [-0.999, -1.479], [0.438, -1.026],
        [0.419, -1.483], [1.065, -1.395], [1.035, -1.097], [-0.795, -1.479],
      ];
      for (const [x, z] of contacts) check(x, z, 0.858, worktop);
    }
    disposeScene(room);
  }
});

test("indoor batches trim each turn without dropping visible triangles or uploading new indices", () => {
  const view = new T.PerspectiveCamera(53, 1, 0.08, 200);
  const clip = new T.Matrix4(),
    frustum = new T.Frustum(),
    vertex = new T.Vector3(),
    box = new T.Box3();
  const { zones } = require("./.compiled/zones"),
    { entranceYaw } = require("./.compiled/atlas");
  for (const id of rooms) {
    const room = roomInterior(id, new T.Texture());
    const site = zones.find((z) => z.id === id);
    room.position.set(site.x, 0.42, site.z);
    room.rotation.y = entranceYaw(site);
    room.updateMatrixWorld(true);
    for (const aspect of [16 / 9, 390 / 844]) {
      let total = 0,
        submitted = 0;
      view.aspect = aspect;
      view.updateProjectionMatrix();
      for (let j = 0; j < 20; j++) {
        view.position
          .set(0.5 * Math.sin(j), 1.655, 1.54)
          .applyMatrix4(room.matrixWorld);
        view.rotation.set(
          -0.14 + 0.34 * Math.cos(j),
          room.rotation.y + (j * Math.PI) / 10,
          0,
          "YXZ",
        );
        view.updateMatrixWorld();
        for (const mesh of room.children) {
          const g = mesh.geometry,
            idx = g.index;
          const projection = clip
            .multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse)
            .multiply(mesh.matrixWorld);
          frustum.setFromProjectionMatrix(projection);
          mesh.onBeforeRender(null, null, view);
          const { start, count } = g.drawRange;
          assert.equal(start % 3, 0);
          total += idx.count;
          submitted += Math.min(count, idx.count);
          for (let k = 0; k < idx.count; k += 3) {
            if (k >= start && k < start + count) continue;
            box.makeEmpty();
            for (let i = k; i < k + 3; i++)
              box.expandByPoint(
                vertex.fromBufferAttribute(g.attributes.position, idx.getX(i)),
              );
            if (frustum.intersectsBox(box))
              assert.fail(id + " dropped a triangle at turn " + j);
          }
          mesh.onAfterRender();
          assert.equal(g.drawRange.count, Infinity);
          assert.equal(idx.version, 0);
        }
      }
      assert.ok(
        submitted > 0 && submitted < total * (aspect > 1 ? 0.75 : 0.55),
        id + " submitted " + submitted / total,
      );
    }
    disposeScene(room);
  }
});

test("room picking matches full raycasts even with the opposite camera's draw range still active", (t) => {
  const view = new T.PerspectiveCamera(62, 1.65, 0.1, 200);
  const p = new T.Vector2(),
    caster = new T.Raycaster();
  const cast = T.Mesh.prototype.raycast;
  let submitted = 0,
    total = 0,
    hits = 0;
  t.mock.method(T.Mesh.prototype, "raycast", function (...args) {
    const g = this.geometry;
    submitted += Math.min(g.drawRange.count, g.index.count);
    cast.apply(this, args);
  });
  for (const id of rooms) {
    const room = roomInterior(id, new T.Texture());
    room.position.set(11, 0.42, -12);
    room.rotation.y = 1.42;
    room.updateMatrixWorld(true);
    view.position.set(0, 1.65, 1.54).applyMatrix4(room.matrixWorld);
    for (let i = 0; i < 18; i++) {
      view.rotation.set(
        0.2 * Math.sin(i),
        room.rotation.y + (i * Math.PI) / 9,
        0,
        "YXZ",
      );
      view.updateMatrixWorld();
      for (const mesh of room.children) {
        if (mesh.name === "print") continue;
        mesh.onBeforeRender(null, null, view);
        const g = mesh.geometry;
        const { start, count } = g.drawRange;
        for (const shift of [-0.5, 0, 0.5]) {
          caster.setFromCamera(p.set(shift, 0.28 * Math.sin(i)), view);
          caster.ray.direction.negate();
          const full = [],
            fast = [];
          g.setDrawRange(0, Infinity);
          cast.call(mesh, caster, full);
          total += g.index.count;
          g.setDrawRange(start, count);
          mesh.raycast(caster, fast);
          assert.deepEqual(g.drawRange, { start, count });
          assert.deepEqual(
            fast.map((h) => h.faceIndex),
            full.map((h) => h.faceIndex),
          );
          hits += fast.length;
        }
        mesh.onAfterRender();
      }
    }
    disposeScene(room);
  }
  assert.ok(hits > 50);
  assert.ok(
    submitted > 0 && submitted < total * 0.1,
    "tested " + submitted / total,
  );
});

test("every door and approach admits a standing visitor and frames the work surface", () => {
  for (const id of rooms) {
    const room = roomInterior(id, new T.Texture());
    if (id === "sky") installObservatory(room);
    room.updateMatrixWorld();
    for (const x of [-0.56, 0, 0.56])
      for (const y of [0.12, 0.74, 1.2, 1.83]) {
        const ray = new T.Raycaster(
          new T.Vector3(x, y, 3.6 * pavilionScale),
          new T.Vector3(0, 0, -1),
          0,
          3.6 * pavilionScale + 0.12,
        );
        assert.equal(
          ray.intersectObject(room).length,
          0,
          id + " aisle at " + [x, y],
        );
      }
    const target = new T.Vector3(0, id === "sky" ? 1.462 : 0.8, -1.27);
    const eye = new T.Vector3(0, 1.64, 2.19);
    const ray = new T.Raycaster(eye, target.clone().sub(eye).normalize());
    const hit = ray.intersectObject(room)[0];
    assert.ok(hit && hit.point.z < -0.6 && hit.point.z > -1.68, id + " desk");
    disposeScene(room);
  }
});

test("the laptop, second monitor, whiteboard and notebook are visible at distinct 3D positions", () => {
  const room = roomInterior("desk", new T.Texture());
  room.updateMatrixWorld();
  const eye = new T.Vector3(0, 1.66, 1.57);
  const print = room.getObjectByName("print");
  for (const [name, x, y, z] of [
    ["code", -0.24, 1.154, -1.276],
    ["graph", 0.4, 1.353, -1.382],
    ["board", -1.748, 1.547, -1.767],
    ["notes", -0.825, 0.915, -1.103],
  ]) {
    const target = new T.Vector3(x, y, z);
    if (name === "board") target.multiplyScalar(pavilionScale);
    const hit = new T.Raycaster(
      eye,
      target.clone().sub(eye).normalize(),
    ).intersectObject(room)[0];
    assert.equal(hit?.object.name, print.name, name + " line of sight");
    assert.ok(target.distanceTo(hit.point) < 0.04, name);
    const [left, top, w, h] = tiles[name],
      u = hit.uv.x * 1024,
      v = (1 - hit.uv.y) * 1024;
    assert.ok(
      u > left && u < left + w && v > top && v < top + h,
      name + " atlas panel",
    );
  }
  disposeScene(room);
});
