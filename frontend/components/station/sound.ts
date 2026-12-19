import { Aside, type Line } from "./aside";
import { StationScore, type MusicTheme } from "./score";
import { footfall, type Footing } from "./step-sample";
import { defaults } from "./walk-options";
export type Cue =
  | "whale"
  | "leaf"
  | "boarding"
  | "station"
  | "sheathe"
  | "swing"
  | "dash"
  | "jump"
  | "land"
  | "arrive"
  | "greet"
  | "near"
  | "pick"
  | "confirm"
  | "detent"
  | "pawl"
  | "rack"
  | "retract"
  | "slide"
  | "open"
  | "toss"
  | "bounce"
  | "ready";

// One small synthesizer per station. No network requests or audio
// context before a gesture. Delay only short note pairs within one cue.
export class StationSound {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private live = new Map<AudioScheduledSourceNode, () => void>();
  private steps = new Map<Footing, AudioBuffer>();
  private score?: StationScore;
  captionChange?: (text: string) => void;
  private bed?: GainNode;
  private speech?: Aside;
  private performance?: { stop: () => void; output: GainNode };
  private scoreOutput?: GainNode;
  private theme = defaults.musicTheme;
  private musicLevel = defaults.musicVolume;
  private pianoLevel = defaults.pianoVolume;
  // Keep the original mix at the default setting. User gain sits outside
  // the score's fade envelope and the automatic dip under spoken lines.
  private level(output: GainNode | undefined, fraction: number) {
    if (!output || !this.ctx) return;
    const now = this.ctx.currentTime;
    output.gain.setTargetAtTime(fraction, now, 0.018);
  }
  set musicTheme(theme: MusicTheme) {
    if (this.theme === theme) return;
    this.theme = theme;
    this.syncMusic();
  }
  set musicVolume(value: number) {
    this.musicLevel = value;
    this.level(this.scoreOutput, value / defaults.musicVolume);
  }
  get pianoVolume() {
    return this.pianoLevel;
  }
  set pianoVolume(value: number) {
    this.pianoLevel = value;
    this.level(this.performance?.output, value / defaults.pianoVolume);
  }
  speak(line: Line, volume: number) {
    if (
      this.muted ||
      !this.ctx ||
      this.performance ||
      !this.master ||
      !this.bed ||
      document.hidden ||
      !document.hasFocus() ||
      !volume
    )
      return false;
    if (!this.speech) {
      const channel = this.ctx.createGain();
      channel.connect(this.master);
      this.speech = new Aside(this.ctx, channel, this.bed, (text) =>
        this.captionChange?.(text),
      );
    }
    return this.speech.speak(line, volume);
  }
  get phrase() {
    return this.speech?.phrase;
  }
  get subtitle() {
    return this.speech?.caption ?? "";
  }
  hush() {
    this.speech?.stop();
  }
  concert(stop: () => void) {
    this.unlock();
    if (
      !this.ctx ||
      !this.master ||
      this.muted ||
      document.hidden ||
      !document.hasFocus()
    )
      return;
    this.silence();
    this.performance?.output.disconnect();
    const output = this.ctx.createGain();
    output.gain.value = this.pianoLevel / defaults.pianoVolume;
    output.connect(this.master);
    this.performance = { stop, output };
    this.syncMusic();
    return { ctx: this.ctx, output };
  }
  leaveConcert() {
    this.performance?.output.disconnect();
    this.performance = undefined;
    this.syncMusic();
  }
  private enabled = false;
  private quiet = false;
  get muted() {
    return this.quiet;
  }
  set muted(value: boolean) {
    this.quiet = value;
    if (value) this.silence();
    this.syncMusic();
  }
  music(enabled: boolean) {
    this.enabled = enabled;
    this.syncMusic();
  }
  private syncMusic() {
    const quiet = this.muted || document.hidden || !document.hasFocus();
    if (!this.enabled || this.performance || quiet) {
      this.score?.stop(quiet);
    } else if (this.ctx && this.bed) {
      if (!this.scoreOutput) {
        this.scoreOutput = this.ctx.createGain();
        this.scoreOutput.gain.value = this.musicLevel / defaults.musicVolume;
        this.scoreOutput.connect(this.bed);
      }
      this.score ??= new StationScore(this.ctx, this.scoreOutput);
      this.score.start(this.theme);
    }
  }
  background(active: boolean) {
    if (!active) {
      this.silence();
      this.score?.stop(true);
    } else this.syncMusic();
  }

