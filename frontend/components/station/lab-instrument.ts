import * as T from "three";
import { box, group, part } from "./parts";
import { finishes } from "./instrument-finishes";
import type { InstrumentSample } from "./instrument-frame";
import { assembleTable } from "./lab-table";
import { flight, layout, type Flight } from "./physics";
import { labExample, labYaw, returnSample, type LabSample } from "./lab-scene";
import { assembleLift } from "./lab-lift";
import { assembly } from "./assembly";
import { assembleBench } from "./lab-bench";

export { benchLens } from "./lab-lift";
const smooth = T.MathUtils.smoothstep;
type Palette = ReturnType<typeof finishes>;

function print(
  parent: T.Group,
  width: number,
  height: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = Math.round((768 * height) / width);
  draw(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return part(
    parent,
    new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({ map }),
    0,
    0,
    0,
  );
}
export function* assembleLabModel(p: T.Group, m: Palette, table?: T.Group) {
  const shot = labExample;
  const stage = group(p, 0, -0.195, 0);
  stage.scale.setScalar(0.112);
  const solve = yield* assembleBench(stage, table);
  const plaque = group(p, 0, -0.302, 0.25);
  box(plaque, m.gold, 0, 0, -0.014, 0.809, 0.129, 0.018);
  print(plaque, 0.79, 0.111, (c) => {
    c.fillStyle = "#102539";
    c.fillRect(0, 0, 768, 110);
    c.font = "bold 49px monospace";
    c.fillStyle = "#fdbe73";
    const seconds = shot.duration.toFixed(2).replace(".", ",");
    c.fillText(
      `${shot.angle}°   /   ${shot.speed} m/s   /   ${seconds} s`,
      14,
      72,
      739,
    );
  });
  const fit = layout(shot);
  return (
    t: number,
    s: number,
    focus = 0,
    _article = false,
    sample?: LabSample,
    reference?: Flight,
  ) => {
    const time = (t * 0.5 + s / shot.duration) % 1;
    const state =
      sample && focus < 1
        ? returnSample(sample, focus, time, reference)
        : sample;
    stage.rotation.y = state ? labYaw - state.yaw : 0;
    if (state) solve(state.f, state.other, state.fit, state.time);
    else
      solve(
        shot,
        reference,
        reference ? layout(shot, reference) : fit,
        time * shot.duration * (1 - focus),
      );
    plaque.visible = focus < 0.93;
    plaque.rotation.x = -focus * Math.PI * 0.49;
    plaque.position.z = 0.25 - focus * 0.185;
  };
}
// Construct just one working instrument on entering the laboratory. It
// belongs to the room and survives closing or cancelling the experiment.
export function installLab(room: T.Group, table?: T.Group) {
  return assembly(assembleLab(room, table)).finish();
}
export function* assembleLab(room: T.Group, table?: T.Group) {
  const { root, model, set } = yield* assembleLift(room);
  yield;
  const animate = yield* assembleLabModel(model, finishes(), table);
  const duration = labExample.duration;
  let reference: Flight | undefined;
  function update(
    t: number,
    seconds: number,
    focus = 0,
    article = false,
    sample?: InstrumentSample,
  ) {
    set(t);
    // A parked board shows the ball at the vertex. On return, bring the
    // live preview smoothly back to that same sample.
    const fraction = (0.5 + seconds / duration) % 1;
    const phase = T.MathUtils.lerp(
      0.5,
      fraction,
      T.MathUtils.smoothstep(t, 0.38, 1),
    );
    const reveal = smooth(t, 0.31, 0.77);
    const other =
      !reference || !reveal
        ? undefined
        : reveal === 1
          ? reference
          : flight(
              T.MathUtils.lerp(labExample.angle, reference.angle, reveal),
              labExample.speed,
            );
    animate(
      phase * 2,
      0,
      focus,
      article,
      typeof sample === "object" && "f" in sample ? sample : undefined,
      other,
    );
  }
  update(0, 0);
  return {
    root,
    model,
    book: null,
    update,
    compare(run?: Flight) {
      reference = run;
    },
  };
}

// Keep partial work under the detached room so cancellation frees the
// etched insert, lift and sights even in the middle of an assembly step.
export function* experiment(room: T.Group, glass?: Uint8Array) {
  const base = new T.Group();
  room.add(base);
  const table = yield* assembleTable(base, glass);
  yield;
  return yield* assembleLab(room, table);
}
