const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { reflectingPool } = require("./.compiled/well");
const { skyShell } = require("./.compiled/plaza-sky");
const { bake, group, disposeScene } = require("./.compiled/parts");
const { Walker, FLIGHT_TIME } = require("./.compiled/movement");
function pool() {
  const scene = new T.Scene(),
    land = group(scene);
  const step = reflectingPool(scene, land);
  const fish = scene.getObjectByName("Garden koi");
  const surface = scene.getObjectByName("Lily pool");
  return { scene, land, step, fish, surface };
}

test("the simplified sky keeps the full painted arc, original seam and UV mapping", () => {
  const shell = skyShell(),
    original = new T.SphereGeometry(145, 72, 30);
  assert.equal(shell.index.count / 3, 1584);
  for (const key of ["position", "uv"]) {
    const a = shell.attributes[key],
      b = original.attributes[key];
    for (let row = 1; row <= 11; row++)
      for (let j = 0; j < 73; j++)
        for (let c = 0; c < a.itemSize; c++) {
          const delta =
            a.getComponent(row * 73 + j, c) -
            b.getComponent((row + 9) * 73 + j, c);
          assert.ok(Math.abs(delta) < 1e-6);
        }
  }
  shell.dispose();
  original.dispose();
});

test("two shoals follow their tangents, stay within the lined annulus and pass without colliding", () => {
  const { step, fish } = pool();
  const m = new T.Matrix4(),
    point = new T.Vector3(),
    velocity = new T.Vector3(),
    nose = new T.Vector3();
  const previous = Array.from({ length: fish.count }, () => new T.Vector3());
  const positions = previous.map((p) => p.clone());
  const initial = fish.instanceMatrix.array.slice();
  const verts = fish.geometry.attributes.position;
  for (let tick = 0; tick <= 1920; tick++) {
    if (tick) step(1 / 16, false);
    positions.forEach((center, i) => {
      fish.getMatrixAt(i, m);
      center.setFromMatrixPosition(m);
      if (tick) {
        velocity.subVectors(center, previous[i]);
        nose.set(1, 0, 0).transformDirection(m);
        assert.ok(velocity.length() > 0.01 && velocity.length() < 0.047);
        assert.ok(velocity.normalize().dot(nose) > 0.999);
      }
      previous[i].copy(center);
      for (let k = 0; k < i; k++)
        assert.ok(center.distanceTo(positions[k]) > 0.44);
      for (let j = 0; j < verts.count; j++) {
        point.fromBufferAttribute(verts, j).applyMatrix4(m);
        const r = Math.hypot(point.x, point.z);
        assert.ok(r > 3.12 && r < 4.5);
        assert.ok(point.y < 0.025 && point.y > -0.435);
      }
    });
  }
  assert.deepEqual(fish.instanceMatrix.array, initial);
});

test("an offscreen shoal advances only its clock and returns in phase on the very first draw", () => {
  const { fish, step } = pool(),
    baseline = pool();
  const view = new T.PerspectiveCamera(18, 16 / 9, 0.1, 240);
  view.position.set(0, 5, 18);
  function clip(y) {
    view.lookAt(0, y, 0);
    view.updateMatrixWorld();
    const frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        view.projectionMatrix,
        view.matrixWorldInverse,
      ),
    );
    step.clip(frustum);
    return frustum;
  }
  const version = fish.instanceMatrix.version,
    initial = fish.instanceMatrix.array.slice();
  const high = clip(5);
  assert.ok(
    high.intersectsSphere(fish.boundingSphere),
    "old sphere still reaches the high camera",
  );
  assert.equal(fish.visible, false);
  step(1, true);
  clip(0);
  assert.ok(fish.visible);
  assert.equal(fish.instanceMatrix.version, version);
  clip(5);
  for (let i = 0; i < 361; i++) {
    const dt = i % 2 ? 1 / 24 : 1 / 60;
    step(dt, false);
    baseline.step(dt, false);
  }
  assert.equal(fish.instanceMatrix.version, version);
  assert.deepEqual(fish.instanceMatrix.array, initial);
  assert.equal(
    step.fish.uniforms.tide.value,
    baseline.step.fish.uniforms.tide.value,
  );
  clip(0);
  assert.ok(fish.visible);
  assert.equal(fish.instanceMatrix.version, version + 1);
  assert.deepEqual(
    fish.instanceMatrix.array,
    baseline.fish.instanceMatrix.array,
  );
  assert.notDeepEqual(fish.instanceMatrix.array, initial);
  clip(0);
  assert.equal(fish.instanceMatrix.version, version + 1);
});

