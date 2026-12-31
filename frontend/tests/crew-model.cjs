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
        if (
          a.isInstancedBufferAttribute ||
          a.data?.isInstancedInterleavedBuffer
        )
          assert.deepEqual(a.array, baseline.geometry.attributes[name].array);
      }
    });
  }
});

function bootAt(cloth, slot) {
  const { panel } = cloth.geometry.attributes;
  return panel.getX(slot) === 0.9375 && panel.getY(slot) === 0.3125;
}

// Match the vertex shader, including floor instead of truncation for
// negative directions. Each pair describes one heel-to-toe segment.
function castFoot(pair) {
  const [x, z] = pair.map((v) => Math.floor(v / 256));
  return {
    dx: x / 16384,
    dz: z / 16384,
    heel: (pair[0] - x * 256) / 255,
    toe: (pair[1] - z * 256) / 255,
  };
}

test("guides rest on one hip while the waist, soles and foot shadows stay planted through a greeting", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 3);
  const [, , trim, cloth, shadow] = scene.children;
  const { joint3, joint4, joint6 } = shadow.geometry.attributes;
  const hem = new T.Matrix4(),
    belt = new T.Matrix4(),
    sole = new T.Matrix4();
  const waist = new T.Vector3(),
    edge = new T.Vector3();
  const frame = new T.Vector4();
  for (let i = 0; i < 3; i++) {
    if (i) crew.hide(i - 1);
    let min = Infinity,
      max = -Infinity,
      last,
      planted;
    for (let n = 0; n <= 180; n++) {
      const t = n / 60;
      const nod = t < 1 ? Math.sin(t * Math.PI) ** 2 : 0;
      crew.pose(i, 0, 0, 0, 0, 0, 1, t, 1, 3, n > 90, nod);
      crew.commit();
      trim.getMatrixAt(0, belt);
      cloth.getMatrixAt(0, hem);
      waist.set(0, -0.174 / 0.412, 0).applyMatrix4(hem);
      assert.ok(
        waist.distanceTo(new T.Vector3().setFromMatrixPosition(belt)) < 1e-6,
      );
      assert.ok(Math.abs(waist.x) > 0.02 && Math.abs(waist.x) < 0.04);
      edge.set(0, 0.414, 0).applyMatrix4(hem);
      if (last !== undefined) assert.ok(Math.abs(edge.x - last) < 0.0012);
      last = edge.x;
      min = Math.min(min, edge.x);
      max = Math.max(max, edge.x);

      const feet = [];
      for (let j = 0; j < cloth.count; j++) {
        if (!bootAt(cloth, j)) continue;
        cloth.getMatrixAt(j, sole);
        feet.push(sole.toArray());
      }
      assert.equal(feet.length, 2);
      assert.ok(Math.abs(feet[0][12] + feet[1][12]) < 1e-6);
      const contact = [
        feet,
        ...[joint3, joint4, joint6].map((a) =>
          frame.fromBufferAttribute(a, 0).toArray(),
        ),
      ];
      if (!n) planted = contact;
      else assert.deepEqual(contact, planted);
    }
    assert.ok(max - min > 0.015 && max - min < 0.035);
  }
});

test("each commuter swings one hand opposite the same-side shoe with a distinct reach", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const [, , , cloth] = scene.children;
  const { panel } = cloth.geometry.attributes;
  const pose = new T.Matrix4();
  const ranges = new Set();
  for (let i = 3; i < 7; i++) {
    if (i > 3) crew.hide(i - 1);
    const distances = [];
    for (let step = 0; step < 2; step++) {
      crew.pose(i, 0, 0, 0, Math.PI * step, 1, 0, 0);
      crew.commit();
      let foot, wrist;
      for (let j = 0; j < cloth.count; j++) {
        if (bootAt(cloth, j)) {
          cloth.getMatrixAt(j, pose);
          if (pose.elements[12] > 0) foot = pose.elements[14];
        }
        if (panel.getX(j) !== 0.9375 || panel.getY(j) !== 0.25) continue;
        cloth.getMatrixAt(j, pose);
        const [x, y, z] = pose.elements.slice(12);
        // The open hand and ear share a dye. Only the hand swings below
        // the belt, on the same side as the sole we're watching.
        if (x > 0.13 && y > 0.55 && y < 1.1) wrist = z;
      }
      assert.ok(foot * wrist < 0, "arm and leg should counter-swing");
      distances.push(wrist);
    }
    const reach = Math.abs(distances[1] - distances[0]);
    assert.ok(reach > 0.39 && reach < 0.65, String(reach));
    ranges.add(Math.round(reach * 100));
  }
  assert.equal(ranges.size, 4);
});

