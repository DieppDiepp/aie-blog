const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { bake, part, group, lit } = require("./.compiled/parts.js");
const {
  Lens,
  wheelFactor,
  OrbitGesture,
  maxZoom,
  minZoom,
} = require("./.compiled/lens.js");

test("rigid local bounds match Three across hidden vertices, imported attributes and morph targets", async () => {
  const {
    floatXYZ,
    positionBox,
    rigidSphere,
  } = require("./.compiled/float-xyz");
  const { mergeAttributes } = await import(
    "three/examples/jsm/utils/BufferGeometryUtils.js"
  );
  const plain = new T.Float32BufferAttribute(
    [1, -1, 4, 1, 4, 2, -8, 2, 1, 63, 112, -55],
    3,
  );
  const merged = mergeAttributes([plain, plain]);
  assert.equal(floatXYZ(merged), merged.array);
  const interleaved = new T.InterleavedBufferAttribute(
    new T.InterleavedBuffer(new Float32Array([1, 2, 3, 777, 4, 5, 6, 999]), 4),
    3,
    0,
  );
  const normalized = new T.Int16BufferAttribute(
    [-123, 4523, -67, 30000, 15, 1],
    3,
    true,
  );
  for (const position of [
    plain,
    merged,
    interleaved,
    normalized,
    new T.Float32BufferAttribute([], 3),
  ]) {
    const g = new T.BufferGeometry().setAttribute("position", position);
    g.setDrawRange(0, 3);
    rigidSphere(g);
    assert.equal(g.boundingBox, null);
    const sphere = g.boundingSphere.clone();
    const box = positionBox(g).clone();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    assert.deepEqual(g.boundingBox, box);
    assert.deepEqual(g.boundingSphere, sphere);
    rigidSphere(g);
    assert.deepEqual(g.boundingSphere, sphere);
    g.dispose();
  }
  for (const relative of [false, true]) {
    const g = new T.BufferGeometry().setAttribute("position", plain);
    g.morphTargetsRelative = relative;
    g.morphAttributes.position = [plain.clone().setXYZ(1, 200, -75, 14)];
    const box = positionBox(g).clone();
    rigidSphere(g);
    const sphere = g.boundingSphere.clone();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    assert.deepEqual(box, g.boundingBox);
    assert.deepEqual(sphere, g.boundingSphere);
    g.dispose();
  }
});

test("indexed terrain normals match Three for uneven faces, unused points, degeneracies and each packing depth", () => {
  const { floatXYZ, surfaceNormals } = require("./.compiled/float-xyz");
  const source = new T.BufferGeometry();
  source.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        1.37, 0.1, -2.5, 0, 0, 0, 0.1, 0.75, 4, 0.005, 0, 0, 0, -1.3, 0.87, 0,
        0, 0, 41, 12, 5,
      ],
      3,
    ),
  );
  source.setIndex(
    new T.Uint32BufferAttribute(
      [0, 1, 2, 1, 3, 2, 3, 1, 4, 3, 3, 1, 4, 1, 5],
      1,
    ),
  );
  const reference = source.clone();
  reference.computeVertexNormals();
  const normals = reference.attributes.normal;
  for (const bits of [8, 16, 32]) {
    const g = source.clone();
    surfaceNormals(g, bits);
    const dst = g.attributes.normal;
    if (bits === 32) assert.deepEqual(dst.array, normals.array);
    else {
      const packed =
        bits === 8
          ? new T.Int8BufferAttribute(normals.count * 3, 3, true)
          : new T.Int16BufferAttribute(normals.count * 3, 3, true);
      for (let i = 0; i < normals.count; i++)
        packed.setXYZ(i, normals.getX(i), normals.getY(i), normals.getZ(i));
      assert.deepEqual(dst.array, packed.array);
      assert.equal(dst.normalized, true);
      assert.equal(floatXYZ(dst), undefined);
    }
    assert.deepEqual(g.index.array, source.index.array);
    g.dispose();
  }
  const flat = source.toNonIndexed(),
    expected = flat.clone();
  surfaceNormals(flat);
  expected.computeVertexNormals();
  assert.deepEqual(
    flat.attributes.normal.array,
    expected.attributes.normal.array,
  );
  for (const g of [flat, expected, reference, source]) g.dispose();
});

test("dense and interleaved rigid tools yield the same reflected batches and clipping sectors", () => {
  const { floatXYZ } = require("./.compiled/float-xyz");
  const { partition } = require("./.compiled/plaza-batches");
  const sample = new T.BoxGeometry(1.3, 0.83, 2, 4, 3, 4);
  const raw = sample.attributes.position.array.slice();
  function build(interleaved) {
    const geo = sample.clone();
    if (interleaved) {
      const p = geo.attributes.position,
        n = geo.attributes.normal;
      const buffer = new T.InterleavedBuffer(new Float32Array(p.count * 7), 7);
      for (let i = 0; i < p.count; i++) {
        buffer.array.set(p.array.subarray(3 * i, 3 * i + 3), i * 7);
        buffer.array.set(n.array.subarray(3 * i, 3 * i + 3), i * 7 + 4);
      }
      geo.setAttribute(
        "position",
        new T.InterleavedBufferAttribute(buffer, 3, 0),
      );
      geo.setAttribute(
        "normal",
        new T.InterleavedBufferAttribute(buffer, 3, 4),
      );
      assert.equal(floatXYZ(geo.attributes.position), undefined);
    }
    const mat = new T.MeshStandardMaterial(),
      root = new T.Group();
    root.rotation.y = 0.53;
    for (let i = 0; i < 8; i++) {
      const mesh = part(
        root,
        geo,
        mat,
        43 * Math.cos(0.7 * i),
        0.72,
        39 * Math.sin(0.7 * i),
      );
      mesh.scale.set(i % 2 ? -1.07 : 1.36, 0.534, 1.9);
      mesh.rotation.set(0.123, 0.456, i * 0.45);
    }
    bake(root, "compact");
    const g = root.children[0].geometry;
    assert.ok(partition(g));
    mat.dispose();
    return g;
  }
  const a = build(false),
    b = build(true);
  for (const key of ["position", "normal"])
    assert.deepEqual(a.attributes[key].array, b.attributes[key].array);
  assert.deepEqual(a.index.array, b.index.array);
  assert.deepEqual(sample.attributes.position.array, raw);
  for (const g of [a, b, sample]) g.dispose();
});

