const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { partition, plazaBatches } = require("./.compiled/plaza-batches.js");
const { shadeStructure } = require("./.compiled/plaza-shade.js");
const { nightDeck } = require("./.compiled/gloaming.js");
const { lampRadius, deckRadius } = require("./.compiled/deck-bounds.js");
const {
  group,
  box,
  metal,
  bake,
  disposeScene,
} = require("./.compiled/parts.js");
test("the well skips island shading without losing bridge triangles, sunlight or the night atlas", () => {
  const { courtSurface, deck } = require("./.compiled/plaza-deck");
  const { islandRadius } = require("./.compiled/deck-bounds");
  const { pavilionScale, zones } = require("./.compiled/zones");
  const { plazaSun } = require("./.compiled/sun-pass");
  const { pavilionLight } = require("./.compiled/pavilion-light");
  const land = new T.Group(),
    stone = new T.DataTexture();
  const water = { uniforms: { springStand: { value: new Float32Array(64) } } };
  const floor = deck(land, stone, water, () => new T.Texture());
  bake(land, "compact");
  const cull = plazaBatches(land);
  const sun = plazaSun({}, land, floor, new T.Vector3(-16, 24, -9), false);
  floor.emissiveMap = new T.Texture();
  pavilionLight().bind(land);
  const split = courtSurface(land, floor);
  const mesh = land.children[0],
    { index, attributes, groups } = mesh.geometry;
  const [island, court] = mesh.material;
  assert.equal(island, floor);
  assert.notEqual(court.customProgramCacheKey(), floor.customProgramCacheKey());
  assert.equal(court.map, floor.map);
  assert.equal(court.emissiveMap, floor.emissiveMap);
  assert.equal(court.color, floor.color);
  for (const power of [0.26, 0.81, 0]) {
    floor.emissiveIntensity = power;
    court.onBeforeRender();
    assert.equal(court.emissiveIntensity, power);
  }
  function program(material) {
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.strata.value, stone);
    assert.equal(shader.uniforms.plazaDepth.value, sun.shadeMap);
    assert.match(shader.fragmentShader, /outgoingLight\+=railBounce\(/);
    return shader;
  }
  const full = program(floor),
    inner = program(court);
  assert.equal(full.uniforms.roomLamp, inner.uniforms.roomLamp);
  assert.equal(full.uniforms.springStand, water.uniforms.springStand);
  assert.equal(inner.uniforms.springStand, undefined);
  assert.match(inner.fragmentShader, /#define STATION_COURT/);
  assert.doesNotMatch(
    inner.fragmentShader,
    /float coveDepth\(|vec3 springLight\(|vec2 walkwayAxis\(/,
  );
  assert.match(full.fragmentShader, /float coveDepth\(/);

  // Compare all indices across cuts, including reusing a span for the
  // other material, the reverse trip and a lens with no visible floor.
  const lens = new T.PerspectiveCamera(54, 1.6, 0.05, 210);
  const { uv } = attributes;
  const { x, z } = zones.find((site) => site.id === "lab");
  const safe =
    Math.hypot(x, z) -
    Math.max(islandRadius + 0.6, Math.sqrt(110) * pavilionScale);
  const prefixes = new Set();
  let crossed = false;
  for (const [cx, cy, cz, tx, ty, tz] of [
    [0, 125, 1, 0, 0, 0],
    [52, 3, 37, 59, 0, 40],
    [0, 5, 1, 0, 9, 0],
    [14, 2, 10, 1, 0, 0],
    [-53, 3, -36, -44, 0, -31],
    [0, 125, 1, 0, 0, 0],
  ]) {
    lens.position.set(cx, cy, cz);
    lens.lookAt(tx, ty, tz);
    lens.updateMatrixWorld();
    assert.ok(cull(lens));
    const ranges = groups.map(({ start, count }) => [start, start + count]);
    split();
    assert.equal(cull(lens), false);
    assert.ok(groups.length <= ranges.length + 1);
    crossed ||= groups.length > ranges.length;
    prefixes.add(groups[0]?.materialIndex);
    let j = 0;
    for (const [first, last] of ranges) {
      let cursor = first;
      while (cursor < last) {
        const { start, count, materialIndex } = groups[j++];
        assert.equal(start, cursor);
        assert.ok(count > 0 && count % 3 === 0);
        if (materialIndex === 1) {
          for (let k = start; k < start + count; k++) {
            const v = index.getX(k);
            assert.ok(
              Math.hypot(uv.getX(v) - 0.5, uv.getY(v) - 0.5) * 2 * deckRadius <
                safe,
            );
          }
        } else {
          assert.equal(materialIndex, 0);
          assert.ok(start >= 3 * 128, "the well ring uses the light program");
        }
        cursor += count;
      }
      assert.equal(cursor, last);
    }
    assert.equal(j, groups.length);
  }
  assert.ok(crossed);
  assert.deepEqual(prefixes, new Set([0, 1, undefined]));
  const freed = [];
  for (const item of [floor, court, floor.map, floor.emissiveMap])
    item.addEventListener("dispose", () => freed.push(item));
  disposeScene(land);
  stone.dispose();
  assert.equal(new Set(freed).size, 4);
  assert.equal(freed.length, 4);
});

test("both masonry and brushed metal reuse the atlas and gate fine relief by depth", () => {
  const { limestone, patina } = require("./.compiled/limestone");
  const stone = limestone(null);
  for (const metal of [true, false]) {
    const material = new T.MeshStandardMaterial();
    patina(material, stone, metal);
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader, {});
    assert.deepEqual(Object.keys(shader.uniforms), ["strata", "brushedMetal"]);
    assert.equal(shader.uniforms.brushedMetal.value, metal);
    assert.equal(shader.uniforms.strata.value, stone);
    assert.match(
      shader.fragmentShader,
      /smoothstep\(9\.,26\.,vViewPosition.z\)/,
    );
    const source = shader.fragmentShader;
    assert.ok(source.indexOf("dFdx(fineUV)") < source.indexOf("if(detail>0.)"));
    assert.match(source, /if\(detail>0\.\)\{\s*vec4 grain=textureGrad/);
    assert.equal(source.split("textureGrad(strata,").length, 2);
    assert.match(source, /brushedMetal \? grain\.a-\.54 : grain\.r-\.5/);
    assert.ok(shader.fragmentShader.includes("normal=normalize(normal-detail"));
  }
});
test("the plaza links one wall finish while keeping separate stone and metal settings", () => {
  const { patina } = require("./.compiled/limestone");
  const { pavilionLight } = require("./.compiled/pavilion-light");
  const { plazaSun } = require("./.compiled/sun-pass");
  const land = new T.Group(), stone = new T.DataTexture();
  const floor = new T.MeshStandardMaterial();
  const walls = [true, false].map((metal) => {
    const m = new T.MeshStandardMaterial({ vertexColors: true });
    patina(m, stone, metal);
    land.add(new T.Mesh(new T.BufferGeometry(), m));
    return m;
  });
  const sun = plazaSun({}, land, floor, new T.Vector3(-16, 24, -9), false);
  pavilionLight().bind(land);
  const shaders = walls.map((wall) => {
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    wall.onBeforeCompile(shader, {});
    return shader;
  });
  assert.equal(walls[0].customProgramCacheKey(), walls[1].customProgramCacheKey());
  assert.equal(shaders[0].vertexShader, shaders[1].vertexShader);
  assert.equal(shaders[0].fragmentShader, shaders[1].fragmentShader);
  assert.deepEqual(shaders.map((s) => s.uniforms.brushedMetal.value), [true, false]);
  for (const { uniforms } of shaders) {
    assert.equal(uniforms.strata.value, stone);
    assert.equal(uniforms.plazaDepth.value, sun.shadeMap);
    assert.equal(uniforms.roomLamp, shaders[0].uniforms.roomLamp);
  }
  floor.dispose();
  stone.dispose();
  disposeScene(land);
});

test("late concert casework and the original island batches cull finite lamps before attenuation", (t) => {
  const { pavilionLight } = require("./.compiled/pavilion-light");
  const { plazaSun } = require("./.compiled/sun-pass");
  const scene = new T.Scene();
  const floor = new T.MeshStandardMaterial();
  const sun = plazaSun({}, new T.Group(), floor, new T.Vector3(-16, 24, -9), false);
  const lamp = pavilionLight();
  const vista = require("./.compiled/piano-vista").pianoVista(scene).caster;
  sun.receive(vista.material, "wall");
  lamp.bind(scene);
  const { lacquer } = require("./.compiled/grand-piano").grandPiano(scene, 8.6, 15.2);
  t.after(() => {
    floor.dispose();
    disposeScene(scene);
  });
  sun.receive(lacquer, "wall");
  lamp.receive(lacquer);
  lamp.bind(scene);
  const slots = [vista.material, lacquer].map((m) => {
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    m.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.plazaDepth.value, sun.shadeMap);
    const src = shader.fragmentShader;
    const select = src.indexOf("pointLight.position = roomLamp.xyz");
    const limit = src.indexOf("cutoff <= 0. || dot(gap,gap) < cutoff*cutoff");
    const power = src.indexOf("getPointLightInfo(");
    const shade = src.indexOf("if (directLight.visible) RE_Direct");
    assert.ok(select > 0 && select < limit && limit < power && power < shade);
    assert.equal(src.split("getPointLightInfo(").length, 2);
    assert.match(src.slice(power, shade), /directLight.visible = false;/);
    return shader.uniforms.roomLamp;
  });
  assert.equal(slots[0], slots[1]);
});

test("one local light slot covers every room without overlapping the core or changing the outdoor programs", () => {
  const { pavilionLight } = require("./.compiled/pavilion-light");
  const { zones } = require("./.compiled/zones");
  const { entranceYaw } = require("./.compiled/atlas");
  const scene = new T.Scene(),
    core = new T.PointLight(0xff8b14, 18, 7.8);
  core.position.set(0, 3.2, 0);
  scene.add(core);
  const copper = metal(0xb07f47);
  const oldKey = copper.customProgramCacheKey();
  const compose = (shader) => {
    shader.uniforms.worktop = { value: 1 };
  };
  copper.onBeforeCompile = compose;
  box(group(scene), copper, 0, 0, 0, 1, 1, 1);
  const lamp = pavilionLight();
  lamp.bind(scene);
  const key = copper.customProgramCacheKey();
  assert.notEqual(key, oldKey);
  function program(material) {
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader, {});
    return shader;
  }
  const shader = program(copper);
  assert.equal(shader.uniforms.worktop.value, 1);
  assert.ok(shader.fragmentShader.includes("pointLight.color = roomTint"));
  assert.equal(
    shader.fragmentShader.split("if (directLight.visible) RE_Direct").length,
    2,
  );
  const slot = shader.uniforms.roomLamp;
  const lens = new T.PerspectiveCamera();
  for (const site of zones.filter((z) => z.id !== "core")) {
    const room = group(scene, site.x, 0.42, site.z);
    room.rotation.y = entranceYaw(site);
    const print = metal(0x9673ae);
    box(room, print, 0, 1, 0, 1, 1, 1);
    lamp.enter(room);
    lamp.bind(scene);
    assert.equal(program(print).uniforms.roomLamp, slot);
    const origin = room.localToWorld(new T.Vector3(0, 2.44, 0.1));
    assert.ok(core.position.distanceTo(origin) > core.distance + slot.value.w);
    for (const yaw of [0, 1, 2, 3]) {
      lens.position.set(
        site.x + 9 * Math.cos(yaw),
        1 + yaw,
        site.z + 9 * Math.sin(yaw),
      );
      lens.lookAt(origin);
      lens.updateMatrixWorld();
      lamp.view(lens);
      const world = new T.Vector3()
        .copy(slot.value)
        .applyMatrix4(lens.matrixWorld);
      assert.ok(origin.distanceTo(world) < 1e-5);
      assert.equal(slot.value.w, 5.5);
    }
    assert.equal(copper.customProgramCacheKey(), key);
    assert.equal(program(copper).fragmentShader, shader.fragmentShader);
    assert.equal(scene.getObjectsByProperty("isPointLight", true).length, 1);
    assert.equal(shader.uniforms.roomTint.value.r, 3.6);
    lamp.fade(0.25);
    assert.equal(shader.uniforms.roomTint.value.r, 0.9);
    lamp.leave();
    lamp.view(lens);
    assert.equal(slot.value.w, 0);
  }
  disposeScene(scene);
});

test("133 metre island batches keep millimetre precision and share the packed plaza layout", () => {
  const { packPosition } = require("./.compiled/plaza-batches.js");
  const g = new T.CylinderGeometry(66.5, 66.5, 18, 96);
  g.translate(4, 3, -6);
  const mesh = new T.Mesh(g, metal(0x958675));
  const original = g.attributes.position.clone();
  packPosition(mesh);
  assert.ok(g.attributes.position.array instanceof Int16Array);
  const p = new T.Vector3(),
    delta = new T.Vector3();
  for (let i = 0; i < original.count; i++) {
    p.fromBufferAttribute(g.attributes.position, i).applyMatrix4(mesh.matrix);
    delta.fromBufferAttribute(original, i).sub(p);
    assert.ok(
      Math.max(Math.abs(delta.x), Math.abs(delta.y), Math.abs(delta.z)) <=
        0.0011,
    );
  }
  disposeScene(mesh);
});

test("packed island bounds are ready before the first view and contain every decoded vertex", () => {
  const { packPosition } = require("./.compiled/plaza-batches");
  for (const g of [
    new T.CylinderGeometry(66.5, 66.5, 18, 96).translate(4, 3, -6),
    new T.BoxGeometry(2, 1, 0.5, 8, 8, 8),
    new T.PlaneGeometry(12, 3, 28, 28).rotateY(0.37).translate(18, 0, -34),
  ]) {
    const mesh = new T.Mesh(g, metal(0x958675));
    g.computeBoundingSphere();
    packPosition(mesh);
    const box = g.boundingBox,
      sphere = g.boundingSphere;
    assert.ok(box && sphere && g.attributes.position.normalized);
    const p = new T.Vector3();
    for (let j = 0; j < g.attributes.position.count; j++) {
      p.fromBufferAttribute(g.attributes.position, j);
      assert.ok(box.containsPoint(p));
      assert.ok(sphere.containsPoint(p));
    }
    g.boundingBox = g.boundingSphere = null;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    assert.ok(sphere.center.distanceTo(g.boundingSphere.center) < 1e-12);
    assert.ok(Math.abs(sphere.radius - g.boundingSphere.radius) < 1e-12);
    assert.ok(box.min.distanceTo(g.boundingBox.min) < 1e-12);
    assert.ok(box.max.distanceTo(g.boundingBox.max) < 1e-12);
    disposeScene(mesh);
  }
});

test("sort cells conservatively across the angle seam, wide floor triangles and moving sight lines", () => {
  for (const indexed of [true, false]) {
    const geo = new T.BufferGeometry();
    const vertices = [];
    function emit(x, y, z, d) {
      vertices.push(x - d, y, z, x + d, y, z, x, y + 1, z + 0.1);
    }
    for (let i = 0; i < 150; i++) {
      let a = (i * Math.PI) / 75;
      for (const r of [
        1, 3, 4, 12, 14, 16, 20, 25, 29.99, 30.01, 34, 55, 58, 62, 65, 70, 73,
        86, 95, 101, 116,
      ])
        emit(r * Math.sin(a), 0, r * Math.cos(a), 0.23);
    }
    // East-facing triangles straddling +/- pi, on both sides of
    // the bridge cutoff and the finer facade wedges.
    for (const r of [29.9, 30.1, 58, 64.9, 65.1, 73]) {
      emit(r, 0, -0.0333334, 1);
      emit(r, 0, -0.0333332, 1);
    }
    emit(-1e-17, 0, 38, 0);
    emit(9, 2, 2, 32);
    geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    if (indexed)
      geo.setIndex(Array.from({ length: vertices.length / 3 }, (_, i) => i));
    const show = partition(geo);
    const idx = geo.index;
    assert.deepEqual(
      Array.from(idx.array).sort((a, b) => a - b),
      Array.from({ length: idx.count }, (_, i) => i),
    );
    const camera = new T.PerspectiveCamera(53, 0.58, 0.1, 170);
    const f = new T.Frustum();
    const p = new T.Vector3();
    for (let i = 0; i < 16; i++) {
      camera.setViewOffset(1000, 1000, i % 2 ? 0 : 420, 0, 580, 1000);
      camera.position.set(0, 1, 13);
      camera.lookAt(Math.sin(i) * 6, 0.5, 13 + 6 * Math.cos(i));
      camera.updateMatrixWorld();
      f.setFromProjectionMatrix(
        new T.Matrix4().multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
      show(f);
      assert.ok(geo.groups.length <= 3);
      for (let n = 0; n < idx.count; n += 3) {
        const id = idx.getX(n);
        assert.equal(idx.getX(n + 1), id + 1);
        assert.equal(idx.getX(n + 2), id + 2);
        for (let k = 0; k < 3; k++) {
          p.fromBufferAttribute(geo.attributes.position, id + k);
          if (f.containsPoint(p))
            assert.ok(
              geo.groups.some((g) => n >= g.start && n < g.start + g.count),
            );
        }
      }
      assert.equal(idx.version, 0);
    }
  }
});
test("short tails keep the rightmost visible patch, ties and gaps across block boundaries", () => {
  const { clipRanges } = require("./.compiled/plaza-batches");
  const g = new T.BufferGeometry();
  const f = new T.Frustum().setFromProjectionMatrix(new T.Matrix4());
  const check = (visible, threshold, hidden, expected) => {
    // Each patch has one triangle. The last group is only partly filled.
    const cells = Array.from({ length: 47 }, (_, i) => {
      const x = visible.includes(i) ? 0 : 3;
      return {
        start: 3 * i,
        end: 3 * i + 3,
        ceiling: i,
        box: new T.Box3(
          new T.Vector3(x, -0.1, -0.1),
          new T.Vector3(x + 0.2, 0.1, 0.1),
        ),
      };
    });
    const clip = clipRanges(g, cells, threshold);
    clip(f, hidden);
    assert.deepEqual(
      g.groups.map(({ start, count }) => [start / 3, (start + count) / 3]),
      expected,
    );
  };
  // The last visible patch may be the only hit, or precede a hidden tail.
  check([1, 2, 17, 22, 42, 44], 20, 2, [[2, 45]]);
  check([2, 26, 43], 20, 0, [
    [2, 3],
    [26, 44],
  ]);
  check([2, 26, 43], 20, 44, []);
  // Keep the earlier cuts on equal gaps. One extra hidden triangle on
  // the right instead displaces the second one, even in a partial group.
  check([0, 14, 28, 42], 1, 0, [
    [0, 1],
    [14, 15],
    [28, 43],
  ]);
  check([0, 14, 28, 43], 1, 0, [
    [0, 1],
    [14, 29],
    [43, 44],
  ]);
  check([0, 19, 40, 46], 0, 0, [
    [0, 1],
    [19, 20],
    [40, 47],
  ]);
  check([0, 19, 40, 46], 5, 40, [[40, 47]]);
  check([0, 19, 40, 46], 4, 40, [
    [40, 41],
    [46, 47],
  ]);
  g.dispose();
});

test("coarse island bounds emit the same index runs as checking every sector, including a partial final block", () => {
  const positions = [],
    indices = [],
    cells = [];
  const margin = 0.064;
  function patch(x, y, z, reach, ceiling = Infinity) {
    // Give each cell enough triangles to exercise the gap limit. An
    // outstretched face can cross an entire coast without moving its centre.
    const first = positions.length / 3,
      start = indices.length;
    positions.push(
      x - reach,
      y,
      z - 0.03,
      x + reach,
      y,
      z - 0.03,
      x,
      y - 0.16,
      z + 0.06,
    );
    for (let i = 0; i < 460 + cells.length; i++)
      indices.push(first, first + 1, first + 2);
    cells.push({ first, start, end: indices.length, ceiling });
  }
  for (const ceiling of [-4.4, -2.9, -1.4, -0.7])
    patch(0.5, ceiling - 0.04, 0.2, 0.15, ceiling);
  // The bridge band stores its 60 cells in descending angle order.
  for (let i = 0; i < 57; i++) {
    const angle = ((59.5 - i) * Math.PI) / 30;
    patch(
      -10 * Math.cos(angle),
      1 + Math.sin(i),
      10 * Math.sin(angle),
      i === 24 ? 22 : 0.34,
    );
  }
  const g = new T.BufferGeometry();
  const pos = new T.Float32BufferAttribute(positions, 3);
  g.setAttribute("position", pos);
  g.setIndex(indices);
  const clip = partition(g, margin);
  const boxes = cells.map(({ first, start }) => {
    assert.equal(g.index.getX(start), first);
    return new T.Box3()
      .setFromArray(pos.array.subarray(first * 3, first * 3 + 9))
      .expandByScalar(margin);
  });
  const camera = new T.PerspectiveCamera(53, 1, 0.1, 90);
  const f = new T.Frustum();
  const lengths = new Set();
  for (let i = 0; i < 240; i++) {
    camera.setViewOffset(1200, 800, (i % 3) * 160, 0, i % 2 ? 850 : 370, 800);
    camera.position.set(
      12 * Math.sin(0.7 * i),
      (i % 4) - 1,
      14 * Math.cos(0.7 * i),
    );
    camera.rotation.set(i % 7 === 0 ? 1.4 : -0.08, i * 0.13, 0, "YXZ");
    camera.updateMatrixWorld();
    f.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const hidden = [-Infinity, -3.7, -1.5, -0.75, 0][i % 5];
    const visible = cells.filter(
      (cell, j) => cell.ceiling >= hidden && f.intersectsBox(boxes[j]),
    );
    const expected = [];
    if (visible.length) {
      const gaps = [];
      for (let j = 1; j < visible.length; j++) {
        const from = visible[j - 1].end,
          to = visible[j].start;
        if (to > from) gaps.push({ from, to, size: to - from });
      }
      const skip = gaps
        .sort((a, b) => b.size - a.size)
        .slice(0, 2)
        .sort((a, b) => a.from - b.from);
      let cursor = visible[0].start;
      for (const gap of skip) {
        expected.push([cursor, gap.from - cursor]);
        cursor = gap.to;
      }
      expected.push([cursor, visible.at(-1).end - cursor]);
    }
    clip(f, hidden);
    assert.deepEqual(
      g.groups.map(({ start, count }) => [start, count]),
      expected,
      "view " + i,
    );
    lengths.add(expected.length);
  }
  assert.deepEqual([...lengths].sort(), [0, 1, 2, 3]);
  g.dispose();
});

test("the solid deck hides only lower galleries and releases them on descent and aerial shots", () => {
  const root = new T.Group(),
    paint = metal(0xc68125);
  for (const h of [-5.1, -3.45, -1.77, -0.84, 0.6]) {
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12;
      box(root, paint, 2.8 * Math.sin(a), h, 2.8 * Math.cos(a), 0.1, 0.12, 0.1);
    }
  }
  // Crosses the shaft boundary. Its inner corner alone cannot decide visibility.
  box(root, paint, 3, -3, 0, 2, 0.08, 0.1);
  bake(root, "compact");
  const mesh = root.children[0],
    cull = plazaBatches(root),
    g = mesh.geometry,
    idx = g.index;
  const camera = new T.PerspectiveCamera(85, 1.8, 0.1, 200);
  function count(x, y, z, near = 0.1) {
    camera.position.set(x, y, z);
    camera.near = near;
    camera.lookAt(0, -2, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    cull(camera);
    assert.equal(idx.version, 0);
    return g.groups.reduce((s, p) => s + p.count, 0) / 3;
  }
  const low = count(0, 1, 20);
  // The narrow end face (two triangles) is completely inside the shaft.
  assert.equal(low, 24 * 12 + 10);
  assert.equal(count(0, 18, 7), 121 * 12);
  assert.equal(count(0, 1, 20, 1), 121 * 12);
  assert.equal(
    count(0, 1, require("./.compiled/deck-bounds").deckRadius + 1),
    121 * 12,
  );
  assert.equal(count(0, 1, 20), low);
  // Every vertex visible through the opening must survive culling at
  // every angle. Test against the actual ray-plane intersection.
  const { deckY, deckOpening } = require("./.compiled/deck-bounds.js");
  const f = new T.Frustum(),
    v = new T.Vector3(),
    hit = new T.Vector3();
  mesh.updateMatrixWorld();
  for (let j = 0; j < 44; j++) {
    const a = j * 0.43,
      r = 22 - j * 0.5;
    count(r * Math.sin(a), j > 38 ? -1 : 1 + (j % 6) * 0.68, r * Math.cos(a));
    f.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    for (let k = 0; k < idx.count; k++) {
      v.fromBufferAttribute(g.attributes.position, idx.getX(k)).applyMatrix4(
        mesh.matrixWorld,
      );
      if (!f.containsPoint(v)) continue;
      if (v.y < deckY && camera.position.y > deckY) {
        hit.lerpVectors(
          v,
          camera.position,
          (deckY - v.y) / (camera.position.y - v.y),
        );
        if (Math.hypot(hit.x, hit.z) > deckOpening) continue;
      }
      assert.ok(
        g.groups.some((p) => k >= p.start && k < p.start + p.count),
        "missing visible corner at step " + j,
      );
    }
  }
  disposeScene(root);
});
test("the pool hides deep gallery bands on departure and restores the view down the shaft", (t) => {
  const root = new T.Group(), paint = metal(0x325775);
  t.after(() => disposeScene(root));
  for (const y of [-5.5, -3.6, -2.1, -1])
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12;
      box(root, paint, 2.8 * Math.sin(a), y, 2.8 * Math.cos(a), 0.1, 0.1, 0.1);
    }
  bake(root, "compact");
  const cull = plazaBatches(root, undefined, undefined, true);
  const mesh = root.children[0], g = mesh.geometry, index = g.index;
  root.updateMatrixWorld(true);
  const lens = new T.PerspectiveCamera(53, 16 / 9, 0.05, 200);
  const frustum = new T.Frustum(), p = new T.Vector3(), crossing = p.clone();
  function count() {
    lens.updateMatrixWorld();
    cull(lens);
    assert.equal(index.version, 0);
    return g.groups.reduce((n, group) => n + group.count, 0);
  }
  for (let turn = 0; turn < 8; turn++) {
    const a = (turn + 0.5) * Math.PI / 4;
    lens.position.set(5.08 * Math.sin(a), 8, 5.08 * Math.cos(a));
    lens.lookAt(7.8 * Math.sin(a), 0, 7.8 * Math.cos(a));
    assert.equal(count(), 0);
    lens.lookAt(0, -2, 0);
    assert.ok(count() > 0);
  }
  // Walk through the opening with a moving off-centre lens. Any visible
  // corner whose ray clears the pool rim must still be submitted.
  let visible = 0;
  for (let i = 0; i <= 60; i++) {
    lens.setViewOffset(1200, 800, (i % 4) * 100, 0, 900, 800);
    lens.position.set(0, 4 - i * 0.1, 18 - i * 0.3);
    lens.lookAt(0, -3, 0);
    count();
    frustum.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse),
    );
    for (let j = 0; j < index.count; j++) {
      p.fromBufferAttribute(g.attributes.position, index.getX(j)).applyMatrix4(mesh.matrixWorld);
      if (!frustum.containsPoint(p)) continue;
      if (lens.position.y > 0.038) {
        crossing.lerpVectors(p, lens.position, (0.038 - p.y) / (lens.position.y - p.y));
        if (Math.hypot(crossing.x, crossing.z) > 2.97) continue;
      }
      assert.ok(g.groups.some(({ start, count }) => start <= j && j < start + count));
      visible++;
    }
  }
  assert.ok(visible > 100);
});

test("clustered static geometry shares immutable buffers, packs within 2mm and switches cameras without stale ranges", () => {
  const scene = new T.Scene();
  const root = group(scene);
  const steel = metal(0xabcdee);
  const glass = metal(0xffffff);
  glass.transparent = true;
  for (let i = 0; i < 480; i++) {
    const a = (2 * Math.PI * i) / 480;
    for (const finish of [steel, glass])
      box(root, finish, 25 * Math.sin(a), 1, 25 * Math.cos(a), 0.12, 2, 0.11);
  }
  bake(root, "compact");
  const [opaque, pane] = root.children;
  const before = opaque.geometry.attributes.position;
  const order = pane.geometry.index.array.slice();
  const view = plazaBatches(root);
  const after = opaque.geometry.attributes.position;
  assert.equal(before.array.byteLength, 2 * after.array.byteLength);
  root.updateMatrixWorld();
  const v = new T.Vector3(),
    w = new T.Vector3();
  for (let i = 0; i < before.count; i++) {
    v.fromBufferAttribute(before, i);
    w.fromBufferAttribute(after, i).applyMatrix4(opaque.matrixWorld);
    assert.ok(v.distanceTo(w) < 0.002);
  }
  assert.deepEqual(pane.geometry.index.array, order);
  assert.equal(pane.material, glass);
  const camera = new T.PerspectiveCamera(50, 0.5, 0.1, 200);
  camera.position.set(0, 1, 0);
  camera.updateMatrixWorld();
  view(camera);
  assert.ok(
    pane.geometry.drawRange.count > 0 &&
      pane.geometry.drawRange.count < order.length,
  );
  assert.deepEqual(pane.geometry.index.array, order);
  const groups = opaque.geometry.groups;
  const count = () => groups.reduce((sum, g) => sum + g.count, 0);
  assert.ok(count() > 0 && count() < order.length / 3);
  const strip = groups[0];
  view(camera);
  assert.equal(groups[0], strip);
  const zoomedOut = new T.PerspectiveCamera(75, 1, 0.1, 200);
  zoomedOut.position.set(0, 60, 0);
  zoomedOut.lookAt(0, 0, 0);
  zoomedOut.updateMatrixWorld();
  view(zoomedOut);
  assert.equal(count(), order.length);
  assert.equal(pane.geometry.drawRange.count, order.length);
  view(camera);
  assert.ok(count() > 0 && count() < order.length / 3);
  camera.position.z = -35;
  camera.updateMatrixWorld();
  view(camera);
  assert.equal(count(), 0);
  const disposed = [];
  for (const m of [steel, glass])
    m.addEventListener("dispose", () => disposed.push(m));
  disposeScene(scene);
  assert.equal(new Set(disposed).size, 2);
});
test("a sight line between distant panels skips the entire glass batch even across a partial index block", () => {
  const { glazing, paneGrid, skyLighting } = require("./.compiled/glazing");
  const atlas = new T.Texture(),
    light = skyLighting(atlas, new T.Vector3(1, 0, 0));
  const mat = glazing(light),
    root = new T.Group();
  // Neither glass strip ends on the old 48-triangle boundary.
  for (const x of [-40, 40]) {
    const g = paneGrid(
      new T.SphereGeometry(
        5,
        42,
        10,
        Math.PI / 2 + Math.PI / 8,
        Math.PI * 1.75,
        0,
        Math.PI / 2,
      ),
    );
    const object = new T.Mesh(g, mat);
    object.position.set(x, 0, -32);
    root.add(object);
  }
  bake(root, "compact");
  const pane = root.children[0],
    g = pane.geometry;
  const order = g.index.array.slice(),
    uv = g.attributes.uv.array.slice();
  const cull = plazaBatches(root);
  root.updateMatrixWorld(true);
  const p = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3();
  const boxes = [];
  for (let i = 0; i < order.length; i += 3) {
    const corner = (point, j) =>
      point
        .fromBufferAttribute(g.attributes.position, order[i + j])
        .applyMatrix4(pane.matrixWorld);
    boxes.push(
      new T.Box3().setFromPoints([corner(p, 0), corner(a, 1), corner(b, 2)]),
    );
  }
  const lens = new T.Frustum(),
    vp = new T.Matrix4();
  for (const aspect of [16 / 9, 390 / 844]) {
    const eye = new T.PerspectiveCamera(42, aspect, 0.04, 160);
    for (let i = 0; i < 90; i++) {
      eye.rotation.y = (2 * Math.PI * i) / 90;
      eye.updateMatrixWorld();
      cull(eye);
      lens.setFromProjectionMatrix(
        vp.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse),
      );
      const { start, count } = g.drawRange;
      if (i === 0) assert.equal(count, 0);
      for (let k = 0; k < boxes.length; k++)
        if (lens.intersectsBox(boxes[k]))
          assert.ok(k * 3 >= start && k * 3 + 3 <= start + count);
    }
  }
  assert.deepEqual(g.index.array, order);
  assert.deepEqual(g.attributes.uv.array, uv);
  assert.equal(g.groups.length, 0);
  disposeScene(root);
  atlas.dispose();
});