test("both cuff profiles close their caps with flat outward normals and no degenerate faces", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const band = scene.children.find(
    (m) =>
      !m.geometry.attributes.panel &&
      m.geometry.attributes.normal &&
      Number.isFinite(m.geometry.drawRange.count),
  );
  const {
    index,
    attributes: { position, normal },
    drawRange,
  } = band.geometry;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    n = new T.Vector3();
  for (const sides of [8, 6, 4]) {
    crew.distance(sides !== 8, sides === 4);
    let caps = 0,
      wall = 0;
    for (
      let i = drawRange.start;
      i < drawRange.start + drawRange.count;
      i += 3
    ) {
      a.fromBufferAttribute(position, index.getX(i));
      b.fromBufferAttribute(position, index.getX(i + 1));
      c.fromBufferAttribute(position, index.getX(i + 2));
      n.subVectors(b, a).cross(c.sub(a));
      assert.ok(n.lengthSq() > 1e-10);
      for (let j = 0; j < 3; j++)
        assert.ok(n.dot(b.fromBufferAttribute(normal, index.getX(i + j))) > 0);
      if (n.y) caps += n.length() / 2;
      else wall += n.length() / 2;
    }
    const angle = Math.PI / sides;
    const radius = sides === 4 ? 1.073 : 1;
    assert.ok(Math.abs(wall - radius * sides * Math.sin(angle)) < 1e-6);
    assert.ok(
      Math.abs(caps - radius * radius * 0.25 * sides * Math.sin(2 * angle)) <
        1e-6,
    );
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
  assert.ok(triangles <= 14100);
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

test("both heel and toe roll onto the paving and keep contact shadows under all seven people", (t) => {
  const { promenade } = require("./.compiled/promenade");
  const { deckY } = require("./.compiled/deck-bounds");
  const scene = new T.Scene(),
    crowd = promenade(scene),
    camera = new T.OrthographicCamera(-10, 10, 8, -8, 0.01, 60);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  camera.position.set(0, 7, 21);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const cloth = scene.children.find(
    (m) => m.geometry.attributes.panel && !m.geometry.attributes.haircut,
  );
  const pressure = scene.children.find((m) => m.geometry.attributes.joint6)
    .geometry.attributes.joint6;
  const mat = new T.Matrix4(),
    pad = new T.Vector3();
  const feet = [];
  for (let frame = 0; frame < 180; frame++) {
    // Keep the traveller out of the way so the full orbit is unimpeded.
    crowd.advance({ x: 15, z: 15 }, 1 / 60, false);
    crowd.show(camera);
    if (!frame) {
      // Read the instanced boot surfaces rather than the IK targets.
      for (let i = 0; i < cloth.count; i++) {
        if (bootAt(cloth, i))
          feet.push({ i, last: new T.Matrix4(), states: new Set() });
      }
      assert.equal(feet.length, 14);
    }
    let grounded = 0;
    for (const [j, foot] of feet.entries()) {
      cloth.getMatrixAt(foot.i, mat);
      const k = 2 * (j & 1);
      const cast = castFoot([
        pressure.getComponent(j >> 1, k),
        pressure.getComponent(j >> 1, k + 1),
      ]);
      let loaded = 0;
      for (const z of [-0.5, 0.5]) {
        pad.set(0, -0.5, z).applyMatrix4(mat);
        const gap = pad.y - deckY;
        const pressureAtPad = z < 0 ? cast.heel : cast.toe;
        const load = 1 - T.MathUtils.smoothstep(gap, 0.003, 0.051);
        assert.ok(Math.abs(pressureAtPad - load) <= 0.002);
        if (gap < 1e-6) assert.equal(pressureAtPad, 1);
        if (gap > 0.052) assert.equal(pressureAtPad, 0);
        assert.ok(gap > -1e-6 && gap < 0.25, "sole outside the step envelope");
        if (gap > 1e-6) continue;
        loaded |= z < 0 ? 1 : 2;
        const x = pad.x,
          worldZ = pad.z;
        pad.set(0, -0.5, z).applyMatrix4(foot.last);
        if (Math.abs(pad.y - deckY) < 1e-6)
          assert.ok(
            Math.hypot(x - pad.x, worldZ - pad.z) < 1e-5,
            "sliding contact",
          );
      }
      if (loaded) grounded++;
      foot.states.add(loaded);
      foot.last.copy(mat);
      if (j % 2) {
        assert.ok(grounded > 0, "walk became a jump");
        grounded = 0;
      }
    }
  }
  feet.forEach(({ states }, j) =>
    assert.deepEqual(states, j < 6 ? new Set([3]) : new Set([0, 1, 2, 3])),
  );
});

test("commuters keep their own cadence with a low vertical rise at transfer", (t) => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const cloth = scene.children.find(
    (m) => m.geometry.attributes.panel && !m.geometry.attributes.haircut,
  );
  const m = new T.Matrix4();
  const paces = new Set();
  for (let i = 3; i < 7; i++) {
    const length = (2 * Math.PI) / crew.stride(i, 1);
    assert.ok(length > 1.34 && length < 1.48);
    paces.add(length);
    let top = -Infinity,
      bottom = Infinity;
    for (let j = 0; j <= 72; j++) {
      const stride = crew.stride(i, (j * length) / 72);
      crew.pose(i, 0, 0, 0, stride, 1, 0, 1);
      crew.commit();
      cloth.getMatrixAt(0, m); // The first cloth panel is carried by the hips.
      top = Math.max(top, m.elements[13]);
      bottom = Math.min(bottom, m.elements[13]);
    }
    assert.ok(top - bottom > 0.035 && top - bottom < 0.05);
    crew.hide(i);
  }
  assert.equal(paces.size, 4);
});

test("the two leg hinges keep their foot and shadow positions across stride wraps in either direction", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const shadow = scene.children.find((m) => m.geometry.attributes.shadowBounds);
  function sample(phase, walk) {
    crew.pose(5, 0, 0, 0.32, phase, walk, 0, 2);
    crew.commit();
    return [
      ...visible(scene).flatMap((m) => m.elements),
      ...shadow.geometry.attributes.shadowBounds.data.array.slice(0, 32),
    ];
  }
  for (const walk of [1, 0.55]) {
    for (let j = 0; j <= 32; j++) {
      const phase = (j * Math.PI) / 16;
      const expected = sample(phase, walk);
      const actual = sample(phase - 200 * Math.PI, walk);
      assert.equal(actual.length, expected.length);
      for (let i = 0; i < actual.length; i++)
        assert.ok(Math.abs(actual[i] - expected[i]) < 1e-6);
    }
  }
});

