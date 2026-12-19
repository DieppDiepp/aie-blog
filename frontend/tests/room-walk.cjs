const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { roomSpace, indoorWalk } = require("./.compiled/room-walk.js");
const { roomShells } = require("./.compiled/room-shell.js");
const { zones, pavilionScale } = require("./.compiled/zones.js");
const { Walker, SPRINT, edge } = require("./.compiled/movement.js");
const { landing } = require("./.compiled/atlas.js");
const { composeWalk } = require("./.compiled/walk-options.js");
const { boomLimit, boomHeight, clearEaves } = require("./.compiled/boom.js");
const { cameraEdge } = require("./.compiled/deck-bounds.js");
const { obstacles } = require("./.compiled/chess-place.js");
const { group, bake, box, lit } = require("./.compiled/parts.js");
const { plazaBatches } = require("./.compiled/plaza-batches.js");

test("touch rays recognize the taller facades and ignore gaps beside each bridge", () => {
  const { pickWalk } = require("./.compiled/touch");
  const { bridges } = require("./.compiled/archipelago");
  const tops = { desk: 4.9, sky: 3.8, lab: 4.1, plaza: 5.9 };
  for (const { site, x, z, start, length, half } of bridges) {
    const d = start + length / 2;
    const from = { x: x * d, z: z * d };
    const top = pickWalk(
      { ...from, y: tops[site.id] + 0.2 },
      { x, y: 0, z },
      from,
    );
    assert.equal(top?.site, site.id);
    const gap = {
      x: from.x + z * (half + 0.3),
      y: 3,
      z: from.z - x * (half + 0.3),
    };
    assert.equal(pickWalk(gap, { x: 0, y: -1, z: 0 }, from), null);
  }
});

test("larger pavilions keep the sill level and the direct view on the physical mount", () => {
  const { roomFloor, scaleShell } = require("./.compiled/pavilion-size");
  const {
    socket,
    barrelAngle,
    barrelOrigin,
  } = require("./.compiled/entry-lens");
  for (const site of zones.filter((z) => z.id !== "core")) {
    const space = roomSpace(site);
    const shell = new T.Group();
    shell.position.set(site.x, 0, site.z);
    shell.rotation.y = space.yaw;
    scaleShell(shell);
    const sill = shell.localToWorld(new T.Vector3(0, roomFloor, 3.11));
    assert.ok(Math.abs(sill.y - roomFloor) < 1e-6);
    const mount =
      site.id === "sky"
        ? new T.Vector3(0, 3.29, 0)
            .applyAxisAngle(new T.Vector3(1, 0, 0), barrelAngle)
            .add(new T.Vector3(0, barrelOrigin, 0))
        : new T.Vector3(0, 1.66, 2.86);
    assert.ok(
      socket(site).base.distanceTo(shell.localToWorld(mount)) < 1e-6,
      site.id,
    );
    // The extra width and depth are walkable, but the desk hasn't moved.
    for (const [x, z] of [
      [-1.9, 0],
      [1.9, 0],
      [0, 2.5],
    ]) {
      const p = space.place({}, x, z);
      space.confine(p);
      const q = space.local(p);
      assert.ok(Math.hypot(q.x - x, q.z - z) < 1e-6);
    }
  }
});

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
              if (q.z < 3.5 * pavilionScale && q.z > 2.45 * pavilionScale)
                assert.ok(Math.abs(q.x) < 0.04);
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
          assert.equal(
            path.moving,
            false,
            "a steady push into the desk can park",
          );
          walker.keys.add("d");
          assert.ok(path.moving);
          path.tick(1 / rate, reduced);
          assert.ok(space.local(walker.pose).x > q.x);
          walker.keys.clear();
          path.rotate(-Math.PI, 0);
          for (let i = 0; i < rate; i++) path.tick(1 / rate, reduced);
          walker.keys.add("w");
          for (let i = 0; i < rate * 2; i++) path.tick(1 / rate, reduced);
          assert.ok(path.nearDoor && !path.facingDesk);
          path.exit();
          for (let i = 0; i < rate * 4 && !path.finished; i++)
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
function approach(site, radius, bearing, turn, phone = false, pitch = 0.28) {
  const space = roomSpace(site);
  const angle = T.MathUtils.degToRad(bearing);
  const yaw = space.yaw + angle + T.MathUtils.degToRad(turn);
  const walker = new Walker(
    space.place(
      { yaw, heading: yaw + Math.PI },
      Math.max(radius, site.radius) * Math.sin(angle),
      Math.max(radius, site.radius) * Math.cos(angle),
    ),
  );
  const lens = new T.PerspectiveCamera(53, 1, 0.05, 200);
  composeWalk(
    lens,
    phone ? "left" : "right",
    phone ? 390 : 1440,
    phone ? 844 : 810,
  );
  const ux = Math.sin(yaw),
    uz = Math.cos(yaw),
    reach = phone ? 7.55 : 6.95;
  const d = boomLimit(walker.pose, ux, uz, reach * Math.cos(pitch));
  const h = boomHeight(d, reach, Math.sin(pitch) * Math.min(7.2, reach));
  const { x, z } = walker.pose;
  lens.position.set(x + ux * d, h + 1.66, z + uz * d);
  lens.lookAt(x, 1.66, z);
  clearEaves(lens.position, walker.pose, h, lens.aspect);
  lens.updateMatrixWorld();
  return { space, walker, lens, path: indoorWalk(site, walker, lens) };
}

