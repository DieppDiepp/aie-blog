const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const lib = (n) => require("./.compiled/" + n);
const { onLand, bridges, coastline, shore, dock } = lib("archipelago");
const { islandDeck } = lib("island-deck");
const { zones } = lib("zones");
const { Walker, spawn, resolve } = lib("movement");
const { hosts, meeting } = lib("crew");
const { commuter } = lib("promenade");
const { pickDestination, landing, toAtlas } = lib("atlas");
const { chessSeat } = lib("chess-place");
const { grove } = lib("grove");
const { deckRadius, gardenInner, perimeter, islandRadius } = lib("deck-bounds");
const stops = [
  spawn,
  ...zones.map(landing),
  chessSeat,
  grove,
  ...hosts.map(meeting),
];

test("the ship's terraces, vaults and sails stay outside the playable surface and share one indexed mesh", () => {
  const scene = new T.Scene(),
    paint = new T.ShaderMaterial();
  const { superstructure, planters, sailHeights } = lib("ship-layout");
  const walls = [...Object.values(superstructure), ...planters];
  const plants = [];
  const land = new T.Group();
  const bark = new T.MeshStandardMaterial();
  const vines = new T.MeshBasicMaterial();
  const clip = lib("skyline").skyline(
    scene,
    paint,
    land,
    (_, x, y, z) => plants.push([x, y, z]),
    bark,
    vines,
  );
  assert.equal(scene.children.length, 1);
  const mesh = scene.children[0],
    g = mesh.geometry;
  assert.equal(mesh.material[0], paint);
  const { position: p, normal: n, uv } = g.attributes;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  const pose = new T.Matrix4();
  mesh.getMatrixAt(0, pose);
  assert.ok(p.array instanceof Int16Array);
  assert.ok(
    [g.index, ...Object.values(g.attributes)].reduce(
      (bytes, attr) => bytes + attr.array.byteLength,
      0,
    ) <= 45000,
    "packed skyline exceeds its mesh budget",
  );
  assert.ok(plants.length >= 65);
  const hub = superstructure.sails;
  const roof = plants.filter(([, y, z]) => Math.abs(z - hub.z) < 10 && y > 4 && y < 5);
  assert.equal(roof.length, 12);
  for (const [x, y, z] of roof) {
    const dz = z - hub.z;
    // The 18-sided roof has a slightly smaller inradius than the ellipse.
    assert.ok((x / 11.7) ** 2 + (dz / 8.46) ** 2 < .97 && y < 4.42);
    if (dz <= 0) continue;
    for (const fin of [-1, 0, 1]) {
      if (Math.abs(x - fin * 5.72) > 2.65) continue;
      const front = (fin === 0 ? 5.85 : 3.92) + 2.235;
      assert.ok(dz > front + .1, "shrub rooted in the sail");
    }
  }
  for (const [x, , z] of plants) assert.ok(!onLand(x, z));
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i).applyMatrix4(pose);
    assert.ok(Math.abs(b.fromBufferAttribute(n, i).length() - 1) < 0.008);
    if (a.y > 0.1) {
      assert.ok(!onLand(a.x, a.z));
      assert.ok(walls.some((w) => Math.hypot(w.x - a.x, w.z - a.z) < w.radius));
    }
  }
  assert.ok(uv.array instanceof Uint16Array && !uv.normalized);
  const peaks = new Set();
  const beds = new Set();
  for (let i = 0; i < g.index.count; i += 3) {
    a.fromBufferAttribute(p, g.index.getX(i)).applyMatrix4(pose);
    b.fromBufferAttribute(p, g.index.getX(i + 1)).applyMatrix4(pose);
    c.fromBufferAttribute(p, g.index.getX(i + 2)).applyMatrix4(pose);
    const kind = uv.getY(g.index.getX(i)) >> 12;
    for (let j = 0; j < 3; j++) {
      const k = g.index.getX(i + j);
      assert.equal(uv.getY(k) >> 12, kind);
      assert.ok(uv.getX(k) >= 256);
    }
    if (kind === 10) {
      const bed = planters.find((p) => Math.abs(a.x - p.x) < 0.001);
      beds.add(bed.x);
      for (const [j, point] of [a, b, c].entries()) {
        const vertex = g.index.getX(i + j);
        const u = (uv.getX(vertex) - 256) / (480 * 3) - 1;
        const v = ((uv.getY(vertex) & 4095) / 4095 - 0.5) * 2;
        assert.ok(Math.abs(point.x - bed.x - u * 2.62 * 0.91) < 0.001);
        assert.ok(Math.abs(point.z - bed.z - v * 3.91 * 0.91) < 0.001);
      }
    }
    if (kind === 7)
      for (const v of [a, b, c])
        if (v.y > 18) peaks.add(Math.round(v.y - 4.16));
    assert.ok(
      b.sub(a).cross(c.sub(a)).lengthSq() > 1e-10,
      "degenerate panel " + i,
    );
  }
  assert.equal(beds.size, planters.length);
  for (const h of sailHeights) assert.ok(peaks.has(h));
  const cam = new T.PerspectiveCamera(24, 1, 0.1, 100);
  const focus = (x, z) => {
    cam.position.set(0, 3, 0);
    cam.lookAt(x, 3, z);
    cam.updateMatrixWorld();
    clip(
      new T.Frustum().setFromProjectionMatrix(
        new T.Matrix4().multiplyMatrices(
          cam.projectionMatrix,
          cam.matrixWorldInverse,
        ),
      ),
    );
    return g.groups.reduce((sum, grp) => sum + grp.count, 0);
  };
  for (const o of Object.values(superstructure)) {
    const count = focus(o.x, o.z);
    assert.ok(count > 0 && count < g.index.count);
  }
  assert.equal(focus(0, 50), 0);
  // The three sails and the glazed roofs clip separately. Decoding
  // fixed-point positions must not let a corner escape a sector box.
  const frustum = new T.Frustum();
  const view = new T.Matrix4();
  const box = new T.Box3();
  const vertices = Array.from({ length: p.count }, (_, i) =>
    new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(pose),
  );
  // The orange maintenance stacks must grow out of the roof. Looking
  // up from either end of the lab bridge used to reveal open sky under
  // the west stack, which was centred on the lower, wider hangar.
  const ray = new T.Ray(new T.Vector3(), new T.Vector3(0, 1, 0));
  const contact = new T.Vector3();
  const sockets = new Set();
  for (const foot of vertices) {
    if (
      Math.abs(foot.y - 5.74) > 0.001 ||
      Math.abs(foot.x - superstructure.dock.x) > 5
    )
      continue;
    sockets.add(foot.x < superstructure.dock.x ? "port" : "starboard");
    ray.origin.copy(foot);
    let sealed = false;
    for (let j = 0; j < g.index.count; j += 3) {
      const a = vertices[g.index.getX(j)],
        b = vertices[g.index.getX(j + 1)],
        c = vertices[g.index.getX(j + 2)];
      // Exclude the stacks themselves and the lower deck.
      if (Math.min(a.y, b.y, c.y) < 3.59 || Math.max(a.y, b.y, c.y) > 6.385)
        continue;
      if (ray.intersectTriangle(a, b, c, false, contact)) {
        sealed = true;
        break;
      }
    }
    assert.ok(sealed, "exposed stack at " + foot.toArray());
  }
  assert.equal(sockets.size, 2);
  for (const aspect of [16 / 9, 390 / 844]) {
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    for (let i = -8; i <= 8; i++) {
      const angle = 0.21 * i;
      cam.lookAt(32 * Math.sin(angle), i % 2 ? 20 : 0, -32 * Math.cos(angle));
      cam.updateMatrixWorld();
      view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      clip(frustum.setFromProjectionMatrix(view));
      for (let j = 0; j < g.index.count; j += 3) {
        if (g.groups.some(({ start, count }) => j >= start && j < start + count))
          continue;
        box.makeEmpty();
        for (let k = 0; k < 3; k++) box.expandByPoint(vertices[g.index.getX(j + k)]);
        assert.ok(!frustum.intersectsBox(box), "visible skyline face clipped");
      }
    }
  }
  assert.equal(g.index.version, 0);
  mesh.dispose();
  g.dispose();
  for (const m of mesh.material) m.dispose();
  lib("parts").disposeScene(land);
});

test("the three glazed halls meet the roof, close at each end and keep the balcony blooms on their ledges", (t) => {
  const scene = new T.Scene(), land = new T.Group();
  const paint = new T.ShaderMaterial(), bark = new T.MeshBasicMaterial();
  const flowers = new T.MeshBasicMaterial();
  const { disposeScene } = lib("parts");
  t.after(() => { disposeScene(scene); disposeScene(land); });
  const clip = lib("skyline").skyline(scene, paint, land, () => {}, bark, flowers);
  const mesh = scene.children[0], g = mesh.geometry;
  const { position, uv, normal } = g.attributes;
  const pose = new T.Matrix4();
  mesh.getMatrixAt(0, pose);
  const x = lib("ship-layout").superstructure.conservatory.x;
  const roofs = new Set(), jambs = new Set(), ridges = new Set();
  const key = (p) => p.toArray().join(",");
  const seat = 7.65 * 0.76 * Math.cos(Math.PI / 14);
  for (let i = 0; i < position.count; i++) {
    const kind = uv.getY(i) >> 12;
    if (kind !== 8 && kind !== 13) continue;
    const p = new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(pose);
    if (p.y < 5.12) assert.ok(Math.hypot(p.x - x, p.z) < seat, "floating sill");
    if (kind === 8) {
      roofs.add(key(p));
      if (normal.getY(i) > 0.95) ridges.add(p.y);
    } else {
      assert.ok(normal.getZ(i) * Math.sign(p.z) > 0.99, "inverted window");
      if (p.y > 5.12 || uv.getX(i) !== 256 + 18 * 480) jambs.add(key(p));
    }
  }
  assert.equal(ridges.size, 3);
  assert.equal(roofs.size, 60);
  assert.deepEqual(roofs, jambs);
  const drape = land.getObjectByName("West garlands");
  assert.equal(drape.material, flowers);
  const { position: pos, uv: sheet, color } = drape.geometry.attributes;
  const levels = new Set();
  for (let i = 0; i < pos.count; i += 3) {
    const y = pos.getY(i);
    levels.add(Math.round(y));
    assert.equal(color.getW(i), 0);
    assert.equal(color.getW(i + 2), 1);
    assert.ok(pos.getY(i + 2) < y - 0.5);
    assert.equal(sheet.getY(i) < 0.5, sheet.getY(i + 2) < 0.5);
    for (const k of [i, i + 1, i + 2]) {
      assert.ok(Math.hypot(pos.getX(k) - x, pos.getZ(k)) + 0.05 < 8.35);
      assert.ok(!onLand(pos.getX(k), pos.getZ(k)));
    }
  }
  assert.equal(levels.size, 3);
  // Compare a full turn at the well on the same two lenses. Guard
  // against merging the opposite arms into one oversized bounding box.
  const cam = new T.PerspectiveCamera(53, 1, 0.04, 300);
  const view = new T.Frustum(), pv = new T.Matrix4();
  cam.position.set(0, 2.3, 4);
  for (const aspect of [16 / 9, 390 / 844]) {
    let total = 0, calls = 0;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    for (let i = 0; i < 72; i++) {
      const a = Math.PI * i / 36;
      cam.lookAt(40 * Math.sin(a), 6, 4 + 40 * Math.cos(a));
      cam.updateMatrixWorld();
      clip(view.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)));
      calls += g.groups.length;
      for (const group of g.groups) total += group.count / 3;
    }
    assert.ok(total > 0 && total <= (aspect > 1 ? 52000 : 27000), total);
    assert.ok(calls <= (aspect > 1 ? 73 : 51), calls);
    assert.equal(g.index.version, 0);
  }
});

