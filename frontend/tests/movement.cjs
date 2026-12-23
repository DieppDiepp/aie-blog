const test = require("node:test");
const assert = require("node:assert/strict");
const {
  Walker,
  spawn,
  edge,
  resolve,
  RUN,
  SPRINT,
  FLIGHT_TIME,
} = require("./.compiled/movement.js");
const { restorePose } = require("./.compiled/position.js");
const { zones } = require("./.compiled/zones.js");
const { route } = require("./.compiled/path.js");

test("a grounded reversal takes effect on the first tick beside every facade", () => {
  for (const hz of [15, 30, 60, 120, 144, 240]) {
    for (const zone of zones) {
      for (const speed of [RUN, SPRINT]) {
        for (const side of [-1, 1]) {
          // Walk tangent to the building, then reverse, with and without
          // an extra component pushing into the wall.
          for (const inward of [false, true]) {
            const w = new Walker({
              ...spawn,
              x: zone.x,
              z: zone.z + zone.radius,
            });
            w.velocity.x = side * speed;
            if (speed === SPRINT) w.keys.add("rmb");
            w.keys.add(side > 0 ? "a" : "d");
            if (inward) w.keys.add("w");
            w.step(1 / hz);
            valid(w.pose);
            assert.ok((w.pose.x - zone.x) * side < 0, [
              zone.id,
              hz,
              speed,
              side,
              inward,
              w.pose.x,
            ]);
          }
        }
      }
    }
  }
});
test("a diagonal reversal also releases a slide along the outer railing", () => {
  for (const hz of [15, 30, 60, 144, 240]) {
    for (const side of [-1, 1]) {
      const w = new Walker({
        ...spawn,
        z: require("./.compiled/deck-bounds").centralReach,
      });
      w.velocity.x = side * SPRINT;
      w.stick.x = -side;
      w.stick.z = 1;
      w.step(1 / hz);
      valid(w.pose);
      assert.ok(w.pose.x * side < 0);
    }
  }
});
test("pivot handles camera-relative sticks but preserves lateral, airborne and dash motion", () => {
  for (const yaw of [0, 0.3, 1.2, 2.6, -1.8]) {
    const dx = Math.cos(yaw),
      dz = -Math.sin(yaw);
    for (const kind of ["ground", "jump", "dash", "lateral"]) {
      const w = new Walker({ ...spawn, yaw });
      w.velocity.x = dx * RUN;
      w.velocity.z = dz * RUN;
      if (kind === "jump") w.jump();
      if (kind === "dash") {
        w.stick.x = 1;
        w.dash();
      }
      if (kind === "lateral") w.stick.z = 1;
      else w.stick.x = -0.45;
      w.step(1 / 120);
      const along = w.pose.x * dx + (w.pose.z - spawn.z) * dz;
      if (kind === "ground") assert.ok(along < 0);
      else assert.ok(along > 0.05, kind + " " + along);
    }
  }
});

function valid({ x, z }) {
  assert.ok(Math.hypot(x, z) <= edge + 1e-6);
  for (const zone of zones)
    assert.ok(Math.hypot(x - zone.x, z - zone.z) >= zone.radius - 1e-6);
}
test("map and walker restore a safe deck position even if storage is corrupt or denied", (t) => {
  const original = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "sessionStorage", original);
    else delete globalThis.sessionStorage;
  });
  let raw;
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem(key) {
        if (key === "aie.pose") return raw;
        return null;
      },
    },
  });
  for (raw of [
    null,
    "null",
    "{",
    "{}",
    JSON.stringify({ ...spawn, z: "2" }),
    JSON.stringify({ ...spawn, yaw: 1e8 }),
  ]) {
    assert.deepEqual(restorePose(), spawn);
    assert.notEqual(restorePose(), spawn);
  }
  const expected = { ...spawn, heading: 0.84, yaw: 1.2 };
  raw = JSON.stringify({ ...expected, unknown: 1 });
  assert.deepEqual(restorePose(), expected);
  for (const { x, z } of [...zones, { x: 300, z: 100 }]) {
    raw = JSON.stringify({ ...expected, x, z });
    const pose = restorePose();
    valid(pose);
    assert.equal(pose.heading, expected.heading);
  }
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    get() {
      throw new Error("denied");
    },
  });
  assert.deepEqual(restorePose(), spawn);
});
test("Shift no longer boosts a running character", () => {
  const w = new Walker(spawn);
  w.keys.add("shift");
  w.keys.add("d");
  for (let i = 0; i < 30; i++) w.step(1 / 60);
  assert.equal(w.sprinting, false);
  assert.ok(Math.abs(w.speed - RUN) < 0.01);
});
test("holding forward past an interaction prompt carries a running approach along the rim", () => {
  const { obstacles, table, byTable } = require("./.compiled/chess-place.js");
  const { piano, byPiano } = require("./.compiled/piano-place.js");
  for (const site of obstacles) {
    // Approach the furniture from the aisle, not from beyond the deck rail.
    const yaw = site === piano ? -Math.PI / 2 : site === table ? Math.PI / 2 : 0;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    for (const hz of [15, 30, 60, 144, 240])
      for (const offset of [-0.025, 0, 0.025]) {
        const w = new Walker({
          ...spawn,
          x: site.x + (site.radius + 4) * sin + offset * cos,
          z: site.z + (site.radius + 4) * cos - offset * sin,
          yaw,
        });
        const key = hz === 144 ? "arrowup" : "w";
        w.keys.add(key, 0);
        let prompted = false;
        for (let i = 0; i < hz; i++) {
          w.step(1 / hz);
          const dx = w.pose.x - site.x,
            dz = w.pose.z - site.z;
          assert.ok(Math.hypot(dx, dz) >= site.radius - 1e-6);
          prompted ||= site === table
            ? byTable(w.pose)
            : site === piano
              ? byPiano(w.pose)
              : w.active === site.id;
          if (prompted) {
            assert.equal(w.keys.directions, "w");
            assert.ok(w.speed > 2, [site.id, hz, offset, i, w.speed]);
          }
        }
        assert.ok(prompted);
        const side = (w.pose.x - site.x) * cos - (w.pose.z - site.z) * sin;
        assert.ok(side * (offset < 0 ? -1 : 1) > 1, [site.id, hz, offset, side]);
        assert.equal(w.pose.yaw, yaw);
        w.keys.delete(key, 1000);
        const { x, z } = w.pose;
        for (let i = 0; i < hz / 2; i++) w.step(1 / hz);
        assert.ok(Math.hypot(w.pose.x - x, w.pose.z - z) < 0.19);
        assert.equal(w.locomotionActive, false);
      }
  }
});

test("one uninterrupted forward press carries through contact even when a dash or landing loses all normal speed", () => {
  const { groves, nearbyObstacles } = require("./.compiled/island-paths.js");
  const { woods } = require("./.compiled/woodland.js");
  const { obstacles } = require("./.compiled/chess-place.js");
  const { onLand } = require("./.compiled/archipelago.js");
  // Start within one metre. No key repeat, route, mouse turn or second press.
  const sites = [
    groves[0],
    ...["tree", "prop"].map((id) => woods[0].solids.find((o) => o.id === id)),
    ...obstacles,
  ];
  for (const o of sites)
    for (const hz of [15, 60, 144, 240])
      for (const action of ["run", "jump", "dash", "close"]) {
        const yaw = o.id === "piano" ? -Math.PI / 2 : o.id === "chess" ? Math.PI / 2 : 0;
        const gap = action === "close" ? 0.012 : 1;
        const w = new Walker({
          ...spawn,
          x: o.x + (o.radius + gap) * Math.sin(yaw),
          z: o.z + (o.radius + gap) * Math.cos(yaw),
          yaw,
        });
        const label = [o.id, action, hz].join("/");
        const key = hz === 144 ? "arrowup" : "w";
        w.keys.add(key, 0);
        if (action === "dash") w.dash();
        if (action === "jump") w.jump();
        let lateral = 0;
        for (let i = 1; i <= Math.ceil(hz * 0.72); i++) {
          w.step(1 / hz);
          assert.equal(w.keys.directions, "w");
          assert.equal(w.pose.yaw, yaw);
          assert.ok(w.locomotionActive || w.airborne, label + " parked at " + i);
          assert.ok(onLand(w.pose.x, w.pose.z));
          for (const other of nearbyObstacles(w.pose))
            assert.ok(Math.hypot(w.pose.x - other.x, w.pose.z - other.z) >= other.radius - 1e-6);
          lateral = Math.max(lateral, Math.abs(
            (w.pose.x - o.x) * Math.cos(yaw) - (w.pose.z - o.z) * Math.sin(yaw),
          ));
        }
        assert.ok(lateral > 0.45, label + " lost forward motion");
        const { x, z } = w.pose;
        w.keys.delete(key, 750);
        for (let i = 0; i < hz; i++) w.step(1 / hz);
        assert.ok(Math.hypot(w.pose.x - x, w.pose.z - z) < 0.19);
        assert.equal(w.locomotionActive, false);
      }
});

