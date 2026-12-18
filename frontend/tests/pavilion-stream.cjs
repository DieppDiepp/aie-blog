const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {
  pavilionStream,
  nearbyPavilion,
} = require("./.compiled/pavilion-stream");
const sheets = require("./.compiled/room-art-sheets");
const { zones } = require("./.compiled/zones");
const { landing, entranceYaw } = require("./.compiled/atlas");
const { disposeScene } = require("./.compiled/parts");
const site = (id) => zones.find((s) => s.id === id);
const hub = site("core");

function setup(t) {
  const scene = new T.Scene(),
    sky = new T.Group(),
    loc = site("sky");
  sky.position.set(loc.x, 0, loc.z);
  sky.rotation.y = entranceYaw(loc);
  const jobs = [],
    painted = [],
    freed = [],
    bindings = [];
  t.mock.method(sheets, "roomSheet", (id) => {
    painted.push(id);
    const atlas = new T.Texture();
    atlas.addEventListener("dispose", () => freed.push(id));
    return atlas;
  });
  const stream = pavilionStream(
    scene,
    sky,
    6,
    (m) => bindings.push(m),
    () => {},
    (fn) => {
      const job = { run: fn };
      jobs.push(job);
      return () => {
        job.cancelled = true;
      };
    },
  );
  t.after(() => {
    stream.dispose();
    disposeScene(scene);
  });
  return { scene, jobs, painted, freed, bindings, stream };
}
test("the well and spawn request no room, each landing prepares only its own island", () => {
  for (const id of ["desk", "sky", "plaza", "lab"]) {
    const stop = site(id);
    assert.equal(nearbyPavilion(landing(stop)), id);
    assert.equal(nearbyPavilion(hub, id), undefined);
  }
  assert.equal(nearbyPavilion({ x: 0, z: 11 }), undefined);
  const approach = (d) => {
    const { x, z } = site("desk"),
      f = 1 - d / Math.hypot(x, z);
    return { x: x * f, z: z * f };
  };
  assert.equal(nearbyPavilion(approach(9.1)), undefined);
  assert.equal(nearbyPavilion(approach(8.9)), "desk");
  assert.equal(nearbyPavilion(approach(11.4), "desk"), "desk");
  assert.equal(nearbyPavilion(approach(11.6), "desk"), undefined);
});
test("a U-turn or fast travel discards unfinished sheets, including stale callbacks", (t) => {
  const { stream, jobs, painted, freed, bindings } = setup(t);
  stream.approach(hub);
  assert.equal(jobs.length, 0);
  stream.approach(landing(site("desk")));
  stream.approach(hub);
  assert.ok(jobs[0].cancelled);
  jobs[0].run();
  assert.deepEqual(painted, []);
  stream.approach(landing(site("sky")));
  jobs[1].run();
  stream.approach(landing(site("lab")));
  assert.ok(jobs[2].cancelled);
  jobs[2].run();
  assert.equal(bindings.length, 0);
  assert.deepEqual(freed, ["sky"]);
  jobs[3].run();
  const local = stream.enter("lab");
  jobs[4].run();
  assert.ok(local.room.getObjectByName("print"));
  assert.deepEqual(painted, ["sky", "lab"]);
  stream.approach(hub);
  assert.deepEqual(freed, ["sky"]);
  disposeScene(local.room);
  assert.deepEqual(freed, ["sky", "lab"]);
});
test("only a detached local room is prepared, F takes it and cancellation frees the next one", (t) => {
  const { stream, jobs, painted, freed, scene } = setup(t);
  stream.approach(landing(site("plaza")));
  jobs[0].run();
  jobs[1].run();
  assert.equal(scene.getObjectByName("print"), undefined);
  const local = stream.enter("plaza");
  assert.deepEqual(painted, ["plaza"]);
  disposeScene(local.room);
  stream.approach(landing(site("plaza")));
  assert.equal(jobs.length, 2);
  stream.approach(landing(site("desk")));
  jobs[2].run();
  jobs[3].run();
  stream.dispose();
  assert.deepEqual(freed, ["plaza", "desk"]);
});
test("evicting the observatory retains its two-draw outline and restores the parked angle on immediate F", (t) => {
  const { stream, jobs, painted, freed, scene } = setup(t);
  const orbs = scene.getObjectByName("Parked planets");
  assert.ok(orbs);
  assert.equal(scene.getObjectByName("print"), undefined);
  stream.approach(landing(site("sky")));
  jobs[0].run();
  jobs[1].run();
  const local = stream.enter("sky");
  const instrument = local.dome.enter();
  instrument.update(1, 2.2, 1, false, 2.27);
  local.dome.leave();
  const bodies = (g) =>
    g.model.children
      .filter((c) => Number.isInteger(c.userData.topic))
      .map((c) => c.position.clone());
  const before = bodies(instrument);
  stream.approach(hub);
  assert.equal(scene.getObjectByName("Parked planets"), orbs);
  assert.ok(orbs.parent.visible);
  assert.equal(scene.getObjectByName("Brass observatory"), undefined);
  assert.deepEqual(freed, ["sky"]);
  const again = stream.enter("sky");
  const next = again.dome.enter();
  assert.notEqual(next, instrument);
  bodies(next).forEach((v, i) => assert.ok(v.distanceTo(before[i]) < 1e-6));
  assert.deepEqual(painted, ["sky", "sky"]);
  again.dome.leave();
});
