const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { crewModel } = require("./.compiled/crew-model.js");

test("parts with and without local rotation write the same slot as a full affine multiply", () => {
  const { placePart } = require("./.compiled/crew-model");
  const parent = new T.Object3D(),
    local = new T.Object3D();
  const reference = new T.Matrix4(),
    actual = new Float32Array(48).fill(29),
    expected = actual.slice();
  for (let i = 0; i < 120; i++) {
    parent.position.set(-2, 5, i * 0.01);
    parent.scale.set(0.9, 1.04, 0.96);
    parent.rotation.set(0.08 * i, 0.26 * i, -0.05 * i);
    local.position.set(0.25, -0.09, i * 0.002);
    local.scale.set(0.031, 0.332, 0.107);
    const aligned = i % 2 === 0;
    local.rotation.set(aligned ? 0 : -0.1 * i, 0, aligned ? 0 : 0.2 * i);
    parent.updateMatrix();
    local.updateMatrix();
    reference
      .multiplyMatrices(parent.matrix, local.matrix)
      .toArray(expected, 16);
    placePart(actual, 1, parent.matrix, local.matrix, aligned);
    assert.deepEqual(actual, expected);
  }
});

test("planted guides keep ankle and shadow poses across breathing, turns and crowd changes", () => {
  const live = new T.Scene(),
    reference = new T.Scene(),
    crew = crewModel(live, 3),
    full = crewModel(reference, 3);
  for (let frame = 0; frame < 30; frame++) {
    for (let i = 0; i < 3; i++) {
      if ((i + frame) % 7 === 3) {
        crew.hide(i);
        full.hide(i);
        continue;
      }
      const params = [
        i,
        i + 1,
        -3,
        Math.floor(frame / 6) * 0.43,
        frame * 0.23,
        frame === 12 ? 1 : 0,
        Math.sin(frame) ** 2,
        frame * 0.1,
      ];
      crew.pose(...params);
      // Move the comparison rig off its spot so it must solve both legs.
      full.pose(i, 9, 10, 0, 0, 1, 0, 0);
      full.pose(...params);
    }
    crew.commit();
    full.commit();
    live.children.forEach((o, j) => {
      const baseline = reference.children[j];
      assert.equal(o.count, baseline.count);
      assert.deepEqual(o.instanceMatrix.array, baseline.instanceMatrix.array);
      for (const [name, a] of Object.entries(o.geometry.attributes)) {
        if (a.isInstancedBufferAttribute)
          assert.deepEqual(a.array, baseline.geometry.attributes[name].array);
      }
    });
  }
});

test("seven crew share five batches, including floor shadows", () => {
  const scene = new T.Scene();
  const crew = crewModel(scene, 7);
  const batches = scene.children;
  assert.ok(batches.length <= 5);
  let triangles = 0;
  for (const mesh of batches) {
    assert.ok(mesh.isInstancedMesh);
    triangles +=
      (Math.min(mesh.geometry.index.count, mesh.geometry.drawRange.count) *
        mesh.count) /
      3;
  }
  assert.ok(triangles <= 17000);
  assert.ok(
    batches.some((m) => m.material.transparent && !m.material.depthWrite),
  );
  const versions = batches.map((m) => m.instanceMatrix.version);
  for (let i = 0; i < 7; i++) crew.pose(i, 2 * i, 0, i, 0, 0, 0, 5);
  crew.commit();
  batches.forEach((m, i) => {
    assert.ok(m.instanceMatrix.version > versions[i]);
    assert.ok(m.instanceMatrix.array.every(Number.isFinite));
  });
});

function visible(scene) {
  const out = [];
  for (const mesh of scene.children) {
    for (let i = 0; i < mesh.count; i++) {
      const matrix = new T.Matrix4();
      mesh.getMatrixAt(i, matrix);
      if (matrix.determinant() !== 0) out.push(matrix);
    }
  }
  return out;
}

