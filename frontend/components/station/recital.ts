import { fingerScore, type Fingering } from "./fingering";
import { keyPickup } from "./keyboard";
import { speakerDelay } from "./audio-clock";
import { type WaveRequest, rate, synthesize, renderWave } from "./piano-wave";
import { assembly } from "./assembly";
import { preparation as idleWork, type Schedule } from "./idle";
type Strike = {
  key: number;
  anchor: number;
  left: boolean;
  at: number;
  lift: number;
  damp: number;
  level: number;
};

type Piece = {
  title: string;
  composer: string;
  duration: number;
  bar: number;
  notes: Strike[];
  fingering?: Fingering;
  pedals: { down: number; up: number }[];
};

// A finger can leave its key well before the pedal damps the strings.
// Use seconds for both timelines, so dropped visual frames cannot skew the music.
function score(title: string, composer: string, bpm: number, beatsPerBar = 4) {
  const beat = 60 / bpm;
  const notes: Strike[] = [];
  const pedals: Piece["pedals"] = [];
  function play(
    key: number,
    at: number,
    length: number,
    velocity: number,
    pedal = 0,
    left = key < 60,
  ) {
    // Multiple notes under the same damper lift share one foot gesture.
    if (pedal > at && pedals.at(-1)?.up !== pedal * beat)
      // Catch just after the attack. Even the quickest change has a
      // clean release between strokes on a 24 Hz display.
      pedals.push({ down: at * beat + 0.022, up: pedal * beat });
    notes.push({
      key,
      anchor: key,
      left,
      at: at * beat,
      lift: (at + length * 0.9) * beat,
      damp: Math.max(at + length, pedal) * beat,
      level: velocity,
    });
  }
  function chord(keys: number[], at: number, length: number, velocity: number) {
    keys.forEach((k, i) => play(k, at + 0.018 * i, length, velocity));
  }
  function finish(): Piece {
    notes.sort((a, b) => a.at - b.at);
    // An octave roll can straddle two render frames. Keep the wrist on
    // the leading finger even during the few ms only the last note rings.
    // Individual hammers, lights and strings retain their own timings.
    const first: (Strike | undefined)[] = [];
    for (const note of notes) {
      // Follow the scored hand even when a phrase crosses middle C.
      const side = note.left ? 1 : 0;
      const start = first[side];
      if (start && note.at - start.at <= 0.055) note.anchor = start.key;
      else first[side] = note;
    }
    const end = notes.reduce((max, n) => Math.max(n.damp, max), 0);
    return {
      title,
      composer,
      duration: end + 0.84,
      bar: beat * beatsPerBar,
      pedals,
      notes,
    };
  }
  return { play, chord, finish };
}

// Ninth symphony, finale. The small notes in the middle section take
// half a beat. Give the last statement octave support and a broader cadence.
function joy() {
  const { play, chord, finish } = score(
    "Khúc hoan ca · Giao hưởng số 9",
    "Ludwig van Beethoven",
    88,
  );
  const opening = [
    [64, 64, 65, 67],
    [67, 65, 64, 62],
    [60, 60, 62, 64],
  ];
  const tune = [
    ...opening,
    [64, 62, 62],
    ...opening,
    [62, 60, 60],
    [62, 62, 64, 60],
    [62, 64, 65, 64, 60],
    [62, 64, 65, 64, 62],
    [60, 62, 55],
    ...opening,
    [62, 60, 60],
  ];
  const tonic = [36, 48, 52, 55],
    dominant = [31, 47, 50, 53],
    subdominant = [41, 45, 48, 53];
  const bass = [
    tonic,
    dominant,
    tonic,
    dominant,
    tonic,
    dominant,
    subdominant,
    tonic,
    dominant,
    tonic,
    dominant,
    dominant,
    tonic,
    dominant,
    subdominant,
    tonic,
  ];
  tune.forEach((line, i) => {
    const bar = 4 * i;
    const dynamic = i < 4 ? 0.77 : i < 8 ? 0.88 : i < 12 ? 0.79 : 0.97;
    const lengths =
      line.length === 5
        ? [1, 0.5, 0.5, 1, 1]
        : i === 11
          ? [1, 1, 2]
          : [1.5, 0.5, 2];
    let time = bar;
    line.forEach((key, j) => {
      const length = line.length === 4 ? 1 : lengths[j];
      const end = i === 15 && j === 2;
      play(key, time, end ? 3 : length, dynamic * (j === 0 ? 1 : 0.93));
      if (i >= 12) play(key + 12, time + 0.012, end ? 3 : length, 0.42);
      time += length;
    });
    const [root, ...triad] = bass[i];
    if (i === 15 || i === 7) {
      play(43, bar, 1.7, 0.67);
      chord([47, 50, 53], bar + 0.02, 1.65, 0.45);
      play(36, bar + 2, i === 15 ? 3 : 1.6, 0.78);
      chord([43, 48, 64, 67], bar + 2, i === 15 ? 3 : 1.6, 0.52);
    } else {
      play(root, bar, 0.82, 0.62, bar + 1.8);
      chord(triad, bar + 1, 0.78, 0.39);
      play(root + 12, bar + 2, 0.84, 0.56);
      chord(triad, bar + 3, 0.78, 0.39);
    }
  });
  return finish();
}

