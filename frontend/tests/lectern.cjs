const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { installJournal, lecternLens } = require("./.compiled/lectern.js");
const { roomDetail } = require("./.compiled/room-detail.js");
const { roomInterior } = require("./.compiled/room-interior.js");
const { disposeScene, visibleHit } = require("./.compiled/parts.js");
const { entryLens, readingLens } = require("./.compiled/entry-lens.js");
const { entranceYaw } = require("./.compiled/atlas.js");
const site = require("./.compiled/zones.js").zones.find((s) => s.id === "desk");
const leaf = (slug, direction = 1) => ({
  entry: { slug, title: slug, minutes: 7 },
  number: 1,
  direction,
});
const center = (o) => o.getWorldPosition(new T.Vector3());

function mount() {
  const room = roomInterior("desk", new T.Texture());
  room.position.set(site.x, 0.42, site.z);
  room.rotation.y = entranceYaw(site);
  const previous = global.document;
  global.document = {
    createElement() {
      const lines = [];
      const ctx = new Proxy(
        {
          measureText: (s) => ({ width: s.length * 16 }),
          createLinearGradient: () => ({ addColorStop() {} }),
          fillText: (s) => lines.push(s),
        },
        { get: (o, p) => o[p] ?? (() => {}) },
      );
      return { getContext: () => ctx, lines };
    },
  };
  let device;
  try {
    device = installJournal(room, leaf("one"));
  } finally {
    if (previous === undefined) delete global.document;
    else global.document = previous;
  }
  const eye = new T.PerspectiveCamera(68, 1, 0.08, 200);
  const detail = roomDetail(room, "desk", eye);
  const pages = ["journal-author", "journal-article"].map((name) =>
    device.model
      .getObjectByName(name)
      .children.find((o) => o.geometry?.type === "PlaneGeometry"),
  );
  const paper = pages[1].parent.children.find(
    (o) => o !== pages[1] && o.geometry?.type === "PlaneGeometry",
  );
  const view = entryLens(eye, site),
    read = readingLens(site);
  room.updateMatrixWorld(true);
  function enter(aspect, x = 0, z = 1.54, dx = 0, dy = 0) {
    eye.aspect = aspect;
    eye.position.copy(room.localToWorld(new T.Vector3(x, 1.655, z)));
    eye.lookAt(center(device.model));
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
    const optics = lecternLens(eye, device.model, room.quaternion);
    optics.rotate(dx, dy);
    return (progress, focus = 0, frame, article = false, seconds = 0) => {
      const stretch = article
        ? ((0.742 / 0.548) * aspect * frame.width) / frame.height
        : 1;
      device.update(
        progress,
        seconds,
        focus,
        article,
        undefined,
        undefined,
        stretch,
      );
      room.updateMatrixWorld(true);
      return optics.align(
        read(view(1), focus, frame, article),
        progress,
        focus,
        article,
      );
    };
  }
  return { room, device, eye, detail, pages, paper, enter };
}

test("the author and article are selectable on the worktop without blocking the lesson", () => {
  const { room, device, eye, detail, pages, enter } = mount();
  const pointer = new T.Vector2();
  const pick = (v) => {
    v.project(eye);
    return detail.pick(pointer.set(v.x, v.y));
  };
  const ray = new T.Raycaster();
  for (const aspect of [390 / 844, 1, 16 / 9]) {
    const render = enter(aspect);
    for (const panel of room.getObjectByName("print").userData.panels) {
      const p = room.localToWorld(
        new T.Vector3().setFromMatrixPosition(panel.transform),
      );
      assert.equal(pick(p)?.tile, panel.tile);
    }
    const names = ["author", "article"];
    pages.forEach((page, i) => assert.equal(pick(center(page)), names[i]));
    const preview = render(1);
    pages.forEach((page, i) => {
      const p = center(page).project(preview);
      ray.setFromCamera(pointer.set(p.x, p.y), preview);
      assert.equal(
        ray.intersectObject(device.model, true).find(visibleHit).object,
        page,
      );
    });
    device.park();
    room.updateMatrixWorld(true);
  }
  const obstruction = new T.Group();
  const box = new T.Mesh(
    new T.BoxGeometry(0.08, 0.08, 0.08),
    new T.MeshBasicMaterial(),
  );
  obstruction.add(box);
  room.add(obstruction);
  obstruction.position.copy(
    room.worldToLocal(center(pages[1]).lerp(eye.position, 0.55)),
  );
  room.updateMatrixWorld(true);
  assert.equal(pick(center(pages[1])), undefined);
  obstruction.visible = false;
  assert.equal(pick(center(pages[1])), "article");
  disposeScene(room);
});