test("a run into either bridge rail slides without a second keydown and yields to camera steering", () => {
  const { bridges, onLand } = require("./.compiled/archipelago.js");
  for (const b of bridges)
    for (const side of [-1, 1])
      for (const tilt of [-0.012, 0, 0.012])
        for (const hz of [15, 60, 144, 240]) {
          const at = b.start + b.length / 2;
          const yaw = Math.atan2(side * b.z, -side * b.x) + tilt;
          const w = new Walker({ ...spawn, x: at * b.x, z: at * b.z, yaw });
          const along = () => w.pose.x * b.x + w.pose.z * b.z - at;
          const across = () => side * (w.pose.z * b.x - w.pose.x * b.z);
          w.keys.add("w", 0);
          for (let i = 0; i < hz; i++) {
            w.step(1 / hz);
            assert.ok(onLand(w.pose.x, w.pose.z));
            assert.ok(across() <= b.half + 1e-7);
            assert.ok(w.locomotionActive, [b.site.id, side, tilt, hz, i]);
          }
          assert.ok(Math.abs(along()) > 1);
          if (tilt) assert.ok(along() * side * tilt > 0);
          assert.equal(w.pose.yaw, yaw);
          w.pose.yaw += Math.PI;
          w.step(1 / hz);
          assert.ok(across() < b.half - 1e-5);
          assert.equal(w.keys.directions, "w");
          w.suspendControls();
          const stopped = { ...w.pose };
          w.step(0.1);
          assert.deepEqual(w.pose, stopped);
          assert.equal(w.locomotionActive, false);
        }
});

test("holding W past the corner of an indoor desk clears its edge on the near side", () => {
  const { roomSpace } = require("./.compiled/room-walk.js");
  for (const site of zones.slice(1))
    for (const side of [-1, 1]) {
      const space = roomSpace(site);
      const edge = site.id === "sky" ? (side < 0 ? -2.78 : 1.3) : side * 1.69;
      const w = new Walker(spawn);
      w.indoorBounds = space;
      space.place(w.pose, edge - side * 0.26, 0.68);
      w.pose.yaw = space.yaw;
      w.keys.add("w", 0);
      for (let i = 0; i < 84; i++) {
        w.step(1 / 60);
        const confined = { ...w.pose };
        space.confine(confined);
        assert.ok(Math.hypot(confined.x - w.pose.x, confined.z - w.pose.z) < 1e-6);
        assert.ok(w.locomotionActive, [site.id, side, i]);
      }
      const p = space.local(w.pose);
      assert.ok(side * (p.x - edge) > 0 && p.z < -0.65);
    }
});

test("a full sweep from spawn never pins W on open ground or shuttles at a rail joint", () => {
  const { onLand } = require("./.compiled/archipelago.js");
  for (let degree = 0; degree < 360; degree++) {
    const yaw = (Math.PI * degree) / 180;
    const x = -Math.sin(yaw), z = -Math.cos(yaw);
    const w = new Walker({ ...spawn, yaw });
    w.keys.add("w", 0);
    // Check half-second windows as well as instantaneous speed. Two
    // conflicting rail normals used to produce steps with no net travel.
    const history = new Float64Array(60);
    let best = 0;
    for (let i = 0; i < 300; i++) {
      w.step(1 / 60);
      const p = w.pose;
      const progress = (p.x - spawn.x) * x + (p.z - spawn.z) * z;
      best = Math.max(best, progress);
      assert.ok(best - progress < 0.46, "retreated at " + degree);
      assert.ok(onLand(p.x, p.z));
      if (!w.locomotionActive) {
        assert.ok(!onLand(p.x + x * 0.01, p.z + z * 0.01), "stuck at " + degree);
        const before = { ...p };
        for (let j = 0; j < 6; j++) w.step(1 / 60);
        assert.deepEqual(w.pose, before);
        p.yaw += Math.PI;
        w.step(1 / 60);
        assert.equal(w.keys.directions, "w");
        assert.ok(w.locomotionActive);
        assert.ok((p.x - before.x) * x + (p.z - before.z) * z < -1e-5);
        break;
      }
      const j = (i % 30) * 2;
      if (i >= 30)
        assert.ok(
          Math.hypot(p.x - history[j], p.z - history[j + 1]) > 0.08,
          "oscillating at " + degree,
        );
      history[j] = p.x;
      history[j + 1] = p.z;
    }
  }
});

test("a sustained forward sprint clears the well without entering it", () => {
  for (const rate of [30, 60, 120]) {
    const w = new Walker(spawn);
    w.keys.add("w");
    w.keys.add("rmb");
    for (let i = 0; i < rate * 3; i++) {
      w.step(1 / rate);
      valid(w.pose);
    }
    assert.equal(w.active, undefined);
    assert.ok(w.pose.z < -7);
    assert.ok(w.speed > SPRINT * 0.95);
    w.stop();
    w.step(1);
    assert.equal(w.speed, 0);
  }
});
test("camera-relative steering and diagonal speed", () => {
  const w = new Walker({ ...spawn, yaw: Math.PI / 2 });
  w.keys.add("w");
  for (let i = 0; i < 60; i++) w.step(1 / 60);
  assert.ok(w.pose.x < -4 && Math.abs(w.pose.z - 11) < 0.01);
  w.keys.add("a");
  w.step(0.01);
  assert.ok(w.speed <= RUN + 1e-5);
});
test("route around the core and manual override", () => {
  const w = new Walker(spawn);
  assert.ok(route(w.pose, { x: 0, z: -10 }).length > 1);
  w.walkTo({ x: 0, z: -10 });
  for (let i = 0; i < 750; i++) {
    w.step(1 / 60);
    valid(w.pose);
  }
  assert.ok(Math.abs(w.pose.z + 10) < 0.2);
  w.walkTo(spawn);
  w.stick.x = 1;
  w.step(0.03);
  assert.equal(w.goal, null);
});
test("every zone reachable from every other zone", () => {
  for (const a of zones)
    for (const b of zones) {
      const w = new Walker({ ...spawn, x: a.x * 0.7, z: a.z * 0.7 });
      w.approach(b.id);
      for (let i = 0, n = 30 * (w.remaining / RUN + 2); i < n; i++) {
        w.step(1 / 30);
        valid(w.pose);
      }
      assert.equal(w.active, b.id, a.id + " -> " + b.id);
    }
});
test("collision at centers and deck perimeter", () => {
  for (const z of [...zones, { x: 100, z: 200 }]) {
    const p = { x: z.x, z: z.z };
    resolve(p);
    valid(p);
  }
});

test("run, sprint and dash remain consistent across refresh rates", () => {
  for (const hz of [20, 30, 60, 90, 120, 144, 165]) {
    for (const pace of [RUN, SPRINT]) {
      // Start on the west side of the arrival terrace so a full sprint
      // still measures free running without reaching the east rail.
      const w = new Walker({ ...spawn, x: -5.5 });
      w.keys.add("d");
      if (pace === SPRINT) w.keys.add("rmb");
      for (let i = 0; i < hz; i++) w.step(1 / hz);
      assert.ok(Math.abs(w.pose.x + 5.5 - pace * (1 - 1 / 23)) < 0.001);
    }
    const w = new Walker(spawn);
    assert.equal(w.dash(), true);
    assert.equal(w.dashCharges, 1);
    for (let i = 0; i < hz; i++) w.step(1 / hz);
    const coast = Math.log1p((6 * RUN) / 32) / 6;
    assert.ok(Math.abs(w.pose.z - (11 - 3.96 - coast)) < 0.001);
    assert.equal(w.active, "core");
    assert.equal(w.dash(), true);
    for (let i = 0; i < hz; i++) {
      w.step(1 / hz);
      valid(w.pose);
    }
    assert.equal(w.pose.z, 5.2);
  }
});
test("dash uses movement direction, cancels auto-route and stops on blur", () => {
  const w = new Walker({ ...spawn, yaw: Math.PI / 2 });
  w.approach("desk");
  w.keys.add("d");
  w.dash();
  w.step(0.09);
  assert.equal(w.goal, null);
  assert.ok(w.pose.z < 10 && Math.abs(w.pose.x) < 1e-6);
  w.stop();
  const saved = { ...w.pose };
  w.step(0.05);
  assert.deepEqual(w.pose, saved);
  assert.equal(w.dashing, false);
});
test("interaction remains steady at the edge of reach and clears on departure", () => {
  const w = new Walker(spawn);
  for (const [z, active] of [
    [8, undefined],
    [7.7, "core"],
    [8, "core"],
    [8.3, undefined],
  ]) {
    w.pose.z = z;
    w.step(1 / 60);
    assert.equal(w.active, active);
  }
});