test("the approach keeps the camera and runner together around the rear seam and a compressed boom", () => {
  for (const site of zones.filter((z) => z.id !== "core"))
    for (const [r, angle, turn, pitch] of [
      [6.3, 0, -180, 0.28], // facing away from the opening
      [5.26, 179, 24, 0.28], // eye and runner straddle +/- pi
      [6.3, -179, -35, 0.28],
      [site.radius, -120, -135, 1.1], // eaves compress the boom
      [6.3, -60, -24, 0.28], // pass the chess table
    ])
      for (const hz of [30, 144]) {
        const { path, walker, lens, space } = approach(
          site,
          r,
          angle,
          turn,
          hz === 30,
          pitch,
        );
        const start = { ...walker.pose };
        const last = lens.clone(),
          face = new T.Vector3();
        for (const leaving of [false, true]) {
          if (leaving) {
            space.place(walker.pose, 1.63, -0.06);
            path.rotate(-Math.PI * 5, 0.48);
            last.copy(path.tick(0, true));
            // A pending gesture must not be applied as a jump on Esc.
            path.rotate(0, 1.2);
            path.exit();
          }
          for (let i = 0; i < hz * 8; i++) {
            const stride = walker.stride;
            const view = path.tick(1 / hz, false);
            assert.ok(
              last.quaternion.angleTo(view.quaternion) * hz <
                (leaving ? 7.5 : 4.01),
            );
            assert.ok(last.position.distanceTo(view.position) * hz <= 18.001);
            assert.ok(
              Math.abs(
                last.projectionMatrix.elements[8] -
                  view.projectionMatrix.elements[8],
              ) *
                hz <
                1.3,
            );
            assert.ok((walker.stride - stride) * hz <= 17.001);
            if (!path.finished) {
              assert.ok(walker.speed <= SPRINT + 0.001);
              assert.ok(
                Math.hypot(walker.pose.x, walker.pose.z) <= edge + 1e-6,
              );
              assert.ok(
                Math.hypot(view.position.x, view.position.z) <=
                  cameraEdge + 0.001,
              );
              for (const wall of obstacles) {
                if (wall.id === site.id) continue;
                assert.ok(
                  Math.hypot(
                    view.position.x - wall.x,
                    view.position.z - wall.z,
                  ) >=
                    wall.radius - 0.2,
                  "boom cut through a neighbouring landmark",
                );
              }
              const local = space.local(walker.pose);
              if (Math.hypot(local.x, local.z) > 4.17 * pavilionScale)
                assert.equal(path.floor, 0);
              if (
                Math.hypot(local.x, local.z) > 4.83 * pavilionScale ||
                local.z < 3
              ) {
                face.set(walker.pose.x, 1.56, walker.pose.z).project(view);
                assert.ok(
                  Math.abs(face.x) < 1 &&
                    Math.abs(face.y) < 1 &&
                    Math.abs(face.z) < 1,
                  "runner left the frame during the orbit",
                );
              }
            }
            const eye = space.local(view.position);
            if (
              eye.z > 2.5 * pavilionScale &&
              eye.z < 3.45 * pavilionScale &&
              Math.abs(eye.x) < 1.1
            ) {
              assert.ok(view.position.y < 2.85 && Math.abs(eye.x) < 0.18);
            }
            last.copy(view);
            if (leaving ? path.finished : path.inside) break;
          }
          assert.ok(leaving ? path.finished : path.inside);
        }
        assert.deepEqual(walker.pose, start);
        assert.deepEqual(last.projectionMatrix, lens.projectionMatrix);
        assert.deepEqual(last.position, lens.position);
        assert.ok(last.quaternion.equals(lens.quaternion));
        path.dispose();
      }
});

