const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { prepareScenery, localSheet } = require("./.compiled/scenery");
const { sizes, sheets } = require("./.compiled/paint-sheets");

test("the sheet painters share walkway dimensions without pulling the fragment shader into the worker", () => {
  const painter = require.cache[require.resolve("./.compiled/paint-sheets")];
  const seen = new Set();
  function visit(mod) {
    if (seen.has(mod)) return;
    seen.add(mod);
    for (const value of Object.values(mod.exports)) {
      if (typeof value === "string")
        assert.doesNotMatch(value, /\b(?:vec[234]|float)\s+\w+\s*\(/, mod.filename);
    }
    for (const child of mod.children) visit(child);
  }
  visit(painter);
  assert.ok(seen.has(require.cache[require.resolve("./.compiled/island-paving")]));
});

test("scanline painters preserve the full stone, bark and reflection maps", () => {
  const { createHash } = require("node:crypto");
  const { stonePixels, stoneMean } = require("./.compiled/stone-paint");
  const { barkPixels } = require("./.compiled/bark-paint");
  const { plazaProbe } = require("./.compiled/gloaming");
  const hash = (data) => createHash("sha256").update(data).digest("hex");
  // Baseline from the direct, per-texel samplers, including wrapped edges.
  const stone = stonePixels();
  const sums = [0, 0, 0, 0];
  for (let i = 0; i < stone.length; i++) sums[i % 4] += stone[i];
  assert.deepEqual(
    stoneMean,
    sums.map((s) => Number(((s * 4) / stone.length / 255).toFixed(3))),
  );
  assert.equal(
    hash(stone),
    "667fb701211d416ac5d72ee1898f2452229c5dc845fce11842d930cd3e29216c",
  );
  // The forest still reads the original RGB channels. Check them
  // against the opaque reference, then verify the new coverage field
  // varies within the tile and crosses both seams smoothly.
  const bark = barkPixels(),
    opaque = bark.slice();
  let flecks = 0,
    dry = 0,
    seam = 0;
  for (let i = 3; i < bark.length; i += 4) {
    opaque[i] = 255;
    if (bark[i] > 189) flecks++;
    if (bark[i] < 56) dry++;
  }
  for (let i = 0; i < 256; i++) {
    const x = 4 * i + 3,
      y = 4 * 256 * i + 3;
    seam +=
      Math.abs(bark[x] - bark[x + 4 * 256 * 255]) +
      Math.abs(bark[y] - bark[y + 4 * 255]);
  }
  assert.ok(seam / 512 < 8 && flecks > 1000 && flecks < 2000 && dry > 5000);
  assert.equal(
    hash(opaque),
    "5cb6c46ee36c626e44d20d056827c77007a57a50484ef318f179bcd37c47beb9",
  );
  const probe = plazaProbe();
  const data = probe.image.data;
  const bytes = Buffer.alloc(data.byteLength);
  for (let i = 0; i < data.length; i++) bytes.writeUInt16LE(data[i], 2 * i);
  assert.equal(
    hash(bytes),
    "02dc8078214821d7503dd6a6156b7877c5cc2bbb6376688939c5fce0c96c9898",
  );
  probe.dispose();
});

// Exercise the drawing commands and bitmap hand-off with no window or GPU.
function install(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(global, name);
  Object.defineProperty(global, name, {
    configurable: true,
    writable: true,
    value,
  });
  t.after(() => {
    if (original) Object.defineProperty(global, name, original);
    else delete global[name];
  });
}
test("walking close-ups and aerial forest cards skip only empty pixels of the fern sheet", (t) => {
  // A quadratic path stays in the convex hull of its control points.
  // Reserve two additional pixels for antialiasing and stroke width.
  let margin = Infinity;
  function record(x, y) {
    margin = Math.min(margin, x, 512 - x, y, 512 - y);
  }
  install(
    t,
    "OffscreenCanvas",
    class {
      getContext() {
        return {
          beginPath() {},
          closePath() {},
          stroke() {},
          fill() {},
          moveTo: record,
          lineTo: record,
          quadraticCurveTo(x, y, u, v) {
            record(x, y);
            record(u, v);
          },
        };
      }
    },
  );
  const { paint } = require("./.compiled/paint-sheets");
  assert.deepEqual(sizes.fern, [512, 512]);
  paint("fern");
  assert.ok(Number.isFinite(margin));
  const { forestTree } = require("./.compiled/forest-art");
  for (const detail of [true, "aerial"]) {
    let checked = 0;
    for (const id of ["lab", "desk", "plaza", "sky"])
      for (const v of [0, 1, 2]) {
        const g = forestTree(id, v, detail);
        const twig = g.attributes.twig;
        for (let i = 0; i < twig.count; i++) {
          if (twig.getZ(i) !== 3) continue;
          for (const uv of [twig.getX(i), twig.getY(i)]) {
            const gap = (Math.min(uv, 255 - uv) * 512) / 255;
            assert.ok(gap >= 24 && gap + 2 < margin);
            checked++;
          }
        }
        g.dispose();
      }
    assert.ok(checked > 1000);
  }
});

test("the evergreen tile preserves its tapered crown and drooping tips through packed UV trimming", (t) => {
  // Bounds on all Bezier control points include the curves themselves.
  // Both the walking and shadow passes should have at least a two pixel
  // transparent border left after geometry is trimmed for overdraw.
  const points2d = [];
  let tufts = 0;
  install(
    t,
    "OffscreenCanvas",
    class {
      getContext() {
        return {
          beginPath() {},
          moveTo(x, y) {
            points2d.push([x, y]);
          },
          quadraticCurveTo(a, b, x, y) {
            points2d.push([a, b], [x, y]);
          },
          fill() {
            tufts++;
          },
        };
      }
    },
  );
  const { paint } = require("./.compiled/paint-sheets");
  assert.deepEqual(sizes.needles, [256, 256]);
  paint("needles");
  assert.ok(tufts > 500 && tufts <= 1200);
  const width = (points) => {
    const x = points.map(([u]) => u);
    return Math.max(...x) - Math.min(...x);
  };
  assert.ok(width(points2d.filter(([, y]) => y > 160)) > 200);
  assert.ok(width(points2d.filter(([, y]) => y < 55)) < 90);
  const margin = Math.min(...points2d.flat().map((x) => Math.min(x, 256 - x)));
  const { forestTree } = require("./.compiled/forest-art");
  for (const id of ["sky", "plaza"])
    for (const v of [0, 1, 2])
      for (const detail of [true, false, "aerial"]) {
        const g = forestTree(id, v, detail);
        const { twig, position } = g.attributes;
        let shoots = 0;
        for (let i = 0; i < twig.count; i++) {
          if (twig.getZ(i) < 6) continue;
          shoots++;
          assert.ok(position.getY(i) > 1.3, "floor ferns keep their own sheet");
          for (const uv of [twig.getX(i), twig.getY(i)]) {
            const gap = (Math.min(uv, 255 - uv) * 256) / 255;
            assert.ok(gap >= 12 && gap + 2 < margin);
          }
        }
        if (id === "plaza" && v < 2) assert.equal(shoots, 0);
        else if (detail) assert.ok(shoots > 200);
        else assert.equal(shoots, 40);
        g.dispose();
      }
});

class Paper {
  constructor(width = 1, height = 1) {
    this.width = width;
    this.height = height;
    this.commands = 0;
  }
  getContext(kind, options) {
    this.readback ??= options?.willReadFrequently;
    assert.equal(kind, "2d", "the texture must survive painter termination");
    const stroke = () => {
      this.commands++;
    };
    const gradient = () => ({ addColorStop: stroke });
    return new Proxy(
      {
        canvas: this,
        createRadialGradient: gradient,
        createLinearGradient: gradient,
        drawImage: (image) => {
          this.commands++;
          this.copied = image;
        },
      },
      { get: (o, k) => o[k] ?? stroke },
    );
  }
  transferToImageBitmap() {
    return {
      width: this.width,
      height: this.height,
      commands: this.commands,
      readback: this.readback,
      closed: false,
      close() {
        this.closed = true;
      },
    };
  }
}
function harness(t) {
  let stops = 0,
    wakes = 0;
  const worker = {
    terminate() {
      stops++;
    },
  };
  const job = prepareScenery(
    () => worker,
    () => wakes++,
  );
  const maps = sheets.map((key) => job.load(key));
  t.after(() => {
    job.dispose();
    job.stone.dispose();
    job.bark.dispose();
    maps.forEach((m) => m.dispose());
  });
  return {
    job,
    maps,
    worker,
    verify() {
      assert.equal(job.wait(), false);
      assert.equal(job.stone.image.data.length, 256 * 256 * 4);
      assert.equal(job.bark.image.data.length, 256 * 256 * 4);
      assert.equal(wakes, 1);
      assert.equal(stops, 1);
      assert.equal(worker.onmessage, null);
      maps.forEach((map, i) => {
        assert.equal(map.colorSpace, T.SRGBColorSpace);
        assert.equal(map.flipY, true);
        assert.equal(map.anisotropy, sheets[i] === "sky" ? 1 : 4);
        assert.deepEqual([map.image.width, map.image.height], sizes[sheets[i]]);
        assert.ok(map.version > 1);
      });
    },
  };
}
function paths(t) {
  install(
    t,
    "Path2D",
    class {
      moveTo() {}
      quadraticCurveTo() {}
      ellipse() {}
    },
  );
}
test("contact reaches beyond every flared root within the original gradient area", (t) => {
  paths(t);
  class RootBrush extends Paper {
    getContext(...args) {
      const c = super.getContext(...args);
      this.petalAlphas = [];
      c.ellipse = () => this.petalAlphas.push(c.globalAlpha ?? 1);
      return c;
    }
  }
  install(t, "OffscreenCanvas", RootBrush);
  const { woods } = require("./.compiled/woodland");
  const { paintDeck } = require("./.compiled/deck-paint");
  const paper = new Paper(...sizes.deck).getContext("2d");
  const radial = paper.createRadialGradient;
  const patches = new Map(), roots = new Map();
  paper.createRadialGradient = (x, z, inner, u, v, r) => {
    if (inner === 0 && x === u && z === v) patches.set([x, z].join(), r);
    return radial();
  };
  let key, angle;
  paper.translate = (x, z) => { key = [x, z].join(); };
  paper.rotate = (a) => { angle = a; };
  paper.drawImage = (stamp, x, z, w, h) => {
    assert.equal(paper.globalCompositeOperation, "source-atop");
    assert.ok(x === z && x === -w / 2 && w === h);
    assert.equal(stamp.readback, true);
    assert.ok(stamp.width === stamp.height && stamp.width <= 64);
    assert.ok(!roots.has(key));
    roots.set(key, { angle, r: w / 2, stamp });
  };
  paintDeck(paper);
  // The broad shade follows the sun. Every root relief must rotate
  // with its own tree, even after the high-detail mesh streams out.
  const brushes = new Set();
  for (const { trees } of woods) {
    const variants = new Map();
    for (const { x, z, scale, angle, variant } of trees) {
      const contact = roots.get([x, z].join());
      const dx = 1.05 * scale, dz = 0.66 * scale;
      const halo = patches.get([x + dx, z + dz].join());
      assert.equal(contact.angle, -angle);
      assert.ok(contact.r / scale > 1.14);
      assert.ok(Math.hypot(dx, dz) + contact.r <= halo);
      assert.ok(
        (halo ** 2 + contact.r ** 2) / scale ** 2 <= 3.45 ** 2 + 0.84 ** 2,
      );
      if (!variants.has(variant)) variants.set(variant, contact.stamp);
      assert.equal(contact.stamp, variants.get(variant));
      brushes.add(contact.stamp);
    }
  }
  assert.equal(roots.size, 312);
  assert.equal(brushes.size, 12);
  // Light flecks share the ten-centimetre ground texels. Opaque
  // blossoms here become oversized streaks at walking distance.
  for (const brush of brushes) {
    assert.ok(brush.petalAlphas.length > 0);
    assert.ok(brush.petalAlphas.every((a) => a > 0 && a < 0.5));
  }
});

test("interior washes skip the bank clip only when every brush stays inside", () => {
  const { paintIsland } = require("./.compiled/island-paving");
  const { bridges } = require("./.compiled/archipelago");
  for (const bridge of bridges) {
    const c = new Paper(...sizes.deck).getContext("2d");
    const stack = [];
    let clipped = false, washes = 0, ovals = 0, decals = 0;
    let u = 0, v = 0, beforePond = true;
    c.save = () => stack.push([clipped, u, v]);
    c.restore = () => { [clipped, u, v] = stack.pop(); };
    c.translate = (x, z) => {
      if (x === bridge.site.x && z === bridge.site.z) return;
      beforePond = false;
      u += x;
      v += z;
    };
    c.clip = () => { clipped = true; };
    // Check the full brush footprint, including the pond translation.
    // The painter reserves 25 cm of the outer bleed for filtering.
    const inside = (x, z, r) =>
      assert.ok(Math.hypot(x + u, z + v) + r <= bridge.radius + 0.25);
    c.createRadialGradient = (x, z, a, x2, z2, r) => {
      if (!clipped) {
        inside(x, z, a);
        inside(x2, z2, r);
        if (beforePond) washes++;
      }
      return { addColorStop() {} };
    };
    c.ellipse = (x, z, rx, ry) => {
      if (clipped) return;
      inside(x, z, Math.max(rx, ry));
      if (beforePond && rx >= 0.5) ovals++;
      if (!beforePond) decals++;
    };
    paintIsland(c, bridge);
    assert.ok(washes >= 64 && washes < 94);
    assert.equal(ovals, 4 * washes);
    assert.ok(decals > 900, "keep the interior stamps out of the rim clip");
    assert.equal(stack.length, 0);
    assert.equal(clipped, false);
  }
});

test("weathered trails keep both edges around the mapped route and join at the loop seam", () => {
  const { paintIsland } = require("./.compiled/island-paving");
  const { bridges } = require("./.compiled/archipelago");
  const { trailheads, trailRows } = require("./.compiled/terrain");
  for (const bridge of bridges) {
    const rows = trailRows(trailheads(bridge));
    assert.equal(rows.length, 4);
    const c = new Paper(...sizes.deck).getContext("2d");
    let paths;
    const layers = [];
    c.beginPath = () => { paths = []; };
    c.moveTo = (x, z) => paths.push([{ x, z }]);
    c.lineTo = (x, z) => paths.at(-1).push({ x, z });
    c.fill = () => {
      if (paths.length === rows.length && paths[0].length > 1) layers.push(paths);
    };
    paintIsland(c, bridge);
    assert.equal(layers.length, 3, "one fill per ground wash, including junctions");
    for (const [j, row] of rows.entries()) {
      const widths = [];
      for (const layer of layers) {
        const path = layer[j], n = row.length;
        assert.equal(path.length, 2 * n);
        if (!j) {
          assert.deepEqual(path[0], path[n - 1]);
          assert.deepEqual(path[n], path[2 * n - 1]);
        }
        for (const [i, p] of row.entries()) {
          const a = path[i], b = path[2 * n - 1 - i];
          // The centre must lie between both edges, including the forks.
          const left = Math.hypot(p.x - a.x, p.z - a.z);
          const right = Math.hypot(p.x - b.x, p.z - b.z);
          const width = Math.hypot(a.x - b.x, a.z - b.z);
          assert.ok(Math.abs(left + right - width) < 1e-6);
          assert.ok(Math.max(left, right) < 1.57, "outside the tree clearance");
          if (j && i === n - 1) continue; // Tapered end past the loop.
          assert.ok(Math.min(left, right) > 0.35);
          if (layer === layers.at(-1)) widths.push(width);
        }
      }
      assert.ok(Math.max(...widths) - Math.min(...widths) > 0.28);
    }
  }
});

test("deck painter keeps the seeded paving through the rim and skips paving the atlas corners", (t) => {
  paths(t);
  install(t, "OffscreenCanvas", Paper);
  const { deckRadius, gardenInner } = require("./.compiled/deck-bounds");
  const { paintDeck } = require("./.compiled/deck-paint");
  const { scatter } = require("./.compiled/scatter");
  const paper = new Paper(...sizes.deck).getContext("2d");
  const painted = new Map();
  paper.fillRect = (x, z, w, h) => {
    if (w === 1.445 && h === 1.44)
      painted.set(
        [Math.round(x / 1.5), Math.round(z / 1.5)].join(),
        paper.fillStyle,
      );
  };
  paintDeck(paper);
  // Reproduce the unsliced tile sequence and check even partially visible
  // slabs using the nearest point of each rectangle, including mip padding.
  const rand = scatter(11);
  const palette = ["#c3b8a8", "#b9b6ae", "#bdc1c2", "#c8c1b7", "#bcb8b4"];
  const n = Math.ceil(deckRadius / 1.5);
  let original = 0;
  for (let i = -n; i < n; i++)
    for (let j = -n; j < n; j++) {
      const r = Math.hypot(i * 1.5, j * 1.5);
      if (r > 34 && r < gardenInner - 2.5) continue;
      original++;
      const color = palette[Math.floor(rand() * palette.length)];
      rand();
      const nearest =
        Math.hypot(
          Math.min(Math.abs(i), Math.abs(i + 1)),
          Math.min(Math.abs(j), Math.abs(j + 1)),
        ) * 1.5;
      if (nearest <= deckRadius + 4)
        assert.equal(painted.get([i, j].join()), color);
    }
  assert.ok(painted.size < original * 0.7);
});

test("the light course meets both stage bands without crossing the inlaid floor", () => {
  const { brassBands, lightTrack, traceCourse, stageInlay } = require("./.compiled/stage-inlay");
  const { table } = require("./.compiled/chess-place");
  const { piano } = require("./.compiled/piano-place");
  const { onLand } = require("./.compiled/archipelago");
  const arcs = [];
  const c = new Paper(...sizes.deck).getContext("2d");
  c.arc = (x, y, r, a, b) => arcs.push([a, b]);
  traceCourse(c, lightTrack);
  assert.equal(arcs.length, 2);
  const sites = [
    [piano, brassBands.recital, 1.738],
    [table, brassBands.chess, Math.SQRT2 * 1.64],
  ];
  for (const [i, [site, band, clearance]] of sites.entries()) {
    assert.ok(band.radius - band.width / 2 > clearance);
    for (const angle of [arcs[0][i], arcs[1][1 - i]]) {
      const dx = Math.cos(angle) * lightTrack - site.x;
      const dz = Math.sin(angle) * lightTrack - site.z;
      assert.ok(Math.abs(Math.hypot(dx, dz) - band.radius) < 1e-7);
    }
    for (let j = 0; j < 256; j++) {
      const a = j * Math.PI / 128;
      const r = band.radius + band.width / 2;
      assert.ok(onLand(site.x + r * Math.cos(a), site.z + r * Math.sin(a)));
    }
  }
  const counts = new Map();
  c.fillRect = () => counts.set(c.fillStyle, (counts.get(c.fillStyle) || 0) + 1);
  stageInlay(c);
  assert.equal(counts.get("#fff1cc"), 7);
  assert.equal(counts.get("#0d1726"), 5);
  assert.equal(counts.get("#f5dcab"), 8);
});

test("petals, stage bands and drain stay outside the padded deck and shadow mask", (t) => {
  const { brassBands } = require("./.compiled/stage-inlay");
  const { paintCourt, plate, drifts } = require("./.compiled/court-paint");
  const context = new Paper(...sizes.deck).getContext("2d");
  const [w, h] = sizes.deck;
  const pad = 16;
  const stamps = [
    [plate.x, plate.y, plate.width, plate.height],
    [drifts.x, drifts.sparse, drifts.size, drifts.size],
    [drifts.x, drifts.dense, drifts.size, drifts.size],
    ...[brassBands.recital, brassBands.chess].map((band) => [
      plate.x, band.y, brassBands.width, brassBands.height,
    ]),
  ];
  for (const [i, [x, y, sx, sy]] of stamps.entries()) {
    for (const [u, v, su, sv] of stamps.slice(i + 1)) {
      assert.ok(
        Math.abs(x - u) >= (sx + su) / 2 + 2 * pad ||
        Math.abs(y - v) >= (sy + sv) / 2 + 2 * pad,
      );
    }
  }
  assert.deepEqual([w, h], [2048, 2048]);
  for (const [x, y, sx, sy] of stamps) {
    const near = (u, center, span) => Math.abs(u - center) - span / 2 - pad;
    const dx = near(x, w / 2, sx),
      dy = near(y, h / 2, sy);
    assert.ok(dx >= 0 && dy >= 0 && Math.hypot(dx, dy) > w / 2 + 48);
    assert.ok(x >= sx / 2 + pad && x <= w - sx / 2 - pad);
    assert.ok(y >= sy / 2 + pad && y <= h - sy / 2 - pad);
  }

  // Track real drawing bounds including the offset shadows. Each
  // quadratic lies within the convex hull of these three points.
  install(t, "Path2D", class {
    points = [];
    moveTo(x, y) { this.points.push([x, y]); }
    quadraticCurveTo(a, b, x, y) { this.points.push([a, b], [x, y]); }
  });
  const stack = [];
  let matrix = new T.Matrix4();
  context.save = () => stack.push(matrix.clone());
  context.restore = () => { matrix = stack.pop(); };
  context.translate = (x, y) =>
    matrix.multiply(new T.Matrix4().makeTranslation(x, y, 0));
  context.rotate = (a) => matrix.multiply(new T.Matrix4().makeRotationZ(a));
  context.scale = (x, y) =>
    matrix.multiply(new T.Matrix4().makeScale(x, y, 1));
  const leaves = [0, 0];
  let mask = 0;
  context.fill = (path) => {
    if (!path) return;
    const center = new T.Vector3().applyMatrix4(matrix);
    const index = center.y < h / 2 ? 0 : 1;
    const [x, y, width] = stamps[index + 1];
    for (const [u, v] of path.points) {
      const p = new T.Vector3(u, v, 0).applyMatrix4(matrix);
      assert.ok(Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) < width / 2 - 3);
    }
    leaves[index]++;
  };
  context.fillRect = (x, y, sx, sy) => {
    if (context.globalCompositeOperation !== "destination-out") return;
    if (x <= plate.x && x + sx >= plate.x && y <= plate.y && y + sy >= plate.y)
      mask++;
  };
  paintCourt(context);
  assert.ok(mask > 0 && leaves[0] >= 6 && leaves[1] > 3 * leaves[0]);
  assert.equal(stack.length, 0);
  assert.ok(matrix.equals(new T.Matrix4()));
});