// An excerpt of BWV 846 with a short return to the home key. Let each
// bass pair ring under the detached semiquavers until the harmony changes.
function prelude() {
  const { play, chord, finish } = score(
    "Khúc dạo đầu Đô trưởng · BWV 846",
    "Johann Sebastian Bach",
    72,
  );
  const arpeggios = [
    [48, 52, 55, 60, 64],
    [48, 50, 57, 62, 65],
    [47, 50, 55, 62, 65],
    [48, 52, 55, 60, 64],
    [48, 52, 57, 64, 69],
    [48, 50, 54, 57, 62],
    [47, 50, 55, 62, 67],
    [47, 48, 52, 55, 60],
    [45, 48, 52, 55, 60],
    [38, 45, 50, 54, 60],
    [43, 47, 50, 55, 59],
    [43, 47, 53, 55, 62],
    [36, 43, 52, 55, 60],
  ];
  arpeggios.forEach((keys, i) => {
    const dynamic = 0.66 + 0.13 * Math.sin(i * 0.71);
    for (let h = 0; h < 2; h++) {
      const at = 4 * i + h * 2;
      [0, 1, 2, 3, 4, 2, 3, 4].forEach((k, j) => {
        const length = k < 2 ? 1.85 - j * 0.25 : 0.27;
        play(
          keys[k],
          at + j * 0.25,
          length,
          dynamic * [0.88, 0.62, 0.72, 0.8, 1][k],
          at + 1.92,
          k < 2,
        );
      });
    }
  });
  [36, 48, 52, 55, 60, 64].forEach((key, i) =>
    play(key, 52 + 0.018 * i, 3, 0.56, 0, i < 2),
  );
  return finish();
}

const station = "AIE · Sáng tác mới";
function rain() {
  const { play, chord, finish } = score(
    "Hạt mưa trên vành sao",
    station,
    66,
    3,
  );
  const harmonies = [
    [39, 46, 53, 55],
    [34, 41, 48, 50],
    [36, 43, 50, 51],
    [32, 39, 46, 48],
    [41, 48, 55, 56],
    [43, 50, 53, 58],
  ];
  const route = [0, 1, 2, 3, 0, 1, 4, 3, 2, 1, 3, 0, 4, 5, 3, 0];
  // Six quavers per measure. Zero ties the previous note through the slot.
  const melody = [
    [0, 0, 0, 70, 0, 67],
    [65, 0, 0, 62, 0, 0],
    [63, 0, 67, 72, 0, 70],
    [0, 0, 0, 0, 0, 0],
    [75, 0, 0, 70, 0, 67],
    [65, 0, 0, 62, 0, 65],
    [68, 0, 67, 65, 0, 63],
    [60, 0, 0, 0, 0, 0],
    [67, 0, 0, 72, 0, 75],
    [77, 0, 0, 74, 0, 70],
    [75, 0, 72, 70, 0, 68],
    [67, 0, 0, 65, 0, 63],
    [65, 0, 0, 68, 0, 72],
    [74, 0, 0, 77, 0, 70],
    [75, 0, 72, 70, 0, 67],
    [63, 0, 0, 0, 0, 0],
  ];
  route.forEach((id, i) => {
    const bar = i * 3,
      keys = harmonies[id];
    const swell = 0.65 + 0.27 * Math.sin((i * Math.PI) / 16);
    [0, 1, 2, 3, 2, 1].forEach((k, j) => {
      if (i === 15 && j >= 3) return;
      play(
        keys[k],
        bar + j * 0.5,
        0.52,
        swell * [0.83, 0.54, 0.51, 0.66, 0.48, 0.41][j],
        bar + 2.95,
      );
    });
    const line = melody[i];
    line.forEach((key, j) => {
      if (!key) return;
      let last = j + 1;
      while (last < 6 && !line[last]) last++;
      const length = (last - j) * 0.5;
      play(key, bar + j * 0.5 + 0.025, length, swell, bar + 2.95);
      if (i >= 8 && i < 14 && j === 0)
        play(key - 7, bar + 0.01, length, 0.32, 0, false);
    });
  });
  chord([39, 46, 51, 63, 70, 75], 48, 3.2, 0.49);
  return finish();
}