test("rigid batches preserve winding, normals, UVs and transforms with shared and flat triangles", () => {
  const scene = new T.Scene();
  const root = group(scene, 9, 3, -1);
  root.rotation.y = 0.7;
  const paint = lit(0xff11cc);
  const box = new T.BoxGeometry(1, 2, 3);
  const a = part(root, box, paint, -2, 3, 1);
  const b = part(root, box.toNonIndexed(), paint, 6, 0, 0);
  const c = part(root, box, paint, 0, 0, 8);
  a.rotation.x = 0.3;
  b.scale.set(1, 2, 4);
  const expected = [a, b, c].map((mesh) => {
    mesh.updateMatrix();
    const geo = mesh.geometry;
    return (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(
      mesh.matrix,
    );
  });
  bake(root);
  assert.equal(root.children.length, 1);
  const geometry = root.children[0].geometry;
  assert.equal(geometry.index.count, 108);
  assert.equal(geometry.attributes.position.count, 84);
  assert.ok(geometry.index.array instanceof Uint16Array);
  const expanded = geometry.toNonIndexed();
  for (const key of ["position", "normal", "uv"]) {
    const values = expected.flatMap((g) => Array.from(g.attributes[key].array));
    const out = expanded.attributes[key].array;
    assert.equal(out.length, values.length);
    assert.ok(out.every((v, i) => Math.abs(v - values[i]) < 1e-5));
  }
});

test("large batches do not wrap indices or mutate source vertices", () => {
  const root = new T.Group();
  const paint = lit(0xffffff);
  const plane = new T.PlaneGeometry(1, 1, 200, 200);
  part(root, plane, paint, 1, 0, 0);
  part(root, plane, paint, -2, 0, 0);
  bake(root);
  const g = root.children[0].geometry;
  assert.ok(g.index.array instanceof Uint32Array);
  assert.equal(
    g.index.getX(plane.index.count),
    plane.attributes.position.count,
  );
  assert.equal(plane.attributes.position.getX(0), -0.5);
  assert.equal(g.attributes.position.getX(0), 0.5);
  assert.equal(
    g.attributes.position.getX(plane.attributes.position.count),
    -2.5,
  );
});

test("shared non-indexed stencils keep mirrored winding and packed attributes without modifying the template", () => {
  const tool = new T.PlaneGeometry(2, 2).toNonIndexed();
  const color = new T.Uint8BufferAttribute(
    new Uint8Array(18).fill(174),
    3,
    true,
  );
  tool.setAttribute("color", color);
  const tangent = new T.Float32BufferAttribute(
    Array(6).fill([1, 0, 0, -1]).flat(),
    4,
  );
  tool.setAttribute("tangent", tangent);
  const original = tool.attributes.position.array.slice();
  const scene = new T.Scene(),
    root = group(scene, 4, 0, 0);
  const print = lit(0xffffee);
  root.scale.x = -2;
  const p = part(root, tool, print, -2, 0, 0);
  p.scale.x = -1;
  part(root, tool, print, 2, 0, 0);
  bake(root);
  const g = root.children[0].geometry;
  assert.deepEqual([...g.index.array], [1, 0, 2, 4, 3, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(g.attributes.tangent.getX(0), -1);
  assert.equal(g.attributes.tangent.getX(7), 1);
  assert.equal(g.attributes.tangent.getW(0), -1);
  assert.equal(g.attributes.color.normalized, true);
  assert.ok(g.attributes.color.array.every((n) => n === 174));
  assert.equal(tool.index, null);
  assert.deepEqual(tool.attributes.position.array, original);
  assert.equal(tangent.getX(0), 1);
  require("./.compiled/parts.js").disposeScene(scene);
});

test("camera zoom is bounded and independent of display rate and wheel units", () => {
  assert.equal(wheelFactor(32, 0), wheelFactor(1, 1));
  assert.ok(wheelFactor(-1, 2) > 1);
  const values = [];
  for (const hz of [30, 60, 120]) {
    const lens = new Lens();
    lens.change(4);
    assert.equal(lens.zoom, maxZoom);
    for (let i = 0; i < hz / 6; i++) lens.step(1 / hz, false);
    values.push(lens.value);
    assert.ok(lens.moving);
    for (let i = 0; i < hz; i++) lens.step(1 / hz, false);
    assert.equal(lens.moving, false);
    lens.change(0.1);
    lens.change(NaN);
    lens.change(Infinity);
    lens.change(-1);
    lens.step(0, true);
    assert.equal(lens.value, minZoom);
    lens.reset();
    assert.equal(lens.value, 1);
    assert.equal(lens.zoom, 1);
  }
  assert.ok(Math.max(...values) - Math.min(...values) < 1e-8);
});

test("pinch, cancel and drag back to origin never create a tap or residual turn", () => {
  const events = [];
  const gesture = new OrbitGesture(
    (x, y) => events.push(["rotate", x, y]),
    (f) => events.push(["zoom", f]),
    (x, y) => events.push(["tap", x, y]),
  );
  gesture.begin(1, 0, 50);
  gesture.begin(2, 80, 50);
  gesture.move(2, 120, 50);
  gesture.cancel(2);
  gesture.move(1, 30, 30);
  gesture.end(1, 0, 50);
  gesture.begin(3, 60, 50);
  gesture.move(3, 80, 50);
  gesture.move(3, 60, 50);
  gesture.end(3, 60, 50);
  gesture.begin(4, 30, 40);
  gesture.cancel();
  gesture.end(4, 30, 40);
  gesture.begin(5, 12, 12);
  gesture.move(5, 14, 11);
  gesture.end(5, 13, 12);
  assert.deepEqual(events, [
    ["zoom", 1.5],
    ["rotate", 20, 0],
    ["rotate", -20, 0],
    ["tap", 12, 12],
  ]);
});

const { RenderBudget } = require("./.compiled/cadence.js");
test("adaptive resolution ignores idle frames, backs off under load and recovers without overshooting the pixel budget", () => {
  const budget = new RenderBudget();
  const ratio = () => budget.ratio(1440, 900, 2, 1.25, 2000000);
  const ceiling = ratio();
  for (let i = 0; i < 240; i++) assert.equal(budget.sample(42, false), false);
  assert.equal(budget.sample(420, true), false);
  assert.equal(budget.sample(110, true), false);
  assert.equal(ratio(), ceiling);
  let changes = 0;
  for (let i = 0; i < 80; i++) if (budget.sample(33, true)) changes++;
  assert.equal(changes, 3);
  assert.ok(Math.abs(ratio() - 0.7) < 1e-6);
  const low4K = budget.ratio(3840, 2160, 1, 1.25, 2000000);
  assert.ok(low4K < Math.sqrt(2000000 / (3840 * 2160)));
  for (let i = 0; i < 120; i++) assert.equal(budget.sample(16, true), false);
  for (let i = 0; i < 400; i++) assert.equal(budget.sample(16, false), false);
  assert.ok(Math.abs(ratio() - 0.7) < 1e-6);
  for (let i = 0; i < 600; i++) budget.sample(16, true);
  assert.equal(ratio(), ceiling);
  assert.ok(
    budget.ratio(3840, 2160, 2, 1.25, 2000000) ** 2 * 3840 * 2160 <= 2000000.01,
  );
});
test("a failed quality upgrade waits longer before trying again", () => {
  const budget = new RenderBudget();
  const run = (frames, ms) =>
    Array.from({ length: frames }, () => budget.sample(ms, true)).filter(
      Boolean,
    ).length;
  assert.equal(run(20, 32), 1);
  assert.equal(run(180, 16), 1);
  assert.equal(run(20, 32), 1);
  assert.equal(run(180, 16), 0);
  assert.equal(run(180, 16), 1);
});

test("repeated normals respect each placement and match the full precision transform before packing", () => {
  const root = new T.Group(),
    stone = new T.MeshStandardMaterial();
  const plate = new T.PlaneGeometry(2, 3, 3, 3);
  const expectedPositions = [],
    expectedNormals = [];
  for (const side of [1, -1]) {
    const mesh = part(root, plate, stone, 1, side, 4);
    mesh.rotation.set(side * 0.38, 0.24, 0.15);
    mesh.scale.set(side * 0.8, 0.7, 1.4);
    mesh.updateMatrix();
    const transformed = plate.clone().applyMatrix4(mesh.matrix);
    expectedPositions.push(...transformed.attributes.position.array);
    for (const v of transformed.attributes.normal.array)
      expectedNormals.push(Math.round(v * 32767));
  }
  bake(root, "compact");
  const { position, normal } = root.children[0].geometry.attributes;
  assert.deepEqual(position.array, new Float32Array(expectedPositions));
  assert.deepEqual(normal.array, new Int16Array(expectedNormals));
});

test("compact rigid batches keep mapped UVs, custom attributes and rotated unit normals", () => {
  const root = new T.Group();
  const surface = new T.BoxGeometry(2, 3, 4);
  const lamp = lit(0xffffff);
  const stone = new T.MeshStandardMaterial();
  const decal = new T.MeshBasicMaterial({ map: new T.Texture() });
  const custom = new T.ShaderMaterial();
  const render = (m) =>
    root.children.find((node) => node.material === m).geometry;
  const pivot = group(root, 1, 2, 3);
  pivot.rotation.set(0.31, 1.23, 0.42);
  pivot.scale.set(0.8, 1.5, 2);
  for (const mat of [lamp, stone, decal, custom])
    part(pivot, surface, mat, 0, 0, 0);
  bake(root, "compact");
  assert.equal(render(lamp).getAttribute("normal"), undefined);
  assert.equal(render(lamp).getAttribute("uv"), undefined);
  assert.equal(render(stone).getAttribute("uv"), undefined);
  assert.deepEqual(
    render(decal).attributes.uv.array,
    surface.attributes.uv.array,
  );
  const actual = render(stone).attributes.normal;
  const expected = render(custom).attributes.normal;
  assert.ok(actual.array instanceof Int16Array);
  assert.equal(actual.normalized, true);
  assert.ok(expected.array instanceof Float32Array);
  for (let i = 0; i < expected.count; i++)
    assert.ok(
      new T.Vector3()
        .fromBufferAttribute(actual, i)
        .distanceTo(new T.Vector3().fromBufferAttribute(expected, i)) < 0.00003,
    );
  assert.equal(render(custom).attributes.uv.count, 24);
  assert.equal(surface.attributes.normal.normalized, false);
});

test("closed drums keep cap winding, flat normals and seam UVs while sharing each centre", () => {
  const { closedCylinder } = require("./.compiled/closed-cylinder");
  for (const n of [3, 6, 8, 10, 12, 16, 24, 48, 64])
    for (const [top, bottom, height] of [
      [0.5, 0.5, 1],
      [0.31, 1, 1],
      [0.18, 0.08, 2.4],
      [0, 1, 2],
    ]) {
      const g = closedCylinder(top, bottom, height, n);
      const reference = new T.CylinderGeometry(top, bottom, height, n);
      assert.deepEqual(g.groups, reference.groups);
      assert.equal(g.index.count, reference.index.count);
      if (top)
        assert.equal(
          reference.attributes.position.count - g.attributes.position.count,
          2 * (n - 1),
        );
      const a = g.toNonIndexed(),
        b = reference.toNonIndexed();
      for (const key of ["position", "normal", "uv"])
        assert.deepEqual(a.attributes[key].array, b.attributes[key].array);
    }
});

test("reused plaza tools keep local transforms, material cuts and original packed normals", () => {
  const tools = require("./.compiled/parts.js");
  const stamp = tools.rigidTools();
  const lamp = lit(0xeaa242),
    metal = tools.metal(0x655332);
  function build(set) {
    const root = new T.Group();
    const a = set.box(root, metal, 1, 0, 2, 0.06, 3, 0.41);
    const b = set.box(root, lamp, 3, 0, 1, 0.06, 3, 0.41);
    const c = set.box(root, metal, 3, 0, 1, 0.06, 3, 0.41);
    c.rotation.set(0.73, 0.33, 0.91);
    c.scale.set(-2, 0.7, 0.4);
    const band = set.ring(root, metal, 2.3, 0.75, 0.05);
    const glow = set.ring(root, lamp, 2.3, 1.1, 0.05);
    const leg = set.drum(root, metal, 1, 0, 3, 0.5, 1, 6);
    const cap = set.drum(root, metal, 1, 1, 3, 0.5, 1, 12);
    assert.notEqual(leg.geometry, cap.geometry);
    assert.notEqual(band.geometry, glow.geometry);
    if (set === stamp) {
      assert.equal(a.geometry, b.geometry);
      assert.equal(a.geometry, c.geometry);
      assert.notEqual(
        a.geometry,
        tools.rigidTools().box(new T.Group(), metal, 1, 0, 2, 0.06, 3, 0.41)
          .geometry,
      );
    }
    bake(root, "compact");
    return root.children.map(({ geometry: g }) => [
      g.index.array,
      g.attributes.position.array,
      g.attributes.normal?.array,
    ]);
  }
  assert.deepEqual(build(stamp), build(tools));
});
test("thin trim keeps its dimensions and uses fewer triangles than a heavy rim", () => {
  const { ring, metal } = require("./.compiled/parts.js");
  const root = new T.Group();
  const small = ring(root, lit(0xffffff), 0.6, 0.69, 0.035);
  const large = ring(root, metal(0xffffff), 4.3, 1.0, 0.27);
  assert.ok(small.geometry.index.count < large.geometry.index.count / 3);
  for (const mesh of [small, large]) {
    const { radius, tubularSegments } = mesh.geometry.parameters;
    assert.ok(radius * (1 - Math.cos(Math.PI / tubularSegments)) <= 0.005);
  }
});

const { gateTravel } = require("./.compiled/portals.js");
const { skyway } = require("./.compiled/skyway.js");
const { reflectingPool } = require("./.compiled/well.js");
const { fallenPetals } = require("./.compiled/petals.js");

test("a sliding gate reverses in place and respects motion preferences", () => {
  for (const fps of [30, 60, 120]) {
    let opening = 0;
    for (let i = 0; i < fps / 5; i++)
      opening = gateTravel(opening, true, 1 / fps, false);
    assert.ok(Math.abs(opening - 0.2 / 0.46) < 1e-6);
    assert.ok(gateTravel(opening, false, 1 / fps, false) < opening);
    assert.equal(gateTravel(opening, true, 0, true), 1);
    assert.equal(gateTravel(opening, false, 0, true), 0);
    assert.equal(gateTravel(opening, true, 1, false), 1);
    assert.equal(gateTravel(opening, false, 1, false), 0);
  }
});

test("plaza animation stays light, advances by elapsed time, and freezes on reduced motion", () => {
  const poses = [];
  for (const fps of [24, 60, 144]) {
    const scene = new T.Scene();
    const land = group(scene);
    const palette = Object.fromEntries(
      [
        "ivory",
        "ink",
        "orange",
        "glass",
        "copper",
        "grey",
        "amber",
        "white",
      ].map((key) => [key, lit(0xffffff)]),
    );
    const { skyLighting } = require("./.compiled/glazing.js");
    const travel = skyway(
      scene,
      land,
      palette,
      skyLighting(new T.Texture(), new T.Vector3(1, 0, 0)),
    );
    const train = scene.children.find((node) => node !== land && node.isGroup);
    const water = reflectingPool(scene, land);
    const pool = scene.children.find((node) => node.material?.uniforms?.phase);
    const wind = fallenPetals(scene);
    const petals = scene.getObjectByName("Plaza petals");
    bake(land, "compact");
    let vertices = 0;
    scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const { attributes, index } = mesh.geometry;
      vertices += attributes.position.count;
      assert.ok(attributes.position.array.every(Number.isFinite));
      if (index)
        assert.ok(index.array.every((i) => i < attributes.position.count));
    });
    assert.ok(vertices < 10000, "the additions share a 10k vertex budget");
    const start = train.position.clone();
    for (let i = 0; i < fps; i++) {
      travel(1 / fps, false);
      water(1 / fps, false);
      wind(1 / fps, false);
    }
    const p = train.position.clone();
    assert.ok(start.distanceTo(p) > 1);
    assert.ok(Math.hypot(p.x, p.z) > 24);
    const before = pool.material.uniforms.phase.value;
    assert.ok(before > 0);
    assert.ok(petals.visible);
    travel(0.1, true);
    water(0.1, true);
    wind(0.1, true);
    assert.equal(petals.visible, false);
    assert.equal(pool.material.uniforms.phase.value, before);
    assert.ok(train.position.equals(p));
    poses.push(p);
  }
  for (const p of poses) assert.ok(poses[0].distanceTo(p) < 1e-6);
});

test("both archive trees shed petals over the walk without drifting into the well", (t) => {
  const scene = new T.Scene();
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  fallenPetals(scene);
  const leaves = scene.getObjectByName("Plaza petals");
  const { position, flight } = leaves.geometry.attributes;
  const { planters } = require("./.compiled/ship-layout");
  const { deckOpening } = require("./.compiled/deck-bounds");
  for (const bed of planters) {
    let count = 0;
    const phases = new Set();
    for (let i = 0; i < position.count; i += 7) {
      const x = position.getX(i),
        z = position.getZ(i);
      if (Math.hypot(x - bed.x, z - bed.z) > bed.radius) continue;
      count++;
      assert.ok(position.getY(i) > 3.1 && position.getY(i) < 4.9);
      const radius = Math.hypot(x, z) - flight.getZ(i) / 4096;
      assert.ok(radius > deckOpening + 0.5 && radius < 8.2);
      phases.add(Math.floor((4 * flight.getX(i)) / 65536));
    }
    assert.ok(count >= 6 && phases.size === 4, "missing flight at " + bed.x);
  }
});

test("turning between the elder and outer gardens keeps the full flight of every visible leaf in one draw", () => {
  const scene = new T.Scene(),
    advance = fallenPetals(scene);
  const mesh = scene.getObjectByName("Plaza petals"),
    g = mesh.geometry;
  const { position, flight } = g.attributes;
  const cycle = g.index.count / 2;
  assert.deepEqual(
    g.index.array.subarray(0, cycle),
    g.index.array.subarray(cycle),
  );
  assert.equal(g.drawRange.count, cycle);
  const bytes = Object.values(g.attributes).reduce(
    (sum, a) => sum + a.array.byteLength,
    g.index.array.byteLength,
  );
  assert.ok(bytes < 35000);
  const focus = new T.Vector3(),
    eye = new T.PerspectiveCamera(12, 390 / 844, 0.04, 200);
  const lens = new T.Frustum(),
    matrix = new T.Matrix4();
  function aim() {
    eye.position.copy(focus).y += 3;
    eye.lookAt(focus);
    eye.updateMatrixWorld();
    lens.setFromProjectionMatrix(
      matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse),
    );
    advance.clip(lens);
  }
  aim();
  advance(0.1, false);
  assert.equal(mesh.visible, false);
  const clock = mesh.material.uniforms.cycle;
  assert.ok(clock.value > 0);
  let peak = 0;
  for (let i = 0; i < position.count; i += 7) {
    const x = position.getX(i),
      z = position.getZ(i),
      radius = Math.hypot(x, z);
    for (const age of [0.03, 0.5, 0.97]) {
      const phase = flight.getW(i) * 0.0001 + age * 16;
      const radial =
        1 - ((flight.getZ(i) / 4096) * age * (0.65 + 0.35 * age)) / radius;
      const across = (0.56 * Math.sin(phase) + age * 1.25) / radius;
      focus.set(
        x * radial + z * across + age * (1 - age),
        0.045 +
          (1 - age) * position.getY(i) +
          Math.sin(age * Math.PI) * 0.14 * Math.cos(phase),
        z * radial - x * across,
      );
      aim();
      assert.ok(mesh.visible);
      const range = g.drawRange,
        start = (i / 7) * 18,
        slot = start < range.start ? start + cycle : start;
      assert.ok(range.start <= slot && range.start + range.count >= slot + 18);
      peak = Math.max(peak, range.count);
    }
  }
  assert.ok(peak < cycle);
  const before = clock.value;
  advance(0.1, true);
  aim();
  assert.equal(mesh.visible, false);
  assert.equal(clock.value, before);
  advance(0.1, false);
  assert.ok(mesh.visible);
  require("./.compiled/parts").disposeScene(scene);
});