test("reversing the approach retraces the shot and a skipped exit follows the resized deck framing", () => {
  for (const at of [1, 16, 70, 116, 180]) {
    const { path, walker, lens } = approach(zones[3], 5.26, 179, 24, true);
    const start = { ...walker.pose };
    const frames = [lens.clone()];
    for (let i = 0; i < at; i++) frames.push(path.tick(1 / 60, false).clone());
    assert.ok(!path.inside);
    path.exit();
    for (let i = at - 1; i >= 0; i--) {
      const v = path.tick(1 / 60, false);
      assert.ok(v.position.distanceTo(frames[i].position) < 1e-6);
      assert.ok(v.quaternion.angleTo(frames[i].quaternion) < 1e-6);
    }
    path.tick(1 / 60, false);
    assert.ok(path.finished);
    assert.deepEqual(walker.pose, start);
  }
  const { path, walker, lens } = approach(zones[2], 5.26, 0, -180);
  path.skip();
  path.tick(0, false);
  assert.ok(path.inside);
  composeWalk(lens, "left", 390, 844);
  path.exit();
  path.skip();
  const end = path.tick(0, false);
  assert.ok(path.finished);
  assert.equal(walker.stride, 0);
  assert.deepEqual(end.projectionMatrix, lens.projectionMatrix);
});

test("the traveller stays in frame from the open door to the workbench and back", () => {
  for (const site of zones.slice(1))
    for (const phone of [false, true]) {
      const { path, walker, space } = approach(
        site,
        site.radius + 1.16,
        0,
        0,
        phone,
      );
      let entered = false;
      for (let i = 0; i < 480 && !path.finished; i++) {
        if (path.inside) {
          entered = true;
          path.exit();
        }
        const view = path.tick(1 / 60, false);
        if (space.local(walker.pose).z > 3.5 * pavilionScale) continue;
        for (const y of [0.08, 1.85]) {
          const p = new T.Vector3(
            walker.pose.x,
            path.floor + y,
            walker.pose.z,
          ).project(view);
          assert.ok(
            Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1,
            JSON.stringify({ id: site.id, phone, i, y, p }),
          );
        }
      }
      assert.ok(entered && path.finished);
    }
});

test("the indoor orbit keeps the traveller clear of the telescope and tall displays", () => {
  const { roomInterior } = require("./.compiled/room-interior");
  const { disposeScene } = require("./.compiled/parts");
  const ray = new T.Raycaster();
  const target = new T.Vector3();
  for (const site of zones.slice(1)) {
    const room = roomInterior(site.id, new T.Texture());
    for (const phone of [false, true]) {
      const { path, walker, space } = approach(
        site,
        site.radius + 1.16,
        0,
        0,
        phone,
      );
      path.skip();
      path.tick(0, true);
      room.position.set(site.x, path.floor, site.z);
      room.rotation.y = space.yaw;
      room.updateMatrixWorld(true);
      // Start at the landing, where no furniture should shorten the boom.
      const view = path.tick(0, true);
      assert.ok(Math.abs(space.local(view.position).z - 4.17) < 1e-6);
      for (const [x, z] of [
        [0, -3.9],
        [0, -2.07],
        [-1.92, -3.41],
        [0.48, -2.43],
        [0, -0.35],
        [1.82, -1.28],
      ]) {
        space.place(walker.pose, x, z);
        space.confine(walker.pose);
        for (let i = 0; i < 32; i++) {
          path.rotate(-Math.PI / 16, 0);
          path.tick(0, true);
          for (const y of [1.24, 1.66]) {
            target.set(walker.pose.x, path.floor + y, walker.pose.z);
            ray.far = target.distanceTo(view.position) - 0.1;
            ray.set(view.position, target.sub(view.position).normalize());
            const hits = ray.intersectObject(room);
            assert.equal(
              hits.length,
              0,
              JSON.stringify({ id: site.id, phone, x, z, i, y }),
            );
          }
        }
      }
      path.dispose();
    }
    disposeScene(room);
  }
});