test("approaching the studio adds no standard program for paper edges or moving links", (t) => {
  const { pavilionLight } = require("./.compiled/pavilion-light.js");
  const { lecternWindow } = require("./.compiled/lectern.js");
  const { room, device, pages, enter } = mount();
  t.after(() => disposeScene(room));
  const lamp = pavilionLight();
  const window = lecternWindow(room);
  lamp.bind(room);
  const surfaces = room.getObjectsByProperty("isMesh", true)
    .filter((mesh) => mesh.material.isMeshStandardMaterial);
  assert.ok(surfaces.includes(room.getObjectByName("paint")));
  assert.ok(surfaces.includes(room.getObjectByName("metal")));
  assert.ok(surfaces.some((mesh) => mesh.parent.name === "Window lectern"));
  const programs = new Set();
  const metals = new Set();
  let seat;
  for (const { geometry, material } of surfaces) {
    const { color, position, normal, finish } = geometry.attributes;
    assert.ok(color.normalized && color.itemSize === 3);
    assert.equal(color.count, position.count);
    assert.equal(normal.count, position.count);
    assert.ok(material.vertexColors && !material.map);
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader, {});
    assert.ok(shader.uniforms.roomLamp);
    const lift = shader.uniforms.lecternLift;
    programs.add(JSON.stringify([
      material.customProgramCacheKey(), shader.vertexShader, shader.fragmentShader,
      material.side, material.transparent, material.flatShading,
    ]));
    if (!finish) {
      assert.equal(lift.value, -1);
      continue;
    }
    assert.equal(lift.value, 0);
    assert.equal(finish.count, position.count);
    assert.match(shader.fragmentShader, /metalnessFactor = surface.x/);
    assert.match(shader.fragmentShader, /stripLight/);
    for (let i = 0; i < finish.count; i++) {
      metals.add(finish.getX(i));
      if (!finish.getZ(i)) continue;
      assert.ok(!seat || seat === geometry, "only the foot receives the shadow");
      seat = geometry;
    }
  }
  assert.equal(programs.size, 1);
  assert.ok(metals.size >= 4 && seat);
  const base = surfaces.find((mesh) => mesh.geometry === seat);
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  base.material.onBeforeCompile(shader, {});
  const lift = shader.uniforms.lecternLift;
  const render = enter(1.5);
  window.detail(true);
  render(0.5);
  assert.equal(lift.value, 1);
  render(0);
  assert.equal(lift.value, 0);
  for (const page of pages) {
    assert.ok(page.material.map.isCanvasTexture && !page.material.vertexColors);
    const block = page.parent.children.find((m) => m.material?.color.getHex() === 0xffe2ae);
    const { color, position } = block.geometry.attributes;
    const tones = new Set();
    for (let i = 0; i < position.count; i++) {
      tones.add(color.getZ(i));
      if (position.getZ(i) > 0.1) assert.equal(color.getZ(i), 1);
      else assert.ok(color.getZ(i) < color.getX(i));
    }
    assert.equal(tones.size, 2);
  }
});

test("both diamonds keep their pin joints on the binding and clear the desk through all poses", () => {
  const { room, device, enter } = mount();
  const pivot = room.getObjectByName("Spine pivot");
  const linkage = room.getObjectByName("Journal pantograph");
  const arms = linkage.children;
  const render = enter(1);
  const end = (arm) => arm.localToWorld(new T.Vector3(0.224, 0, 0));
  function check() {
    for (let i = 0; i < 8; i++) {
      const target = i < 6 ? arms[i + 2] : pivot;
      assert.ok(end(arms[i]).distanceTo(center(target)) < 1e-7);
    }
    for (const mesh of device.model.getObjectsByProperty("isMesh", true)) {
      if (!visibleHit({ object: mesh })) continue;
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 10) {
        const p = room.worldToLocal(
          new T.Vector3()
            .fromBufferAttribute(pos, i)
            .applyMatrix4(mesh.matrixWorld),
        );
        assert.ok(p.y > 0.855);
      }
    }
  }
  for (let i = 0; i <= 24; i++) {
    render(i / 24);
    check();
  }
  for (const article of [false, true]) {
    for (let i = 0; i <= 20; i++) {
      render(1, i / 20, { x: 0.5, y: 0.5, width: 0.92, height: 0.83 }, article);
      check();
    }
  }
  device.park();
  let draws = 0,
    tris = 0;
  device.root.traverseVisible((o) => {
    if (!o.isMesh) return;
    draws++;
    tris +=
      (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
  });
  assert.ok(draws <= 24 && tris <= 4500);
  disposeScene(room);
});