test("a full turn at the plaza entrance drops the unseen arc without re-uploading leaves", () => {
  const scene = new T.Scene(),
    air = new (require("./.compiled/crosswind").Crosswind)(),
    advance = fallenPetals(scene, air.force);
  const leaves = scene.getObjectByName("Plaza petals"),
    g = leaves.geometry,
    cycle = g.index.count / 2;
  assert.equal(leaves.material.uniforms.crosswind, air.force);
  const matrix = new T.Matrix4(),
    lens = new T.Frustum();
  for (const [aspect, budget] of [
    [16 / 9, 240],
    [390 / 844, 100],
  ]) {
    const eye = new T.PerspectiveCamera(53, aspect, 0.04, 230);
    let submitted = 0,
      wraps = 0;
    for (let i = 0; i < 360; i++) {
      const a = (i * Math.PI) / 180;
      eye.position.set(6.5 * Math.sin(a), 2, 11 + 6.5 * Math.cos(a));
      eye.lookAt(0, 1.4, 11);
      eye.updateMatrixWorld();
      lens.setFromProjectionMatrix(
        matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse),
      );
      air.advance(1 / 60, false);
      advance(1 / 60, false);
      advance.clip(lens);
      assert.ok(leaves.visible);
      const { start, count } = g.drawRange;
      assert.ok(start < cycle && count <= cycle);
      if (start + count > cycle) wraps++;
      submitted += count / 3;
    }
    assert.ok(wraps > 0);
    assert.ok(submitted / 360 < budget);
  }
  for (const a of [g.index, ...Object.values(g.attributes)])
    assert.equal(a.version, 0);
  require("./.compiled/parts").disposeScene(scene);
});

test("the outer garden shares its repeated fixtures and keeps one worker bark map through the static bake", () => {
  const { garden } = require("./.compiled/plaza-garden.js");
  const { bake, metal, disposeScene } = require("./.compiled/parts.js");
  const { barkTexture } = require("./.compiled/wood.js");
  const root = new T.Group();
  const atlas = barkTexture(null);
  const { bark } = garden(
    root,
    metal(1),
    metal(2),
    metal(3),
    metal(4),
    () => new T.Texture(),
    atlas,
  );
  assert.equal(bark.map, atlas);
  assert.equal(bark.bumpMap, atlas);
  const arrays = new Set();
  let meshes = 0,
    indices = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    indices += g.index?.count ?? g.attributes.position.count;
    for (const a of [...Object.values(g.attributes), g.index])
      if (a) arrays.add(a.array.buffer);
  });
  const size = Array.from(arrays).reduce((s, b) => s + b.byteLength, 0);
  assert.equal(indices, 83022);
  assert.ok(meshes <= 1140, "one bark mesh per tree");
  assert.ok(arrays.size <= 1200, "temporary garden buffers " + arrays.size);
  assert.ok(size < 500000, "temporary garden attributes " + size);
  bake(root, "compact");
  assert.equal(root.children.length, 10);
  assert.equal(
    root.children.reduce(
      (n, o) =>
        n + (o.geometry.index?.count ?? o.geometry.attributes.position.count),
      0,
    ),
    indices,
  );
  assert.equal(
    root.children.find((o) => o.material === bark).material.map,
    atlas,
  );
  disposeScene(root);
});

test("the flame tile keeps petal clusters above the hanging leaves within the startup budget", () => {
  let strokes = 0, fills = 0, bottom = 0, bottomPetal = 0, petals = 0;
  const brush = {
    beginPath() {},
    moveTo(x, y) { this.start = y; },
    lineTo() {},
    quadraticCurveTo() {},
    stroke() { strokes++; },
    fill() {
      fills++;
      const rgb = parseInt(this.fillStyle.slice(1), 16);
      if ((rgb >> 16) > 2 * ((rgb >> 8) & 255)) {
        bottomPetal = Math.max(bottomPetal, this.start);
        petals++;
      } else {
        bottom = Math.max(bottom, this.start);
      }
    },
  };
  require("./.compiled/garden-paint").spray(brush, 291, true);
  assert.ok(petals > 1000 && bottomPetal > 320);
  assert.ok(bottom > bottomPetal + 50, "leave green tips below the flowers");
  assert.ok(fills + strokes <= 6000, "flame sheet painting cost");
});

test("the elder spreads over the lookout without stacking oversized cutouts", () => {
  const root = new T.Group();
  const { crown, foliage } = require("./.compiled/foliage").foliageCanopy(() => new T.Texture());
  const paint = lit(0xffffff);
  const palette = { ink: paint, white: paint, amber: paint, brass: paint };
  const { mesh } = require("./.compiled/elder").elder(root, crown, palette, paint);
  root.updateMatrixWorld(true);
  const bounds = new T.Box3(), tri = new T.Triangle();
  let area = 0, faces = 0;
  root.traverse((o) => {
    if (!foliage.includes(o.material)) return;
    bounds.expandByObject(o, true);
    const { attributes: { position }, index } = o.geometry;
    for (let i = 0; i < index.count; i += 3) {
      tri.a.fromBufferAttribute(position, index.getX(i));
      tri.b.fromBufferAttribute(position, index.getX(i + 1));
      tri.c.fromBufferAttribute(position, index.getX(i + 2));
      area += tri.getArea();
      faces++;
    }
  });
  assert.ok(bounds.min.y > 6 && bounds.max.y < 16);
  const span = bounds.getSize(new T.Vector3());
  assert.ok(span.x > 17 && span.z > 17);
  assert.ok(area > 1100 && area < 1450, "combined leaf area " + area);
  assert.equal(faces, 740);
  assert.ok(mesh.geometry.userData.shadowCount <= 23328);
  require("./.compiled/parts").disposeScene(root);
});

test("the whole outer canopy leaves room for the overhead camera", (t) => {
  const { garden } = require("./.compiled/plaza-garden.js");
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  });
  // Bound all painted twigs and the convex hull of each leaf's
  // Bezier controls, including the broadest stroke and a filter margin.
  const controls = [];
  function point(x, y) {
    controls.push(x, 512 - y);
  }
  const ink = {
    beginPath() {},
    fill() {},
    moveTo: point,
    quadraticCurveTo(x, y, u, v) {
      point(x, y);
      point(u, v);
    },
    lineTo: point,
    stroke() {},
  };
  globalThis.document = { createElement: () => ({ getContext: () => ink }) };
  const root = new T.Group();
  const paint = lit(0xffffff);
  const { foliage, breeze } = garden(root, paint, paint, paint, paint);
  const uniforms = foliage.map((leaf) => {
    const shader = { ...T.ShaderLib.basic, uniforms: {} };
    leaf.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes("float leafArea="));
    assert.ok(shader.vertexShader.includes("float facingSun="));
    assert.ok(shader.vertexShader.includes("canopyWorld"));
    assert.equal(shader.uniforms.crosswind, breeze.air.force);
    return shader.uniforms.breeze;
  });
  breeze(0.125, false);
  breeze(0.25, true);
  for (const uniform of uniforms) {
    assert.equal(uniform, uniforms[0]);
    assert.equal(uniform.value, 0.125);
  }
  root.updateMatrixWorld(true);
  const leaf = root.getObjectsByProperty("material", foliage[0])[0];
  const coords = leaf.geometry.attributes.uv;
  const faces = leaf.geometry.index;
  assert.equal(coords.count, 16);
  assert.equal(faces.count, 30);
  assert.ok(controls.length > 0);
  const at = (i) => new T.Vector2().fromBufferAttribute(coords, i);
  // Measure the actual triangle stream. A bounding box includes the
  // transparent corners which the folded layers now omit.
  let area = 0;
  for (let i = 0; i < faces.count; i += 3) {
    const a = at(faces.getX(i));
    const b = at(faces.getX(i + 1));
    const c = at(faces.getX(i + 2));
    area += 0.5 * Math.abs(b.sub(a).cross(c.sub(a)));
  }
  assert.ok(area < 2.31, "three foliage layers " + area);
  for (const outline of [
    [0, 3, 4, 5, 2, 1],
    [6, 9, 10, 11, 8, 7],
    [12, 14, 15, 13],
  ]) {
    let margin = Infinity;
    for (let i = 0; i < outline.length; i++) {
      const a = at(outline[i]).multiplyScalar(512);
      const b = at(outline[(i + 1) % outline.length]).multiplyScalar(512);
      const edge = b.sub(a).normalize();
      for (let j = 0; j < controls.length; j += 2) {
        const x = controls[j] - a.x,
          y = controls[j + 1] - a.y;
        margin = Math.min(margin, edge.x * y - edge.y * x);
      }
    }
    assert.ok(margin > 4, "clipped leaf or twig " + margin);
  }
  const v = new T.Vector3();
  let count = 0,
    nearest = Infinity;
  for (const arm of root.children) {
    if (!arm.isGroup) continue;
    const normal = new T.Vector3(0, 0, 1).applyQuaternion(arm.quaternion);
    arm.traverse((o) => {
      if (!o.isMesh || !o.material.alphaTest) return;
      const positions = o.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        v.fromBufferAttribute(positions, i).applyMatrix4(o.matrixWorld);
        nearest = Math.min(nearest, normal.dot(v));
        count++;
      }
    });
  }
  assert.equal(count, 23 * 15 * (6 + 6 + 4));
  assert.ok(
    nearest > require("./.compiled/deck-bounds.js").cameraEdge + 0.1 + 0.057,
    "leaf overhang " + nearest,
  );
});
test("foliage carries the fixed sunlight through tilted planter transforms and static merging", () => {
  const { foliageCanopy } = require("./.compiled/foliage.js");
  const { crown, breeze } = foliageCanopy(() => new T.Texture());
  const sun = new T.Vector3(-16, 24, -9).normalize();
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const root = new T.Group();
    const bed = group(root, 1, 2, 3);
    bed.rotation.set(0.225, yaw, 0, "YXZ");
    bed.scale.set(1, 0.7, 0.52);
    crown(bed, 0, 0, 0, 1, 1);
    bake(root, "compact");
    const leaves = root.children[0];
    leaves.updateMatrixWorld();
    const { color, position } = leaves.geometry.attributes;
    assert.ok(color.normalized && color.array instanceof Uint8Array);
    const shade = [], light = [];
    for (let i = 0; i < position.count; i++) {
      const delta = new T.Vector3()
        .fromBufferAttribute(position, i)
        .applyMatrix4(leaves.matrixWorld)
        .sub(bed.position);
      if (sun.dot(delta) < -0.14) shade.push(color.getX(i));
      if (sun.dot(delta) > 0.14) light.push(color.getX(i));
    }
    const mean = (a) => a.reduce((sum, n) => sum + n, 0) / a.length;
    assert.ok(mean(light) - mean(shade) > 0.2, "sun direction " + yaw);
    const version = color.version;
    breeze(0.2, false);
    assert.equal(color.version, version);
  }
});