test("indoor zoom preserves the shoulder, frames the head at full pitch and eases out at the gate", () => {
  const projected = new T.Vector3();
  for (const site of zones.slice(1))
    for (const phone of [true, false]) {
      const {
        path,
        space,
        walker,
        lens: deck,
      } = approach(site, site.radius + 1, 0, 0, phone);
      const view = path.tick(0, true);
      const parked = view.clone();
      path.lens.change(4);
      assert.ok(path.moving);
      path.tick(1 / 60, false);
      assert.ok(view.fov < parked.fov && path.moving);
      for (let i = 0; i < 60 && path.moving; i++) path.tick(1 / 60, false);
      assert.equal(path.moving, false);
      assert.ok(view.position.distanceTo(parked.position) < 1e-6);
      assert.ok(
        Math.abs(
          view.projectionMatrix.elements[5] /
            parked.projectionMatrix.elements[5] -
            1.46,
        ) < 1e-6,
      );
      for (const [x, z] of [
        [0, 1.54],
        [0, -3.9],
        [1.82, -1.28],
      ]) {
        space.place(walker.pose, x, z);
        space.confine(walker.pose);
        for (const scale of [0.74, 1, 1.46]) {
          path.lens.change(scale / path.lens.zoom);
          for (const dy of [-2, 2]) {
            path.rotate(0, dy);
            for (let i = 0; i < 16; i++) {
              path.rotate(Math.PI / 8, 0);
              path.tick(0, true);
              assert.equal(path.moving, false);
              for (const y of [1.24, 1.9]) {
                const { x, z } = walker.pose;
                projected.set(x, path.floor + y, z).project(view);
                assert.ok(
                  Math.abs(projected.x) < 0.95 &&
                    Math.abs(projected.y) < 0.95 &&
                    Math.abs(projected.z) < 1,
                  site.id + " at " + scale + " " + projected.toArray(),
                );
              }
            }
          }
        }
      }
      path.exit();
      for (let i = 0; i < 480 && !path.finished; i++) {
        const last = view.fov;
        path.tick(1 / 60, false);
        assert.ok(
          Math.abs(view.fov - last) < 1.6,
          site.id + " zoom jumped on exit",
        );
      }
      assert.ok(path.finished);
      assert.deepEqual(view.projectionMatrix, deck.projectionMatrix);
      path.dispose();
    }
});

test("an indoor orbit reuses its last floor contact until steering, relocation or a change of room", (t) => {
  const site = zones[2];
  const { path, walker, space } = approach(site, site.radius + 1, 0, 0);
  path.tick(0, true);
  const contacts = t.mock.method(walker.indoorBounds, "confine");
  const tick = () => path.tick(1 / 60, false);
  tick();
  const first = contacts.mock.callCount();
  assert.ok(first > 0);
  for (let i = 0; i < 60; i++) {
    path.rotate(0.01, 0);
    tick();
  }
  assert.equal(contacts.mock.callCount(), first);
  walker.keys.add("d", 0);
  walker.keys.delete("d", 4);
  tick();
  assert.ok(contacts.mock.callCount() > first);
  assert.ok(walker.speed > 0);
  walker.stop();
  space.place(walker.pose, 0, -1);
  tick();
  assert.ok(space.local(walker.pose).z > -0.37);
  const next = t.mock.method(space, "confine");
  walker.indoorBounds = space;
  tick();
  assert.ok(next.mock.callCount() > 0);
  path.dispose();
});