test("only visible crew reach the GPU, with stable colours and bounded matrix writes", () => {
  const scene = new T.Scene();
  const crew = crewModel(scene, 7);
  const sample = () =>
    scene.children.map((m) => [
      m.count,
      m.instanceColor
        ? Array.from(m.instanceColor.array.subarray(0, 3 * m.count))
        : null,
    ]);
  for (let i = 0; i < 7; i++) crew.pose(i, i * 2, 0, 0, 0, 0, 0, 0);
  crew.commit();
  for (const m of scene.children) {
    if (m.geometry.attributes.shadowBounds)
      assert.equal(
        m.instanceColor,
        null,
        "shadow must fit 16 WebGL vertex attributes",
      );
    else assert.ok(m.instanceColor);
  }
  const all = sample();
  for (let i = 0; i < 7; i++) if (i !== 1) crew.hide(i);
  crew.commit();
  const one = sample();
  const versions = scene.children.map((m) => m.instanceColor?.version);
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
    scene.children.map((m) => m.instanceColor?.version),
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
  const versions = () => attrs.map((a) => (a.data ?? a).version);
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
    // The three guides keep full panels. Travellers occupy four distinct
    // corners in the upper right tile, even if only one of them is in view.
    const jacket = [
      [0, 0.5],
      [0.25, 0.5],
      [0.5, 0.5],
      [0.75, 0.75],
      [0.875, 0.75],
      [0.75, 0.5],
      [0.875, 0.5],
    ];
    assert.deepEqual(cloth.slice(2, 4), jacket[i]);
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

test("bags and book keep the same front and a closed seam across all three silhouettes", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const cloth = scene.children[3];
  const { parcel, panel, position } = cloth.geometry.attributes;
  assert.equal(parcel.count, position.count);
  assert.ok(parcel.array.byteLength <= 315 && !parcel.isInstancedBufferAttribute);
  let start = 0;
  for (const sides of [8, 6, 4]) {
    const rim = [];
    for (let i = 0; i <= sides; i++) {
      const k = start + 5 * i;
      const x = parcel.getX(k), z = parcel.getY(k), u = parcel.getZ(k) + 120;
      for (let j = 1; j <= 4; j++) {
        assert.equal(parcel.getX(k + j), x);
        assert.equal(parcel.getY(k + j), z);
        assert.equal(parcel.getZ(k + j) + 120, u);
      }
      if (i) {
        const [a, b, prev] = rim[i - 1];
        assert.ok(u > prev && a * z - b * x < 0, "outward winding");
      }
      rim.push([x, z, u]);
    }
    assert.deepEqual(rim.at(-1), [rim[0][0], rim[0][1], 240]);
    assert.deepEqual(rim.filter(([, z]) => z === 100).map((p) => p[2]), [43, 175]);
    start += (sides + 1) * 5;
  }
  assert.equal(start, parcel.count);
  for (let i = 0; i < 7; i++) {
    if (i) crew.hide(i - 1);
    crew.pose(i, 0, 0, 0, 0, 0, 0, 0);
    crew.commit();
    const items = [], sleeves = [];
    for (let j = 0; j < cloth.count; j++) {
      if (panel.getX(j) >= 0.75) continue;
      if (panel.getY(j) === 0) items.push(panel.getX(j));
      if (panel.getY(j) === 96 / 512) sleeves.push(panel.getX(j));
    }
    assert.deepEqual(items, [[0], [0.5], [], [0.25], [], [0.5], []][i]);
    assert.deepEqual(sleeves, i < 3 ? [i / 4, i / 4] : []);
  }
});

test("satchels swing from a fixed top seam, face out and settle when motion stops", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const [, , trim, cloth] = scene.children;
  const { panel } = cloth.geometry.attributes;
  for (const i of [3, 5]) {
    if (i === 5) crew.hide(3);
    const coat = new T.Matrix4(), bag = new T.Matrix4();
    function pose(stride, walk, far) {
      crew.distance(far, far);
      crew.pose(i, 2, -4, 1.26, stride, walk, 0, 0, 1, 3, far);
      crew.commit();
      trim.getMatrixAt(0, coat); // belt
      const slot = Array.from({ length: cloth.count }, (_, j) => j)
        .find((j) => panel.getY(j) === 0 && panel.getX(j) < 0.75);
      assert.notEqual(slot, undefined);
      cloth.getMatrixAt(slot, bag);
      assert.ok(bag.determinant() > 0);
      bag.premultiply(coat.invert());
      assert.ok(bag.elements[10] < 0, "clasp on the back");
      return new T.Vector3(0, -0.5, 0).applyMatrix4(bag);
    }
    const rest = pose(0, 0, false);
    const anchor = new T.Vector3(0, 0.5, 0).applyMatrix4(bag);
    const first = pose(0, 1, false);
    let arc = 0;
    for (let k = -60; k <= 60; k++) {
      const tip = pose((k * Math.PI) / 30, 1, k < 0);
      const top = new T.Vector3(0, 0.5, 0).applyMatrix4(bag);
      assert.ok(top.distanceTo(anchor) < 0.00001);
      assert.ok(tip.z <= rest.z + 0.00001);
      if (k % 60 === 0) assert.ok(tip.distanceTo(first) < 0.00001);
      arc = Math.max(arc, Math.abs(tip.x - rest.x));
    }
    assert.ok(arc > 0.04 && arc < 0.065);
    assert.ok(pose(2, 0, true).distanceTo(rest) < 0.00001);
  }
});