  unlock() {
    if (this.muted || document.hidden || typeof AudioContext === "undefined")
      return;
    try {
      if (!this.ctx) {
        const ctx = (this.ctx = new AudioContext());
        this.master = ctx.createGain();
        this.master.gain.value = 0.32;
        this.master.connect(ctx.destination);
        this.bed = ctx.createGain();
        this.bed.connect(this.master);
        const noise = (this.noise = ctx.createBuffer(
          1,
          ctx.sampleRate,
          ctx.sampleRate,
        ));
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === "suspended")
        void this.ctx.resume().catch(() => {});
      this.syncMusic();
    } catch {
      this.dispose();
    }
  }
  silence() {
    this.hush();
    this.performance?.stop();
    for (const [node, release] of this.live) {
      node.stop();
      release();
    }
  }
  dispose() {
    this.score?.dispose();
    this.score = undefined;
    this.silence();
    void this.ctx?.close().catch(() => {});
    this.steps.clear();
    this.ctx = this.master = this.noise = undefined;
    this.performance?.output.disconnect();
    this.scoreOutput?.disconnect();
    this.performance = this.speech = this.bed = this.scoreOutput = undefined;
  }
  private voice(
    from: number,
    to: number,
    length: number,
    volume: number,
    wave: "sine" | "triangle" | "air" = "sine",
    delay = 0,
    rise = 0.006,
  ) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.live.size >= 24) return;
    const t = ctx.currentTime + delay;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, t);
    envelope.gain.linearRampToValueAtTime(volume, t + rise);
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + length);
    envelope.connect(this.master);
    let source: AudioScheduledSourceNode, color: BiquadFilterNode | undefined;
    if (wave === "air") {
      const sample = ctx.createBufferSource();
      sample.buffer = this.noise!;
      color = ctx.createBiquadFilter();
      color.type = "bandpass";
      color.Q.value = 0.75;
      color.frequency.setValueAtTime(from, t);
      color.frequency.exponentialRampToValueAtTime(to, t + length);
      sample.connect(color).connect(envelope);
      source = sample;
    } else {
      const oscillator = ctx.createOscillator();
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(from, t);
      oscillator.frequency.exponentialRampToValueAtTime(to, t + length);
      oscillator.connect(envelope);
      source = oscillator;
    }
    this.schedule(source, envelope, t, length, color);
  }
  private schedule(
    source: AudioScheduledSourceNode,
    envelope: GainNode,
    t: number,
    length: number,
    color?: BiquadFilterNode,
  ) {
    const release = () => {
      source.onended = null;
      source.disconnect();
      color?.disconnect();
      envelope.disconnect();
      this.live.delete(source);
    };
    this.live.set(source, release);
    source.onended = release;
    source.start(t);
    source.stop(t + length + 0.01);
  }
  private audible() {
    if (
      this.muted ||
      this.ctx?.state !== "running" ||
      document.hidden ||
      !document.hasFocus()
    )
      return;
    return this.ctx;
  }
  step(surface: Footing, foot: number, speed: number) {
    const ctx = this.audible();
    if (
      !ctx ||
      !this.master ||
      this.performance ||
      this.live.size >= 24 ||
      !(speed > 0)
    )
      return;
    let sample = this.steps.get(surface);
    if (!sample) {
      sample = footfall(ctx, surface);
      this.steps.set(surface, sample);
    }
    const source = ctx.createBufferSource();
    source.buffer = sample;
    // Use the actual stride index so a mute, dash or jump cannot swap feet.
    const drive = Math.min(1, speed / 8);
    const rate =
      0.92 + 0.1 * drive + (foot % 2 ? 0.054 : 0) + (foot % 5) * 0.009;
    source.playbackRate.value = rate;
    const volume = ctx.createGain();
    volume.gain.value = 0.52 + 0.48 * Math.sqrt(drive);
    source.connect(volume).connect(this.master);
    this.schedule(source, volume, ctx.currentTime, sample.duration / rate);
  }
  play(cue: Cue, form = 1) {
    if (!this.audible()) return;
    switch (cue) {
      case "whale":
        this.voice(680, 218, 1.6, 0.14, "air", 0, 0.23);
        this.voice(102, 72, 2.32, 0.067, "sine", 0.18, 0.54);
        this.voice(211, 137, 2.64, 0.031, "sine", 0.23, 0.58);
        break;
      case "boarding":
        this.voice(540, 1710, 0.65, 0.23, "air", 0, 0.18);
        this.voice(73, 146, 0.87, 0.095, "triangle", 0.06, 0.16);
        this.voice(554, 554, 0.47, 0.082, "sine", 0.08);
        this.voice(830, 830, 0.62, 0.076, "sine", 0.22);
        break;
      case "station":
        this.voice(830, 830, 0.38, 0.068);
        this.voice(659, 659, 0.55, 0.078, "sine", 0.125);
        break;
      case "jump":
        this.voice(112, 240, 0.15, 0.13, "triangle");
        this.voice(490, 2400, 0.29, 0.37, "air", 0, 0.031);
        break;
      case "land":
        this.voice(148, 42, 0.22, 0.35);
        this.voice(1440, 210, 0.21, 0.38, "air");
        this.voice(890, 340, 0.12, 0.19, "air", 0.048);
        break;
      case "sheathe":
        this.voice(1460, 390, 0.29, 0.16, "air", 0, 0.08);
        this.voice(760, 473, 0.12, 0.051, "triangle", 0.21);
        break;
      case "swing": {
        // A short air sweep with a pitched tail. No impact cue.
        const note = [523, 659, 784, 880, 1046][form - 1] ?? 523;
        const long = form === 5;
        this.voice(
          note * 4.3,
          note * 0.61,
          long ? 0.41 : 0.25,
          long ? 0.56 : 0.39,
          "air",
          0,
          0.042,
        );
        this.voice(
          note * 1.04,
          note,
          long ? 0.56 : 0.27,
          0.061,
          "sine",
          0.036,
          0.015,
        );
        break;
      }
      case "dash":
        this.voice(2600, 160, 0.39, 0.66, "air", 0, 0.052);
        this.voice(180, 48, 0.32, 0.24, "triangle", 0.02, 0.025);
        break;
      case "leaf":
        this.voice(1800, 360, 0.42, 0.089, "air", 0, 0.079);
        this.voice(659, 659, 0.61, 0.098, "sine", 0.02, 0.012);
        this.voice(987, 988, 0.58, 0.064, "sine", 0.136, 0.007);
        this.voice(1318, 1319, 0.53, 0.033, "sine", 0.235, 0.012);
        break;
      case "arrive":
        this.voice(493, 494, 0.23, 0.11);
        this.voice(740, 740, 0.33, 0.09, "sine", 0.067);
        this.voice(986, 988, 0.42, 0.06, "sine", 0.134);
        break;
      case "greet":
        this.voice(523, 523, 0.35, 0.095, "triangle");
        this.voice(659, 659, 0.39, 0.105, "sine", 0.095);
        this.voice(784, 784, 0.42, 0.09, "sine", 0.19);
        break;
      case "near":
        this.voice(660, 659, 0.24, 0.13);
        this.voice(988, 987, 0.32, 0.095, "sine", 0.075);
        break;
      case "pick":
        this.voice(770, 700, 0.07, 0.12, "triangle");
        break;
      case "confirm":
        this.voice(440, 660, 0.17, 0.16);
        break;
      case "detent":
        this.voice(1670 + form * 57, 380, 0.044, 0.105, "air");
        this.voice(360 + form * 19, 144, 0.036, 0.061, "triangle");
        break;
      case "pawl":
        this.voice(195, 58, 0.13, 0.25, "triangle");
        this.voice(2970, 780, 0.075, 0.32, "air");
        this.voice(1180, 1030, 0.116, 0.063, "sine", 0.013);
        this.voice(1780, 384, 0.062, 0.18, "air", 0.043);
        break;
      case "rack":
        this.voice(80, 230, 0.61, 0.22, "triangle", 0, 0.16);
        this.voice(380, 1400, 0.6, 0.38, "air", 0, 0.21);
        break;
      case "retract":
        this.voice(175, 55, 0.45, 0.16, "triangle", 0, 0.08);
        this.voice(1900, 260, 0.49, 0.33, "air", 0.015, 0.09);
        break;
      case "slide":
        this.voice(180, 68, 0.16, 0.32);
        this.voice(1300, 260, 0.97, 0.48, "air", 0, 0.23);
        this.voice(330, 150, 1.09, 0.095, "triangle", 0, 0.26);
        break;
      case "open":
        this.voice(2400, 640, 0.25, 0.32, "air");
        this.voice(185, 80, 0.15, 0.18, "triangle");
        break;
      case "toss":
        this.voice(410, 940, 0.26, 0.11, "sine", 0, 0.05);
        this.voice(850, 1800, 0.19, 0.23, "air");
        break;
      case "bounce":
        this.voice(290, 82, 0.16, 0.22, "triangle");
        this.voice(1670, 530, 0.12, 0.23, "air");
        this.voice(720, 705, 0.29, 0.086, "sine", 0.046);
        break;
      case "ready":
        this.voice(494, 494, 0.45, 0.12);
        this.voice(740, 740, 0.52, 0.08, "sine", 0.072);
        break;
    }
  }
}