test("all 96 curved slabs meet the drains and the shader's wrapped tile grid", () => {
  const { apron, courses, depth, innerDrain, outerDrain } =
    require("./.compiled/court-paint");
  const { bridges } = require("./.compiled/archipelago");
  const { landing } = require("./.compiled/atlas");
  const { zones } = require("./.compiled/zones");
  const pad = landing(zones.find((zone) => zone.id === "core"));
  assert.ok(Math.hypot(pad.x, pad.z) - 1.12 > innerDrain + 0.2);
  assert.ok(bridges.every(({ start }) => start === outerDrain));
  const c = new Paper(...sizes.deck).getContext("2d");
  const paths = [];
  c.arc = (x, y, r, a, b, back = false) => paths.push({ x, y, r, a, b, back });
  apron(c);
  assert.equal(paths.shift().r, outerDrain);
  const tau = 2 * Math.PI;
  const close = (u, v) => assert.ok(Math.abs(u - v) < 1e-8);
  let radius = innerDrain;
  for (const [i, count] of courses.entries()) {
    let angle = 0;
    for (let j = 0; j < count; j++) {
      const outer = paths.shift(), inner = paths.shift();
      assert.ok(!outer.back && inner.back);
      close(outer.a, inner.b);
      close(outer.b, inner.a);
      close(inner.r, radius);
      close(outer.r, radius + depth);
      if (j) close(angle, outer.a);
      angle = outer.b;
      // The painter measures from +X. The fragment shader measures
      // from +Z, in the opposite direction, including at the wrap.
      const u =
        (0.25 - (outer.a + outer.b) / (2 * tau)) * count + (i === 1 ? 0 : 0.5);
      close(u - Math.floor(u), 0.5);
      close((outer.b - outer.a) * count, tau);
    }
    radius += depth;
  }
  close(radius, outerDrain);
  assert.equal(paths.length, 0);
});