test("indoor wall and desk contacts settle despite slight aim drift, then release on the next step", () => {
  for (const site of zones.slice(1))
    for (const hz of [30, 60, 144, 240])
      for (const sign of [-1, 1]) {
        const { walker, path, space } = approach(
          site,
          site.radius + 1,
          0,
          0,
          hz === 30,
        );
        path.tick(0, true);
        // A little under one degree off normal used to keep the room awake.
        path.rotate(sign * 0.012, 0);
        walker.keys.add("w");
        for (let i = 0; i < 2 * hz && path.moving; i++)
          path.tick(1 / hz, false);
        const desk = space.local(walker.pose);
        assert.ok(
          Math.abs(desk.z - (site.id === "sky" ? -0.02 : -0.36)) < 1e-6,
        );
        assert.ok(
          !path.moving && walker.speed === 0,
          site.id + " desk at " + hz,
        );
        const stopped = { ...walker.pose };
        path.tick(1 / hz, false);
        assert.equal(walker.pose.x, stopped.x);
        assert.equal(walker.pose.z, stopped.z);
        path.rotate(sign * 0.035, 0);
        path.tick(1 / hz, true);
        assert.ok(
          sign * (space.local(walker.pose).x - desk.x) > 0,
          "camera turn releases slide",
        );
        walker.stop();
        walker.pose.yaw = space.yaw;
        space.place(walker.pose, 2, 1.5);
        walker.stick.z = 1;
        let lastStep = 0,
          frames = 0;
        for (; frames < 10 * hz && walker.locomotionActive; frames++) {
          walker.step(1 / hz);
          if (walker.speed > 0.04) lastStep = frames;
        }
        const wall = space.local(walker.pose);
        assert.ok(
          !walker.locomotionActive && frames - lastStep < 0.35 * hz,
          site.id + " wall at " + hz,
        );
        assert.ok(
          wall.x > 0 && wall.x < 0.09,
          "follow the curved wall before settling",
        );
        assert.ok(
          Math.abs(Math.hypot(wall.x, wall.z) - 1.94 * pavilionScale) < 1e-6,
        );
        walker.stick.z = -1;
        walker.step(1 / hz);
        assert.ok(
          space.local(walker.pose).z < wall.z,
          "reverse releases contact",
        );
        path.dispose();
      }
});

test("slow deliberate sideways input still moves along indoor furniture", () => {
  for (const site of zones.slice(1)) {
    const { walker, path, space } = approach(site, site.radius + 1, 0, 0);
    path.tick(0, true);
    space.place(walker.pose, 0, site.id === "sky" ? -0.02 : -0.36);
    walker.stick.x = 0.01;
    walker.stick.z = -0.16;
    for (let i = 0; i < 60; i++) walker.step(1 / 60);
    assert.ok(walker.locomotionActive && space.local(walker.pose).x > 0.019);
    path.dispose();
  }
});

test("floor taps use the short clear aisle and yield to manual input and exit", () => {
  for (const site of zones.slice(1))
    for (const hz of [30, 120]) {
      const { path, space, walker } = approach(
        site,
        site.radius + 1,
        0,
        0,
        hz === 30,
      );
      const start = { ...walker.pose };
      path.skip();
      path.tick(0, false);
      const point = (x, z) => space.place({ x: 0, z: 0 }, x, z);
      const step = () => path.tick(1 / hz, false);
      const check = (x, z, legs) => {
        const dest = point(x, z);
        walker.walkTo(dest);
        assert.equal(
          walker.waypoints.length,
          legs,
          site.id + " " + x + "," + z,
        );
        assert.ok(path.moving);
        for (let j = 0; j < 6 * hz && path.moving; j++) {
          step();
          const safe = { ...walker.pose };
          space.confine(safe);
          assert.ok(
            Math.hypot(safe.x - walker.pose.x, safe.z - walker.pose.z) < 1e-6,
          );
        }
        assert.ok(
          !walker.goal && !path.moving,
          "settles after reaching " + site.id,
        );
        assert.ok(
          Math.hypot(walker.pose.x - dest.x, walker.pose.z - dest.z) < 0.14,
        );
      };
      check(0, -3.45, 3);
      check(0.5, -3.17, 1);
      check(2.15, 0.7, 2);
      check(0, 1.54, 1);
      walker.walkTo(point(0, -3.3));
      step();
      walker.stick.x = 1;
      step();
      assert.equal(walker.goal, null);
      walker.stick.x = 0;
      walker.walkTo(point(0, -3.3));
      walker.suspendControls();
      assert.ok(!walker.goal && !path.moving);
      walker.walkTo(point(0, -3.3));
      step();
      path.exit();
      assert.equal(walker.goal, null);
      path.tick(0, true);
      path.dispose();
      assert.deepEqual(walker.pose, start);
    }
});