function orbit() {
  const { play, chord, finish } = score("Tín hiệu từ quỹ đạo", station, 102);
  const harmonies = [
    [38, 45, 50, 53, 57],
    [41, 48, 53, 57, 60],
    [43, 50, 55, 59, 62],
    [36, 43, 48, 52, 55],
    [33, 40, 45, 48, 52],
    [34, 41, 46, 50, 53],
  ];
  const route = [0, 0, 1, 3, 2, 0, 1, 3, 4, 5, 1, 2, 0, 3, 2, 0, 5, 3, 0, 0];
  const signal = [
    [69, 72, 76, 74],
    [69, 72, 67, 65],
    [69, 72, 77, 76],
    [72, 67, 64, 67],
    [71, 74, 79, 76],
    [74, 69, 65, 64],
    [65, 69, 72, 77],
    [76, 72, 67, 64],
    [64, 69, 72, 76],
    [77, 74, 70, 69],
    [72, 77, 81, 79],
    [79, 74, 71, 67],
    [81, 76, 74, 69],
    [79, 76, 72, 67],
    [74, 79, 83, 81],
    [81, 76, 77, 74],
    [77, 74, 70, 69],
    [72, 67, 64, 62],
    [65, 69, 76, 74],
    [62],
  ];
  route.forEach((id, i) => {
    const bar = i * 4,
      keys = harmonies[id];
    const rise = 0.62 + 0.36 * Math.sin((Math.PI * i) / 20);
    if (i === 19) {
      chord([38, 45, 50, 62, 69, 74], bar, 4, 0.58);
      return;
    }
    // At the B3 reprise the thumb already on B3 repeats the lower
    // octave. Give the rising D4 to the right hand under its held B4.
    const exchange = i === 11;
    const pattern = i < 4 || i > 15 ? [0, 1, 2, 3] : [0, 1, 2, 3, 1, 2, 4, 3];
    pattern.forEach((k, j) => {
      play(
        keys[k],
        bar + (j * 4) / pattern.length,
        0.52,
        rise * (k === 0 ? 0.8 : 0.5),
        bar + 3.95,
        !(exchange && k === 4),
      );
    });
    signal[i].forEach((key, j) => {
      const tick = [0, 1.5, 2, 3.5][j];
      play(
        key,
        bar + tick + 0.014,
        [1.4, 0.5, 1.3, 0.48][j],
        rise * (j % 2 ? 0.78 : 1),
      );
      if (i >= 10 && i < 16 && j % 2 === 0)
        play(key - 12, bar + tick, 1.1, 0.43, 0, exchange && j === 2);
    });
  });
  return finish();
}

const repertoire = [joy(), prelude(), rain(), orbit()];
// Fingering adjusts note lifts. Do this once per score, in separate idle
// slices alongside the grand, before scheduling its first strike.
function prepareHands(piece: Piece) {
  piece.fingering ??= fingerScore(piece.notes);
}
export function* prepareScores() {
  for (const piece of repertoire) {
    if (piece.fingering) continue;
    prepareHands(piece);
    yield;
  }
}
export const pieces: ReadonlyArray<{
  title: string;
  composer: string;
  duration: number;
}> = repertoire.map(({ title, composer, duration }) => ({
  title,
  composer,
  duration,
}));

const rootOf = (key: number) => Math.round(key / 3) * 3;
type Wave = { key: number; data: Float32Array };

const releaseTail = 0.8;
const transpose = (key: number, root: number) => 2 ** ((key - root) / 12);
// Each root can serve several pitches and pieces. Keep enough frames for
// the longest pedal and damper tail, including faster transposed playback.
const lengths = new Map<number, number>();
for (const piece of repertoire) {
  for (const note of piece.notes) {
    const root = rootOf(note.key);
    const seconds =
      (note.damp + releaseTail - note.at) * transpose(note.key, root);
    const frames = Math.ceil(rate * seconds) + 128;
    if (frames > (lengths.get(root) ?? 0)) lengths.set(root, frames);
  }
}

