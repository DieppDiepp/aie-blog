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
const musicGain = 1.8; // +5.1 dB on the score only
const fadeIn = 0.8;

export class StationScore {
  private readonly bus: GainNode;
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
    this.pipe = ctx.createPeriodicWave(
      new Float32Array(9),
      new Float32Array([0, 1, 0.13, 0.38, 0.09, 0.031, 0.08, 0.01, 0.045]),
    );
    this.velvet = ctx.createPeriodicWave(
      new Float32Array(6),
      new Float32Array([0, 1, 0.27, 0.11, 0.035, 0.014]),
    );
  }

  start() {
    if (this.disposed || this.timer !== undefined) return;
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
    osc.setPeriodicWave(pad && pan !== 0 ? this.velvet : this.pipe);
    const attack = pad ? 1.76 : 0.11;
    const end = t + (pad ? bar + 2.1 : 3.65);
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
      gain.linearRampToValueAtTime(level * 0.78, t + bar - 0.5);
      gain.linearRampToValueAtTime(0, end);
    } else {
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