test("packed shade cells preserve both sides of a word boundary and long spans crossing the grid", () => {
  const { bakeOcclusion } = require("./.compiled/occlusion");
  function shade(x, vertices, indexed) {
    const p = [x, 1.21, 0.125];
    const receiver = {
      position: new Float32Array([...p, ...p, ...p]),
      normal: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
    };
    const blocker = {
      position: new Float32Array(vertices),
      index: indexed ? new Uint16Array([0, 1, 2]) : undefined,
    };
    const [tint] = bakeOcclusion([receiver, blocker]);
    return Array.from(tint.slice(0, 3));
  }
  const left = [-0.125, 1.61, 0.125],
    right = [0.125, 1.61, 0.125];
  const span = [-33, 1.61, 0.125, 33, 1.61, 0.125, 33, 1.61, 0.25];
  // Adjacent cells 287 and 288 occupy bit 31 and bit 0 of different words.
  for (const indexed of [false, true]) {
    assert.deepEqual(
      shade(-0.125, [...left, ...left, ...left], indexed),
      [225, 228, 233],
    );
    assert.deepEqual(
      shade(0.125, [...left, ...left, ...left], indexed),
      [240, 241, 244],
    );
    assert.deepEqual(
      shade(0.125, [...left, ...right, ...right], indexed),
      [210, 214, 223],
    );
    assert.deepEqual(
      shade(7.875, [...left, ...right, ...right], indexed),
      [255, 255, 255],
    );
    assert.deepEqual(shade(0.125, span, indexed), [225, 228, 233]);
    const below = span.map((x, i) => (i % 3 === 1 ? -5 : x));
    assert.deepEqual(shade(0.125, below, indexed), [255, 255, 255]);
  }
});
test("shade preserves occupied and empty cells when the strip buffer grows twice", () => {
  const { bakeOcclusion } = require("./.compiled/occlusion");
  const receivers = [],
    blockers = [];
  // Cross two growth boundaries. Use isolated vertices so no faces can
  // accidentally fill a hole or mask an incorrectly copied strip.
  for (let z = -71.875; z < 72; z += 0.25) {
    for (let x = -71.875; x < 72; x += 8) blockers.push(x, 1.61, z);
  }
  const points = (vertices) => ({
    position: new Float32Array(vertices),
    index: new Uint16Array(0),
  });
  const normals = [];
  for (const z of [-71.625, 0.125, 71.625]) {
    for (const x of [-63.875, 0.125, 64.125]) {
      receivers.push(x, 1.21, z, x + 1, 1.21, z);
      normals.push(0, 1, 0, 0, 1, 0);
    }
  }
  const receiver = { ...points(receivers), normal: new Float32Array(normals) };
  const [tint] = bakeOcclusion([points(blockers), receiver]);
  for (let i = 0; i < tint.length; i += 6)
    assert.deepEqual(
      Array.from(tint.subarray(i, i + 6)),
      [195, 200, 212, 255, 255, 255],
    );
  assert.ok(bakeOcclusion([receiver])[0].every((c) => c === 255));
  assert.deepEqual(bakeOcclusion([points(blockers)]), []);
});
test("an empty strip still receives shade from the next Z row", () => {
  const { bakeOcclusion } = require("./.compiled/occlusion");
  const receiver = {
    position: new Float32Array([0.125, 1.61, -0.265]),
    index: new Uint16Array(0),
    normal: new Float32Array([0, 0, 1]),
  };
  // The near probe falls on an empty Z row, two rows ahead of the receiver.
  const blocker = {
    position: new Float32Array([0.125, 1.61, 0.375]),
    index: new Uint16Array(0),
  };
  const [tint] = bakeOcclusion([receiver, blocker]);
  assert.deepEqual(Array.from(tint), [231, 233, 238]);
});
test("cooler shadows in recesses preserve unshadowed paint, luminous materials and the moving palette", () => {
  const root = new T.Group();
  const paint = metal(0xcccccc);
  const lamp = metal(0xffeecc);
  box(root, paint, 0, 1, 0, 3, 2, 3);
  box(root, paint, 0, 2.42, 0, 4, 0.1, 4);
  box(root, lamp, 0, 2.6, 0, 1, 0.1, 1);
  bake(root, "compact");
  shadeStructure(root, [lamp]);
  const [mesh, bulb] = root.children;
  const colors = mesh.geometry.attributes.color;
  assert.ok(mesh.material.vertexColors);
  assert.ok(!paint.vertexColors);
  assert.equal(bulb.material, lamp);
  assert.equal(bulb.geometry.attributes.color, undefined);
  assert.ok(colors.normalized);
  assert.ok(Math.min(...colors.array) < 185);
  assert.ok(Math.max(...colors.array) > 245);
});
test("night illumination follows the current deck diameter and ring of lamps", (t) => {
  const prev = Object.getOwnPropertyDescriptor(globalThis, "document");
  t.after(() => {
    if (prev) Object.defineProperty(globalThis, "document", prev);
    else delete globalThis.document;
  });
  const scales = [],
    origins = [],
    halos = [];
  let dashes = 0;
  const ctx = new Proxy(
    {
      scale: (x, y) => scales.push([x, y]),
      translate: (x, y) => origins.push([x, y]),
      setLineDash: (pattern) => { if (pattern.length) dashes++; },
      createRadialGradient: (x, y, a, u, v, b) => {
        if (a > 1) halos.push([a, b]);
        return { addColorStop() {} };
      },
    },
    { get: (o, k) => o[k] || (() => {}) },
  );
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  const map = nightDeck();
  const { outerDrain } = require("./.compiled/court-paint");
  const { lightTrack } = require("./.compiled/stage-inlay");
  assert.equal(map.anisotropy, 1);
  assert.equal(map.image.width, 512);
  assert.equal(dashes, 0, "subpixel lamps must stay out of the coarse atlas");
  assert.deepEqual(halos, [outerDrain, lightTrack].map((r) => [r - 1, r + 1]));
  map.dispose();
  assert.deepEqual(scales[0], [256 / deckRadius, 256 / deckRadius]);
  const { stageLights } = require("./.compiled/rail-contact");
  const { lookoutLights } = require("./.compiled/lookout-border");
  for (const p of [...stageLights, ...lookoutLights])
    assert.equal(origins.filter(([x, z]) => x === p.x && z === p.z).length, 2);
  assert.equal(
    origins.filter(([x, y]) => x === 2.82 && y === lampRadius).length,
    24,
  );
});