test("hiding one visitor preserves the others, and reposing restores the full rig", () => {
  const scene = new T.Scene();
  const crew = crewModel(scene, 7);
  for (let i = 0; i < 7; i++) crew.pose(i, i * 2, 1, 0, 0, 0, 0, 1);
  crew.commit();
  const all = visible(scene);
  const neighbors = all.filter((m) => Math.abs(m.elements[12] - 8) > 1);
  assert.ok(neighbors.length > 0 && neighbors.length < all.length);
  crew.hide(4);
  crew.commit();
  assert.deepEqual(visible(scene), neighbors);
  crew.pose(4, 8, 1, 0, 0, 0, 0, 1);
  crew.commit();
  assert.deepEqual(visible(scene), all);
});

test("walking closes after one stride and yaw rotates the whole figure about its feet", () => {
  const scene = new T.Scene();
  const crew = crewModel(scene, 7);
  const sample = (phase, yaw = 0) => {
    crew.pose(3, 0, 0, yaw, phase, 1, 0, 2);
    crew.commit();
    return visible(scene);
  };
  const start = sample(0);
  const cycle = sample(Math.PI * 2);
  const turn = sample(0, Math.PI / 2);
  const rotation = new T.Matrix4().makeRotationY(Math.PI / 2);
  assert.notDeepEqual(start, sample(Math.PI));
  start.forEach((m, i) => {
    const rotated = rotation.clone().multiply(m);
    m.elements.forEach((v, j) => {
      assert.ok(Math.abs(cycle[i].elements[j] - v) < 1e-6);
      assert.ok(Math.abs(turn[i].elements[j] - rotated.elements[j]) < 1e-6);
    });
  });
});

test("only visible crew reach the GPU, with stable colours and bounded matrix writes", () => {
  const scene = new T.Scene();
  const crew = crewModel(scene, 7);
  const sample = () =>
    scene.children.map((m) => [
      m.count,
      Array.from(m.instanceColor.array.subarray(0, 3 * m.count)),
    ]);
  for (let i = 0; i < 7; i++) crew.pose(i, i * 2, 0, 0, 0, 0, 0, 0);
  crew.commit();
  const all = sample();
  for (let i = 0; i < 7; i++) if (i !== 1) crew.hide(i);
  crew.commit();
  const one = sample();
  const versions = scene.children.map((m) => m.instanceColor.version);
  scene.children.forEach((m, i) => {
    assert.ok(m.count < all[i][0] * 0.3);
    assert.deepEqual(m.instanceMatrix.updateRanges, [
      { start: 0, count: m.count * 16 },
    ]);
  });
  crew.pose(1, 4, 5, 6, 0, 0, 0, 1);
  crew.commit();
  assert.deepEqual(sample(), one);
  assert.deepEqual(
    scene.children.map((m) => m.instanceColor.version),
    versions,
  );
  crew.hide(1);
  crew.commit();
  assert.ok(scene.children.every((m) => !m.visible && m.count === 0));
  for (let i = 6; i >= 0; i--) crew.pose(i, i * 2, 0, 0, 0, 0, 0, 0);
  crew.commit();
  assert.deepEqual(sample(), all);
});

test("camera-only fades avoid joint and shadow uploads but every pose input invalidates the cache", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const attrs = scene.children.flatMap((m) => [
    m.instanceMatrix,
    ...Object.entries(m.geometry.attributes)
      .filter(([name]) => /^(joint|shadowBounds)/.test(name))
      .map(([, a]) => a),
  ]);
  const versions = () => attrs.map((a) => a.version);
  const params = [0, 2, 3, 0.1, 0.8, 0.5, 0.6, 4];
  function pose(alpha) {
    crew.pose(...params, alpha);
    crew.commit();
  }
  pose(1);
  const initial = versions();
  pose(1);
  pose(0.3);
  assert.deepEqual(versions(), initial);
  for (const m of scene.children)
    assert.equal(m.geometry.attributes.crewAlpha.array[0], 77);
  for (let i = 1; i < params.length; i++) {
    const before = versions();
    const old = visible(scene);
    params[i] += 0.25;
    pose(0.3);
    assert.ok(versions().every((v, j) => v === before[j] + 1));
    assert.notDeepEqual(visible(scene), old);
  }
  const last = visible(scene);
  crew.hide(0);
  crew.commit();
  pose(0.3);
  assert.deepEqual(visible(scene), last);
});

