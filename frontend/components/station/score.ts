// Open voicings in A major. The top three notes also form the palette
// for the little answering phrases above the sustained chords.
const chords = [
  [45, 52, 59, 61, 64], // Aadd9
  [40, 52, 56, 59, 66], // Eadd9
  [42, 49, 57, 61, 64], // F#m7
  [38, 50, 57, 61, 64], // Dmaj9
  [47, 54, 57, 62, 66], // Bm7
  [40, 52, 57, 59, 66], // Esus
];
const paths = [
  [0, 1, 2, 3, 0, 4, 3, 5],
  [0, 3, 2, 1, 4, 3, 5, 1],
  [2, 3, 0, 1, 2, 4, 3, 5],
];
const beat = 60 / 72;
const bar = 8 * beat;
const musicGain = 1.8; // +5.1 dB on the score only
const fadeIn = 0.8;

export class StationScore {
  private readonly bus: GainNode;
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

  stop() {
    if (this.timer === undefined) return;
    window.clearInterval(this.timer);
    this.timer = undefined;
    const now = this.ctx.currentTime;
    const fade = this.bus.gain;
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
    this.stop();
    for (const voice of this.voices.values()) voice.release();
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

    if (this.phrase !== 7 && (this.phrase === 0 || Math.random() > 0.24)) {
      const melody = Math.random() < 0.5 ? [2, 4, 3] : [3, 2, 4];
      const offset = Math.random() < 0.5 ? 1 : 2.5;
      const count = Math.random() < 0.45 ? 2 : 3;
      for (let i = 0; i < count; i++) {
        const note = chord[melody[i]] + 12;
        const at = t + beat * (offset + [0, 1.5, 2.5][i]);
        this.tone(note, at, 0.025 - i * 0.004, side * 0.36);
        this.tone(note, at + 0.75 * beat, 0.006, -side * 0.53);
      }
    }
    if (this.phrase % 4 === 3) {
      // A faint rising harmonic marks the turn of the phrase.
      this.tone(chord[1] + 24, t + 5 * beat, 0.009, side * 0.6, false, -36);
    }
    this.next = t + bar;
    if (++this.phrase === paths[this.path].length) {
      this.phrase = 0;
      this.path =
        (this.path + 1 + Math.floor(Math.random() * 2)) % paths.length;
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
    if (pad) osc.setPeriodicWave(this.velvet);
    const attack = pad ? 1.9 : 0.055;
    const end = t + (pad ? bar + 2.1 : 2.6);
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
