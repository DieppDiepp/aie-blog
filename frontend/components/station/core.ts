import { archivePage } from "./archive-page";
import { shelfRanges, tierHeight, lid, rimOffset } from "./archive-lid";
import { alloy } from "./metalwork";
import { lockStrokeTeeth } from "./book-locks";
import { tambour } from "./tambour";
import { telescopes } from "./telescopes";
import { assembleSuspension } from "./suspension";
import { reserved, bays, perQuadrant, quadrants } from "./extraction";
import { powerColumns } from "./bus";
import { galleryDetail } from "./gallery";
import { spineFaces } from "./spines";
import { ArchiveView, type ArchiveShot } from "./archive-view";
import { archiveLayer, repeatAround } from "./bays";
import { vault } from "./vault";
import type { StationSound } from "./sound";
import * as T from "three";
import { bake, rigidTools, group, lit, metal, part, radial } from "./parts";
import { mechanism } from "./mechanism";
import { type Entry } from "./zones";

import { duration, Extraction, poseAt, type Step } from "./extraction";
import { rackPicker, browseFrame } from "./rack-picker";
import { armSolver, shoulderPosition } from "./arm";
// Deep links start downstairs. The plaza instead consumes these exact same
// build steps over the approach, before the shaft is visible.
export function archive(...args: Parameters<typeof assembleArchive>) {
  const build = assembleArchive(...args);
  for (;;) {
    const step = build.next();
    if (step.done) return step.value;
  }
}
export function* assembleArchive(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  sound: StationSound,
  entryAt: (index: number) => Entry,
  wake: () => void,
  count: () => number = () => 1,
  onEntry?: (load: (index: number) => void) => void,
  complete?: (root: T.Object3D, primeMaps?: boolean) => void,
) {
  const steel = metal(0x393636, 0.82),
    dark = metal(0x181c22),
    copper = metal(0xc77935, 0.76, 0.26);
  const amber = lit(0xffa32e),
    strip = lit(0xffe3a7);
  scene.background = new T.Color(0x1c222c);
  scene.fog = new T.FogExp2(0x48596e, 0.0178);
  // Fix the light counts before the first completed section compiles.
  // The moving light takes its final parent once the carriage exists.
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
  scene.add(trayLight);
  const clipShaft = yield* vault(scene, wake, onEntry);
  complete?.(scene);
  yield;
  const clipGallery = galleryDetail(scene);
  const addresses = group(scene);
  let picker: ReturnType<typeof rackPicker> | undefined;
  onEntry?.((index) => {
    picker = rackPicker(addresses, entryAt, count);
    picker.begin(index);
    picker.draw(0, 0, true, true);
    complete?.(addresses, true);
  });
  yield;
  const frustum = new T.Frustum();
  const projection = new T.Matrix4();
  const previous = new T.Matrix4().multiplyScalar(0);
  const clipSuspension = yield* assembleSuspension(scene);
  complete?.(scene, true); // Painted balcony atlas
  // The shaft flight and the reader can both replace the framing chosen
  // by the extraction clock. Cull only after the final lens is known.
  scene.onBeforeRender = (_renderer, _scene, lens) => {
    projection.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse);
    if (!projection.equals(previous)) {
      previous.copy(projection);
      frustum.setFromProjectionMatrix(projection);
      const plumbingHidden = clipRack(lens, frustum);
      clipSuspension(frustum, plumbingHidden);
      clipShaft(frustum);
      clipGallery(frustum);
    }
    // The arm can move between frames even when the lens is locked.
    clipArm(frustum);
  };
  yield;
  const rack = group(scene);
  const { m, weld } = alloy();
  rack.name = "Archive carousel";
  const levels = [-tierHeight, 0, tierHeight];
  const topFirst = levels.slice().reverse();
  const { box, ring, drum } = rigidTools();
  {
    const tag = new T.PlaneGeometry(0.36, 0.042);
    for (const tier of topFirst) {
      for (const s of [-1, 1]) {
        const y = tier + s * rimOffset;
        drum(rack, steel, 0, y, 0, lid.radius, lid.height, lid.sides);
        ring(rack, copper, 4.44, y, 0.065);
        ring(rack, strip, 4.43, y + s * 0.1, 0.018);
      }
      radial(rack, bays, (g, i) => {
        if (reserved(i, tier)) return;
        // The luminous inset is flush with the glass spine.
        part(
          g,
          tag,
          (i % perQuadrant) % 3 === 0 ? strip : amber,
          0,
          tier + 0.57,
          4.435,
        );
      });
    }
    radial(rack, quadrants, (gate) => {
      box(gate, dark, 0, 0, 3.12, 0.85, 1.88, 0.12);
      for (const side of [-1, 1]) {
        box(gate, steel, side * 0.39, 0, 3.72, 0.055, 1.86, 1.21);
        box(gate, strip, side * 0.345, 0, 3.26, 0.026, 1.6, 0.06);
        for (let i = 0; i < 5; i++)
          box(gate, copper, side * 0.35, 0, 3.38 + i * 0.2, 0.027, 1.68, 0.043);
      }
    });
    bake(rack, "compact");
    complete?.(rack);
  }
  const frameMeshes = rack.children.slice();
  let drawers: T.InstancedMesh[];
  yield;
  {
    const g = new T.Group();
    // All eighty drawer fronts share a painted casting. Only the
    // raised parts need side walls. Their backs seat against the case.
    function fitting(
      paint: T.Material,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
    ) {
      const geo = new T.BoxGeometry(w, h, d);
      const n = geo.attributes.normal;
      geo.setIndex(
        Array.from(geo.index!.array).filter((i) => n.getZ(i) !== -1),
      );
      part(g, geo, paint, x, y, z);
    }
    for (const sign of [-1, 1]) {
      fitting(m.copper, sign * 0.34, 0, 4.41, 0.025, 1.69, 0.083);
      part(g, new T.PlaneGeometry(0.011, 1.58), m.white, sign * 0.29, 0, 4.442);
      for (const end of [-1, 1]) {
        fitting(m.carbon, sign * 0.31, end * 0.73, 4.44, 0.09, 0.16, 0.055);
        part(
          g,
          new T.PlaneGeometry(0.042, 0.042),
          m.copper,
          sign * 0.31,
          end * 0.73,
          4.476,
        );
      }
      part(g, new T.PlaneGeometry(0.6, 0.021), m.copper, 0, sign * 0.817, 4.43);
    }
    part(g, new T.PlaneGeometry(0.238, 0.028), m.fire, 0, -0.76, 4.4605);
    fitting(m.void, 0, -0.543, 4.53, 0.16, 0.121, 0.04);
    part(g, new T.PlaneGeometry(0.064, 0.024), m.fire, 0, -0.53, 4.561);
    fitting(m.red, 0, -0.53, 4.43, 0.26, 0.305, 0.15);
    // Seat the face before the solid housing in the same index buffer.
    // Let the opaque glass and the moving arm populate depth before
    // running the full metal shader on the recessed casings.
    part(g, new T.PlaneGeometry(0.69, 1.72), m.carbon, 0, 0, 4.361);
    box(g, m.void, 0, 0, 3.83, 0.74, 1.77, 1.06);
    drawers = repeatAround(rack, bays, g, topFirst, reserved, weld);
  }
  yield;
  const shutters = tambour(rack);
  yield;
  const faces = spineFaces(rack, levels);
  if (faces) frameMeshes.push(faces);
  yield;
  const power = powerColumns(rack, topFirst);
  archiveLayer(rack.children, "carousel");
  archiveLayer(drawers, "housing");
  const clipRack = shelfRanges(frameMeshes, rack);
  complete?.(rack, true); // Glass and latch atlas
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
  const extend = telescopes(scene);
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
  complete?.(scene);
  const {
    unfold,
    syncArm,
    clipArm,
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
  } = yield* mechanism(scene, complete);
  yield;
  carriage.add(trayLight);
  let lastTray = -1;
  const solve = armSolver();
  const linkBasis = new T.Matrix4();
  const along = new T.Vector3(),
    up = new T.Vector3();
  let page: ReturnType<typeof archivePage> | undefined;
  const cycle = new Extraction();
  let engraved = -1;
  let audible: Step | null = null;
  let lastGrip = 0,
    lastTooth = 0,
    lastSplit = 0,
    lastLift = 0,
    lastTakeUp = 0;
  function beginBrowse(index = 0) {
    if (picker && !picker.browsing && cycle.time > 0) {
      // Scrub backwards through the same arm, locks and camera. Keep the
      // inscription on the moving book until the aperture has shut.
      const start = cycle.time;
      cycle.select(cycle.index, true);
      cycle.seek(start);
      picker.rewind(index);
      view.lens.zoom = 1;
    } else {
      picker ??= rackPicker(addresses, entryAt, count);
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
      if (cycle.playing && !cycle.returning && lastGrip < 1 && pose.grip === 1)
        sound.play("detent", 1);
      else if (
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
      lastGrip = pose.grip;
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
    shutters.set(pose.shutter);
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
      pose,
    );
    picker?.frame(camera, (shot ?? view).lens.value, ms);
    camera.updateMatrixWorld();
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
      // Key the bearing faces to their shafts. Aligning the hinge axes
      // alone leaves the bolt circles free to spin as the arm unfolds.
      joints[0].quaternion.copy(links[0].quaternion);
      joints[1].quaternion.copy(links[1].quaternion);
      joints[2].quaternion.copy(links[1].quaternion);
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
