import * as T from "three";
import { loader } from "./loader";
import { telescope } from "./astronomy/dome";
import {
  bake,
  box,
  drum,
  group,
  lit,
  metal,
  part,
  radial,
  ring,
} from "./parts";
import { flight, layout, type Flight } from "./physics";
import { labExample, labYaw, returnSample, type LabSample } from "./lab-scene";
import { assembleLift } from "./lab-lift";
import { assembly } from "./assembly";
import { assembleBench } from "./lab-bench";
import type { InstrumentSample } from "./instrument-frame";
import { journal, type Leaf } from "./journal";
import { zones } from "./zones";
import { deployedReach, focusDepth, type Pavilion } from "./entry-lens";

const smooth = T.MathUtils.smoothstep;
function glass(
  parent: T.Group,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  r: number,
) {
  return part(parent, new T.SphereGeometry(r, 28, 18), mat, x, y, z);
}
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
export function finishes() {
  return {
    blue: metal(0x18314a, 0.38, 0.29),
    dark: metal(0x101d2a, 0.38, 0.44),
    gold: metal(0xe5963c, 0.6, 0.26),
    ivory: metal(0xffe2ae, 0.18, 0.38),
    milk: lit(0xffedb7),
    cyan: lit(0x8bfaff),
    red: metal(0xed4512, 0.27, 0.25),
    teal: metal(0x128698, 0.24, 0.27),
    amber: lit(0xff9024),
  };
}
type Palette = ReturnType<typeof finishes>;

// Bolted to the door (or telescope), the carriage passes through two
// concentric collars. Its face splits out of the way of the instrument.
function rail(root: T.Group, m: Palette, id: Pavilion) {
  const sky = id === "sky";
  const head = group(root);
  const face = group(head);
  face.rotation.x = Math.PI / 2;
  // An open bore gives the full-size carriage a place to park. The
  // graduations stay on the rim while the back wall recedes behind them.
  const sleeve = new T.CylinderGeometry(0.665, 0.655, 0.65, 64, 1, true);
  const liner = metal(0x424252, 0.68, 0.34);
  liner.side = T.DoubleSide;
  part(face, sleeve, liner, 0, -0.32, 0);
  part(face, new T.RingGeometry(0.664, 0.9, 80), m.dark, 0, 0, 0).rotation.x =
    -Math.PI / 2;
  part(
    face,
    new T.CylinderGeometry(0.9, 0.86, 0.65, 64, 1, true),
    m.blue,
    0,
    -0.32,
    0,
  );
  const back = group(face, 0, -0.644, 0);
  drum(back, lit(0x071226), 0, 0, 0, 0.658, 0.01, 64);
  for (const r of [0.83, 0.89]) ring(face, m.gold, r, 0.014, 0.016);
  ring(face, m.gold, 0.661, 0.01, 0.009);
  ring(face, m.amber, 0.644, -0.078, 0.007);
  ring(face, m.gold, 0.642, -0.47, 0.011);
  radial(face, 24, (g, i) => {
    box(g, m.dark, 0, -0.318, 0.65, 0.081, 0.619, 0.047);
    box(g, i % 3 ? m.gold : m.milk, 0, -0.258, 0.623, 0.012, 0.35, 0.009);
  });
  ring(face, sky ? m.cyan : m.milk, 0.785, 0.013, 0.006);
  radial(face, 72, (g, i) => {
    part(
      g,
      new T.PlaneGeometry(0.007, i % 6 ? 0.022 : 0.063),
      i % 6 ? m.gold : m.milk,
      0,
      0.021,
      0.713,
    ).rotation.x = -Math.PI / 2;
  });
  if (id === "lab") {
    // Graduated backplate in the same plane as the clockwork dial.
    const grid = lit(0x10314c);
    for (let n = -7; n <= 7; n++) {
      const edge = Math.sqrt(0.647 * 0.647 - (n * 0.082) ** 2);
      box(back, grid, n * 0.082, 0.018, 0, 0.002, 0.001, edge * 2);
      box(back, grid, 0, 0.018, n * 0.082, edge * 2, 0.001, 0.002);
      if (n % 2 === 0) {
        box(back, m.gold, n * 0.082, 0.02, -edge, 0.023, 0.002, 0.004);
        box(back, m.gold, -edge, 0.02, n * 0.082, 0.004, 0.002, 0.023);
      }
    }
  }
  if (sky)
    for (let i = 0; i < 135; i++) {
      const r = 0.635 * Math.sqrt((i + 1) / 136);
      const w = i % 5 ? 0.003 : 0.007;
      part(
        back,
        new T.PlaneGeometry(w, w),
        i % 7 ? m.milk : m.cyan,
        Math.sin(2.4 * i) * r,
        0.02,
        Math.cos(2.4 * i) * r,
      ).rotation.x = -Math.PI / 2;
    }
  bake(face, "compact");
  return head;
}

