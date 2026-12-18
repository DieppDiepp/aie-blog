const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { wizardChess } = require("./.compiled/wizard-chess");
const { studyPiece } = require("./.compiled/chess-study");
const { chessCamera } = require("./.compiled/chess-camera");
const { chessSession } = require("./.compiled/chess-session");
const { table } = require("./.compiled/chess-place");
const { disposeScene } = require("./.compiled/parts");

const layouts = [
  [1360, 820, { x: 36, y: 36, width: 966, height: 748 }],
  [390, 844, { x: 6, y: 70, width: 378, height: 564 }],
  [568, 320, { x: 5, y: 5, width: 370, height: 310 }],
];
function camera(width, height, yaw) {
  const view = new T.PerspectiveCamera(53, width / height, 0.1, 200);
  view.position.set(
    table.x + 10.4 * Math.sin(yaw),
    2.7,
    table.z + 10.4 * Math.cos(yaw),
  );
  view.lookAt(table.x, 1.05, table.z);
  view.updateMatrixWorld();
  return view;
}
function tableModel() {
  const board = wizardChess();
  board.root.position.set(table.x, 0, table.z);
  board.root.rotation.y = Math.PI / 2;
  board.root.updateMatrixWorld(true);
  return board;
}

test("the flight to either army holds the centre even when the player arrives on the opposite bank", () => {
  const point = new T.Vector3();
  for (const [w, h, field] of layouts)
    for (const side of ["b", "w"])
      for (let j = 0; j < 8; j++) {
        const start = camera(w, h, (j * Math.PI) / 4);
        const lens = chessCamera(start, side);
        let last = start.quaternion.clone();
        for (let i = 0; i <= 100; i++) {
          const view = lens.sample(i / 100, w, h, field);
          point.set(table.x, 1.05, table.z).project(view);
          assert.ok(
            Math.abs(point.x) < 0.46 &&
              Math.abs(point.y) < 0.24 &&
              Math.abs(point.z) < 1,
          );
          assert.ok(last.angleTo(view.quaternion) < 0.097);
          last.copy(view.quaternion);
          if (i > 45) {
            for (const dx of [-1.44, 1.44])
              for (const dz of [-1.44, 1.44]) {
                point.set(table.x + dx, 1.05, table.z + dz).project(view);
                assert.ok(
                  Math.abs(point.x) < 1 && Math.abs(point.y) < 1,
                  "clipped board " + w + " " + side + " " + j + " " + i,
                );
              }
          }
        }
        const exit = lens.sample(0, w, h, field);
        assert.deepEqual(exit.matrixWorld, start.matrixWorld);
        assert.deepEqual(exit.projectionMatrix, start.projectionMatrix);
      }
});

test("all 32 live miniatures stay in the inspection field and return to the identical square and heading", () => {
  const board = tableModel(),
    study = studyPiece(board);
  const box = new T.Box3(),
    clip = new T.Matrix4();
  const map = board.shade.map.image.data;
  const start = map.slice();
  for (const [w, h, field] of layouts)
    for (const side of ["b", "w"]) {
      const lens = chessCamera(camera(w, h, 1.57), side);
      for (const actor of board.pieces) {
        const square = actor.userData.square,
          origin = actor.position.clone(),
          home = actor.rotation.y;
        const geometry = actor.children[0].geometry;
        assert.deepEqual(study.start(square, side === "w"), {
          square,
          code: actor.userData.piece,
        });
        assert.equal(study.start("a1", true), undefined);
        for (let i = 0; i <= 40; i++) {
          const focus = study.tick(i ? 25 : 0, false);
          const view = lens.sample(1, w, h, field, focus);
          clip
            .multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse)
            .multiply(actor.matrixWorld);
          box.copy(geometry.boundingBox).applyMatrix4(clip);
          assert.ok(
            ((1 + box.min.x) * w) / 2 > field.x &&
              ((1 + box.max.x) * w) / 2 < field.x + field.width,
            "x " + square,
          );
          assert.ok(
            ((1 - box.max.y) * h) / 2 > field.y &&
              ((1 - box.min.y) * h) / 2 < field.y + field.height,
            "y " + square,
          );
          assert.equal(actor.position.x, origin.x);
          assert.equal(actor.position.z, origin.z);
        }
        assert.ok(study.active && !study.moving && actor.position.y > 2.2);
        assert.notDeepEqual(map, start);
        const yaw = actor.rotation.y;
        study.rotate(2 * Math.PI + 0.58);
        study.tick(0, false);
        assert.ok(
          Math.abs(Math.sin(actor.rotation.y) - Math.sin(yaw + 0.58)) < 1e-6,
        );
        study.restore();
        for (let j = 0; j < 11; j++) study.tick(70, false);
        assert.ok(!study.active && !study.moving);
        assert.deepEqual(actor.position, origin);
        assert.equal(actor.rotation.y, home);
        assert.equal(actor.children[0].geometry, geometry);
        assert.deepEqual(map, start);
      }
    }
  assert.equal(
    board.root.children.filter((g) => g.name === "Chess astrolabe").length,
    1,
  );
});