test("Mai's cuff clears the journal and each fingertip stays on its cover through a bow", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 1);
  const cloth = scene.children[3];
  const { panel, position } = cloth.geometry.attributes;
  const book = new T.Matrix4(), local = new T.Matrix4();
  const point = new T.Vector3();
  for (const level of [0, 1, 2]) {
    crew.distance(level > 0, level === 2);
    const { start, count } = cloth.geometry.drawRange;
    const vertices = new Set(cloth.geometry.index.array.subarray(start, start + count));
    for (const nod of [0, 0.5, 1]) {
      crew.pose(0, -4, 8, 1.02, 0, 0, nod, 1 + nod, 1, 3, level === 2, nod);
      crew.commit();
      let fingers = 0, sleeves = 0, seated = 0;
      const slot = Array.from({ length: cloth.count }, (_, i) => i)
        .find((i) => !panel.getX(i) && !panel.getY(i));
      assert.notEqual(slot, undefined);
      cloth.getMatrixAt(slot, book);
      book.invert();
      for (let j = 0; j < cloth.count; j++) {
        cloth.getMatrixAt(j, local);
        local.premultiply(book);
        // Inspect both cuffs and the four slender forms over the cover.
        const cuff = panel.getX(j) === 0.75 && panel.getY(j) === 0.375;
        if (!cuff && !(Math.abs(local.elements[4]) > 0.23 &&
            Math.abs(local.elements[12]) < 0.15 && local.elements[14] > 0.5)) continue;
        let nearest = Infinity;
        for (const v of vertices) {
          point.fromBufferAttribute(position, v).applyMatrix4(local);
          if (Math.abs(point.x) < 0.45 && Math.abs(point.y) < 0.45) {
            const depth = cuff ? Math.abs(point.z) : point.z;
            assert.ok(depth > 0.46, "part crosses the cover");
            nearest = Math.min(nearest, point.z);
          }
        }
        if (cuff) {
          sleeves++;
          // The cuff ends inside the base of the palm, on the near
          // side of the page block. The free arm stays at her side.
          point.set(0, -0.5, 0).applyMatrix4(local);
          if (point.distanceTo(new T.Vector3(0.36, -0.29, 0.98)) < 0.09) seated++;
        } else {
          assert.ok(nearest < 0.6, "finger floats above the leather");
          fingers++;
        }
      }
      assert.equal(seated, 1);
      assert.equal(fingers, 4);
      assert.equal(sleeves, 2);
    }
  }
});

