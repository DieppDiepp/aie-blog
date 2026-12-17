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

test("a query changes the code, weights and notebook together without replacing the canvas", () => {
  const { attention, words } = require("./.compiled/attention-desk.js");
  const { roomSheet } = require("./.compiled/room-art-sheets.js");
  const original = global.document;
  const sheets = [];
  global.document = {
    createElement: () => {
      const lines = [];
      const brush = new Proxy(
        {
          fillText: (line) => lines.push(line),
          createRadialGradient: () => ({ addColorStop() {} }),
        },
        { get: (obj, key) => obj[key] ?? (() => {}) },
      );
      sheets.push(lines);
      return { getContext: () => brush };
    },
  };
  try {
    const atlas = roomSheet("desk");
    const room = roomInterior("desk", atlas);
    const view = new T.PerspectiveCamera(68, 1, 0.08, 100);
    const detail = roomDetail(room, "desk", view, (tile, row) =>
      roomSheet("desk", tile, row),
    );
    detail.open(detail.laptop);
    assert.equal(detail.row, 0);
    const screen = room.getObjectByName("print").material[1].map;
    for (const row of [1, 2, 0]) {
      const before = atlas.version,
        prev = screen.version;
      for (const lines of sheets) lines.length = 0;
      assert.equal(detail.query(row), true);
      detail.query(row);
      detail.query(-1);
      detail.query(3);
      assert.equal(detail.row, row);
      assert.equal(sheets.length, 2);
      assert.equal(atlas.version, before + 1);
      assert.equal(screen.version, prev + 1);
      const { scores, weights, result } = attention(row);
      assert.ok(Math.abs(weights.reduce((a, b) => a + b) - 1) < 1e-12);
      const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-10);
      const [x, y] = [
        [2, 0],
        [1, 1],
        [0, 2],
      ][row];
      const exps = [2 * x, x + y, 2 * y].map((x) => Math.exp(x / Math.SQRT2));
      const sum = exps[0] + exps[1] + exps[2];
      near(result[0], (exps[0] + exps[2]) / sum);
      near(result[1], (exps[1] + exps[2]) / sum);
      weights.forEach((w, i) => {
        near(w, exps[i] / sum);
        assert.ok(sheets[0].includes(scores[i].toFixed(2)));
        assert.equal(
          sheets[0].filter((line) => line === (w * 100).toFixed(1) + "%")
            .length,
          row === 1 ? 6 : 2,
        );
      });
      for (const lines of sheets) {
        assert.ok(lines.includes("q = K[" + row + "]  # " + words[row]));
        assert.ok(
          lines.includes(
            "≈ [" + result.map((v) => v.toFixed(2)).join(", ") + "]",
          ),
        );
      }
    }
    detail.close();
    detail.render(0, 1, true);
    disposeScene(room);
  } finally {
    global.document = original;
  }
});

