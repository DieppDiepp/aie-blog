const assert = require("node:assert/strict");
const test = require("node:test");
const T = require("three");
const {
  Daylight,
  cyclePeriod,
  recallPeriod,
  rememberPeriod,
} = require("./.compiled/daylight.js");
const { stationLight } = require("./.compiled/station-light");
const { plazaProbe } = require("./.compiled/gloaming");
const { foundryProbe } = require("./.compiled/foundry-light");
const { lanterns } = require("./.compiled/lanterns.js");
const { disposeScene } = require("./.compiled/parts.js");

test("station solids share the filtered probe without changing cutouts or shadow programs", () => {
  const { stationProbe } = require("./.compiled/probe-sampling");
  const { plazaSun } = require("./.compiled/sun-pass");
  const { railBounce, wellRail } = require("./.compiled/well-rail");
  const { deck } = require("./.compiled/plaza-deck");
  const land = new T.Group();
  const map = new T.Texture();
  const stone = new T.DataTexture();
  const ground = deck(land, stone, { uniforms: {} }, () => map);
  const wall = new T.MeshStandardMaterial();
  const sign = new T.MeshBasicMaterial();
  const sun = plazaSun({}, land, ground, new T.Vector3(-16, 24, -9), false);
  sun.receive(ground, "ground");
  sun.receive(wall, "wall");
  sun.receive(sign, "leaf");
  function compile(material, src) {
    const shader = { ...src, uniforms: {} };
    material.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.plazaDepth.value, sun.shadeMap);
    assert.ok(!shader.vertexShader.includes("probeTap("));
    return shader.fragmentShader;
  }
  const tile = compile(ground, T.ShaderLib.standard);
  const facade = compile(wall, T.ShaderLib.standard);
  for (const shader of [tile, facade]) {
    assert.ok(shader.includes(stationProbe));
    assert.equal(shader.match(/vec2 probeFace\(/g)?.length, 1);
    assert.ok(shader.indexOf("#include <cube_uv_reflection_fragment>") < shader.indexOf(stationProbe));
  }
  assert.ok(!compile(sign, T.ShaderLib.basic).includes(stationProbe));
  assert.ok(tile.includes(railBounce) && !facade.includes(railBounce));
  assert.doesNotMatch(railBounce, /uniform\s+sampler|\btexture\w*\(/);
  assert.equal(wellRail.posts, 24);
  assert.ok(wellRail.radius < wellRail.lamp && wellRail.lamp < 5);
  assert.ok(tile.indexOf("outgoingLight+=railBounce(") < tile.indexOf("blocked=plazaLight()"));
  for (const mesh of land.children) mesh.geometry.dispose();
  for (const item of [map, stone, ground, wall, sign]) item.dispose();
});

test("a failed HDR filter releases its source and temporary targets", (t) => {
  let disposed = 0;
  const source = plazaProbe();
  source.addEventListener("dispose", () => disposed++);
  t.mock.method(T.PMREMGenerator.prototype, "fromEquirectangular", () => {
    throw new Error("filter failed");
  });
  const release = t.mock.method(
    T.PMREMGenerator.prototype,
    "dispose",
    () => {},
  );
  assert.throws(
    () =>
      stationLight({ compile() {}, extensions: { has: () => true } }, source),
    /filter failed/,
  );
  assert.equal(disposed, 1);
  assert.equal(release.mock.callCount(), 1);
});

for (const probe of [plazaProbe, foundryProbe]) {
  test(
    probe.name + " retains highlights on WebGL2 without floating-point targets",
    (t) => {
      t.mock.method(T.PMREMGenerator.prototype, "fromEquirectangular", () =>
        assert.fail("requires floating-point targets"),
      );
      const input = probe();
      let sources = 0,
        outputs = 0;
      input.addEventListener("dispose", () => sources++);
      const light = stationLight({ extensions: { has: () => false } }, input);
      const { texture } = light;
      texture.addEventListener("dispose", () => outputs++);
      assert.equal(sources, 1);
      assert.equal(texture.mapping, T.CubeUVReflectionMapping);
      assert.equal(texture.format, T.RGBFormat);
      assert.equal(texture.type, T.UnsignedInt5999Type);
      assert.equal(texture.minFilter, T.LinearFilter);
      assert.equal(texture.magFilter, T.LinearFilter);
      const { data, width, height } = texture.image;
      assert.deepEqual([width, height, data.byteLength], [336, 128, 172032]);
      function sample(x, y) {
        const v = data[y * width + x];
        return [0, 9, 18].map(
          (shift) => ((v >>> shift) & 511) * 2 ** ((v >>> 27) - 24),
        );
      }
      if (probe === plazaProbe) {
        const sky = sample(48, 16),
          floor = sample(48, 48);
        assert.ok(sky[2] > sky[0] && floor[0] > floor[2]);
      }
      // Average linear radiance per bank from the full floating-point filter.
      // Compare interiors only, but require every gutter to contain light too.
      const reference =
        probe === plazaProbe
          ? [0.681, 0.684, 0.689, 0.697, 0.71, 0.715, 0.716, 0.721]
          : [0.636, 0.636, 0.639, 0.633, 0.617, 0.607, 0.604, 0.601];
      let peak = Infinity;
      for (let bank = 0; bank < 8; bank++) {
        const size = bank ? 16 : 32;
        let sum = 0,
          high = 0;
        for (let face = 0; face < 6; face++) {
          const left = (bank ? 48 * (bank - 1) : 0) + (face % 3) * size;
          const top = (bank ? 64 : 0) + (face < 3 ? 0 : size);
          for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
              const rgb = sample(left + x, top + y);
              assert.ok(rgb.every((k) => k > 0 && k < 64));
              if (!x || !y || x === size - 1 || y === size - 1) continue;
              sum += rgb[0] + rgb[1] + rgb[2];
              high = Math.max(high, ...rgb);
            }
        }
        assert.ok(
          Math.abs(sum / (18 * (size - 2) ** 2) - reference[bank]) < 0.025,
        );
        assert.ok(high < peak);
        if (!bank) assert.ok(high > (probe === plazaProbe ? 30 : 4));
        peak = high;
      }
      assert.equal(outputs, 0);
      light.dispose();
      assert.equal(outputs, 1);
    },
  );
}

