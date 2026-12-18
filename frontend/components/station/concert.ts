import * as T from "three";
import { grandPiano, seatZ } from "./grand-piano";
import { pianist } from "./pianist";
import { piano } from "./piano-place";
import { Recital, pieces } from "./recital";
import type { plaza } from "./plaza";
import type { StationSound } from "./sound";

export type Program = {
  pieces: typeof pieces;
  play: (id: number) => void;
  close: () => void;
  angle: () => void;
  status: () => { index: number; seconds: number; message: string };
};
const silent: readonly number[] = [];
// Wide over the open side, close portrait past the prop, overhead keyboard.
const angles = [0, 1, -1] as const;
const { smootherstep: smooth, lerp } = T.MathUtils;
const { x, z } = piano;
export function concert(
  scene: T.Scene,
  city: ReturnType<typeof plaza>,
  camera: T.PerspectiveCamera,
  sound: StationSound,
  wake: () => void,
) {
  const grand = grandPiano(scene, x, z);
  const view = new T.PerspectiveCamera(40, 1, 0.04, 300);
  const focus = new T.Vector3();
  const destination = new T.Vector3();
  const start = new T.Vector3();
  const heading = new T.Quaternion();
  const subject = city.actor;
  let player: ReturnType<typeof pianist> | undefined;
  let music: Recital | undefined;
  let index = -1,
    angle = 0,
    blend = 0,
    travel = 0,
    turn = 0,
    closing = false,
    elapsed = 0,
    nowKeys = silent;
  let message = "";
  let idleTime = 0;
  const seat = new T.Vector3(x, -0.078, z + seatZ);
  let route = new T.CurvePath<T.Vector3>();
  function line(to: T.Vector3) {
    const from = route.curves.at(-1)?.getPoint(1) ?? start;
    if (to.distanceTo(from) > 0.001) route.add(new T.LineCurve3(from, to));
  }
  function enter() {
    if (player) return;
    sound.hush();
    city.walker.stop();
    city.reaction.voice = 0;
    player = pianist(subject, x, z);
    const p = city.walker.pose;
    start.set(p.x, -0.078, p.z);
    heading.setFromAxisAngle(new T.Vector3(0, 1, 0), p.heading);
    route = new T.CurvePath<T.Vector3>();
    // Walk around the rim of the instrument if approached from its tail.
    const sign = p.x < x ? -1 : 1;
    if (p.z > z + 0.7) line(new T.Vector3(x + 1.39 * sign, -0.078, z + 1.84));
    if (p.z > z - 0.84) line(new T.Vector3(x + 1.39 * sign, -0.078, z - 0.94));
    line(seat);
    route.updateArcLengths();
    travel = Math.max(0.68, route.getLength() / 3.55);
    elapsed = turn = angle = blend = 0;
    idleTime = 0;
    closing = false;
    message = "";
    index = -1;
    wake();
  }
  function stop() {
    music?.stop();
    index = -1;
    wake();
  }
  function play(id: number) {
    if (!player || closing || !pieces[id]) return;
    message = "";
    if (id === index) {
      stop();
      return;
    }
    if (sound.muted) {
      return;
    }
    if (!music) {
      const audio = sound.concert(stop);
      if (!audio) {
        message = "Thiết bị chưa mở được âm thanh.";
        return;
      }
      music = new Recital(audio.ctx, audio.output);
    }
    sound.unlock();
    index = id;
    if (elapsed >= travel + 0.52) music.start(id);
    wake();
  }
  function leave() {
    if (!player) return;
    player.leave();
    subject.body.position.copy(start);
    subject.body.quaternion.copy(heading);
    player = undefined;
    music?.dispose();
    music = undefined;
    sound.leaveConcert();
    grand.play(silent, 0, true);
    city.reaction.voice = 0;
  }
  const controls: Program = {
    pieces,
    play,
    angle() {
      angle = (angle + 1) % 3;
      wake();
    },
    close() {
      if (!closing) {
        closing = true;
        stop();
      }
    },
    status() {
      return { index, seconds: Math.floor(music?.time ?? 0), message };
    },
  };
  let dt = 0,
    reduced = false;
  const next = new T.Vector3(),
    point = new T.Vector3(),
    rotation = new T.Quaternion(),
    axis = new T.Vector3(0, 1, 0);
  function pose() {
    const t = smooth(elapsed / travel, 0, 1);
    const seated = smooth(elapsed, travel, travel + 0.52);
    const { body, limbs } = subject;
    if (t < 1) {
      player?.leave();
      route.getPoint(t, point);
      body.position.copy(point);
      route.getPoint(Math.min(1, t + 0.01), next);
      const facing =
        Math.atan2(next.x - point.x, next.z - point.z) +
        (closing ? Math.PI : 0);
      rotation.setFromAxisAngle(axis, facing);
      body.quaternion.copy(heading).slerp(rotation, smooth(t, 0, 0.2));
      rotation.identity();
      body.quaternion.slerp(rotation, smooth(t, 0.76, 1));
      const step = Math.sin(t * travel * 14) * Math.sin(Math.PI * t);
      for (const limb of limbs) {
        limb.thigh.rotation.x += limb.s * step * 0.4;
        limb.arm.rotation.x -= limb.s * step * 0.26;
      }
      subject.bot.position.x += point.x - start.x;
      subject.bot.position.z += point.z - start.z;
    } else {
      body.position.copy(seat);
      body.rotation.set(0, 0, 0);
      player?.step(nowKeys, dt, reduced, seated);
    }
  }
  function render(delta: number, now: number, reduce: boolean) {
    dt = Math.min(0.1, delta);
    reduced = reduce;
    const duration = travel + 0.52;
    const before = elapsed;
    elapsed = reduce
      ? closing
        ? 0
        : duration
      : T.MathUtils.clamp(elapsed + (closing ? -dt : dt), 0, duration);
    if (before < duration && elapsed >= duration && index >= 0)
      music?.start(index);
    if (elapsed === duration && index >= 0 && !music?.playing) index = -1;
    nowKeys = music?.keys ?? silent;
    grand.play(nowKeys, dt, reduced);
    city.render(dt, now, reduced, pose);
    if (closing && elapsed === 0) {
      leave();
      return camera;
    }
    blend = smooth(elapsed / duration, 0, 1);
    const targetAngle = angles[angle];
    turn = lerp(turn, targetAngle, reduce ? 1 : 1 - Math.exp(-dt * 5.5));
    idleTime += reduce ? 0 : dt;
    const portrait = Math.max(0, turn);
    const keys = Math.max(0, -turn);
    const a =
      -2.59 - 1.21 * portrait + 0.53 * keys + 0.024 * Math.sin(idleTime * 0.25);
    const aspect = camera.aspect;
    const narrow = aspect < 1;
    const radius =
      (3.62 - 1.36 * portrait - 1.65 * keys) *
      (narrow ? Math.max(1.04, 0.83 / aspect) : 1);
    const focusZ = z - 0.27 - 0.67 * portrait - 0.38 * keys;
    destination.set(
      x + radius * Math.cos(a),
      1.74 - 0.12 * portrait + 1.26 * keys,
      focusZ + radius * Math.sin(a),
    );
    view.position.copy(destination);
    focus.set(x, 0.91 + 0.21 * portrait - 0.085 * keys, focusZ);
    view.lookAt(focus);
    view.quaternion.slerp(camera.quaternion, 1 - blend);
    view.position.lerp(camera.position, 1 - blend);
    view.aspect = aspect;
    view.fov = lerp(camera.fov, narrow ? 50 : 42, blend);
    const width = 1000 * aspect;
    const offset = !narrow ? Math.min(183, 0.195 * width) : 0;
    view.setViewOffset(
      width,
      1000,
      lerp(
        camera.view?.enabled
          ? (camera.view.offsetX * width) / camera.view.fullWidth
          : 0,
        offset,
        blend,
      ),
      narrow ? 155 * blend : 0,
      width,
      1000,
    );
    view.updateMatrixWorld();
    return view;
  }
  return {
    controls,
    enter,
    render,
    leave,
    get active() {
      return !!player;
    },
    get moving() {
      return (
        closing ||
        elapsed < travel + 0.52 ||
        !!music?.playing ||
        Math.abs(turn - angles[angle]) > 0.005
      );
    },
    nearby(px: number, pz: number) {
      grand.root.visible = (px - x) ** 2 + (pz - z) ** 2 < 32 ** 2;
    },
  };
}
