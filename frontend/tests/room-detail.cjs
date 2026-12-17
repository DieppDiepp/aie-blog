const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { roomDetail } = require("./.compiled/room-detail.js");
const { roomInterior } = require("./.compiled/room-interior.js");
const { disposeScene } = require("./.compiled/parts.js");
const { entranceYaw } = require("./.compiled/atlas.js");
const { zones } = require("./.compiled/zones.js");
for (const site of zones.filter((s) => s.id !== "core")) {
  test(
    site.id +
      " furniture stays selectable on the physical surface in portrait and landscape",
    () => {
      const room = roomInterior(site.id, new T.Texture());
      room.position.set(site.x, 0.42, site.z);
      room.rotation.y = entranceYaw(site);
      room.updateMatrixWorld(true);
      const print = room.getObjectByName("print");
      const panels = print.userData.panels;
      const world = (x, y, z) => room.localToWorld(new T.Vector3(x, y, z));
      const screen = (p, c) => {
        const q = p.clone().project(c);
        return new T.Vector2(q.x, q.y);
      };
      const ray = new T.Raycaster();
      if (site.id === "desk")
        assert.deepEqual(panels.map((p) => p.tile).sort(), [
          "board",
          "code",
          "graph",
          "notes",
        ]);
      for (const aspect of [390 / 844, 16 / 9, 844 / 390]) {
        const eye = new T.PerspectiveCamera(68, aspect, 0.08, 100);
        eye.position.copy(world(0, 1.655, 1.54));
        let outstanding = 0;
        const detail = roomDetail(room, site.id, eye, () => {
          const texture = new T.Texture();
          outstanding++;
          texture.addEventListener("dispose", () => outstanding--);
          return texture;
        });
        if (site.id === "sky") {
          for (const pos of [
            [0, 1.462, -1.301],
            [-1.648, 1.582, -1.364],
          ]) {
            eye.lookAt(world(...pos));
            eye.updateMatrixWorld();
            assert.equal(detail.pick(new T.Vector2()), "instrument");
          }
        }
        eye.lookAt(world(0, 0, 1));
        eye.updateMatrixWorld();
        assert.equal(detail.pick(new T.Vector2()), undefined);
        for (const panel of panels) {
          const matrix = new T.Matrix4().multiplyMatrices(
            room.matrixWorld,
            panel.transform,
          );
          const target = new T.Vector3().setFromMatrixPosition(matrix);
          eye.lookAt(target);
          eye.updateMatrixWorld();
          const before = eye.matrixWorld.clone();
          const hit = detail.pick(new T.Vector2());
          assert.equal(hit?.tile, panel.tile, "target " + panel.tile);
          for (const reduce of [false, true]) {
            detail.open(hit);
            assert.equal(outstanding, 1);
            assert.equal(
              print.geometry.groups.find((g) => g.materialIndex === 1).count,
              6,
            );
            assert.equal(detail.pick(new T.Vector2()), undefined);
            let view = detail.render(0, aspect, reduce);
            if (!reduce)
              assert.ok(view.position.distanceTo(eye.position) < 1e-8);
            for (let i = 0; i < 100 && detail.moving; i++)
              view = detail.render(1 / 60, aspect, reduce);
            assert.ok(detail.active && !detail.moving);
            assert.ok(screen(target, view).length() < 1e-6);
            for (const x of [-0.5, 0.5])
              for (const y of [-0.5, 0.5]) {
                const p = screen(
                  new T.Vector3(x, y, 0).applyMatrix4(matrix),
                  view,
                );
                assert.ok(Math.abs(p.x) < 0.88 && Math.abs(p.y) < 0.61);
              }
            ray.setFromCamera(new T.Vector2(), view);
            const [nearest] = ray.intersectObject(room, true);
            assert.ok(
              nearest.object === print &&
                Math.abs(nearest.faceIndex - panel.face) <= 1,
              "clear sight to " + panel.tile,
            );
            detail.close();
            for (let i = 0; i < 90 && detail.active; i++)
              view = detail.render(1 / 60, aspect, reduce);
            assert.ok(!detail.active && !detail.moving);
            assert.equal(outstanding, 0);
            assert.equal(print.geometry.groups.length, 0);
            assert.ok(
              view.matrixWorld.elements.every(
                (k, i) => Math.abs(k - before.elements[i]) < 1e-7,
              ),
            );
            assert.ok(eye.matrixWorld.equals(before));
          }
        }
      }
      disposeScene(room);
    },
  );
}

test("close-up textures use the existing atlas UVs and preserve the words on the surface", () => {
  const { tiles, roomSheet } = require("./.compiled/room-art-sheets.js");
  const original = global.document;
  const lines = [];
  const mock = new Proxy(
    {
      fillText: (line) => lines.push(line),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    { get: (obj, key) => obj[key] ?? (() => {}) },
  );
  global.document = { createElement: () => ({ getContext: () => mock }) };
  try {
    const atlas = roomSheet("desk");
    const words = new Set(lines);
    atlas.dispose();
    for (const tile of ["board", "code", "graph", "notes"]) {
      lines.length = 0;
      const insert = roomSheet("desk", tile);
      const [left, top, width, height] = tiles[tile];
      assert.ok(lines.length > 0 && lines.every((line) => words.has(line)));
      assert.equal(insert.image.width, 1024);
      assert.equal(insert.image.height / insert.image.width, height / width);
      insert.updateMatrix();
      for (const x of [0.06, 0.57, 0.93])
        for (const y of [0.09, 0.44, 0.83]) {
          const uv = new T.Vector2(
            (left + x * width) / 1024,
            1 - (top + y * height) / 1024,
          );
          insert.transformUv(uv);
          assert.ok(Math.abs(uv.x - x) < 1e-6 && Math.abs(uv.y - y) < 1e-6);
        }
      insert.dispose();
    }
  } finally {
    if (original) global.document = original;
    else delete global.document;
  }
});
