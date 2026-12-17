const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { roomSpace, indoorWalk } = require("./.compiled/room-walk.js");
const { roomShells } = require("./.compiled/room-shell.js");
const { zones } = require("./.compiled/zones.js");
const { Walker, spawn } = require("./.compiled/movement.js");
const { landing } = require("./.compiled/atlas.js");
const { group, bake, box, lit } = require("./.compiled/parts.js");
const { plazaBatches } = require("./.compiled/plaza-batches.js");

for (const site of zones.filter((z) => z.id !== "core")) {
  test(
    site.id +
      " crosses the clear opening, walks inside and exits at the saved deck pose",
    () => {
      const space = roomSpace(site);
      for (const reduced of [false, true])
        for (const rate of [30, 144]) {
          const start = landing(site);
          const walker = new Walker(start);
          const lens = new T.PerspectiveCamera(
            53,
            rate === 30 ? 390 / 844 : 1.7,
            0.1,
            200,
          );
          space.place(lens.position, 0, 11);
          lens.position.y = 2.5;
          lens.lookAt(site.x, 1.4, site.z);
          const path = indoorWalk(site, walker, lens);
          for (let step = 0; step < 3 * rate && !path.inside; step++) {
            const v = path.tick(1 / rate, reduced);
            assert.ok(v.matrixWorld.elements.every(Number.isFinite));
            for (const p of [v.position, walker.pose]) {
              const q = space.local(p);
              if (q.z < 3.5 && q.z > 2.45) assert.ok(Math.abs(q.x) < 0.04);
            }
          }
          assert.ok(path.inside);
          path.tick(1 / rate, reduced);
          assert.equal(path.moving, false);
          path.rotate(0, 0.07);
          assert.equal(path.moving, true, "pitch alone wakes a settled room");
          path.tick(1 / rate, reduced);
          assert.equal(path.moving, false);
          assert.deepEqual(path.outside, start);
          assert.ok(Math.abs(space.local(walker.pose).z - 1.54) < 1e-6);
          walker.keys.add("w");
          for (let i = 0; i < rate * 2; i++) path.tick(1 / rate, reduced);
          const q = space.local(walker.pose);
          assert.ok(q.z < 0.1 && q.z >= -0.391);
          walker.keys.clear();
          path.rotate(-Math.PI, 0);
          for (let i = 0; i < rate; i++) path.tick(1 / rate, reduced);
          walker.keys.add("w");
          for (let i = 0; i < rate * 2; i++) path.tick(1 / rate, reduced);
          assert.ok(path.nearDoor && !path.facingDesk);
          path.exit();
          for (let i = 0; i < rate * 2 && !path.finished; i++)
            path.tick(1 / rate, reduced);
          assert.ok(path.finished);
          path.dispose();
          assert.deepEqual(walker.pose, start);
          assert.equal(walker.keys.size, 0);
          assert.equal(walker.indoorBounds, undefined);
        }
    },
  );
}
test("opening one pavilion removes only its scenery from shared deck buffers and restores every index", () => {
  const shell = roomShells(),
    site = new T.Group(),
    paint = lit(0xffffff);
  for (let i = 0; i < 150; i++) {
    const frame = group(site);
    box(frame, paint, i, 0, 0, 0.5, 0.5, 0.5);
    if (i === 2 || i === 6) shell.mark(frame, i === 2 ? "desk" : "sky");
  }
  bake(site, "compact", shell.merged);
  plazaBatches(site, shell.sorted);
  const array = site.children[0].geometry.index.array;
  const original = array.slice();
  for (const id of ["desk", "sky", "desk"]) {
    const restore = shell.open(id);
    assert.equal(array.filter((v, i) => v !== original[i]).length, 12);
    restore();
    assert.deepEqual(array, original);
  }
});
