import type { WhaleCue } from "./whale-glance";
import { speakerDelay } from "./audio-clock";
import type { Walker } from "./movement";

export const lines = {
  signal: "Ồ, có tín hiệu rồi! Mình đi theo nhé!",
  core: "Ánh sáng dưới giếng kia… hình như đang gọi mình.",
  sky: "Không biết từ đây, mình có thấy được nhà không nhỉ?",
  lab: "Lần này, mình sẽ thử đảo chiều trọng lực.",
  desk: "Cốc trà vẫn còn ấm. Ai vừa ngồi đây nhỉ?",
  plaza: "Thêm một trang nữa thôi. Hứa đấy!",
  grove: "Nghe kìa, cả tán cây đang hát đấy.",
  chess: "Nếu mình đưa mã lên đây thì sao nhỉ?",
  whale: "Nhìn kìa! Nó đang bơi giữa những đám mây.",
  wind: "Gió đổi chiều rồi. Tóc mình lại rối mất thôi.",
  orbit: "Ngôi sao nhỏ kia… hôm qua đâu có ở đó.",
  dance: "Đẹp thật. Cứ như vẽ lên trời vậy.",
  piano: "Một cây đàn giữa biển mây. Thử một khúc nhé?",
} as const;
export type Line = keyof typeof lines;
export type Phrase = { line: Line; progress: number; mouth: number };

