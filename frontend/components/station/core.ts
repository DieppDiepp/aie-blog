import { reserved, bays, perQuadrant, quadrants } from "./extraction";
import { powerColumns } from "./bus";
import { galleryDetail } from "./gallery";
import { spineFaces } from "./spines";
import { ArchiveView } from "./archive-view";
import { repeatAround } from "./bays";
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

import { Extraction, poseAt, type Step } from "./extraction";
import { armSolver, shoulderPosition } from "./arm";
export function archive(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  sound: StationSound,
  entryAt: (index: number) => Entry,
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
  scene.fog = new T.FogExp2(0x48596e, 0.0178);
  vault(scene);
  galleryDetail(scene);
  const base = group(scene);
  drum(base, amber, 0, 0, 0, 0.54, 26);
  const harness = new T.Group();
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
    for (let k = 0; k < 4; k++) {
      const g = group(harness);
      g.rotation.y = (k * Math.PI) / 16;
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
        new T.TubeGeometry(path, 24, 0.105, 6, false),
        k % 4 ? gold : dark,
        0,
        0,
        0,
      );
      drum(g, copper, 0, 0, 1, 0.04, 8, 6);
    }
  }
  repeatAround(scene, 8, harness);
  // Copper feed lines bridge the cylinder and its suspended drive.
  const lines = new T.Group();
  for (let i = 0; i < 4; i++) {
    const g = group(lines);
    g.rotation.y = (i * Math.PI) / 10;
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
  }
  repeatAround(scene, 5, lines);
  bake(base, "compact");
  const rack = group(scene);
  const shield = metal(0x28252a, 0.58, 0.26);
  const glint = lit(0xffbd68);
  const levels = [-2.42, 0, 2.42];
  for (const tier of levels) {
    for (const s of [-1, 1]) {
      const y = tier + s * 1.05;
      drum(rack, steel, 0, y, 0, 4.45, 0.21, 80);
      ring(rack, copper, 4.44, y, 0.065);
      ring(rack, strip, 4.43, y + s * 0.1, 0.018);
    }
    radial(rack, bays, (g, i) => {
      if (reserved(i, tier)) return;
      box(
        g,
        (i % perQuadrant) % 3 === 0 ? strip : amber,
        0,
        tier + 0.57,
        4.42,
        0.36,
        0.042,
        0.03,
      );
    });
  }
  const shutters: T.Group[] = [];
  radial(rack, quadrants, (gate, i) => {
    // All quadrants have identical doors. Only the pair at the active
    // feed needs separate transforms, the others bake into the drum.
    box(gate, dark, 0, 0, 3.12, 0.85, 1.88, 0.12);
    for (const side of [-1, 1]) {
      box(gate, steel, side * 0.39, 0, 3.72, 0.055, 1.86, 1.21);
      box(gate, strip, side * 0.345, 0, 3.26, 0.026, 1.6, 0.06);
      for (let i = 0; i < 5; i++)
        box(gate, copper, side * 0.35, 0, 3.38 + i * 0.2, 0.027, 1.68, 0.043);
    }

    for (const sign of [-1, 1]) {
      const leaf = new T.Group();
      leaf.position.set(sign * 0.176, 0, 4.365);
      if (i) gate.add(leaf);
      box(leaf, shield, 0, 0, 0, 0.35, 1.72, 0.09);
      box(leaf, gold, -sign * 0.161, 0, 0.05, 0.02, 1.69, 0.02);
      for (const y of [-0.71, 0.71])
        box(leaf, strip, 0, y, 0.05, 0.24, 0.023, 0.018);
      if (!i) {
        bake(leaf, "compact");
        shutters.push(leaf);
      }
    }
  });
  bake(rack, "compact");
  {
    const g = new T.Group();
    box(g, dark, 0, 0, 3.8, 0.74, 1.77, 1);
    box(g, shield, 0, 0, 4.32, 0.69, 1.72, 0.08);
    for (const sign of [-1, 1]) {
      box(g, copper, sign * 0.34, 0, 4.41, 0.025, 1.69, 0.083);
      box(g, ivory, sign * 0.29, 0, 4.427, 0.011, 1.58, 0.03);
      for (const end of [-1, 1]) {
        box(g, steel, sign * 0.31, end * 0.73, 4.44, 0.09, 0.16, 0.055);
        box(g, gold, sign * 0.31, end * 0.73, 4.472, 0.042, 0.042, 0.008);
      }
      box(g, gold, 0, sign * 0.817, 4.42, 0.6, 0.021, 0.02);
    }
    box(g, glint, 0, -0.76, 4.444, 0.238, 0.028, 0.033);
    // The atlas supplies the recessed vents and inscriptions. Keep
    // the latch raised so that its edges catch the moving highlights.
    box(g, dark, 0, -0.543, 4.53, 0.16, 0.121, 0.04);
    box(g, amber, 0, -0.53, 4.556, 0.064, 0.024, 0.01);
    box(g, orange, 0, -0.53, 4.43, 0.26, 0.305, 0.15);
    repeatAround(rack, bays, g, levels, reserved);
  }
  rack.add(...shutters);
  spineFaces(rack, levels);
  const power = powerColumns(rack, levels);
  const frame = group(scene);
  for (const x of [-0.41, 0.41])
    box(frame, amber, x, 0, 4.47, 0.052, 1.98, 0.055);
  for (const y of [-0.97, 0.97])
    box(frame, amber, 0, y, 4.47, 0.84, 0.055, 0.055);
  for (const sign of [-1, 1]) {
    box(frame, steel, sign * 0.438, 0, 4.495, 0.052, 1.87, 0.17);
    for (const y of [-0.71, 0.71]) {
      box(frame, copper, sign * 0.436, y, 4.588, 0.12, 0.16, 0.044);
      box(frame, strip, sign * 0.436, y, 4.619, 0.058, 0.067, 0.017);
    }
    box(frame, strip, sign * 0.376, 0, 4.509, 0.012, 1.85, 0.024);
    box(frame, strip, 0, sign * 0.935, 4.509, 0.768, 0.011, 0.024);
  }
  const { syncArm, carriage, volume, covers, links, joints, write, face } =
    mechanism(scene);
  bake(frame, "compact");
  // A single depth-tested rectangular aureole around the docking gate.
  const aperture = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { power: { value: 0 } },
    vertexShader: `varying vec2 p; void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p;uniform float power;
    void main(){
      vec2 d=abs(p)*vec2(1.6,2.6)-vec2(.376,.936);
      float r=length(max(d,0.))+min(0.,max(d.x,d.y));
      float a=abs(r);
      float light=exp(-a*95.)+.52*exp(-a*13.);
      gl_FragColor=vec4(1.,.39,.035,light*power);
    }`,
  });
  part(frame, new T.PlaneGeometry(1.6, 2.6), aperture, 0, 0, 4.575);
  const rails = group(frame, 0, -0.82, 4.54);
  for (const x of [-0.28, 0.28]) {
    const rail = group(rails, x, 0, 0);
    box(rail, steel, 0, 0, 0, 0.12, 0.1, 1);
    box(rail, gold, 0, 0.046, 0, 0.094, 0.025, 1);
    box(rail, strip, 0, 0.066, 0, 0.018, 0.01, 1);
  }
  bake(rails, "compact");
  const mount = group(scene, ...shoulderPosition);
  mount.rotation.y = Math.PI / 4;
  box(mount, steel, 0, 0, -0.31, 0.86, 0.74, 0.61);
  box(mount, ivory, 0, 0, -0.075, 0.9, 0.58, 0.14);
  for (const side of [-1, 1]) {
    box(mount, orange, side * 0.395, 0, 0.01, 0.04, 0.42, 0.034);
    for (const y of [-0.17, 0.17])
      box(mount, gold, side * 0.32, y, 0.012, 0.05, 0.05, 0.03);
  }
  bake(mount, "compact");
  const lamp = new T.PointLight(0xff8016, 14, 9);
  lamp.position.set(-1.72, 0.6, 5.94);
  scene.add(lamp);
  const rim = new T.DirectionalLight(0xffbe79, 2.6);
  rim.position.set(-4, 10, -4);
  scene.add(rim);
  const key = new T.DirectionalLight(0xffe6c5, 1.3);
  key.position.set(-6, 3, 4);
  scene.add(key);
  const back = new T.DirectionalLight(0xc5e2ff, 2.4);
  back.position.set(3, 7, -3);
  scene.add(back);
  const trayLight = new T.PointLight(0xff9219, 1.6, 2.42);
  trayLight.position.set(0, -0.4, 0.43);
  carriage.add(trayLight);
  let lastTray = -1;
  const solve = armSolver();
  const jointAxis = new T.Vector3(1, 0, 0);
  const linkBasis = new T.Matrix4();
  const along = new T.Vector3(),
    up = new T.Vector3();
  const cycle = new Extraction();
  let engraved = -1;
  let audible: Step | null = null;
  function select(index: number, instant: boolean) {
    sound.silence();
    cycle.select(index, instant);
    audible = null;
  }
  const view = new ArchiveView();
  let readyIndex = -1;
  const intersections: T.Intersection[] = [];
  function hit(ray: T.Raycaster, selected: number) {
    if (readyIndex !== selected || cycle.returning || cycle.index !== selected)
      return false;
    intersections.length = 0;
    ray.intersectObject(face, false, intersections);
    return intersections.length > 0;
  }
  function render(now: number, elapsed: number, reduce: boolean) {
    cycle.tick(now);
    const pose = poseAt(cycle.time);
    const stage = cycle.returning ? "return" : pose.stage;
    if (stage !== "rack" && engraved !== cycle.index) {
      write(entryAt(cycle.index), cycle.index);
      engraved = cycle.index;
    }
    if (stage !== audible) {
      if (cycle.playing || (stage === "ready" && audible === null))
        sound.play(stage === "return" ? "retract" : stage);
      audible = stage;
    }
    power(cycle.time);
    aperture.uniforms.power.value = 0.09 + 0.82 * pose.shutter;
    rack.rotation.y = pose.rack;
    shutters.forEach((leaf, i) => {
      leaf.position.x = (i ? 1 : -1) * (0.176 + 0.39 * pose.shutter);
      leaf.position.z = 4.365 - 0.24 * pose.shutter;
      leaf.visible = pose.shutter < 1;
    });
    carriage.position.z = pose.tray;
    volume.position.z = pose.card - pose.tray;
    volume.visible = pose.stage !== "rack";
    rails.scale.z = pose.tray - 4.38;
    rails.position.z = (4.38 + pose.tray) / 2;
    trayLight.intensity = 0.36 + 1.62 * pose.pull;
    const yaw = view.frame(camera, pose.display, elapsed, reduce);
    readyIndex = stage === "ready" ? cycle.index : -1;
    volume.rotation.y = T.MathUtils.lerp(Math.PI / 2, -yaw * 0.58, pose.pivot);
    covers.forEach((c, i) => {
      c.rotation.y = (i ? 1 : -1) * 2.43 * pose.covers;
    });
    if (lastTray !== pose.tray) {
      lastTray = pose.tray;
      const normal = solve(
        joints[0].position,
        joints[1].position,
        joints[2].position,
        pose.tray,
      );
      for (const joint of joints)
        joint.quaternion.setFromUnitVectors(jointAxis, normal);
      links.forEach((l, i) => {
        const p = joints[i].position,
          q = joints[i + 1].position;
        along.subVectors(q, p).normalize();
        up.crossVectors(along, normal);
        l.position.lerpVectors(p, q, 0.5);
        l.quaternion.setFromRotationMatrix(
          linkBasis.makeBasis(normal, up, along),
        );
      });
      syncArm();
    }
    return stage;
  }
  return { render, select, cycle, view, hit };
}