test("leaving from the door keeps moving outward and unfolds the camera through the opening", () => {
  for (const site of zones.slice(1))
    for (const hz of [30, 144])
      for (const [x, z, angle, tilt] of [
        [0, 3.95, 0, 0],
        [0, 3.95, Math.PI, 0.24],
        [1.24, 3.72, Math.PI, -0.3],
        [-1.95, 3.32, -1.8, 0.31],
        [2.72, 2.3, 0.7, 0],
      ]) {
        const { path, walker, space } = approach(
          site,
          site.radius + 1.16,
          0,
          0,
          hz === 30,
        );
        const start = { ...walker.pose };
        path.skip();
        path.tick(0, false);
        space.place(walker.pose, x, z);
        path.rotate(-angle, tilt);
        const last = path.tick(0, true).clone();
        let previous = z;
        path.exit();
        for (let i = 0; i < 6 * hz && !path.finished; i++) {
          const view = path.tick(1 / hz, false);
          const q = space.local(walker.pose);
          const lens = space.local(view.position);
          const label = JSON.stringify({
            id: site.id,
            hz,
            x,
            z,
            angle,
            i,
            q,
            lens,
          });
          assert.ok(q.z >= previous - 1e-6, "backtracking " + label);
          previous = q.z;
          assert.ok(
            last.position.distanceTo(view.position) * hz < 18.01,
            "pan " + label,
          );
          assert.ok(
            last.quaternion.angleTo(view.quaternion) * hz < 7.5,
            "turn " + label,
          );
          last.copy(view);
          if (lens.z > 2.44 * pavilionScale && lens.z < 3.5 * pavilionScale) {
            assert.ok(Math.abs(lens.x) < 0.61, "jamb " + label);
            assert.ok(view.position.y < 3.63, "lintel " + label);
          }
          if (q.z < 3.5 * pavilionScale) {
            const face = new T.Vector3(
              walker.pose.x,
              path.floor + 1.66,
              walker.pose.z,
            ).project(view);
            assert.ok(
              Math.max(Math.abs(face.x), Math.abs(face.y), Math.abs(face.z)) <
                1,
              "framing " + label,
            );
          }
        }
        assert.ok(path.finished);
        assert.deepEqual(walker.pose, start);
        path.dispose();
      }
});

test("leave along the open aisle and steer progressively past each workstation", () => {
  for (const site of zones.slice(1)) {
    const space = roomSpace(site);
    for (const [x, z] of [
      [0, -3.4],
      [-3.25, -2.14],
      [2.55, -2.9],
      [1.95, -1.22],
    ]) {
      let p = space.place({}, x, z);
      const route = space.aisle(p);
      const direct = Math.hypot(x, route.joinZ - z);
      if (x === -3.25 && site.id !== "sky")
        assert.ok(route.distance < direct + 0.03, "unnecessary sideways leg");
      let heading;
      for (let i = 1; i <= 180; i++) {
        const q = {};
        route.sample(i / 180, q);
        const angle = Math.atan2(q.x - p.x, q.z - p.z);
        if (heading !== undefined)
          assert.ok(
            Math.cos(angle - heading) > Math.cos(Math.PI / 18),
            site.id + " abrupt turn",
          );
        heading = angle;
        p = q;
      }
      const end = space.local(p);
      assert.ok(Math.hypot(end.x, end.z - route.joinZ) < 1e-6);
    }
  }
});