// Only the currently heard phrase is ever decoded. Keep the gain profile
// on the same audio clock as the recording even at a low idle frame rate.
export function contour(buffer: AudioBuffer) {
  const data = buffer.getChannelData(0);
  const hop = Math.round(buffer.sampleRate / 30);
  const levels = new Float32Array(Math.ceil(data.length / hop));
  for (let i = 0; i < levels.length; i++) {
    let energy = 0;
    const end = Math.min((i + 1) * hop, data.length);
    for (let j = i * hop; j < end; j++) energy += data[j] * data[j];
    levels[i] = Math.min(
      1,
      Math.max(0, (Math.sqrt(energy / hop) - 0.022) * 2.85),
    );
  }
  return levels;
}
export class Aside {
  private generation = 0;
  private source?: AudioBufferSourceNode;
  private request?: AbortController;
  private levels?: Float32Array;
  private showTimer?: ReturnType<typeof setTimeout>;
  private endTimer?: ReturnType<typeof setTimeout>;
  private start = 0;
  private until = 0;
  private readyAt = 0;
  private heard = new Map<Line, number>();
  private text = "";
  get caption() {
    return this.text;
  }
  private playing?: Phrase;
  // One sample for the entire pose. A quiet syllable and a gap between
  // clips are different: keep the expression through the former.
  get phrase(): Readonly<Phrase> | undefined {
    const frame = this.playing,
      levels = this.levels;
    if (!frame || !levels) return;
    const at = (this.ctx.currentTime - this.start) * 30;
    if (at < 0 || at >= levels.length) return;
    const i = Math.floor(at);
    frame.progress = at / levels.length;
    frame.mouth = levels[i] * (1 - at + i) + (levels[i + 1] ?? 0) * (at - i);
    return frame;
  }
  constructor(
    private ctx: AudioContext,
    private output: GainNode,
    private duck: GainNode,
    private captionChange: (s: string) => void,
  ) {}
  private releaseAudio(interrupted: boolean) {
    const source = this.source;
    if (!source) return;
    this.source = undefined;
    source.onended = null;
    if (interrupted) source.stop();
    source.disconnect();
    this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.28);
  }
  stop() {
    this.generation++;
    if (this.showTimer !== undefined) clearTimeout(this.showTimer);
    if (this.endTimer !== undefined) clearTimeout(this.endTimer);
    this.showTimer = this.endTimer = undefined;
    this.request?.abort();
    this.request = undefined;
    this.releaseAudio(true);
    if (this.text) this.captionChange("");
    this.text = "";
    this.levels = undefined;
    this.playing = undefined;
  }
  speak(line: Line, volume: number) {
    const now = this.ctx.currentTime;
    if (
      !volume ||
      now < this.readyAt ||
      now < (this.heard.get(line) ?? 0) ||
      this.ctx.state !== "running"
    )
      return false;
    this.readyAt = now + 14;
    this.heard.set(line, now + 120);
    this.until = now + (line === "wind" ? 0.72 : 3);
    void this.load(line, volume, ++this.generation);
    return true;
  }
  private async load(line: Line, volume: number, id: number) {
    try {
      this.request?.abort();
      const request = (this.request = new AbortController());
      const response = await fetch("/station/voice/" + line + ".mp3?take=en1", {
        signal: request.signal,
      });
      if (!response.ok || this.generation !== id) return;
      const bytes = await response.arrayBuffer();
      if (
        this.generation !== id ||
        this.ctx.currentTime > this.until ||
        document.hidden ||
        !document.hasFocus()
      )
        return;
      this.request = undefined;
      const buffer = await this.ctx.decodeAudioData(bytes);
      const now = this.ctx.currentTime;
      if (
        this.generation !== id ||
        now > this.until ||
        document.hidden ||
        !document.hasFocus() ||
        this.ctx.state !== "running"
      )
        return;
      const source = this.ctx.createBufferSource();
      this.levels = contour(buffer);
      this.playing = { line, progress: 0, mouth: 0 };
      source.buffer = buffer;
      this.source = source;
      const scheduled = now + 0.035;
      const delay = speakerDelay(this.ctx);
      this.start = scheduled + delay;
      const end = this.start + buffer.duration;
      this.duck.gain.setTargetAtTime(0.36, now, 0.055);
      this.output.gain.value = volume * 0.006;
      source.connect(this.output);
      source.onended = () => {
        if (id !== this.generation) return;
        // Release audio resources and restore the bed on the audio clock.
        // The speakers may still be playing the last word.
        this.releaseAudio(false);
        const tail = end - this.ctx.currentTime;
        if (tail > 0) {
          this.endTimer = setTimeout(() => {
            if (id === this.generation) this.stop();
          }, tail * 1000);
        } else this.stop();
      };
      source.start(scheduled);
      // Retain the short subtitle lead-in even in a parked room. No
      // animation loop is needed to show or clear a reduced-motion caption.
      const show = () => {
        if (id !== this.generation) return;
        this.showTimer = undefined;
        if (
          document.hidden ||
          !document.hasFocus() ||
          this.ctx.currentTime >= end
        )
          return;
        this.text = lines[line];
        this.captionChange(this.text);
      };
      if (delay) this.showTimer = setTimeout(show, delay * 1000);
      else show();
    } catch {
      if (id === this.generation) this.stop();
    } finally {
      if (id === this.generation) this.request = undefined;
    }
  }
}
// Simulation time only. A background tab cannot build up a queue of lines.
export class Thoughts {
  private idle = 0;
  private here = 0;
  private last: string | null = null;
  private age = 0;
  private next = 8;
  private turn = 0;
  private lastBow = false;
  step(
    w: Walker,
    dt: number,
    target: string | null,
    say: (line: Line) => boolean,
    whale?: WhaleCue,
    gust = false,
  ) {
    this.age += dt;
    if (target !== this.last) {
      this.last = target;
      this.here = 0;
    }
    const quiet =
      !w.airborne && !w.dashing && !w.dance.busy && w.speed < 0.15 && !w.goal;
    this.idle = quiet ? this.idle + dt : 0;
    if (!quiet) this.here = 0;
    const flourish = w.dance.move === 5 && w.dance.time > 7.55;
    if (flourish && !this.lastBow) say("dance");
    this.lastBow = flourish;
    if (whale === "breath" && quiet && say("whale")) {
      this.next = this.age + 67;
      return;
    }
    if (!quiet) return;
    // Allow the short wind gesture to lead the next idle remark by up to
    // 30 seconds. Arrival and whale lines still take precedence.
    if (
      gust &&
      !whale &&
      !target &&
      this.age >= Math.max(15, this.next - 30) &&
      say("wind")
    ) {
      this.next = this.age + 67;
      return;
    }
    if (target && Object.hasOwn(lines, target)) {
      if (this.here < 0.75 && this.here + dt >= 0.75 && say(target as Line))
        this.next = this.age + 48;
      this.here += dt;
    }
    if (!whale && this.age >= this.next && this.idle > 2.5) {
      const key = this.turn % 2 ? "orbit" : "signal";
      if (say(key)) {
        this.turn++;
        this.next = this.age + 67;
      } else this.next = this.age + 5;
    }
  }
}