test("the single player rig keeps layered silk and hair in one batch each", () => {
  const { explorer } = require("./.compiled/visitorModel.js");
  const count = (rig) => {
    let draws = 0,
      triangles = 0;
    rig.body.traverse((o) => {
      if (o.isMesh) {
        draws++;
        triangles +=
          (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
      }
    });
    return { draws, triangles };
  };
  const rig = explorer(new T.Group());
  const { draws, triangles } = count(rig);
  assert.equal(rig.pony.parent, rig.head);
  assert.equal(rig.pony.children.length, 1);
  assert.equal(rig.skirt.children.length, 1);
  assert.ok(
    draws <= 19 && triangles < 19000,
    JSON.stringify({ draws, triangles }),
  );
  // Silver hair carries blue shadows and an aqua gradient at the tips.
  for (const group of [rig.head, rig.pony]) {
    const { color, tailoring } = group.children[0].geometry.attributes;
    let silver = 0,
      blue = 0,
      end = 0;
    for (let i = 0; i < color.count; i++) {
      if (tailoring.getZ(i) !== (group === rig.pony ? 2 : 1)) continue;
      const r = color.getX(i),
        g = color.getY(i),
        b = color.getZ(i);
      assert.ok(r > 0 && r < g && g < b);
      if (r > 0.58 && b > 0.85) silver++;
      if (b - r > 0.41 && r < 0.17) blue++;
      if (tailoring.getY(i) > 80 && g - r > 0.18) end++;
    }
    assert.ok(silver > 20 && blue > 0);
    if (group === rig.pony) assert.ok(end > 30);
  }
});
test("cloth keeps packed normals and only the continuous face samples UVs", () => {
  const { explorer } = require("./.compiled/visitorModel.js");
  const { face, body, fabric } = explorer(new T.Group());
  const { uv, position } = face.geometry.attributes;
  assert.equal(uv.count, position.count);
  assert.ok(uv.array.every((v) => v >= 0 && v <= 1));
  let batches = 0;
  body.traverse((node) => {
    if (node.material !== fabric) return;
    batches++;
    const { normal, uv, position } = node.geometry.attributes;
    assert.equal(uv, undefined);
    assert.equal(normal.count, position.count);
    assert.ok(normal.normalized && normal.array instanceof Int16Array);
    assert.ok(position.array.every(Number.isFinite));
  });
  assert.ok(batches > 10);
});
test("rig colours stay linear with 16-bit normalized components", () => {
  const { explorer } = require("./.compiled/visitorModel.js");
  const scene = new T.Scene();
  explorer(scene);
  let vertices = 0;
  scene.traverse((o) => {
    const colors = o.geometry?.getAttribute("color");
    if (!colors) return;
    vertices += colors.count;
    assert.equal(colors.normalized, true);
    assert.ok(colors.array instanceof Uint16Array);
  });
  assert.ok(vertices > 4000);
});

test("sustained very slow motion frames still reduce resolution, isolated stalls do not", () => {
  const b = new RenderBudget();
  const scale = () => b.ratio(1200, 800, 1.5, 1.25, 2000000);
  const initial = scale();
  for (let i = 0; i < 10; i++) {
    b.sample(270, true);
    b.sample(17, true);
  }
  assert.equal(initial, scale());
  for (let i = 0; i < 15; i++) b.sample(205, false);
  assert.equal(initial, scale());
  for (let i = 0; i < 12; i++) b.sample(205, true);
  assert.ok(Math.abs(scale() - 0.7) < 1e-6);
});

function wellFixture(image) {
  const { archiveWell } = require("./.compiled/archive-well.js");
  const scene = new T.Scene();
  const land = group(scene);
  const m = Object.fromEntries(
    [
      "ivory",
      "ink",
      "grey",
      "orange",
      "glass",
      "copper",
      "brass",
      "amber",
      "white",
    ].map((name) => [name, lit(0xffffff)]),
  );
  const step = archiveWell(scene, land, m, lit(0xffccaa), image);
  bake(land, "compact");
  scene.updateMatrixWorld();
  return { scene, land, m, step, sun: scene.getObjectByName("Archive sun") };
}

test("the well curb has a solid ledge and both sides of the glass survive the descent", (t) => {
  const { wellRail } = require("./.compiled/well-rail");
  const { disposeScene } = require("./.compiled/parts");
  const { scene, land } = wellFixture();
  t.after(() => disposeScene(scene));
  const ray = new T.Raycaster();
  ray.far = 0.8;
  for (let i = 0; i < wellRail.posts; i++) {
    // Stay off the triangle seams and look between each pair of posts.
    const a = ((i + 0.47) * 2 * Math.PI) / wellRail.posts;
    const axis = new T.Vector3(Math.sin(a), 0, Math.cos(a));
    function first(r, y, direction) {
      ray.set(axis.clone().multiplyScalar(r).setY(y), direction);
      const [hit] = ray.intersectObject(land);
      assert.ok(hit, `missing face in bay ${i} from radius ${r} at ${y}`);
      return hit.point;
    }
    const down = new T.Vector3(0, -1, 0);
    const inward = axis.clone().negate();
    assert.ok(Math.abs(first(4.69, 0.72, down).y - 0.125) < 0.003);
    assert.ok(Math.abs(first(5.12, 0.03, inward).dot(axis) - 4.85) < 0.005);
    assert.ok(Math.abs(first(4.21, 0.06, axis).dot(axis) - 4.59) < 0.005);
    for (const p of [first(5.12, 0.6, inward), first(4.21, 0.6, axis)]) {
      assert.ok(Math.abs(p.dot(axis) - wellRail.radius) < 0.005);
    }
  }
});

test("the well lamps meet the deck and their reflections without growing the guard budget", (t) => {
  const { wellGuard } = require("./.compiled/well-guard");
  const { wellRail } = require("./.compiled/well-rail");
  const { deckY } = require("./.compiled/deck-bounds");
  const { disposeScene } = require("./.compiled/parts");
  const { glazing, skyLighting } = require("./.compiled/glazing");
  const glass = glazing(skyLighting(new T.Texture(), new T.Vector3(1, 0, 0)));
  const m = Object.fromEntries(
    ["ink", "brass", "grey", "orange", "copper", "ivory"].map((name) => [
      name,
      new T.MeshStandardMaterial(),
    ]),
  );
  m.white = lit(0xffffff);
  const land = new T.Group();
  t.after(() => disposeScene(land));
  wellGuard(land, m, glass);
  bake(land, "compact");
  land.updateMatrixWorld(true);
  const ray = new T.Raycaster();
  ray.far = 0.5;
  for (let i = 0; i < wellRail.posts; i++) {
    const a = (i * 2 * Math.PI) / wellRail.posts;
    const axis = new T.Vector3(Math.sin(a), 0, Math.cos(a));
    ray.set(
      axis.clone().multiplyScalar(5.2).setY(wellRail.lampY),
      axis.clone().negate(),
    );
    const [port] = ray.intersectObject(land);
    assert.equal(port?.object.material, m.white);
    assert.ok(Math.abs(port.point.dot(axis) - wellRail.lamp) < 0.001);
    // The brass lip is exposed to both the sunlight and the street.
    ray.ray.origin.y = wellRail.lampY + 0.056;
    const [lip] = ray.intersectObject(land);
    assert.equal(lip?.object.material, m.brass);
    assert.ok(lip.face.normal.y > 0.5 && lip.face.normal.dot(axis) > 0.5);
    ray.ray.origin.y = deckY + 0.01;
    const [base] = ray.intersectObject(land);
    assert.equal(base?.object.material, m.ink);

    // Both sides close against the curb, even from grazing angles.
    const tangent = new T.Vector3(axis.z, 0, -axis.x);
    for (const side of [-1, 1]) {
      const at = axis.clone().multiplyScalar(wellRail.lamp - 0.019);
      at.y = wellRail.lampY;
      ray.set(at.addScaledVector(tangent, side * 0.35), tangent.clone().multiplyScalar(-side));
      const [cap] = ray.intersectObject(land);
      assert.equal(cap?.object.material, m.ink);
      assert.ok(cap.face.normal.dot(ray.ray.direction) < -0.9);
    }
  }
  // Check the glass using the same six horizontal ticks per bay as the
  // shader. Clamps at both ends must line up across the wraparound.
  const pane = land.children.find((mesh) => mesh.material === glass);
  const { position, uv } = pane.geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    const angle = (uv.getX(i) * 2 * Math.PI) / (6 * wellRail.posts);
    const p = new T.Vector3().fromBufferAttribute(position, i);
    const axis = new T.Vector3(Math.sin(angle), 0, Math.cos(angle));
    assert.ok(p.setY(0).distanceTo(axis.multiplyScalar(wellRail.radius)) < 0.001);
  }
  let bytes = 0,
    triangles = 0;
  for (const { geometry: g } of land.children) {
    for (const attr of [g.index, ...Object.values(g.attributes)]) {
      bytes += attr.array.byteLength;
    }
    triangles += g.index.count / 3;
  }
  // The original one-sided guard used eight draws and 5,472 triangles.
  assert.ok(land.children.length <= 8);
  assert.ok(triangles <= 5136);
  assert.ok(bytes <= 112720);
});

test("the open guard and lily basin leave a clear view of the four-storey shaft", () => {
  const { scene, land } = wellFixture();
  const ray = new T.Raycaster();
  for (let i = -7; i <= 7; i++) {
    const angle = i * 0.19;
    ray.set(
      new T.Vector3(1.39 * Math.sin(angle), 7, 1.39 * Math.cos(angle)),
      new T.Vector3(0, -1, 0),
    );
    const hit = ray.intersectObject(land)[0];
    assert.ok(hit && hit.point.y < -4.5 && hit.point.y > -5);
  }
  let faces = 0,
    draws = 0;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const { index, attributes } = o.geometry;
    assert.ok(attributes.position.array.every(Number.isFinite));
    if (index)
      assert.ok(index.array.every((i) => i < attributes.position.count));
    faces +=
      ((index?.count ?? attributes.position.count) / 3) *
      (o.isInstancedMesh ? o.count : 1);
    draws++;
  });
  assert.ok(
    faces < 27000 && draws <= 20,
    faces + " triangles in " + draws + " batches",
  );
});

test("approaching the archive raises the sun independently of frame rate and reduced motion freezes both rings", () => {
  const heights = [];
  for (const hz of [24, 60, 144]) {
    const { scene, sun, step } = wellFixture();
    const start = sun.position.y;
    for (let i = 0; i < hz; i++) step(1 / hz, false, true);
    assert.ok(sun.position.y > start + 0.65);
    heights.push(sun.position.y);
    const { phase, charge } = sun.material.uniforms;
    const saved = phase.value;
    step(0, true, true);
    scene.updateMatrixWorld();
    const matrices = scene.children.map((o) => o.matrixWorld.clone());
    step(0.5, true, true);
    scene.updateMatrixWorld();
    assert.equal(phase.value, saved);
    assert.equal(charge.value, 1);
    assert.ok(
      scene.children.every((o, i) => o.matrixWorld.equals(matrices[i])),
    );
    step(0, true, false);
    assert.equal(charge.value, 0);
    assert.equal(sun.scale.x, 1);
    assert.ok(sun.position.y < start + 0.081);
  }
  assert.ok(Math.max(...heights) - Math.min(...heights) < 1e-6);
});