test("the plaza keeps 16-bit occlusion inputs and uploads byte directions only for rough opaque masonry", () => {
  const land = new T.Group();
  const finishes = [metal(0x253244), metal(0xb87940, 0.65, 0.25)];
  for (const material of finishes) {
    for (let i = 0; i < 18; i++) {
      const part = box(land, material, i, 2, 0, 0.7, 1, 0.3);
      part.rotation.set(0.123 * i, 0.21 * i, 0.37 * i);
    }
  }
  bake(land, "compact");
  const [rough, gloss] = land.children.map((mesh) => mesh.geometry);
  let finish;
  const ready = shadeStructure(land, [], undefined, (surfaces, done) => {
    assert.equal(surfaces[0].normal, rough.attributes.normal.array);
    finish = done;
    return true;
  });
  const original = rough.attributes.normal;
  const glossBytes = gloss.attributes.normal.array.slice();
  plazaBatches(land, undefined, ready);
  assert.equal(rough.attributes.normal, original);
  assert.ok(original.array instanceof Int16Array);
  const before = rough.toNonIndexed();
  const tints = [rough, gloss].map((g) =>
    new Uint8Array(g.attributes.position.count * 3).fill(198),
  );
  finish(tints);
  const after = rough.toNonIndexed();
  const packed = rough.attributes.normal;
  assert.ok(packed.normalized && packed.array instanceof Int8Array);
  assert.equal(packed.array.byteLength, 3 * rough.attributes.position.count);
  assert.deepEqual(after.attributes.position.array, before.attributes.position.array);
  assert.ok(after.attributes.color.array.every((v) => v === 198));
  assert.deepEqual(gloss.attributes.normal.array, glossBytes);
  const source = new T.Vector3(), decoded = new T.Vector3();
  for (let i = 0; i < after.attributes.normal.count; i++) {
    source.fromBufferAttribute(before.attributes.normal, i);
    decoded.fromBufferAttribute(after.attributes.normal, i);
    assert.ok(source.angleTo(decoded) < T.MathUtils.degToRad(0.32));
  }
  before.dispose();
  after.dispose();
  disposeScene(land);
});

