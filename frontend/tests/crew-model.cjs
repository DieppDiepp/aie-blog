const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { crewModel } = require("./.compiled/crew-model.js");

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
