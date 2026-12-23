import * as T from "three";
import { BenchWalk } from "./bench-walk";
import { buildGrand, seatZ, deck } from "./grand-piano";
import { assembly } from "./assembly";
import { preparation, schedule, type Schedule } from "./idle";
import { pianist } from "./pianist";
import { piano } from "./piano-place";
import { Recital, pieces, prepareScores, Soundboard } from "./recital";
import type { plaza } from "./plaza";
import type { StationSound } from "./sound";

type Playback = {
  index: number;
  seconds: number;
  message: string;
  cinematic: boolean;
};
// Each cell spans two measures. The audio clock chooses the shot, including
// after a late frame. Only the lens interpolation runs on the render clock.
// 0 audience, 1 portrait, 2 hands, 3 the floating terrace.
const sequences = [
  [0, 2, 1, 0, 3, 2, 1, 0],
  [0, 1, 2, 0, 2, 3, 1, 0],
  [0, 2, 0, 1, 3, 0, 2, 1],
  [0, 3, 1, 2, 0, 2, 3, 1],
];
export function concertShot(index: number, bar: number, ending: number) {
  const plan = sequences[index];
  if (!plan || bar < 0 || ending > 0.01) return 0;
  return plan[Math.floor(bar / 2) % plan.length];
}
export type Program = {
  pieces: typeof pieces;
  play: (id: number) => void;
  close: () => void;
  angle: () => void;
  direct: () => void;
  showList: (visible: boolean) => void;
  status: () => Playback;
  subscribe: (notify: () => void) => () => void;
};
const silent: readonly number[] = [];
// Wide over the open side, close portrait past the prop, overhead keyboard.
// Each change contributes a smooth step from its own starting time.
// Overlapping steps keep position, speed and acceleration continuous on
// another tap. Portrait and overhead never have to pass through wide.
function concertLens() {
  const shot = new T.Vector4(0, 0, 0, 0),
    goal = shot.clone(),
    requested = shot.clone();
  const changes: { delta: T.Vector4; age: number; duration: number }[] = [];
  function settle() {
    shot.copy(goal);
    requested.copy(goal);
    changes.length = 0;
  }
  return {
    shot,
    goal,
    reset() {
      goal.set(0, 0, 1, 0);
      settle();
    },
    get moving() {
      return changes.length > 0 || !requested.equals(goal);
    },
    step(dt: number, reduced: boolean, automated: boolean) {
      if (!this.moving) return;
      if (reduced) return settle();
      if (!requested.equals(goal)) {
        // A menu toggle can land on the same frame as an angle change.
        // Keep one duration per channel so a reversal cannot overshoot.
        // Use a longer glide for the director. A manual interruption
        // inherits the current glide so its deltas still cancel exactly.
        const duration =
          changes.find((change) => !change.delta.z)?.duration ??
          (automated ? 2.28 : 1.18);
        if (
          goal.x !== requested.x ||
          goal.y !== requested.y ||
          goal.w !== requested.w
        )
          changes.push({
            delta: new T.Vector4(
              goal.x - requested.x,
              goal.y - requested.y,
              0,
              goal.w - requested.w,
            ),
            age: 0,
            duration,
          });
        if (goal.z !== requested.z)
          changes.push({
            delta: new T.Vector4(0, 0, goal.z - requested.z, 0),
            age: 0,
            duration: 0.68,
          });
        requested.copy(goal);
      }
      shot.copy(goal);
      let count = 0;
      for (const change of changes) {
        change.age += dt;
        if (change.age >= change.duration) continue;
        shot.addScaledVector(
          change.delta,
          smooth(change.age, 0, change.duration) - 1,
        );
        changes[count++] = change;
      }
      changes.length = count;
    },
  };
}
const { smootherstep: smooth, lerp } = T.MathUtils;
const { x, z } = piano;
// Build off scene, in short idle slices. A fast approach can spend
// one slice per walking frame without waiting for a free idle callback.
export function prepareConcert(
  args: Parameters<typeof buildConcert>,
  ready: (stage?: ReturnType<typeof concert>) => void,
  failed: (error: unknown) => void,
  defer: Schedule = schedule,
) {
  const city = args[1];
  const work = preparation(defer);
  const steps = buildConcert(...args);
  function slice(until: number) {
    const pose = city.walker.pose;
    if (
      (pose.x - x) ** 2 + (pose.z - z) ** 2 >= 26 ** 2 &&
      !city.instrument.nearby()
    ) {
      ready();
      return;
    }
    try {
      do {
        const step = steps.next();
        if (step.done) {
          ready(step.value);
          return;
        }
      } while (performance.now() < until);
      work.queue(slice);
    } catch (error) {
      failed(error);
    }
  }
  work.queue(slice);
  return { advance: work.advance, clear: work.clear };
}

