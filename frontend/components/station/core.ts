import type { StationSound } from "./sound";
import * as T from "three";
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
import { spines, type Entry } from "./zones";

const ease = (x: number) => T.MathUtils.smootherstep(x, 0, 1);
function engraving() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 680;
  const ctx = canvas.getContext("2d")!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  function write(entry: Entry, index: number) {
    const fill = ctx.createLinearGradient(0, 0, 460, 680);
    fill.addColorStop(0, "#ffae28");
    fill.addColorStop(0.34, "#8f3c06");
    fill.addColorStop(0.77, "#d5670d");
    fill.addColorStop(1, "#ffb72f");
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 512, 680);
    ctx.strokeStyle = "#ffebba";
    ctx.lineWidth = 3;
    ctx.strokeRect(11, 11, 490, 658);
    ctx.fillStyle = "white";
    ctx.font = "bold 25px monospace";
    ctx.fillText("AIE / " + String(index + 1).padStart(2, "0"), 46, 94);
    ctx.font = "bold 73px sans-serif";
    ctx.fillText(spines[entry.slug] || "AIE", 43, 180, 416);
    ctx.lineWidth = 2.5;
    for (let j = 0; j < 3; j++) {
      ctx.save();
      ctx.translate(255, 298 + j * 77);
      ctx.fillStyle = "#c86a14";
      ctx.beginPath();
      for (const [x, y] of [
        [0, -60],
        [158, 0],
        [158, 48],
        [0, 112],
        [-158, 48],
        [-158, 0],
        [0, -60],
      ])
        ctx.lineTo(x, y);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-158, 0);
      ctx.lineTo(0, 62);
      ctx.lineTo(158, 0);
      ctx.moveTo(0, 62);
      ctx.lineTo(0, 112);
      for (let k = 1; k < 15; k++) {
        ctx.moveTo(-158 + k * 11, 7 + k * 4.3);
        ctx.lineTo(-158 + k * 11, 41 + k * 4.3);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = "#ffefbd";
    ctx.font = "bold 21px monospace";
    ctx.fillText("///   KNOWLEDGE STATION", 46, 627);
    texture.needsUpdate = true;
  }
  return { texture, write };
}

