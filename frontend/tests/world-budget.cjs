const test = require("node:test");
const assert = require("node:assert/strict");
// Count scene submissions with real Three geometry. Skip texture rasterization and GPU work.
// This models a single visible mesh pass, not frame time, total VRAM or driver calls.
test("plaza stays within its opening mesh budget and can sleep again after an observatory visit", (t) => {
  for (const key of ["document", "Path2D"]) {
    const original = Object.getOwnPropertyDescriptor(global, key);
    t.after(() => {
      if (original) Object.defineProperty(global, key, original);
      else delete global[key];
    });
  }
  const T = require("three"),
    noop = () => {},
    gradient = () => ({ addColorStop: noop });
  function paper() {
    const canvas = { width: 1, height: 1 };
    const ctx = new Proxy(
      {
        canvas,
        measureText: (s) => ({ width: String(s).length * 7 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createConicGradient: gradient,
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      },
      { get: (object, key) => object[key] ?? noop },
    );
    canvas.getContext = () => ctx;
    return canvas;
  }
  global.document = { createElement: paper };
  global.Path2D = class {
    constructor() {
      return new Proxy(this, { get: () => noop });
    }
  };
  t.mock.method(T.TextureLoader.prototype, "load", () => new T.Texture());
  const lib = (n) => require("./.compiled/" + n);
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(53, 16 / 9, 0.1, 200);
  const city = lib("plaza").plaza(
    scene,
    cam,
    { ...lib("movement").spawn },
    "day",
    lib("walk-options").defaults,
    {},
    false,
    noop,
    noop,
    6,
  );
  const session = lib("chess-session").chessSession(
    scene,
    cam,
    { play: noop },
    noop,
    noop,
    noop,
  );
  city.render(0, 0, false);
  session.nearby(cam);

  t.after(() => {
    session.dispose();
    lib("parts").disposeScene(scene);
  });
  function estimate(view) {
    scene.updateMatrixWorld(true);
    view.updateMatrixWorld(true);
    scene.onBeforeRender(null, scene, view);
    const f = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        view.projectionMatrix,
        view.matrixWorldInverse,
      ),
    );
    let draws = 0,
      tris = 0,
      bytes = 0;
    const seen = new Set();
    scene.traverseVisible((o) => {
      if (!o.isMesh || (o.frustumCulled && !f.intersectsObject(o))) return;
      const g = o.geometry;
      const n = Array.isArray(o.material)
        ? g.groups.reduce((s, p) => s + p.count, 0)
        : Math.min(g.drawRange.count, (g.index ?? g.attributes.position).count);
      draws += Array.isArray(o.material) ? g.groups.length : 1;
      tris += (n / 3) * (o.isInstancedMesh ? o.count : 1);
      for (const a of [
        ...Object.values(g.attributes),
        g.index,
        ...Object.values(g.morphAttributes).flat(),
        o.instanceMatrix,
        o.instanceColor,
      ])
        if (a && !seen.has(a)) {
          seen.add(a);
          bytes += a.array.byteLength;
        }
    });
    return { draws, tris, bytes };
  }

  function checkOpening() {
    const { draws, tris, bytes } = estimate(cam);
    assert.ok(
      draws > 0 && draws <= (cam.aspect > 1 ? 86 : 68),
      "visible mesh draws " + draws,
    );
    assert.ok(
      tris > 0 && tris <= (cam.aspect > 1 ? 144000 : 92000),
      "triangles " + tris,
    );
    assert.ok(bytes > 0 && bytes <= 4100000, "visible geometry bytes " + bytes);
    assert.equal(city.moving(), false);
    assert.equal(scene.getObjectsByProperty("isPointLight", true).length, 1);
  }
  checkOpening();
  cam.aspect = 9 / 16;
  cam.updateProjectionMatrix();
  checkOpening();
  const pose = { ...city.walker.pose };
  const room = city.visitRoom("sky", undefined, () => []);
  try {
    room.path.skip();
    const view = room.render(100, 1 / 60, true);
    assert.ok(estimate(view).draws > 0);
    assert.equal(scene.getObjectsByProperty("isPointLight", true).length, 1);
    room.path.exit();
    room.render(200, 1 / 60, true);
  } finally {
    room.dispose();
  }
  city.render(0, 244, true);
  session.nearby(cam);
  assert.deepEqual(city.walker.pose, pose);
  checkOpening();
});