export function concert(...args: Parameters<typeof buildConcert>) {
  return assembly(buildConcert(...args)).finish();
}

function* buildConcert(
  scene: T.Scene,
  city: ReturnType<typeof plaza>,
  camera: T.PerspectiveCamera,
  sound: StationSound,
  wake: () => void,
  launch?: () => Worker,
) {
  const grand = yield* buildGrand(x, z, city.skyWeights);
  city.lightPiano?.(grand.lacquer, grand.inlay);
  yield* prepareScores();
  const view = new T.PerspectiveCamera(40, 1, 0.04, 300);
  const focus = new T.Vector3();
  const destination = new T.Vector3();
  const start = new T.Vector3();
  // Interpolate a boom around the moving pianist. A straight chord from
  // behind the tail to the audience can cut through the lid and the actor.
  const walkRay = new T.Vector3(),
    orbit = new T.Vector3();
  let homeAngle = 0,
    homeRange = 0,
    homeRise = 0;
  const wide = -2.59;
  const lens = concertLens();
  function setHome(reference: number) {
    homeRange = Math.max(
      0.1,
      camera.position.distanceTo(walkRay.set(start.x, 1.28, start.z)),
    );
    camera.getWorldDirection(walkRay).negate();
    const bearing = Math.atan2(walkRay.z, walkRay.x);
    homeAngle =
      reference +
      Math.atan2(Math.sin(bearing - reference), Math.cos(bearing - reference));
    homeRise = Math.asin(T.MathUtils.clamp(walkRay.y, -1, 1));
    walkRay.multiplyScalar(-homeRange).add(camera.position).sub(start);
  }
  const subject = city.actor;
  let player: ReturnType<typeof pianist> | undefined;
  let music: Recital | undefined;
  let bank: Soundboard | undefined;
  let index = -1,
    angle = 0,
    blend = 0,
    travel = 0,
    closing = false,
    elapsed = 0,
    nowKeys = silent;
  let message = "";
  let cinematic = true;
  let snapshot: Playback = {
    index,
    seconds: 0,
    message,
    cinematic,
  };
  function chooseShot(id: number) {
    angle = id;
    lens.goal.x = Number(id === 1);
    lens.goal.y = Number(id === 2);
    lens.goal.w = Number(id === 3);
  }
  let notify: (() => void) | undefined;
  // Use the active concert frame and audio clock. The panel does not
  // need its own interval while seated, paused or in a background tab.
  function publish() {
    const seconds = index < 0 ? 0 : Math.floor(music?.time ?? 0);
    if (
      snapshot.index === index &&
      snapshot.seconds === seconds &&
      snapshot.message === message &&
      snapshot.cinematic === cinematic
    )
      return;
    snapshot = { index, seconds, message, cinematic };
    notify?.();
  }
  let idleTime = 0;
  const seat = new T.Vector3(x, deck, z + seatZ);
  const walk = new BenchWalk();
  let reverse = 0,
    brakeTime = 0;
  function enter() {
    if (player) return;
    sound.hush();
    city.walker.stop();
    city.reaction.voice = undefined;
    player = pianist(subject, x, z, grand.touch);
    if (!sound.muted) bank = new Soundboard(launch, schedule);
    const p = city.walker.pose;
    start.set(p.x, -0.069, p.z);
    setHome(wide);
    walk.begin(p, city.walker.stride);
    travel = walk.duration;
    reverse = 0;
    elapsed = angle = blend = 0;
    lens.reset();
    idleTime = 0;
    closing = false;
    message = "";
    index = -1;
    publish();
    wake();
  }
  function stop(immediate = false) {
    if (music) music.stop(immediate);
    else bank?.pauseLocal();
    index = -1;
    publish();
    wake();
  }
  function play(id: number) {
    if (!player || closing || !pieces[id]) return;
    message = "";
    if (id === index) {
      stop();
      return;
    }
    if (sound.muted || document.hidden || !document.hasFocus()) {
      return;
    }
    if (!music) {
      const audio = sound.concert(() => stop(true));
      if (!audio) {
        message = "Thiết bị chưa mở được âm thanh.";
        publish();
        return;
      }
      music = new Recital(
        audio.ctx,
        audio.output,
        (bank ??= new Soundboard(launch, schedule)),
      );
    }
    sound.unlock();
    index = id;
    if (elapsed >= travel + 0.52) music.start(id);
    else bank?.prime(id);
    publish();
    wake();
  }
  function leave() {
    if (!player) return;
    player.leave();
    subject.body.position.copy(start);
    subject.body.rotation.set(0, city.walker.pose.heading, 0);
    player = undefined;
    if (music) music.dispose();
    else bank?.dispose();
    bank = undefined;
    music = undefined;
    sound.leaveConcert();
    grand.play(silent, 0, true);
    city.reaction.voice = undefined;
  }
  const controls: Program = {
    pieces,
    play,
    angle() {
      if (closing) return;
      cinematic = false;
      chooseShot(angle === 3 ? 0 : (angle + 1) % 3);
      publish();
      wake();
    },
    direct() {
      if (closing || reduced) return;
      cinematic = !cinematic;
      publish();
      wake();
    },
    showList(visible) {
      if (closing) return;
      lens.goal.z = Number(visible);
      wake();
    },
    close() {
      if (!closing) {
        if (elapsed === travel + 0.52) setHome(bearing());
        if (elapsed > 0 && elapsed < travel) {
          brakeTime = reverse = Math.min(0.36, elapsed, 2 * (travel - elapsed));
        }
        closing = true;
        stop();
      }
    },
    status: () => snapshot,
    subscribe(listener) {
      notify = listener;
      return () => {
        if (notify === listener) notify = undefined;
      };
    },
  };
  function bearing() {
    return wide - 1.21 * lens.shot.x + 0.88 * lens.shot.y;
  }
  let dt = 0,
    reduced = false;
  function pose() {
    if (elapsed >= travel) {
      const seated = smooth(elapsed, travel, travel + 0.52);
      player?.step(nowKeys, dt, reduced, seated, music?.lead);
    }
    frame();
  }
  // Resolve the camera after the pose and before the plaza culls the crowd.
  const staging = { pose, steps: walk, view };
  function render(delta: number, now: number, reduce: boolean) {
    dt = Math.min(0.1, delta);
    reduced = reduce;
    const duration = travel + 0.52;
    const before = elapsed;
    // On an interrupted walk, brake before retracing the same path.
    const step = Math.min(reverse, dt);
    const rewind = reverse
      ? dt - (step * (2 * reverse - step)) / brakeTime
      : dt;
    reverse -= step;
    elapsed = reduce
      ? closing
        ? 0
        : duration
      : T.MathUtils.clamp(elapsed + (closing ? -rewind : dt), 0, duration);
    if (before < duration && elapsed >= duration && index >= 0)
      music?.start(index);
    if (elapsed === duration && index >= 0 && !music?.playing) index = -1;
    publish();
    nowKeys = music?.keys ?? silent;
    if (cinematic && !closing) {
      const cue = music?.lead;
      chooseShot(!reduced && cue ? concertShot(index, cue.bar, cue.ending) : 0);
    }
    grand.play(nowKeys, dt, reduced, music?.lead);
    if (elapsed < travel) player?.leave();
    walk.step(elapsed, dt, closing, reduced);
    if (closing && elapsed === 0) {
      city.render(dt, now, reduced);
      leave();
      return camera;
    }
    city.render(dt, now, reduced, staging);
    return view;
  }
  function frame() {
    blend = smooth(elapsed / (travel + 0.52), 0, 1);
    lens.step(dt, reduced, cinematic);
    idleTime += reduced ? 0 : dt;
    const { x: portrait, y: keys, z: list, w: terrace } = lens.shot;
    const a = bearing() + 0.024 * Math.sin(idleTime * 0.25) + terrace * 0.36;
    const aspect = camera.aspect;
    const narrow = aspect <= 1;
    const side = 1 - portrait - keys;
    // Look almost straight down in the keyboard shot. Keep this elevation
    // on narrow screens so the pianist's head cannot hide the bass notes.
    const reach = narrow ? Math.max(1.04, 0.83 / aspect) : 1;
    // Clamp each end before interpolating to keep a smooth zoom when
    // the list is toggled mid-orbit on a wide display.
    const distance = narrow
      ? Math.max(1.57, 1.66 / aspect)
      : lerp(Math.max(1.57, 2.2 / aspect), Math.max(1.57, 3.4 / aspect), list);
    const portraitRange = lerp(1.62, 2.26, list);
    const radius =
      (3.62 * side + portraitRange * portrait + 5.6 * terrace) * reach +
      0.08 * distance * keys;
    const focusZ = z - 0.27 - 0.67 * portrait - 0.46 * keys;
    const focusY = 0.91 + 0.21 * portrait - 0.11 * keys;
    const rise =
      0.83 * side + 4.75 * terrace + 0.5 * portrait + 0.9968 * distance * keys;
    if (blend === 1) {
      focus.set(x, focusY, focusZ);
      destination.set(
        x + radius * Math.cos(a),
        focusY + rise,
        focusZ + radius * Math.sin(a),
      );
    } else {
      const range = lerp(homeRange, Math.hypot(radius, rise), blend);
      const azimuth = lerp(homeAngle, a, blend);
      const pitch = lerp(homeRise, Math.atan2(rise, radius), blend);
      const horizontal = range * Math.cos(pitch);
      orbit.set(x, focusY, focusZ).sub(seat);
      focus.copy(walkRay).lerp(orbit, blend).add(subject.body.position);
      destination
        .set(
          horizontal * Math.cos(azimuth),
          range * Math.sin(pitch),
          horizontal * Math.sin(azimuth),
        )
        .add(focus);
      // Rise over the instrument on a long arc, including a portrait
      // lens approaching from behind. The ends match both live cameras.
      const clearance =
        1 - smooth(Math.hypot(destination.x - x, destination.z - z), 1.72, 2.5);
      const lift =
        clearance * smooth(blend, 0, 0.16) * (1 - smooth(blend, 0.75, 1));
      destination.y += Math.max(0, 3.12 - destination.y) * lift;
    }
    view.position.copy(destination);
    view.lookAt(focus);
    view.aspect = aspect;
    view.fov = lerp(camera.fov, narrow ? 50 : 42, blend);
    const width = 1000 * aspect;
    const offset = narrow
      ? 0
      : list * lerp(Math.min(183, 0.195 * width), 0.19 * width, keys);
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
      narrow ? 155 * blend * list : 0,
      width,
      1000,
    );
    view.updateMatrixWorld();
  }
  scene.add(grand.root);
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
        !!player?.settling ||
        lens.moving
      );
    },
    instrument: grand.root,
  };
}