test("cuffs, boot clasps and pleats stay on their own cloth cells after each repack", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const cloth = scene.children.find(
    (o) => o.geometry.attributes.panel && !o.geometry.attributes.haircut,
  );
  const { panel } = cloth.geometry.attributes;
  for (let i = 6; i >= 0; i--) {
    if (i < 6) crew.hide(i + 1);
    crew.pose(i, 0, 0, 0, 0, i < 3 ? 0 : 1, 0, 0);
    crew.commit();
    const cells = new Array(16).fill(0);
    let boots = 0;
    for (let slot = 0; slot < cloth.count; slot++) {
      if (bootAt(cloth, slot)) {
        boots++;
        continue;
      }
      const x = panel.getX(slot) * 1024,
        y = 512 - panel.getY(slot) * 512 - 64;
      if (x < 768 || y < 256) continue;
      assert.ok(x % 64 === 0 && y % 64 === 0 && x < 1024 && y < 512);
      const cell = (x - 768) / 64 + (4 * (y - 256)) / 64;
      cells[cell]++;
    }
    assert.equal(boots, 2);
    assert.ok(cells[7] > 0, "solid skin or hair");
    assert.equal(cells[15], i < 3 ? 1 : 0, "guide's hem");
    for (let j = 0; j < 7; j++) {
      assert.equal(cells[j], i !== j ? 0 : i < 3 ? 2 : 4, "cuffs");
      assert.equal(cells[8 + j], i === j ? 2 : 0, "gaiters");
    }
    const before = panel.version;
    crew.distance(true, true);
    crew.pose(i, 1, 1, 1, 0.7, i < 3 ? 0 : 1, 0, 1, 1, 3, true);
    crew.commit();
    assert.equal(panel.version, before);
  }
});

test("planted guides keep the top of both legs inside the hem at all three distances", () => {
  const scene = new T.Scene(),
    crew = crewModel(scene, 3);
  const cloth = scene.children.find(
    (m) => m.geometry.attributes.panel && !m.geometry.attributes.haircut,
  );
  const g = cloth.geometry,
    { panel, position } = g.attributes;
  const hem = new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide }));
  const ray = new T.Raycaster();
  for (let i = 0; i < 3; i++) {
    if (i) crew.hide(i - 1);
    crew.pose(i, 0, 0, 0.85, 0, 0, 0.8, 0.27);
    crew.commit();
    const legs = [];
    let skirt;
    for (let j = 0; j < cloth.count; j++) {
      const mat = new T.Matrix4();
      cloth.getMatrixAt(j, mat);
      if (panel.getX(j) === 0.9375 && panel.getY(j) === 0) skirt = mat;
      // Both upper legs are centred between hip and knee.
      if (mat.elements[13] > 0.54 && mat.elements[13] < 0.65) legs.push(mat);
    }
    assert.ok(skirt);
    assert.equal(legs.length, 2);
    const toHem = skirt.invert();
    for (let level = 0; level < 3; level++) {
      crew.distance(level > 0, level === 2);
      const { start, count } = g.drawRange;
      const used = new Set(g.index.array.subarray(start, start + count));
      for (const leg of legs) {
        let samples = 0;
        for (const id of used) {
          const p = new T.Vector3()
            .fromBufferAttribute(position, id)
            .applyMatrix4(leg)
            .applyMatrix4(toHem);
          // The panel is inverted and the open hem lies just below the trim.
          if (p.y > 0.25) continue;
          for (const direction of [-1, 1]) {
            ray.set(p, new T.Vector3(direction, 0, 0));
            assert.ok(
              ray.intersectObject(hem, false).length > 0,
              "exposed leg for guide " + i + " at level " + level,
            );
          }
          samples++;
        }
        assert.ok(samples > 0);
      }
    }
  }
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
    ]
      .filter(Boolean)
      .map((a) => (a.data ?? a).version);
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