const { landing, itinerary, origin, magnify } = require("./.compiled/atlas.js");
test("all map landings are reachable, face their buildings and allow F", () => {
  for (const target of zones) {
    const end = landing(target);
    valid(end);
    const c = new Walker(end);
    c.step(1 / 60);
    assert.equal(c.active, target.id);
    assert.ok(
      Math.abs(Math.atan2(end.x - target.x, end.z - target.z) - end.yaw) < 1e-6,
    );
    for (const start of [spawn, ...zones.map(landing)]) {
      const { length, points } = itinerary(start, target);
      assert.ok(Number.isFinite(length) && length >= 0);
      points.forEach(valid);
      const w = new Walker(start);
      w.walkTo(end);
      for (let i = 0, n = 30 * (w.remaining / RUN + 2); i < n; i++) {
        w.step(1 / 30);
        valid(w.pose);
      }
      assert.equal(w.active, target.id);
      assert.ok(Math.hypot(w.pose.x - end.x, w.pose.z - end.z) < 0.2);
    }
  }
});
test("map zoom keeps the pointer anchored and resets within bounds", () => {
  const a = magnify(origin, 1.5, 70, -80, 800);
  assert.deepEqual(a, { x: -35, y: 40, zoom: 1.5 });
  assert.equal(magnify(a, 20, 0, 0, 800).zoom, 3.4);
  assert.deepEqual(magnify(a, 0.5, 70, -80, 800), origin);
});
test("holding right mouse maintains sprint after one dash, release returns to running", () => {
  const w = new Walker({ ...spawn, x: -5.5 });
  w.keys.add("d");
  w.keys.add("rmb");
  w.dash();
  for (let i = 0; i < 40; i++) w.step(1 / 60);
  assert.ok(Math.abs(w.speed - SPRINT) < 0.01);
  w.keys.delete("rmb");
  for (let i = 0; i < 25; i++) w.step(1 / 60);
  assert.ok(Math.abs(w.speed - RUN) < 0.01);
});

const { boomLimit, routeYaw } = require("./.compiled/boom.js");
const { Cadence } = require("./.compiled/cadence.js");

test("every degree of the rim has a walkable exit to every station", () => {
  for (let i = 0; i < 360; i++) {
    const a = (i * Math.PI) / 180;
    const rim = require("./.compiled/deck-bounds").perimeter + 2;
    const start = { ...spawn, x: rim * Math.cos(a), z: rim * Math.sin(a) };
    resolve(start);
    valid(start);
    for (const zone of zones) {
      const end = landing(zone);
      const w = new Walker(start);
      w.walkTo(end);
      const context = i + "° to " + zone.id;
      assert.ok(w.goal, context);
      const maxFrames = Math.ceil(
        30 * (w.remaining / require("./.compiled/movement").RUN + 1.5),
      );
      for (let frame = 0; frame < maxFrames && w.goal; frame++) w.step(1 / 30);
      assert.equal(w.goal, null, context);
      assert.ok(Math.hypot(w.pose.x - end.x, w.pose.z - end.z) < 0.2, context);
      valid(w.pose);
    }
  }
});

test("keep running through waypoints and clear all guidance when cancelled", () => {
  for (const hz of [30, 60, 120]) {
    const w = new Walker(spawn);
    w.walkTo({ x: 0, z: -10 });
    const initial = w.remaining;
    assert.ok(initial > 21);
    for (let i = 0; i < 4 * hz && w.remaining > 1.6; i++) {
      w.step(1 / hz);
      if (i > hz / 4) assert.ok(w.speed > 5);
    }
    assert.ok(w.remaining > 0 && w.remaining <= 1.6);
    w.cancelRoute();
    assert.equal(w.remaining, 0);
    assert.equal(w.waypoints.length, 0);
    assert.equal(w.goal, null);
    for (let i = 0; i < hz / 2; i++) w.step(1 / hz);
    assert.ok(w.speed < 0.001);
  }
});

test("camera previews the next bend and clears the core tangent without snapping", () => {
  const p = { x: 0, z: 6 };
  const yaw = routeYaw(
    p,
    [
      { x: 0, z: 5.5 },
      { x: 5, z: 5.5 },
    ],
    0,
  );
  assert.ok(yaw < -1 && yaw > -Math.PI / 2);
  assert.equal(routeYaw(p, [p], 0.4), 0.4);
  let previous = 0;
  for (let i = 0; i <= 1500; i++) {
    const angle = i / 1000;
    const ux = Math.sin(angle),
      uz = -Math.cos(angle);
    const limit = boomLimit(p, ux, uz, 6.2);
    const radius = zones[0].radius - 0.12;
    const inside = radius ** 2 - (p.z * ux) ** 2;
    if (inside > 0) assert.ok(limit <= -p.z * uz - Math.sqrt(inside) + 1e-8);
    if (i) assert.ok(Math.abs(limit - previous) < 0.25);
    previous = limit;
  }
  assert.equal(previous, 6.2);
});

test("idle rendering is capped and input wakes the next frame at native cadence", () => {
  for (const hz of [60, 90, 120, 144]) {
    for (const reduce of [false, true]) {
      const cadence = new Cadence();
      const dt = 1000 / hz;
      assert.equal(cadence.tick(0, 0, false, reduce), 0);
      let paints = 0;
      for (let i = 1; i <= 2 * hz; i++) {
        const elapsed = cadence.tick(i * dt, dt, false, reduce);
        if (i > hz && elapsed >= 0) paints++;
      }
      assert.equal(paints, reduce ? 0 : 24);
      for (let i = 2 * hz + 1; i <= 3 * hz; i++)
        assert.equal(cadence.tick(i * dt, dt, true, reduce), dt / 1000);
    }
  }
});

const { Scene, Matrix4 } = require("three");
const { dashEffects } = require("./.compiled/dash-fx.js");
const { guide, radarTrail, radarScale } = require("./.compiled/wayfinding.js");

test("dash ribbons follow the actual run and clear on expiry, reduced motion and relocation", () => {
  const scene = new Scene();
  const update = dashEffects(scene);
  const [ribbon] = scene.children;
  const w = new Walker(spawn);
  update(w, 0, false);
  for (const mode of ["expiry", "reduce", "relocate", "stop"]) {
    w.stop();
    w.pose = { ...spawn };
    update(w, 0, false);
    assert.equal(ribbon.visible, false);
    w.dash();
    for (let i = 0; i < 6; i++) {
      w.step(1 / 60);
      update(w, 1 / 60, false);
    }
    assert.ok(ribbon.visible);
    const { geometry } = ribbon;
    assert.ok(geometry.drawRange.count > 0);
    const pos = geometry.getAttribute("position");
    for (let i = 0; i < geometry.drawRange.count; i++) {
      const z = pos.getZ(geometry.index.getX(i));
      assert.ok(z >= w.pose.z - 0.001 && z <= spawn.z + 0.001);
    }
    if (mode === "relocate") w.pose = { ...spawn };
    if (mode === "stop") w.stop();
    for (let i = 0; i < (mode === "expiry" ? 22 : 1); i++) {
      w.step(1 / 60);
      update(w, 1 / 60, mode === "reduce");
    }
    assert.equal(ribbon.visible, false, mode);
  }
});

test("a single set of ground arrows stays anchored at the destination", () => {
  const scene = new Scene();
  const update = guide(scene);
  const [marks] = scene.children;
  const w = new Walker(spawn);
  w.walkTo({ x: 0, z: -10 });
  update(w);
  const before = new Matrix4(),
    after = new Matrix4();
  const initial = marks.count;
  assert.ok(marks.visible && initial > 10);
  marks.getMatrixAt(0, before);
  for (let i = 0; i < 30; i++) w.step(1 / 60);
  update(w);
  marks.getMatrixAt(0, after);
  assert.ok(after.equals(before));
  assert.ok(marks.count < initial);
  assert.deepEqual(marks.instanceMatrix.updateRanges, [
    { start: 0, count: marks.count * 16 },
  ]);
  w.cancelRoute();
  update(w);
  assert.equal(marks.visible, false);
});

test("route arrows update only changed matrices through island turns, reroutes and missed draws", () => {
  const scene = new Scene(),
    update = guide(scene);
  const [marks] = scene.children;
  const mat = marks.instanceMatrix,
    visible = new Float32Array(mat.array.length);
  const walker = new Walker(spawn);
  let changes = 0,
    total = 0,
    frames = 0;
  for (const site of zones) {
    walker.approach(site.id);
    for (
      let i = 0, n = 60 * (walker.remaining / RUN + 2);
      walker.goal && i < n;
      i++
    ) {
      update(walker);
      const version = mat.version;
      update(walker);
      assert.equal(mat.version, version);
      // The renderer can miss a frame while a dialog or camera is active.
      if (i % 7 !== 1) {
        for (const { start, count } of mat.updateRanges) {
          assert.ok(start + count <= marks.count * 16);
          visible.set(mat.array.subarray(start, start + count), start);
          changes += count;
        }
        mat.clearUpdateRanges();
        total += marks.count * 16;
        assert.deepEqual(
          visible.subarray(0, marks.count * 16),
          mat.array.subarray(0, marks.count * 16),
        );
        frames++;
      }
      walker.step(1 / 60);
    }
    assert.equal(walker.goal, null);
    update(walker);
    assert.ok(!marks.visible);
  }
  assert.ok(
    frames > 300 && changes > 0 && changes < total * 0.4,
    changes + "/" + total,
  );
  const points = [
    { x: 0, z: 8 },
    { x: 100, z: 8 },
  ];
  update({ pose: spawn, waypoints: points });
  update({ pose: { ...spawn, z: 9 }, waypoints: points });
  assert.ok(marks.count <= mat.count && marks.count >= mat.count - 2);
  const single = [{ x: 0, z: 3 }];
  update({ pose: spawn, waypoints: single });
  mat.clearUpdateRanges();
  const count = marks.count;
  update({ pose: { ...spawn, z: 9 }, waypoints: single });
  assert.ok(marks.count < count && !mat.updateRanges.length);
});