test("the plaza filters a compact outdoor probe with warm ground and a bright sky", () => {
  const probe = plazaProbe();
  const { width, height, data } = probe.image;
  assert.equal(data.byteLength, 256 * 128 * 8);
  assert.equal(probe.mapping, T.EquirectangularReflectionMapping);
  assert.equal(probe.type, T.HalfFloatType);
  const sample = (x, y) =>
    [0, 1, 2].map((c) =>
      T.DataUtils.fromHalfFloat(data[(y * width + x) * 4 + c]),
    );
  const sky = sample(0, height - 1),
    floor = sample(0, 0);
  assert.ok(sky[2] > sky[0] && floor[0] > floor[2]);
  let max = 0;
  for (const v of data) {
    const f = T.DataUtils.fromHalfFloat(v);
    assert.ok(Number.isFinite(f) && f >= 0);
    max = Math.max(max, f);
  }
  assert.ok(max > 30 && max < 70);
  probe.dispose();
});
test("daylight morphs by wall time, is continuous on reversal, and sleeps after settling", () => {
  let trace = [];
  const time = new Daylight("day", (a, b) => trace.push([a, b]));
  assert.deepEqual(trace, [[0, 0]]);
  time.choose("dusk");
  time.advance(0.46, false);
  assert.deepEqual(trace.at(-1), [0.5, 0]);
  time.choose("night");
  time.advance(0, false);
  assert.deepEqual(trace.at(-1), [0.5, 0]);
  time.advance(0.46, false);
  assert.deepEqual(trace.at(-1), [0.25, 0.5]);
  time.advance(0.46, false);
  assert.deepEqual(trace.at(-1), [0, 1]);
  assert.equal(time.moving, false);
  const count = trace.length;
  time.choose("night");
  time.advance(1, false);
  assert.equal(trace.length, count);
  time.choose("day");
  time.advance(0, true);
  assert.deepEqual(trace.at(-1), [0, 0]);
  assert.equal(time.moving, false);
  for (const fps of [24, 60, 90, 144]) {
    const light = new Daylight("night", (a, b) => trace.push([a, b]));
    light.choose("day");
    for (let j = 0; j < fps; j++) light.advance(1 / fps, false);
    assert.equal(light.moving, false);
    assert.deepEqual(trace.at(-1), [0, 0]);
  }
  assert.ok(trace.every(([a, b]) => a >= 0 && b >= 0 && a + b <= 1.00000001));
});
test("cycle survives blocked or malformed storage without mutating unrelated settings", (t) => {
  const cached = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (cached) Object.defineProperty(globalThis, "localStorage", cached);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("denied");
    },
  });
  assert.equal(recallPeriod(), "day");
  assert.doesNotThrow(() => rememberPeriod("night"));
  const data = new Map([
    ["aie.plaza.light.v1", "toString"],
    ["aie.muted", "true"],
  ]);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) },
  });
  assert.equal(recallPeriod(), "day");
  for (const expected of ["dusk", "night", "day"]) {
    rememberPeriod(cyclePeriod(recallPeriod()));
    assert.equal(recallPeriod(), expected);
  }
  assert.equal(data.get("aie.muted"), "true");
});
test("opposite well lamps share one fixed glint at the height of the glass", (t) => {
  const { wellRail } = require("./.compiled/well-rail");
  const scene = new T.Scene();
  t.after(() => disposeScene(scene));
  const glow = lanterns(scene);
  const [{ geometry, material }] = scene.children;
  const { fixture, radiance } = geometry.attributes;
  assert.ok(material.depthTest && !material.depthWrite);
  assert.ok(geometry.instanceCount <= 167);
  const ports = [];
  for (let i = 0; i < fixture.count; i++) {
    const x = fixture.getX(i), z = fixture.getZ(i);
    // Catch stale free-floating halos even if they retain a setback.
    if (Math.abs(Math.hypot(x, z) - wellRail.lamp) > 0.1) continue;
    assert.equal(radiance.getW(i), 0);
    assert.ok(Math.abs(fixture.getY(i) - wellRail.lampY) < 1e-6);
    assert.ok(fixture.getW(i) <= 0.421);
    ports.push(new T.Vector2(x, z));
  }
  assert.equal(ports.length * 2, wellRail.posts);
  for (let i = 0; i < wellRail.posts; i++) {
    const a = 2 * Math.PI * i / wellRail.posts;
    const target = new T.Vector2(Math.sin(a), Math.cos(a)).multiplyScalar(wellRail.lamp);
    const opposite = target.clone().negate();
    const matches = ports.filter((p) => Math.min(p.distanceTo(target), p.distanceTo(opposite)) < 1e-5);
    assert.equal(matches.length, 1, `missing or doubled port ${i}`);
  }
  glow(0, 1);
  glow.advance(1, false);
  glow(1, 0);
  assert.equal(fixture.version, 0);
  assert.equal(radiance.version, 0);
});