test("interrupted reverse turns park the selected article on the same stand", () => {
  const { room, device, pages, enter } = mount();
  const render = enter(1.5);
  const initial = center(pages[1]);
  const ink = () => pages[1].material.map.image.lines;
  render(1);
  assert.ok(device.book.change(leaf("two"), 0, false));
  render(1, 0, undefined, false, 0.6);
  assert.ok(!device.book.turning && ink().includes("two"));
  assert.ok(device.book.change(leaf("three", -1), 0.7, false));
  render(1, 0, undefined, false, 0.91);
  assert.ok(device.book.turning);
  device.park();
  assert.ok(!device.book.turning && ink().includes("three"));
  assert.ok(initial.distanceTo(center(pages[1])) < 1e-8);
  assert.equal(device.book.change(leaf("four"), 0, true), false);
  assert.ok(!device.book.turning && ink().includes("four"));
  assert.equal(room.getObjectsByProperty("name", "Studio lectern").length, 1);
  disposeScene(room);
});

test("an orbit from either desk corner keeps the moving boards in frame and restores the seat", () => {
  const { room, device, pages, eye, enter } = mount();
  for (const aspect of [16 / 9, 1, 390 / 844]) {
    for (const x of [-1.68, 0.44, 1.68]) {
      for (const drag of [0, 999, -999]) {
        device.park();
        const render = enter(aspect, x, -0.39, drag, -drag);
        const origin = eye.matrixWorld.clone(),
          projection = eye.projectionMatrix.clone();
        for (let i = 0; i <= 30; i++) {
          const camera = render(i / 30);
          if (i < 12) continue;
          for (const page of pages)
            for (const a of [-1, 1])
              for (const b of [-1, 1]) {
                const p = page
                  .localToWorld(new T.Vector3(a * 0.294, b * 0.408, 0))
                  .project(camera);
                assert.ok(
                  Math.abs(p.x) < 0.97 &&
                    Math.abs(p.y) < 0.97 &&
                    Math.abs(p.z) < 1,
                );
              }
        }
        const back = render(0);
        assert.ok(
          back.matrixWorld.elements.every(
            (x, i) => Math.abs(x - origin.elements[i]) < 1e-8,
          ),
        );
        assert.ok(back.projectionMatrix.equals(projection));
        assert.ok(eye.matrixWorld.equals(origin));
      }
    }
  }
  disposeScene(room);
});

test("the actual inked sheet meets the HTML corners after a drag and a resize", () => {
  const { room, device, paper, enter } = mount();
  for (const [w, h, width, x, y] of [
    [1280, 752, 435, 880, 402],
    [390, 844, 343, 195, 448],
    [568, 320, 208, 343, 160],
  ]) {
    const render = enter(w / h, 0.65, 0.45, 80, -50);
    for (const article of [false, true]) {
      const frame = article
        ? { width: 0.92, height: 0.85, x: 0.5, y: 0.5 }
        : {
            width: width / w,
            height: (width * 0.742) / 0.548 / h,
            x: x / w,
            y: y / h,
          };
      const camera = render(1, 1, frame, article);
      assert.ok(paper.visible);
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const p = paper
            .localToWorld(new T.Vector3(a * 0.274, b * 0.371, 0))
            .project(camera);
          assert.ok(
            Math.abs((1 + p.x) * 0.5 - frame.x - a * frame.width * 0.5) * w <
              0.01,
          );
          assert.ok(
            Math.abs((1 - p.y) * 0.5 - frame.y + b * frame.height * 0.5) * h <
              0.01,
          );
        }
      device.park();
    }
  }
  disposeScene(room);
});