test("both conservatory ribs have four illuminated bays separate from the three sails", (t) => {
  const scene = new T.Scene(), land = new T.Group();
  t.after(() => {
    lib("parts").disposeScene(scene);
    lib("parts").disposeScene(land);
  });
  const { sails, conservatory } = lib("ship-layout").superstructure;
  lib("skyline").skyline(scene, new T.ShaderMaterial(), land, () => {},
    new T.MeshBasicMaterial(), new T.MeshBasicMaterial());
  const mesh = scene.getObjectByName("Station superstructure");
  const { attributes: { position, uv }, index } = mesh.geometry;
  const pose = new T.Matrix4();
  mesh.getMatrixAt(0, pose);
  const sides = [new Set(), new Set()];
  const triangles = [0, 0];
  let vanes = 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    if ((uv.getY(a) >> 12) !== 7) continue;
    let side;
    for (let k = i; k < i + 3; k++) {
      const j = index.getX(k);
      assert.equal(uv.getY(j) >> 12, 7);
      const u = (uv.getX(j) - 256) / 2880;
      const p = new T.Vector3().fromBufferAttribute(position, j).applyMatrix4(pose);
      const zone = p.z < sails.z / 2 ? 2 : Number(p.z > 0);
      if (k === i) side = zone;
      assert.equal(zone, side, "finish selector cannot change inside a triangle");
      if (side === 2) assert.ok(u >= 0 && u <= 1);
      else {
        assert.ok(u >= 2 && u <= 6);
        assert.ok(Math.hypot(p.x - conservatory.x, p.z) < conservatory.radius);
        sides[side].add(u);
      }
    }
    if (side === 2) vanes++;
    else triangles[side]++;
  }
  assert.equal(vanes, 60);
  assert.deepEqual(triangles, [14, 14]);
  for (const bays of sides) {
    assert.equal(bays.size, 8);
    assert.ok(bays.has(2) && bays.has(6));
  }
  const [dock, garden] = mesh.material;
  assert.match(garden.vertexShader, /skyFill=winterSky/);
  assert.doesNotMatch(dock.vertexShader, /winterSky/);
  const panes = garden.fragmentShader.split("vec3 winterGlass(")[1].split("vec4 chartPlanes(")[0];
  assert.equal((panes.match(/textureLod\(orchard/g) || []).length, 1);
  assert.doesNotMatch(panes, /skyProjection\(/);
});

test("the two navigation decks close over 22 bays without a kink in the window normals", (t) => {
  const scene = new T.Scene(), land = new T.Group();
  t.after(() => {
    lib("parts").disposeScene(scene);
    lib("parts").disposeScene(land);
  });
  const { sails, conservatory } = lib("ship-layout").superstructure;
  lib("skyline").skyline(scene, new T.ShaderMaterial(), land, () => {},
    new T.MeshBasicMaterial(), new T.MeshBasicMaterial());
  const mesh = scene.getObjectByName("Station superstructure");
  const { position, normal, uv } = mesh.geometry.attributes;
  const pose = new T.Matrix4();
  mesh.getMatrixAt(0, pose);
  const rings = new Map();
  for (let i = 0; i < uv.count; i++) {
    if ((uv.getY(i) >> 12) !== 12) continue;
    const p = new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(pose);
    if (p.z >= sails.z / 2) {
      assert.ok(Math.hypot(p.x - conservatory.x, p.z) < conservatory.radius);
      continue;
    }
    assert.ok(Math.hypot(p.x - sails.x, p.z - sails.z) < sails.radius);
    const n = new T.Vector3().fromBufferAttribute(normal, i);
    const side = (uv.getY(i) & 4095) / 4095;
    assert.equal(side, p.y < 0 || (p.y > 1 && p.y < 2) ? 1 : 0);
    const u = (uv.getX(i) - 256) / 2880;
    if (!rings.has(p.y)) rings.set(p.y, []);
    rings.get(p.y).push({ p, n, u });
  }
  assert.equal(rings.size, 4);
  const rows = [...rings.values()];
  for (const row of rows) {
    assert.equal(row.length, 19);
    assert.deepEqual(row[0].p, row.at(-1).p);
    assert.deepEqual(row[0].n, row.at(-1).n);
    for (const [i, { n, u }] of row.entries()) {
      assert.ok(Math.abs(u - 22 * i / 18) < .0002);
      const a = 2 * Math.PI * i / 18;
      const tangent = new T.Vector3(13 * Math.cos(a), 0, -9.4 * Math.sin(a));
      assert.ok(Math.abs(n.dot(tangent.normalize())) < .006);
    }
  }
  for (const level of [0, 2]) {
    for (const [i, { n, p }] of rows[level].entries()) {
      const top = rows[level + 1][i];
      assert.deepEqual(top.n, n);
      assert.ok(Math.abs(n.dot(top.p.clone().sub(p).normalize())) < .006);
    }
  }
});

test("sweeping past both districts keeps doors, glazing and sails on the right programs", (t) => {
  const scene = new T.Scene(), land = new T.Group();
  const journey = { value: 0 };
  const { paint } = lib("flight-hull").flightHull(scene, {}, journey, null);
  t.after(() => {
    lib("parts").disposeScene(scene);
    lib("parts").disposeScene(land);
  });
  const clip = lib("skyline").skyline(scene, paint, land, () => {},
    new T.MeshBasicMaterial(), new T.MeshBasicMaterial());
  const mesh = scene.getObjectByName("Station superstructure");
  const g = mesh.geometry, index = g.index, uv = g.attributes.uv;
  const [dock, garden] = mesh.material;
  assert.equal(dock, paint);
  assert.equal(garden.uniforms.journey, journey);
  // Fixed radial haze used to erase the structure underneath the crowns
  // when switching from the walking lens to the long cinematic view.
  for (const material of [dock, garden]) {
    assert.ok(material.fog && material.uniforms.fogDensity && material.uniforms.fogColor);
    assert.match(material.vertexShader, /#include <fog_pars_vertex>/);
    assert.match(material.vertexShader, /mvPosition=viewMatrix\*vec4\(world,1\.\);[\s\S]*#include <fog_vertex>/);
    assert.match(material.fragmentShader, /#include <fog_pars_fragment>/);
    assert.match(material.fragmentShader, /#include <colorspace_fragment>\s*#include <fog_fragment>/);
    assert.doesNotMatch(material.fragmentShader, /exp\(-\.000081/);
  }
  assert.match(dock.vertexShader, /void dockPose/);
  assert.doesNotMatch(garden.vertexShader, /void dockPose/);
  assert.match(garden.fragmentShader, /vec3 winterGlass/);
  assert.match(garden.fragmentShader, /vec3 compassGallery/);
  assert.doesNotMatch(dock.fragmentShader, /vec3 compassGallery/);
  assert.doesNotMatch(dock.fragmentShader, /vec3 winterGlass/);
  assert.equal(garden.defines.GARDEN_DECK, 1);
  assert.equal(dock.defines.GARDEN_DECK, undefined);
  const tags = Array.from({ length: index.count / 3 }, (_, i) =>
    uv.getY(index.getX(i * 3)) >> 12);
  const hardware = lib("dock-finish").channel.id;
  const camera = new T.OrthographicCamera(-75, 75, 60, -60, .1, 200);
  camera.position.set(0, 2.3, 75);
  const lens = new T.Frustum(), matrix = new T.Matrix4();
  function point(x, z, radius) {
    camera.left = -radius;
    camera.right = radius;
    // A tight shot ends before the long spars under the northern sails.
    camera.far = radius === 6 ? 100 : 200;
    camera.position.x = x;
    camera.lookAt(x, 2.3, z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    clip(lens.setFromProjectionMatrix(matrix.multiplyMatrices(
      camera.projectionMatrix, camera.matrixWorldInverse)));
  }
  function check() {
    const seen = new Uint8Array(tags.length);
    const programs = new Set();
    for (const { start, count, materialIndex } of g.groups) {
      assert.ok(count > 0 && start % 3 === 0 && count % 3 === 0);
      programs.add(materialIndex);
      for (let i = start / 3; i < (start + count) / 3; i++) {
        assert.equal(seen[i]++, 0, "overlapping index spans");
        if (tags[i] === hardware) assert.equal(mesh.material[materialIndex], dock);
        if (tags[i] === 7 || tags[i] === 8 || tags[i] >= 12)
          assert.equal(mesh.material[materialIndex], garden);
      }
    }
    assert.equal(g.index, index);
    assert.equal(index.version, 0);
    return { programs, seen };
  }
  // Start with a wide establishing shot, use each single-program range,
  // turn away, then return. Stale spans must not survive either change.
  point(0, 0, 75);
  assert.ok(check().seen.every((v) => v === 1));
  const full = g.groups.slice();
  assert.equal(full.length, 2);
  point(24, 0, 6);
  assert.deepEqual(check().programs, new Set([0]));
  point(-24, 0, 6);
  assert.deepEqual(check().programs, new Set([1]));
  point(0, 150, 75);
  assert.equal(g.groups.length, 0);
  point(0, 0, 75);
  assert.ok(check().seen.every((v) => v === 1));
  assert.equal(g.groups[0], full[0]);
  assert.equal(g.groups[1], full[1]);
});

test("service shutters, impeller and rim share a sealed, collision-free swept volume", (t) => {
  const scene = new T.Scene(), land = new T.Group();
  const paint = new T.ShaderMaterial();
  const { channel, trim, aperture } = lib("dock-finish");
  const { dock } = lib("ship-layout").superstructure;
  t.after(() => {
    lib("parts").disposeScene(scene);
    lib("parts").disposeScene(land);
  });
  lib("skyline").skyline(scene, paint, land, () => {},
    new T.MeshBasicMaterial(), new T.MeshBasicMaterial());
  const mesh = scene.children[0], g = mesh.geometry;
  const { position, uv } = g.attributes;
  const pose = new T.Matrix4();
  mesh.getMatrixAt(0, pose);
  const surfaces = Object.values(trim).map(() => []);
  const parts = Array.from({ length: position.count }, (_, i) => {
    if (uv.getY(i) >> 12 !== channel.id) return -1;
    const u = (uv.getX(i) - 256) / 2880;
    const kind = Math.floor((u + 0.25) / channel.width);
    const point = new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(pose);
    surfaces[kind].push(point);
    return kind;
  });
  assert.ok(surfaces.every((points) => points.length));
  for (let k = 0; k < g.index.count; k += 3) {
    const first = parts[g.index.getX(k)];
    if (first < 0) continue;
    assert.equal(parts[g.index.getX(k + 1)], first);
    assert.equal(parts[g.index.getX(k + 2)], first);
  }
  const back = new T.Box3().setFromPoints(surfaces[trim.bulkhead]);
  const rotor = [...surfaces[trim.blade], ...surfaces[trim.hub]];
  const reach = (p) => Math.hypot(p.y - aperture.y, p.z);
  const radius = Math.max(...rotor.map(reach));
  const sleeve = Math.min(...surfaces[trim.throat].map(reach));
  // The shortest distance is at the middle of each of the 16 flats.
  assert.ok(radius > 1 && radius < sleeve * Math.cos(Math.PI / 16));
  assert.equal(surfaces[trim.blade].length, 8 * 6);
  assert.ok(aperture.y - radius > back.min.y && aperture.y + radius < back.max.y);
  const nose = Math.min(...rotor.map((p) => p.x));
  const leaves = [...surfaces[trim.gate], ...surfaces[trim.guide]];
  for (const sign of [-1, 1]) {
    const half = leaves.filter((p) => sign * p.z > 0);
    assert.equal(half.length * 2, leaves.length);
    const seam = Math.min(...half.map((p) => Math.abs(p.z)));
    assert.ok(seam > 0 && seam < 0.03);
    assert.ok(seam + aperture.travel > radius);
    for (const p of half) {
      const extent = Math.abs(p.z) + aperture.travel;
      assert.ok(p.x < nose && extent < back.max.z);
      assert.ok(p.y > back.min.y && p.y < back.max.y);
      assert.ok(Math.hypot(p.x - dock.x, extent) < dock.radius);
    }
  }
});

test("dock panes have independent normals, with the bench and moving hoist in separate atlas rows", (t) => {
  const { channel, dockSheet, trim } = lib("dock-finish");
  const { baySize } = lib("dock-gallery");
  const scene = new T.Scene(), land = new T.Group(), sheet = dockSheet();
  t.after(() => {
    sheet.dispose();
    lib("parts").disposeScene(scene);
    lib("parts").disposeScene(land);
  });
  lib("skyline").skyline(scene, new T.ShaderMaterial(), land, () => {},
    new T.MeshBasicMaterial(), new T.MeshBasicMaterial());
  const g = scene.children[0].geometry;
  const { uv, position, normal } = g.attributes;
  const panes = new Map();
  for (let i = 0; i < g.index.count; i += 3) {
    const first = g.index.getX(i);
    if (uv.getY(first) >> 12 !== channel.id) continue;
    const x = (uv.getX(first) - 256) / 2880;
    const part = Math.floor((x + 0.25) / channel.width);
    if (part !== trim.cells && part !== trim.glass) continue;
    const ids = [first, g.index.getX(i+1), g.index.getX(i+2)];
    const tri = ids.map((v) => new T.Vector3().fromBufferAttribute(position, v));
    const face = T.Triangle.getNormal(...tri, new T.Vector3());
    for (const v of ids) {
      const n = new T.Vector3().fromBufferAttribute(normal, v);
      assert.ok(n.normalize().dot(face) > 0.997, "parallax must follow the pane at both jambs");
    }
    panes.set(part, (panes.get(part) ?? 0) + 1);
  }
  assert.equal(panes.get(trim.cells), 14);
  assert.equal(panes.get(trim.glass), 16);
  const { width, data } = sheet.image;
  assert.equal(width, 4 * baySize);
  const texel = (x, y, c = 3) => data[4 * (y * width + 2 * baySize + x) + c];
  assert.equal(texel(15, 35), 255, "ceiling lamps");
  assert.equal(texel(48, 3 * baySize + 28), 255, "hoist");
  assert.ok(texel(10, 3 * baySize + 18, 2) > 200, "blue console");
  for (let i = 0; i < 2 * baySize; i++) {
    for (let j = 23; j <= 26; j++) {
      assert.equal(texel(i, 3 * baySize + j), 0, "clearance above the workbench");
    }
  }
});

test("the dock uses a bounded, mipmapped finish and releases it with the hull", () => {
  const scene = new T.Scene();
  const { paint } = lib("flight-hull").flightHull(scene, {}, { value: 0 }, null);
  const sheet = paint.uniforms.dockSheet.value;
  assert.ok(sheet.image.data.byteLength <= 144 * 1024);
  assert.ok(sheet.generateMipmaps);
  assert.equal(sheet.minFilter, T.LinearMipmapLinearFilter);
  // Recesses dim the metal, not the running lights. A lit corner must
  // survive filtering just like the centre of the same strip.
  const { trim } = lib("dock-finish");
  const width = sheet.image.width, size = width / 4;
  const channel = (part, x, y, c) =>
    sheet.image.data[4 * ((Math.floor(part / 4) * size + y) * width +
      (part % 4) * size + x) + c];
  assert.ok(channel(trim.bulkhead, 0, 20, 0) < channel(trim.bulkhead, 24, 20, 0));
  assert.ok(channel(trim.bulkhead, 9, 20, 3) > 0);
  assert.equal(channel(trim.bulkhead, 9, 0, 3), channel(trim.bulkhead, 9, 20, 3));
  let releases = 0;
  sheet.addEventListener("dispose", () => releases++);
  lib("parts").disposeScene(scene);
  assert.equal(releases, 1);
});

test("island banks follow the last walking ring and stop inside the ledge above the windows", (t) => {
  const land = new T.Group();
  const stone = new T.DataTexture();
  t.after(() => {
    stone.dispose();
    lib("parts").disposeScene(land);
  });
  lib("floating-crags").floatingCrags(land, stone);
  const [rim] = land.children;
  const { position, normal, color } = rim.geometry.attributes;
  const { finishes } = lib("island-paving");
  const { deckY } = lib("deck-bounds");
  let i = 0;
  for (const bridge of bridges) {
    const moss = new T.Color(finishes[bridge.site.id].moss);
    const soil = new T.Vector3(moss.r, moss.g, moss.b).normalize();
    for (const column of lib("terrain").islandRelief(bridge).profile) {
      const edge = column.at(-1);
      assert.equal(position.getX(i), Math.fround(edge.x));
      assert.equal(position.getZ(i), Math.fround(edge.z));
      assert.equal(position.getY(i), Math.fround(deckY));
      const edgeTint = new T.Vector3().fromBufferAttribute(color, i).normalize();
      assert.ok(edgeTint.dot(soil) > 0.99, "soil hue breaks at " + bridge.site.id);
      assert.equal(normal.getY(i), 1, "hard lighting seam at " + i);
      for (let k = 0; k < 4; k++, i++) {
        const x = position.getX(i),
          z = position.getZ(i),
          y = position.getY(i);
        const n = new T.Vector3().fromBufferAttribute(normal, i);
        assert.ok(n.lengthSq() > 0.99);
        if (k === 3) {
          const r = Math.hypot(x - bridge.site.x, z - bridge.site.z);
          assert.ok(r > 31 && r < 35 && y < -0.68 && y > -1);
        } else assert.ok(y > -0.68 && y < 1.3);
      }
    }
  }
  assert.equal(position.count, i);
  assert.ok(rim.geometry.index.count / 3 <= 1800);
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  rim.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.strata.value, stone);
});

test("the packed island rock grain keeps its scale over the crest and down the bridge returns", (t) => {
  const land = new T.Group();
  const stone = new T.DataTexture();
  lib("floating-crags").floatingCrags(land, stone);
  t.after(() => {
    stone.dispose();
    lib("parts").disposeScene(land);
  });
  lib("plaza-batches").plazaBatches(land);
  assert.equal(land.children.length, 1);
  const [mesh] = land.children;
  const g = mesh.geometry;
  const { position, normal, bankSheet } = g.attributes;
  assert.ok(normal.array instanceof Int16Array && normal.normalized);
  assert.ok(bankSheet.array instanceof Int16Array && !bankSheet.normalized);
  assert.equal(bankSheet.count, position.count);
  assert.ok([g.index, ...Object.values(g.attributes)].reduce(
    (sum, a) => sum + a.array.byteLength, 0,
  ) <= 32 * 1024);
  const point = (k) => new T.Vector3().fromBufferAttribute(position, k)
    .applyMatrix4(mesh.matrix);
  const uv = (k) => new T.Vector2().fromBufferAttribute(bankSheet, k)
    .multiplyScalar(1 / 768);
  for (let i = 0; i < g.index.count; i += 3) {
    const [a, b, c] = g.index.array.subarray(i, i + 3);
    const ab = point(b).sub(point(a)), ac = point(c).sub(point(a));
    const u = uv(b).sub(uv(a)), v = uv(c).sub(uv(a));
    const ratio = v.cross(u) / ab.clone().cross(ac).length();
    assert.ok(ratio > .9 && ratio < 1.12, "folded or squashed stone at " + i);
    // A thin, sheared triangle can have the right area. Compare the
    // singular values of the surface-to-sheet map as well as its sign.
    const A = ab.lengthSq(), B = ac.lengthSq(), C = ab.dot(ac);
    const trace = (B * u.lengthSq() + A * v.lengthSq() - 2 * C * u.dot(v))
      / (A * B - C * C);
    const largest = .5 * (trace + Math.sqrt(Math.max(0, trace ** 2 - 4 * ratio ** 2)));
    assert.ok(largest < 2 && ratio ** 2 / largest > .5, "stretched grain at " + i);
  }
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  const [paint] = mesh.material;
  assert.equal(paint.roughness, 1);
  assert.equal(paint.metalness, 0);
  paint.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /radiance\+=iblIrradiance\*RECIPROCAL_PI/);
  assert.doesNotMatch(shader.fragmentShader, /#include <lights_fragment_maps>/);
  assert.equal((shader.fragmentShader.match(/texture2D\(strata,/g) ?? []).length, 1);
});

test("the cropped terrace atlas keeps a filtering margin around the painted shoots", (t) => {
  const land = new T.Group();
  const { plant } = lib("plaza-vines").terraces(() => new T.Texture());
  plant(land, "desk");
  t.after(() => lib("parts").disposeScene(land));
  // Read the actual hem after UV packing, including the mirrored side.
  const rows = [];
  for (const { geometry } of land.children) {
    const { uv } = geometry.attributes;
    const row = Number(uv.getY(0) < 0.5);
    const top = (1 - uv.getY(0)) * 576;
    const tips = [];
    for (let i = 2; i < uv.count; i += 3)
      tips.push([uv.getX(i) * 576, (1 - uv.getY(i)) * 576]);
    tips.sort((a, b) => a[0] - b[0]);
    rows[row] = { top, tips };
  }

  const pollen = [0, 0];
  let scale = 1, offset = 0, marks = 0, margin = Infinity;
  function point(x, y) {
    const { top, tips } = rows[Number(offset > 0)];
    x *= scale;
    y = offset + y * scale;
    const j = tips.findIndex(([u]) => u >= x);
    assert.ok(j > 0, "brush crosses the side seam");
    const [a, b] = tips[j - 1], [c, d] = tips[j];
    const hem = b + ((d - b) * (x - a)) / (c - a);
    margin = Math.min(margin, x - tips[0][0], tips.at(-1)[0] - x, y - top, hem - y);
  }
  lib("garden-paint").trailingFlowers({
    save() {}, restore() {}, beginPath() {},
    scale(x, y) { assert.equal(x, y); scale = x; },
    translate(x, y) { assert.equal(x, 0); offset += y * scale; },
    moveTo: point, lineTo: point,
    quadraticCurveTo(x, y, u, v) { point(x, y); point(u, v); },
    arc(x, y, r) {
      pollen[Number(offset > 0)]++;
      for (const dx of [-r, r]) for (const dy of [-r, r]) point(x + dx, y + dy);
    },
    fill() { marks++; },
    stroke() { marks++; },
  });
  assert.ok(margin >= 5, "minimum atlas clearance in pixels: " + margin);
  assert.ok(pollen[0] >= 160 && pollen[1] > pollen[0]);
  assert.ok(marks <= 8000, "worker and synchronous fallback share a paint budget");
});

test("hanging gardens taper without bridging the gaps between conservatory bays", (t) => {
  const land = new T.Group();
  const { material, plant } = lib("plaza-vines").terraces(() => new T.Texture());
  const { conservatory } = lib("ship-layout").superstructure;
  const crown = () => {};
  t.after(() => lib("parts").disposeScene(land));
  for (const id of ["plaza", "desk", "core"]) plant(land, id);
  lib("plaza-vines").hangingGardens(land, material, crown);
  lib("winter-garden").winterGarden(land, conservatory.x, crown, material);
  const a = new T.Vector3(), b = a.clone(), c = a.clone();
  let faces = 0, area = 0;
  for (const mesh of land.children) {
    const { index, attributes: { position, uv } } = mesh.geometry;
    assert.equal(mesh.material, material);
    for (let i = 0; i < index.count; i += 3) {
      const [j, k, l] = [0, 1, 2].map(d => index.getX(i + d));
      const row = uv.getY(j) < 0.5;
      assert.equal(uv.getY(k) < 0.5, row);
      assert.equal(uv.getY(l) < 0.5, row);
      if (mesh.name === "West garlands") {
        const bay = Math.floor(j / 15);
        assert.equal(Math.floor(k / 15), bay);
        assert.equal(Math.floor(l / 15), bay);
      }
      a.fromBufferAttribute(position, j);
      b.fromBufferAttribute(position, k);
      c.fromBufferAttribute(position, l);
      const size = b.sub(a).cross(c.sub(a)).length() / 2;
      assert.ok(size > 1e-6);
      area += size;
      faces++;
    }
  }
  assert.ok(faces <= 1350);
  assert.ok(area < 810, "unscaled area of cutout sheets: " + area);
  lib("parts").bake(land, "compact");
  assert.equal(land.children.length, 1);
});

test("hanging flowers leave each spillway open, with fixed roots and windblown tips", (t) => {
  const land = new T.Group();
  const { terraces, hangingGardens } = lib("plaza-vines");
  const { material, plant } = terraces(() => new T.Texture());
  t.after(() => lib("parts").disposeScene(land));
  const shrubs = [];
  hangingGardens(land, material, (_, x, y, z) => shrubs.push({ x, y, z }));
  assert.equal(shrubs.length, 16);
  assert.ok(shrubs.every(({ x, z }) => !onLand(x, z)));
  const [patches] = land.children;
  assert.equal(patches.material, material);
  const { position, color, uv } = patches.geometry.attributes;
  const { index } = patches.geometry;
  for (let i = 0; i < index.count; i += 3) {
    const row = (k) => uv.getY(index.getX(i + k)) < 0.5;
    assert.ok(row(0) === row(1) && row(0) === row(2));
  }
  for (const { site, x, z } of bridges) {
    const gate = Math.atan2(-x, -z) + 0.57 * Math.sign(x * z);
    let roots = 0,
      tips = 0;
    for (let i = 0; i < position.count; i++) {
      const dx = position.getX(i) - site.x,
        dz = position.getZ(i) - site.z;
      const r = Math.hypot(dx, dz);
      if (r > 36) continue;
      const height = position.getY(i);
      const gap = Math.hypot(
        dx - 35.84 * Math.sin(gate),
        dz - 35.84 * Math.cos(gate),
      );
      assert.ok(r > 33 && gap > 1.55);
      if (height < -1) {
        tips++;
        assert.ok(r > 35.52 && color.getW(i) === 1);
      } else {
        assert.equal(color.getW(i), 0);
        if (r < 34 && height < 0) roots++;
      }
    }
    assert.ok(tips >= 30 && roots === tips);
  }
  assert.ok(index.count / 3 <= 800);
  plant(land, "desk");
  lib("parts").bake(land, "compact");
  assert.equal(land.children.length, 1);
});

test("lookout flowers clear the walk at full gust and the four lanterns match their night lights", (t) => {
  const land = new T.Group(), night = new T.Scene();
  t.after(() => {
    lib("parts").disposeScene(land);
    lib("parts").disposeScene(night);
  });
  const { terraces } = lib("plaza-vines");
  const { lookoutGarden } = lib("lookout-garden");
  const { lookoutLights } = lib("lookout-border");
  const { lanternY } = lib("rail-contact");
  const { material, plant } = terraces(() => new T.Texture());
  const paint = Object.fromEntries(["ink", "ivory", "brass", "white"]
    .map((k) => [k, new T.MeshBasicMaterial()]));
  lookoutGarden(land, material, paint, lib("island-deck").bridgeLantern());
  const lamps = land.children.filter((o) => o.material === paint.white);
  assert.equal(lamps.length, 4);
  assert.equal(lookoutLights.length, 4);
  lib("lanterns").lanterns(night);
  const fixture = night.children[0].geometry.attributes.fixture;
  const halos = Array.from({ length: fixture.count }, (_, i) =>
    new T.Vector3().fromBufferAttribute(fixture, i));
  for (const lamp of lamps) {
    lamp.geometry.computeBoundingBox();
    const p = lamp.geometry.boundingBox.getCenter(new T.Vector3()).add(lamp.position);
    assert.ok(Math.abs(p.y - lanternY) < 1e-5);
    assert.ok(halos.some((q) => q.distanceTo(p) < 1e-5));
  }
  // Probe vertices and edge midpoints with a margin for the full
  // 42 mm gust displacement, including on oblique corners.
  let faces = 0, loose = 0, anchored = 0;
  const rows = new Set();
  for (const mesh of land.children) {
    const { position, uv, color } = mesh.geometry.attributes;
    const index = mesh.geometry.index;
    faces += index.count / 3;
    if (mesh.material === material) {
      // The atlas is transparent above the first blossoms. A thin
      // upright spray may sample that row, the crease underneath may not.
      assert.equal(position.count, 12 * 4 * 5);
      assert.equal(index.count / 3, 12 * 24);
      for (let i = 0; i < position.count; i += 5) {
        const row = (v) => (2 * (1 - uv.getY(v))) % 1;
        assert.ok(row(i + 1) > .2 && row(i + 1) < .3);
        assert.ok(row(i + 4) < .05);
        assert.ok(row(i + 2) < .1 && row(i) - row(i + 2) > .5);
        assert.ok(position.getY(i + 2) > .24);
        assert.ok(position.getY(i + 4) > position.getY(i + 1) + .06);
        assert.ok(color.getW(i + 4) > color.getW(i + 1));
      }
    }
    for (let j = 0; j < index.count; j += 3) {
      const ids = [0, 1, 2].map((k) => index.getX(j + k));
      const points = ids.map((i) =>
        new T.Vector3().fromBufferAttribute(position, i).add(mesh.position));
      if (mesh.material === material) {
        const row = uv.getY(ids[0]) < .5;
        rows.add(row);
        assert.ok(
          !(ids.some((i) => i % 5 === 1) && ids.some((i) => i % 5 === 2)),
          "do not stretch one strip of flowers across both raised edges",
        );
        for (const i of ids) {
          assert.equal(uv.getY(i) < .5, row);
          if (color.getW(i) === 0) anchored++;
          if (color.getW(i) > .8) loose++;
        }
      }
      assert.ok(new T.Triangle(...points).getArea() > 1e-8, "collapsed planter");
      for (let k = 0; k < 3; k++) {
        const p = points[k];
        assert.ok(Math.abs(p.x) > 2 && p.z < -11 && p.z > -23.5);
        const mid = p.clone().lerp(points[(k + 1) % 3], .5);
        for (const q of [p, mid])
          for (const dx of [-.12,.12])
            for (const dz of [-.12,.12])
              assert.ok(!onLand(q.x + dx, q.z + dz), "growth across edge " + q.toArray());
      }
    }
  }
  assert.ok(faces > 0 && faces <= 800, "lookout faces " + faces);
  assert.ok(anchored && loose && rows.size === 2);
  plant(land, "desk");
  lib("parts").bake(land, "compact");
  assert.equal(land.children.filter((o) => o.material === material).length, 1);
});

test("holding W slides past each lookout bed and responds to the next camera turn", () => {
  const { lookoutBanks } = lib("lookout-border");
  for (const { at, side, bay } of lookoutBanks) {
    const a = at(0, 0), b = at(1, 0), goal = at(.5, 0);
    const tx = b.x - a.x, tz = b.z - a.z;
    const normal = Math.atan2(-tz * side, tx * side);
    for (const hz of [15, 60, 144, 240])
      for (const tilt of [-.135, 0, .135]) {
        const w = new Walker({ ...spawn, ...at(.5, -.57), yaw: normal + tilt });
        const label = [side, bay, hz, tilt].join("/");
        w.keys.add("w", 0);
        for (let i = 0; i < Math.ceil(hz * .32); i++) {
          w.step(1 / hz);
          assert.equal(w.keys.directions, "w");
          assert.ok(w.locomotionActive && onLand(w.pose.x, w.pose.z), label);
        }
        const along = (w.pose.x - goal.x) * tx + (w.pose.z - goal.z) * tz;
        assert.ok(Math.abs(along) > .25 * Math.hypot(tx, tz), label);
        if (tilt) assert.ok(along * side * tilt < 0, label);
        // Keep the key down through the mitre. Even a head-on stop at
        // the end must release on steering without a second keydown.
        for (let i = 0; i < Math.ceil(.5 * hz); i++) w.step(1 / hz);
        w.pose.yaw += Math.PI;
        const stop = { ...w.pose };
        for (let i = 0; i < Math.ceil(.15 * hz); i++) w.step(1 / hz);
        const dx = w.pose.x - stop.x, dz = w.pose.z - stop.z;
        assert.ok(dx * Math.sin(normal) + dz * Math.cos(normal) > .15, label);
        w.keys.delete("w", 1000);
        for (let i = 0; i < Math.ceil(hz * .5); i++) w.step(1 / hz);
        assert.equal(w.locomotionActive, false);
      }
  }
});

function archiveGardens(t) {
  const land = new T.Group();
  const bark = lib("wood").barkMaterial(new T.DataTexture());
  const beds = lib("ship-layout").planters;
  const textures = new Map();
  const load = (name) => {
    if (!textures.has(name)) textures.set(name, new T.Texture());
    return textures.get(name);
  };
  const { crown, foliage } = lib("foliage").foliageCanopy(load);
  const wind = new (lib("crosswind").Crosswind)();
  const { material: flowers, plant } = lib("plaza-vines").terraces(load, wind);
  t.after(() => lib("parts").disposeScene(land));
  for (const bed of beds)
    lib("pocket-garden").pocketGarden(land, bed, crown, bark, flowers);
  land.updateMatrixWorld(true);
  return { land, beds, bark, foliage, flowers, plant, wind, textures };
}

test("archive flowers form broad tiers attached to the branch tips on both sides of the well", (t) => {
  const { land, beds, bark, foliage } = archiveGardens(t);
  const point = new T.Vector3();
  const wood = [];
  land.traverse((o) => {
    if (o.material !== bark) return;
    const { position } = o.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      if (point.y > 2) wood.push(point.clone());
    }
  });
  for (const { x } of beds) {
    const tiers = new T.Box3();
    for (const spray of land.children) {
      if (spray.material !== foliage[1] || x * spray.position.x < 0) continue;
      assert.ok(
        wood.some((p) => p.distanceTo(spray.position) < 0.04),
        "detached flowers at " + spray.position.toArray(),
      );
      const box = new T.Box3().setFromObject(spray, true);
      const span = box.getSize(point);
      assert.ok(Math.max(span.x, span.z) > 1.8 * span.y, "round clump");
      tiers.union(box);
    }
    const size = tiers.getSize(point);
    assert.ok(size.x > 5.2 && size.z > 5.7, "narrow crown at " + x);
    assert.ok(tiers.min.y > 2 && tiers.max.y > 5, "low canopy at " + x);
  }
});

test("the two archive gardens stay rooted off the walkway and reuse the plaza foliage", (t) => {
  const { land, beds, bark, foliage, flowers, plant, wind, textures } =
    archiveGardens(t);
  const point = new T.Vector3();
  for (const { x, z, radius } of beds) {
    let roots = 0,
      tops = 0,
      banks = 0;
    land.traverse((o) => {
      if (!o.isMesh) return;
      const { position, uv, color } = o.geometry.attributes;
      if (o.material === flowers) {
        assert.ok(uv.normalized && uv.array instanceof Uint16Array);
        // A triangle must not sample both rows of the vine sheet.
        const ids = o.geometry.index;
        for (let i = 0; i < ids.count; i += 3) {
          const row = (k) => uv.getY(ids.getX(i + k)) < 0.5;
          assert.ok(row(0) === row(1) && row(1) === row(2));
        }
      }
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
        if (point.x * x < 0) continue;
        const d = Math.hypot(point.x - x, point.z - z);
        if (o.material === bark) {
          assert.ok(d < radius, "branch crosses the camera guard");
          if (d < 0.54 && point.y < 0.18) roots++;
          if (point.y > 3.91) tops++;
        } else if (o.material === flowers) {
          if (point.y > 0.25) {
            assert.equal(color.getW(i), 1);
            banks++;
          } else if (point.y < 0.15) assert.equal(color.getW(i), 0);
        } else {
          assert.ok(foliage.includes(o.material));
        }
        if (point.y > 0.1)
          assert.ok(!onLand(point.x, point.z), "growth blocks a bridge");
      }
    });
    assert.ok(roots && tops && banks, "incomplete garden at " + x);
  }
  // The extra lower boughs share the original pair's geometry budget.
  let triangles = 0;
  land.traverse((o) => {
    if (o.isMesh)
      triangles +=
        (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
  });
  assert.ok(triangles <= 992, "archive garden triangles " + triangles);
  // The two new borders must still batch with the older hanging vines.
  plant(land, "desk");
  lib("parts").bake(land, "compact");
  const strands = land.children.filter((o) => o.material === flowers);
  assert.equal(strands.length, 1);
  const { color, uv } = strands[0].geometry.attributes;
  assert.ok(color.normalized && color.array instanceof Uint8Array);
  assert.equal(color.count, uv.count);
  assert.equal(color.itemSize, 4);
  const shader = { ...T.ShaderLib.basic, uniforms: {} };
  flowers.onBeforeCompile(shader);
  assert.equal(shader.uniforms.breeze, wind.clock);
  assert.equal(shader.uniforms.crosswind, wind.force);
  assert.ok(shader.vertexShader.includes("vColor.a=1."));
  const version = color.version;
  wind.advance(1, false);
  const force = wind.force.value.clone();
  wind.advance(2, true);
  assert.equal(wind.clock.value, 1);
  assert.deepEqual(wind.force.value, force);
  assert.equal(color.version, version);
  assert.ok(land.children.length <= 5);
  assert.equal(textures.size, 4);
});

test("the four planted terraces have room for a full circuit and unobstructed approaches", () => {
  const land = new T.Group();
  lib("island-gardens").islandGardens(
    land,
    new T.Texture(),
    new (lib("crosswind").Crosswind)(),
  );
  assert.equal(land.children.length, 1);
  const { geometry: g } = land.children[0];
  assert.ok(g.index.count / 3 <= 10100);
  const p = g.attributes.position;
  for (const { site, radius, x, z, half } of bridges) {
    assert.ok(radius - site.radius > 4.8);
    for (let i = 0; i < 120; i++) {
      const angle = (i * Math.PI) / 60;
      for (const r of [site.radius + 0.6, radius - 0.3]) {
        const at = {
          x: site.x + r * Math.sin(angle),
          z: site.z + r * Math.cos(angle),
        };
        assert.ok(onLand(at.x, at.z));
        const next = { ...at };
        dock(next);
        assert.deepEqual(at, next);
      }
    }
    let tall = 0;
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i) - site.x,
        dz = p.getZ(i) - site.z;
      const d = Math.hypot(dx, dz),
        y = p.getY(i);
      if (d > radius + 2.5 || y <= 0.22) continue;
      if (y <= 2.2) assert.ok(d > radius, "plant on footpath " + site.id);
      if (y > 2.2) tall++;
      if (dx * x + dz * z < 0)
        assert.ok(
          Math.abs(dx * z - dz * x) > half,
          "blocked bridge " + site.id,
        );
    }
    assert.ok(tall > 50, site.id);
  }
});

test("low terrace fans take root below the path and their moving tips clear all four walking circuits", (t) => {
  const land = new T.Group();
  const leaf = new T.Texture();
  t.after(() => {
    leaf.dispose();
    lib("parts").disposeScene(land);
  });
  lib("island-gardens").islandGardens(land, leaf, new (lib("crosswind").Crosswind)());
  const { attributes, index } = land.children[0].geometry;
  const { uv, position: p } = attributes;
  const { deckY } = lib("deck-bounds");
  const { terrainHeight } = lib("terrain");
  const fans = new Map(bridges.map((b) => [b, 0]));
  for (let i = 0; i < index.count; i += 3) {
    const first = index.getX(i);
    if (!uv.getX(first) || p.getY(first) > 0.22) continue;
    const b = bridges.find(
      ({ site, radius }) =>
        Math.hypot(p.getX(first) - site.x, p.getZ(first) - site.z) < radius,
    );
    assert.ok(b);
    fans.set(b, fans.get(b) + 1);
    let roots = 0;
    for (let j = 0; j < 3; j++) {
      const k = index.getX(i + j);
      const x = p.getX(k),
        y = p.getY(k),
        z = p.getZ(k);
      const inset = b.radius - Math.hypot(x - b.site.x, z - b.site.z);
      assert.ok(inset > 0 && inset < 1.5);
      const ground = deckY + terrainHeight(x, z);
      if (uv.getY(k) === 0) {
        assert.ok(y < ground);
        roots++;
      } else {
        // Upper bound includes vertical displacement at peak gust.
        assert.ok(y > ground + 0.1 && y + 0.24 * 0.053 * uv.getY(k) < 0.22);
      }
    }
    assert.ok(roots === 1 || roots === 2);
  }
  for (const [bridge, faces] of fans)
    assert.equal(faces, 36 * 3 * 2, bridge.site.id);
});

test("the lab rosettes have a recessed vein, drooping outer leaves and stiff tips outside the path", (t) => {
  const land = new T.Group();
  const leaf = new T.Texture();
  t.after(() => {
    leaf.dispose();
    lib("parts").disposeScene(land);
  });
  lib("island-gardens").islandGardens(land, leaf, new (lib("crosswind").Crosswind)());
  const { position: p, color, uv } = land.children[0].geometry.attributes;
  const { site, radius } = bridges.find((b) => b.site.id === "lab");
  let leaves = 0, arched = 0;
  // A blade begins at its buried root and has two rows of three
  // vertices (edge, vein, edge) before tapering to a single tip.
  for (let i = 0; i < p.count; i++) {
    if (uv.getX(i) || !uv.getY(i) || uv.getY(i) >= 0.32) continue;
    const d = Math.hypot(p.getX(i) - site.x, p.getZ(i) - site.z);
    assert.ok(d > radius + 0.053 * uv.getY(i));
    if (uv.getY(i) > 0.01) continue;
    leaves++;
    for (const k of [i + 2, i + 5]) {
      assert.ok(uv.getY(k) > uv.getY(k - 2));
      for (const edge of [k - 1, k + 1]) {
        assert.ok(p.getY(edge) > p.getY(k));
        assert.ok(color.getY(edge) > color.getY(k));
      }
    }
    const tip = i + 7;
    assert.ok(uv.getY(tip) > uv.getY(i + 5) && uv.getY(tip) * 0.053 < 0.016);
    if (p.getY(tip) < p.getY(i + 5)) arched++;
  }
  assert.equal(leaves, 11 * 11);
  assert.ok(arched >= 22 && arched < leaves / 2);
});

test("terrace spray shares the wind and leaf sheet while fixtures cast solid shadows", () => {
  const land = new T.Group(),
    leaf = new T.Texture(),
    air = new (lib("crosswind").Crosswind)();
  lib("island-gardens").islandGardens(land, leaf, air);
  const mesh = land.children[0],
    { geometry: g, material } = mesh;
  assert.equal(material.map, leaf);
  const { uv, normal, position } = g.attributes;
  assert.ok(uv.normalized && uv.array instanceof Uint8Array);
  assert.ok(normal.normalized && normal.array instanceof Int8Array);
  const foliage = new Set();
  let rigid = 0;
  for (let i = 0; i < g.index.count; i += 3) {
    const k = g.index.getX(i),
      spray = uv.getX(k) > 0;
    for (let j = 1; j < 3; j++)
      assert.equal(
        uv.getX(g.index.getX(i + j)) > 0,
        spray,
        "mixed mask on one triangle",
      );
    if (!spray) {
      rigid++;
      continue;
    }
    const b = bridges.find(
      ({ site, radius }) =>
        Math.hypot(position.getX(k) - site.x, position.getZ(k) - site.z) <
        radius + 5,
    );
    if (position.getY(k) > 0.22) foliage.add(b.site.id);
  }
  assert.ok(rigid > 0);
  assert.deepEqual(foliage, new Set(["desk", "sky", "plaza"]));
  lib("plaza-batches").plazaBatches(land);
  const bytes = Object.values(g.attributes).reduce(
    (sum, a) => sum + a.array.byteLength,
    g.index.array.byteLength,
  );
  assert.ok(bytes <= 192222, "terrace geometry exceeds its old size: " + bytes);
  const floor = new T.MeshBasicMaterial();
  const { sunPass, plazaSun } = lib("sun-pass");
  const pass = sunPass(land, floor, new T.Vector2());
  assert.equal(pass.scene.children.length, 1);
  const caster = pass.scene.children[0];
  assert.equal(caster.geometry, g);
  assert.equal(caster.material.uniforms.leaf.value, leaf);
  assert.match(caster.material.fragmentShader, /maskUv\.x>0\./);
  pass.release();
  const sun = plazaSun(
    { getContextAttributes: () => ({ antialias: true }) },
    land,
    floor,
    new T.Vector3(-16, 24, -9),
    false,
  );
  const shader = { ...T.ShaderLib.lambert, uniforms: {} };
  material.onBeforeCompile(shader, {});
  assert.equal(shader.uniforms.gardenTime, air.clock);
  assert.equal(shader.uniforms.crosswind, air.force);
  assert.match(shader.vertexShader, /if\(spray \|\| blade\)/);
  assert.match(shader.fragmentShader, /leafWidth/);
  assert.match(shader.fragmentShader, /gardenFocus/);
  air.advance(0.4, false);
  assert.ok(shader.uniforms.crosswind.value.length() > 0);
  air.advance(1, true);
  assert.equal(shader.uniforms.gardenTime.value, 0.4);
  sun.shadeMap.dispose();
  g.dispose();
  material.dispose();
  leaf.dispose();
  floor.dispose();
});

test("a fir at the observatory pond clears its bough and needles together, without fading bridge flags", () => {
  const { islandGardens, gardenSight } = lib("island-gardens");
  const land = new T.Group();
  const leaf = new T.Texture();
  const frame = islandGardens(land, leaf, new (lib("crosswind").Crosswind)());
  const shader = { ...T.ShaderLib.lambert, uniforms: {} };
  const { material, geometry } = land.children[0];
  material.onBeforeCompile(shader);
  const camera = new T.PerspectiveCamera(53, 870 / 500, .1, 200);
  const target = new T.Vector3(37.55, 1.66, -13.34);
  camera.position.set(33.62, 2.68, -7.7);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  frame(camera, target);
  const focus = shader.uniforms.gardenFocus.value;
  // At this bend the lens goes through a hanging fir. The old capsule
  // gave a clear view of the traveller but hid almost the entire path.
  const ray = new T.Raycaster();
  const blockers = new Set();
  for (const x of [-.85, -.4, -.16, -.12, .5, .8]) {
    ray.setFromCamera(new T.Vector2(x, .81), camera);
    for (const hit of ray.intersectObject(land, true)) {
      const p = hit.point.applyMatrix4(camera.matrixWorldInverse);
      const z = -p.z;
      if (z > 1.96 || z / focus.z > .32) continue;
      const t = z / focus.z;
      const dy = Math.max(0, Math.abs(-p.y - .32 * t) - .86 * t);
      if (Math.hypot(p.x, dy) < .06 + .94 * t) continue;
      blockers.add(hit.uv.x > 0);
    }
  }
  assert.deepEqual(blockers, new Set([true, false]));
  assert.match(shader.fragmentShader, /#define AIE_RIM_PLANTER/);
  assert.match(shader.fragmentShader, /#ifdef AIE_RIM_PLANTER\s+gardenAlpha=min\(gardenAlpha,terraceVisibility\(vViewPosition.z,t,d.x\)\);/);
  const plain = new T.MeshLambertMaterial();
  gardenSight(plain);
  const other = { ...T.ShaderLib.lambert, uniforms: {} };
  plain.onBeforeCompile(other);
  assert.doesNotMatch(other.fragmentShader, /#define AIE_RIM_PLANTER/);
  plain.dispose();
  material.dispose();
  geometry.dispose();
  leaf.dispose();
});

test("garden occlusion follows the current camera without moving the character", () => {
  const land = new T.Group();
  const frame = lib("island-gardens").islandGardens(
    land,
    new T.Texture(),
    new (lib("crosswind").Crosswind)(),
  );
  const shader = {
    ...T.ShaderLib.lambert,
    uniforms: {},
  };
  land.children[0].material.onBeforeCompile(shader);
  assert.ok(shader.fragmentShader.includes("vViewPosition.z < gardenFocus.z"));
  const camera = new T.PerspectiveCamera(53, 16 / 9, 0.1, 200);
  const ray = new T.Raycaster();
  const at = new T.Vector3();
  for (const { site, radius } of bridges) {
    let blocked = 0;
    for (let i = 0; i < 96; i++) {
      const a = (i * Math.PI) / 48,
        dx = Math.cos(a),
        dz = Math.sin(a);
      at.set(site.x + (radius - 1.9) * dx, 1.66, site.z + (radius - 1.9) * dz);
      camera.position.set(at.x + 5 * dx, 3.8, at.z + 5 * dz);
      camera.lookAt(at);
      camera.updateMatrixWorld();
      const previous = at.clone();
      frame(camera, at);
      assert.ok(at.equals(previous));
      const focus = shader.uniforms.gardenFocus.value;
      ray.ray.origin.copy(camera.position);
      ray.ray.direction.subVectors(at, camera.position);
      ray.far = ray.ray.direction.length();
      ray.ray.direction.normalize();
      for (const hit of ray.intersectObject(land, true)) {
        const p = hit.point.applyMatrix4(camera.matrixWorldInverse).negate();
        const t = p.z / focus.z;
        assert.ok(t > 0 && t < 1 && focus.z < 12);
        assert.ok(Math.hypot(p.x - focus.x * t, p.y - focus.y * t) < 1e-5);
        blocked++;
      }
    }
    assert.ok(blocked > 0, site.id);
  }
});

test("the map, guides and train name the same islands while page titles stay intact", () => {
  const { rooms, siteName } = lib("zones");
  assert.equal(siteName("core"), "Giếng tri thức");
  assert.equal(siteName("plaza"), "Thư viện");
  assert.equal(rooms.core.name, "Lõi tri thức");
  assert.equal(rooms.plaza.name, "Quảng trường");
  for (const stop of lib("tour").stops)
    assert.equal(stop.name, siteName(stop.zone.id));
  for (const host of hosts)
    assert.equal(host.action, "Đến " + siteName(host.room).toLowerCase());
});

test("the first indirect trip checks only the corners it reaches and reuses their sight lines", (t) => {
  const coast = lib("archipelago"),
    { itinerary } = lib("atlas");
  const measure = t.mock.method(coast, "dryLeg");
  const destination = zones.find((z) => z.id === "sky");
  const first = itinerary(spawn, destination);
  const cold = measure.mock.callCount();
  assert.ok(first.points.length > 2);
  assert.ok(cold > 0 && cold < 420, "coastline tests " + cold);
  const second = itinerary(spawn, destination);
  assert.deepEqual(second, first);
  const warm = measure.mock.callCount() - cold;
  assert.ok(warm < cold, "repeated sight lines " + warm);
  // Exploring the rest of the map must not affect the first itinerary.
  for (const site of zones) {
    const forward = itinerary(landing(site), destination);
    const backward = itinerary(landing(destination), site);
    assert.ok(Math.abs(forward.length - backward.length) < 1e-8);
  }
  assert.deepEqual(itinerary(spawn, destination), first);
});

test("the compressed bridge intervals preserve pitch, cover every lamp bay and mirror onto both drains", () => {
  const { plateCount, plateY, bridgeHitU, stripWidth } = lib("bridge-plates");
  const { gripOffset, postInset, spans } = lib("rail-contact");
  const { half, length, x, z } = bridges[0];
  const count = plateCount(length);
  const width = 6 * 304 + stripWidth;
  for (const b of bridges) {
    assert.equal(b.length, length);
    assert.equal(b.half, half);
    assert.equal(Math.abs(b.x), Math.abs(x));
    assert.equal(Math.abs(b.z), Math.abs(z));
    for (const side of [-1, 1]) {
      // The vertex shader recovers the span from the quadrant of any
      // point on a strip. Even the nearest corners stay in that quadrant.
      const edge = (b.half + gripOffset) * side;
      const n = spans(length);
      for (let i = 0; i <= n; i++) {
        const bay = postInset + (i * (length - 2 * postInset)) / n;
        const px = b.x * (b.start + bay) + b.z * edge;
        const pz = b.z * (b.start + bay) - b.x * edge;
        const forward = Math.sign(px) * Math.abs(x);
        const right = Math.sign(pz) * Math.abs(z);
        assert.ok(Math.abs(px * right - pz * forward - edge) < 1e-6);
        assert.ok(Math.abs(px * forward + pz * right - b.start - bay) < 1e-6);
      }
    }
  }
  assert.ok(Math.abs(plateY - lib("deck-bounds").deckY - 0.0075) < 1e-6);
  for (let i = 0; i <= count; i++) {
    const seam = bridgeHitU(-i - 1, width) * width;
    assert.ok(Math.abs(seam - (width - 112 + (i % 2) * 96)) < 1e-7);
    if (i === 0 || i === count) continue;
    for (const step of [0.001, 0.14, 0.5])
      assert.ok(
        Math.abs(
          bridgeHitU(-i - 1 - step, width) - bridgeHitU(-i - 1 + step, width),
        ) < 1e-7,
      );
  }
});

test("the promenade galleries meet the curb and fit the same shader as the bridge spars", () => {
  const { coastPoint } = lib("archipelago");
  const scene = new T.Scene(), paint = new T.ShaderMaterial();
  const clip = lib("promenade-hull").promenadeHull(scene, paint);
  const mesh = scene.getObjectByName("Promenade hull");
  const g = mesh.geometry, { position, normal, uv } = g.attributes;
  const budget = [g.index, ...Object.values(g.attributes), mesh.instanceMatrix]
    .reduce((bytes, attr) => bytes + attr.array.byteLength, 0);
  assert.equal(mesh.material, paint);
  assert.ok(mesh.renderOrder > 90 && mesh.renderOrder < 100);
  assert.ok(budget <= 20000 && g.index.count / 3 <= 720);
  assert.ok(position.array instanceof Int16Array && normal.normalized);
  const matrix = new T.Matrix4();
  mesh.getMatrixAt(0, matrix);
  const points = Array.from({ length: position.count }, (_, i) =>
    new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
  const panels = [];
  for (let i = 0; i < shore.length; i++) {
    if (bridges.some(({ rim }) => i >= rim.first && i < rim.first + rim.count))
      continue;
    const span = bridges.some(({ rim }) =>
      i === rim.first - 1 || i === rim.first + rim.count);
    const base = panels.length * 32;
    panels.push(base);
    const finishes = new Set();
    for (let row = 0; row < 8; row++) {
      const k = base + 4 * row;
      const finish = uv.getY(k) / 2;
      finishes.add(finish);
      assert.ok(uv.getX(k + 2) >= 6 && uv.getX(k + 2) < 256);
      for (let side = 0; side < 2; side++) {
        const j = k + 2 * side;
        assert.equal(uv.getY(j + 1), finish * 2 + 1);
        assert.ok(points[j + 1].y < points[j].y);
        if (row) assert.deepEqual(points[j], points[j - 3], "open cladding seam");
        else {
          const top = coastPoint((i + side) % shore.length, .43);
          assert.ok(Math.hypot(top.x - points[j].x, top.z - points[j].z) < .008);
          assert.ok(points[j].y > -.314 && points[j].y < -.26);
        }
      }
    }
    assert.equal(finishes.has(4), !span, "windows only on the occupied deck");
    assert.ok(finishes.has(11) && finishes.has(3) && finishes.has(6));
  }
  assert.equal(panels.length * 32, position.count);
  const full = g.index.array.slice(), n = new T.Vector3();
  const faces = [];
  for (let i = 0; i < full.length; i += 3) {
    const tri = new T.Triangle(points[full[i]], points[full[i+1]], points[full[i+2]]);
    const facing = tri.getNormal(new T.Vector3());
    assert.ok(tri.getArea() > 1e-4 && facing.y < 0);
    assert.ok(n.fromBufferAttribute(normal, full[i]).dot(facing) > .99);
    faces.push({
      plane: new T.Plane().setFromNormalAndCoplanarPoint(facing, tri.a),
      bounds: new T.Box3().setFromPoints([tri.a, tri.b, tri.c]),
    });
  }
  // Turn, cross to the other side, then go underneath as in scenic mode.
  // An off-axis lens may see only the tip of an otherwise hidden balcony.
  const camera = new T.PerspectiveCamera(42, .8, .1, 100);
  const lens = new T.Frustum();
  let smallest = Infinity;
  for (let k = 0; k < 52; k++) {
    camera.position.set(19 * Math.sin(k), k % 3 ? 2.6 : -6, 16 * Math.cos(k));
    camera.lookAt(7 * Math.sin(k * .71), -.9, 17 * Math.cos(k * .57));
    camera.updateMatrixWorld();
    lens.setFromProjectionMatrix(matrix.multiplyMatrices(
      camera.projectionMatrix, camera.matrixWorldInverse));
    clip(lens, camera.position);
    const version = g.index.version;
    clip(lens, camera.position);
    assert.equal(g.index.version, version, "stationary lens rewrote indices");
    const count = g.drawRange.count;
    assert.equal(mesh.visible, count > 0);
    smallest = Math.min(smallest, count);
    const indices = new Set(g.index.array.subarray(0, count));
    for (let j = 0; j < faces.length; j++) {
      if (indices.has(full[3 * j])) continue;
      const { plane, bounds } = faces[j];
      assert.ok(plane.distanceToPoint(camera.position) < 0 ||
        !lens.intersectsBox(bounds), "visible strip lost at turn " + k);
    }
  }
  assert.ok(smallest < full.length / 4);
  clip({ intersectsBox: () => true }, new T.Vector3(0, -5, 0));
  assert.deepEqual(g.index.array, full, "missing section after reopening the view");
});

test("W stays down around the chess and concert decks when turning off the lip", () => {
  const { coastPoint } = lib("archipelago");
  const first = bridges[0].rim.first + bridges[0].rim.count + 1;
  const last = bridges[1].rim.first - 1;
  for (let i = first; i < last; i++) {
    const a = coastPoint(i, 0), b = coastPoint(i + 1, 0);
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    const nx = dz / length, nz = -dx / length;
    const x = .5 * (a.x + b.x), z = .5 * (a.z + b.z);
    for (const tilt of [-.22, 0, .22])
      for (const hz of [15, 60, 144, 240]) {
        const label = [i, tilt, hz].join("/");
        const w = new Walker({
          ...spawn, x: x - .46 * nx, z: z - .46 * nz,
          yaw: Math.atan2(-nx, -nz) + tilt,
        });
        w.keys.add("w", 0);
        for (let j = 0; j < Math.ceil(.27 * hz); j++) {
          w.step(1 / hz);
          assert.equal(w.keys.directions, "w");
          assert.ok(w.locomotionActive && onLand(w.pose.x, w.pose.z), label);
        }
        const along = (w.pose.x - x) * dx + (w.pose.z - z) * dz;
        assert.ok(Math.abs(along) > .18 * length, label);
        for (let j = 0; j < Math.ceil(.32 * hz); j++) w.step(1 / hz);
        const touch = { ...w.pose };
        w.pose.yaw += Math.PI;
        for (let j = 0; j < Math.ceil(.18 * hz); j++) w.step(1 / hz);
        assert.ok(Math.hypot(w.pose.x - touch.x, w.pose.z - touch.z) > .26, label);
        w.keys.delete("w", 1000);
        for (let j = 0; j < hz; j++) w.step(1 / hz);
        assert.equal(w.locomotionActive, false, label);
      }
  }
});

test("bridge standards reuse lamp sockets and stay clear of the walk at full sail", () => {
  const scene = new T.Scene(), wind = new (lib("crosswind").Crosswind)();
  const { clip } = lib("bridge-standards").bridgeStandards(scene, wind, {
    value: new T.Vector3(1, 0, 0),
  });
  const boxes = [];
  clip({ intersectsBox: box => !!boxes.push(box) }, new T.Camera());
  assert.equal(scene.children.length, 1);
  const geo = scene.children[0].geometry;
  const { position, socket, uv } = geo.attributes;
  assert.equal(geo.instanceCount, 2 * bridges.length);
  assert.ok(geo.index.count / 3 <= 240);
  assert.ok(position.count < 150);
  for (let i = 0; i < geo.index.count; i += 3) {
    const ids = [0, 1, 2].map(k => geo.index.getX(i + k));
    assert.ok(ids.every(j => (uv.getX(j) < 0) === (uv.getX(ids[0]) < 0)));
    const points = ids.map(j => new T.Vector3().fromBufferAttribute(position, j));
    assert.ok(new T.Triangle(...points).getArea() > 1e-6);
  }
  const { spans, postInset, gripOffset } = lib("rail-contact");
  let hem = Infinity, seam = 0;
  for (let i = 0; i < geo.instanceCount; i++) {
    const a = socket.getX(i), b = socket.getY(i);
    const dx = socket.getZ(i), dz = socket.getW(i);
    const { x, z, start, length, half } = bridges[i >> 1];
    const at = (x * a + z * b - start - postInset) *
      spans(length) / (length - 2 * postInset);
    assert.ok(Math.abs(at - (i % 2 ? spans(length) - 1 : 1)) < 1e-5);
    assert.ok(Math.abs(a * dx + b * dz - half - gripOffset) < 1e-5);
    if (i % 2) assert.ok(Math.abs(dx + socket.getZ(i - 1)) < 1e-6);
    for (let j = 0; j < position.count; j++) {
      const cloth = uv.getX(j) >= 0;
      const v = cloth ? uv.getY(j) : 0;
      const y = position.getY(j);
      if (cloth) {
        hem = Math.min(hem, y);
        if (v === 0) {
          seam++;
          assert.equal(position.getZ(j), 0);
          assert.ok(Math.abs(y - 3.55) < 0.02);
        }
      }
      // Max deflections include both gust directions, folds and lift.
      for (const sign of [-1, 1]) {
        const u = position.getX(j) + sign * 0.066 * v;
        for (const dir of [-1, 1]) {
          const s = position.getZ(j) + dir * (0.527 * v + 0.049 * Math.min(1, 4 * v));
          const px = a + u * dx + s * dz, pz = b + u * dz - s * dx;
          assert.equal(onLand(px, pz), false);
          assert.ok(boxes[i].containsPoint(new T.Vector3(px, y + 0.105 * v, pz)));
        }
      }
    }
  }
  assert.equal(seam, 7 * geo.instanceCount);
  assert.ok(hem > 1.25 && hem < 1.4);
});

test("all eight standards clear the walking camera as a unit, including the outer zoom", (t) => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(53, 1.6, .05, 240);
  t.after(() => lib("parts").disposeScene(scene));
  const { clip } = lib("bridge-standards").bridgeStandards(scene, new (lib("crosswind").Crosswind)(),
    { value: new T.Vector3(1, 0, 0) });
  const { geometry: g } = scene.children[0];
  const { socket } = g.attributes;
  const boxes = [];
  clip({ intersectsBox: box => !!boxes.push(box) }, camera);
  const { frameBoom } = lib("boom");
  const { walkReach, walkFocus } = lib("lens");
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i], { x, z } = bridges[i >> 1];
    const frame = { intersectsBox: b => b === box };
    const centre = box.getCenter(new T.Vector3());
    const radial = x * centre.x + z * centre.z;
    // Stand in the lane, a few paces past this mast. Swing the camera
    // so it looks straight through the hanging badge to the shoulders.
    const r = radial + (i % 2 ? 2.6 : -2.6);
    const target = new T.Vector3(r * x, 0, r * z);
    const dir = centre.clone().sub(target).setY(0).normalize();
    for (const aspect of [1.6, 390 / 844]) for (const zoom of [1, .74]) {
      const reach = walkReach(aspect, zoom);
      target.y = walkFocus(reach);
      camera.aspect = aspect;
      frameBoom(camera, target, dir.x, dir.z, reach * Math.cos(.147), reach, .147);
      camera.updateMatrixWorld();
      const pose = camera.matrixWorld.clone();
      clip(frame, camera, target);
      assert.equal(g.instanceCount, 0, "blocked by standard " + i);
      assert.deepEqual(camera.matrixWorld, pose);
    }
    // When looking down from the sky the same fixture remains legible.
    camera.position.copy(target).y += 27;
    camera.updateMatrixWorld();
    clip(frame, camera, target);
    assert.equal(g.instanceCount, 1);
    assert.ok(Math.abs(x * socket.getX(0) + z * socket.getY(0) - radial) < .00001);
  }
});

test("a passing standard fades continuously after the distant badges without re-uploading the poles", (t) => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  t.after(() => lib("parts").disposeScene(scene));
  const { clip } = lib("bridge-standards").bridgeStandards(scene, new (lib("crosswind").Crosswind)(),
    { value: new T.Vector3(1, 0, 0) });
  const { geometry: g } = scene.children[0];
  const { visibility, socket, badgeIndex } = g.attributes;
  let first;
  const all = { intersectsBox: box => { first ??= box; return true; } };
  clip(all, camera);
  const centre = first.getCenter(new T.Vector3());
  // Face inward along the laboratory bridge. Keep the other islands
  // in the batch, excluding the second lamp behind the camera.
  const facing = { intersectsBox: box => box === first || box.min.x < 0 || box.min.z < 0 };
  const { x, z } = bridges[0];
  const radius = x * centre.x + z * centre.z;
  const badge = badgeIndex.getX(0);
  const target = new T.Vector3();
  let last = 1, uploads, steps = 0;
  const material = scene.children[0].material;
  const initialVersion = material.version;
  for (let i = 0; i <= 96; i++) {
    const at = radius + 7.5 - .05 * i;
    camera.position.set(at * x, 2.65, at * z);
    camera.updateMatrixWorld();
    target.set((at - 6.9) * x, 1.66, (at - 6.9) * z);
    clip(facing, camera, target);
    const n = g.instanceCount;
    const fade = n === 7 ? visibility.getX(n - 1) : 0;
    assert.ok(fade <= last && last - fade < .05);
    for (let j = 0; j < n - 1; j++) assert.equal(visibility.getX(j), 1);
    const partial = fade > 0 && fade < 1;
    assert.equal(material.transparent, true);
    assert.equal(material.blending, T.NormalBlending);
    assert.equal(material.depthWrite, true);
    assert.equal(scene.children[0].renderOrder, partial ? 10 : -1);
    assert.equal(material.version, initialVersion);
    if (i < 30) assert.equal(fade, 1, "ghost at the side of the approach");
    if (partial) {
      assert.equal(badgeIndex.getX(n - 1), badge);
      uploads ??= socket.version;
      assert.equal(socket.version, uploads);
      const version = visibility.version;
      clip(facing, camera, target);
      assert.equal(visibility.version, version);
      steps++;
    }
    last = fade;
  }
  assert.ok(steps >= 40);
  assert.equal(last, 0);
  assert.equal(g.instanceCount, 6);
});

test("reversing at every bridge keeps one blend pipeline and restores depth ahead of glass", (t) => {
  const scene = new T.Scene(), camera = new T.Camera();
  t.after(() => lib("parts").disposeScene(scene));
  const { mesh, clip } = lib("bridge-standards").bridgeStandards(
    scene, new (lib("crosswind").Crosswind)(), { value: new T.Vector3(1,0,0) },
  );
  const boxes = [];
  clip({ intersectsBox: box => !!boxes.push(box) }, camera);
  const { material, geometry } = mesh;
  const { visibility } = geometry.attributes;
  const version = material.version;
  for (const box of boxes) {
    const centre = box.getCenter(new T.Vector3());
    const one = { intersectsBox: b => b === box };
    for (const distance of [8, 5, 3, 5, 8]) {
      camera.position.copy(centre).x += distance;
      camera.updateMatrixWorld();
      clip(one, camera);
      assert.equal(mesh.visible, distance > 3);
      assert.equal(geometry.instanceCount, distance > 3 ? 1 : 0);
      assert.equal(mesh.material, material);
      assert.ok(material.transparent && material.depthWrite && material.depthTest);
      assert.equal(material.blending, T.NormalBlending);
      assert.equal(material.version, version);
      if (!mesh.visible) continue;
      const alpha = visibility.getX(0);
      if (distance === 5) {
        assert.ok(alpha > 0 && alpha < 1 && mesh.renderOrder > 0);
      } else {
        assert.equal(alpha, 1);
        assert.ok(mesh.renderOrder < 0);
      }
    }
  }
});

test("the bridge batch keeps the wind, night lighting and frustum masks in sync", () => {
  const scene = new T.Scene(), wind = new (lib("crosswind").Crosswind)();
  const sky = { value: new T.Vector3(0, 1, 0) };
  const { clip } = lib("bridge-standards").bridgeStandards(scene, wind, sky);
  const mesh = scene.children[0];
  const camera = new T.PerspectiveCamera();
  assert.equal(mesh.material.forceSinglePass, true);
  assert.equal(mesh.material.transparent, true);
  assert.equal(mesh.material.blending, T.NormalBlending);
  assert.equal(mesh.material.depthWrite, true);
  assert.doesNotMatch(mesh.material.fragmentShader, /discard|gardenVisibility/);
  const { uniforms } = mesh.material;
  assert.equal(uniforms.skyWeights, sky);
  assert.equal(uniforms.voyage, wind.clock);
  assert.equal(uniforms.gust, wind.force);
  wind.advance(.5, false);
  const bearing = uniforms.gust.value.clone();
  wind.advance(12, true);
  assert.equal(uniforms.voyage.value, .5);
  assert.deepEqual(uniforms.gust.value, bearing);

  const { geometry: g } = mesh, socket = g.attributes.socket;
  const east = { intersectsBox: box => box.min.x > 0 };
  const west = { intersectsBox: box => box.max.x < 0 };
  clip(east, camera);
  assert.equal(g.instanceCount, 4);
  const version = socket.version;
  clip(east, camera);
  assert.equal(socket.version, version);
  clip(west, camera);
  assert.ok(socket.version > version);
  for (let i = 0; i < 4; i++) assert.ok(socket.getX(i) < 0);
  clip({ intersectsBox: () => false }, camera);
  assert.equal(mesh.visible, false);
  assert.equal(g.instanceCount, 0);
  clip(east, camera);
  assert.equal(mesh.visible, true);
  for (let i = 0; i < 4; i++) assert.ok(socket.getX(i) > 0);
});

test("both faces carry the destination seal when culling changes the instance order", () => {
  const scene = new T.Scene(), wind = new (lib("crosswind").Crosswind)();
  const { clip } = lib("bridge-standards").bridgeStandards(scene, wind, {
    value: new T.Vector3(1, 0, 0),
  });
  const mesh = scene.children[0];
  const { badgeIndex, socket } = mesh.geometry.attributes;
  const badges = { plaza: 0, desk: 1, lab: 2, sky: 3 };
  const shader = mesh.material.vertexShader;
  // Mirror the print using the pole's fixed orientation. Testing each
  // triangle separately would split the three slashes on a tight fold.
  assert.match(shader, /dot\(cameraPosition\.xz-socket\.xy,fore\)>0\.\) printUV\.x=1\.-uv\.x/);
  for (const mask of [255, 68, 153, 34, 129, 255]) {
    let i = 0;
    clip({ intersectsBox: () => !!(mask & (1 << i++)) }, new T.Camera());
    const indices = [];
    for (let j = 0; j < 8; j++) if (mask & (1 << j)) indices.push(j);
    assert.equal(mesh.geometry.instanceCount, indices.length);
    for (const [k, j] of indices.entries()) {
      const { site, x, z } = bridges[j >> 1];
      assert.equal(badgeIndex.getX(k), badges[site.id]);
      const dx = socket.getZ(k), dz = socket.getW(k);
      for (const side of [-1, 1]) {
        const eye = new T.Vector3(side * x, 0, side * z);
        const facing = dz * eye.x - dx * eye.z;
        const right = new T.Vector3(0, 1, 0).cross(eye);
        assert.ok((facing > 0 ? -1 : 1) * (right.x * dx + right.z * dz) > .99);
      }
    }
  }
});

test("one held W follows either rail through both lamp bays, then steers back in", () => {
  for (const { x, z, start, half, length, site } of bridges)
    for (const side of [-1, 1])
      for (const dir of [-1, 1])
        for (const hz of [15, 60, 144, 240]) {
          const from = start + (dir === 1 ? 1 : length - 1);
          const w = new Walker({
            ...spawn,
            x: from * x + side * (half - .19) * z,
            z: from * z - side * (half - .19) * x,
            yaw: Math.atan2(-dir * x - side * .39 * z, -dir * z + side * .39 * x),
          });
          const label = [site.id, side, dir, hz].join("/");
          w.keys.add("w", 0);
          let distance = 0;
          for (let i = 0; i < 5 * hz && distance < length - 3; i++) {
            w.step(1 / hz);
            const progress = (w.pose.x * x + w.pose.z * z - from) * dir;
            assert.ok(progress > distance && onLand(w.pose.x, w.pose.z), label);
            distance = progress;
          }
          assert.ok(distance >= length - 3, label);
          assert.ok(Math.abs(side * (w.pose.x * z - w.pose.z * x) - half) < .01, label);
          w.pose.yaw = Math.atan2(side * z, -side * x);
          for (let i = 0; i < Math.ceil(.17 * hz); i++) w.step(1 / hz);
          assert.ok(side * (w.pose.x * z - w.pose.z * x) < half - .3, label);
          w.keys.delete("w");
          for (let i = 0; i < hz; i++) w.step(1 / hz);
          assert.equal(w.locomotionActive, false, label);
        }
});

test("the bridge lantern clears the sill, seals above the glass and fits inside the hand rest exclusion", () => {
  const { bridgeLantern } = lib("island-deck");
  const { gripY, lanternY } = lib("rail-contact");
  const lamp = bridgeLantern();
  let triangles = 0;
  for (const g of Object.values(lamp)) {
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    assert.ok(Math.max(-min.x, -min.z, max.x, max.z) < 0.18);
    triangles += g.index.count / 3;
  }
  const { housing, collar, diffuser, hood } = lamp;
  assert.ok(housing.boundingBox.min.y < 0.055);
  assert.ok(housing.boundingBox.max.y > gripY);
  assert.ok(collar.boundingBox.min.y < housing.boundingBox.max.y);
  assert.ok(diffuser.boundingBox.min.y < collar.boundingBox.max.y);
  assert.ok(
    Math.abs(diffuser.boundingBox.getCenter(new T.Vector3()).y - lanternY) <
      1e-6,
  );
  const cap = new T.Mesh(hood, new T.MeshBasicMaterial());
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
  for (let i = 0; i < 36; i++) {
    const a = (i * Math.PI) / 18;
    ray.ray.origin.set(0.117 * Math.sin(a), 1.2, 0.117 * Math.cos(a));
    const hit = ray.intersectObject(cap)[0];
    assert.ok(hit && hit.point.y > diffuser.boundingBox.max.y);
  }
  assert.ok(triangles <= 54);
  for (const g of Object.values(lamp)) g.dispose();
  cap.material.dispose();
});

test("folded lanterns seal the stem and panes, tinting only their own glass in the shared batch", (t) => {
  const { bridgeLantern, mountLantern, tintLanterns } = lib("island-deck");
  const { lanternY } = lib("rail-contact");
  const { bake, disposeScene, lit, metal } = lib("parts");
  const lamp = bridgeLantern(), land = new T.Group();
  t.after(() => disposeScene(land));
  const paint = { ink: metal(0x253244), brass: metal(0xe8a55c), white: lit(0xfff4bf) };
  mountLantern(land, paint, lamp, 0, 0);
  const ray = new T.Raycaster();
  ray.far = 0.29;
  // Sample each side of the socket, both halves of each cut pane
  // and the join at the eaves. A hit on the far wall cannot pass.
  for (let i = 0; i < 48; i++) {
    const a = (i + 0.25) * Math.PI / 24;
    const axis = new T.Vector3(Math.sin(a), 0, Math.cos(a));
    for (const y of [0.622, 0.631, 0.69, 0.711, 0.73, 0.758, lanternY, 0.868, 0.947, 0.966]) {
      ray.set(axis.clone().multiplyScalar(0.3).setY(y), axis.clone().negate());
      const [hit] = ray.intersectObject(land);
      assert.ok(hit, `gap at sample ${i}, height ${y}`);
      if (y === lanternY && i % 12 === 0)
        assert.equal(hit.object.material, paint.white);
    }
  }

  // Interleave a plain ivory insert. Its colour and the palette used
  // by moving doors must survive the compact bake unchanged.
  land.add(new T.Mesh(new T.PlaneGeometry(0.2, 0.1), paint.white));
  mountLantern(land, paint, lamp, 2, 0);
  bake(land, "compact", (geo, parts, material) => {
    if (material === paint.white) tintLanterns(geo, parts, lamp.diffuser);
  });
  assert.equal(land.children.length, 3);
  assert.equal(paint.white.vertexColors, false);
  const batch = land.children.find((m) => m.material === paint.white);
  const { position, color } = batch.geometry.attributes;
  assert.ok(color.normalized && color.array instanceof Uint8Array);
  assert.equal(position.count, color.count);
  let edges = 0, centres = 0, plain = 0;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const rgb = new T.Vector3().fromBufferAttribute(color, i);
    if (y > 0.5 && Math.abs(y - lanternY) > 0.1) {
      assert.ok(rgb.x > rgb.y && rgb.y > rgb.z);
      edges++;
    } else {
      assert.deepEqual(rgb.toArray(), [1, 1, 1]);
      if (y > 0.5) centres++;
      else plain++;
    }
  }
  assert.deepEqual([edges, centres, plain], [16, 8, 4]);
  let bytes = 0;
  for (const { geometry } of land.children)
    for (const attr of [geometry.index, ...Object.values(geometry.attributes)])
      bytes += attr.array.byteLength;
  // Two lamps and a four-vertex plain insert, including its colour.
  assert.ok(bytes <= 2 * 1278 + 72, `lantern buffers: ${bytes}`);
});

test("bridge sight lines keep diagonal approaches and reject exits through a rail", (t) => {
  const { route } = lib("path");
  const coast = lib("archipelago");
  const check = t.mock.method(coast, "dryLeg");
  for (const { x, z, start, length, half, site } of bridges) {
    const mouth = start + length;
    const at = (along, side) => ({
      x: x * along + z * side,
      z: z * along - x * side,
    });
    const inside = at(mouth + 5, 0);
    const pad = landing(site);
    const before = check.mock.callCount();
    assert.deepEqual(route(inside, pad), [pad]);
    assert.equal(
      check.mock.callCount(),
      before,
      "interior chords skip the shore",
    );
    for (const sign of [-1, 1]) {
      const rail = sign * (half - 0.001);
      for (const d of [
        0,
        0.01,
        length * 0.5,
        length - 0.01,
        length,
        length + 1,
      ]) {
        const a = at(start + d, rail),
          b = at(mouth + 5, -rail);
        assert.deepEqual(route(a, b), [b]);
        assert.deepEqual(route(b, a), [a]);
      }
      // Intersect the far rail 1 cm to either side of the opening.
      const foot = at(start, 0);
      for (const miss of [-0.01, 0.01]) {
        const b = at(mouth + 5, (sign * (half + miss) * (length + 5)) / length);
        for (const [a, end] of [
          [foot, b],
          [b, foot],
        ]) {
          const path = route(a, end);
          assert.equal(path.length === 1, miss < 0);
          assert.deepEqual(path.at(-1), end);
          let prior = a;
          for (const next of path) {
            assert.ok(coast.dryLeg(prior, next));
            prior = next;
          }
        }
      }
    }
  }
});

test("bridges lead straight into door range and a held W then follows the facade", () => {
  const { itinerary } = lib("atlas");
  const { roomSpace } = lib("room-walk");
  for (const { x, z, start, length, site } of bridges) {
    const foot = { x: start * x, z: start * z };
    const path = itinerary(foot, site);
    const room = roomSpace(site);
    assert.equal(path.points.length, 2);
    assert.ok(Math.abs(room.local(foot).x) < 1e-9);
    assert.ok(Math.abs(room.local(path.end).x) < 1e-9);
    assert.ok(path.length > length);
    const walker = new Walker({ ...path.end, ...foot });
    walker.keys.add("w");
    const steps = Math.ceil(
      60 * ((path.length + 1.16) / lib("movement").RUN + 0.25),
    );
    let prompted = false;
    for (let i = 0; i < steps; i++) {
      walker.step(1 / 60);
      if (!prompted) {
        assert.ok(Math.abs(room.local(walker.pose).x) < 1e-6);
        prompted = walker.active === site.id;
      }
    }
    assert.ok(prompted);
    assert.equal(walker.active, site.id);
    const local = room.local(walker.pose);
    assert.ok(Math.abs(local.x) > 0.5);
    assert.ok(Math.abs(Math.hypot(local.x, local.z) - site.radius) < 1e-6);
    assert.ok(walker.locomotionActive);
  }
});

test("short collision searches match the whole coastline on both sides of the substep limit and for old saves", () => {
  const border = coastline(0);
  const segments = border.map((p, i) => {
    const q = border[(i + 1) % border.length];
    return new T.Line3(new T.Vector3(p.x, 0, p.z), new T.Vector3(q.x, 0, q.z));
  });
  const foot = new T.Vector3(),
    projected = new T.Vector3();
  let samples = 0;
  function check(x, z) {
    if (onLand(x, z)) return;
    samples++;
    foot.set(x, 0, z);
    let nearest = Infinity;
    for (const edge of segments) {
      edge.closestPointToPoint(foot, true, projected);
      nearest = Math.min(nearest, foot.distanceToSquared(projected));
    }
    const pose = { x, z };
    dock(pose);
    assert.ok(onLand(pose.x, pose.z));
    assert.ok(Math.abs((x - pose.x) ** 2 + (z - pose.z) ** 2 - nearest) < 1e-9);
  }
  for (const edge of segments) {
    const { x, z } = edge.getCenter(new T.Vector3());
    const d = edge.delta(new T.Vector3()).normalize();
    for (const r of [0.003, 0.225, 0.24999, 0.25, 0.25001, 0.37, 3.4, 33])
      check(x + d.z * r, z - d.x * r);
  }
  assert.ok(samples > 1000);
});

test("stationary pans, dance figures and wall contact reuse a resolved position until the next real step", (t) => {
  const calls = t.mock.method(lib("archipelago"), "dock");
  const w = new Walker(spawn);
  w.step(1 / 60);
  const initial = calls.mock.callCount();
  w.danceStep();
  for (let i = 0; i < 33; i++) {
    w.pose.yaw += 0.01;
    w.step(1 / 12);
    if (i === 4) assert.equal(w.dance.move, 1);
  }
  assert.equal(w.dance.busy, false);
  assert.equal(calls.mock.callCount(), initial);
  w.pose.x = 0;
  w.pose.z = 0;
  w.step(1 / 60);
  assert.equal(w.active, "core");
  assert.ok(w.pose.z >= 5);
  w.pose.yaw = 0;
  w.keys.add("w");
  w.step(1 / 60);
  const atWall = calls.mock.callCount();
  assert.ok(atWall > initial);
  for (let i = 0; i < 12; i++) w.step(1 / 12);
  assert.equal(calls.mock.callCount(), atWall);
  w.pose.yaw = 0.1;
  w.step(1 / 60);
  assert.ok(w.pose.x < 0);
  assert.ok(calls.mock.callCount() > atWall);
  w.relocate(spawn);
  w.step(1 / 60);
  w.jump();
  w.step(0.05);
  assert.ok(w.altitude > 0);
  w.stop();
  w.step(1 / 60);
  w.keys.add("d", 10);
  w.keys.delete("d", 14);
  w.step(1 / 60);
  assert.ok(w.pose.x > 0);
});

test("reversing diagonally along either rail moves back on the very first step", () => {
  for (const { x, z, start, length, half, site } of bridges)
    for (const side of [-1, 1])
      for (const sign of [-1, 1])
        for (const hz of [20, 30, 60, 90, 144, 240])
          for (const sprint of [false, true]) {
            const d = start + length * 0.5 - sign * 0.35;
            const w = new Walker({
              ...spawn,
              x: x * d - z * side * half,
              z: z * d + x * side * half,
              yaw: Math.atan2(-x, -z),
            });
            if (sprint) w.keys.add("rmb");
            const forward = sign > 0 ? "w" : "s",
              reverse = sign > 0 ? "s" : "w";
            w.keys.add(forward);
            w.keys.add(side > 0 ? "d" : "a");
            w.step(0.1);
            w.step(0.025);
            const { x: a, z: b } = w.pose;
            assert.ok(w.speed > 4);
            w.keys.delete(forward);
            w.keys.add(reverse);
            w.step(1 / hz);
            const delta = sign * ((w.pose.x - a) * x + (w.pose.z - b) * z);
            assert.ok(delta < 0, [site.id, side, sign, hz, sprint, delta]);
            assert.ok(onLand(w.pose.x, w.pose.z));
            assert.ok(
              Math.abs(w.pose.z * x - w.pose.x * z - side * half) < 1e-6,
            );
          }
});

test("a saved island landing offers its interaction without consuming a physics tick", () => {
  for (const site of zones) {
    const pad = landing(site);
    const w = new Walker(pad);
    assert.equal(w.active, site.id);
    w.dash();
    w.jump();
    w.relocate(spawn);
    assert.ok(!w.airborne && !w.dashing);
    w.step(0);
    assert.equal(w.active, undefined);
    w.relocate(pad);
    assert.equal(w.active, site.id);
    assert.deepEqual(w.pose, pad);
    assert.notEqual(w.pose, pad);
  }
});

test("no room wakes across the water, including the chess terrace beside the studio", () => {
  const { nearbyPavilion } = lib("pavilion-stream");
  for (const { x, z, start, site } of bridges) {
    const p = { x: x * (start + 0.1), z: z * (start + 0.1) };
    assert.equal(nearbyPavilion(p), site.id);
    assert.equal(nearbyPavilion(p, "desk"), site.id);
  }
  for (const p of [
    { x: -9.36, z: 12 },
    { x: 6.3, z: 10.8 },
    grove,
    chessSeat,
    ...hosts,
  ]) {
    assert.ok(onLand(p.x, p.z));
    assert.equal(nearbyPavilion(p), undefined);
  }
});

test("four continuous bridges connect actual raycastable floor, map destinations and landing pads", () => {
  const floor = islandDeck();
  const mesh = new T.Group();
  for (const g of floor) mesh.add(new T.Mesh(g));
  mesh.rotation.x = -Math.PI / 2;
  mesh.updateMatrixWorld();
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
  function hit(x, z) {
    ray.ray.origin.set(x, 4, z);
    return ray.intersectObject(mesh, true)[0];
  }
  assert.equal(bridges.length, 4);
  assert.equal(hit(0, 0), undefined);
  for (const { x, z } of stops) {
    assert.ok(onLand(x, z));
    const ground = hit(x, z);
    assert.ok(ground);
    assert.ok(Math.abs(ground.uv.x - (0.5 + x / (2 * deckRadius))) < 1e-6);
    assert.ok(Math.abs(ground.uv.y - (0.5 - z / (2 * deckRadius))) < 1e-6);
  }
  for (const { x, z, start, length, half } of bridges) {
    const mid = start + length / 2;
    for (const off of [-half, 0, half]) {
      for (let i = 0; i <= 20; i++) {
        const r = start + (i * length) / 20;
        const px = x * r - z * off,
          pz = z * r + x * off;
        assert.ok(hit(px, pz));
        assert.ok(onLand(px, pz));
        assert.ok(pickDestination(toAtlas(px), toAtlas(pz), 1000));
      }
    }
    for (const off of [-2.05, 2.05]) {
      const px = x * mid - z * off,
        pz = z * mid + x * off;
      assert.ok(!onLand(px, pz));
      assert.equal(hit(px, pz), undefined);
      assert.equal(pickDestination(toAtlas(px), toAtlas(pz), 1000), null);
    }
  }
  for (const site of zones.filter((s) => s.id !== "core")) {
    const end = landing(site);
    for (let i = 0; i < 48; i++)
      assert.ok(
        hit(
          end.x + 0.74 * Math.sin((i * Math.PI) / 24),
          end.z + 0.74 * Math.cos((i * Math.PI) / 24),
        ),
      );
  }
  for (const g of floor) g.dispose();
});

test("the contact shadow mask covers bridge gaps and the well, keeping both the deck and outer garden opaque", () => {
  const { markGaps } = lib("deck-paint");
  const rings = [],
    outline = [];
  let filled = false;
  markGaps({
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    arc(x, z, r, start, end) {
      assert.deepEqual([x, z, start, end], [0, 0, 0, Math.PI * 2]);
      rings.push(r);
    },
    moveTo(x, z) {
      if (!outline.length) outline.push({ x, z });
    },
    lineTo(x, z) {
      outline.push({ x, z });
    },
    fill(rule) {
      assert.equal(this.globalCompositeOperation, "destination-out");
      assert.equal(this.globalAlpha, 0.5);
      assert.equal(rule, "evenodd");
      filled = true;
    },
  });
  assert.ok(filled);
  assert.deepEqual(outline, shore);
  function gap(x, z) {
    let inside = false;
    for (const radius of rings) if (Math.hypot(x, z) < radius) inside = !inside;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i],
        b = outline[(i + 1) % outline.length];
      if (
        a.z > z !== b.z > z &&
        x < a.x + ((b.x - a.x) * (z - a.z)) / (b.z - a.z)
      )
        inside = !inside;
    }
    return inside;
  }
  assert.ok(gap(0, 0) && gap(4.6, 0));
  assert.ok(!gap(5.2, 0) && !gap(gardenInner + 1, 0));
  for (const { x, z } of stops) assert.ok(!gap(x, z));
  for (const { x, z, start, length, half } of bridges) {
    const r = start + length * 0.5;
    for (const off of [-2.05, -half, 0, half, 2.05])
      assert.equal(gap(x * r - z * off, z * r + x * off), Math.abs(off) > half);
  }
});