test("the lit promenade has one batch, skips daytime, and releases its light map", () => {
  const scene = new T.Scene();
  const glow = lanterns(scene);
  const mesh = scene.children[0];
  assert.equal(scene.children.length, 1);
  const g = mesh.geometry;
  assert.ok(g.isInstancedBufferGeometry && g.instanceCount >= 24);
  const bytes = Object.values(g.attributes).reduce(
    (total, a) => total + a.array.byteLength,
    g.index.array.byteLength,
  );
  assert.ok(bytes < 4096);
  glow(0, 0);
  assert.equal(mesh.visible, false);
  glow(1, 0);
  assert.equal(mesh.visible, true);
  glow(0, 1);
  assert.equal(mesh.visible, true);
  glow.advance(0.1, false);
  const elapsed = mesh.material.uniforms.drift.value;
  assert.ok(elapsed > 0);
  glow.advance(0.18, true);
  assert.equal(mesh.material.uniforms.drift.value, elapsed);
  glow(0, 0);
  glow.advance(0.1, false);
  assert.equal(mesh.material.uniforms.drift.value, elapsed);
  let releases = 0;
  const map = new T.Texture();
  map.addEventListener("dispose", () => releases++);
  const material = new T.MeshStandardMaterial({ emissiveMap: map });
  scene.add(
    new T.Mesh(new T.PlaneGeometry(), material),
    new T.Mesh(new T.PlaneGeometry(), material),
  );
  disposeScene(scene);
  assert.equal(releases, 1);
});

