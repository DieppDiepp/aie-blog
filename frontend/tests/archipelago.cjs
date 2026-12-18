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
const { deckRadius } = lib("deck-bounds");
const stops = [
  spawn,
  ...zones.map(landing),
  chessSeat,
  grove,
  ...hosts.map(meeting),
];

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
  assert.ok(cold > 0 && cold < 1000, "coastline tests " + cold);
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

test("each bridge leads straight through its inlay toward the door, without a final detour", () => {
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
    for (let i = 0; i < 90; i++) walker.step(1 / 60);
    assert.equal(walker.active, site.id);
    const local = room.local(walker.pose);
    assert.ok(Math.abs(local.x) < 1e-6);
    assert.ok(Math.abs(local.z - site.radius) < 1e-6);
  }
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
  assert.ok(!gap(5.2, 0) && !gap(24, 0));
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
    45;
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
      for (let i = 0; w.goal && i < 260; i++) {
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

test("coastal bevels keep simple contours and stay clear of the peripheral garden", () => {
  function sign(a, b, c) {
    return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  }
  for (const contour of [shore, coastline(0), coastline(-0.38)]) {
    const n = contour.length;
    for (let i = 0; i < n; i++) {
      const a = contour[i],
        b = contour[(i + 1) % n];
      assert.ok(Math.hypot(a.x, a.z) < 22.94);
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