// One bank for the visit to the bench. Render the possible opening chords
// during the walk to the seat. Only a chosen piece needs its remaining keys.
export class Soundboard {
  private worker?: Worker;
  private requested = new Set<number>();
  private ready = new Map<number, Float32Array>();
  private samples = new Map<number, AudioBuffer>();
  private readonly local?: ReturnType<typeof idleWork>;
  private paused = false;
  private partial?: {
    key: number;
    wave: ReturnType<typeof assembly<Float32Array>>;
  };
  constructor(launch?: () => Worker, defer?: Schedule) {
    if (defer) this.local = idleWork(defer);
    if (launch) {
      try {
        const worker = (this.worker = launch());
        const failed = () => {
          if (worker !== this.worker) return;
          this.endWorker();
          this.queueLocal();
        };
        worker.onmessage = ({ data: reply }: MessageEvent<Wave>) => {
          if (worker !== this.worker) return;
          if (
            !(reply?.data instanceof Float32Array) ||
            reply.data.length !== lengths.get(reply.key)
          )
            return failed();
          if (this.requested.delete(reply.key))
            this.ready.set(reply.key, reply.data);
        };
        worker.onerror = worker.onmessageerror = failed;
      } catch {
        this.endWorker();
      }
    }
    for (const piece of repertoire) this.prepare(piece, 0.24);
  }
  // Keep a partially rendered sample for a restart at the bench.
  pauseLocal() {
    this.paused = true;
    this.local?.clear();
  }

  // Some WebViews block workers. Spend idle time during the walk to
  // the bench on the opening chords, then follow the same lookahead.
  private queueLocal() {
    if (
      this.paused ||
      this.worker ||
      !this.local ||
      this.local.busy ||
      !this.requested.size
    )
      return;
    this.local.queue((until) => {
      const key = this.requested.values().next().value;
      if (key === undefined) return;
      const { wave } = (this.partial ??= {
        key,
        wave: assembly(renderWave(new Float32Array(lengths.get(key)!), key)),
      });
      do {
        if (wave.advance()) {
          this.ready.set(key, wave.finish());
          this.partial = undefined;
          this.requested.delete(key);
          break;
        }
      } while (performance.now() < until);
      this.queueLocal();
    });
  }
  // A selection during the walk leaves time for the first phrase.
  // Keep the partial sample, but skip the other unstarted introductions.
  prime(index: number) {
    const piece = repertoire[index];
    if (!piece) return;
    if (!this.worker) {
      this.requested.clear();
      if (this.partial) this.requested.add(this.partial.key);
    }
    this.prepare(piece, 1.6);
  }
  prepare(piece: Piece, until: number, cursor = 0) {
    if (!this.worker && !this.local) return cursor;
    this.paused = false;
    const notes = piece.notes;
    while (cursor < notes.length && notes[cursor].at <= until) {
      const key = rootOf(notes[cursor++].key);
      if (
        this.requested.has(key) ||
        this.ready.has(key) ||
        this.samples.has(key)
      )
        continue;
      this.requested.add(key);
      if (!this.worker) continue;
      try {
        this.worker.postMessage({
          key,
          frames: lengths.get(key)!,
        } satisfies WaveRequest);
      } catch {
        this.endWorker();
        if (!this.local) break;
      }
    }
    this.queueLocal();
    return cursor;
  }
  sample(ctx: AudioContext, key: number) {
    const root = rootOf(key);
    let sample = this.samples.get(root);
    if (!sample) {
      sample = ctx.createBuffer(1, lengths.get(root) ?? rate * 4, rate);
      const data = sample.getChannelData(0);
      // If playback catches up, finish only the remaining harmonics.
      this.requested.delete(root);
      let wave = this.ready.get(root);
      if (this.partial?.key === root) {
        wave = this.partial.wave.finish();
        this.partial = undefined;
      }
      if (wave) {
        data.set(wave);
        this.ready.delete(root);
      } else synthesize(data, root);
      this.samples.set(root, sample);
    }
    return sample;
  }
  private endWorker() {
    if (!this.worker) return;
    this.worker.onmessage =
      this.worker.onerror =
      this.worker.onmessageerror =
        null;
    this.worker.terminate();
    this.worker = undefined;
  }
  dispose() {
    this.local?.clear();
    this.partial = undefined;
    this.endWorker();
    this.requested.clear();
    this.samples.clear();
    this.ready.clear();
  }
}
// The hands get one preparation arc before the first downbeat.
export const preparation = 0.15;
export type HandCue = { key: number; delay: number; held: number };
export type RecitalCue = {
  left: HandCue;
  right: HandCue;
  bar: number;
  accent: number;
  ending: number;
  pedal: number;
  ringing: number;
  depth?: Float32Array;
  pressure?: Float32Array;
  fingering?: Fingering;
  seconds?: number;
};