const { Viewfinder } = require("./.compiled/viewfinder.js");
const { zones } = require("./.compiled/zones.js");
const { landing } = require("./.compiled/atlas.js");

test("photo orbit keeps the original lens and gameplay camera intact", () => {
  const camera = new T.PerspectiveCamera(53, 1.55, 0.1, 200);
  camera.position.set(0, 2, 17);
  camera.lookAt(0, 1.66, 10);
  const original = camera.clone();
  const target = new T.Vector3(0, 1.66, 10);
  const photo = new Viewfinder(camera, target, 6.95, 0.074);
  const start = photo.place(1.55).position.clone();
  photo.zoom(999);
  assert.equal(photo.camera.zoom, 2.8);
  photo.zoom(0.001);
  assert.equal(photo.camera.zoom, 0.66);
  photo.zoom(NaN);
  photo.rotate(Infinity, NaN);
  assert.deepEqual(photo.place(0.56).position, start);
  photo.rotate(100, 80);
  assert.ok(start.distanceTo(photo.place(2).position) > 1);
  assert.equal(photo.camera.aspect, 2);
  photo.reset();
  assert.equal(photo.camera.zoom, 1);
  assert.deepEqual(photo.place(1.55).position, start);
  assert.ok(original.position.equals(camera.position));
  assert.ok(original.quaternion.equals(camera.quaternion));
  assert.ok(original.projectionMatrix.equals(camera.projectionMatrix));
});
test("portrait starts facing the lens even for a half-turn, sharing art without turning the walker", () => {
  const { explorer } = require("./.compiled/visitorModel.js");
  const rig = explorer(new T.Group());
  rig.body.position.set(0, -0.069, 12);
  rig.torso.position.y = 1;
  const camera = new T.PerspectiveCamera(53, 1.5, 0.1, 200);
  camera.position.set(0, 2, 19);
  for (const yaw of [Math.PI, -Math.PI, 2, 0]) {
    rig.body.rotation.y = yaw;
    const before = rig.body.quaternion.clone();
    const photo = new Viewfinder(
      camera,
      new T.Vector3(0, 1.66, 12),
      7,
      0.1,
      rig,
    );
    photo.subject = false;
    photo.zoom(1.5);
    photo.rotate(42, 19);
    const start = photo.place(1.5).position.clone();
    photo.togglePortrait();
    const { sitter } = photo.portrait;
    assert.notEqual(sitter, rig.body);
    const mesh = sitter.getObjectByProperty("geometry", rig.face.geometry);
    assert.equal(mesh.material, rig.face.material);
    assert.notEqual(mesh, rig.face);
    for (const aspect of [1.5, 390 / 844]) {
      const lens = photo.place(aspect);
      const toCamera = lens.position
        .clone()
        .sub(sitter.position)
        .setY(0)
        .normalize();
      const facing = sitter.getWorldDirection(new T.Vector3());
      assert.ok(
        facing.dot(toCamera) > 0.95,
        "starting portrait must face viewer",
      );
      for (const y of [0.024, 0.38]) {
        const point = mesh
          .localToWorld(new T.Vector3(0, y, 0.09))
          .project(lens);
        assert.ok(
          Math.abs(point.x) < 0.4 && Math.abs(point.y) < 0.94,
          "chin and hair fit",
        );
      }
    }
    photo.rotate(177, 8);
    photo.zoom(999);
    photo.place(1.5);
    assert.equal(photo.magnification, 2.4);
    assert.ok(sitter.getWorldDirection(new T.Vector3()).x > 0.95);
    assert.ok(rig.body.quaternion.equals(before));
    photo.reset();
    assert.equal(photo.magnification, 1);
    photo.togglePortrait();
    assert.equal(photo.subject, false);
    assert.equal(photo.magnification, 1.5);
    assert.deepEqual(photo.place(1.5).position, start);
  }
});

