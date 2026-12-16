import { vault } from "./vault";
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
import { mechanism } from "./mechanism";
import { type Entry } from "./zones";

const ease = (x: number) => T.MathUtils.smootherstep(x, 0, 1);
export function archive(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  sound: StationSound,
) {
  const steel = metal(0x393636, 0.82),
    ivory = metal(0xffefd6),
    dark = metal(0x181c22),
    copper = metal(0xc77935, 0.76, 0.26),
    gold = metal(0xffb655, 0.76, 0.23);
  const orange = metal(0xf0580c),
    amber = lit(0xffa32e),
    strip = lit(0xffe3a7);
  scene.background = new T.Color(0x1c222c);
  scene.fog = new T.FogExp2(0x344354, 0.021);
  vault(scene);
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
  // Copper feed lines bridge the cylinder and its suspended drive.
  radial(base, 20, (g, i) => {
    for (const sign of [-1, 1]) {
      const pipe = new T.CatmullRomCurve3(
        [
          [2.55, 6.85],
          [3.02, 5.38],
          [3.82, 4.55],
          [4.05, 4.18],
          [4.05, 3.55],
        ].map(([z, y]) => new T.Vector3(0, y * sign, z)),
      );
      part(
        g,
        new T.TubeGeometry(pipe, 14, 0.064, 7, false),
        i % 3 ? copper : gold,
        0,
        0,
        0,
      );
      drum(g, steel, 0, 3.79 * sign, 4.05, 0.11, 0.23, 10);
      drum(g, gold, 0, 3.87 * sign, 4.05, 0.119, 0.025, 10);
    }
  });
  bake(base);
  const rack = group(scene);
  const shield = metal(0x463a30, 0.63, 0.19);
  const glint = lit(0xffbd68);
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
      box(g, shield, 0, tier, 4.32, 0.69, 1.72, 0.08);
      for (const sign of [-1, 1]) {
        box(g, copper, sign * 0.34, tier, 4.41, 0.025, 1.69, 0.083);
        box(g, ivory, sign * 0.29, tier, 4.427, 0.011, 1.58, 0.03);
        for (const end of [-1, 1]) {
          box(
            g,
            steel,
            sign * 0.31,
            tier + end * 0.73,
            4.44,
            0.09,
            0.16,
            0.055,
          );
          box(
            g,
            gold,
            sign * 0.31,
            tier + end * 0.73,
            4.472,
            0.042,
            0.042,
            0.008,
          );
        }
        box(g, gold, 0, tier + sign * 0.817, 4.42, 0.6, 0.021, 0.02);
      }
      box(g, glint, 0, tier - 0.76, 4.444, 0.238, 0.028, 0.033);
      box(g, dark, 0, tier - 0.543, 4.53, 0.16, 0.121, 0.04);
      box(g, amber, 0, tier - 0.53, 4.556, 0.064, 0.024, 0.01);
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
      box(g, orange, 0, tier - 0.53, 4.43, 0.26, 0.305, 0.15);
      for (let j = 0; j < 3; j++)
        box(
          g,
          copper,
          -0.062 + j * 0.062,
          tier + 0.08,
          4.42,
          0.038,
          0.119,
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
  const { carriage, volume, covers, links, joints, write } = mechanism(scene);
  const rails = [-0.28, 0.28].map((x) =>
    box(frame, gold, x, -0.82, 4.54, 0.075, 0.095, 1),
  );
  box(frame, dark, 1.52, -1.17, 4.22, 0.75, 0.51, 0.85);
  const lamp = new T.PointLight(0xff922b, 12, 8);
  lamp.position.set(-2, 2, 6);
  scene.add(lamp);
  const rim = new T.DirectionalLight(0xffd998, 2.4);
  rim.position.set(-4, 10, -4);
  scene.add(rim);
  const key = new T.DirectionalLight(0xffe4bd, 1.48);
  key.position.set(-6, 8, 3);
  scene.add(key);
  const back = new T.DirectionalLight(0xc5e2ff, 2.8);
  back.position.set(3, 7, -3);
  scene.add(back);
  const trayLight = new T.PointLight(0xff9219, 1.6, 2.42);
  trayLight.position.set(0, -0.4, 0.43);
  carriage.add(trayLight);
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
    // Keep the selected cartridge inside the rotating rack until aligned.
    volume.visible = t >= 0.56;
    carriage.position.z = end;
    rails.forEach((r) => {
      r.scale.z = Math.max(0.15, end - 4.13);
      r.position.z = (4.13 + end) / 2;
    });
    volume.rotation.y =
      1.57 * (1 - seen) - (camera.aspect > 1 ? 0.19 : 0.05) * seen;
    covers.forEach((c, i) => {
      c.rotation.y = (i ? 1 : -1) * 2.55 * ease((t - 1.79) / 0.65);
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
    const oblique = T.MathUtils.smoothstep(camera.aspect, 0.55, 1.57);
    const z = 12.28 - 0.44 * oblique + Math.max(0, 1 - camera.aspect) * 5.6;
    camera.position.set(
      -5 + (4.25 - 2.0 * oblique) * seen + offset * 2.5,
      1.9 - seen * 1.11,
      23 + (z - 23) * seen,
    );
    camera.lookAt(0, -0.33 - (narrow ? 0.09 : 0), seen * 7.54);
    return t < 2.6;
  }
  return { render, select };
}
