const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { roomInterior } = require("./.compiled/room-interior.js");
const { disposeScene } = require("./.compiled/parts.js");
const { installObservatory } = require("./.compiled/astronomy/observatory.js");
const { tiles } = require("./.compiled/room-art-sheets.js");

const rooms = ["desk", "lab", "sky", "plaza"];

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
    assert.ok(bytes < 950000, id + " vertex and index bytes " + bytes);
    disposeScene(room);
    assert.equal(released, 1);
  }
});

test("every door and approach admits a standing visitor and frames the work surface", () => {
  for (const id of rooms) {
    const room = roomInterior(id, new T.Texture());
    if (id === "sky") installObservatory(room);
    room.updateMatrixWorld();
    for (const x of [-0.56, 0, 0.56])
      for (const y of [0.12, 0.74, 1.2, 1.83]) {
        const ray = new T.Raycaster(
          new T.Vector3(x, y, 3.6),
          new T.Vector3(0, 0, -1),
          0,
          3.72,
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
