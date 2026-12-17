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
    triangles += (mesh.geometry.index.count * mesh.count) / 3;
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
