export type MusicTheme = "interstellar" | "nocturne";

// Interstellar / Day One (Hans Zimmer), chamber arrangement for the station.
// In 6/8 the moving voice climbs towards a repeated high E. Leave space
// between statements for the room ambience and short spoken lines.
const pulse = 60 / 52;
const harmony = [
  [41, 48, 57, 64], // Fmaj7
  [43, 52, 59, 64], // Em/G
  [45, 52, 60, 64], // Am
  [43, 50, 59, 64], // G6
];
const cantus = [69, 71, 72, 74];
const dynamics = [0.76, 0.87, 0.96, 0.69, 0.9, 1, 0.84, 0.64];

// Original three-movement nocturne. The open fifths share a high A or E.
// The bass falls away under the pipe ostinato before the strings return.
const chords = [
  [38, 45, 53, 57, 64], // Dm9
  [34, 46, 53, 60, 65], // Bb add9
  [41, 48, 57, 60, 64], // Fmaj7
  [36, 43, 52, 55, 62], // C add9
  [31, 43, 50, 57, 58], // Gm9
  [33, 45, 52, 58, 62], // A suspended
];
const paths = [
  [0, 1, 2, 3, 4, 0, 1, 5],
  [0, 3, 4, 1, 2, 3, 1, 0],
  [2, 1, 0, 3, 4, 1, 5, 0],
];
const beat = 60 / 76;
const bar = 8 * beat;
const musicGain = 3.4; // +5.5 dB relative to the previous music bus
const fadeIn = 0.8;

export class StationScore {
  private readonly bus: GainNode;
  private theme: MusicTheme = "interstellar";
  private readonly flute: PeriodicWave;
  private readonly pipe: PeriodicWave;
  private readonly velvet: PeriodicWave;
  private readonly voices = new Map<
    OscillatorNode,
    { onset: number; release: () => void }
  >();
  private timer?: number;
  private disposed = false;
  private next = 0;
  private startTime = 0;
  private quietAt = 0;
  private phrase = 0;
  private path = 0;