test("bridge sides stop a jump and dash without sliding across the cloud gap", () => {
  for (const { x, z, start, length, half } of bridges)
    for (const side of [-1, 1])
      for (const hz of [20, 60, 144]) {
        const d = start + length * 0.5;
        const w = new Walker({
          ...spawn,
          x: d * x,
          z: d * z,
          yaw: Math.atan2(-x * side, -z * side),
        });
        w.keys.add("d");
        w.dash();
        w.jump();
        for (let i = 0; i < hz; i++) {
          w.step(1 / hz);
          assert.ok(onLand(w.pose.x, w.pose.z));
          const cross = x * w.pose.z - z * w.pose.x;
          assert.ok(Math.abs(cross) <= half + 1e-6);
        }
        assert.ok(
          Math.abs(Math.abs(x * w.pose.z - z * w.pose.x) - half) < 1e-5,
        );
        w.keys.delete("d");
        w.keys.add("a");
        w.step(0.06);
        assert.ok(Math.abs(x * w.pose.z - z * w.pose.x) < half - 0.1);
      }
});
test("every destination routes over solid ground, even from an old save over the sea", () => {
  let seed = 37;
  const roll = () =>
    ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 -
      0.5) *
    2 *
    (perimeter + 1);
  const starts = [
    ...stops,
    ...Array.from({ length: 60 }, () => ({ x: roll(), z: roll() })),
  ];
  for (const p of starts) {
    const a = { x: p.x, z: p.z };
    resolve(a);
    assert.ok(onLand(a.x, a.z));
    const again = { ...a };
    dock(again);
    assert.deepEqual(again, a);
    for (const b of stops) {
      const w = new Walker({ ...spawn, ...a });
      w.walkTo(b);
      assert.ok(w.goal);
      let from = a;
      for (const to of w.waypoints) {
        for (let j = 1; j <= 40; j++) {
          const t = j / 40;
          assert.ok(
            onLand(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t),
          );
        }
        from = to;
      }
      const maxSteps = Math.ceil(
        30 * (w.remaining / lib("movement").RUN + 1.5),
      );
      for (let i = 0; w.goal && i < maxSteps; i++) {
        w.step(1 / 30);
        assert.ok(onLand(w.pose.x, w.pose.z));
      }
      assert.equal(w.goal, null);
      assert.ok(Math.hypot(w.pose.x - b.x, w.pose.z - b.z) < 0.21);
    }
  }
});