test("packed end caps keep every corner, hard normal, shadow tint and culling span after sharing centre vertices", () => {
  const {
    packPosition,
    sharePackedVertices,
    partition,
  } = require("./.compiled/plaza-batches.js");
  // Use the general Three primitive to exercise coincident cap vertices.
  const { part } = require("./.compiled/parts.js");
  const root = new T.Group(),
    paint = metal(0x958675);
  for (let i = 0; i < 12; i++) {
    const theta = (i * Math.PI) / 6;
    part(
      root,
      new T.CylinderGeometry(0.45, 0.45, 2, 24),
      paint,
      10 * Math.cos(theta),
      2,
      10 * Math.sin(theta),
    );
  }
  bake(root, "compact");
  const mesh = root.children[0],
    g = mesh.geometry;
  partition(g);
  packPosition(mesh);
  const initial = g.attributes.position.count;
  const c = new T.Uint8BufferAttribute(
    new Uint8Array(initial * 3).fill(200),
    3,
    true,
  );
  // Break one run to ensure that two otherwise equal samples with
  // different baked shadows still address distinct vertices.
  c.setXYZ(57, 0.4, 0.5, 0.6);
  g.setAttribute("color", c);
  const expanded = g.toNonIndexed(),
    n = g.index.count;
  sharePackedVertices(g);
  assert.ok(g.attributes.position.count < initial * 0.75);
  assert.equal(g.index.count, n);
  const after = g.toNonIndexed();
  for (const name of ["position", "normal", "color"])
    assert.deepEqual(
      after.attributes[name].array,
      expanded.attributes[name].array,
    );
  const count = g.attributes.position.count;
  sharePackedVertices(g);
  assert.equal(g.attributes.position.count, count);
  disposeScene(root);
});

