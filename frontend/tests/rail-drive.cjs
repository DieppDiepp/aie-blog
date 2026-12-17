const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { telescopes } = require("./.compiled/telescopes");
const { poseAt } = require("./.compiled/extraction");
const { ArchiveView } = require("./.compiled/archive-view");
const close = (a, b) => assert.ok(Math.abs(a - b) < 2e-6, a + " != " + b);
function build() {
  const scene = new T.Scene();
  const slide = telescopes(scene);
  const [rails, fixed, middle, fast, knee, stays, wheels, cleats] =
    scene.children;
  return {
    scene,
    slide,
    rails,
    fixed,
    middle,
    fast,
    knee,
    stays,
    wheels,
    cleats,
  };
}
function transform(mesh, i) {
  const m = new T.Matrix4();
  mesh.getMatrixAt(i, m);
  return m;
}

test("the inner belt is stationary and the outer run advances at carriage speed around both idlers", () => {
  const { slide, middle, fast, wheels, cleats } = build();
  let previous;
  for (let n = 0; n <= 230; n++) {
    slide(5.24 + 0.01 * n);
    close(middle.position.z, 4.84 + 0.005 * n);
    close(fast.position.z, 4.84 + 0.01 * n);
    const frame = [];
    for (let j = 0; j < 2; j++) {
      const s = j ? 1 : -1;
      const rear = transform(wheels, 2 * j).elements[14],
        front = transform(wheels, 2 * j + 1).elements[14];
      close(front - rear, 1.254);
      // The jaws must never wrap around a corner.
      for (const z of [4.745, fast.position.z - 1.245])
        assert.ok(rear + 0.051 < z && z < front - 0.051);
      for (const i of [2 * j, 2 * j + 1]) {
        const m = transform(wheels, i).elements;
        close(m[12], s * 0.59);
        close(m[0], Math.cos((n * 0.005) / 0.04));
        close(m[8], -s * Math.sin((n * 0.005) / 0.04));
      }
      let inside = 0,
        outside = 0;
      for (
        let i = (j * cleats.count) / 2;
        i < ((j + 1) * cleats.count) / 2;
        i++
      ) {
        const e = transform(cleats, i).elements;
        const x = e[12],
          z = e[14];
        const dx = x - s * 0.59,
          dz = z - T.MathUtils.clamp(z, rear, front);
        close(Math.hypot(dx, dz), 0.04);
        // A local Z edge is always tangent, including at the return.
        close(dx * e[8] + dz * e[10], 0);
        const straight = z > rear && z < front;
        const inner = x * s < 0.59;
        if (straight) {
          if (inner) inside++;
          else outside++;
          if (previous?.[i].straight)
            close(z - previous[i].z, inner ? 0 : 0.01);
        }
        frame.push({ straight, z });
      }
      assert.ok(inside >= 10 && outside >= 10);
    }
    previous = frame;
  }
});

test("the folding stays meet the same cross shaft and the retracted drive clears both spinning tiers", () => {
  const { scene, slide, knee, stays } = build();
  for (let ms = 1260; ms <= 2030; ms += 10) {
    const { tray } = poseAt(ms);
    slide(tray);
    for (let i = 0; i < 4; i++) {
      const m = transform(stays, i);
      const pivot = new T.Vector3().setFromMatrixPosition(m);
      const end = new T.Vector3(0, 0, 1.45).applyMatrix4(m);
      close(pivot.y, -1.39);
      close(pivot.z, i < 2 ? 4.7 : tray - 0.03);
      close(pivot.distanceTo(end), 1.45);
      close(end.z, knee.position.z);
      close(end.y, knee.position.y);
      assert.ok(Math.abs(end.x) < 0.47);
    }
  }
  slide(5.24);
  scene.updateMatrixWorld(true);
  const p = new T.Vector3(),
    m = new T.Matrix4();
  scene.traverseVisible((o) => {
    if (!o.isMesh) return;
    const verts = o.geometry.attributes.position;
    for (let i = 0; i < o.count; i++) {
      if (o.isInstancedMesh) o.getMatrixAt(i, m);
      else m.identity();
      for (let j = 0; j < verts.count; j++) {
        p.fromBufferAttribute(verts, j)
          .applyMatrix4(m)
          .applyMatrix4(o.matrixWorld);
        if (Math.hypot(p.x, p.z) < 4.46)
          assert.ok(
            p.y >= -1.251 && p.y <= -1.169,
            "spinning rim at " + p.toArray(),
          );
      }
    }
  });
});

test("the knee is in view below the card as the lower braces straighten on desktop and mobile", () => {
  const { slide, knee } = build();
  for (const aspect of [320 / 844, 390 / 844, 1, 1366 / 820, 844 / 390]) {
    const view = new ArchiveView(),
      c = new T.PerspectiveCamera(39, aspect, 0.1, 200);
    for (let ms = 1840; ms <= 2220; ms += 10) {
      const p = poseAt(ms);
      slide(p.tray);
      view.frame(c, p.display, 0, true, p.dolly, p);
      c.updateMatrixWorld();
      const foot = knee.position
        .clone()
        .add(new T.Vector3(-0.489, 0, 0))
        .project(c);
      const card = new T.Vector3(0, 0, p.card).project(c);
      assert.ok(
        Math.abs(foot.x) < 0.8 &&
          foot.y > -0.74 &&
          foot.y < card.y - 0.35 &&
          Math.abs(foot.z) < 1,
      );
    }
  }
});

test("a direct seek reconstructs the drive with bounded batches and no new upload during a pause", () => {
  const { scene, slide } = build();
  const instances = scene.children.filter((o) => o.isInstancedMesh);
  let draws = 0,
    triangles = 0;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    draws++;
    triangles +=
      (o.count *
        (o.geometry.index?.count ?? o.geometry.attributes.position.count)) /
      3;
  });
  assert.ok(
    draws <= 8 && triangles <= 5500,
    draws + " draws, " + triangles + " triangles",
  );
  function seek(ms) {
    slide(poseAt(ms).tray);
    scene.updateMatrixWorld(true);
    return scene.children.map((o) =>
      o.isInstancedMesh
        ? o.instanceMatrix.array.slice()
        : o.matrixWorld.toArray(),
    );
  }
  const frames = [0, 1300, 1510, 1690, 1810, 1970, 3000].map((t) => [
    t,
    seek(t),
  ]);
  for (const [t, frame] of frames.reverse()) {
    assert.deepEqual(seek(t), frame);
    const versions = instances.map((o) => o.instanceMatrix.version);
    seek(t);
    assert.deepEqual(
      instances.map((o) => o.instanceMatrix.version),
      versions,
    );
  }
});