test("the pedestrian circuit and guides stay ashore while yielding to the traveller", () => {
  const actor = { x: 0, z: 0 };
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 360; j++) {
      commuter(i, j / 10, actor);
      for (let k = 0; k < 12; k++)
        assert.ok(
          onLand(
            actor.x + 0.92 * Math.cos((k * Math.PI) / 6),
            actor.z + 0.92 * Math.sin((k * Math.PI) / 6),
          ),
        );
    }
  for (const p of hosts) assert.ok(onLand(p.x, p.z));
});

test("each floating island offers more than ten times its former walkable area, with paths around every hill", () => {
  const { clearings, terrainHeight } = lib("terrain");
  const { walkObstacles } = lib("island-paths");
  const { route } = lib("path");
  for (const bridge of bridges) {
    const { radius, site } = bridge;
    const markers = clearings(bridge);
    const oldArea = Math.PI * (9.35 ** 2 - site.radius ** 2);
    const usable =
      Math.PI *
      ((radius - 0.2) ** 2 -
        site.radius ** 2 -
        markers.reduce((s, p) => s + p.radius ** 2, 0));
    assert.ok(usable > oldArea * 10);
    for (const p of markers) {
      assert.ok(terrainHeight(p.x, p.z) > 1.5);
      const end = { x: p.x + p.radius + 1, z: p.z };
      const points = route(landing(site), end);
      assert.deepEqual(points.at(-1), end);
      const w = new Walker(landing(site));
      w.walkTo(end);
      for (let i = 0; i < 520 && w.goal; i++) {
        w.step(1 / 30);
        for (const o of walkObstacles)
          assert.ok(
            Math.hypot(w.pose.x - o.x, w.pose.z - o.z) >= o.radius - 1e-6,
          );
      }
      assert.ok(Math.hypot(w.pose.x - end.x, w.pose.z - end.z) < 0.2);
    }
  }
});
test("all twelve hilltops keep their landmarks and a walkable gradient to the shore", () => {
  const { clearings, terrainHeight } = lib("terrain");
  for (const bridge of bridges) {
    for (const hill of clearings(bridge)) {
      const height = terrainHeight(hill.x, hill.z);
      assert.ok(Math.abs(height - hill.height) < 0.01);
      // The widest crystal footing extends 1.23 m below the summit.
      for (let i = 0; i < 48; i++) {
        const a = (i * Math.PI) / 24;
        const r = 0.815 * hill.radius;
        const ground = terrainHeight(
          hill.x + r * Math.sin(a),
          hill.z + r * Math.cos(a),
        );
        assert.ok(height - ground < 1.15);
      }
    }
  }
  const [deck, rim] = islandDeck(),
    p = deck.attributes.position,
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  let steepest = 0;
  for (let i = 0; i < deck.index.count; i += 3) {
    a.fromBufferAttribute(p, deck.index.getX(i));
    b.fromBufferAttribute(p, deck.index.getX(i + 1)).sub(a);
    c.fromBufferAttribute(p, deck.index.getX(i + 2)).sub(a);
    const n = b.cross(c);
    // Deck height is local Z. Inspect faces, not smoothed normals.
    if (n.z) steepest = Math.max(steepest, Math.hypot(n.x, n.y) / Math.abs(n.z));
  }
  assert.ok(steepest > 0.4 && steepest < 0.8, "peak grade " + steepest);
  deck.dispose();
  rim.dispose();
});