export function archive(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  sound: StationSound,
) {
  const steel = metal(0x39404b, 0.76),
    ivory = metal(0xffefd6),
    dark = metal(0x181c22),
    copper = metal(0xc77935, 0.76, 0.26),
    gold = metal(0xffb655, 0.76, 0.23);
  const orange = metal(0xf0580c),
    amber = lit(0xffa32e),
    strip = lit(0xffe3a7),
    white = lit(0xe0eeff);
  scene.background = new T.Color(0x1c222c);
  scene.fog = new T.FogExp2(0x243140, 0.032);
  const room = group(scene);
  radial(room, 24, (g) => {
    box(g, steel, 0, 0, 15, 3.96, 32, 0.6);
    box(g, ivory, 1.84, 0, 14.25, 0.27, 30, 0.65);
    for (let i = -3; i <= 3; i++) {
      box(g, dark, 0, i * 4, 14.5, 3.3, 2, 0.2);
      box(g, white, 0, i * 4 + 0.96, 14.25, 2.65, 0.08, 0.12);
      for (let j = -1; j < 2; j++)
        box(g, copper, j * 1.2, i * 4, 14.1, 0.05, 2, 0.15);
    }
  });
  for (let i = -3; i < 4; i++) {
    ring(room, steel, 13.8, i * 4 - 1.5, 0.48);
    ring(room, amber, 13.33, i * 4 - 1.48, 0.04);
  }
  room.scale.set(1.9, 1, 1.9);
  const base = group(scene);
  drum(base, amber, 0, 0, 0, 0.54, 26);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const r = 3.22 - i * 0.46;
      drum(base, copper, 0, s * (4.08 + i * 0.63), 0, r, 0.29);
      ring(base, gold, r, s * (4.12 + i * 0.63), 0.06);
      ring(base, strip, r - 0.14, s * (4.26 + i * 0.63), 0.04);
    }
    drum(base, steel, 0, s * 8.7, 0, 2.85, 1.4);
    ring(base, ivory, 2.89, 8.65 * s, 0.47);
    ring(base, amber, 2.91, 8.08 * s, 0.08);
    radial(base, 32, (g, k) => {
      const r = 3.34 + (k % 3) * 0.16;
      const path = new T.CatmullRomCurve3(
        [
          [1, 4],
          [r, 4.3],
          [r, 5.4],
          [1.4, 6.5],
          [1.4, 7.5],
          [2.4, 8.2],
          [2.4, 10.6],
          [5, 13],
        ].map(([z, y]) => new T.Vector3(0, y * s, z)),
      );
      part(
        g,
        new T.TubeGeometry(path, 32, 0.105, 7, false),
        k % 4 ? gold : dark,
        0,
        0,
        0,
      );
      drum(g, copper, 0, 0, 1, 0.04, 8, 6);
    });
  }
  bake(room);
  bake(base);
  const rack = group(scene);
  for (const tier of [-2.42, 0, 2.42]) {
    for (const s of [-1, 1]) {
      const y = tier + s * 1.05;
      drum(rack, steel, 0, y, 0, 4.45, 0.21, 80);
      ring(rack, copper, 4.44, y, 0.065);
      ring(rack, strip, 4.43, y + s * 0.1, 0.018);
    }
    radial(rack, 32, (g, i) => {
      if (tier === 0 && i === 0) return;
      box(g, dark, 0, tier, 3.8, 0.74, 1.77, 1);
      box(g, ivory, 0, tier, 4.32, 0.69, 1.72, 0.08);
      box(g, steel, 0, tier + 0.18, 4.38, 0.58, 1.17, 0.06);
      box(
        g,
        i % 3 === 0 ? strip : amber,
        0,
        tier + 0.57,
        4.42,
        0.36,
        0.042,
        0.03,
      );
      box(g, orange, 0, tier - 0.53, 4.43, 0.37, 0.29, 0.15);
      for (let j = 0; j < 3; j++)
        box(
          g,
          copper,
          -0.15 + j * 0.15,
          tier + 0.08,
          4.42,
          0.066,
          0.3,
          0.03,
        ).rotation.z = -0.38;
    });
  }
  bake(rack);
  const frame = group(scene);
  for (const x of [-0.41, 0.41])
    box(frame, amber, x, 0, 4.47, 0.052, 1.98, 0.055);
  for (const y of [-0.97, 0.97])
    box(frame, amber, 0, y, 4.47, 0.84, 0.055, 0.055);
  const carriage = group(scene);
  const rails = [-0.28, 0.28].map((x) =>
    box(frame, gold, x, -0.82, 4.54, 0.075, 0.095, 1),
  );
  box(carriage, ivory, 0, -0.82, 0, 0.79, 0.21, 1.32);
  box(carriage, orange, 0, -0.82, 0.67, 0.45, 0.14, 0.08);
  const volume = group(carriage);
  const { texture, write } = engraving();
  box(volume, copper, 0, 0, 0, 1.04, 1.42, 0.13);
  part(
    volume,
    new T.PlaneGeometry(1.02, 1.37),
    new T.MeshBasicMaterial({ map: texture }),
    0,
    0,
    0.071,
  );
  const covers = [-1, 1].map((s) => {
    const flap = group(volume, s * 0.52, 0, 0.1);
    box(flap, ivory, -s * 0.26, 0, 0, 0.515, 1.44, 0.065);
    box(flap, orange, -s * 0.27, -0.45, 0.05, 0.27, 0.17, 0.06);
    drum(flap, gold, 0, 0, 0, 0.05, 1.5, 12);
    for (let k = 0; k < 3; k++)
      box(
        flap,
        steel,
        -s * 0.25 + (k - 1) * 0.082,
        0.27,
        0.038,
        0.04,
        0.23,
        0.02,
      ).rotation.z = -0.33;
    return flap;
  });
  // Two-link arm in the YZ plane. Solve the elbow position from both endpoints.
  const links = [0, 1].map(() => {
    const g = group(scene);
    box(g, ivory, 0, 0, 0, 0.41, 0.42, 2.45);
    box(g, dark, 0, 0.22, 0, 0.26, 0.1, 2.34);
    for (let k = 0; k < 3; k++)
      box(g, orange, -0.21, 0, (k - 1) * 0.14, 0.02, 0.31, 0.075).rotation.x =
        0.34;
    return g;
  });
  const joints = [0, 1, 2].map(() => {
    const g = group(scene);
    drum(g, steel, 0, 0, 0, 0.36, 0.56, 24).rotation.z = Math.PI / 2;
    drum(g, orange, 0, 0, 0, 0.26, 0.6, 24).rotation.z = Math.PI / 2;
    drum(g, gold, 0, 0, 0, 0.15, 0.62, 24).rotation.z = Math.PI / 2;
    return g;
  });
  box(carriage, steel, 0.93, -0.82, 0, 1.28, 0.14, 0.24);
  box(frame, dark, 1.52, -1.17, 4.22, 0.75, 0.51, 0.85);
  const lamp = new T.PointLight(0xff922b, 12, 8);
  lamp.position.set(-2, 2, 6);
  scene.add(lamp);
  const rim = new T.DirectionalLight(0xffd998, 2.4);
  rim.position.set(-4, 10, -4);
  scene.add(rim);
  let start = 0,
    phase = 0,
    rotation = 0;
  let audibleStage = -1;
  function select(entry: Entry, index: number) {
    audibleStage = -1;
    sound.silence();
    write(entry, index);
    rotation = (index * Math.PI) / 16;
    phase = 0;
    start = performance.now();
  }
  function render(now: number, offset: number, reduce: boolean) {
    const t = reduce ? 3 : Math.max(0, (now - start) / 1000);
    // Tie effects to the animation clock. A suspended tab won't replay stale cues.
    const stage = t >= 2.38 ? 3 : t >= 1.79 ? 2 : t >= 0.6 ? 1 : 0;
    if (stage !== audibleStage) {
      audibleStage = stage;
      if (t < 2.7 || reduce)
        sound.play((["rack", "slide", "open", "ready"] as const)[stage]);
    }
    phase = ease((t - 0.6) / 1.12);
    const seen = ease((t - 1.37) / 0.95);
    rack.rotation.y = (rotation + Math.PI * 0.52) * (1 - ease(t / 0.62));
    const end = 4 + phase * 3.54;
    carriage.position.z = end;
    rails.forEach((r) => {
      r.scale.z = Math.max(0.15, end - 4.13);
      r.position.z = (4.13 + end) / 2;
    });
    volume.rotation.y = 1.57 * (1 - seen);
    covers.forEach((c, i) => {
      c.rotation.y = (i ? 1 : -1) * 2.25 * ease((t - 1.79) / 0.65);
    });
    const a = joints[0].position.set(1.52, -1, 4.38),
      b = joints[2].position.set(1.52, -0.82, end);
    const elbow = joints[1].position.lerpVectors(a, b, 0.5);
    elbow.y += Math.sqrt(2.45 ** 2 - ((end - a.z) * 0.5) ** 2);
    links.forEach((l, i) => {
      const p = joints[i].position,
        q = joints[i + 1].position;
      l.position.lerpVectors(p, q, 0.5);
      l.lookAt(q);
    });
    const narrow = camera.aspect < 1;
    const z = 12.25 + Math.max(0, 1 - camera.aspect) * 5.6;
    camera.position.set(
      -5 + 4.32 * seen + offset * 2.5,
      1.45 - seen * 0.96,
      18 + (z - 18) * seen,
    );
    camera.lookAt(0, -0.42 - (narrow ? 0.08 : 0), seen * 7.54);
    return t < 2.6;
  }
  return { render, select };
}
