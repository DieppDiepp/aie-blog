const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { shaftFlight, machineDepth } = require("./.compiled/shaft-flight.js");
const { suspension } = require("./.compiled/suspension.js");
const { archiveWell } = require("./.compiled/archive-well.js");
const { group, lit, bake } = require("./.compiled/parts.js");
function shelf(aspect) {
  const end = new T.PerspectiveCamera(39, aspect, 0.1, 200);
  end.position.set(-10.2 * Math.sin(0.78), 0.32, 10.2 * Math.cos(0.78));
  end.lookAt(0, 0, 0);
  end.zoom = 0.77;
  end.setViewOffset(aspect, 1, 0.02 * aspect, 0.074, aspect, 1);
  return end;
}

test("both ends of the shaft match the original walk and cropped archive cameras", () => {
  for (const aspect of [16 / 9, 390 / 844]) {
    const end = shelf(aspect);
    for (const angle of [-Math.PI, -1.7, 0.12, 1.85, 3.09]) {
      const start = new T.PerspectiveCamera(53, aspect, 0.04, 144);
      start.setViewOffset(aspect, 1, -0.08 * aspect, 0, aspect, 1);
      start.position.set(9 * Math.sin(angle), 2, 9 * Math.cos(angle));
      start.rotation.set(-0.19, angle + Math.PI, 0, "YXZ");
      const move = shaftFlight(start),
        view = start.clone();
      move(view, end, 1);
      assert.deepEqual(view.position.toArray(), [
        end.position.x,
        end.position.y - machineDepth,
        end.position.z,
      ]);
      assert.deepEqual(view.projectionMatrix, end.projectionMatrix);
      assert.ok(view.quaternion.angleTo(end.quaternion) < 1e-6);
      const samples = [];
      for (let frame = 240; frame >= 0; frame--) {
        const last = view.quaternion.clone();
        move(view, end, frame / 240);
        assert.ok(view.quaternion.angleTo(last) < 0.2);
        samples[frame] = view.matrixWorld.clone();
        const r = Math.hypot(view.position.x, view.position.z),
          y = view.position.y;
        if (r > 4.6 && r < 4.9 && y > 0) assert.ok(y > 1.5);
        if (y <= 0 && y >= -6.1) assert.ok(r > 1.8 && r < 2.6);
        if (y <= -6.1 && y >= -6.95) assert.ok(r < 3.1);
        if (y <= -9.7) assert.ok(r > 6);
      }
      assert.deepEqual(view.projectionMatrix, start.projectionMatrix);
      assert.ok(view.quaternion.angleTo(start.quaternion) < 1e-6);
      for (let frame = 0; frame <= 240; frame++) {
        move(view, end, frame / 240);
        assert.deepEqual(view.matrixWorld, samples[frame]);
      }
    }
  }
});

test("the flight passes through the actual annular opening and clears the cryostat hoses", () => {
  const world = new T.Scene(),
    land = group(world);
  const palette = Object.fromEntries(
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
    ].map((key) => [key, lit(0xffccaa)]),
  );
  const motor = archiveWell(world, land, palette, lit(0xabcdef));
  motor(0, true, true);
  bake(land, "compact");
  const hall = new T.Scene();
  hall.position.y = -machineDepth;
  suspension(hall);
  world.add(hall);
  world.updateMatrixWorld();
  world.traverse((m) => {
    if (m.material) m.material.side = T.DoubleSide;
  });
  const start = new T.PerspectiveCamera();
  start.position.set(0, 1.7, 12.35);
  const move = shaftFlight(start),
    view = start.clone(),
    end = shelf(1);
  const last = start.position.clone();
  const ray = new T.Raycaster();
  for (let i = 1; i <= 100; i++) {
    move(view, end, i / 100);
    motor(0.033, false, true, i / 100);
    world.updateMatrixWorld();
    const delta = view.position.clone().sub(last);
    ray.far = delta.length();
    ray.set(last, delta.normalize());
    const hit = ray.intersectObject(world)[0];
    assert.ok(!hit, "camera crossed " + hit?.point.toArray() + " at " + i);
    last.copy(view.position);
  }
});