test("the physical floor agrees with every hill and seam used by walking and tapping", () => {
  const { terrainHeight } = lib("terrain");
  const [g, ring] = islandDeck(),
    p = g.attributes.position,
    idx = g.index;
  let elevated = 0;
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i),
      b = idx.getX(i + 1),
      c = idx.getX(i + 2);
    const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3,
      z = -(p.getY(a) + p.getY(b) + p.getY(c)) / 3,
      h = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    assert.ok(Math.abs(h - terrainHeight(x, z)) < 0.0001);
    if (h > 0.2) elevated++;
  }
  assert.ok(elevated > 2000);
  g.dispose();
  ring.dispose();
});

test("the open plinths keep their floor, ceiling and outer amber profile at every bearing", () => {
  const { pavilionSlabs } = lib("island-deck");
  const { disposeScene } = lib("parts");
  const rig = new T.Group(),
    m = new T.MeshStandardMaterial(),
    light = new T.MeshBasicMaterial();
  const kit = pavilionSlabs();
  kit.base(rig, m);
  kit.lintel(rig, m, light);
  rig.updateMatrixWorld();
  const ray = new T.Raycaster();
  for (let i = 0; i < 120; i++) {
    const a = ((i + 0.27) * Math.PI) / 60,
      x = Math.cos(a),
      z = Math.sin(a);
    ray.ray.origin.set(x * 3.46, 1, z * 3.46);
    for (const sign of [-1, 1]) {
      ray.ray.direction.set(0, sign, 0);
      const hit = ray.intersectObject(rig)[0];
      assert.ok(Math.abs(hit.point.y - (sign < 0 ? 0.405 : 3.33)) < 1e-6);
    }
    ray.ray.direction.set(-x, 0, -z);
    for (const dy of [-0.055, -0.015, 0.015, 0.055]) {
      ray.ray.origin.set(x * 4, 3.45 + dy, z * 4);
      const hit = ray.intersectObject(rig)[0];
      assert.equal(hit.object.material, Math.abs(dy) < 0.03 ? light : m);
    }
  }
  disposeScene(rig);
});