test("the compass fan follows actual screen rays through shoulder offsets, pitch and lens changes without repainting on yaw", () => {
  const T = require("three");
  const { projectedLabels } = require("./.compiled/projected-labels");
  const { composeWalk } = require("./.compiled/walk-options");
  const camera = new T.PerspectiveCamera(53, 1, 0.1, 200);
  let writes = 0;
  const edges = new Map();
  const radar = {
    style: {
      setProperty(name, value) {
        assert.match(value, /deg$/);
        edges.set(name, parseFloat(value));
        writes++;
      },
    },
  };
  const hud = projectedLabels(camera, [], [], radar);
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
    [2560, 1080],
  ]) {
    for (const frame of ["left", "center", "right"]) {
      for (const fov of [53, 63]) {
        camera.fov = fov;
        composeWalk(camera, frame, width, height);
        for (const pitch of [-0.15, 0.2, 0.97]) {
          const start = writes;
          for (const yaw of [0, 0.6, Math.PI, 6.2, -4.5, Math.PI * 8]) {
            camera.rotation.set(-pitch, yaw, 0, "YXZ");
            camera.updateMatrixWorld();
            hud.update({ ...spawn, yaw }, 0, null, false, false);
            for (const [side, x] of [
              ["left", -1],
              ["right", 1],
            ]) {
              const ray = new T.Vector3(x, 0, 0)
                .unproject(camera)
                .sub(camera.position);
              const actual =
                T.MathUtils.degToRad(edges.get("--sight-" + side) - 90) - yaw;
              const expected = Math.atan2(ray.x, -ray.z);
              const delta = expected - actual;
              assert.ok(
                Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) <=
                  T.MathUtils.degToRad(0.501),
              );
            }
          }
          assert.ok(writes - start <= 2);
        }
      }
    }
  }
});

test("the compass keeps subpixel accuracy and redraws on a turn, retarget or cancel", () => {
  let path,
    writes = 0;
  const line = {
    setAttribute(name, value) {
      assert.equal(name, "points");
      path = value;
      writes++;
    },
    removeAttribute(name) {
      assert.equal(name, "points");
      path = undefined;
    },
  };
  const update = radarTrail();
  const w = new Walker(spawn);
  w.walkTo({ x: 0, z: 9 });
  update(line, w);
  assert.equal(path, "50,72 50,68");
  w.walkTo({ x: 0, z: 10 });
  update(line, w);
  assert.equal(path, "50,72 50,70");
  w.approach("sky");
  let frames = 0;
  while (w.goal && frames++ < 600) {
    update(line, w);
    const [start, ...legs] = path.split(" ");
    const [u, v] = start.split(",").map(Number);
    assert.ok(
      radarScale * Math.hypot(u - 50 - 2 * w.pose.x, v - 50 - 2 * w.pose.z) <
        0.4,
    );
    assert.deepEqual(
      legs,
      w.waypoints.map((p) => [50 + p.x * 2, 50 + p.z * 2].join(",")),
    );
    w.step(1 / 60);
  }
  assert.ok(frames > 60 && frames < 600 && writes < frames / 5);
  w.approach("desk");
  update(line, w);
  w.cancelRoute();
  update(line, w);
  assert.equal(path, undefined);
});

test("jump follows the same arc at different display rates, lands once and cannot double jump", () => {
  for (const hz of [24, 30, 60, 90, 120, 144]) {
    const w = new Walker(spawn);
    assert.ok(w.jump());
    let elapsed = 0,
      contacts = 0;
    for (const target of [FLIGHT_TIME / 2, FLIGHT_TIME, FLIGHT_TIME + 0.2]) {
      while (target - elapsed > 1e-10) {
        const dt = Math.min(1 / hz, target - elapsed);
        w.step(dt);
        elapsed += dt;
        const t = Math.min(1, elapsed / FLIGHT_TIME);
        assert.ok(Math.abs(w.altitude - 4 * 1.08 * t * (1 - t)) < 1e-8);
        if (w.landed) contacts++;
      }
      if (target === FLIGHT_TIME / 2) {
        assert.ok(w.airborne);
        assert.equal(w.jump(), false);
        assert.equal(w.stride, 0);
      } else {
        assert.equal(w.airborne, false);
        assert.equal(w.altitude, 0);
      }
    }
    assert.equal(w.compression, 0);
    assert.equal(contacts, 1);
    assert.ok(w.jump());
    w.step(0.1);
    w.stop();
    assert.equal(w.airborne, false);
    assert.equal(w.altitude, 0);
    assert.equal(w.landed, false);
    assert.deepEqual(w.pose, spawn);
  }
});
test("flying carries velocity, obeys walls and preserves the guide route", () => {
  const w = new Walker(spawn);
  w.keys.add("w");
  w.step(0.1);
  w.keys.clear();
  w.jump();
  w.step(0.1);
  assert.ok(w.speed > 0 && w.speed < RUN * 0.25);
  w.dash();
  for (let i = 0; i < 50; i++) {
    w.step(1 / 60);
    valid(w.pose);
  }
  assert.equal(w.active, "core");
  assert.equal(w.airborne, false);
  w.stop();
  w.approach("sky");
  w.jump();
  assert.ok(w.goal);
  for (let i = 0, n = 60 * (w.remaining / RUN + 2); i < n && w.goal; i++) {
    w.step(1 / 60);
    valid(w.pose);
  }
  assert.equal(w.active, "sky");
  assert.equal(w.goal, null);
});
test("air dash streaks track boot height through the apex", () => {
  const scene = new Scene(),
    tick = dashEffects(scene),
    w = new Walker(spawn);
  w.jump();
  for (let i = 0; i < 3; i++) w.step(0.1);
  tick(w, 0.1, false);
  w.dash();
  w.step(0.05);
  tick(w, 0.05, false);
  const trail = scene.children[0];
  assert.ok(trail.visible);
  const g = trail.geometry;
  for (let i = 0; i < g.drawRange.count; i++)
    assert.ok(g.attributes.position.getY(g.index.getX(i)) > 1);
});

test("stationary modifiers and opposite directions can rest without losing the next tap or release", () => {
  for (const key of ["rmb", "touchSprint"]) {
    const w = new Walker(spawn);
    w.keys.add(key);
    assert.equal(w.locomotionActive, false);
    w.keys.add("arrowup", 1);
    w.keys.add("s", 2);
    assert.ok(w.locomotionActive);
    w.step(0);
    assert.ok(w.locomotionActive);
    w.step(1 / 120);
    assert.equal(w.locomotionActive, false);
    w.keys.delete("s", 4500);
    assert.ok(w.locomotionActive);
    w.step(1 / 120);
    assert.ok(w.pose.z < spawn.z);
    w.keys.delete("arrowup", 4510);
    assert.ok(w.locomotionActive);
    for (let i = 0; i < 80; i++) w.step(1 / 120);
    assert.equal(w.locomotionActive, false);
    w.keys.add("a", 5000);
    w.keys.delete("a", 5005);
    assert.ok(w.locomotionActive);
    w.step(1 / 120);
    assert.ok(w.pose.x < spawn.x);
  }
});

test("a stationary push rests at a facade but every change of axis or yaw releases it immediately", () => {
  for (const site of zones)
    for (const hz of [24, 60, 144, 240])
      for (const mode of ["stick", "keys", "turn", "dash"]) {
        const w = new Walker({ ...spawn, x: site.x, z: site.z + site.radius });
        w.keys.add("w");
        w.step(1 / hz);
        assert.equal(w.locomotionActive, false);
        if (mode === "turn") w.pose.yaw += 0.35;
        if (mode === "stick") w.stick.x = 0.3;
        if (mode === "keys") w.keys.add("d");
        if (mode === "dash") w.dash();
        assert.ok(w.locomotionActive);
        w.step(1 / hz);
        if (mode !== "dash") {
          assert.notEqual(w.pose.x, site.x);
          assert.ok(w.locomotionActive);
        }
      }
});