test("the eight shadow channels upload one visible range per pose and none on a fade", async () => {
  // Exercise Three's attribute cache without a canvas or GPU context.
  const { WebGLAttributes } = await import(
    "three/src/renderers/webgl/WebGLAttributes.js"
  );
  const scene = new T.Scene(),
    crew = crewModel(scene, 7);
  const g = scene.children.find(
    (o) => o.geometry.attributes.shadowBounds,
  ).geometry;
  const channels = Array.from(
    { length: 8 },
    (_, i) => g.attributes[i === 7 ? "shadowBounds" : "joint" + i],
  );
  const rows = channels[0].data;
  assert.ok(rows.isInstancedInterleavedBuffer);
  assert.equal(rows.meshPerAttribute, 1);
  assert.equal(rows.stride, 32);
  assert.equal(rows.usage, T.DynamicDrawUsage);
  channels.forEach((a, i) => {
    assert.equal(a.data, rows);
    assert.equal(a.offset, 4 * i);
    assert.equal(a.itemSize, 4);
  });
  const calls = [];
  const gpu = WebGLAttributes({
    createBuffer: () => ({}),
    bindBuffer() {},
    bufferData(_, arr) {
      calls.push(["create", arr.length]);
    },
    bufferSubData(_, offset, arr, start, count) {
      assert.equal(arr, rows.array);
      calls.push(["update", offset, start, count]);
    },
    deleteBuffer() {
      calls.push(["delete"]);
    },
  });
  function submit(time, alpha = 1) {
    for (const i of [1, 5]) crew.pose(i, i, 0, 0, time, 1, 0, time, alpha);
    crew.commit();
    for (const a of channels) gpu.update(a, 34962);
    return calls.splice(0);
  }
  assert.deepEqual(submit(0), [["create", 7 * 32]]);
  assert.deepEqual(submit(1), [["update", 0, 0, 2 * 32]]);
  assert.deepEqual(submit(1, 0.4), []);
  assert.deepEqual(submit(2, 0.4), [["update", 0, 0, 2 * 32]]);
  for (const a of channels) gpu.remove(a);
  assert.deepEqual(calls, [["delete"]]);
  require("./.compiled/parts").disposeScene(scene);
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
    new T.Vector4().fromBufferAttribute(attrs["joint" + j], 1).toArray(),
  );
  assert.ok(ref[0][2] > ref[0][0] && ref[0][3] > ref[0][1]);
  const left = castFoot(ref[6]),
    right = castFoot(ref[6].slice(2));
  assert.ok(Math.abs(left.heel - right.heel) > 0.9);
  crew.hide(0);
  pose(1, Math.PI / 2, 8, -12);
  crew.commit();
  assert.equal(shadow.count, 1);
  for (let j = 0; j < 7; j++) {
    const a = attrs["joint" + j];
    for (let k = 0; k < 4; k++)
      assert.ok(Math.abs(a.getComponent(0, k) - ref[j][k]) < 1e-5);
    assert.deepEqual(a.data.updateRanges, [{ start: 0, count: 32 }]);
  }
  pose(1, Math.PI * 1.5);
  crew.commit();
  const next = castFoot([attrs.joint6.getZ(0), attrs.joint6.getW(0)]);
  assert.ok(Math.abs(next.heel - right.heel) > 0.9);
});