test("portrait lens finds open space at walls and around the deck rim", () => {
  const { cameraEdge, perimeter } = require("./.compiled/deck-bounds.js");
  const camera = new T.PerspectiveCamera(53, 1.55, 0.1, 200);
  const body = new T.Group(),
    head = new T.Group();
  body.add(head);
  head.position.y = 1.56;
  for (const zone of [...zones, { x: 0, z: 0, radius: perimeter }]) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const ux = Math.sin(a),
        uz = Math.cos(a);
      const radius = zone.radius;
      const x = zone.x + ux * radius,
        z = zone.z + uz * radius;
      if (Math.hypot(x, z) > perimeter + 0.001) continue;
      body.position.set(x, 0, z);
      const sign = radius === perimeter ? 1 : -1;
      camera.position.set(x + sign * ux, 2, z + sign * uz);
      const photo = new Viewfinder(camera, new T.Vector3(x, 1.6, z), 7, 0.1, {
        body,
        head,
      });
      photo.togglePortrait();
      for (let turn = 0; turn < 8; turn++) {
        photo.rotate(88, 10);
        const eye = photo.place(0.55).position;
        assert.ok(Math.hypot(x - eye.x, z - eye.z) > 1.58);
        assert.ok(Math.hypot(eye.x, eye.z) < cameraEdge + 0.001);
        for (const other of zones)
          assert.ok(
            Math.hypot(eye.x - other.x, eye.z - other.z) > other.radius - 0.121,
          );
      }
    }
  }
});
test("photographs from each arrival pad stay above the floor and clear of every exterior", () => {
  const camera = new T.PerspectiveCamera(53, 1.55, 0.1, 200);
  for (const zone of zones) {
    const { x, z } = landing(zone);
    camera.position.set(x, 2, z + 7);
    const photo = new Viewfinder(camera, new T.Vector3(x, 1.66, z), 7, 0.1);
    for (let i = 0; i < 144; i++) {
      photo.rotate((2 * Math.PI) / (72 * 0.006), i < 72 ? -100 : 100);
      const pos = photo.place(1.6).position;
      assert.ok(pos.y >= 0.419);
      assert.ok(
        Math.hypot(pos.x, pos.z) <
          require("./.compiled/deck-bounds.js").cameraEdge + 0.001,
      );
      for (const other of zones)
        assert.ok(
          Math.hypot(pos.x - other.x, pos.z - other.z) > other.radius - 0.121,
          zone.id + " / " + other.id,
        );
    }
  }
});

test("the well camera clears the moving rings, gallery ribs and rear pylons, leaving the original shot intact", () => {
  const camera = new T.PerspectiveCamera(53, 1.7, 0.1, 200);
  camera.position.set(0, 2, 18);
  const photo = new Viewfinder(camera, new T.Vector3(0, 1.66, 11), 6.95, 0.147);
  photo.rotate(12, 10);
  photo.zoom(1.34);
  photo.subject = false;
  const original = photo.place(1.7).clone();
  photo.toggleWell();
  const well = photo.well;
  for (const aspect of [0.42, 1, 1.91]) {
    for (const turn of [-2000, 250, 250, 2000]) {
      photo.rotate(turn, 0);
      for (let i = 0; i <= 100; i++) {
        well.descend(i / 100);
        const lens = photo.place(aspect);
        const { x, y, z } = lens.position;
        assert.ok(lens.projectionMatrix.elements.every(Number.isFinite));
        assert.ok(z > 0 && Math.hypot(x, z) > 1.85);
        if (y < 1.3) assert.ok(Math.hypot(x, z) < 2.58);
        if (i === 100) assert.ok(y < -3 && y > -4);
      }
    }
  }
  photo.rotate(0, 1e4);
  well.descend(NaN);
  assert.equal(well.descent, 1);
  photo.zoom(1.24);
  photo.toggleWell();
  assert.equal(photo.subject, false);
  const restored = photo.place(1.7);
  assert.equal(restored.zoom, 1.34);
  assert.ok(restored.position.equals(original.position));
  assert.ok(restored.quaternion.equals(original.quaternion));
  photo.toggleWell();
  assert.equal(photo.magnification, 1.24);
  photo.reset();
  assert.equal(well.descent, 0);
  assert.equal(photo.magnification, 1);
});