test("departure stays on the floor and never reverses along the rear edge or in a tight corner", () => {
  for (const site of zones.slice(1)) {
    const space = roomSpace(site);
    for (const x of [-3.2, -2.78, -1.69, -1, 0, 1.3, 1.69, 2.2, 3.2]) {
      for (const z of [
        -3.8, -2.61, -2.58, -2.1, -2.07, -1, -0.36, -0.02, 1.6,
      ]) {
        const start = space.place({}, x, z);
        space.confine(start);
        const path = space.aisle(start);
        let depth = space.local(start).z;
        for (let i = 1; i <= 120; i++) {
          const q = {};
          path.sample(i / 120, q);
          const here = space.local(q);
          assert.ok(here.z >= depth - 1e-6, site.id + " backtracking");
          depth = here.z;
          const safe = { ...q };
          space.confine(safe);
          assert.ok(
            Math.hypot(q.x - safe.x, q.z - safe.z) < 1e-6,
            site.id + " clipped furniture",
          );
        }
      }
    }
  }
});

test("walk around each workstation and leave from the rear aisle without crossing furniture", () => {
  for (const site of zones.slice(1))
    for (const hz of [30, 120]) {
      const { path, walker, space } = approach(
        site,
        site.radius + 1.16,
        0,
        0,
        hz === 30,
      );
      const start = { ...walker.pose };
      path.skip();
      path.tick(0, false);
      function verify(view) {
        const p = walker.pose;
        const q = space.local(p);
        if (path.inside) {
          const a = space.local(view.position);
          assert.ok(Math.hypot(a.x, a.z) < 2.23 * pavilionScale, site.id);
        }
        if (q.z < 1.55) {
          const safe = { ...p };
          space.confine(safe);
          assert.ok(
            Math.hypot(safe.x - p.x, safe.z - p.z) < 1e-6,
            site.id + JSON.stringify(q),
          );
        }
      }
      function walk(x, z, seconds) {
        walker.stick.x = x;
        walker.stick.z = z;
        for (let i = 0; i < Math.round(seconds * hz); i++)
          verify(path.tick(1 / hz, false));
      }
      walk(1, 0, 1.07);
      walk(0, -1, 2.2);
      walk(-1, 0, 1.04);
      walk(0, 0, 0.3);
      const q = space.local(walker.pose);
      assert.ok(Math.abs(q.x) < 0.4 && q.z < -2.8, site.id + JSON.stringify(q));
      path.rotate(-Math.PI, 0.2);
      verify(path.tick(0, true));
      path.exit();
      for (let i = 0; i < 8 * hz && !path.finished; i++)
        verify(path.tick(1 / hz, false));
      assert.ok(path.finished);
      assert.deepEqual(walker.pose, start);
      path.dispose();
    }
});

test("disjoint facade pieces share a single upload after sorting and still use their real bounds", () => {
  const shell = roomShells(),
    site = new T.Group(),
    material = lit(0xffffff);
  const owners = [];
  let vertices = 0;
  for (let i = 0; i < 90; i++) {
    const part = group(site);
    const id = i === 0 || i === 89 ? "desk" : i === 46 ? "lab" : undefined;
    const x = i === 0 ? 16 : i === 89 ? -16 : Math.cos(i * 1.27) * 9;
    const p = box(part, material, x, 1, id === "desk" ? 0 : 6, 0.4, 0.6, 0.4);
    if (i === 89 || i === 46) p.geometry = p.geometry.toNonIndexed();
    if (i === 0) p.scale.x = -1;
    if (id) shell.mark(part, id);
    for (let j = 0; j < p.geometry.attributes.position.count; j++)
      owners[vertices++] = id;
  }
  bake(site, "compact", shell.merged);
  let compact;
  const cull = plazaBatches(site, shell, (done) => {
    compact = done;
  });
  const mesh = site.children[0],
    g = mesh.geometry,
    idx = g.index;
  // A seam may share vertices after shading. Record ownership by
  // sorted triangle corner while original vertex numbers still exist.
  const cornerOwner = Array.from(idx.array, (i) => owners[i]);
  const points = g.toNonIndexed().attributes.position.array;
  compact();
  assert.equal(idx, g.index);
  assert.ok(g.attributes.position.count < vertices);
  assert.deepEqual(g.toNonIndexed().attributes.position.array, points);
  const original = idx.array.slice();
  const lens = new T.PerspectiveCamera(25, 1, 0.1, 5);
  for (const x of [-16, 16]) {
    lens.position.set(x, 1, 2);
    lens.updateMatrixWorld();
    cull(lens);
    for (let j = 0; j < idx.count; j += 3)
      if (cornerOwner[j] === "desk")
        assert.ok(
          g.groups.some(
            (span) => span.start <= j && j < span.start + span.count,
          ),
        );
  }
  for (const id of ["desk", "lab"]) {
    idx.clearUpdateRanges();
    const restore = shell.open(id);
    assert.equal(idx.updateRanges.length, 1);
    const faces = id === "desk" ? 24 : 12;
    assert.equal(idx.updateRanges[0].count, faces * 3 - 2);
    let changes = 0;
    for (let i = 0; i < idx.count; i++) {
      const expected = i % 3 === 1 && cornerOwner[i] === id;
      assert.equal(idx.array[i], expected ? original[i - 1] : original[i]);
      if (expected) changes++;
    }
    assert.equal(changes, faces);
    restore();
    assert.deepEqual(idx.array, original);
  }
});