test("packed seams share distant samples but preserve hash collisions, hard edges and mapped paint", () => {
  const { sharePackedVertices } = require("./.compiled/plaza-batches.js");
  for (const layout of ["flat", "lit", "mapped"]) {
    const g = new T.BufferGeometry();
    const p = [
      0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0, 4096, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0,
      0, 1, 0,
    ];
    g.setAttribute("position", new T.Int16BufferAttribute(p, 3, true));
    if (layout === "lit") {
      const normals = new T.Int16BufferAttribute(
        new Int16Array(p.length),
        3,
        true,
      );
      for (let i = 0; i < normals.count; i++) normals.setY(i, i === 7 ? -1 : 1);
      g.setAttribute("normal", normals);
    }
    if (layout === "mapped")
      g.setAttribute(
        "uv",
        new T.Float32BufferAttribute(new Float32Array(18), 2),
      );
    g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    g.addGroup(3, 3);
    const index = g.index;
    const before = g.toNonIndexed();
    sharePackedVertices(g);
    assert.equal(g.index, index);
    assert.deepEqual(g.groups, [{ start: 3, count: 3, materialIndex: 0 }]);
    const after = g.toNonIndexed();
    for (const [name, attr] of Object.entries(before.attributes))
      assert.deepEqual(after.attributes[name].array, attr.array);
    if (layout === "mapped") assert.equal(g.attributes.position.count, 9);
    else {
      assert.equal(g.index.getX(0), g.index.getX(3));
      assert.equal(g.index.getX(2), g.index.getX(8));
      assert.notEqual(g.index.getX(4), g.index.getX(6));
      assert.equal(g.index.getX(1) === g.index.getX(7), layout === "flat");
    }
  }
});