test("each shadow tracks its own boot through turns, changes of detail and the heel-to-toe roll", () => {
  const { sole } = require("./.compiled/crew-step");
  const scene = new T.Scene(),
    sun = new T.Vector2(-0.67, 0.375),
    crew = crewModel(scene, 7, sun);
  const [, , , cloth, shadow] = scene.children;
  const { joint3, joint4, joint6 } = shadow.geometry.attributes;
  const matrix = new T.Matrix4(),
    point = new T.Vector3();
  const signs = new Set();
  for (let frame = 0; frame < 90; frame++) {
    const id = 3 + (frame % 4);
    if (frame) crew.hide(3 + ((frame - 1) % 4));
    crew.distance(frame % 3 !== 0, frame % 3 === 2);
    const x = 4.7,
      z = -2.9;
    crew.pose(
      id,
      x,
      z,
      frame * 0.43,
      frame * 0.19,
      1,
      0,
      frame / 60,
      1,
      3,
      frame % 3 === 2,
      0,
      0,
      frame % 2 ? -0.5 : 0.7,
    );
    crew.commit();
    let leg = 0;
    for (let slot = 0; slot < cloth.count; slot++) {
      if (!bootAt(cloth, slot)) continue;
      const base = leg ? joint4 : joint3;
      const { dx, dz } = castFoot([
        joint6.getComponent(0, 2 * leg),
        joint6.getComponent(0, 2 * leg + 1),
      ]);
      signs.add(Math.sign(dx) + "," + Math.sign(dz));
      cloth.getMatrixAt(slot, matrix);
      for (const end of [0, 1]) {
        const at = (2 * end - 1) * (0.5 - 0.031 / sole.length);
        point.set(0, -0.5, at).applyMatrix4(matrix);
        const height = Math.max(0, point.y + 0.064);
        const error = Math.hypot(
          point.x - x + height * sun.x - base.getZ(0) - dx * end,
          point.z - z + height * sun.y - base.getW(0) - dz * end,
        );
        assert.ok(error < 0.00005, "misaligned foot shadow " + error);
      }
      leg++;
    }
    assert.equal(leg, 2);
  }
  assert.equal(signs.size, 4);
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
    assert.deepEqual(g.shadowBounds.data.updateRanges, [
      { start: 0, count: 32 * shadow.count },
    ]);
    for (let j = 0; j < shadow.count; j++) {
      const [lo, bot, hi, top] = new T.Vector4()
        .fromBufferAttribute(g.shadowBounds, j)
        .toArray();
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
        0.317, 0.28, 0.177, 0.177, 0.177, 0.177, 0.171, 0.143, 0.171, 0.143,
        0.146, 0.146,
      ];
      radii.forEach((r, k) => inside(...points[k], r));
      inside(
        (points[2][0] + points[4][0]) * 0.5,
        (points[2][1] + points[4][1]) * 0.5,
        0.317,
      );
      for (const k of [7, 9]) {
        const { dx, dz } = castFoot(points[k === 7 ? 12 : 13]);
        inside(points[k][0] + dx, points[k][1] + dz, 0.135);
      }
      area += (hi - lo) * (top - bot);
      submitted++;
    }
  }
  // The old fixed shadow plane covered 6.256 square metres per pedestrian.
  assert.ok(submitted > 200 && area / submitted < 1.61, area / submitted);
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

test("locks end in a shared point and their colour ramps stay clear of the greeting portraits", () => {
  const scene = new T.Scene();
  const crew = crewModel(scene, 7);
  const head = scene.children.find((m) => m.geometry.attributes.haircut);
  const g = head.geometry;
  const { uv, headPart, position } = g.attributes;
  for (const far of [false, true]) {
    crew.distance(far);
    const { start, count } = g.drawRange;
    const used = new Set(g.index.array.subarray(start, start + count));
    const locks = Array.from(used).filter((v) => headPart.getX(v) === 1);
    const stride = far ? 7 : 13;
    assert.equal(locks.length, 22 * stride);
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3();
    for (let j = start; j < start + count; j += 3) {
      const v = g.index.getX(j);
      if (headPart.getX(v) !== 1) continue;
      a.fromBufferAttribute(position, v);
      b.fromBufferAttribute(position, g.index.getX(j + 1));
      c.fromBufferAttribute(position, g.index.getX(j + 2));
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-15);
    }
    for (const v of used) {
      const y = uv.getY(v);
      if (headPart.getX(v) === 1) assert.ok(y > 0.44);
      else if (y < 0.44) assert.ok(y > 0.01 && y < 0.43);
    }
  }
});