test("ground cover wraps inside the spare deck corner and keeps the deck silhouette clear", () => {
  const { paintTurf, turf } = require("./.compiled/turf-paint");
  const [width, height] = sizes.deck;
  const { x, y, size, gutter } = turf;
  const extent = size + 2 * gutter;
  assert.ok(Math.hypot(width / 2 - x - extent / 2, y - height / 2 - extent / 2) > width / 2 + 48);
  const c = new Paper(width, height).getContext("2d");
  let clip = false, fills = 0, curves = 0, centres = 0;
  const inks = new Set();
  const roots = new Set();
  const key = (u, v) => [u.toFixed(5), v.toFixed(5)].join();
  c.translate = (u, v) => assert.deepEqual([u, v], [gutter, height - extent + gutter]);
  c.rect = (...args) => assert.deepEqual(args, [-gutter, -gutter, extent, extent]);
  c.clip = () => { clip = true; };
  c.fillRect = (...args) => {
    assert.ok(clip);
    assert.deepEqual(args, [-gutter, -gutter, extent, extent]);
    assert.equal(c.fillStyle, "#bc0000");
  };
  c.moveTo = (u, v) => roots.add(key(u, v));
  c.quadraticCurveTo = (...points) => {
    assert.ok(points.every(Number.isFinite));
    curves++;
  };
  c.arc = (u, v, radius) => {
    assert.ok(roots.has(key(u + radius, v)), "pollen must start a separate subpath");
    centres++;
  };
  c.fill = () => {
    assert.ok(clip);
    inks.add(c.fillStyle);
    fills++;
  };
  paintTurf(c);
  // The old painter needed 2,698 fills for this one corner. Bound calls
  // separately from detail so dropping the shadow or the ribs cannot pass.
  assert.ok(fills > 0 && fills <= 52);
  assert.ok(curves >= 5300 && curves <= 5750);
  assert.ok(centres >= 12);
  for (const ink of ["#380000a6", "#f1a400", "#ffa400", "#ffe4ff", "#f4a300"])
    assert.ok(inks.has(ink));
  let wrapped = 0;
  for (const entry of roots) {
    const [u, v] = entry.split(",").map(Number);
    if (u < 0 || u >= size || v < 0 || v >= size) continue;
    for (const dx of [-size, 0, size])
      for (const dy of [-size, 0, size]) {
        if (!dx && !dy) continue;
        const a = u + dx, b = v + dy;
        if (Math.min(a, b, size - a, size - b) < -gutter) continue;
        assert.ok(roots.has(key(a, b)), "missing repeated sprig at " + entry);
        wrapped++;
      }
  }
  assert.ok(wrapped > 80);
});