test("the well light and both reflected discs follow the sun through the same stroke", (t) => {
  const { solarImage, solarProjection } = require("./.compiled/archive-sun");
  const { deck } = require("./.compiled/plaza-deck");
  const { reflectingPool } = require("./.compiled/well");
  const { fixLocal, disposeScene } = require("./.compiled/parts");
  const lamp = new T.PointLight();
  fixLocal(lamp);
  const image = solarImage(lamp);
  const { scene, land, step, sun } = wellFixture(image);
  scene.add(lamp);
  const pool = reflectingPool(scene, land, image.disc);
  const stone = new T.DataTexture();
  const map = new T.Texture();
  const floor = deck(land, stone, { uniforms: {} }, () => map, image.disc);
  t.after(() => {
    disposeScene(scene);
    stone.dispose();
    map.dispose();
  });
  for (const courtOnly of [true, false]) {
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    floor.userData.courtOnly = courtOnly;
    floor.onBeforeCompile(shader);
    assert.equal(shader.uniforms.solarDisc, pool.material.uniforms.solarDisc);
    for (const code of [shader.fragmentShader, pool.material.fragmentShader]) {
      assert.ok(code.includes(solarProjection));
      assert.equal(code.match(/solarMiss\(/g).length, 2);
    }
  }
  // Folding the rim must land on all 24 posts, including both sides
  // of the longitude seam and the centres of the glass panes.
  assert.doesNotMatch(pool.material.fragmentShader, /atan\(/);
  const { wellRail } = require("./.compiled/well-rail");
  for (let i = -720; i <= 720; i++) {
    const angle = i * Math.PI / 720;
    const x = Math.sin(angle), z = Math.cos(angle);
    const four = 4 * x * z * (z * z - x * x);
    const post = Math.abs(four * (3 - 4 * four * four));
    const target = Math.abs(Math.sin(angle * wellRail.posts / 2));
    assert.ok(Math.abs(post - target) < 1e-12);
  }
  const disk = pool.material.uniforms.solarDisc.value;
  const world = new T.Vector3();
  for (const near of [false, true]) {
    step(0, true, near);
    const rest = disk.clone();
    for (const progress of [0, 0.13, 0.24, 0.28, 0.35, 0.56, 0.27, 0]) {
      step(0, false, near, progress);
      assert.equal(disk.x, sun.position.y);
      assert.equal(disk.y, 0.72 * sun.scale.x);
      assert.equal(lamp.getWorldPosition(world).y, disk.x);
      assert.ok(disk.x >= rest.x);
      if (progress >= 0.35) assert.ok(disk.x > rest.x + 0.36);
    }
    assert.ok(rest.equals(disk));
    step(0.4, true, near, 0.5);
    assert.ok(rest.equals(disk));
  }
});

test("the archive levels its races, parts the two sets of jaws and sends one pulse down the winding", () => {
  const { scene, step } = wellFixture();
  const inner = scene.getObjectByName("Archive inner race"),
    outer = scene.getObjectByName("Archive outer race"),
    jaws = scene.getObjectByName("Archive clutch");
  const waves = [];
  scene.traverse((o) => {
    if (o.material?.uniforms?.front) waves.push(o.material.uniforms.front);
  });
  assert.equal(waves.length, 3);
  assert.equal(new Set(waves).size, 1);
  const matrix = new T.Matrix4(),
    point = new T.Vector3();
  function radius(i) {
    jaws.getMatrixAt(i, matrix);
    const p = point.setFromMatrixPosition(matrix);
    return Math.hypot(p.x, p.z);
  }
  step(0, true, true);
  const rest = jaws.instanceMatrix.array.slice();
  const start = radius(0),
    version = jaws.instanceMatrix.version;
  for (let i = 0; i < 24; i++) step(1 / 24, false, true);
  assert.equal(jaws.instanceMatrix.version, version);
  step(0, false, true, 0.25);
  assert.ok(radius(1) > radius(0) + 0.09);
  assert.ok(Math.abs(radius(1) - radius(9)) < 1e-6);
  assert.ok(Math.abs(inner.rotation.z) + Math.abs(outer.rotation.x) < 1e-6);
  assert.ok(Math.abs(outer.position.y - inner.position.y) < 0.02);
  const mid = jaws.instanceMatrix.array.slice();
  let previous = waves[0].value;
  for (let i = 26; i <= 58; i++) {
    step(0.033, false, true, i / 100);
    assert.ok(waves[0].value <= previous);
    previous = waves[0].value;
  }
  assert.ok(previous < -6.12);
  assert.ok(outer.position.y - inner.position.y > 1.1);
  assert.equal(jaws.count, 16);
  for (let i = 0; i < jaws.count; i++) {
    assert.ok(Math.abs(radius(i) - start - 0.283) < 1e-6);
    const attr = jaws.geometry.attributes.position;
    for (let v = 0; v < attr.count; v++) {
      point.fromBufferAttribute(attr, v).applyMatrix4(matrix);
      assert.ok(jaws.boundingSphere.containsPoint(point));
      assert.ok(Math.hypot(point.x, point.z) < 1.79);
    }
  }
  step(0, false, true, 0.25);
  assert.deepEqual(jaws.instanceMatrix.array, mid);
  step(0, false, true, 0);
  assert.deepEqual(jaws.instanceMatrix.array, rest);
  const still = jaws.instanceMatrix.version;
  step(0.4, true, true, 0.35);
  assert.equal(jaws.instanceMatrix.version, still);
  assert.equal(inner.position.y, outer.position.y);
  assert.ok(waves[0].value > 5);
});

test("plasma and both rotating races are closed with outward normals after packing", () => {
  const { scene, sun } = wellFixture();
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  const cross = new T.Vector3(),
    n = new T.Vector3();
  for (const mesh of [
    sun,
    scene.getObjectByName("Archive inner race").children[0],
    scene.getObjectByName("Archive outer race").children[0],
  ]) {
    const { index, attributes } = mesh.geometry;
    const { position, normal } = attributes;
    assert.ok(position.normalized && position.array instanceof Int16Array);
    const edges = new Map();
    // The meridian and the cut between adjacent enamel bands may have
    // different attributes. Weld by the exact three packed coordinates.
    const ids = Array.from({ length: position.count }, (_, i) =>
      position.array.subarray(3 * i, 3 * i + 3).join(","),
    );
    for (let i = 0; i < index.count; i += 3) {
      const at = (j) => index.getX(i + (j % 3));
      a.fromBufferAttribute(position, at(0));
      b.fromBufferAttribute(position, at(1));
      c.fromBufferAttribute(position, at(2));
      cross.crossVectors(b.sub(a), c.sub(a));
      assert.ok(cross.lengthSq() > 1e-14);
      cross.normalize();
      if (mesh === sun) assert.ok(cross.dot(a) > 0.715, "solar silhouette");
      for (let j = 0; j < 3; j++) {
        const x = ids[at(j)],
          y = ids[at(j + 1)];
        const edge = x < y ? x + "/" + y : y + "/" + x;
        const direction = x < y ? 1 : -1;
        if (edges.has(edge)) {
          assert.equal(edges.get(edge), -direction);
          edges.set(edge, 0);
        } else edges.set(edge, direction);
        if (normal)
          assert.ok(cross.dot(n.fromBufferAttribute(normal, at(j))) > 0);
      }
    }
    assert.ok([...edges.values()].every((edge) => edge === 0));
  }
});

test("the paired shutters stay captive, clear the sun and retrace the entry stroke", () => {
  const { scene, step, sun } = wellFixture();
  const inner = scene.getObjectByName("Archive inner race").children[0];
  const outer = scene.getObjectByName("Archive outer race").children[0];
  assert.equal(inner.material, outer.material);
  const shader = {
    uniforms: {},
    vertexShader: T.ShaderLib.standard.vertexShader,
    fragmentShader: T.ShaderLib.standard.fragmentShader,
  };
  inner.material.onBeforeCompile(shader);
  const { coupling, proximity } = shader.uniforms;
  assert.equal(proximity, sun.material.uniforms.charge);
  const p = new T.Vector3(),
    delta = new T.Vector3();
  for (const [wheel, radius] of [
    [inner, 1.13],
    [outer, 1.58],
  ]) {
    const g = wheel.geometry;
    const { position, dial } = g.attributes;
    const slides = [];
    for (let i = 0; i < dial.count; i++) {
      if (dial.getZ(i) < 8) continue;
      delta.set(dial.getX(i) - 128, 0, dial.getY(i) - 128).divideScalar(2048);
      assert.ok(Math.abs(delta.length() - radius * 0.034) < 0.0004);
      // No gap opens between a sliding cover and its seat.
      for (const progress of [0, 0.5, 1]) {
        p.fromBufferAttribute(position, i).addScaledVector(
          delta,
          progress / wheel.scale.x,
        );
        assert.ok(g.boundingSphere.containsPoint(p));
        assert.ok(g.boundingBox.containsPoint(p));
        p.applyMatrix4(wheel.matrix);
        const raised = dial.getZ(i) === 9;
        assert.ok(
          raised ? p.length() > radius + 0.15 : p.length() < radius + 0.13,
        );
        assert.ok(p.length() < radius + 0.173);
      }
      if (slides.length % 16 >= 8)
        assert.equal(delta.dot(slides[slides.length - 8]), -delta.lengthSq());
      slides.push(delta.clone());
    }
    assert.equal(slides.length, 8 * 2 * 8);
  }
  step(0, true, true);
  assert.equal(coupling.value, 0);
  const opening = [];
  for (let i = 0; i <= 40; i++) {
    step(0, false, true, i / 100);
    opening.push(coupling.value);
    if (i) assert.ok(opening[i] >= opening[i - 1]);
  }
  assert.equal(opening[24], 1);
  assert.ok(opening[15] > 0 && opening[15] < 1);
  for (let i = 40; i >= 0; i--) {
    step(0, false, true, i / 100);
    assert.equal(coupling.value, opening[i]);
  }
  step(1, true, true, 0.31);
  assert.equal(coupling.value, 0);
  assert.equal(inner.geometry.attributes.dial.version, 0);
});

test("the corona keeps one clock with the emitter and bounds the glow even from above", () => {
  const { scene, step, sun } = wellFixture();
  const column = scene.getObjectByName("Archive corona");
  const glow = column.material.uniforms;
  assert.equal(glow.charge, sun.material.uniforms.charge);
  assert.equal(glow.phase, sun.material.uniforms.phase);
  assert.equal(column.material.depthWrite, false);
  const g = column.geometry;
  const p = g.attributes.position;
  const center = column.position.y,
    radius = g.boundingSphere.radius;
  const { prominence } = require("./.compiled/archive-sun");
  assert.ok(p.normalized && p.array instanceof Int16Array);
  const strips = new Map();
  let area = 0;
  const points = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  for (let i = 0; i < g.index.count; i += 3) {
    const [a, b, c] = points.map((v, j) =>
      v.fromBufferAttribute(p, g.index.getX(i + j)),
    );
    assert.equal(a.z, b.z);
    assert.equal(b.z, c.z);
    if (a.z < 0) {
      // Encoded x is progress, not a spatial coordinate. Bound each
      // triangle by half the full ribbon width times its longest edge.
      const k = Math.round(-8 * a.z);
      const u = Math.min(a.x, b.x, c.x), v = Math.max(a.x, b.x, c.x);
      assert.ok(k > 0 && k <= 6 && u >= 0 && v <= 1 && v > u);
      const section = strips.get(k) ?? new Map();
      section.set(u, (section.get(u) ?? 0) + 1);
      strips.set(k, section);
      const arc = (v - u) * Math.PI;
      const length = arc * Math.max(prominence.peak + prominence.lift -
        (0.72 - prominence.depth), prominence.span + prominence.flare);
      area += prominence.width * (length + 2 * prominence.width);
      continue;
    }
    const scale = a.z === 0 ? (2 * 0.72 * 1.14) ** 2 : 3.52 - 0.532;
    area += b.sub(a).cross(c.sub(a)).length() * 0.5 * scale;
  }
  assert.equal(strips.size, 6);
  for (const strip of strips.values()) {
    assert.equal(strip.size, 9);
    for (const triangles of strip.values()) assert.equal(triangles, 2);
  }
  assert.ok(area < 9.4, "additive area " + area);
  for (let i = 0; i <= 160; i++) {
    step(0.06, false, i >= 20, i / 160);
    assert.equal(glow.height.value, sun.position.y);
    for (let j = 0; j < p.count; j++) {
      if (p.getZ(j) < 0) {
        // Any rotation preserves the distance to the spindle centre.
        // Both feet stay under the packed photosphere at maximum reach.
        const t = p.getX(j), angle = Math.PI * t;
        const ball = 0.72 * sun.scale.x;
        const root = ball - prominence.depth;
        const high = root + Math.sin(angle) *
          (prominence.peak + prominence.lift - root);
        const far = Math.cos(angle) * (prominence.span + prominence.flare);
        const extent = Math.hypot(high, far) + prominence.width;
        assert.equal(Math.abs(p.getY(j)), 1);
        if (t === 0 || t === 1) assert.ok(extent < ball - 0.005);
        assert.ok(extent < 1.02, "inner bearing clearance");
        assert.ok(Math.abs(sun.position.y - center) + extent < radius);
      } else if (p.getZ(j) === 0) {
        const r = 2 * Math.hypot(p.getX(j), p.getY(j));
        assert.ok(r > 0.9);
        assert.ok(
          Math.abs(sun.position.y - center) + r * 0.72 * sun.scale.x < radius,
        );
      } else {
        const h = T.MathUtils.lerp(0.532, sun.position.y, p.getY(j));
        assert.ok(Math.hypot(p.getX(j), h - center) < radius);
      }
    }
  }
});

test("two bearings, thirty-two shutters, plasma and beam need only four draws", () => {
  const { scene, land } = wellFixture();
  let faces = 0,
    bytes = 0,
    draws = 0;
  for (const item of scene.children) {
    if (item === land || item.name === "Archive clutch") continue;
    item.traverse((mesh) => {
      if (!mesh.isMesh) return;
      draws++;
      const g = mesh.geometry;
      faces += g.index.count / 3;
      bytes += g.index.array.byteLength;
      for (const attr of Object.values(g.attributes))
        bytes += attr.array.byteLength;
    });
  }
  assert.equal(draws, 4);
  assert.ok(faces <= 3790, faces);
  assert.ok(bytes <= 60400, bytes);
});

test("each machined collar and the gallery lights close around the descent", (t) => {
  const { scene, land, m } = wellFixture();
  t.after(() => require("./.compiled/parts").disposeScene(scene));
  const ray = new T.Raycaster();
  // Look between the rods. The eight gallery posts and tower feet
  // can be closer to the lens than the flange being checked.
  const grey = land.getObjectByProperty("material", m.grey);
  const lens = land.getObjectByProperty("material", m.amber);
  for (let i = 0; i < 12; i++) {
    const angle = (i + 0.44) * Math.PI / 6;
    const axis = new T.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const inward = axis.clone().negate();
    for (let j = 0; j < 4; j++) {
      for (const dy of [-0.084, -0.04, 0.02, 0.067, 0.09]) {
        ray.set(axis.clone().multiplyScalar(2.1).setY(-0.71 - j * 1.19 + dy), inward);
        const hit = ray.intersectObject(land)[0];
        assert.ok(hit && hit.distance >= 1.10 && hit.distance < 1.20);
      }
      for (const dy of [-0.081, -0.055, -0.029, -0.012]) {
        ray.set(axis.clone().multiplyScalar(2.1).setY(-j * 1.53 + dy), axis);
        const lit = dy > -0.069 && dy < -0.017;
        const hit = ray.intersectObject(lit ? lens : grey).find((h) => h.distance > 0.65);
        assert.ok(hit && Math.abs(hit.distance - (lit ? 0.695 : 0.72)) < 0.006);
      }
    }
  }
});

test("entrance cameras start on the walk lens and frame the extended instrument without moving the player", () => {
  const { entryLens } = require("./.compiled/entry-lens.js");
  const { entranceYaw } = require("./.compiled/atlas.js");
  const { zones } = require("./.compiled/zones.js");
  for (const site of zones.filter((z) => z.id !== "core"))
    for (const aspect of [0.38, 0.45, 1, 1.29, 1.41, 1.8]) {
      const a = entranceYaw(site);
      const camera = new T.PerspectiveCamera(53, aspect, 0.1, 200);
      camera.position.set(
        site.x + 9 * Math.sin(a + 1.23),
        3.45,
        site.z + 9 * Math.cos(a + 1.23),
      );
      camera.lookAt(site.x, 1.6, site.z);
      const pos = camera.position.clone(),
        orientation = camera.quaternion.clone();
      const shot = entryLens(camera, site);
      assert.ok(shot(0).position.distanceTo(pos) < 1e-6);
      assert.ok(shot(0).quaternion.angleTo(orientation) < 1e-6);
      for (let i = 0; i <= 100; i++) {
        const view = shot(i / 100);
        assert.ok(view.matrixWorld.elements.every(Number.isFinite));
        assert.ok(view.position.y > 1.5);
        assert.equal(view.aspect, aspect);
      }
      const eye = shot(1);
      const { axis, base } = require("./.compiled/entry-lens.js").socket(site);
      const center = new T.Vector3(0, 0, 1.57)
        .applyQuaternion(axis)
        .add(base)
        .project(eye);
      assert.ok(
        Math.abs(center.x) < 1e-5 &&
          Math.abs(center.y - 0.172) < 1e-5 &&
          center.z > 0 &&
          center.z < 1,
      );
      // Rim of each fully deployed 20-tooth wheel, before entering a page.
      for (const side of [-1, 1])
        for (let i = 0; i < 40; i++) {
          const a = (i * Math.PI) / 20;
          const tooth = new T.Vector3(
            side * 1.161 + 0.19 * Math.cos(a),
            0.319 + 0.19 * Math.sin(a),
            1.085,
          )
            .applyQuaternion(axis)
            .add(base)
            .project(eye);
          assert.ok(
            Math.abs(tooth.x) < 0.97 && Math.abs(tooth.y) < 0.95,
            site.id + " gear " + tooth.x + " " + tooth.y,
          );
        }
      // The full radial envelope remains tappable on portrait and landscape.
      for (const side of [-1, 1]) {
        const rim = new T.Vector3(side * 0.8, 0, 1.57)
          .applyQuaternion(axis)
          .add(base)
          .project(eye);
        assert.ok(Math.abs(rim.x) < 0.96 && Math.abs(rim.y) < 0.94);
      }
      assert.deepEqual(camera.position, pos);
      assert.ok(camera.quaternion.equals(orientation));
    }
});

test("deployed devices stay within their draw budget and rotate without moving the socket", async () => {
  const { roomSource } = require("./.compiled/room-loader.js");
  const { instrument } = require("./.compiled/instrument.js");
  const { disposeScene } = require("./.compiled/parts.js");
  for (const id of ["sky", "plaza"]) {
    const device = instrument((await roomSource.load(id)).device);
    const { model, root } = device;
    device.update(0, 0);
    assert.equal(root.visible, false);
    device.update(0.8, 0);
    root.updateMatrixWorld(true);
    const mid = model.getWorldPosition(new T.Vector3());
    device.update(1, 0);
    root.updateMatrixWorld(true);
    const end = model.getWorldPosition(new T.Vector3());
    assert.ok(mid.z < end.z);
    assert.ok(Math.abs(end.z - 1.57) < 1e-6);
    const turn = model.quaternion.clone();
    device.rotate(62, -11);
    device.update(1, 0.2);
    root.updateMatrixWorld(true);
    assert.ok(turn.angleTo(model.quaternion) > 0.3);
    assert.ok(model.getWorldPosition(new T.Vector3()).distanceTo(end) < 1e-8);
    let draws = 0,
      faces = 0;
    root.traverseVisible((obj) => {
      if (!obj.isMesh) return;
      draws++;
      faces +=
        (obj.geometry.index ?? obj.geometry.attributes.position).count / 3;
      assert.ok(obj.matrixWorld.elements.every(Number.isFinite));
    });
    assert.ok(
      draws > 4 && draws <= 64 && faces <= 60000,
      id + " " + draws + " calls and " + faces + " faces",
    );
    disposeScene(root);
  }
});

test("a rear or oblique approach never crosses the building or the instrument", () => {
  const { entryLens, socket } = require("./.compiled/entry-lens.js");
  const { entranceYaw } = require("./.compiled/atlas.js");
  const { zones } = require("./.compiled/zones.js");
  for (const site of zones.filter((z) => z.id !== "core")) {
    const { base, axis } = socket(site);
    const end = new T.Vector3(0, 0, 1.57).applyQuaternion(axis).add(base);
    for (const offset of [-3.14, -2.2, 0, 1.7, 2.9]) {
      const a = entranceYaw(site) + offset;
      const camera = new T.PerspectiveCamera(53, 1.4, 0.1, 200);
      camera.position.set(
        site.x + (site.radius + 1.16) * Math.sin(a),
        2.9,
        site.z + (site.radius + 1.16) * Math.cos(a),
      );
      camera.lookAt(site.x, 1.6, site.z);
      const shot = entryLens(camera, site);
      let prior = camera.position.clone();
      for (let i = 1; i <= 180; i++) {
        const eye = shot(i / 180).position;
        assert.ok(Math.hypot(eye.x - site.x, eye.z - site.z) > site.radius);
        assert.ok(eye.distanceTo(end) > 1.4);
        assert.ok(eye.distanceTo(prior) < 0.26);
        prior.copy(eye);
      }
    }
  }
});

test("the journal leaf turns around the binding without stretching either edge", () => {
  const { foldPage } = require("./.compiled/journal.js");
  const geo = new T.PlaneGeometry(0.548, 0.742, 28, 1);
  const pos = geo.attributes.position;
  const v = (i) => new T.Vector3().fromBufferAttribute(pos, i);
  for (let step = 0; step <= 40; step++) {
    foldPage(geo, step / 40);
    let width = 0;
    for (let i = 0; i <= 28; i++) {
      if (i) width += v(i).distanceTo(v(i - 1));
      assert.ok(Math.abs(v(i).distanceTo(v(i + 29)) - 0.742) < 1e-6);
    }
    assert.ok(Math.abs(width - 0.548) < 0.0001);
    if (step === 0) assert.ok(v(28).x > 0.5);
    if (step === 20) assert.ok(v(28).z > 0.58);
    if (step === 40) assert.ok(v(28).x < -0.5);
  }
  geo.dispose();
});

test("the final shot centres the released object and keeps both margins of a page in frame", () => {
  const {
    entryLens,
    readingLens,
    socket,
    deployedReach,
  } = require("./.compiled/entry-lens.js");
  const { zones } = require("./.compiled/zones.js");
  for (const [id, z] of [
    ["desk", 0.446],
    ["sky", 0.58],
    ["lab", 0.34],
  ]) {
    const site = zones.find((zone) => zone.id === id);
    const { base, axis } = socket(site);
    for (const aspect of [0.45, 1, 1.8, 2.35]) {
      const start = new T.PerspectiveCamera(53, aspect, 0.05, 200);
      start.position.set(site.x, 2, site.z + 9);
      const dock = entryLens(start, site);
      const focus = readingLens(site);
      const initial = dock(1).position.clone();
      assert.ok(initial.equals(focus(dock(1), 0).position));
      const view = focus(dock(1), 1);
      const project = (x, y) =>
        new T.Vector3(x, y, deployedReach + z)
          .applyQuaternion(axis)
          .add(base)
          .project(view);
      const center = project(0, 0);
      assert.ok(
        Math.hypot(center.x, center.y) < 1e-5 && Math.abs(center.z) < 1,
        id,
      );
      if (id === "desk")
        for (const x of [-0.274, 0.274])
          for (const y of [-0.371, 0.371]) {
            const point = project(x, y);
            assert.ok(Math.abs(point.x) < 0.95 && Math.abs(point.y) < 0.95);
          }
    }
  }
});

test("the lab carriage can scrub to launch without rebuilding the table or trajectory", () => {
  const { labBench } = require("./.compiled/lab-bench.js");
  const { flight, layout } = require("./.compiled/physics.js");
  const scene = new T.Scene(),
    render = labBench(scene),
    f = flight(38, 25),
    fit = layout(f);
  const snapshot = () => {
    const ids = [];
    scene.traverse((node) => {
      if (node.geometry) ids.push(node.geometry.uuid);
    });
    return ids;
  };
  render(f, undefined, fit, 0);
  const start = snapshot();
  assert.ok(start.length > 5);
  for (let i = 60; i >= 0; i--)
    render(f, undefined, fit, (f.duration * i) / 60);
  assert.deepEqual(snapshot(), start);
});

test("when the controls open, the machine's table lands inside the interactive surface", () => {
  const {
    entryLens,
    readingLens,
    socket,
    deployedReach,
    focusDepth,
  } = require("./.compiled/entry-lens.js");
  const site = require("./.compiled/zones.js").zones.find(
    (z) => z.id === "lab",
  );
  const { axis, base } = socket(site);
  for (const [w, h, left, top, width, height] of [
    [1366, 800, 27, 145, 902, 479],
    [390, 844, 10, 99, 370, 230],
    [568, 320, 8, 84, 345, 125],
    [844, 390, 8, 84, 544, 195],
  ]) {
    const frame = {
      x: (left + width / 2) / w,
      y: (top + height / 2) / h,
      width: width / w,
      height: height / h,
    };
    const start = new T.PerspectiveCamera(53, w / h, 0.1, 200);
    start.position.set(site.x, 2, site.z + 9);
    const camera = readingLens(site)(entryLens(start, site)(1), 1, frame);
    function xy(x, y, z) {
      const ndc = new T.Vector3(x, y, z + deployedReach + focusDepth.lab)
        .applyQuaternion(axis)
        .add(base)
        .project(camera);
      return [((ndc.x + 1) * w) / 2, ((1 - ndc.y) * h) / 2];
    }
    const center = xy(0, 0, 0);
    assert.ok(
      Math.abs(center[0] - w * frame.x) < 0.001 &&
        Math.abs(center[1] - h * frame.y) < 0.001,
    );
    for (const [x, y, z] of [
      [0, 0.36, 0],
      [-0.762, -0.25, 0.258],
      [0.762, -0.25, 0.258],
      [0.762, -0.195, -0.258],
      [-0.762, -0.195, -0.258],
    ]) {
      const [u, v] = xy(x, y, z);
      assert.ok(
        u > left && u < left + width && v > top && v < top + height,
        JSON.stringify({ w, u, v }),
      );
    }
  }
});
test("lab scrub, comparison and reverse flight preserve all table buffers at both slider limits", () => {
  const { labBench } = require("./.compiled/lab-bench.js");
  const { returnSample, labYaw } = require("./.compiled/lab-scene.js");
  const { flight, layout } = require("./.compiled/physics.js");
  const scene = new T.Scene(),
    draw = labBench(scene);
  const f = flight(80, 35),
    other = flight(10, 10);
  const start = {
    f,
    other,
    fit: layout(f, other),
    time: f.duration / 2,
    yaw: 0.48,
  };
  const buffers = () => {
    const ids = [];
    scene.traverse((o) => {
      if (o.geometry) ids.push(o.geometry.uuid);
    });
    return ids;
  };
  const ids = buffers();
  for (let i = 30; i >= 0; i--) {
    const frame = returnSample(start, i / 30, 0.37);
    draw(frame.f, frame.other, frame.fit, frame.time);
    assert.deepEqual(buffers(), ids);
    if (i === 30) {
      assert.deepEqual(frame.f, f);
      assert.ok(Math.abs(frame.time - start.time) < 1e-6);
    }
    if (i === 0) {
      assert.deepEqual(frame.f, flight(38, 25));
      assert.equal(frame.other, undefined);
      assert.equal(frame.yaw, labYaw);
      assert.ok(Math.abs(frame.time / frame.f.duration - 0.37) < 1e-6);
    }
  }
});
test("lab reuses one backing texture, resizes with the viewport and releases it when dismissed", () => {
  const { instrumentLayer } = require("./.compiled/instrument-layer.js");
  const scene = new T.Scene(),
    model = new T.Group(),
    light = new T.DirectionalLight();
  scene.add(model, light);
  const camera = new T.PerspectiveCamera(42, 1, 0.1, 80);
  const part = new T.Group();
  part.layers.enable(1);
  model.add(part);
  const layer = instrumentLayer(scene, model);
  let copies = 0,
    released = 0,
    frames = 0;
  const renderer = {
    domElement: { width: 800, height: 600 },
    render(world, view) {
      assert.equal(world, scene);
      if (view.layers.mask === 2) {
        assert.ok(
          model.visible &&
            model.layers.test(view.layers) &&
            light.layers.test(view.layers),
        );
        frames++;
      } else assert.equal(model.visible, false);
    },
    copyFramebufferToTexture(tex) {
      copies++;
      tex.addEventListener("dispose", () => released++);
    },
  };
  for (let i = 0; i < 20; i++) layer.draw(renderer, camera);
  assert.deepEqual([copies, frames, released], [1, 20, 0]);
  renderer.domElement.width = 700;
  layer.draw(renderer, camera);
  camera.position.z = 1;
  camera.updateMatrixWorld();
  layer.draw(renderer, camera);
  assert.deepEqual([copies, released], [3, 2]);
  layer.clear();
  assert.equal(released, 3);
  layer.draw(renderer, camera);
  layer.dispose();
  assert.equal(copies, released);
  assert.equal(scene.children.length, 2);
  assert.equal(camera.layers.mask, 1);
  assert.equal(light.layers.mask, 1);
  assert.equal(model.layers.mask, 1);
  assert.equal(part.layers.mask, 3);
});

test("the telescope's six original meshes meet their topic labels on desktop and touch", async () => {
  const { roomSource } = require("./.compiled/room-loader.js");
  const { instrument } = require("./.compiled/instrument.js");
  const {
    entryLens,
    readingLens,
    socket,
  } = require("./.compiled/entry-lens.js");
  const { project, planet } = require("./.compiled/astronomy/orbits.js");
  const site = require("./.compiled/zones.js").zones.find(
    (z) => z.id === "sky",
  );
  const device = instrument((await roomSource.load("sky")).device),
    { base, axis } = socket(site);
  device.root.position.copy(base);
  device.root.quaternion.copy(axis);
  const globes = [];
  device.model.traverse((o) => {
    if (typeof o.userData.topic === "number") globes.push(o);
  });
  assert.equal(globes.length, 6);
  const focusOn = readingLens(site);
  for (const [width, height, w, x, y] of [
    [1320, 830, 871, 455, 451],
    [390, 844, 390, 195, 241],
    [568, 320, 302, 187, 175],
  ]) {
    const h = w / 1.5;
    const frame = {
      width: w / width,
      height: h / height,
      x: x / width,
      y: y / height,
    };
    const start = new T.PerspectiveCamera(53, width / height, 0.1, 200);
    start.position.set(site.x, 1, site.z + 8);
    const dock = entryLens(start, site);
    for (let turn = 0; turn < 6; turn++) {
      for (let i = 0; i <= 20; i++) {
        const k = i / 20;
        device.update(1, 0.2, k, false, turn);
        device.root.updateMatrixWorld(true);
        const camera = focusOn(dock(1), k, frame);
        for (const g of globes) {
          const point = g.getWorldPosition(new T.Vector3()).project(camera);
          assert.ok(
            point.toArray().every(Number.isFinite) && Math.abs(point.z) < 1,
          );
          if (i !== 20) continue;
          const pos = planet(g.userData.topic, turn, 6);
          const css = project(pos.x, pos.z);
          const rx = x + w * (parseFloat(css.left) / 100 - 0.5),
            ry = y + h * (parseFloat(css.top) / 100 - 0.5);
          assert.ok(Math.abs(((point.x + 1) * width) / 2 - rx) < 0.01);
          assert.ok(Math.abs(((1 - point.y) * height) / 2 - ry) < 0.01);
        }
      }
    }
  }
  let faces = 0,
    draws = 0;
  device.root.traverseVisible((o) => {
    if (!o.isMesh) return;
    faces += (o.geometry.index ?? o.geometry.attributes.position).count / 3;
    draws++;
  });
  assert.ok(
    faces < 60000 && draws <= 64,
    faces + " faces, " + draws + " draws",
  );
  const glow = globes[0].children[0].material.map;
  let released = 0;
  glow.addEventListener("dispose", () => released++);
  require("./.compiled/parts.js").disposeScene(device.root);
  assert.equal(released, 1);
});
test("rotating through the topic seam does not flip the material longitude", async () => {
  const { roomSource } = require("./.compiled/room-loader.js");
  const { instrument } = require("./.compiled/instrument.js");
  const device = instrument((await roomSource.load("sky")).device);
  let earth;
  device.model.traverse((o) => {
    if (o.userData.topic === 0) earth = o.children[0];
  });
  for (const direction of [-1, 1]) {
    let angle = earth.rotation.y;
    for (let i = 0; i <= 180; i++) {
      device.update(1, 0, 1, false, (direction * i) / 10);
      assert.ok(Math.abs(earth.rotation.y - angle) < 0.05);
      angle = earth.rotation.y;
    }
  }
  require("./.compiled/parts.js").disposeScene(device.root);
});

test("the right page matches the live profile down to each corner after resize", () => {
  const {
    entryLens,
    readingLens,
    socket,
    deployedReach,
    focusDepth,
  } = require("./.compiled/entry-lens.js");
  const { zones } = require("./.compiled/zones.js");
  const site = zones.find((s) => s.id === "desk");
  const { base, axis } = socket(site);
  for (const [w, h, width, x, y] of [
    [1280, 752, 435, 880, 402],
    [390, 844, 343, 195, 448],
    [568, 320, 208, 343, 160],
  ]) {
    const origin = new T.PerspectiveCamera(53, w / h, 0.05, 200);
    origin.position.set(site.x, 1.7, site.z + 9);
    const arrival = entryLens(origin, site);
    const frame = {
      width: width / w,
      height: (width * 0.742) / 0.548 / h,
      x: x / w,
      y: y / h,
    };
    const view = readingLens(site)(arrival(1), 1, frame);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const p = new T.Vector3(
          0.302 + a * 0.274,
          b * 0.371,
          deployedReach + focusDepth.desk,
        )
          .applyQuaternion(axis)
          .add(base)
          .project(view);
        assert.ok(Math.abs(((p.x + 1) * w) / 2 - (x + (a * width) / 2)) < 0.01);
        assert.ok(
          Math.abs(((1 - p.y) * h) / 2 - (y - (b * frame.height * h) / 2)) <
            0.01,
        );
      }
  }
});
test("the portfolio turns flat on the same binding and deploys its three-position gear reversibly", () => {
  const { foldPage } = require("./.compiled/journal.js");
  const { makeDial } = require("./.compiled/book-dial.js");
  const parent = new T.Group();
  const metal = lit(0xfeba45);
  const show = makeDial(parent, {
    gold: metal,
    blue: metal,
    ivory: metal,
    red: metal,
  });
  const wheel = parent.children[0];
  const pointer = wheel.children[2];
  const page = new T.PlaneGeometry(0.548, 0.742, 28, 1);
  for (const end of [0, 1]) {
    foldPage(page, end, 0);
    const pos = page.attributes.position;
    assert.ok(Math.abs(pos.getX(28) - (end ? -0.576 : 0.576)) < 1e-6);
    assert.ok(Math.abs(pos.getZ(28) - pos.getZ(0)) < 1e-6);
  }
  for (let i = 0; i < 3; i++) {
    const angle = (i * 2 * Math.PI) / 3;
    show(1, angle, 0.6);
    assert.ok(!wheel.visible);
    show(1, angle, 1);
    assert.ok(wheel.visible && wheel.scale.y === 1);
    assert.ok(Math.abs(pointer.rotation.y + angle) < 1e-6);
    show(0, angle, 0);
    assert.ok(!wheel.visible);
  }
});

test("the paper rolls around its vertical shaft without lifting the stationary part", () => {
  const { windSheet } = require("./.compiled/sheet-roller.js");
  const geom = new T.PlaneGeometry(0.548, 0.742, 112, 1);
  const p = geom.attributes.position;
  const flat = p.array.slice();
  for (const scale of [0.54, 1, 2.45, 3.1]) {
    for (const t of [0, 0.12, 0.54, 0.92, 1]) {
      windSheet(geom, t, scale);
      const tangent = 0.548 * (0.5 - t);
      assert.ok(Math.abs(geom.attributes.uv.getX(28) - scale * 0.25) < 1e-6);
      for (let i = 0; i <= 112; i++) {
        const x = p.getX(i),
          z = p.getZ(i);
        const before = 0.548 * (i / 112 - 0.5);
        assert.ok(
          Math.abs(p.getX(i + 113) - x) < 1e-6 &&
            Math.abs(p.getZ(i + 113) - z) < 1e-6,
        );
        assert.ok(Math.abs(p.getY(i) - p.getY(i + 113) - 0.742) < 1e-6);
        if (before <= tangent)
          assert.ok(Math.abs(x - before) < 1e-6 && Math.abs(z) < 1e-6);
        else
          assert.ok(
            Math.abs(Math.hypot((x - tangent) * scale, z - 0.019) - 0.019) <
              1e-6,
          );
      }
    }
    windSheet(geom, 0, scale);
    assert.deepEqual(p.array, flat);
  }
});
test("the reading copy fills the real sliding board on portrait and landscape displays", () => {
  const {
    entryLens,
    readingLens,
    socket,
    deployedReach,
    focusDepth,
  } = require("./.compiled/entry-lens.js");
  const { zones } = require("./.compiled/zones.js");
  const site = zones.find((s) => s.id === "desk");
  const { base, axis } = socket(site);
  for (const [w, h] of [
    [1280, 752],
    [390, 844],
    [568, 320],
    [320, 480],
    [1920, 1080],
  ]) {
    const start = new T.PerspectiveCamera(53, w / h, 0.05, 200);
    start.position.set(site.x, 2, site.z + 9);
    const lens = entryLens(start, site);
    const pane = {
      width: w < 741 ? 0.94 : 0.89,
      height: w < 741 ? 0.89 : 0.85,
      x: 0.5,
      y: 0.5,
    };
    const focus = readingLens(site);
    const view = focus(lens(1), 1, pane, true);
    const scale = ((0.742 / 0.548) * view.aspect * pane.width) / pane.height;
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const p = new T.Vector3(
          a * 0.274 * scale,
          b * 0.371,
          deployedReach + focusDepth.desk,
        )
          .applyQuaternion(axis)
          .add(base)
          .project(view);
        assert.ok(
          Math.abs(p.x - a * pane.width) < 0.0001 &&
            Math.abs(p.y - b * pane.height) < 0.0001,
        );
      }
  }
});