test("between-frame taps move once at any refresh rate and never stick after blur", () => {
  const travel = [];
  for (const hz of [20, 30, 60, 90, 144, 165]) {
    const w = new Walker(spawn);
    w.keys.add("d", 100);
    w.keys.delete("d", 105);
    w.step(0);
    assert.ok(w.keys.size);
    for (let i = 0; i < hz; i++) w.step(1 / hz);
    assert.equal(w.keys.size, 0);
    assert.ok(w.pose.x > 0.08 && w.pose.x < 0.14);
    travel.push(w.pose.x);
    w.keys.add("a", 300);
    w.keys.delete("a", 313);
    w.stop();
    const x = w.pose.x;
    w.step(0.05);
    assert.equal(w.pose.x, x);
  }
  assert.ok(Math.max(...travel) - Math.min(...travel) < 1e-6);
});

test("a sampled direction, modifier or cancelled trip adds no extra tap", () => {
  const w = new Walker(spawn);
  w.keys.add("a", 15);
  w.step(0.01);
  w.keys.delete("a", 26);
  assert.equal(w.keys.size, 0);
  w.keys.add("rmb", 30);
  w.keys.delete("rmb", 31);
  assert.equal(w.keys.size, 0);
  w.keys.add("arrowleft", 100);
  w.keys.delete("arrowleft", 130);
  w.walkTo({ x: 3, z: 10 });
  w.step(0.016);
  assert.ok(w.goal);
  assert.equal(w.keys.size, 0);
});
const {
  pickDestination,
  entranceYaw,
  toAtlas,
} = require("./.compiled/atlas.js");
const { RouteCamera } = require("./.compiled/boom.js");
test("pick a path or a building on a shifted, scaled chart", () => {
  for (const size of [352, 1160, 2680.5]) {
    const map = (v) => (toAtlas(v) / 1000) * size;
    for (const zone of zones) {
      assert.equal(pickDestination(map(zone.x), map(zone.z), size), zone);
      assert.equal(landing(zone).yaw, entranceYaw(zone));
    }
    for (const { site, radius, x, z } of require("./.compiled/archipelago")
      .bridges) {
      const far = {
        x: site.x + (radius - 0.6) * x,
        z: site.z + (radius - 0.6) * z,
      };
      assert.ok(
        Math.max(
          Math.abs(toAtlas(far.x) - 500),
          Math.abs(toAtlas(far.z) - 500),
        ) < 390,
      );
      const pin = pickDestination(map(far.x), map(far.z), size);
      assert.equal(pin.id, "pin");
      assert.ok(Math.hypot(pin.x - far.x, pin.z - far.z) < 1e-6);
      assert.equal(pickDestination(map(far.x + x), map(far.z + z), size), null);
    }
    const pad = landing(zones.find((zone) => zone.id === "plaza"));
    const pin = pickDestination(map(pad.x), map(pad.z), size);
    assert.equal(pin.id, "pin");
    valid(pin);
    const end = landing(pin);
    assert.ok(Math.hypot(end.x - pad.x, end.z - pad.z) < 1e-6);
    assert.ok(itinerary(spawn, pin).points.length > 2);
    assert.equal(pickDestination(map(0), map(21), size)?.id, "pin");
    assert.equal(pickDestination(map(0), map(edge + 0.01), size), null);
  }
  assert.equal(pickDestination(0, 0, 0), null);
  assert.equal(pickDestination(NaN, 0, 1), null);
});
const gap = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
test("walk, map and teleport converge on the same doors from both sides", () => {
  for (const target of zones)
    for (const start of [spawn, ...zones.map(landing)]) {
      const end = landing(target);
      const door = target.id === "core" ? 0 : Math.atan2(-target.x, -target.z);
      assert.ok(gap(door, end.yaw) < 1e-6);
      for (const hz of [24, 60, 144]) {
        const w = new Walker(start);
        const camera = new RouteCamera();
        camera.begin(w.approach(target.id));
        let yaw = start.yaw;
        for (let i = 0, n = hz * (w.remaining / RUN + 2.5); i < n; i++) {
          const next = camera.step(w, yaw, 1 / hz, false);
          assert.ok(
            Math.abs(next - yaw) < (Math.PI * 8) / hz,
            "no snap across pi",
          );
          w.pose.yaw = yaw = next;
          w.step(1 / hz);
        }
        const label = target.id + " at " + hz + "Hz";
        assert.equal(w.active, target.id, label);
        assert.ok(Math.hypot(w.pose.x - end.x, w.pose.z - end.z) < 0.2, label);
        assert.ok(gap(yaw, end.yaw) < 0.002, label);
        assert.ok(gap(w.pose.heading, end.heading) < 0.002, label);
      }
    }
});
test("manual input releases arrival steering, reduced motion preserves the view", () => {
  for (const action of [
    "mouse",
    "move",
    "dash",
    "stick",
    "cancel",
    "reduced",
  ]) {
    const w = new Walker(spawn),
      camera = new RouteCamera();
    camera.begin(w.approach("desk"));
    if (action === "mouse") camera.release();
    if (action === "move") w.keys.add("d");
    if (action === "dash") w.dash();
    if (action === "stick") w.stick.x = 1;
    if (action === "cancel") w.cancelRoute();
    for (let i = 0; i < 320; i++) {
      assert.equal(
        camera.step(w, 2.7, 1 / 60, action === "reduced"),
        2.7,
        action,
      );
      w.step(1 / 60);
      w.keys.clear();
      w.stick.x = 0;
    }
  }
});

test("touch hold sprints after one impulse and releases independently of mouse", () => {
  for (const hz of [24, 60, 120]) {
    const w = new Walker({ ...spawn, x: -5.5 });
    w.stick.x = 1;
    w.stick.z = 0.3;
    w.keys.add("touchSprint");
    assert.ok(w.dash());
    assert.equal(w.dashRemaining, 0);
    assert.equal(w.dashCharges, 1);
    for (let frame = 0; frame < hz * 0.75; frame++) {
      const left = w.dashRemaining;
      w.step(1 / hz);
      assert.ok(w.dashRemaining <= left);
    }
    assert.equal(w.dashRemaining, 0);
    assert.ok(Math.abs(w.speed - SPRINT) < 0.001);
    w.keys.add("rmb");
    w.keys.delete("touchSprint");
    assert.equal(w.sprinting, true);
    w.keys.delete("rmb");
    assert.equal(w.sprinting, false);
    w.keys.add("touchSprint");
    w.stop();
    assert.equal(w.sprinting, false);
    assert.equal(w.speed, 0);
  }
});

test("compressed camera clears the runner, including the middle of the turn", () => {
  const { boomHeight } = require("./.compiled/boom.js");
  for (const reach of [
    6.95 / 2.6,
    7.55 / 2.6,
    3.8,
    4.75,
    5.17,
    6.95,
    7.55,
    10.2,
  ]) {
    for (const pitch of [-0.13, 0, 0.074, 0.39, 0.82, 1.18]) {
      const natural = Math.sin(pitch) * Math.min(7.2, reach);
      const radius = Math.min(reach, 6.45);
      let previous = Infinity;
      for (let i = 0; i <= 240; i++) {
        const distance = (reach * i) / 240,
          height = boomHeight(distance, reach, natural);
        assert.ok(height <= previous + 1e-8);
        assert.ok(Math.hypot(distance, height) > radius * 0.68);
        if (distance >= radius) assert.equal(height, natural);
        previous = height;
      }
      assert.ok(
        Math.abs(boomHeight(radius - 0.001, reach, natural) - natural) <
          0.00001,
      );
    }
  }
});

test("a resting wall push frees reverse input on frame one without side drift", () => {
  for (const hz of [10, 30, 60, 144]) {
    const w = new Walker({ ...spawn, z: zones[0].radius });
    w.keys.add("w");
    for (let i = 0; i < 2 * hz; i++) w.step(1 / hz);
    assert.ok(Math.abs(w.velocity.z) < 1e-6);
    assert.ok(Math.abs(w.pose.x) < 1e-6);
    const z = w.pose.z;
    w.keys.delete("w");
    w.keys.add("s");
    w.step(1 / hz);
    assert.ok(w.pose.z > z);
    valid(w.pose);
    w.stop();
    w.pose.z = z;
    w.pose.yaw = 0.018;
    w.keys.add("w");
    for (let i = 0; i < hz / 2; i++) {
      w.step(1 / hz);
      valid(w.pose);
    }
    assert.ok(Math.abs(w.pose.x) > 0.5);
  }
});
test("airborne wall assistance never accelerates a gentler turn more than a wider turn", () => {
  for (const rate of [10, 30, 60, 120, 144, 240]) {
    for (const sign of [-1, 1]) {
      let previous = 0;
      for (const angle of [1, 5, 10, 15, 20]) {
        const w = new Walker({
          ...spawn,
          z: 5.2,
          yaw: (sign * angle * Math.PI) / 180,
        });
        w.keys.add("w");
        w.jump();
        for (let i = 0; i < rate / 2; i++) w.step(1 / rate);
        valid(w.pose);
        assert.ok(-sign * w.pose.x >= previous, [rate, angle, w.pose.x]);
        previous = -sign * w.pose.x;
        w.keys.clear();
        for (let i = 0; i < rate; i++) w.step(1 / rate);
        assert.equal(w.speed, 0);
      }
    }
  }
});
test("releasing direction mid jump brakes within half a metre", () => {
  const w = new Walker(spawn);
  w.keys.add("d");
  w.step(0.1);
  w.step(0.1);
  const x = w.pose.x;
  w.jump();
  w.keys.clear();
  for (let i = 0; i < 10; i++) w.step(0.1);
  assert.ok(w.pose.x > x && w.pose.x - x < 0.5);
  assert.ok(w.speed < 0.001);
});
test("held touches and overlapping controls cannot issue a floor tap", () => {
  const { OrbitGesture: Gesture } = require("./.compiled/lens.js");
  let taps = 0;
  const g = new Gesture(
    () => {},
    () => {},
    () => taps++,
  );
  g.begin(1, 30, 30, 100);
  g.end(1, 30, 30, 1200);
  g.begin(2, 30, 30, 1300);
  g.suppressTap();
  g.end(2, 30, 30, 1350);
  assert.equal(taps, 0);
  g.begin(3, 30, 30, 1400);
  g.end(3, 30, 30, 1490);
  assert.equal(taps, 1);
});