test("a shadow leaves an empty square, follows a castling rook and releases its texture", () => {
  const board = tableModel();
  const { map } = board.shade;
  const pixel = (file, rank) => {
    const x = Math.floor((0.5 + ((file - 4.5) * 0.36) / 3) * 128);
    const y = Math.floor((0.5 + ((4.5 - rank) * 0.36) / 3) * 128);
    return map.image.data[x + 128 * y];
  };
  board.setPosition("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  assert.equal(pixel(8, 1), 255);
  board.move("e1", "g1", 1);
  assert.equal(pixel(8, 1), 0);
  assert.equal(pixel(5, 1), 0);
  assert.equal(pixel(6, 1), 255);
  assert.equal(pixel(7, 1), 255);
  let disposed = 0;
  map.addEventListener("dispose", () => disposed++);
  disposeScene(board.root);
  assert.equal(disposed, 1);
});

test("inspection never plays a chess move, preserves a live selection and lets a close interrupt the lift", async () => {
  const scene = new T.Scene(),
    origin = camera(800, 600, 1.57);
  let state = null,
    lastView;
  const renderer = {
    render(s, c) {
      s.updateMatrixWorld(true);
      lastView = c;
    },
  };
  const session = chessSession(
    scene,
    origin,
    { play() {} },
    () => {},
    (s) => (state = s),
    (err) => assert.ok(!err),
  );
  const ctl = session.controls;
  session.enter("w");
  ctl.resize({ x: 0, y: 0, width: 800, height: 600 });
  await new Promise((r) => setImmediate(r));
  const render = (reduce = false) =>
    session.render(renderer, 50, 800, 600, reduce);
  render(true);
  ctl.play("e2");
  assert.equal(state.selected, "e2");
  const pawn = scene
    .getObjectsByProperty("isGroup", true)
    .find((o) => o.userData.square === "e2");
  const p = pawn.getWorldPosition(new T.Vector3()).project(lastView);
  assert.equal(ctl.inspect("e4"), undefined);
  assert.equal(ctl.inspect(p).code, "P");
  assert.equal(render(true), false);
  assert.ok(pawn.position.y > 2);
  ctl.play("e4");
  ctl.level(3);
  ctl.restart();
  ctl.undo();
  ctl.turn(0.4);
  render(true);
  assert.deepEqual(state.moves, []);
  assert.equal(state.level, 1);
  assert.equal(state.selected, "e2");
  ctl.lower();
  render(true);
  assert.equal(pawn.position.y, 1.05);
  assert.equal(ctl.inspect("e8").code, "k");
  for (let i = 0; i < 7; i++) render();
  ctl.leave();
  for (let i = 0; i < 40 && session.active; i++) render();
  assert.ok(!session.active);
  assert.equal(state, null);
  assert.equal(scene.getObjectByName("Chess astrolabe").visible, false);
  assert.deepEqual(lastView.matrixWorld, origin.matrixWorld);
  session.dispose();
  disposeScene(scene);
});