test("both rack drives stay in mesh and the eccentric pin stays in its slot in both directions", async () => {
  const { roomSource } = require("./.compiled/room-loader.js");
  const { instrument } = require("./.compiled/instrument.js");
  const device = instrument((await roomSource.load("plaza")).device);
  const get = (name) => device.root.getObjectsByProperty("name", name);
  const gears = get("drive-gear"),
    pinions = get("pinion"),
    racks = get("rack"),
    slides = get("crosshead");
  for (const list of [gears, pinions, racks, slides])
    assert.equal(list.length, 2);
  const baseline = new Map();
  for (let i = 0; i <= 180; i++) {
    const frame = i <= 90 ? i : 180 - i;
    device.update(frame / 90, 0);
    for (let j = 0; j < 2; j++) {
      const big = gears[j],
        small = pinions[j],
        rack = racks[j],
        slide = slides[j];
      const radius = rack.position.y - big.position.y,
        other = big.position.y - small.position.y - radius;
      assert.ok(Math.abs(radius / other - 20 / 12) < 1e-6);
      const travel = big.position.x - rack.position.x;
      assert.ok(
        Math.abs((big.rotation.z - Math.PI / 20) * radius - travel) < 1e-6,
      );
      assert.ok(Math.abs(small.rotation.z * other + travel) < 1e-6);
      const pin = new T.Vector3(0, 0.055, 0)
        .applyQuaternion(small.quaternion)
        .add(small.position);
      assert.ok(
        Math.abs(pin.y - slide.position.y) < 1e-6 &&
          Math.abs(pin.x - slide.position.x) < 0.07,
      );
      if (i <= 90) baseline.set(frame, travel);
      else assert.equal(travel, baseline.get(frame));
    }
  }
  assert.ok(baseline.get(54) > 0.29);
  device.update(1, 0);
  const angle = pinions[0].rotation.z;
  device.rotate(87, 0);
  device.update(1, 0);
  assert.ok(Math.abs(pinions[0].rotation.z - angle) > 0.48);
  require("./.compiled/parts.js").disposeScene(device.root);
});
test("the two lifters keep their link lengths and land on the full-size tray after a skip", () => {
  const { loader } = require("./.compiled/loader.js");
  for (const [gap, spacing] of [
    [0.47, 0.36],
    [0.37, 0.28],
    [0.36, 0.28],
    [0.51, 0.28],
  ]) {
    const head = new T.Group();
    const lift = loader(head, gap, spacing);
    const shoulders = head.getObjectsByProperty("name", "upper-arm");
    const elbows = head.getObjectsByProperty("name", "forearm");
    assert.equal(shoulders.length, 2);
    const end = () =>
      elbows.map((link) =>
        new T.Vector3(0, 0.665, 0).applyMatrix4(link.matrix),
      );
    const advance = (t) => {
      lift(
        t,
        0,
        T.MathUtils.lerp(-0.35, 0.865, T.MathUtils.smoothstep(t, 0.38, 0.941)),
        0,
      );
      head.updateMatrixWorld(true);
    };
    advance(1);
    const instant = end();
    for (let k = 0; k <= 60; k++) {
      advance(k / 60);
      const hands = end();
      for (let j = 0; j < 2; j++) {
        const joint = elbows[j].position;
        const tip = new T.Vector3(0, 0.665, 0).applyMatrix4(
          shoulders[j].matrix,
        );
        assert.ok(tip.distanceTo(joint) < 1e-7);
        assert.ok(Math.abs(joint.distanceTo(hands[j]) - 0.456) < 1e-7);
        if (k === 60) {
          assert.ok(instant[j].distanceTo(hands[j]) < 1e-7);
          assert.ok(
            hands[j].distanceTo(
              new T.Vector3((j ? 1 : -1) * spacing, -gap, 0.91),
            ) < 1e-7,
          );
        }
      }
    }
    require("./.compiled/parts.js").disposeScene(head);
  }
});