test("portraits and jacket panels follow the speaker when visibility compacts the batches", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const pose = (i) => crew.pose(i, 2 * i, 0, 0, 0, 0, 1, 0);
  const head = scene.children.find((m) => m.geometry.attributes.haircut);
  const coat = scene.children.find(
    (m) => m.geometry.attributes.panel && m !== head,
  );
  const set = (m, key) => m.geometry.attributes[key];
  const visible = (m, key) => {
    const a = set(m, key);
    return Array.from(a.array.subarray(0, m.count * a.itemSize));
  };
  assert.equal(set(head, "panel").count, 7);
  for (const mesh of [head, coat]) {
    const { position, uv } = mesh.geometry.attributes;
    assert.equal(position.count, uv.count);
    assert.ok(position.array.every(Number.isFinite));
    for (let i = 0; i < uv.count; i++) {
      assert.ok(
        uv.getX(i) > 0 &&
          uv.getX(i) < 0.25 &&
          uv.getY(i) > 0 &&
          uv.getY(i) < 0.5,
      );
    }
  }
  const tiles = [];
  for (let i = 0; i < 7; i++) {
    if (i) crew.hide(i - 1);
    pose(i);
    crew.commit();
    assert.equal(head.count, 1);
    for (const mesh of [head, coat]) {
      const tiles = set(mesh, "panel");
      assert.equal(tiles.version, i + 1);
      assert.deepEqual(tiles.updateRanges, [
        { start: 0, count: 2 * mesh.count },
      ]);
    }
    const panel = visible(head, "panel");
    assert.deepEqual(panel, [(i % 4) / 4, i < 4 ? 0.5 : 0]);
    const cloth = visible(coat, "panel");
    assert.equal(cloth[2], Math.min(i, 3) / 4);
    assert.equal(cloth[3], 0.5);
    const cut = visible(head, "haircut");
    tiles.push({ panel, cloth, cut });
    const before = [
      set(head, "panel").version,
      set(head, "haircut").version,
      set(coat, "panel").version,
    ];
    crew.pose(i, 2 * i, 3, 1, 0.1, 1, 0, 3);
    crew.commit();
    assert.deepEqual(
      [
        set(head, "panel").version,
        set(head, "haircut").version,
        set(coat, "panel").version,
      ],
      before,
    );
  }
  for (let i = 6; i >= 0; i--) pose(i);
  crew.hide(0);
  crew.hide(4);
  crew.commit();
  const remaining = tiles.filter((_, i) => i !== 0 && i !== 4);
  assert.deepEqual(
    visible(head, "panel"),
    remaining.flatMap((t) => t.panel),
  );
  assert.deepEqual(
    visible(coat, "panel"),
    remaining.flatMap((t) => t.cloth),
  );
  assert.deepEqual(
    visible(head, "haircut"),
    remaining.flatMap((t) => t.cut),
  );
});