  constructor(
    private readonly ctx: AudioContext,
    output: AudioNode,
  ) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(output);
    this.flute = ctx.createPeriodicWave(
      new Float32Array(7),
      new Float32Array([0, 1, 0.065, 0.16, 0.028, 0.045, 0.009]),
    );
    this.pipe = ctx.createPeriodicWave(
      new Float32Array(9),
      new Float32Array([0, 1, 0.13, 0.38, 0.09, 0.031, 0.08, 0.01, 0.045]),
    );
    this.velvet = ctx.createPeriodicWave(
      new Float32Array(6),
      new Float32Array([0, 1, 0.27, 0.11, 0.035, 0.014]),
    );
  }

  start(theme: MusicTheme = "interstellar") {
    if (this.disposed) return;
    if (theme !== this.theme) {
      this.stop();
      this.theme = theme;
      this.path = this.phrase = 0;
    }
    if (this.timer !== undefined) return;
    // A quick toggle must not reopen the previous chord's release.
    this.startTime = Math.max(this.ctx.currentTime, this.quietAt) + 0.03;
    this.next = this.startTime;
    this.bus.gain.setValueAtTime(0, this.startTime);
    this.bus.gain.linearRampToValueAtTime(musicGain, this.startTime + fadeIn);
    this.timer = window.setInterval(this.schedule, 1000);
    this.schedule();
  }

  stop(immediate = false) {
    if (this.timer === undefined && (!immediate || !this.voices.size)) return;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    const now = this.ctx.currentTime;
    const fade = this.bus.gain;
    // Mute and visibility changes also retire a previous release. A
    // suspended context may never deliver the scheduled ended callback.
    if (immediate) {
      fade.cancelScheduledValues(now);
      fade.setValueAtTime(0, now);
      this.quietAt = now;
      for (const [osc, voice] of this.voices) {
        osc.stop(now);
        voice.release();
      }
      return;
    }
    fade.cancelScheduledValues(Math.max(this.startTime, now));
    if (now > this.startTime) {
      fade.setValueAtTime(
        musicGain * Math.min(1, (now - this.startTime) / fadeIn),
        now,
      );
      this.quietAt = now + 0.16;
      fade.linearRampToValueAtTime(0, this.quietAt);
    }
    for (const [osc, voice] of this.voices) {
      // A suspended context cannot deliver ended events. Drop queued
      // notes immediately even if the listener toggles before unlock.
      if (voice.onset >= now) {
        osc.stop(now);
        voice.release();
      } else osc.stop(this.quietAt);
    }
  }

  dispose() {
    this.disposed = true;
    this.stop(true);
    this.bus.disconnect();
  }

  // The wall timer only fills the queue. All onsets, including echoes,
  // run on the audio clock, with no accumulated drift or catch-up bursts.
  private schedule = () => {
    const now = this.ctx.currentTime;
    if (this.timer === undefined || this.next > now + 1.5) return;
    const t = Math.max(now + 0.02, this.next);
    if (this.theme === "interstellar") {
      this.dayOne(t);
      this.next = t + 2 * pulse;
      if (++this.phrase === harmony.length) {
        this.phrase = 0;
        this.path = (this.path + 1) % dynamics.length;
      }
      return;
    }
    const chord = chords[paths[this.path][this.phrase]];
    const side = this.phrase % 2 ? -1 : 1;
    chord.forEach((note, i) => {
      const pan = [0, -0.26, 0.42, -0.48, 0.22][i] * side;
      const level = [0.041, 0.025, 0.022, 0.017, 0.014][i];
      this.tone(note, t + i * 0.07, level, pan, true);
      // A slightly drifting pair brings out the upper chord without a
      // constant modulation effect on the root.
      if (i === 2 || i === 3)
        this.tone(note, t + 0.3, 0.011, -pan, true, i === 2 ? -5 : 6);
    });

    // Each reply steps over the bar in groups of 3, 3 and 2. The
    // final bar leaves space for the resonance of the low organ.
    if (this.phrase !== 7) {
      const motif = this.path === 1 ? [1, 3, 2, 4, 3, 2] : [2, 3, 4, 3, 2, 1];
      const count = this.path === 2 || this.phrase === 3 ? 6 : 4;
      for (let i = 0; i < count; i++) {
        const onset = t + beat * [0, 1.5, 3, 4.5, 6, 7][i];
        this.tone(
          chord[motif[i]] + 12,
          onset,
          i % 2 ? 0.013 : 0.023,
          side * (i % 2 ? 0.33 : -0.26),
        );
      }
    }
    this.next = t + bar;
    if (++this.phrase === paths[this.path].length) {
      this.phrase = 0;
      this.path = (this.path + 1) % paths.length;
    }
  };

  private dayOne(t: number) {
    const [root, fifth, inner, high] = harmony[this.phrase];
    const level = dynamics[this.path];
    const swell = this.path === 2 || this.path === 5;
    const rest = this.path === 3 || this.path === 7;
    const pan = this.path % 2 ? -0.17 : 0.17;
    const bass = swell ? root - 12 : root;
    this.tone(bass, t, 0.043 * level, 0, true);
    this.tone(fifth, t + 0.045, 0.025 * level, -0.48, true, -4);
    this.tone(inner, t + 0.085, 0.023 * level, 0.46, true, 4);
    this.tone(high, t + 0.12, 0.016 * level, -0.21, true, -2);
    if (swell) this.tone(root, t + 0.1, 0.026, 0.16, true, 2);

    if (rest) {
      this.tone(inner + 12, t, 0.021, pan);
      if (this.phrase !== 3) this.tone(high + 12, t + pulse, 0.014, -pan);
      return;
    }

    // The two replies alternate across the stereo field. The lower
    // register takes over halfway through the loop.
    const octave = this.path === 4 ? -12 : 0;
    for (let i = 0; i < 2; i++) {
      const beatTime = t + i * pulse;
      const accent = level * (i === 0 ? 1 : 0.84);
      const note = cantus[this.phrase] + octave;
      this.tone(note, beatTime, 0.041 * accent, pan);
      this.tone(76 + octave, beatTime + (2 * pulse) / 3, 0.03 * accent, -pan);
      if (swell) this.tone(note - 12, beatTime + pulse / 3, 0.016, -pan * 2);
    }
    if (this.phrase === 3)
      this.tone(71 + octave, t + (5 * pulse) / 3, 0.018, pan * 2);
  }

  private tone(
    note: number,
    t: number,
    level: number,
    pan: number,
    pad = false,
    cents = 0,
  ) {
    const osc = this.ctx.createOscillator();
    const envelope = this.ctx.createGain();
    const position = this.ctx.createStereoPanner();
    osc.frequency.value = 440 * 2 ** ((note - 69) / 12);
    const theme = this.theme === "interstellar";
    osc.setPeriodicWave(
      pad && pan !== 0 ? this.velvet : theme && !pad ? this.flute : this.pipe,
    );
    const attack = pad ? (theme ? 0.76 : 1.76) : theme ? 0.065 : 0.11;
    const hold = theme ? 2 * pulse : bar;
    const end = t + (pad ? hold + (theme ? 1.16 : 2.1) : theme ? 1.85 : 3.65);
    osc.detune.setValueAtTime(cents, t);
    osc.detune.linearRampToValueAtTime(
      pad ? -cents * 0.4 : 0,
      pad ? end : t + 0.5,
    );
    position.pan.value = pan;
    const gain = envelope.gain;
    gain.setValueAtTime(0, t);
    gain.linearRampToValueAtTime(level, t + attack);
    if (pad) {
      gain.linearRampToValueAtTime(level * 0.78, t + hold - 0.5);
      gain.linearRampToValueAtTime(0, end);
    } else {
      if (theme) gain.linearRampToValueAtTime(level * 0.74, t + 0.27);
      gain.exponentialRampToValueAtTime(0.00001, end);
    }
    osc.connect(envelope).connect(position).connect(this.bus);
    const release = () => {
      osc.onended = null;
      osc.disconnect();
      envelope.disconnect();
      position.disconnect();
      this.voices.delete(osc);
    };
    this.voices.set(osc, { onset: t, release });
    osc.onended = release;
    osc.start(t);
    osc.stop(end + 0.01);
  }
}