test("the shared stone tile has stable pores, filtered slopes and no sampling seam", () => {
  const { limestone } = require("./.compiled/limestone.js");
  const a = limestone(),
    b = limestone();
  assert.equal(a.wrapS, T.RepeatWrapping);
  assert.equal(a.wrapT, T.RepeatWrapping);
  assert.equal(a.generateMipmaps, true);
  assert.equal(a.minFilter, T.LinearMipmapLinearFilter);
  const { data, width, height } = a.image;
  assert.deepEqual(data, b.image.data);
  assert.ok(data.byteLength <= 256 * 256 * 4);
  let edge = 0,
    pores = 0;
  for (let i = 0; i < width; i++) {
    edge += Math.abs(data[i * 4] - data[(i + width * (height - 1)) * 4]);
    edge += Math.abs(data[i * width * 4] - data[(i * width + width - 1) * 4]);
  }
  assert.ok(edge / (2 * width) < 22);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 24) pores++;
  assert.ok(pores > 800 && pores < 2300);
  a.dispose();
  b.dispose();
});

test("a curving limb keeps bark grain, lighting and colour continuous across the UV seam", () => {
  const { grow, barkMaterial } = require("./.compiled/wood.js");
  const { scatter } = require("./.compiled/plaza-deck.js");
  const bark = barkMaterial();
  const tree = new T.Group();
  const wood = grow(tree, bark, scatter(71));
  wood.limb(
    [
      [0, 0, 0, 1.1],
      [-0.4, 2, 0.5, 0.74],
      [0.6, 3.4, -0.8, 0.29],
      [1.1, 4, -0.9, 0.12],
    ],
    9,
    3,
  );
  const { position, normal, uv, color } = wood.finish().geometry.attributes;
  assert.equal(bark.map, bark.bumpMap);
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  bark.onBeforeCompile(shader);
  assert.equal(shader.fragmentShader.match(/texture2D\(map,/g).length, 1);
  assert.ok(!shader.fragmentShader.includes("#include <normal_fragment_maps>"));
  assert.ok(shader.fragmentShader.includes("dFdx(rind.r)"));
  assert.equal(bark.map.wrapS, T.RepeatWrapping);
  const turn = bark.map.repeat.x;
  let along = -1;
  for (let j = 0; j < position.count; j += 10) {
    for (const attr of [position, normal, color]) {
      const start = new T.Vector3().fromBufferAttribute(attr, j);
      const end = new T.Vector3().fromBufferAttribute(attr, j + 9);
      assert.deepEqual(start, end);
      if (attr === normal) assert.ok(Math.abs(start.length() - 1) < 1e-5);
    }
    assert.ok(uv.getY(j) > along);
    along = uv.getY(j);
    assert.equal(along, uv.getY(j + 9));
    assert.ok(Math.abs((uv.getX(j + 9) - uv.getX(j)) * turn - 4) < 0.001);
  }
  const grain = (along - uv.getY(0)) * 16;
  assert.ok(grain > 1.6 && grain < 2.2, "elongated grain for a mature trunk");
  let freed = 0;
  bark.map.addEventListener("dispose", () => freed++);
  require("./.compiled/parts.js").disposeScene(tree);
  assert.equal(freed, 1);
});

test("distant wood keeps the original rings at the root, elbow and tip of each limb", () => {
  const { grow } = require("./.compiled/wood.js");
  const distant = [];
  const g = grow(
    new T.Group(),
    new T.MeshStandardMaterial(),
    () => 0.42,
    distant,
  );
  for (const x of [0, 1])
    g.limb(
      [
        [x, 0, 0, 0.3],
        [x + 0.2, 1, 0, 0.15],
        [x - 0.15, 2, 0, 0.05],
      ],
      6,
      2,
    );
  const wood = g.finish();
  assert.equal(wood.geometry.index.count, 2 * distant.length);
  const vertices = new Set(distant);
  for (let i = 0; i < wood.geometry.attributes.position.count; i++)
    assert.equal(vertices.has(i), (Math.floor(i / 7) % 5) % 2 === 0);
  wood.material.dispose();
  wood.geometry.dispose();
});

test("the three galleries keep furniture behind clear glass, the full doorway open and all wall tiles on a single batch", () => {
  const { windows } = require("./.compiled/windows.js");
  const { disposeScene } = require("./.compiled/parts.js");
  const map = new T.Texture();
  const { gallery, finish, lookout } = windows(map);
  const room = new T.Group();
  const furniture = Object.fromEntries(
    ["ink", "grey", "copper", "brass", "lampGlass", "cyan"].map((key) => [
      key,
      lit(0xffffff),
    ]),
  );
  for (const id of ["lab", "desk", "plaza"]) {
    const site = group(room);
    gallery(site, id, furniture);
    assert.equal(site.children.length, 8);
    site.updateMatrixWorld(true);
    const point = new T.Vector3();
    for (const bay of site.children) {
      let walls = 0;
      bay.traverse((o) => {
        if (!o.isMesh) return;
        if (o.material === finish) {
          walls++;
          const { uv, position } = o.geometry.attributes;
          for (let i = 0; i < uv.count; i++) {
            assert.ok(
              uv.getX(i) > 0 &&
                uv.getX(i) < 1 &&
                uv.getY(i) > 0 &&
                uv.getY(i) < 1,
            );
            if (i < 4) assert.ok(Math.abs(position.getZ(i) - 1.97) < 1e-5);
          }
        }
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          point.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          assert.ok(Math.hypot(point.x, point.z) < 3.18);
          assert.ok(
            Math.abs(Math.atan2(point.x, point.z)) >= Math.PI / 8 - 1e-6,
          );
        }
      });
      assert.equal(walls, 1);
    }
  }
  lookout(group(room, 0, 0, 49), 3.39, 0.36, 16);
  bake(room, "compact");
  const sheets = room.children.filter((o) => o.material === finish);
  assert.equal(sheets.length, 1);
  assert.ok(sheets[0].geometry.attributes.uv.normalized);
  let released = 0;
  map.addEventListener("dispose", () => released++);
  disposeScene(room);
  assert.equal(released, 1);
});
test("raised brass reveals on adjacent sliding doors do not intersect when stacked", () => {
  const g = require("./.compiled/portals.js").slidingLeaf();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  assert.ok(max.z - min.z > 0.01);
  assert.ok(3.115 + max.z < 3.145 + min.z);
  assert.ok(3.145 + max.z < 3.18);
  assert.ok(Math.abs(max.x - min.x - 0.505) < 1e-6);
  assert.ok(Math.abs(max.y - min.y - 2.52) < 1e-6);
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide }));
  const probe = (x, y) =>
    new T.Raycaster(
      new T.Vector3(0.505 * (x / 160 - 0.5), 2.52 * (0.5 - y / 494), 1),
      new T.Vector3(0, 0, -1),
    ).intersectObject(mesh).length;
  // Looking through either pane misses the frame even before alpha test.
  for (const x of [18, 80, 142])
    for (const y of [52, 136, 238, 268, 327, 408]) assert.equal(probe(x, y), 0);
  assert.ok(g.index.count <= 56 * 3);
  const {
    doorAtlas,
    entrances,
    enamelTiles,
  } = require("./.compiled/portal-paint.js");
  const { width, height, leafX, leafY } = doorAtlas;
  assert.ok(width * height <= 768 * 512);
  const tiles = [
    [leafX, leafY, 160, 494],
    ...entrances.flatMap((id) => Object.values(enamelTiles(id))),
  ];
  for (const [i, [x, y, w, h]] of tiles.entries()) {
    assert.ok(x >= 4 && y >= 4 && x + w <= width - 4 && y + h <= height - 4);
    for (const [u, v, s, t] of tiles.slice(i + 1))
      assert.ok(
        x + w + 8 <= u || u + s + 8 <= x || y + h + 8 <= v || v + t + 8 <= y,
        "overlapping enamel tiles",
      );
  }
  for (const [x, y] of [
    [80, 253],
    [8, 130],
    [80, 16],
    [80, 437],
  ])
    assert.ok(probe(x, y));
  mesh.material.dispose();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i) * width - leafX,
      v = (1 - uv.getY(i)) * height - leafY;
    assert.ok(u >= -0.001 && u <= 160.001 && v >= -0.001 && v <= 494.001);
  }
  g.dispose();
});
test("glass and telescope sample the same sky and preserve the optical centre through the world-space bake", () => {
  const { glazing, skyLighting, objective } = require("./.compiled/glazing.js");
  const map = new T.Texture(),
    weights = new T.Vector3(1, 0, 0);
  const light = skyLighting(map, weights);
  const pane = glazing(light),
    lens = objective(light);
  assert.ok(pane.fragmentShader.includes("skyColor(skyCoord)"));
  for (const glass of [pane, lens.material]) {
    assert.match(glass.fragmentShader, /skyProjection\(ray\)/);
    assert.doesNotMatch(
      glass.fragmentShader,
      /\b(?:atan|asin)\(\s*(?:ray|clamp)/,
    );
  }
  // The windbreak uses one normal for both windings. An unsigned
  // incidence keeps it equally transparent from either side.
  assert.match(pane.fragmentShader, /abs\(dot\(n,eye\)\)/);
  assert.doesNotMatch(pane.fragmentShader, /dFd[xy]\(eyeVector\)/);
  assert.ok(pane.fog && pane.uniforms.fogDensity && pane.uniforms.fogColor);
  assert.ok(pane.transparent && !pane.depthWrite && !pane.lights);
  assert.doesNotMatch(
    pane.fragmentShader,
    /lights_fragment_begin|envMap|roomLamp/,
  );
  weights.set(0.25, 0.6, 0.15);
  for (const uniforms of [pane.uniforms, lens.material.uniforms]) {
    assert.equal(uniforms.skyAtlas.value, map);
    assert.equal(uniforms.skyWeights.value, weights);
  }
  const root = new T.Group();
  root.add(lens);
  lens.position.set(15, 4, -7);
  lens.rotation.set(0.89, 0.49, 0);
  const coords = lens.geometry.getAttribute("uv").array.slice();
  bake(root, "compact");
  assert.deepEqual(root.children[0].geometry.attributes.uv.array, coords);
  let freed = 0;
  map.addEventListener("dispose", () => freed++);
  pane.dispose();
  require("./.compiled/parts.js").disposeScene(root);
  assert.equal(freed, 0);
  map.dispose();
  assert.equal(freed, 1);
});