test("figure and shadow repack independently when a moving lens keeps only one in view", () => {
  const { figure, shadow } = require("./.compiled/crew-view");
  const scene = new T.Scene(),
    crew = crewModel(scene, 3);
  const heads = scene.children.find((o) => o.geometry.attributes.haircut);
  const patch = scene.children.find((o) => o.geometry.attributes.shadowBounds);
  function present(masks) {
    masks.forEach((mask, i) => {
      if (mask) crew.pose(i, 2 * i, 1, 0.3, 0, 0, 0, 0, 0.25 * (1 + i), mask);
      else crew.hide(i);
    });
    crew.commit();
  }
  function snapshot(m) {
    return [
      m.instanceMatrix,
      m.instanceColor,
      ...Object.values(m.geometry.attributes),
    ].map((a) => a.version);
  }
  present([figure | shadow, figure, shadow]);
  const body = snapshot(heads);
  const alpha = (m) =>
    Array.from(m.geometry.attributes.crewAlpha.array.slice(0, m.count));
  assert.deepEqual(alpha(heads), [64, 128]);
  assert.deepEqual(alpha(patch), [64, 191]);
  present([figure, figure | shadow, shadow]);
  assert.deepEqual(snapshot(heads), body);
  assert.deepEqual(alpha(patch), [128, 191]);
  assert.equal(patch.instanceMatrix.array[12], 2);
  assert.equal(patch.instanceMatrix.array[28], 4);
  const floor = snapshot(patch);
  present([0, shadow, figure | shadow]);
  assert.deepEqual(snapshot(patch), floor);
  assert.deepEqual(alpha(heads), [191]);
  assert.equal(heads.geometry.attributes.panel.getX(0), 0.5);
  assert.deepEqual(alpha(patch), [128, 191]);
  // The pose cache stays valid across repeated changes with no time step.
  present([shadow, figure, 0]);
  assert.deepEqual(alpha(heads), [128]);
  assert.deepEqual(alpha(patch), [64]);
  assert.equal(heads.geometry.attributes.panel.getX(0), 0.25);
  assert.equal(patch.instanceMatrix.array[12], 0);
});

test("a passerby's shadow follows the feet, stays on the sun axis and repacks with its owner", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const shadow = scene.children.find((o) => o.material.transparent);
  const attrs = shadow.geometry.attributes;
  function pose(i, phase, x = 0, z = 0) {
    crew.pose(i, x, z, 0.3, phase, 1, 0, 0);
  }
  pose(0, 0);
  pose(1, Math.PI / 2);
  crew.commit();
  assert.equal(shadow.count, 2);
  const ref = Array.from({ length: 7 }, (_, j) =>
    Array.from(attrs["joint" + j].array.slice(4, 8)),
  );
  assert.ok(ref[0][2] > ref[0][0] && ref[0][3] > ref[0][1]);
  assert.ok(Math.abs(ref[6][2] - ref[6][3]) > 0.9);
  crew.hide(0);
  pose(1, Math.PI / 2, 8, -12);
  crew.commit();
  assert.equal(shadow.count, 1);
  for (let j = 0; j < 7; j++) {
    const a = attrs["joint" + j];
    for (let k = 0; k < 4; k++)
      assert.ok(Math.abs(a.array[k] - ref[j][k]) < 1e-5);
    assert.deepEqual(a.updateRanges, [{ start: 0, count: 4 }]);
  }
  pose(1, Math.PI * 1.5);
  crew.commit();
  assert.ok(Math.abs(attrs.joint6.getZ(0) - ref[6][2]) > 0.9);
});