test("turn away immediately from every building at varied frame rates", () => {
  for (const zone of zones)
    for (const hz of [10, 24, 30, 60, 144]) {
      for (let i = 0; i < 40; i++) {
        const yaw = (i * Math.PI) / 20,
          dx = Math.sin(yaw),
          dz = Math.cos(yaw);
        const w = new Walker({
          x: zone.x + dx * (zone.radius + 0.6),
          z: zone.z + dz * (zone.radius + 0.6),
          yaw,
          heading: yaw + Math.PI,
        });
        w.keys.add("w");
        if (i % 2) w.dash();
        for (let j = 0; j < hz * 0.55; j++) {
          w.step(1 / hz);
          valid(w.pose);
        }
        const x = w.pose.x,
          z = w.pose.z;
        assert.ok(
          Math.abs(Math.hypot(x - zone.x, z - zone.z) - zone.radius) < 1e-6,
        );
        w.keys.delete("w");
        w.keys.add("s");
        if (i % 3 === 0) w.jump();
        w.step(1 / hz);
        assert.ok(dx * (w.pose.x - x) + dz * (w.pose.z - z) > 0);
        valid(w.pose);
      }
    }
});

const { pickWalk, stickAxis } = require("./.compiled/touch.js");
test("floor pick stops at visible facades, ignores sky and stays on the near side", () => {
  for (const zone of zones) {
    const angle = Math.atan2(-zone.x, -zone.z);
    const dx = Math.sin(angle),
      dz = Math.cos(angle);
    const from = {
      x: zone.x + dx * (zone.radius + 3),
      z: zone.z + dz * (zone.radius + 3),
    };
    const point = pickWalk(
      { ...from, y: 2 },
      { x: -dx, y: -0.16, z: -dz },
      from,
    );
    assert.equal(point.site, zone.id);
    assert.ok(Math.hypot(point.x - from.x, point.z - from.z) < 2);
    valid(point);
    assert.equal(
      pickWalk({ ...from, y: 2 }, { x: -dx, y: -0.16, z: -dz }, point),
      null,
    );
  }
  assert.equal(
    pickWalk({ ...spawn, y: 2 }, { x: 0, y: 1, z: 0.2 }, spawn),
    null,
  );
  assert.equal(
    pickWalk({ ...spawn, y: 2 }, { x: 0, y: -0.001, z: 1 }, spawn),
    null,
  );
  assert.deepEqual(pickWalk({ ...spawn, y: 2 }, { x: 1, y: -1, z: 1 }, spawn), {
    id: "pin",
    x: 2,
    z: 13,
  });
  assert.equal(
    pickWalk({ x: 0, y: 13, z: 0 }, { x: 0, y: -1, z: 0 }, spawn).site,
    "core",
  );
});
test("thumb dead zone suppresses resting drift without reducing full tilt", () => {
  const stick = { x: 0, z: 0 };
  for (let i = 0; i < 360; i++) {
    const x = Math.sin(i),
      z = Math.cos(i);
    for (const [r, speed] of [
      [4.99, 0],
      [5.26, 0.01],
      [18, 0.5],
      [31, 1],
      [40, 1],
    ]) {
      stickAxis(x * r, z * r, stick);
      assert.ok(
        Math.abs(x * speed - stick.x) < 1e-8 &&
          Math.abs(z * speed - stick.z) < 1e-8,
      );
    }
  }
});
test("releasing controls in a dialog does not resume a dash on close", () => {
  const w = new Walker(spawn);
  w.keys.add("w");
  w.keys.add("rmb");
  w.dash();
  w.step(0.05);
  w.suspendControls();
  assert.ok(w.cooldown > 0 && !w.dashing && !w.sprinting);
  const pose = { ...w.pose };
  for (let i = 0; i < 60; i++) w.step(1 / 60);
  assert.deepEqual(w.pose, pose);
  w.approach("desk");
  w.step(0.05);
  const goal = w.goal;
  w.suspendControls();
  assert.equal(w.goal, goal);
});
test("extending the view across the well toward the chess terrace never reverses zoom", () => {
  // The table enters the soft clearance range before a ray is long
  // enough to hit it. Test both sides of the old 10.1 m discontinuity.
  for (const p of [
    { x: 0, z: 5.9 },
    ...zones.map((s) => ({ x: s.x, z: s.z + s.radius })),
  ]) {
    for (let i = 0; i < 360; i++) {
      const a = (i * Math.PI) / 180,
        ux = Math.sin(a),
        uz = Math.cos(a);
      let last = 0;
      for (let k = 1; k <= 110; k++) {
        const d = boomLimit(p, ux, uz, k / 10);
        assert.ok(d >= last - 1e-8 && d <= last + 0.100001);
        last = d;
      }
    }
  }
});

test("the rear camera clears the soles as the runner crosses a ridge", () => {
  const T = require("three");
  const { frameBoom } = require("./.compiled/boom");
  const { walkReach, walkFocus } = require("./.compiled/lens");
  const { terrainHeight } = require("./.compiled/terrain");
  const { deckY } = require("./.compiled/deck-bounds");
  const target = new T.Vector3(), ray = new T.Vector3();
  for (const [aspect, zoom] of [[16 / 9, 1], [16 / 9, 2.6], [390 / 844, 0.74]]) {
    const cam = new T.PerspectiveCamera(53, aspect, 0.05, 180);
    const reach = walkReach(aspect, zoom);
    // W down the back of the mill, past the tree at the foot of the slope.
    // The previous arm cleared the head but cut off both feet on stopping.
    for (const pitch of [0.147, -0.26]) {
      for (let i = 0; i <= 60; i++) {
        const yaw = 2.114, ux = Math.sin(yaw), uz = Math.cos(yaw);
        const x = 26.42795 + (60 - i) * 0.1 * ux;
        const z = 52.386 + (60 - i) * 0.1 * uz;
        const ground = terrainHeight(x, z);
        target.set(x, ground + walkFocus(reach), z);
        const arm = boomLimit(target, ux, uz, reach * Math.cos(pitch));
        frameBoom(cam, target, ux, uz, arm, reach, pitch);
        assert.ok(Math.abs(cam.position.x - x - ux * arm) < 1e-8);
        assert.ok(Math.abs(cam.position.z - z - uz * arm) < 1e-8);
        // Independent samples between the probes used by the camera.
        for (let j = 5; j <= 64; j++) {
          ray.set(x, ground + deckY, z).lerp(cam.position, j / 64);
          const gap = ray.y - deckY - terrainHeight(ray.x, ray.z);
          assert.ok(gap > 0, "terrain covered the heel by " + -gap);
        }
      }
    }
  }
});

test("looking up across the well tangent never drops the manual tilt", () => {
  const { frameBoom } = require("./.compiled/boom");
  const T = require("three");
  const cam = new T.PerspectiveCamera(53, 16 / 9, 0.1, 200);
  const pivot = new T.Vector3(0, 1.66, 5.2), q = new T.Quaternion();
  const pitch = -0.26, reach = 6.95;
  for (const side of [-1, 1]) {
    for (let i = -120; i <= 120; i++) {
      const yaw = side * (90 + i / 10) * Math.PI / 180;
      const ux = Math.sin(yaw), uz = Math.cos(yaw);
      const arm = boomLimit(pivot, ux, uz, reach * Math.cos(pitch));
      frameBoom(cam, pivot, ux, uz, arm, reach, pitch);
      if (i > -120) assert.ok(q.angleTo(cam.quaternion) < 0.012);
      q.copy(cam.quaternion);
    }
  }
});