test("coastal bevels keep simple contours and stay clear of the peripheral garden", () => {
  function sign(a, b, c) {
    return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  }
  for (const contour of [shore, coastline(0), coastline(-0.38)]) {
    const n = contour.length;
    for (let i = 0; i < n; i++) {
      const a = contour[i],
        b = contour[(i + 1) % n];
      assert.ok(Math.hypot(a.x, a.z) < gardenInner - 0.01);
      for (let j = i + 2; j < n; j++) {
        const c = contour[j],
          d = contour[(j + 1) % n];
        assert.ok(
          sign(a, b, c) * sign(a, b, d) >= 0 ||
            sign(c, d, a) * sign(c, d, b) >= 0,
        );
      }
    }
  }
});

test("both stage rails sit on the curb outside the walkable edge and use existing paint", () => {
  const { stageRims, coastPoint } = lib("archipelago");
  const { gripY, gripRadius, gripOffset } = lib("rail-contact");
  const land = new T.Group(), pane = new T.MeshBasicMaterial();
  const paint = Object.fromEntries(
    ["ink", "grey", "brass", "copper", "amber", "ivory", "white"]
      .map((name) => [name, new T.MeshBasicMaterial()]),
  );
  lib("island-deck").islandEdges(land, paint, pane);
  land.updateMatrixWorld(true);
  const ray = new T.Raycaster(), grips = [];
  land.traverse((o) => {
    if (!o.isMesh) return;
    assert.ok(o.material === pane || Object.values(paint).includes(o.material));
    if (o.material === paint.copper) grips.push(o);
  });
  assert.equal(stageRims.length, 2);
  for (const [first, end] of stageRims) {
    assert.equal(end - first, 6);
    for (let i = first; i < end; i++) {
      const a = coastPoint(i, gripOffset), b = coastPoint(i + 1, gripOffset);
      for (const t of [0.15, 0.55, 0.85]) {
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        assert.ok(!onLand(x, z));
        ray.set(new T.Vector3(x, 1, z), new T.Vector3(0, -1, 0));
        const hits = ray.intersectObjects(grips, false);
        assert.ok(hits.length > 0, "gap in palm rest at " + i);
        assert.ok(Math.abs(hits[0].point.y - gripY - gripRadius) < 0.001);
      }
    }
  }
});