test("sun visibility reuses packed caster buffers, even when the walk camera hides all their groups", () => {
  const { sunSlope, sunPass } = require("./.compiled/sun-pass.js");
  const land = new T.Group(),
    floor = metal(0xf0f0f0);
  const solid = box(land, metal(0x334455), 4, 2, -1, 1, 4, 2);
  const glass = box(land, metal(0x345678), 1, 1, 1, 2, 2, 2);
  glass.material.transparent = true;
  box(land, floor, 0, 0, 0, 20, 0.03, 20);
  const leaf = new T.MeshBasicMaterial({
    map: new T.Texture(),
    alphaTest: 0.39,
  });
  const spray = box(land, leaf, 3, 3, 1, 1, 0.1, 1);
  land.updateMatrixWorld();
  solid.material = [solid.material];
  solid.geometry.clearGroups();
  const sun = new T.Vector3(-16, 24, -9);
  const slope = sunSlope(sun);
  const ground = new T.Vector2(sun.x, sun.z).addScaledVector(slope, sun.y);
  assert.ok(ground.length() < 1e-8);
  const pass = sunPass(land, floor, slope);
  const [wall, crown] = pass.scene.children;
  assert.equal(pass.scene.children.length, 2);
  assert.equal(wall.geometry, solid.geometry);
  assert.ok(wall.matrix.equals(solid.matrix));
  assert.equal(wall.frustumCulled, false);
  assert.equal(Array.isArray(wall.material), false);
  assert.equal(crown.geometry, spray.geometry);
  assert.equal(crown.material.uniforms.leaf.value, leaf.map);
  let freed = 0,
    leaked = 0;
  for (const o of [wall, crown]) {
    o.material.addEventListener("dispose", () => freed++);
    o.geometry.addEventListener("dispose", () => leaked++);
  }
  pass.release();
  assert.equal(pass.scene.children.length, 0);
  assert.equal(land.children.length, 4);
  assert.equal(freed, 2);
  assert.equal(leaked, 0);
});
test("only a multisampled plaza uses fractional leaf coverage and it keeps the authored edge threshold", () => {
  const { plazaSun } = require("./.compiled/sun-pass.js");
  for (const enabled of [true, false]) {
    const land = new T.Group(),
      floor = metal(0xaaaaaa),
      leaf = new T.MeshBasicMaterial({
        map: new T.Texture(),
        alphaTest: 0.39,
        side: T.DoubleSide,
      });
    box(land, floor, 0, 0, 0, 2, 0.1, 2);
    box(land, leaf, 1, 2, 1, 1, 1, 0.1);
    const renderer = { getContextAttributes: () => ({ antialias: enabled }) };
    plazaSun(renderer, land, floor, new T.Vector3(-16, 24, -9), false);
    const shader = { ...T.ShaderLib.basic, uniforms: {} };
    leaf.onBeforeCompile(shader, renderer);
    assert.equal(leaf.alphaToCoverage, enabled);
    assert.equal(leaf.alphaTest, 0.39);
    assert.ok(leaf.depthWrite && !leaf.transparent);
    assert.equal(
      shader.fragmentShader.includes("alphaTest-leafWidth,alphaTest+leafWidth"),
      enabled,
    );
    assert.equal(
      shader.fragmentShader.includes("#include <alphatest_fragment>"),
      !enabled,
    );
    assert.ok(!floor.alphaToCoverage);
    disposeScene(land);
  }
});
test("only direct sunlight casts the wall shadow, even with a shared room lamp", () => {
  const { pavilionLight } = require("./.compiled/pavilion-light");
  const { plazaSun } = require("./.compiled/sun-pass");
  for (const coarse of [true, false]) {
    for (const lampFirst of [true, false]) {
      const land = new T.Group();
      const wall = metal(0x777777),
        floor = metal(0xeeeeee);
      box(land, wall, 0, 3, 0, 1, 6, 1);
      box(land, floor, 0, 0, 0, 12, 0.04, 12);
      const lamp = pavilionLight();
      if (lampFirst) lamp.bind(land);
      const sun = plazaSun({}, land, floor, new T.Vector3(-16, 24, -9), coarse);
      if (!lampFirst) lamp.bind(land);
      function program(material) {
        const shader = { ...T.ShaderLib.standard, uniforms: {} };
        material.onBeforeCompile(shader, {});
        assert.equal(shader.uniforms.plazaDepth.value, sun.shadeMap);
        assert.equal(shader.uniforms.sunStrength, sun.strength);
        assert.doesNotMatch(shader.vertexShader, /sampler2DShadow/);
        assert.equal(
          shader.fragmentShader.split("pointLight.color = roomTint").length,
          2,
        );
        return shader.fragmentShader;
      }
      const facade = program(wall);
      assert.equal(facade.split("texture(plazaDepth,").length - 1, 1);
      assert.match(facade, /if\(border>=\.5\)return 0\.;/);
      const key = facade.indexOf("getDirectionalLightInfo(");
      const shade = facade.indexOf("directLight.color*=");
      assert.ok(key > 0 && shade > key);
      assert.match(facade.slice(key, shade), /#if UNROLLED_LOOP_INDEX == 0/);
      assert.ok(shade < facade.indexOf("RE_Direct(", key));
      assert.doesNotMatch(facade, /blocked=plazaLight|outgoingLight\*=/);
      const tile = program(floor);
      assert.match(tile, /blocked=plazaLight/);
      assert.equal(tile.split("texture(plazaDepth,").length - 1, coarse ? 1 : 4);
      disposeScene(land);
    }
  }
});

test("the static depth pass is lazy, survives daylight changes, restores the framebuffer and rebuilds after context restore", () => {
  const { plazaSun } = require("./.compiled/sun-pass.js");
  for (const coarse of [true, false]) {
    const land = new T.Group(),
      floor = metal(0xffeee0);
    box(land, floor, 0, 0, 0, 2, 0.01, 2);
    const stone = metal(0xaabbcc);
    box(land, stone, 1, 2, 1, 1, 4, 1);
    const first = {};
    let active = first,
      renders = 0,
      freed = 0,
      broken = true,
      target;
    const renderer = {
      getRenderTarget: () => active,
      setRenderTarget: (next) => (active = next),
      render(scene) {
        assert.equal(scene.children.length, 1);
        assert.notEqual(active, first);
        if (broken) throw new Error("lost");
        target = active;
        renders++;
      },
    };
    const light = plazaSun(
      renderer,
      land,
      floor,
      new T.Vector3(-16, 24, -9),
      coarse,
    );
    assert.equal(renders, 0);
    assert.throws(() => light.prepare(), /lost/);
    assert.equal(active, first);
    broken = false;
    light.prepare();
    assert.equal(active, first);
    assert.equal(target.width, coarse ? 1024 : 2048);
    assert.equal(target.depthTexture.type, T.UnsignedShortType);
    assert.equal(target.depthTexture.compareFunction, T.LessEqualCompare);
    target.addEventListener("dispose", () => freed++);
    const shader = {
      uniforms: {},
      vertexShader: "#include <logdepthbuf_vertex>",
      fragmentShader: "#include <opaque_fragment>",
    };
    floor.onBeforeCompile(shader, renderer);
    assert.equal(shader.uniforms.plazaDepth.value, target.depthTexture);
    for (let i = 0; i <= 40; i++) {
      light.illuminate(0, i / 40);
      light.prepare();
    }
    assert.equal(renders, 1);
    assert.ok(shader.uniforms.sunStrength.value < 0.1);
    light.invalidate();
    light.prepare();
    light.prepare();
    assert.equal(renders, 2);
    disposeScene(land);
    assert.equal(freed, 1);
  }
});

test("all four chess shoes sit on the deck without moving the playable surface", () => {
  const { chessSession } = require("./.compiled/chess-session");
  const { deckY } = require("./.compiled/deck-bounds");
  const { tablePost, table } = require("./.compiled/chess-place");
  const root = new T.Scene(), noop = () => {};
  const model = chessSession(root, new T.PerspectiveCamera(), {}, noop, noop, noop);
  try {
    const ray = new T.Raycaster();
    const up = new T.Vector3(0, 1, 0);
    root.updateMatrixWorld(true);
    for (const x of [-tablePost, tablePost])
      for (const z of [-tablePost, tablePost]) {
        ray.set(new T.Vector3(table.x + x + 0.04, -1, table.z + z + 0.07), up);
        const hit = ray.intersectObject(model.caster)[0];
        assert.ok(hit && Math.abs(hit.point.y - deckY) < 1e-5);
      }
    ray.set(new T.Vector3(table.x + 0.18, 2, table.z + 0.18), up.negate());
    const tile = ray.intersectObject(model.caster)[0];
    assert.ok(Math.abs(tile.point.y - 1.05) < 0.003);
  } finally {
    disposeScene(root);
  }
});

test("the fixed concert case and board cast once even while hidden, rotated or cropped", () => {
  const { plazaSun } = require("./.compiled/sun-pass");
  const { table } = require("./.compiled/chess-place");
  const { piano } = require("./.compiled/piano-place");
  const scene = new T.Scene(), floor = metal(0xfafafa);
  const noop = () => {};
  const board = require("./.compiled/chess-session").chessSession(
    scene, new T.PerspectiveCamera(), {}, noop, noop, noop,
  ).caster;
  const instrument = require("./.compiled/piano-vista").pianoVista(scene).caster;
  instrument.visible = false;
  const g = board.geometry;
  const count = g.userData.shadowCount;
  assert.ok(count > 0 && count < g.index.count / 2);
  assert.ok(count + instrument.geometry.index.count <= 3 * 2600);
  g.setDrawRange(6, 3);
  let calls = 0;
  const renderer = {
    getRenderTarget: noop, setRenderTarget: noop,
    render(pass) {
      calls++;
      assert.equal(pass.children.length, 2);
      const [desk, grand] = pass.children;
      assert.equal(desk.geometry, g);
      assert.deepEqual(g.drawRange, { start: 0, count });
      assert.equal(grand.geometry, instrument.geometry);
      assert.equal(grand.material, desk.material);
      assert.equal(grand.frustumCulled, false);
      assert.equal(grand.visible, true);
      assert.equal(grand.matrix.elements[12], piano.x);
      assert.equal(grand.matrix.elements[14], piano.z);
      const east = new T.Vector3(0, 0, 1).applyMatrix4(desk.matrix);
      assert.ok(east.distanceTo(new T.Vector3(table.x + 1, 0, table.z)) < 1e-6);
      if (calls === 1) throw new Error("disconnected");
    },
  };
  const light = plazaSun(renderer, new T.Group(), floor, new T.Vector3(-16, 24, -9), false);
  try {
    light.castStatic(board);
    light.castStatic(instrument);
    assert.throws(() => light.prepare(), /disconnected/);
    assert.deepEqual(g.drawRange, { start: 6, count: 3 });
    light.prepare();
    light.castStatic(board);
    for (let i = 0; i < 50; i++) light.prepare();
    assert.equal(calls, 2);
    light.invalidate();
    light.prepare();
    assert.equal(calls, 3);
    assert.deepEqual(g.drawRange, { start: 6, count: 3 });
    assert.equal(instrument.visible, false);
  } finally {
    floor.dispose();
    disposeScene(scene);
  }
});