test("a turn at the well stays smooth at the widest phone zoom and keeps the boots in view", () => {
  const { frameBoom } = require("./.compiled/boom");
  const T = require("three");
  const cam = new T.PerspectiveCamera(53, 390 / 844, 0.1, 200);
  const reach = 7.55 / 0.74;
  const pivot = new T.Vector3(0, 1.66, 5.2),
    q = new T.Quaternion(),
    foot = new T.Vector3();
  for (const pitch of [-0.13, 0.147, 0.55, 1.18]) {
    for (let i = 0; i <= 360; i++) {
      const a = (i * Math.PI) / 180,
        ux = Math.sin(a),
        uz = Math.cos(a);
      const arm = boomLimit(pivot, ux, uz, reach * Math.cos(pitch));
      frameBoom(cam, pivot, ux, uz, arm, reach, pitch);
      cam.updateMatrixWorld();
      if (i) assert.ok(q.angleTo(cam.quaternion) < 0.14);
      q.copy(cam.quaternion);
      assert.ok(Math.abs(foot.set(0, -0.078, 5.2).project(cam).y) < 0.85);
    }
  }
});

test("one-degree pans while touching a wall never cut through it or snap the boom", () => {
  for (const zone of zones) {
    const angle = Math.atan2(-zone.x, -zone.z);
    const x = zone.x + Math.sin(angle) * zone.radius,
      z = zone.z + Math.cos(angle) * zone.radius;
    let last;
    for (let i = 0; i <= 360; i++) {
      const ux = Math.sin((i * Math.PI) / 180),
        uz = Math.cos((i * Math.PI) / 180);
      const arm = boomLimit({ x, z }, ux, uz, 6.95);
      if (i) assert.ok(Math.abs(arm - last) < 0.53);
      last = arm;
      for (const other of zones) {
        const dx = other.x - x,
          dz = other.z - z;
        const t = Math.max(0, Math.min(arm, dx * ux + dz * uz));
        assert.ok(
          Math.hypot(dx - ux * t, dz - uz * t) >= other.radius - 0.120001,
        );
      }
    }
  }
});

test("explicit stop is immediate and normal braking becomes exactly stationary", () => {
  for (const hz of [10, 24, 30, 60, 90, 144, 165]) {
    const w = new Walker(spawn);
    w.approach("desk");
    for (let i = 0; i < hz / 4; i++) w.step(1 / hz);
    assert.ok(w.speed > 2);
    const start = { ...w.pose };
    w.cancelRoute();
    for (let i = 0; i < hz; i++) w.step(1 / hz);
    assert.deepEqual(w.pose, start);
    assert.equal(w.speed, 0);
    w.keys.add("s");
    w.keys.add("rmb");
    for (let i = 0; i < hz / 4; i++) w.step(1 / hz);
    w.keys.clear();
    const z = w.pose.z;
    for (let i = 0; i < hz / 4; i++) w.step(1 / hz);
    assert.ok(w.pose.z - z < 0.19);
    assert.equal(w.velocity.x, 0);
    assert.equal(w.velocity.z, 0);
    const stopped = { ...w.pose };
    for (let i = 0; i < hz; i++) w.step(1 / hz);
    assert.deepEqual(w.pose, stopped);
    assert.equal(w.speed, 0);
  }
});

test("a blocked dash yields on contact before the first reverse step, even in mid-air", () => {
  for (const hz of [10, 24, 30, 60, 120, 165, 240]) {
    for (const wall of zones) {
      for (const tilt of [-0.42, 0, 0.42]) {
        const w = new Walker({
          ...spawn,
          x: wall.x,
          z: wall.z + wall.radius,
          yaw: tilt,
        });
        if (tilt < 0) w.jump();
        w.keys.add("w");
        assert.ok(w.dash());
        w.step(1 / hz);
        valid(w.pose);
        assert.equal(w.dashing, false);
        assert.ok(w.cooldown > 0.54);
        assert.equal(w.dashCharges, 1);
        const d = Math.hypot(w.pose.x - wall.x, w.pose.z - wall.z);
        w.keys.clear();
        w.keys.add("s");
        w.step(1 / hz);
        assert.ok(Math.hypot(w.pose.x - wall.x, w.pose.z - wall.z) > d, [
          wall.id,
          hz,
          tilt,
        ]);
        valid(w.pose);
      }
    }
    const rim = require("./.compiled/deck-bounds").centralReach;
    const ring = new Walker({ ...spawn, z: rim, yaw: Math.PI });
    ring.dash();
    ring.step(1 / hz);
    assert.equal(ring.dashing, false);
    ring.stick.z = 1;
    ring.step(1 / hz);
    assert.ok(ring.pose.z < rim);
    valid(ring.pose);
  }
});

test("wall steering ignores subpixel jitter without losing a deliberate sideways input", () => {
  for (const hz of [10, 30, 60, 144, 240]) {
    for (const wall of zones) {
      for (const sign of [-1, 1]) {
        const w = new Walker({
          ...spawn,
          x: wall.x,
          z: wall.z + wall.radius,
          yaw: sign * 0.007,
        });
        w.keys.add("w");
        for (let i = 0; i < 2 * hz; i++) w.step(1 / hz);
        assert.ok(Math.abs(w.pose.x - wall.x) < 1e-6);
        assert.ok(w.speed < 1e-6);
        w.pose.yaw = sign * 0.018;
        for (let i = 0; i < hz / 2; i++) w.step(1 / hz);
        valid(w.pose);
        assert.ok((wall.x - w.pose.x) * sign > 0.5);
      }
    }
  }
});

test("release from full run or sprint has the same short braking distance on slow, fast and uneven frames", () => {
  for (const speed of [RUN, SPRINT]) {
    for (const times of [
      [0.1],
      [1 / 60],
      [1 / 165],
      [0.009, 0.054, 0.003, 0.098],
    ]) {
      const w = new Walker(spawn);
      w.velocity.x = speed;
      for (let i = 0; i < 200; i++) w.step(times[i % times.length]);
      assert.equal(w.speed, 0);
      assert.ok(Math.abs(w.pose.x - Math.log1p((6 * speed) / 32) / 6) < 1e-9);
      assert.ok(w.pose.x < (speed === RUN ? 0.15 : 0.19));
    }
  }
});

test("drive hints distinguish physically held directions from buffered taps and auto travel", () => {
  const w = new Walker(spawn);
  w.keys.add("w", 100);
  w.keys.add("arrowup", 108);
  w.keys.add("arrowright", 110);
  w.keys.add("rmb", 112);
  assert.equal(w.keys.directions, "wd");
  w.keys.delete("w", 113);
  assert.equal(w.keys.directions, "wd");
  w.keys.delete("arrowup", 115);
  w.keys.delete("arrowright", 117);
  assert.equal(w.keys.directions, "");
  assert.ok(w.keys.has("w"));
  w.suspendControls();
  w.approach("sky");
  assert.equal(w.keys.directions, "");
});

test("dragging a projected label, a pinch, a cancelled contact or a long hold cannot schedule a walk", () => {
  const { OrbitGesture } = require("./.compiled/lens.js");
  const calls = [];
  const label = () => calls.push("label");
  const g = new OrbitGesture(
    () => calls.push("turn"),
    () => calls.push("zoom"),
    () => calls.push("floor"),
  );
  g.begin(1, 10, 20, 100, label);
  g.move(1, 16, 20);
  g.end(1, 10, 20, 160);
  g.begin(2, 10, 20, 170, label);
  g.end(2, 10, 20, 500);
  g.begin(3, 10, 20, 510, label);
  g.begin(4, 40, 20, 520);
  g.move(4, 70, 20);
  g.end(4, 70, 20, 530);
  g.end(3, 10, 20, 540);
  g.begin(5, 10, 20, 550, label);
  g.cancel(5);
  g.end(5, 10, 20, 560);
  assert.deepEqual(calls, ["turn", "zoom"]);
  g.begin(6, 10, 20, 600, label);
  g.end(6, 10, 20, 800);
  g.begin(7, 10, 20, 840);
  g.end(7, 10, 20, 900);
  assert.deepEqual(calls, ["turn", "zoom", "label", "floor"]);
});

test("walking compass follows the current leg, relative to camera yaw even after several turns", () => {
  const { routeBearing } = require("./.compiled/wayfinding.js");
  for (const [x, z, bearing] of [
    [0, -1, 0],
    [1, 0, 90],
    [0, 1, 180],
    [-1, 0, 270],
    [-1, -1, 315],
  ]) {
    const next = { x: spawn.x + x, z: spawn.z + z };
    for (let turns = -8; turns <= 8; turns++) {
      const pose = { ...spawn, yaw: (turns * Math.PI) / 2 };
      assert.equal(
        routeBearing(pose, next),
        (bearing + 90 * turns + 720) % 360,
      );
    }
  }
});