test("the guides keep their own glasses through nods, distance and visibility changes", () => {
  const { portraitScale, portraitY } = require("./.compiled/crew-head");
  const scene = new T.Scene();
  const { Crosswind } = require("./.compiled/crosswind");
  const air = new Crosswind();
  const crew = crewModel(scene, 2, undefined, undefined, undefined, air.force);
  const [trim, head] = scene.children;
  const g = head.geometry;
  const { position, uv, headPart, panel } = g.attributes;
  assert.ok(head.material.alphaTest > 0 && !head.material.transparent);
  for (const far of [false, true]) {
    crew.distance(far);
    const { start, count } = g.drawRange;
    const used = new Set(g.index.array.subarray(start, start + count));
    const rims = [...used].filter((v) => headPart.getX(v) === 2);
    assert.equal(rims.length, far ? 8 : 12);
    const lenses = [...used].filter((v) => headPart.getX(v) === 3);
    assert.equal(lenses.length, 8);
    for (const v of lenses) {
      assert.ok(Math.abs(position.getZ(v) * portraitScale(1) - 0.21) < 1e-5);
      assert.ok(uv.getX(v) > 0 && uv.getX(v) < 0.125);
      assert.ok(uv.getY(v) > 0 && uv.getY(v) < 0.25);
    }
    const scale = portraitScale(0);
    for (const side of [-1, 1]) {
      const half = rims.filter((v) => side * position.getX(v) > 0);
      assert.equal(half.length, rims.length / 2);
      for (const v of half) {
        const x = scale * side * position.getX(v);
        const y = scale * position.getY(v) + portraitY;
        const z = scale * position.getZ(v);
        const u = uv.getX(v) * 1024, t = uv.getY(v) * 512;
        assert.ok(u > 7 && u < 121 && t > 7 && t < 121);
        assert.ok(Math.abs(x - (0.005 + ((u - 8) / 112) * 0.126)) < 0.0001);
        assert.ok(Math.abs(y - (t > 64 ? 0.198 : 0.082)) < 0.0001);
        assert.ok(Math.abs(z - (0.165 - 0.025 * ((u - 8) / 112) ** 2)) < 0.0001);
      }
    }
    for (const nod of [0, 1]) {
      crew.pose(0, -4, 8, 1.02, 0, 0, 1, 1, 1, 3, false, nod);
      crew.commit();
      const inverse = new T.Matrix4(), part = new T.Matrix4();
      head.getMatrixAt(0, inverse);
      inverse.invert();
      // The centre bridge and both temple pins still meet the new rims.
      const joints = [];
      for (let i = 0; i < trim.count; i++) {
        trim.getMatrixAt(i, part);
        part.premultiply(inverse);
        const [x, y, z] = part.elements.slice(12, 15).map((f) => f * scale);
        if (Math.abs(y + portraitY - 0.149) < 0.002 &&
            Math.abs(z - (Math.abs(x) < 0.01 ? 0.165 : 0.14)) < 0.002)
          joints.push(Math.round(Math.abs(x) * 1000));
      }
      assert.deepEqual(joints.sort((a, b) => a - b), [0, 132, 132]);
    }
  }
  crew.hide(0);
  crew.pose(1, 0, 0, 0, 0, 0, 0, 1);
  crew.commit();
  assert.equal(head.count, 1);
  assert.equal(panel.getX(0), 0.25, "slot zero now belongs to Khoa");
  const shader = { ...T.ShaderLib.basic, uniforms: {} };
  head.material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes("panel.x!=owner || panel.y!=.5"));
  assert.ok(shader.vertexShader.includes("headPart<2.5 ? .125 : 0."));
  assert.equal(shader.uniforms.crewWind, air.force);
  air.advance(1, false);
  const wind = air.force.value.clone();
  assert.ok(wind.length() > 0);
  air.advance(0.2, true);
  assert.deepEqual(air.force.value, wind);
});

test("a full promenade keeps all seven people and their shadows below the submission budget", () => {
  const scene = new T.Scene();
  const crew = crewModel(scene, 7);
  for (const [level, faces, bytes] of [
    [0, 12970, 15936],
    [1, 8566, 15936],
    [2, 5970, 12288],
  ]) {
    for (let i = 0; i < 7; i++)
      crew.pose(i, 2 * i, 0, 0, i, i > 2 ? 1 : 0, 1, 1, 1, 3, level === 2);
    crew.distance(level > 0, level === 2);
    crew.commit();
    let triangles = 0,
      matrices = 0;
    assert.equal(scene.children.length, 5);
    for (const mesh of scene.children) {
      const g = mesh.geometry;
      triangles += mesh.count * Math.min(g.drawRange.count, g.index.count) / 3;
      matrices += mesh.instanceMatrix.updateRanges.reduce(
        (sum, r) => sum + 4 * r.count,
        0,
      );
    }
    assert.ok(triangles <= faces, triangles);
    assert.ok(matrices <= bytes, matrices);
    assert.equal(
      scene.children.find((m) => m.geometry.attributes.haircut).count,
      7,
    );
  }
});