test("jumping by the rail excites only two local waves and binds fish, flowers and water to the same landing", () => {
  const { step } = pool();
  const { strike, previous, lighting } = step.material.uniforms;
  for (const m of [step.flowers, step.fish]) {
    assert.equal(m.uniforms.strike, strike);
    assert.equal(m.uniforms.previous, previous);
    assert.equal(m.uniforms.lighting, lighting);
  }
  step.illuminate(0.25, 0.75);
  assert.deepEqual(lighting.value.toArray(), [0.25, 0.75]);
  const w = new Walker({ x: 0, z: 5.45, yaw: 0, heading: 0 });
  step(0.01, false, { x: 0, z: 11 });
  assert.equal(strike.value.w, 0);
  w.jump();
  const h = FLIGHT_TIME / 40;
  for (let i = 0; i <= 40; i++) {
    w.step(h);
    step(h, false, w.landed ? w.pose : undefined);
    if (i < 39) assert.equal(strike.value.w, 0);
  }
  assert.equal(strike.value.x, 0);
  assert.equal(strike.value.y, 4.54);
  assert.ok(strike.value.w > 0.95);
  step(FLIGHT_TIME, false, { x: -5.38, z: 0 });
  assert.equal(previous.value.y, 4.54);
  assert.equal(strike.value.x, -4.54);
  step(0.57, false);
  assert.equal(previous.value.w, 0);
  assert.equal(strike.value.w, 1);
  step(0.65, false);
  assert.equal(strike.value.w, 0);
});

test("the pond pauses completely in reduced motion, rejects invalid steps and resumes without drift", () => {
  const sample = [];
  for (const fps of [24, 60, 144]) {
    const { step, fish } = pool();
    for (let i = 0; i < fps; i++) step(1 / fps, false);
    const data = fish.instanceMatrix.array.slice();
    const version = fish.instanceMatrix.version;
    const { phase, strike } = step.material.uniforms;
    const t = phase.value;
    step(1, true, { x: 5.4, z: 0 });
    for (const invalid of [0, -1, Infinity, NaN]) step(invalid, false);
    assert.equal(fish.instanceMatrix.version, version);
    assert.equal(phase.value, t);
    assert.equal(strike.value.w, 0);
    assert.deepEqual(fish.instanceMatrix.array, data);
    sample.push(data);
  }
  for (const a of sample)
    assert.ok(a.every((n, i) => Math.abs(n - sample[0][i]) < 1e-7));
});

test("all lily pads stay clear of bronze rims with a continuous contact shadow beneath the leaves", () => {
  const { land, step } = pool();
  bake(land, "compact");
  const { position, petal } = land.children[0].geometry.attributes;
  const { data, width } = step.material.uniforms.contact.value.image;
  const centers = [];
  for (let i = 0; i < position.count; i++) {
    if (!petal.getZ(i)) continue;
    const x = position.getX(i),
      z = position.getZ(i);
    const r = Math.hypot(x, z);
    assert.ok(r > 3.02 && r < 4.56);
    if (petal.getZ(i) !== 1 || petal.getX(i) || petal.getY(i)) continue;
    const col = Math.floor((0.5 + 0.1 * x) * width);
    const row = Math.floor((0.5 + 0.1 * z) * width);
    assert.ok(data[row * width + col] > 200);
    for (const center of centers)
      assert.ok(Math.hypot(x - center.x, z - center.z) > 0.2);
    centers.push({ x, z });
  }
  assert.ok(centers.length >= 32);
});

test("the packed pond keeps signed leaf coordinates, lit petal tips and moving seed heads through the plaza bake", () => {
  const { land } = pool();
  bake(land, "compact");
  const g = land.children[0].geometry,
    { position, petal, albedo } = g.attributes;
  assert.ok(petal.array instanceof Int8Array && !petal.normalized);
  assert.ok(albedo.array instanceof Uint8Array && albedo.normalized);
  assert.equal(petal.count, position.count);
  assert.equal(albedo.count, position.count);
  assert.ok(petal.array.includes(-127) && petal.array.includes(127));
  const types = [0, 0, 0, 0];
  let tips = 0;
  for (let i = 0; i < position.count; i++) {
    const kind = petal.getZ(i);
    assert.ok(kind >= 0 && kind <= 3);
    types[kind]++;
    if (kind === 2 && petal.getY(i) === 127) {
      const highlight = 1.25 * albedo.getX(i) ** 2;
      assert.ok(Math.abs(highlight - 1.08) < 0.005);
      tips++;
    }
  }
  assert.ok(tips > 120);
  assert.equal(
    types[3] * 13,
    tips * 9,
    "all 13-petal blooms have a complete seed head",
  );
  assert.ok(types.every((n) => n > 0));
});

test("the pool needs three batches and a single disposable contact texture", () => {
  const { scene, land, step, fish, surface } = pool();
  bake(land, "compact");
  let triangles = 0,
    bytes = 0,
    draws = 0;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    draws++;
    for (const a of [
      o.geometry.index,
      ...Object.values(o.geometry.attributes),
      o.instanceMatrix,
    ]) {
      if (a) bytes += a.array.byteLength;
    }
    triangles += (o.count * o.geometry.index.count) / 3;
  });
  assert.equal(draws, 3);
  assert.ok(bytes <= 75000, bytes + " bytes of pond buffers");
  assert.ok(triangles < 4500, triangles + " triangles");
  assert.equal(fish.count, 6);
  assert.ok(
    fish.material.depthWrite &&
      surface.material.transparent &&
      surface.material.depthWrite,
  );
  assert.ok(surface.renderOrder < 0);
  const map = step.material.uniforms.contact.value;
  assert.equal(map.format, T.RedFormat);
  assert.ok(map.image.data.byteLength <= 150000);
  assert.ok(map.image.data.includes(255) && map.image.data.includes(0));
  const old = map.version;
  let disposed = 0;
  map.addEventListener("dispose", () => disposed++);
  step(1, false);
  assert.equal(map.version, old);
  disposeScene(scene);
  assert.equal(disposed, 1);
});
