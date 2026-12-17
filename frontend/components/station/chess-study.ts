import * as T from "three";
import type { Square } from "chess.js";
import type { wizardChess } from "./wizard-chess";
import { bake, box, drum, group, lit, metal, part } from "./parts";

type Board = ReturnType<typeof wizardChess>;
export type Specimen = { square: Square; code: string };
export type Focus = { center: T.Vector3; height: number; approach: number };
const tau = Math.PI * 2;
const smooth = T.MathUtils.smootherstep;

// A dial of dark enamel behind the miniature shades it from the skyline.
// Build this once on first inspection and reuse the live board's lighting.
function mounting(root: T.Group) {
  const frame = group(root),
    base = group(frame),
    dial = group(frame);
  const gilded = metal(0xd69a48, 0.74, 0.31);
  gilded.emissive.setHex(0x653b12);
  const dark = metal(0x162334, 0.41, 0.49);
  const light = lit(0xfad994);
  drum(base, dark, 0, -0.019, 0, 0.15, 0.036, 36);
  drum(base, gilded, 0, -0.033, 0, 0.152, 0.008, 36);
  drum(base, light, 0, -0.004, 0, 0.151, 0.004, 36);
  bake(base, "compact");
  drum(dial, dark, 0, 0, -0.025, 0.71, 0.038, 80).rotation.x = Math.PI / 2;
  // A backlit enamel face keeps the obsidian side legible at night.
  const backlight = new T.MeshBasicMaterial({ vertexColors: true });
  const disk = new T.RingGeometry(0, 0.706, 80, 16);
  const face = disk.attributes.position;
  const colours = new T.Uint8BufferAttribute(
    new Uint8Array(face.count * 3),
    3,
    true,
  );
  const sky = new T.Color(0x669cac),
    ink = new T.Color(0x0b1929),
    tone = new T.Color();
  for (let i = 0; i < face.count; i++) {
    const r = Math.hypot(face.getX(i), face.getY(i));
    tone.copy(sky).lerp(ink, T.MathUtils.smoothstep(r, 0.06, 0.42));
    if (r > 0.37 && r < 0.43) tone.multiplyScalar(1.5);
    colours.setXYZ(i, tone.r, tone.g, tone.b);
  }
  disk.setAttribute("color", colours);
  part(dial, disk, backlight, 0, 0, -0.004);
  for (const [radius, width] of [
    [0.263, 0.002],
    [0.287, 0.001],
    [0.384, 0.004],
    [0.411, 0.002],
    [0.52, 0.002],
    [0.69, 0.011],
  ]) {
    part(dial, new T.RingGeometry(radius - width, radius, 80), gilded, 0, 0, 0);
  }
  for (let i = 0; i < 60; i++) {
    const hand = group(dial);
    hand.rotation.z = (tau * i) / 60;
    const major = i % 5 === 0;
    box(
      hand,
      major ? light : gilded,
      0,
      0.366,
      0,
      major ? 0.004 : 0.0017,
      major ? 0.024 : 0.011,
      0.002,
    );
    if (major) {
      part(hand, new T.OctahedronGeometry(0.012), light, 0, 0.317, 0).scale.y =
        1.9;
      box(hand, gilded, 0, 0.466, 0, 0.0018, 0.088, 0.002);
      part(hand, new T.OctahedronGeometry(0.028), gilded, 0, 0.545, 0).scale.y =
        1.5;
    }
  }
  bake(dial, "compact");
  frame.name = "Chess astrolabe";
  frame.visible = false;
  return { frame, dial, backlight };
}

// Raise the original piece straight above its square. The board never
// receives a move or a replacement model during this gesture.
export function studyPiece(board: Board) {
  let mount: ReturnType<typeof mounting> | undefined;
  let actor: T.Group | undefined;
  const focus: Focus = { center: new T.Vector3(), height: 0, approach: 0 };
  let home = 0,
    ground = 0,
    turn = 0,
    facing = 0,
    step = 0,
    closing = false;
  function start(square: Square, white: boolean) {
    if (actor) return;
    const piece = board.pieces.find((p) => p.userData.square === square);
    if (!piece) return;
    actor = piece;
    const g = (piece.children[0] as T.Mesh).geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    focus.height = g.boundingBox!.max.y;
    ground = piece.position.y;
    home = piece.rotation.y;
    facing = white ? 0 : Math.PI;
    const offset =
      facing -
      home -
      (piece.userData.piece.toLowerCase() === "n" ? 0.81 : 0.31);
    turn = Math.atan2(Math.sin(offset), Math.cos(offset));
    step = 0;
    closing = false;
    mount ??= mounting(board.root);
    mount.frame.rotation.y = facing;
    mount.backlight.color.setScalar(
      piece.userData.piece === piece.userData.piece.toLowerCase() ? 1 : 0.39,
    );
    return { square, code: piece.userData.piece } as Specimen;
  }
  function reset() {
    if (!actor || !mount) return;
    actor.position.y = ground;
    actor.rotation.y = home;
    actor = undefined;
    mount.frame.visible = false;
    board.shade.update(board.pieces);
  }
  function restore() {
    if (!actor || closing) return;
    if (step === 1) turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    closing = true;
  }
  function tick(ms: number, reduce: boolean) {
    if (!actor || !mount) return;
    const old = step;
    step = T.MathUtils.clamp(
      step +
        (closing ? -1 : 1) *
          (reduce ? 1 : Math.max(0, Math.min(80, ms)) / (closing ? 740 : 980)),
      0,
      1,
    );
    if (!step && closing) {
      reset();
      return;
    }
    const lift = smooth(step, 0, 0.78);
    const height = ground + 1.32 * lift;
    actor.position.y = height;
    actor.rotation.y = home + turn * smooth(step, 0.05, 0.94);
    if (old !== step && Math.min(old, step) < 0.45)
      board.shade.update(board.pieces);
    const { frame, dial } = mount;
    frame.position.copy(actor.position);
    frame.visible = lift > 0.03;
    const open = smooth(step, 0.48, 0.945);
    dial.visible = open > 0;
    dial.position.set(0, focus.height / 2 - 0.09, -0.45);
    dial.rotation.x = -0.2;
    dial.rotation.z = (1 - open) * 0.62;
    dial.scale.setScalar(open);
    actor.getWorldPosition(focus.center);
    focus.center.y += focus.height / 2;
    focus.approach = smooth(step, 0.06, 1);
    return focus;
  }
  function rotate(radians: number) {
    if (!actor || closing || step !== 1 || !Number.isFinite(radians)) return;
    turn += radians;
  }
  return {
    start,
    reset,
    restore,
    tick,
    rotate,
    get active() {
      return !!actor;
    },
    get moving() {
      return !!actor && (step < 1 || closing);
    },
  };
}