test("both desk views share the frame through handoff and interrupted pans return to the exact walking view", () => {
  const room = roomInterior("desk", new T.Texture());
  room.updateMatrixWorld(true);
  const print = room.getObjectByName("print");
  const ray = new T.Raycaster();
  for (const aspect of [320 / 844, 1, 16 / 9, 844 / 390]) {
    const eye = new T.PerspectiveCamera(68, aspect, 0.08, 100);
    eye.position.set(0, 1.655, 1.54);
    eye.rotation.x = -0.14;
    eye.updateMatrixWorld();
    const origin = eye.matrixWorld.clone();
    let live = 0;
    const detail = roomDetail(room, "desk", eye, () => {
      const texture = new T.Texture();
      live++;
      texture.addEventListener("dispose", () => live--);
      return texture;
    });
    const visible = (panel, view) => {
      const p = new T.Vector3()
        .setFromMatrixPosition(panel.transform)
        .project(view);
      if (Math.abs(p.x) > 0.97 || Math.abs(p.y) > 0.94 || p.z >= 1)
        return false;
      ray.setFromCamera(p, view);
      const hit = ray.intersectObject(room, true)[0];
      return (
        hit?.object === print &&
        [panel.face, panel.face + 1].includes(hit.faceIndex)
      );
    };
    let panel = detail.laptop;
    detail.open(panel);
    let view = detail.render(0, aspect, true);
    for (const direction of [1, 1, 1, 1, -1, -1, -1, -1]) {
      const before = view.matrixWorld.clone();
      const next = detail.step(direction);
      assert.equal(live, 1);
      assert.ok(next && next.tile !== panel.tile);
      for (let j = 0; j <= 18; j++) {
        view = detail.render(j ? 1 / 20 : 0, aspect, false);
        if (!j)
          assert.ok(
            before.elements.every(
              (x, i) => Math.abs(x - view.matrixWorld.elements[i]) < 1e-7,
            ),
          );
        assert.ok(
          visible(panel, view) || visible(next, view),
          panel.tile + " > " + next.tile + " at " + j + " on " + aspect,
        );
      }
      assert.ok(!detail.moving && visible(next, view));
      panel = next;
    }
    detail.step(1);
    detail.render(0, aspect, true);
    assert.ok(!detail.moving);
    for (let i = 0; i < 7; i++) {
      detail.step(1);
      const at = view.matrixWorld.clone(),
        fov = view.fov;
      detail.render(0, aspect, false);
      assert.ok(
        at.elements.every(
          (x, i) => Math.abs(x - view.matrixWorld.elements[i]) < 1e-7,
        ),
      );
      assert.ok(Math.abs(view.fov - fov) < 1e-7);
      detail.render(0.34, aspect, false);
    }
    const current = view.matrixWorld.clone();
    detail.close();
    detail.render(0, aspect, false);
    assert.ok(
      current.elements.every(
        (x, i) => Math.abs(x - view.matrixWorld.elements[i]) < 1e-7,
      ),
    );
    assert.equal(detail.step(1), undefined);
    detail.render(0, aspect, true);
    assert.ok(!detail.active && !detail.moving);
    assert.equal(live, 0);
    assert.ok(
      view.matrixWorld.elements.every(
        (x, i) => Math.abs(x - origin.elements[i]) < 1e-7,
      ),
    );
    assert.ok(eye.matrixWorld.equals(origin));
  }
  disposeScene(room);
});

test("touch targets follow the painted words through camera changes, including atlas gutters", () => {
  const { tiles } = require("./.compiled/room-art-sheets.js");
  const site = zones.find((p) => p.id === "desk");
  const room = roomInterior("desk", new T.Texture());
  room.position.set(site.x, 0.42, site.z);
  room.rotation.y = entranceYaw(site);
  room.updateMatrixWorld(true);
  const eye = new T.PerspectiveCamera(68, 1, 0.08, 100);
  eye.position.copy(room.localToWorld(new T.Vector3(0, 1.65, 1.54)));
  eye.updateMatrixWorld();
  const d = roomDetail(room, "desk", eye);
  let panel = d.laptop;
  d.open(panel);
  for (let j = 0; j < 4; j++) {
    const [, , width, height] = tiles[panel.tile];
    const m = room.matrixWorld.clone().multiply(panel.transform);
    assert.equal(d.word(new T.Vector2()), undefined);
    for (const aspect of [320 / 844, 1, 1366 / 820, 844 / 390]) {
      const v = d.render(0, aspect, true);
      const pick = (x, y) => {
        const p = new T.Vector3(
          (x - 3) / (width - 6) - 0.5,
          0.5 - (y - 3) / (height - 6),
          0,
        )
          .applyMatrix4(m)
          .project(v);
        return d.word(new T.Vector2(p.x, p.y));
      };
      assert.equal(pick(7, 7), undefined);
      assert.equal(pick(-10, 71), undefined);
      for (let i = 0; i < 3; i++) {
        if (panel.tile === "code") {
          const next = (d.row + 1) % 3;
          assert.equal(pick(76, 73), next);
          d.query(next);
        } else {
          const [x, y] = {
            graph: [172, 43 + i * 40],
            notes: [30, 55 + i * 24],
            board: [54, 119 + i * 39],
          }[panel.tile];
          assert.equal(pick(x, y), i, panel.tile + " row " + i);
          d.query(i);
        }
      }
    }
    panel = d.step(1);
  }
  d.close();
  d.render(0, 1, true);
  disposeScene(room);
});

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