test("the six stage lanterns and forty bridge lights align with one packed night batch", () => {
  const { islandEdges } = lib("island-deck");
  const { stageLights, lanternY } = lib("rail-contact");
  const land = new T.Group(), night = new T.Scene();
  const housing = new T.MeshBasicMaterial(), white = new T.MeshBasicMaterial();
  const paints = {
    grey: housing, ink: housing, brass: housing, copper: housing,
    ivory: housing, amber: housing, white,
  };
  const head = islandEdges(land, paints, housing);
  // Allow a few millimetres of depth margin beyond the actual housing.
  let radius = 0;
  for (const g of [head.collar, head.diffuser, head.hood]) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 0.62) continue; // pinstripe down the shaft
      radius = Math.max(radius, Math.hypot(p.getX(i), p.getY(i) - lanternY, p.getZ(i)));
    }
  }
  land.updateMatrixWorld(true);
  const glow = lib("lanterns").lanterns(night);
  const batch = night.children[0];
  const { fixture, radiance } = batch.geometry.attributes;
  assert.ok(radiance.array instanceof Int8Array);
  assert.equal(fixture.count, radiance.count);
  const lamps = [];
  land.traverse((o) => {
    if (o.material === white) lamps.push(o.localToWorld(new T.Vector3(0, lanternY, 0)));
  });
  assert.equal(lamps.length, 46);
  assert.equal(stageLights.length, 6);
  assert.ok(batch.geometry.instanceCount * 2 <= 350);
  let moving = 0;
  for (let i = 0; i < fixture.count; i++) {
    assert.ok(radiance.getX(i) > 0 && radiance.getY(i) > 0 && radiance.getZ(i) > 0);
    if (radiance.getW(i) < 0) moving++;
  }
  assert.equal(moving, 60);
  for (const p of lamps) {
    const halo = new T.Vector3();
    let n = 0;
    for (let i = 0; i < fixture.count; i++) {
      if (halo.fromBufferAttribute(fixture, i).distanceTo(p) > 1e-5) continue;
      n++;
      const stage = stageLights.some(({ x, z }) => Math.hypot(x - p.x, z - p.z) < 1e-5);
      assert.ok(Math.abs(fixture.getW(i) - (stage ? 0.83 : 0.51)) < 1e-5);
      const setback = radiance.getW(i) / 512;
      assert.ok(setback >= radius && setback < radius + 0.01);
      assert.ok(radiance.getX(i) > radiance.getZ(i));
    }
    assert.equal(n, 1);
  }
  glow(1, 0);
  assert.ok(batch.visible && night.children.length === 1);
  glow(0, 0);
  assert.equal(batch.visible, false);
  lib("parts").disposeScene(land);
  lib("parts").disposeScene(night);
});

