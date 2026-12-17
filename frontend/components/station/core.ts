import { archivePage } from "./archive-page";
import { alloy } from "./metalwork";
import { lockStrokeTeeth } from "./book-locks";
import { telescopes } from "./telescopes";
import { suspension } from "./suspension";
import { reserved, bays, perQuadrant, quadrants } from "./extraction";
import { powerColumns } from "./bus";
import { galleryDetail } from "./gallery";
import { spineFaces } from "./spines";
import { ArchiveView, type ArchiveShot } from "./archive-view";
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

import { duration, Extraction, poseAt, type Step } from "./extraction";
import { rackPicker, browseFrame } from "./rack-picker";
import { armSolver, shoulderPosition } from "./arm";
export function archive(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  sound: StationSound,
  entryAt: (index: number) => Entry,
  wake: () => void,
  count: () => number = () => 1,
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
  const clipShaft = vault(scene, wake);
  const clipGallery = galleryDetail(scene);
  const frustum = new T.Frustum();
  const projection = new T.Matrix4();
  suspension(scene);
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
      // These thin inlays sit flush on opaque metal. Only their forward
      // face is exposed, repeated on eighty drawers.
      part(g, new T.PlaneGeometry(0.011, 1.58), ivory, sign * 0.29, 0, 4.442);
      for (const end of [-1, 1]) {
        box(g, steel, sign * 0.31, end * 0.73, 4.44, 0.09, 0.16, 0.055);
        part(
          g,
          new T.PlaneGeometry(0.042, 0.042),
          gold,
          sign * 0.31,
          end * 0.73,
          4.476,
        );
      }
      box(g, gold, 0, sign * 0.817, 4.42, 0.6, 0.021, 0.02);
    }
    part(g, new T.PlaneGeometry(0.238, 0.028), glint, 0, -0.76, 4.4605);
    // The atlas supplies the recessed vents and inscriptions. Keep
    // the latch raised so that its edges catch the moving highlights.
    box(g, dark, 0, -0.543, 4.53, 0.16, 0.121, 0.04);
    part(g, new T.PlaneGeometry(0.064, 0.024), amber, 0, -0.53, 4.561);
    box(g, orange, 0, -0.53, 4.43, 0.26, 0.305, 0.15);
    repeatAround(rack, bays, g, levels, reserved);
  }
  rack.add(...shutters);
  spineFaces(rack, levels);
  const power = powerColumns(rack, levels);
  const { m, weld } = alloy();
  const frame = group(scene);
  for (const x of [-0.41, 0.41])
    box(frame, m.fire, x, 0, 4.47, 0.052, 1.98, 0.055);
  for (const y of [-0.97, 0.97])
    box(frame, m.fire, 0, y, 4.47, 0.84, 0.055, 0.055);
  for (const sign of [-1, 1]) {
    box(frame, m.carbon, sign * 0.438, 0, 4.495, 0.052, 1.87, 0.17);
    for (const y of [-0.71, 0.71]) {
      box(frame, m.copper, sign * 0.436, y, 4.588, 0.12, 0.16, 0.044);
      box(frame, m.lamp, sign * 0.436, y, 4.619, 0.058, 0.067, 0.017);
    }
    box(frame, m.lamp, sign * 0.376, 0, 4.509, 0.012, 1.85, 0.024);
    box(frame, m.lamp, 0, sign * 0.935, 4.509, 0.768, 0.011, 0.024);
  }
  const {
    unfold,
    syncArm,
    carriage,
    drive,
    volume,
    locks,
    footprint,
    links,
    joints,
    write,
    face,
    fan,
  } = mechanism(scene);
  weld(frame);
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
  const extend = telescopes(scene, steel, gold, strip);
  const mount = group(scene, ...shoulderPosition);
  mount.rotation.y = Math.PI / 4;
  box(mount, m.carbon, 0, 0, -0.31, 0.86, 0.74, 0.61);
  box(mount, m.white, 0, 0, -0.075, 0.9, 0.58, 0.14);
  for (const side of [-1, 1]) {
    box(mount, m.red, side * 0.395, 0, 0.01, 0.04, 0.42, 0.034);
    for (const y of [-0.17, 0.17])
      box(mount, m.copper, side * 0.32, y, 0.012, 0.05, 0.05, 0.03);
  }
  weld(mount);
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
  let page: ReturnType<typeof archivePage> | undefined;
  const cycle = new Extraction();
  let engraved = -1;
  let audible: Step | null = null;
  let lastTooth = 0,
    lastSplit = 0,
    lastLift = 0,
    lastTakeUp = 0;
  let picker: ReturnType<typeof rackPicker> | undefined;
  function beginBrowse(index = 0) {
    sound.silence();
    if (picker && !picker.browsing && cycle.time > 0) {
      // Scrub backwards through the same arm, locks and camera. Keep the
      // inscription on the moving book until the aperture has shut.
      const start = cycle.time;
      cycle.select(cycle.index, true);
      cycle.seek(start);
      picker.rewind(index);
      view.lens.zoom = 1;
    } else {
      picker ??= rackPicker(scene, entryAt, count);
      picker.begin(index);
      view.reset();
      cycle.select(index, true);
      cycle.seek(0);
    }
    audible = null;
    lastTooth = 0;
    readyIndex = -1;
    wake();
  }
  function select(index: number, instant: boolean) {
    sound.silence();
    picker?.select(index, instant);
    cycle.select(index, instant);
    audible = null;
  }
  const view = new ArchiveView();
  let readyIndex = -1;
  const intersections: T.Intersection[] = [];
  function hit(ray: T.Raycaster, selected: number) {
    if (readyIndex !== selected || cycle.returning || cycle.index !== selected)
      return;
    intersections.length = 0;
    ray.intersectObject(face, false, intersections);
    const target = intersections.length
      ? "read"
      : count() > 1
        ? fan.pick(ray.ray)
        : undefined;
    return target && !locks.occludes(ray) ? target : undefined;
  }
  function render(
    now: number,
    elapsed: number,
    reduce: boolean,
    shot?: ArchiveShot,
  ) {
    if (!shot) {
      if (picker?.rewinding) {
        if (!reduce && audible === null) sound.play("retract");
        audible = "return";
        cycle.seek(picker.rewindTime(cycle.time, elapsed, reduce));
        if (!picker.rewinding) view.reset();
      } else {
        if (page?.active && reduce) cycle.seek(duration);
        cycle.tick(now, page?.active ? 3.6 : 1);
        if (cycle.returning) picker?.clear();
      }
    }
    const ms = shot?.time ?? cycle.time;
    const pose = poseAt(ms);
    const stage = !shot && cycle.returning ? "return" : pose.stage;
    if (stage !== "rack" && engraved !== cycle.index) {
      write(entryAt(cycle.index), cycle.index);
      engraved = cycle.index;
    }
    if (!shot && !picker?.browsing && stage !== audible) {
      if (cycle.playing || (stage === "ready" && audible === null))
        sound.play(stage === "return" ? "retract" : stage);
      audible = stage;
    }
    if (!shot) {
      // Never cue on scrub, photo or reduced-motion jumps. If the
      // renderer skips teeth, do not play the missing sounds in a burst.
      const tooth = Math.round(pose.unlock * lockStrokeTeeth);
      if (
        cycle.playing &&
        tooth !== lastTooth &&
        (stage === "slide" || stage === "return")
      )
        sound.play("detent", tooth);
      // Mechanical stops use actual travel. A seek or a still photo must
      // never queue old impacts for the first frame after playback resumes.
      if (
        cycle.playing &&
        !cycle.returning &&
        ((lastSplit < 1 && pose.split === 1) ||
          (lastLift > 0 && pose.lift === 0 && stage === "open"))
      )
        sound.play("pawl");
      else if (
        cycle.playing &&
        !cycle.returning &&
        lastTakeUp < 1 &&
        pose.takeUp === 1 &&
        stage === "open"
      )
        sound.play("detent", 6);
      lastTakeUp = pose.takeUp;
      lastSplit = pose.split;
      lastLift = pose.lift;
      lastTooth = tooth;
    }
    power(ms);
    aperture.uniforms.power.value = 0.44 + 0.47 * pose.shutter;
    picker?.draw(ms, elapsed, reduce, !!shot);
    rack.rotation.y =
      picker?.browsing || picker?.carrying ? picker.rotation(ms) : pose.rack;
    shutters.forEach((leaf, i) => {
      leaf.position.x = (i ? 1 : -1) * (0.176 + 0.39 * pose.shutter);
      leaf.position.z = 4.365 - 0.24 * pose.shutter;
      leaf.visible = pose.shutter < 1;
    });
    carriage.position.z = pose.tray;
    volume.position.z = pose.card - pose.tray;
    volume.visible = pose.stage !== "rack";
    unfold(pose);
    trayLight.intensity = 0.36 + 1.62 * pose.pull;
    const yaw = (shot ?? view).frame(
      camera,
      pose.display,
      elapsed,
      !!shot || reduce,
      // After descending, start at the rotary index rather than the
      // far establishing lens used by a direct machine link.
      picker ? 1 : pose.dolly,
    );
    picker?.frame(camera, (shot ?? view).lens.value, ms);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    clipShaft(frustum);
    clipGallery(frustum);
    readyIndex = !shot && stage === "ready" ? cycle.index : -1;
    volume.rotation.y = drive.set(pose, yaw);
    footprint(volume.rotation.y, volume.position.z);
    locks.set(pose.unlock, pose.covers);
    if (lastTray !== pose.tray) {
      lastTray = pose.tray;
      extend(pose.tray);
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
    if (!shot && page?.active) {
      page.render(camera, elapsed, reduce, stage === "ready");
      if (page.active) readyIndex = -1;
    }
    return stage;
  }
  return {
    read() {
      if (!cycle.playing && (cycle.time < duration || cycle.returning))
        cycle.toggle();
      page ??= archivePage(scene, face, wake);
      return page.open();
    },
    putBack() {
      page?.close();
    },
    skipPage() {
      if (page?.active) {
        cycle.seek(duration);
        page.skip();
      }
    },
    get reading() {
      return !!page?.active;
    },
    get readable() {
      return !!page?.ready;
    },
    render,
    select,
    cycle,
    view,
    hit,
    beginBrowse,
    browseFrame,
    get browsing() {
      return !!picker?.browsing;
    },
    get moving() {
      return (
        !!page?.moving ||
        cycle.playing ||
        !!picker?.rewinding ||
        !!(picker?.browsing && picker.dial.moving)
      );
    },
    get focused() {
      return picker?.browsing ? picker.focused() : cycle.index;
    },
    pick(ray: T.Raycaster) {
      return picker?.pick(ray);
    },
    turn(dx: number) {
      if (picker?.browsing && !picker.rewinding) {
        picker.dial.turn(dx);
        wake();
      }
    },
    stepSlot(delta: number) {
      if (picker?.browsing) {
        picker.dial.stepSlot(delta);
        wake();
      }
    },
  };
}