type Voice = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode;
  note: Strike;
};

export class Recital {
  readonly lead: RecitalCue = {
    bar: -1,
    accent: 0,
    ending: 0,
    pedal: 0,
    ringing: 0,
    left: { key: 0, delay: Infinity, held: 0 },
    right: { key: 0, delay: Infinity, held: 0 },
  };
  private readonly live = new Set<Voice>();
  private readonly fading = new Set<Voice>();
  private readonly held: number[] = [];
  private readonly depth = new Float32Array(88);
  private readonly pressure = new Float32Array(88);
  private piece?: Piece;
  private startTime = 0;
  private audibleAt = 0;
  private index = 0;
  private ahead = 0;
  private pedalIndex = 0;
  private timer?: ReturnType<typeof setInterval>;
  private disposed = false;
  constructor(
    private readonly ctx: AudioContext,
    private readonly output: AudioNode,
    private readonly bank = new Soundboard(),
  ) {}

  get time() {
    return this.piece
      ? Math.min(
          this.piece.duration,
          Math.max(0, this.ctx.currentTime - this.audibleAt),
        )
      : 0;
  }
  get playing() {
    return !!this.piece && this.time < this.piece.duration;
  }
  get keys(): readonly number[] {
    this.held.length = 0;
    const t = this.ctx.currentTime - this.audibleAt;
    const { left, right } = this.lead;
    left.delay = right.delay = Infinity;
    left.held = right.held = 0;
    const cue = this.lead;
    const piece = this.piece;
    cue.ringing = cue.pedal = cue.accent = cue.ending = 0;
    cue.bar = -1;
    cue.depth = undefined;
    cue.pressure = undefined;
    cue.fingering = undefined;
    if (!piece || t >= piece.duration) return this.held;
    cue.depth = this.depth;
    cue.pressure = this.pressure;
    cue.fingering = piece.fingering;
    cue.seconds = t;
    this.depth.fill(0);
    this.pressure.fill(0);
    // Follow the score clock even when the visual clock drops a frame.
    // The last rolled chord has a different length in every piece.
    cue.bar = Math.max(0, t / piece.bar);
    // Follow the audible sustain, including silent gaps between finger
    // lifts. A late frame skips completed changes without replaying them.
    const pedals = piece.pedals;
    while (this.pedalIndex < pedals.length && t >= pedals[this.pedalIndex].up)
      this.pedalIndex++;
    const stroke = pedals[this.pedalIndex];
    if (stroke && t > stroke.down) {
      const u = Math.min(1, (t - stroke.down) / 0.105, (stroke.up - t) / 0.085);
      cue.pedal = u * u * (3 - 2 * u);
    }
    const last = piece.notes[piece.notes.length - 1].at;
    cue.ending = Math.max(0, (t - last) / (piece.duration - last));
    // Scheduled voices are ordered by attack. A sustained bass can
    // outlast several new gestures. The latest held note owns the wrist,
    // while all notated keys keep their individual release curves.
    for (const { note } of this.live) {
      const delay = note.at - t;
      // The hammer strikes near the bottom of a 36 ms downstroke.
      // Return independently of the damper and merge overlapping unisons.
      // Sample both curves at speaker time, including after a missed frame.
      if (delay < keyPickup && t < note.lift + 0.048) {
        const u = Math.min(
          1,
          (keyPickup - delay) / 0.036,
          (note.lift + 0.048 - t) / 0.048,
        );
        const key = note.key - 21;
        const travel = u * u * (3 - 2 * u);
        this.depth[key] = Math.max(this.depth[key], travel);
        // The fingertip unloads before lift. The spring keeps moving
        // after that, but a returning key must not glow on its own.
        if (t < note.lift) {
          const force = Math.min(1, (note.lift - t) / 0.032);
          this.pressure[key] = Math.max(
            this.pressure[key],
            travel * force * force * (3 - 2 * force),
          );
        }
      }
      if (delay <= 0 && delay > -0.46) {
        const decay = 1 + delay / 0.46;
        cue.accent = Math.max(cue.accent, note.level * decay * decay);
      }
      // Keep the physical key down until its notated lift. Wrists can
      // already be crossing to the next group during the sustain.
      if (delay > 0 && delay <= preparation) {
        const hand = note.left ? left : right;
        if (delay < hand.delay) {
          hand.key = note.anchor;
          hand.delay = delay;
        }
      }
      // A sustained pitch can linger on the lid after the physical key
      // rises. Never keep the hand down for the damper tail.
      if (cue.pedal > 0 && t >= note.lift && t < note.damp)
        cue.ringing |= 1 << note.key % 12;
      if (delay <= 0 && t < note.lift) {
        // A short note ending must not clear the other fingers' support.
        const hand = note.left ? left : right;
        hand.held = note.anchor;
        if (!this.held.includes(note.key)) this.held.push(note.key);
      }
    }
    return this.held;
  }
  start(index: number) {
    if (this.disposed || !Number.isInteger(index) || !repertoire[index]) return;
    this.stop();
    this.piece = repertoire[index];
    prepareHands(this.piece);
    this.ahead = 0;
    this.startTime = this.ctx.currentTime + preparation;
    this.audibleAt = this.startTime + speakerDelay(this.ctx);
    this.index = 0;
    this.timer = setInterval(this.schedule, 100);
    this.schedule();
  }
  stop(immediate = false) {
    this.bank.pauseLocal();
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    this.piece = undefined;
    this.lead.left.delay = this.lead.right.delay = Infinity;
    this.lead.left.held = this.lead.right.held = 0;
    this.pedalIndex = this.lead.pedal = this.lead.ringing = 0;
    this.lead.accent = this.lead.ending = 0;
    this.lead.bar = -1;
    this.lead.depth = undefined;
    this.lead.pressure = undefined;
    this.lead.fingering = undefined;
    this.held.length = 0;
    const now = this.ctx.currentTime;
    for (const voice of this.live) {
      const { source, gain, note } = voice;
      if (
        immediate ||
        this.ctx.state !== "running" ||
        this.startTime + note.at >= now
      ) {
        source.stop(now);
        this.release(voice);
      } else {
        // The retiring voice belongs to the old score only. A quick switch
        // can't reopen its release or reactivate a key from the previous tune.
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, 0.01);
        this.fading.add(voice);
        source.stop(now + 0.055);
      }
    }
    this.live.clear();
    if (immediate)
      for (const voice of this.fading) {
        voice.source.stop(now);
        this.release(voice);
      }
  }
  dispose() {
    this.stop(true);
    this.disposed = true;
    this.bank.dispose();
  }
  private release(voice: Voice) {
    voice.source.onended = null;
    voice.source.disconnect();
    voice.gain.disconnect();
    voice.pan.disconnect();
    this.live.delete(voice);
    this.fading.delete(voice);
  }

  // The wall timer just replenishes the AudioContext queue. Never replay
  // missed notes in a burst after a tab suspension or a long rendering frame.
  private schedule = () => {
    if (!this.piece) return;
    const now = this.ctx.currentTime;
    const t = now - this.startTime;
    if (t >= this.piece.duration) {
      clearInterval(this.timer);
      this.timer = undefined;
      return;
    }
    const notes = this.piece.notes;
    // First frame only primes the opening attack. Spread sample creation
    // for arpeggios across scheduler ticks, especially on low-power phones.
    const horizon = this.index === 0 ? 0.2 : 0.48;
    while (this.index < notes.length && notes[this.index].at < t + horizon) {
      const note = notes[this.index++];
      if (note.at < t - 0.035) continue;
      const root = rootOf(note.key);
      const sample = this.bank.sample(this.ctx, note.key);
      const source = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      const pan = this.ctx.createStereoPanner();
      const at = Math.max(now, this.startTime + note.at);
      const damp = this.startTime + note.damp;
      const end = damp + releaseTail;
      source.buffer = sample;
      source.playbackRate.value = transpose(note.key, root);
      pan.pan.value = (note.key - 57) / 80;
      gain.gain.value = note.level * 0.46;
      gain.gain.setTargetAtTime(0, damp, 0.112);
      source.connect(gain).connect(pan).connect(this.output);
      const voice = { source, gain, pan, note };
      source.onended = () => this.release(voice);
      this.live.add(voice);
      source.start(at);
      source.stop(end);
    }
    // Stay about a second ahead of the audio queue without preparing
    // the entire piece on selection. Never backfill a skipped passage.
    this.ahead = this.bank.prepare(
      this.piece,
      t + 1.6,
      Math.max(this.index, this.ahead),
    );
  };
}
