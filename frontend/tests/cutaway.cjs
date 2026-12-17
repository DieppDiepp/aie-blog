const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const T = require("three");
const { exhibits, exhibitFor } = require("./.compiled/cutaway");
const { cutawayModel } = require("./.compiled/cutaway-model");
const { spines } = require("./.compiled/zones");
test("models link directly to fifteen distinct article sections and ignore community entries", () => {
  assert.deepEqual(
    exhibits.map((row) => row.slug).sort(),
    Object.keys(spines).sort(),
  );
  for (const exhibit of exhibits) {
    const { slug, parts } = exhibit;
    assert.equal(exhibitFor({ slug }), exhibit);
    assert.equal(exhibitFor({ slug, storyId: 3 }), undefined);
    const anchors = fs
      .readFileSync("content/posts/" + slug + "/index.mdx", "utf8")
      .split("\n")
      .filter((line) => line.startsWith("## "))
      .map((line) =>
        line
          .normalize("NFD")
          .toLowerCase()
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/g, "d")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, ""),
      );
    assert.equal(new Set(parts.map((note) => note.anchor)).size, 3);
    for (const note of parts)
      assert.ok(anchors.includes(note.anchor), note.anchor);
  }
  assert.equal(exhibitFor({ slug: "__proto__" }), undefined);
});
for (const { topic } of exhibits)
  test(
    topic +
      " cutaway settles at rest, fits its frustum and releases its own resources",
    () => {
      const env = new T.Texture();
      env.addEventListener("dispose", () =>
        assert.fail("shared environment disposed"),
      );
      const model = cutawayModel(topic, env);
      const { scene, camera } = model;
      const geometries = new Set(),
        materials = new Set();
      let triangles = 0;
      scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry;
        const attr = g.getAttribute("position");
        assert.ok(attr.array.every(Number.isFinite));
        triangles += (g.index?.count ?? attr.count) / 3;
        geometries.add(g);
        materials.add(o.material);
      });
      assert.ok(
        geometries.size <= 32 && triangles < 26000,
        geometries.size + " draws, " + triangles + " triangles",
      );
      assert.ok(model.advance(0, false));
      for (let i = 0; i < 48; i++) model.advance(1 / 60, false);
      assert.equal(model.advance(0.016, false), false);
      for (const [w, h, x, y, a, b] of [
        [1366, 820, 65, 118, 685, 610],
        [390, 844, 20, 80, 350, 402],
        [568, 320, 18, 57, 263, 200],
      ]) {
        model.layout(w, h, x, y, a, b);
        for (const [turn, tilt, index] of [
          [0, 0, 0],
          [0, 0, 1],
          [0, 0, 2],
          [2, -1, 2],
          [2, 1, 2],
          [1, 0.32, 2],
          [4.5, 1, 0],
        ]) {
          model.reset();
          model.rotate(turn, tilt);
          model.configure(index, index !== 1);
          assert.equal(model.advance(0, true), false);
          scene.updateMatrixWorld();
          const point = new T.Vector3();
          scene.traverse((mesh) => {
            if (!mesh.isMesh) return;
            const pos = mesh.geometry.getAttribute("position");
            for (let i = 0; i < pos.count; i++) {
              point
                .fromBufferAttribute(pos, i)
                .applyMatrix4(mesh.matrixWorld)
                .project(camera);
              const u = (point.x + 1) * w * 0.5,
                v = (1 - point.y) * h * 0.5;
              if (u < x || u > x + a || v < y || v > y + b)
                assert.fail([w, index, u - x, v - y].join(","));
            }
          });
          if (turn) continue;
          const hit = new Set();
          for (let i = 1; i < 14; i++)
            for (let j = 1; j < 14; j++)
              hit.add(
                model.pick((x + (i * a) / 14) / w, (y + (j * b) / 14) / h),
              );
          if (index !== 1) assert.deepEqual([...hit].sort(), [-1, 0, 1, 2]);
        }
      }
      model.rotate(5, 10);
      model.reset();
      for (const set of [geometries, materials])
        for (const item of set)
          item.addEventListener("dispose", () => set.delete(item));
      model.dispose();
      assert.equal(geometries.size + materials.size, 0);
    },
  );

test("every walkthrough visits the three illustrated components and points back to the matching section", () => {
  for (const exhibit of exhibits) {
    const { parts, steps, slug } = exhibit;
    assert.ok(steps.length >= 3 && steps.length <= 5, slug);
    assert.deepEqual(
      [...new Set(steps.map((x) => x.part))].sort(),
      [0, 1, 2],
      slug,
    );
    for (const step of steps) {
      assert.ok(step.title && step.body && parts[step.part].anchor);
    }
  }
});

test("the signal follows the projected parts when rotating, resizing, merging and changing direction", () => {
  for (const { topic, steps } of exhibits) {
    let coords;
    const model = cutawayModel(topic, null, (...values) => {
      coords = values;
    });
    for (const [width, height, x, y, w, h] of [
      [1366, 820, 67, 110, 684, 604],
      [390, 844, 20, 80, 350, 402],
      [568, 320, 18, 57, 263, 200],
    ]) {
      model.layout(width, height, x, y, w, h);
      for (const [turn, tilt, split] of [
        [0, 0, true],
        [1, 0.26, true],
        [-3, -0.28, false],
      ]) {
        model.reset();
        model.rotate(turn, tilt);
        let prev = -1;
        for (const { part } of steps) {
          model.configure(part, split, prev);
          assert.equal(model.advance(0.1, true), false);
          assert.equal(coords.length, 4);
          assert.ok(
            coords.every((n) => n >= 0 && n <= 1 && Number.isFinite(n)),
            topic,
          );
          const [a, b, c, d] = coords;
          if (prev === part || prev === -1) {
            assert.equal(a, c);
            assert.equal(b, d);
          } else {
            assert.ok(Math.hypot(a - c, b - d) > 0.001, topic);
            model.configure(prev, split, part);
            model.advance(0.1, true);
            assert.ok(
              Math.hypot(coords[0] - c, coords[1] - d) < 0.08,
              "the selected part only lifts slightly",
            );
          }
          prev = part;
        }
      }
    }
    model.dispose();
  }
});