test("moving crew stay inside the sunlight strip after a turn or a change of instance order", () => {
  const scene = new T.Scene();
  const crew = crewModel(scene, 7);
  const shadow = scene.children.find((o) => o.material.transparent);
  const g = shadow.geometry.attributes;
  const axis = shadow.material.uniforms.shadowAxis.value;
  let area = 0,
    submitted = 0;
  for (let i = 0; i < 64; i++) {
    for (let j = 0; j < 7; j++) {
      if ((i + j) % 3 === 0) crew.hide(j);
      else crew.pose(j, 2 * j, 1, 0.23 * i + j, 0.19 * i + j, 1, 0, 0.1 * i);
    }
    crew.commit();
    assert.deepEqual(g.shadowBounds.updateRanges, [
      { start: 0, count: 4 * shadow.count },
    ]);
    for (let j = 0; j < shadow.count; j++) {
      const [lo, bot, hi, top] = g.shadowBounds.array.subarray(
        j * 4,
        j * 4 + 4,
      );
      function inside(x, z, r) {
        const u = axis.x * x + axis.y * z,
          v = axis.x * z - axis.y * x;
        assert.ok(lo <= u - r && hi >= u + r && bot <= v - r && top >= v + r);
      }
      const points = [];
      for (let k = 0; k <= 6; k++) {
        const b = g["joint" + k];
        points.push([b.getX(j), b.getY(j)], [b.getZ(j), b.getW(j)]);
      }
      const radii = [
        0.317, 0.28, 0.177, 0.177, 0.177, 0.177, 0.171, 0.171, 0.171, 0.171,
        0.146, 0.146,
      ];
      radii.forEach((r, k) => inside(...points[k], r));
      inside(
        (points[2][0] + points[4][0]) * 0.5,
        (points[2][1] + points[4][1]) * 0.5,
        0.317,
      );
      for (const k of [7, 9])
        inside(
          points[k][0] + points[12][0],
          points[k][1] + points[12][1],
          0.171,
        );
      area += (hi - lo) * (top - bot);
      submitted++;
    }
  }
  // The old fixed shadow plane covered 6.256 square metres per pedestrian.
  assert.ok(submitted > 200 && area / submitted < 2.25, area / submitted);
});

const { crewVisibility } = require("./.compiled/crew-view.js");

test("Mai clears the walk camera without vanishing from portraits or overhead views", () => {
  const player = new T.Vector3(-6, 0, 5);
  const lens = new T.Vector3(
    -6 + 6.95 * Math.sin(0.45),
    1.54,
    5 + 6.95 * Math.cos(0.45),
  );
  const mai = { x: -4.35, z: 8.72 };
  assert.equal(crewVisibility(lens, mai, player), 0);
  assert.equal(crewVisibility(lens, mai), 1);
  assert.equal(crewVisibility(lens.clone().setY(8), mai, player), 1);
  assert.equal(crewVisibility(lens, mai, player.clone().setY(5)), 1);
  assert.equal(crewVisibility(lens, { x: -6.3, z: 4.5 }, player), 1);
  assert.equal(crewVisibility(lens, lens, player), 0);
});

test("passersby fade continuously at the edge of the sightline", () => {
  const player = new T.Vector3(),
    lens = new T.Vector3(0, 1.5, 6);
  const sample = (x) => crewVisibility(lens, { x, z: 3 }, player);
  assert.equal(sample(0), 0);
  assert.ok(
    sample(0.56) > 0 && sample(0.56) < sample(0.67) && sample(0.67) < 1,
  );
  assert.equal(sample(0.67), sample(-0.67));
  assert.equal(sample(1), 1);
});

test("a fading visitor's coverage follows their body and shadow through repacking", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const pose = () => crew.pose(0, 0, 0, 0, 0, 0, 0, 1, 0.5);
  pose();
  crew.pose(1, 2, 0, 0, 0, 0, 0, 1);
  crew.commit();
  const channels = scene.children.map((m) => m.geometry.attributes.crewAlpha);
  const versions = channels.map((c) => c.version);
  for (const c of channels) {
    assert.ok(c.normalized);
    assert.equal(c.array[0], 128);
  }
  pose();
  crew.commit();
  assert.deepEqual(
    channels.map((c) => c.version),
    versions,
  );
  crew.hide(0);
  crew.commit();
  scene.children.forEach((mesh, i) => {
    const c = channels[i];
    assert.ok(
      mesh.count > 0 && c.array.subarray(0, mesh.count).every((v) => v === 255),
    );
    assert.deepEqual(c.updateRanges, [{ start: 0, count: mesh.count }]);
  });
});