test("the atlas separates every destination and the traveller without changing map coordinates", () => {
  const { atlasButtons } = lib("atlas");
  const { piano } = lib("piano-place");
  const { table } = lib("chess-place");
  const { elderRadius } = lib("deck-bounds");
  const { vistas } = lib("island-paths");
  const spots = [
    { x: grove.x, z: -elderRadius },
    piano,
    table,
    ...vistas.map((trip) => trip.vista.anchor),
  ];
  const fixtures = [...zones, ...spots];
  const snapshot = fixtures.map((p) => [p.x, p.z]);
  for (const size of [245, 264, 358, 390, 437, 510, 632, 680, 847, 960, 1580, 2450]) {
    for (const pose of [...stops, ...fixtures]) {
      for (const [main, small] of [[zones, spots], [hosts, []]]) {
        const { buttons, leaders } = atlasButtons(size, pose, main, small);
        assert.equal(buttons.size, main.length + small.length);
        assert.doesNotMatch(leaders, /NaN|Infinity/);
        const prior = [{
          left: toAtlas(pose.x) * size / 1000,
          top: toAtlas(pose.z) * size / 1000,
          width: 22,
        }];
        for (const [pin, box] of buttons) {
          assert.ok(box.width >= 30 && box.width === box.height);
          for (const b of prior) {
            const distance = Math.max(
              Math.abs(b.left - box.left),
              Math.abs(b.top - box.top),
            );
            assert.ok(distance >= (b.width + box.width) / 2 + 2.99, size);
          }
          prior.push(box);
          if (size > 2000 && pose === spawn && main === zones) {
            assert.equal(box.left, toAtlas(pin.x) * size / 1000);
            assert.equal(box.top, toAtlas(pin.z) * size / 1000);
          }
        }
        if (pose === spawn && main === zones) {
          assert.ok(buttons.get(piano).left > size / 2);
          assert.ok(buttons.get(table).left < size / 2);
        }
      }
    }
  }
  assert.deepEqual(fixtures.map((p) => [p.x, p.z]), snapshot);
});