test("a small unpartitioned batch keeps its separate unindexed doorway ranges", () => {
  const shell = roomShells(),
    site = new T.Group(),
    paint = lit(0xffffff);
  for (let i = 0; i < 3; i++) {
    const pane = new T.Mesh(new T.PlaneGeometry().toNonIndexed(), paint);
    site.add(pane);
    if (i !== 1) shell.mark(pane, "desk");
  }
  bake(site, "compact", shell.merged);
  const g = site.children[0].geometry;
  assert.equal(g.index, null);
  plazaBatches(site, shell);
  const before = g.index.array.slice();
  const close = shell.open("desk");
  assert.deepEqual(g.index.updateRanges, [
    { start: 1, count: 4 },
    { start: 13, count: 4 },
  ]);
  assert.deepEqual(g.index.array.slice(6, 12), before.slice(6, 12));
  close();
  assert.deepEqual(g.index.array, before);
});

test("finishing outdoor lighting with an exposed room restores the compacted facade on departure", () => {
  function setup() {
    const shell = roomShells(),
      site = new T.Group(),
      paint = lit(0xffffff);
    for (let i = 0; i < 30; i++) {
      const frame = group(site);
      box(frame, paint, i % 2, 0, 0, 0.5, 0.5, 0.5);
      if (i === 28) shell.mark(frame, "desk");
    }
    bake(site, "compact", shell.merged);
    let shade;
    plazaBatches(site, shell, (done) => (shade = done));
    return { shell, shade, geometry: site.children[0].geometry };
  }
  const early = setup(),
    late = setup();
  early.shade();
  const close = late.shell.open("desk");
  late.shade();
  assert.ok(late.geometry.attributes.position.count < 30 * 24);
  assert.notDeepEqual(late.geometry.index.array, early.geometry.index.array);
  close();
  assert.deepEqual(late.geometry.index.array, early.geometry.index.array);
});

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
  plazaBatches(site, shell);
  const index = site.children[0].geometry.index;
  const array = index.array;
  const gpu = array.slice();
  function flush() {
    assert.ok(index.updateRanges.length > 0);
    for (const { start, count } of index.updateRanges) {
      assert.ok(count < array.length / 10);
      gpu.set(array.subarray(start, start + count), start);
    }
    index.clearUpdateRanges();
    assert.deepEqual(gpu, array);
  }
  const original = array.slice();
  for (const id of ["desk", "sky", "desk"]) {
    const restore = shell.open(id);
    assert.equal(array.filter((v, i) => v !== original[i]).length, 12);
    flush();
    restore();
    flush();
    assert.deepEqual(array, original);
  }
  // Restore one room and enter another before the next paint.
  const close = shell.open("desk");
  flush();
  close();
  const back = shell.open("sky");
  flush();
  back();
  flush();
  assert.deepEqual(gpu, original);
});