test("a shallow dash sweeps the entire chord and yields to reverse regardless of frame rate", () => {
  for (const wall of zones)
    for (const hz of [10, 30, 60, 90, 120, 144, 165, 240, 360])
      for (const sign of [-1, 1])
        for (const angle of [88, 89, 89.9, 90, 90.1]) {
          const w = new Walker({
            ...spawn,
            x: wall.x,
            z: wall.z + wall.radius,
            yaw: (sign * angle * Math.PI) / 180,
          });
          w.keys.add("w");
          w.keys.add("rmb");
          w.dash();
          w.step(1 / hz);
          valid(w.pose);
          assert.equal(
            w.dashing,
            angle >= 90,
            [wall.id, hz, sign, angle].join(" / "),
          );
          if (angle >= 90) continue;
          const x = w.pose.x;
          w.keys.clear();
          w.keys.add("s");
          for (let i = 0; i < Math.ceil(0.15 * hz); i++) w.step(1 / hz);
          valid(w.pose);
          assert.ok(
            (w.pose.x - x) * sign > 0.25,
            [wall.id, hz, sign, angle, w.pose.x - x].join(" / "),
          );
        }
});
test("a dash crossing a short chord from outside hits the facade but a near miss continues", () => {
  const wall = zones.find((z) => z.id === "sky");
  for (const delta of [-0.0004, 0, 0.0004]) {
    const w = new Walker({
      ...spawn,
      x: wall.x - 0.103,
      z: wall.z + wall.radius + delta,
      yaw: -Math.PI / 2,
    });
    w.dash();
    w.step(1 / 120);
    valid(w.pose);
    assert.equal(w.dashing, delta >= 0);
    if (delta < 0) assert.ok(w.pose.z > wall.z + wall.radius);
  }
});

test("two quick dashes preserve both impulses and sample each direction on press", () => {
  for (const hz of [20, 30, 60, 144]) {
    const w = new Walker({ ...spawn });
    w.keys.add("d");
    assert.equal(w.dash(), true);
    assert.equal(w.dashRemaining, 0);
    w.keys.clear();
    w.keys.add("s");
    assert.equal(w.dash(), true);
    w.keys.clear();
    assert.equal(w.dash(), false);
    assert.equal(w.dashCharges, 0);
    for (let i = 0; i < hz; i++) {
      if (i === Math.floor(0.48 * hz)) {
        assert.equal(w.bursts, 2);
        assert.equal(w.dash(), false);
        assert.ok(Math.abs(w.pose.x - 3.96) < 0.001);
        assert.ok(Math.abs(w.pose.z - spawn.z - 3.96) < 0.21);
      }
      w.step(1 / hz);
    }
    assert.equal(w.dashCharges, 2);
    assert.equal(w.dashRemaining, 0);
  }
});

test("suspending controls discards buffered actions and stops drift", () => {
  const w = new Walker({ ...spawn });
  w.dash();
  w.dash();
  assert.equal(w.danceStep(), false);
  w.step(0.08);
  w.suspendControls();
  const at = { ...w.pose };
  for (let i = 0; i < 60; i++) w.step(1 / 60);
  assert.deepEqual(w.pose, at);
  assert.equal(w.bursts, 1);
  assert.equal(w.dance.busy, false);
  assert.equal(w.dashCharges, 2);
});

test("one press per figure preserves the complete solo at different refresh rates and wraps after the bow", () => {
  for (const hz of [20, 30, 60, 144]) {
    const w = new Walker({ ...spawn }),
      d = w.dance;
    for (let j = 0; j < 6; j++) assert.ok(w.danceStep());
    assert.equal(w.danceStep(), false);
    const figures = [];
    for (let i = 0; i < 11 * hz; i++) {
      if (d.move && figures.at(-1) !== d.move) figures.push(d.move);
      w.step(1 / hz);
      if ((i + 1) / hz < 8.4499)
        assert.ok(Math.abs(d.time - (i + 1) / hz) < 1e-7);
      assert.deepEqual(w.pose, spawn);
      assert.ok(!w.goal);
    }
    assert.deepEqual(figures, [1, 2, 3, 4, 5, 1]);
    assert.equal(d.busy, false);
  }
});

test("a follow-up during braking, a hold or a release keeps the pose and its velocity", () => {
  const dt = 1 / 10000;
  for (const gap of [-0.09, 0.12, 0.41, 0.66]) {
    const d = new Walker({ ...spawn }).dance;
    d.press();
    d.advance(1.36 + gap - dt);
    const t0 = d.time,
      w0 = d.weight;
    d.advance(dt);
    const time = d.time,
      weight = d.weight;
    assert.ok(d.press());
    assert.equal(d.time, time);
    assert.equal(d.weight, weight);
    d.advance(dt);
    assert.ok(Math.abs(d.time - 2 * time + t0) / dt < 0.01);
    assert.ok(Math.abs(d.weight - 2 * weight + w0) / dt < 0.01);
    if (gap < 0) {
      // A queued click must not skip ahead to recover the original speed.
      d.advance(-gap - 2 * dt);
      assert.ok(Math.abs(d.time - 1.36) < dt * 0.01);
      d.advance(2 * dt);
      assert.equal(d.move, 2);
      assert.ok(Math.abs(d.time - 1.36) < dt * 0.01);
    }
  }
});

test("separate presses remember the next figure, including a late press during release", () => {
  const w = new Walker({ ...spawn }),
    d = w.dance;
  for (let n = 0; n < 8; n++) {
    assert.ok(w.danceStep());
    assert.equal(d.move, (n % 5) + 1);
    if (d.move !== 1) assert.equal(d.weight, 0);
    d.advance(4);
    assert.ok(!d.busy);
  }
  w.stop();
  w.danceStep();
  d.advance(1.8);
  const strength = d.weight;
  assert.ok(strength > 0 && strength < 1);
  w.danceStep();
  assert.equal(d.move, 2);
  assert.equal(d.weight, strength);
  assert.equal(d.time, 1.36);
  d.advance(0.2);
  assert.ok(d.weight > strength);
});

test("dash, jump, walking and overlays drop queued figures without delaying input", () => {
  for (const stop of ["dash", "jump", "walk", "stick", "overlay"]) {
    const w = new Walker({ ...spawn });
    for (let i = 0; i < 5; i++) w.danceStep();
    w.dance.advance(3.1);
    assert.equal(w.dance.move, 3);
    if (stop === "dash") w.dash();
    if (stop === "jump") w.jump();
    if (stop === "walk") w.keys.add("d");
    if (stop === "stick") w.stick.x = 1;
    if (stop === "overlay") w.suspendControls();
    w.step(1 / 60);
    assert.ok(!w.dance.busy);
    if (stop !== "overlay") assert.equal(w.danceStep(), false);
    if (stop === "walk" || stop === "stick" || stop === "dash")
      assert.ok(w.speed > 0);
    if (stop === "jump") assert.ok(w.airborne);
    w.stop();
    assert.ok(w.danceStep());
    assert.equal(w.dance.move, 1);
    w.dance.advance(3);
    assert.ok(!w.dance.busy);
  }
});

test("overhead walking and photo cameras clear hanging flowers without changing heading or moving the player", () => {
  const { boomHeight, clearEaves } = require("./.compiled/boom.js");
  const { Viewfinder } = require("./.compiled/viewfinder.js");
  const T = require("three");
  for (const id of ["plaza", "desk"]) {
    const z = zones.find((site) => site.id === id);
    for (const aspect of [390 / 844, 1360 / 820]) {
      const reach = aspect < 1 ? 7.55 : 6.95;
      const target = new T.Vector3(z.x, 1.66, z.z - z.radius),
        original = target.clone();
      for (const yaw of [0, 0.42, -0.67, 1.2, -1.2]) {
        const pitch = 0.147,
          ux = Math.sin(yaw),
          uz = Math.cos(yaw);
        const arm = boomLimit(target, ux, uz, reach * Math.cos(pitch));
        const rise = boomHeight(
          arm,
          reach,
          Math.sin(pitch) * Math.min(7.2, reach),
        );
        const cam = new T.PerspectiveCamera(53, aspect, 0.1, 200);
        cam.position.set(ux * arm, rise, uz * arm).add(target);
        cam.lookAt(target);
        const rotation = cam.quaternion.clone();
        clearEaves(cam.position, target, rise, aspect);
        cam.updateMatrixWorld();
        assert.deepEqual(target, original);
        assert.ok(cam.quaternion.equals(rotation));
        const head = target.clone().project(cam);
        assert.ok(Math.abs(head.y) < 0.45 && Math.abs(head.x) < 0.69);
        const atEave = target
          .clone()
          .lerp(cam.position, (3.6 - target.y) / rise);
        assert.ok(Math.hypot(atEave.x - z.x, atEave.z - z.z) > 3.94);
        const photo = new Viewfinder(cam, target, reach, pitch, undefined, yaw);
        const copy = photo.place(aspect);
        assert.ok(copy.position.distanceTo(cam.position) < 1e-6);
        assert.ok(copy.quaternion.angleTo(rotation) < 1e-6);
      }
    }
  }
  const open = { x: 0, z: 17 };
  clearEaves(open, spawn, 5, 1);
  assert.deepEqual(open, { x: 0, z: 17 });
});