function guides(head: T.Group, m: Palette, id: Pavilion) {
  const slide = group(head);
  const fork = group(slide);
  fork.name = "carriage";
  const gap =
    id === "desk" ? 0.47 : id === "lab" ? 0.37 : id === "plaza" ? 0.36 : 0.51;
  const spacing = id === "desk" ? 0.36 : 0.28;
  const load = loader(head, gap, spacing);
  for (const s of [-1, 1]) {
    const x = s * spacing;
    box(fork, m.dark, x, -gap, -0.416, 0.083, 0.09, 0.864);
    box(fork, m.gold, x, -gap + 0.051, -0.427, 0.046, 0.014, 0.823);
    box(fork, m.cyan, x, -gap + 0.06, -0.397, 0.011, 0.006, 0.742);
    for (const z of [-0.67, -0.41, -0.15]) {
      box(fork, m.blue, x, -gap, z, 0.103, 0.106, 0.035);
    }
    box(fork, m.gold, x, -gap, 0, 0.106, 0.119, 0.061);
    box(fork, m.milk, x, -gap, 0.034, 0.059, 0.015, 0.012);
  }
  box(fork, m.blue, 0, -gap, 0, spacing * 2, 0.091, 0.06);
  drum(fork, m.gold, 0, -gap + 0.039, 0, 0.155, 0.091);
  ring(fork, m.cyan, 0.155, -gap + 0.054, 0.007);
  if (id === "sky") {
    drum(fork, m.dark, 0, -0.383, 0, 0.12, 0.1);
    ring(fork, m.milk, 0.115, -0.338, 0.009);
  } else if (id === "plaza") drum(fork, m.gold, 0, -0.238, 0, 0.11, 0.119);
  else if (id === "lab") drum(fork, m.dark, 0, -0.255, 0, 0.114, 0.107);
  bake(fork, "compact");
  return (t: number, focus: number, feed: number) => {
    const extend = smooth(t, 0.077, 0.621);
    const retract = id === "sky" ? 0.83 * smooth(focus, 0.08, 0.97) : 0;
    // The hub backs into its socket as the star chart unfolds.
    head.position.z = 0.705 - 0.94 * (1 - extend) - retract;
    // Once behind the expanded opaque star field the carriage and its
    // arms can be culled as a unit, including the return trip.
    head.visible = !(id === "sky" && focus >= 0.94);
    const z = T.MathUtils.lerp(
      -0.35,
      deployedReach - 0.705,
      smooth(t, 0.38, 0.941),
    );
    slide.position.z = z;
    load(t, focus, z, feed);
    return head.position.z + retract + z;
  };
}
function* assembleLabModel(p: T.Group, m: Palette, table?: T.Group) {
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

function plazaModel(p: T.Group, m: Palette) {
  const deck = group(p);
  deck.rotation.x = 0.43;
  drum(deck, m.blue, 0, -0.21, 0, 0.77, 0.08);
  for (let i = 1; i <= 8; i++)
    ring(deck, i % 2 ? m.teal : m.gold, i * 0.094, -0.164, 0.005);
  radial(deck, 24, (g) => box(g, m.gold, 0, -0.16, 0.41, 0.006, 0.007, 0.611));
  bake(deck, "compact");
  const blocks = zones.map(({ x, z, radius, id }) => {
    const building = group(deck, x * 0.033, -0.145, z * 0.033);
    const tall = id === "core";
    const r = radius * 0.029;
    drum(building, m.ivory, 0, 0.09, 0, r, 0.18, 24);
    for (const y of [0.02, 0.087, 0.174]) ring(building, m.gold, r, y, 0.014);
    if (tall) {
      drum(building, m.teal, 0, 0.255, 0, r * 0.68, 0.35);
      for (let i = 0; i < 5; i++)
        ring(building, m.gold, r * 0.75, 0.21 + i * 0.05, 0.009);
      glass(building, m.amber, 0, 0.48, 0, 0.086);
    } else
      glass(building, id === "plaza" ? m.teal : m.red, 0, 0.167, 0, r * 0.88);
    bake(building, "compact");
    return building;
  });
  return (t: number, s: number) => {
    deck.rotation.y = (1 - t) * 1.3 + s * 0.14;
    blocks.forEach(
      (b, i) =>
        (b.scale.y = 0.02 + 0.98 * smooth(t, i * 0.08, 0.65 + i * 0.08)),
    );
  };
}

// All parts belong to this assembly. No shared materials with the plaza.
// Building only the selected instrument keeps the normal walk budget intact.
export function instrument(id: Pavilion, entry?: Leaf, topicCount = 6) {
  const root = new T.Group();
  const m = finishes();
  const tracks = guides(rail(root, m, id), m, id);
  const cradle = group(root);
  const model = group(cradle);
  const book = id === "desk" ? journal(model, m, entry) : null;
  const scope = id === "sky" ? telescope(model, cradle, topicCount) : null;
  const animate:
    | ((
        t: number,
        s: number,
        focus: number,
        article: boolean,
        sample?: LabSample,
      ) => void)
    | undefined =
    id === "lab"
      ? assembly(assembleLabModel(model, m)).finish()
      : id === "plaza"
        ? plazaModel(model, m)
        : undefined;
  const forward = new T.Quaternion();
  let yaw = 0,
    pitch = 0;
  return {
    root,
    model,
    book,
    rotate(dx: number, dy: number) {
      yaw += dx * 0.009;
      pitch = T.MathUtils.clamp(pitch + dy * 0.008, -0.65, 0.68);
    },
    update(
      t: number,
      seconds: number,
      focus = 0,
      article = false,
      sample?: InstrumentSample,
      outer = 4,
      pageScale = 1,
    ) {
      root.visible = t > 0.06;
      const lift = smooth(t, 0.37, 0.94);
      cradle.position.z =
        tracks(
          t,
          focus,
          ((0.083 * Math.sin(yaw * 2) + 0.046 * Math.sin(pitch * 3)) *
            (1 - focus) +
            (book?.feed(seconds) ?? 0) +
            0.071 * Math.sin(focus * Math.PI * 2)) *
            lift,
        ) + (id === "desk" ? 0 : focusDepth[id] * focus);
      cradle.visible = t > 0.246;
      model.rotation.set(
        pitch,
        yaw + (1 - lift) * (id === "desk" ? -0.43 : -0.76),
        0,
        "YXZ",
      );
      if (focus) model.quaternion.slerp(forward, focus);
      if (book)
        book.animate(
          smooth(t, 0.48, 1),
          seconds,
          focus,
          article,
          typeof sample === "object" && "turn" in sample ? sample : undefined,
          pageScale,
        );
      else if (scope)
        scope(
          seconds,
          focus,
          typeof sample === "number" ? sample : undefined,
          outer,
        );
      else
        animate?.(
          smooth(t, 0.48, 1),
          seconds,
          focus,
          article,
          typeof sample === "object" && "f" in sample ? sample : undefined,
        );
    },
  };
}