test("spring refraction reuses the travelling surface and adds no texture reads", () => {
  const { shoals } = require("./.compiled/spring-water");
  const field = shoals.slice(shoals.indexOf("float springFocus("), shoals.indexOf("vec3 springLight("));
  assert.match(field, /vec3 springSlope\(/);
  assert.doesNotMatch(field, /\b(?:texture\w*|dFdx|dFdy|fwidth)\s*\(|\bsampler\w+/);
  assert.match(shoals, /springSlope\(p,roll,crosswind,foot\.xy,phase,spread\)/);
  assert.match(shoals, /float net=wave\.z\*smoothstep\(\.025,\.75,-bank\)/);
});

test("four pond wave directions share three oscillators and fade with pixel coverage", () => {
  const { shoals } = require("./.compiled/spring-water");
  const swell = shoals.slice(shoals.indexOf("vec2 springPulse("), shoals.indexOf("vec3 springSlope("));
  const slope = shoals.slice(shoals.indexOf("vec3 springSlope("), shoals.indexOf("vec3 springLight("));
  assert.match(shoals, /roll=springSwell\(p,phase,spread\)/);
  assert.match(swell, /if\(spread>=\.32\)return vec2\(0\.\)/);
  assert.doesNotMatch(swell.replace(/\/\/[^\n]*/g, ""), /\b(?:sin|cos)\s*\(/);
  assert.match(slope, /vec3 wave=/);
  assert.deepEqual(slope.match(/\b(?:sin|cos)\(/g), ["sin(", "cos("]);
  assert.match(slope, /springDiagonal\(s\.xy,c\.xy\)/);
});

test("pond reflections reuse the local approach, rippled ray and existing sky sample", () => {
  const { shoals } = require("./.compiled/spring-water");
  const { pavilionReflection } = require("./.compiled/spring-reflection");
  const { roomFloor, domeRadius } = require("./.compiled/pavilion-size");
  const { deckY } = require("./.compiled/deck-bounds");
  const { pavilionScale } = require("./.compiled/zones");
  assert.ok(shoals.includes(pavilionReflection));
  assert.doesNotMatch(pavilionReflection, /sampler|texture\w*\(|\bfor\s*\(|\buniform\b/);
  assert.ok(pavilionReflection.includes(`wall.x,${(roomFloor - deckY).toFixed(4)},wall.y)/${pavilionScale}`));
  assert.ok(pavilionReflection.includes(`dome?${domeRadius}:`));
  const water = shoals.slice(shoals.indexOf("vec3 springLight("));
  assert.match(water, /springHall\(wall,axis,reflected,island,spread,skyWeights\)/);
  assert.match(water, /if\(hall\.a<1\.\)\{[^}]+springSky\(skyColor\(coord\),skyWeights,spread\)/);
  assert.equal(water.match(/skyColor\(/g).length, 1);
});

test("ceramic grain uses the same continuous footprint across grout and the court split", () => {
  const { deck } = require("./.compiled/plaza-deck");
  const { stoneSize } = require("./.compiled/stone-paint");
  const group = new T.Group();
  const stone = new T.DataTexture(), atlas = new T.Texture();
  const floor = deck(group, stone, { uniforms: {} }, () => atlas);
  for (const court of [false, true]) {
    floor.userData.courtOnly = court;
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    floor.onBeforeCompile(shader);
    const src = shader.fragmentShader;
    assert.equal(src.includes("#define STATION_COURT"), court);
    const mip = src.match(/float stoneMip=log2\(max\(1\.,spread\*([\d.]+)\)\);/);
    assert.ok(mip && Math.abs(Number(mip[1]) - stoneSize * 0.47 * 0.8) < 0.005);
    assert.ok(src.indexOf("dFdy(slab)") < mip.index);
    assert.match(src, /if\(meadow==0\.\)sampleStone=textureLod\(strata,slab\*\.47\+panelId\*\.374,stoneMip\)/);
    assert.match(src, /if\(meadow==0\.\)sediment=mix\(sediment,textureLod\(strata,grainUV,stoneMip\),closeUp\)/);
    assert.match(src, /if\(!roundCourt && radius<16\.\)\{\s+float line=tileJoint\(\(\.5-edge\)\*1\.5,pixel\)/);
    assert.ok(src.includes("tileSocket(p,r,spread,color,roughness,slope);"));
  }
  for (const mesh of group.children) mesh.geometry.dispose();
  floor.dispose();
  atlas.dispose();
  stone.dispose();
});

test("the plaza samples the same deck in the fragment stage using continuous world gradients", () => {
  const { deck } = require("./.compiled/plaza-deck");
  const { courtFinish } = require("./.compiled/court-finish");
  const group = new T.Group();
  const atlas = new T.Texture(),
    stone = new T.DataTexture();
  const material = deck(group, stone, { uniforms: {} }, (id) => {
    assert.equal(id, "deck");
    return atlas;
  });
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  const source = shader.fragmentShader;
  assert.equal(material.map, atlas);
  assert.equal(shader.vertexShader, T.ShaderLib.standard.vertexShader);
  assert.ok(source.includes(courtFinish));
  assert.match(source, /bool earth=spring<=\.001 && onTurf\(meadow,radius2,bank,islandUV\);/);
  assert.match(source, /if\(earth \|\| spring==1\.\)sampleStone=textureLod\(strata,[^;]+;\s+else sampleStone=textureGrad\(strata,/);
  const { turfTexels } = require("./.compiled/turf-finish");
  const { turf } = require("./.compiled/turf-paint");
  assert.ok(turfTexels > 48 && turfTexels < 54);
  assert.ok(turfTexels * 0.08 < turf.gutter / 2);
  assert.ok(source.includes("spread*" + turfTexels.toFixed(3)));
  assert.equal(source.match(/textureLod\(map,turfUV\(/g)?.length, 1);
  assert.match(source, /if\(spread<\.08\)\{[^}]+textureLod\(map,turfUV\(slab\),mip\)/);
  assert.match(source, /\}else\s+#endif\s+sediment=mix\(sediment,textureGrad\(strata/);
  assert.ok(source.indexOf("dFdy(slab)") < source.indexOf("guide=courtFinish(map,"));
  assert.match(source, /guide=courtFinish\(map,slab,radius,turn,slopeX,slopeY/);
  assert.doesNotMatch(courtFinish, /uniform\s+sampler|\b(?:dFdx|dFdy|texture|texture2D|fwidth)\(/);
  assert.equal(courtFinish.match(/textureGrad\(atlas,/g)?.length, 2);
  for (const mesh of group.children) mesh.geometry.dispose();
  material.dispose();
  atlas.dispose();
  stone.dispose();
});

test("inset path lamps survive dark emission texels and reuse the first mineral sample", () => {
  const { deck } = require("./.compiled/plaza-deck");
  const { walkwayFinish } = require("./.compiled/walkway");
  const group = new T.Group();
  const stone = new T.DataTexture(), atlas = new T.Texture();
  const material = deck(group, stone, { uniforms: {} }, () => atlas);
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  const source = shader.fragmentShader;
  assert.ok(source.includes(walkwayFinish));
  // EmissiveMap multiplies the accumulated radiance. Adding the strips
  // earlier made them disappear everywhere except beside the threshold.
  const mask = source.indexOf("#include <emissivemap_fragment>");
  const lamp = source.indexOf("totalEmissiveRadiance+=tint*pathLight*emissive.r");
  assert.ok(mask > 0 && mask < lamp && lamp < source.indexOf("vec3 outgoingLight ="));
  assert.match(source.slice(mask, lamp), /#ifndef STATION_COURT/);
  const dry = source.match(/else if\(paved && spring==0\.\)\{([^}]+)\}else/);
  assert.ok(dry);
  assert.match(dry[1], /sampleStone/);
  assert.doesNotMatch(dry[1] + walkwayFinish, /\b(?:texture\w*|dFdx|dFdy|fwidth)\s*\(/);
  for (const mesh of group.children) mesh.geometry.dispose();
  material.dispose();
  stone.dispose();
  atlas.dispose();
});

test("the meadow reads untinted soil before dusk and uses the shared wind and ship clock", () => {
  const { deck } = require("./.compiled/plaza-deck");
  const { springWater } = require("./.compiled/spring-water");
  const { Crosswind } = require("./.compiled/crosswind");
  const { skyLighting } = require("./.compiled/glazing");
  const grass = new T.Group(), stone = new T.DataTexture(), map = new T.Texture();
  const air = new Crosswind(), journey = new T.Uniform(12);
  const water = springWater(skyLighting(map, new T.Vector3(1, 0, 0)), journey, air.force);
  const floor = deck(grass, stone, water, () => map);
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  floor.onBeforeCompile(shader);
  const source = shader.fragmentShader;
  assert.equal(shader.uniforms.crosswind, air.force);
  assert.equal(shader.uniforms.journey, journey);
  air.advance(.6, false);
  const still = air.force.value.clone();
  assert.ok(still.length() > 0);
  air.advance(.6, true);
  assert.deepEqual(shader.uniforms.crosswind.value, still);
  // At sunset the floor tint would turn ochre grass into a bare trail.
  assert.match(source, /vec3 soil=sampledDiffuseColor\.rgb;\s+vec4 carpet=turfColor\(soil,/);
  assert.match(source, /diffuseColor\.rgb\+=diffuse\*\(carpet\.rgb-soil\)/);
  assert.match(source, /bladeLean=turfLean\(slab,carpet\.a,crosswind,journey\)/);
  assert.doesNotMatch(shader.vertexShader, /turfLean/);
  for (const mesh of grass.children) mesh.geometry.dispose();
  floor.dispose();
  map.dispose();
  stone.dispose();
});

test("matte soil and submerged pixels share one diffuse lookup and leave wet edges on ceramic lighting", () => {
  const { deck } = require("./.compiled/plaza-deck");
  const group = new T.Group();
  const stone = new T.DataTexture();
  const atlas = new T.Texture();
  const material = deck(group, stone, { uniforms: {} }, () => atlas);
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  const source = shader.fragmentShader;
  const branch = source.indexOf("if(spring<1. && !earth)");
  const water = source.indexOf("if(earth || spring>.001)");
  const physical = source.indexOf("#include <lights_physical_fragment>");
  assert.ok(physical >= 0 && physical < branch && water > branch);
  for (const chunk of [
    "lights_fragment_begin",
    "lights_fragment_maps",
    "lights_fragment_end",
    "aomap_fragment",
  ]) {
    const i = source.indexOf("#include <" + chunk + ">");
    assert.ok(i > branch && i < water, chunk);
  }
  const bed = source.slice(water);
  assert.equal(bed.match(/getIBLIrradiance\(normal\)/g)?.length, 1);
  assert.doesNotMatch(bed, /getIBLRadiance|textureGrad|pointLights/);
  assert.match(bed, /if\(earth\)\{\s+outgoingLight=bed;\s+\}else\{/);
  assert.match(bed, /springLight\(bed,slab,eye,spread,bank,flecks,island,nearestWall\.xy,shoreAxis\)/);
  assert.match(bed, /mix\(outgoingLight,water,spring\)/);
  for (const mesh of group.children) mesh.geometry.dispose();
  material.dispose();
  atlas.dispose();
  stone.dispose();
});

test("the walk cover survives texture passes and a graphics reset until the first onscreen draw", () => {
  const { revealWalk } = require("./.compiled/scenery-start");
  const scene = new T.Scene();
  const surface = { dataset: { painted: "" } };
  let target = {}, lost = false, draws = 0;
  const renderer = {
    getRenderTarget: () => target,
    getContext: () => ({ isContextLost: () => lost }),
  };
  const after = (r) => {
    assert.equal(r, renderer);
    draws++;
  };
  scene.onAfterRender = after;
  revealWalk(scene, surface);
  assert.equal(surface.dataset.painted, undefined, "reused surface");
  scene.onAfterRender(renderer);
  assert.equal(surface.dataset.painted, undefined, "offscreen pass");
  target = null;
  lost = true;
  scene.onAfterRender(renderer);
  assert.equal(surface.dataset.painted, undefined, "context lost mid-draw");
  lost = false;
  scene.onAfterRender(renderer);
  assert.equal(surface.dataset.painted, "");
  assert.equal(scene.onAfterRender, after, "no ongoing frame work");
  assert.equal(draws, 3);
});

test("the first camera warms only visible groups and ready images after culling", (t) => {
  const { primeFirstView } = require("./.compiled/plaza-shade");
  install(t, "HTMLCanvasElement", class {});
  install(t, "HTMLImageElement", class {});
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const events = [];
  const art = new T.CanvasTexture(new HTMLCanvasElement());
  const photo = new T.Texture(Object.assign(new HTMLImageElement(), {
    complete: true, naturalWidth: 1024,
  }));
  const loading = new T.Texture(new HTMLImageElement());
  photo.needsUpdate = loading.needsUpdate = true;
  const shared = new T.MeshBasicMaterial({ map: art });
  const sky = new T.ShaderMaterial({
    uniforms: {
      sky: { value: photo }, again: { value: art }, pending: { value: loading },
      depth: { value: new T.WebGLRenderTarget().texture },
    },
  });
  const geometry = new T.PlaneGeometry();
  const unused = new T.MeshBasicMaterial();
  const slots = [unused, sky];
  const sails = new T.InstancedMesh(geometry, slots, 1);
  sails.setMatrixAt(0, new T.Matrix4());
  const deck = new T.Mesh(new T.PlaneGeometry(), shared);
  const hidden = deck.clone(), other = deck.clone(), distant = deck.clone();
  const empty = new T.Mesh(new T.PlaneGeometry(), [unused]);
  const branch = deck.clone();
  branch.add(new T.PointLight());
  other.layers.set(1);
  hidden.visible = false;
  const group = new T.Group();
  group.position.z = -4;
  distant.position.x = 50;
  group.add(deck, hidden, other, distant, empty, branch, sails);
  scene.add(group);
  scene.updateMatrixWorld();
  function cull() {
    events.push("cull");
    geometry.clearGroups();
    geometry.addGroup(0, 3, 0);
    geometry.addGroup(3, 3, 1);
    geometry.setDrawRange(3, 3);
  }
  scene.onBeforeRender = cull;
  let target = {};
  const renderer = {
    getContext: () => ({ isContextLost: () => false }),
    getRenderTarget: () => target,
    compile(batch, lens, rig) {
      events.push("compile");
      assert.equal(lens, camera);
      assert.equal(rig, scene);
      assert.equal(batch.children.length, 2);
      const [first, second] = batch.children;
      assert.equal(first, deck);
      assert.equal(first.parent, group);
      assert.ok(second.isInstancedMesh && second.geometry === geometry);
      assert.deepEqual(second.material, [sky]);
      assert.equal(sails.material, slots);
      return new Set([shared, sky]);
    },
    initTexture(map) { events.push(map); },
    info: { programs: [{ getUniforms: () => events.push("uniforms") }] },
  };
  primeFirstView(scene, camera);
  scene.onBeforeRender(renderer, scene, camera);
  target = null;
  scene.onBeforeRender(renderer, scene, camera.clone());
  assert.deepEqual(events, ["cull", "cull"]);
  scene.onBeforeRender(renderer, scene, camera);
  assert.equal(scene.onBeforeRender, cull);
  scene.onBeforeRender(renderer, scene, camera);
  assert.deepEqual(events.slice(2), ["cull", "compile", art, photo, "uniforms", "cull"]);
  assert.equal(sails.parent, group);
  assert.deepEqual(slots, [unused, sky]);
});

test("island links retain hidden instances but never borrow lights or a different layer", () => {
  const { primeHorizon } = require("./.compiled/plaza-shade");
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const prototype = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
  const canopy = new T.InstancedMesh(prototype.geometry, prototype.material, 4);
  canopy.count = 0;
  canopy.visible = false;
  const room = prototype.clone(), other = prototype.clone();
  room.add(new T.PointLight());
  other.layers.set(1);
  scene.add(canopy, room, other);
  let lost = true, calls = 0;
  const renderer = {
    info: {},
    getContext: () => ({ isContextLost: () => lost }),
    compile(batch) {
      calls++;
      assert.deepEqual(batch.children, [canopy]);
      assert.equal(canopy.parent, scene);
    },
  };
  primeHorizon(renderer, scene, camera, [canopy, room, other]);
  lost = false;
  primeHorizon(renderer, scene, camera, [room, other]);
  assert.equal(calls, 0);
  primeHorizon(renderer, scene, camera, [canopy, room, other]);
  assert.equal(calls, 1);
  assert.ok(!canopy.visible && !canopy.count);
});

test("the first scenery wait primes only opaque land with the walking lights and never replays on wake", (t) => {
  const { primeLand } = require("./.compiled/plaza-shade");
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera();
  const land = new T.Group();
  scene.add(land, new T.DirectionalLight());
  const wall = new T.MeshStandardMaterial();
  const court = new T.Mesh(new T.BufferGeometry(), [wall, wall.clone()]);
  const block = new T.Mesh(new T.BufferGeometry(), wall);
  const glass = new T.MeshStandardMaterial({ transparent: true });
  const hidden = block.clone();
  hidden.visible = false;
  const other = block.clone();
  other.layers.set(1);
  const branch = block.clone();
  branch.add(new T.PointLight());
  land.add(
    court,
    block,
    hidden,
    other,
    branch,
    new T.Mesh(),
    new T.Mesh(undefined, glass),
    new T.Mesh(undefined, [wall, glass]),
  );
  // The real cliff shader is outside the opening portrait lens.
  const { floatingCrags } = require("./.compiled/floating-crags");
  floatingCrags(land, new T.DataTexture());
  const order = land.children.slice();
  const events = [];
  const renderer = {
    compile(batch, lens, target) {
      assert.equal(target, scene);
      assert.equal(lens, camera);
      assert.deepEqual(batch.children, [court, block]);
      for (const mesh of batch.children) assert.equal(mesh.parent, land);
      events.push("link");
    },
    getContext: () => ({ flush: () => events.push("flush") }),
  };
  const { job, worker } = harness(t);
  const prime = () => primeLand(renderer, scene, camera, land);
  assert.ok(job.wait(prime));
  assert.ok(job.wait(prime));
  const pixels = new Uint8Array(256 * 256 * 4);
  worker.onmessage({ data: { id: "bark", pixels } });
  assert.ok(job.wait(prime));
  assert.deepEqual(events, ["link", "flush"]);
  assert.deepEqual(land.children, order);
  job.dispose();
  assert.equal(job.wait(prime), false);
  assert.deepEqual(events, ["link", "flush"]);
});

test("a direct walk shares its early painter with the arriving plaza and waits for the actual light bake", async (t) => {
  install(t, "document", { createElement: () => new Paper() });
  const { sceneryStart } = require("./.compiled/scenery-start");
  let launches = 0,
    stops = 0,
    requests = 0,
    wakes = 0;
  const worker = {
    terminate() {
      stops++;
    },
    postMessage() {
      requests++;
    },
  };
  const stage = sceneryStart(() => {
    launches++;
    return worker;
  });
  // No download initiated by creating the overview.
  assert.equal(launches, 0);
  stage.start();
  stage.start();
  const deck = new Paper(...sizes.deck).transferToImageBitmap();
  const sky = new Paper(...sizes.sky).transferToImageBitmap();
  const pixels = new Uint8Array(256 * 256 * 4);
  for (const data of [
    { id: "deck", image: deck },
    { id: "sky", image: sky },
    { id: "bark", pixels },
    { id: "stone", pixels },
  ]) {
    worker.onmessage({ data });
  }
  const job = prepareScenery(stage.take, () => wakes++);
  const ground = job.load("deck"),
    air = job.load("sky");
  let shaded;
  try {
    assert.ok(job.shade([], (colors) => (shaded = colors)));
    assert.equal(requests, 1);
    assert.equal(launches, 1);
    stage.cancel();
    assert.equal(stops, 0);
    await Promise.resolve();
    assert.equal(wakes, 0);
    assert.ok(job.wait());
    assert.ok(sky.closed && deck.closed);
    assert.equal(ground.image.copied, deck);
    assert.equal(air.image.copied, sky);
    const colors = [new Uint8Array([28, 49, 153])];
    worker.onmessage({ data: { id: "occlusion", colors } });
    assert.equal(shaded, colors);
    assert.equal(job.stone.image.data, pixels);
    assert.equal(job.bark.image.data, pixels);
    assert.equal(stops, 1);
    assert.equal(wakes, 1);
    assert.equal(job.wait(() => assert.fail("late shader work")), false);
  } finally {
    job.dispose();
    job.stone.dispose();
    job.bark.dispose();
    air.dispose();
    ground.dispose();
  }
});

test("leaving during the import or before delivery closes queued bitmaps exactly once and does not claim the next visit", async () => {
  const { sceneryStart } = require("./.compiled/scenery-start");
  for (const reason of [
    "navigation",
    "error",
    "bad message",
    "disposed after take",
  ]) {
    const workers = [];
    let closes = 0;
    const stage = sceneryStart(() => {
      const worker = {
        stops: 0,
        terminate() {
          this.stops++;
        },
      };
      workers.push(worker);
      return worker;
    });
    stage.start();
    const [first] = workers;
    const stale = first.onmessage;
    const packet = () => ({
      data: {
        id: "sky",
        image: {
          close() {
            closes++;
          },
        },
      },
    });
    stale(packet());
    if (reason === "navigation") stage.cancel();
    else if (reason === "disposed after take") {
      const job = prepareScenery(stage.take, () =>
        assert.fail("wake after disposal"),
      );
      job.dispose();
      job.stone.dispose();
      job.bark.dispose();
    } else {
      if (reason === "error") first.onerror({ preventDefault() {} });
      else first.onmessageerror();
      assert.equal(
        prepareScenery(stage.take, () => assert.fail()),
        undefined,
      );
    }
    stage.cancel();
    stage.start();
    stale(packet());
    await Promise.resolve();
    assert.equal(workers.length, 2);
    assert.equal(closes, 2);
    assert.equal(first.stops, 1);
    assert.equal(workers[1].stops, 0);
    stage.cancel();
    assert.equal(workers[1].stops, 1);
  }
});

test("unsupported and blocked early painters use local drawing without retrying on mount", () => {
  const { sceneryStart } = require("./.compiled/scenery-start");
  for (const fail of [true, false]) {
    let attempts = 0;
    const stage = sceneryStart(() => {
      attempts++;
      if (fail) throw Error("blocked");
    });
    stage.start();
    assert.equal(
      prepareScenery(stage.take, () => assert.fail()),
      undefined,
    );
    assert.equal(attempts, 1);
    stage.cancel();
  }
});

test("the scenery worker sends full-resolution sheets before raw stone channels and wakes only once", (t) => {
  paths(t);
  install(t, "document", undefined);
  install(t, "OffscreenCanvas", Paper);
  const packet = [];
  install(t, "self", {
    postMessage(data, options) {
      if (data.id === "occlusion") {
        assert.deepEqual(
          options.transfer,
          data.colors.map((c) => c.buffer),
        );
        packet.push(data);
        return;
      }
      assert.equal(options.transfer.length, 1);
      assert.equal(options.transfer[0], data.image ?? data.pixels.buffer);
      packet.push(data);
    },
  });
  require("./.compiled/scenery.worker.js");
  const source = [
    {
      position: new Float32Array([0, 0, 0, 0, 1, 0, 1, 0, 0]),
      normal: new Int16Array([0, -32767, 0, 0, 32767, 0, 0, -32767, 0]),
    },
  ];
  self.onmessage({ data: source });
  const occlusion = packet.pop();
  assert.equal(occlusion.id, "occlusion");
  assert.deepEqual(
    occlusion.colors,
    require("./.compiled/occlusion").bakeOcclusion(source),
  );
  const stone = packet.pop();
  assert.equal(stone.id, "stone");
  const bark = packet.pop();
  assert.equal(bark.id, "bark");
  const original = require("./.compiled/wood").barkTexture();
  assert.deepEqual(bark.pixels, original.image.data);
  original.dispose();
  const control = require("./.compiled/limestone").limestone();
  assert.deepEqual(stone.pixels, control.image.data);
  control.dispose();
  assert.deepEqual(
    packet.map((p) => p.id),
    sheets,
  );
  assert.ok(sheets.includes("deck"));
  global.document = { createElement: () => new Paper() };
  const { job, worker, maps, verify } = harness(t);
  assert.ok(job.wait() && job.wait());
  assert.equal(job.load("sky"), maps[0]);
  const data = packet.map(({ image }) => ({ ...image }));
  data.forEach((image, i) => {
    worker.onmessage({ data: { id: sheets[i], image } });
    assert.ok(job.wait());
  });
  worker.onmessage({ data: bark });
  assert.ok(job.wait());
  assert.equal(job.bark.image.data, bark.pixels);
  worker.onmessage({ data: stone });
  assert.equal(job.stone.image.data, stone.pixels);
  assert.equal(job.bark.image.data, bark.pixels);
  assert.equal(job.bark.colorSpace, T.SRGBColorSpace);
  verify();
  for (const [i, key] of sheets.entries()) {
    const plain = localSheet(key);
    assert.equal(data[i].readback, true);
    assert.equal(plain.image.readback, true);
    assert.equal(maps[i].image.readback, true);
    assert.equal(data[i].commands, plain.image.commands);
    assert.ok(data[i].commands > 500);
    assert.ok(data[i].closed);
    assert.equal(maps[i].image.copied, data[i]);
    assert.equal(maps[i].image.commands, 1);
    plain.dispose();
  }
});
test("a moving scenery stream can span the original timeout without repainting on the main thread", (t) => {
  paths(t);
  install(t, "document", { createElement: () => new Paper() });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let elapsed = 0;
  t.mock.method(performance, "now", () => elapsed);
  const { job, worker, maps, verify } = harness(t);
  worker.postMessage = () => {};
  let shade;
  assert.ok(job.shade([], (value) => (shade = value)));
  assert.ok(job.wait());
  function advance(ms) {
    elapsed += ms;
    t.mock.timers.tick(ms);
    assert.ok(job.wait(), "premature fallback at " + elapsed + "ms");
  }
  for (const [i, id] of sheets.entries()) {
    // Keep the same 270 ms transfer window across sheet counts.
    advance(Math.round((270 * (i + 1)) / sheets.length) - elapsed);
    const image = new Paper(...sizes[id]).transferToImageBitmap();
    worker.onmessage({ data: { id, image } });
    assert.equal(maps[i].image.copied, image);
  }
  const pixels = new Uint8Array(256 * 256 * 4);
  advance(115);
  worker.onmessage({ data: { id: "bark", pixels } });
  advance(98);
  worker.onmessage({ data: { id: "stone", pixels } });
  advance(110);
  const colors = [new Uint8Array([4, 8, 9])];
  worker.onmessage({ data: { id: "occlusion", colors } });
  assert.equal(shade, colors);
  assert.equal(job.stone.image.data, pixels);
  assert.equal(job.bark.image.data, pixels);
  t.mock.timers.tick(800);
  verify();
});

test("only a complete set of preceding sheets grants the last deck an extra interval", (t) => {
  paths(t);
  install(t, "document", { createElement: () => new Paper() });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 0;
  t.mock.method(performance, "now", () => now);
  function tick(ms) {
    now += ms;
    t.mock.timers.tick(ms);
  }
  for (const mode of ["early", "stream", "incomplete", "stuck"]) {
    const { job, worker, maps, verify } = harness(t);
    const send = (id) => {
      const image = new Paper(...sizes[id]).transferToImageBitmap();
      worker.onmessage({ data: { id, image } });
      assert.ok(image.closed);
      return image;
    };
    if (mode !== "early") assert.ok(job.wait());
    const start = now;
    let sent = 0;
    for (const id of sheets) {
      if (id === "deck" || (id === "fern" && mode === "incomplete")) continue;
      if (mode === "stream") {
        sent++;
        tick(Math.round((190 * sent) / (sheets.length - 1)) - (now - start));
      }
      send(id);
    }
    assert.ok(job.wait());
    if (mode === "incomplete" || mode === "stuck") {
      tick(199);
      send("vines"); // duplicate packets must not extend either deadline
      tick(mode === "stuck" ? 200 : 0);
      assert.ok(job.wait());
      tick(1);
      verify();
      assert.ok(maps[sheets.indexOf("deck")].image.commands > 500);
    } else {
      tick(305);
      assert.ok(job.wait());
      const image = send("deck");
      assert.equal(maps[sheets.indexOf("deck")].image.copied, image);
      tick(72);
      worker.onmessage({
        data: { id: "stone", pixels: new Uint8Array(256 * 256 * 4) },
      });
      verify();
    }
  }
});

test("duplicates, corrupt sheets and a trickle of work cannot hold the first frame indefinitely", (t) => {
  paths(t);
  install(t, "document", { createElement: () => new Paper() });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let elapsed = 0;
  t.mock.method(performance, "now", () => elapsed);
  function advance(ms) {
    elapsed += ms;
    t.mock.timers.tick(ms);
  }
  for (const mode of ["duplicate", "broken", "slow"]) {
    const { job, worker, verify } = harness(t);
    assert.ok(job.wait());
    const start = elapsed;
    for (const [i, id] of sheets.entries()) {
      // Duplicates and invalid replies still arrive 95 ms apart. The
      // slow stream delivers all valid sheets by 570 ms, then stalls.
      advance(
        mode === "slow"
          ? Math.round((570 * (i + 1)) / sheets.length) - (elapsed - start)
          : 95,
      );
      assert.ok(job.wait());
      const key = mode === "duplicate" ? "sky" : id;
      const bitmap = new Paper(
        ...(mode === "broken" && i > 0 ? [1, 1] : sizes[key]),
      ).transferToImageBitmap();
      worker.onmessage({ data: { id: key, image: bitmap } });
      assert.ok(bitmap.closed);
      if (i === 2 && mode !== "slow") break;
    }
    advance(mode === "slow" ? 29 : 9);
    assert.ok(job.wait());
    advance(1);
    verify();
  }
});

test("a blocked worker, lost image, broken transfer or missing reply cannot leave a blank first frame", (t) => {
  paths(t);
  install(t, "document", { createElement: () => new Paper() });
  assert.equal(
    prepareScenery(
      () => {
        throw Error("blocked");
      },
      () => assert.fail(),
    ),
    undefined,
  );
  for (const fail of ["timeout", "error", "message", "size"]) {
    const { job, worker, verify, maps } = harness(t);
    if (fail === "timeout") {
      let expire;
      const timer = t.mock.method(global, "setTimeout", (cb) => {
        expire = cb;
        return 1;
      });
      assert.ok(job.wait() && job.wait());
      assert.equal(timer.mock.calls.length, 1);
      timer.mock.restore();
      expire();
    } else if (fail === "error") worker.onerror({ preventDefault() {} });
    else if (fail === "message") worker.onmessageerror();
    else {
      worker.onmessage({
        data: { id: "sky", image: new Paper().transferToImageBitmap() },
      });
      worker.onmessage({ data: { id: "stone", pixels: new Uint8Array(4) } });
    }
    verify();
    assert.ok(maps.every((m) => m.image.commands > 500));
  }
});
test("a missing or malformed bark map is replaced once, and a transferred map survives worker failure", (t) => {
  paths(t);
  install(t, "document", { createElement: () => new Paper() });
  const original = require("./.compiled/bark-paint").barkPixels();
  for (const pixels of [undefined, new Uint8Array(12), original]) {
    const { job, worker, verify } = harness(t);
    const reply = worker.onmessage;
    if (pixels) reply({ data: { id: "bark", pixels } });
    worker.onmessageerror();
    verify();
    const map = job.bark.image.data;
    assert.deepEqual(map, original);
    if (pixels === original) assert.equal(map, pixels);
    reply({ data: { id: "bark", pixels: new Uint8Array(original.length) } });
    assert.equal(job.bark.image.data, map);
  }
});

test("losing the end of the scenery stream never repaints a received map", (t) => {
  paths(t);
  install(t, "document", { createElement: () => new Paper() });
  const { job, worker, maps, verify } = harness(t);
  const sky = new Paper(...sizes.sky).transferToImageBitmap();
  const late = worker.onmessage;
  worker.onmessage({ data: { id: "sky", image: sky } });
  const version = maps[0].version;
  worker.onmessageerror();
  const deck = new Paper(...sizes.deck).transferToImageBitmap();
  late({ data: { id: "deck", image: deck } });
  assert.ok(sky.closed && deck.closed);
  assert.equal(maps[0].image.copied, sky);
  assert.equal(maps[0].version, version);
  assert.ok(job.load("deck").image.commands > 500);
  verify();
});
test("the first paint waits for the packed land and recovers missing or malformed tints before waking", (t) => {
  paths(t);
  install(t, "document", { createElement: () => new Paper() });
  const {
    bake,
    drum,
    part,
    metal,
    box,
    disposeScene,
  } = require("./.compiled/parts");
  const { shadeStructure } = require("./.compiled/plaza-shade");
  const { plazaBatches } = require("./.compiled/plaza-batches");
  const { bakeOcclusion } = require("./.compiled/occlusion");
  function land(launch) {
    const root = new T.Group();
    const wall = metal(0x202533),
      light = metal(0xaaddff);
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      // Mix a general cylinder with repeated centres and the compact
      // station tools so the worker must still delay the final weld.
      if (i === 0)
        part(root, new T.CylinderGeometry(0.6, 0.6, 2, 24), wall, 9, 1, 0);
      else drum(root, wall, Math.cos(a) * 9, 1, Math.sin(a) * 9, 0.6, 2, 24);
    }
    box(root, light, 0, 2.1, 9, 2, 0.1, 2);
    bake(root, "compact");
    const ready = shadeStructure(root, [light], undefined, launch);
    const view = plazaBatches(root, undefined, ready);
    const lens = new T.PerspectiveCamera(51, 1.7, 0.1, 200);
    lens.position.set(1, 1.7, 11);
    lens.lookAt(0, 0, 0);
    lens.updateMatrixWorld();
    view(lens);
    t.after(() => disposeScene(root));
    return root.children[0].geometry;
  }
  const expected = land();
  for (const mode of [
    "normal",
    "lost",
    "short",
    "early",
    "post failed",
    "left",
  ]) {
    const { job, worker, verify } = harness(t);
    let request;
    worker.postMessage = (data) => {
      if (mode === "post failed") throw Error("cannot clone");
      request = structuredClone(data);
    };
    const result = land(job.shade);
    const pixels = new Uint8Array(256 * 256 * 4);
    const stone = { data: { id: "stone", pixels } };
    const shade = {
      data: {
        id: "occlusion",
        colors:
          mode === "short"
            ? [new Uint8Array(6)]
            : request && bakeOcclusion(request),
      },
    };
    const deliver = worker.onmessage;
    assert.ok(job.wait());
    if (mode === "post failed") deliver(stone);
    else {
      assert.equal(request.length, 2);
      assert.equal(request[1].normal, undefined);
      assert.ok(
        result.attributes.position.count > expected.attributes.position.count,
      );
      if (mode === "early") deliver(shade);
      else deliver(stone);
      assert.ok(job.wait());
      if (mode === "left") {
        job.dispose();
        deliver(shade);
        assert.equal(result.attributes.color, undefined);
        continue;
      }
      if (mode === "lost") worker.onmessageerror();
      else deliver(mode === "early" ? stone : shade);
    }
    verify();
    assert.equal(job.stone.image.data, pixels);
    assert.deepEqual(result.index.array, expected.index.array);
    assert.deepEqual(result.groups, expected.groups);
    for (const k of ["position", "normal", "color"])
      assert.deepEqual(
        result.attributes[k].array,
        expected.attributes[k].array,
      );
    const color = result.attributes.color;
    deliver(shade);
    assert.equal(result.attributes.color, color);
  }
});
test("leaving the station during initialization cancels the worker and its pending fallback", () => {
  let wakes = 0,
    stops = 0;
  const worker = {
    terminate() {
      stops++;
    },
  };
  const job = prepareScenery(
    () => worker,
    () => wakes++,
  );
  const texture = job.load("sky");
  const version = texture.version;
  assert.ok(job.wait());
  job.dispose();
  job.dispose();
  assert.equal(worker.onmessage, null);
  assert.equal(worker.onerror, null);
  assert.equal(job.wait(), false);
  assert.equal(stops, 1);
  assert.equal(wakes, 0);
  assert.equal(texture.version, version);
  texture.dispose();
});
const { requestSheet } = require("./.compiled/pavilion-paint");
const { roomSheet, writeStudy } = require("./.compiled/room-art-sheets");
test("an interrupted planet map resumes at the next latitude and never exposes a partial texture", (t) => {
  const {
    paintPlanet,
    planetBands,
    globeCount,
  } = require("./.compiled/astronomy/planet-paint");
  const globes = require("./.compiled/astronomy/globes");
  assert.equal(globes.prepareGlobes(0), false);
  assert.equal(globes.globesReady(), false);
  const first = globes.createGlobe(0);
  assert.deepEqual(first.children[0].material.map.image.data, paintPlanet(0));
  first.traverse((o) => {
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
  for (let i = 0; i < globeCount; i++) {
    const bands = planetBands(i);
    let result;
    for (let part = 0; part < 16; part++) {
      result = bands.next();
      assert.equal(result.done, part === 15);
    }
    assert.deepEqual(result.value, paintPlanet(i));
  }
});

test("island workers only paint their destination, transfer full precision and leave the study writable", (t) => {
  install(t, "OffscreenCanvas", Paper);
  let packet;
  install(t, "self", {
    postMessage(data, { transfer }) {
      const images = [data.image, ...(data.maps ?? []).map((a) => a.buffer)];
      if (data.glass) images.push(data.glass.buffer);
      assert.deepEqual(transfer, images);
      packet = data;
    },
  });
  require("./.compiled/pavilion.worker.js");
  install(t, "document", { createElement: () => new Paper() });
  let skyReady = false;
  for (const id of ["desk", "lab", "plaza", "sky", "sky"]) {
    let worker = {
      terminate() {
        this.done = true;
      },
      postMessage(value) {
        this.request = value;
      },
    };
    let map, plate;
    const cancel = requestSheet(
      id,
      () => worker,
      (sheet, glass) => {
        map = sheet;
        plate = glass;
      },
    );
    assert.deepEqual(worker.request, {
      id,
      planets: id === "sky" && !skyReady,
    });
    self.onmessage({ data: worker.request });
    assert.equal(
      packet.maps?.length,
      id === "sky" && !skyReady ? 7 : undefined,
    );
    for (const bytes of packet.maps ?? [])
      assert.equal(bytes.length, 256 * 128 * 4);
    worker.onmessage({ data: packet });
    assert.ok(worker.done && packet.image.closed);
    assert.equal(packet.glass, plate);
    assert.equal(plate?.length, id === "lab" ? 1536 * 448 * 4 : undefined);
    assert.equal(map.image.copied, packet.image);
    assert.equal(map.colorSpace, T.SRGBColorSpace);
    assert.equal(map.anisotropy, 4);
    assert.equal(map.flipY, true);
    const direct = roomSheet(id);
    assert.equal(packet.image.readback, true);
    assert.equal(direct.image.readback, true);
    assert.equal(map.image.readback, true);
    assert.equal(direct.image.commands, packet.image.commands);
    if (id === "desk") {
      const before = map.version;
      writeStudy(map, 2);
      assert.equal(map.version, before + 1);
      assert.ok(map.image.commands > 1);
    } else assert.equal(map.image.commands, 1);
    if (id === "sky") {
      skyReady = true;
      const { createGlobe } = require("./.compiled/astronomy/globes");
      if (packet.maps)
        assert.equal(
          createGlobe(1).children[0].material.map.image.data,
          packet.maps[1],
        );
    }
    map.dispose();
    direct.dispose();
    cancel();
  }
});

test("an island painter that fails or times out falls back once and closes late packets", (t) => {
  let expire;
  t.mock.method(global, "setTimeout", (cb) => {
    expire = cb;
    return 1;
  });
  for (const scenario of [
    "timeout",
    "error",
    "missing",
    "invalid",
    "cancel",
    "post",
  ]) {
    const worker = {
      terminate() {
        this.stops = (this.stops ?? 0) + 1;
      },
      postMessage() {
        if (scenario === "post") throw Error("blocked");
      },
    };
    let replies = 0;
    const cancel = requestSheet(
      "lab",
      () => worker,
      (sheet) => {
        assert.equal(sheet, undefined);
        replies++;
      },
    );
    const send = worker.onmessage;
    if (scenario === "post") {
      assert.equal(cancel, undefined);
      assert.equal(worker.stops, 1);
      continue;
    }
    const image = new Paper(1024, 1024).transferToImageBitmap();
    if (scenario === "cancel") cancel();
    if (scenario === "timeout") expire();
    if (scenario === "invalid")
      send({ data: { image: new Paper(12, 24).transferToImageBitmap() } });
    if (scenario === "missing") worker.onmessageerror();
    if (scenario === "error") worker.onerror({ preventDefault() {} });
    send({ data: { image } });
    expire();
    cancel();
    assert.ok(image.closed);
    assert.equal(replies, scenario === "cancel" ? 0 : 1);
    assert.equal(worker.stops, 1);
  }
});
