// Milliseconds on the same timeline drive the mechanism, camera, audio and scrubber.
export const duration = 3000;
export const align = 760;
export const haulStroke = 0.935;
// Four matching gates are registered a quarter-turn apart. The next
// closed quadrant can replace the current one without a visible jump.
export const quadrants = 4;
export const perQuadrant = 8;
export const bays = quadrants * perQuadrant;
export const powerSlot = (i: number) => i % perQuadrant === perQuadrant - 2;
export const reserved = (i: number, y: number) =>
  powerSlot(i) || (!y && i % perQuadrant === 0);

const clamp = (x: number) => Math.max(0, Math.min(1, x));
function ease(t: number, start: number, end: number) {
  const x = clamp((t - start) / (end - start));
  return x * x * x * (x * (x * 6 - 15) + 10);
}
export function poseAt(ms: number) {
  // The rack ejects the leading hinge into the waiting forks. Stop
  // briefly so both jaws can seat before the crossheads take the load.
  const eject = ease(ms, 950, 1140);
  const grip = ease(ms, 950, 1170) - ease(ms, 1410, 1510);
  const haul = ease(ms, 1170, 1410);
  const approach = ease(ms, 760, 950) - ease(ms, 1510, 1860);
  const slide = ease(ms, 1260, 2030);
  const tray = 5.24 + 2.3 * slide;
  // The incoming and outgoing quarter-turns meet at the same wide shot.
  const dolly = ease(ms, align, 1490);
  const gripView = ease(ms, align, 1320) - ease(ms, 1380, 2020);
  const display = ease(ms, 1670, 2700);
  return {
    rack: ((Math.PI * 2) / quadrants) * (1 - ease(ms, 0, align)),
    shutter: ease(ms, align, 1070),
    pull: slide,
    tray,
    card: tray - (1.7 - haulStroke) * (1 - eject) - haulStroke * (1 - haul),
    grip,
    haul,
    approach,
    stow: ease(ms, 1670, 2040),
    // Lift the faceplates over their guide pins before spreading them.
    // The transfer stops before the index table and the leaves take turns.
    lift: ease(ms, 1080, 1240) - ease(ms, 2390, 2550),
    split: ease(ms, 1240, 1490) - ease(ms, 2100, 2390),
    pivot: ease(ms, 1510, 2060),
    unlock: ease(ms, 1630, 2060),
    covers: ease(ms, 2070, 2790),
    // The rear pane travels alone until the pin meets the slotted rim.
    hoist: ease(ms, 2070, 2250),
    takeUp: ease(ms, 2250, 2440),
    fan: ease(ms, 2440, 2770),
    dolly,
    gripView,
    driveView: ease(ms, 1410, 1880) - ease(ms, 1980, 2670),
    display,
    stage:
      ms < align ? "rack" : ms < 2070 ? "slide" : ms < 2790 ? "open" : "ready",
  } as const;
}
export type Step = "rack" | "slide" | "open" | "ready" | "return";
export const steps: Record<Step, string> = {
  rack: "Chọn ngăn",
  slide: "Kéo khay",
  open: "Mở thẻ",
  ready: "Đã mở",
  return: "Thu thẻ",
};

// Points of interest on the same 10 ms scale as the range control.
export const inspectionStops = [align, 1320, 1770, 2390, 2680] as const;
export function inspectionTime(time: number, direction: -1 | 1) {
  if (direction === 1)
    return inspectionStops.find((ms) => ms > time) ?? duration;
  for (let i = inspectionStops.length - 1; i >= 0; i--)
    if (inspectionStops[i] < time) return inspectionStops[i];
  return 0;
}
export function extractionLabel(stage: Step, ms: number) {
  if (stage === "slide" && ms < 1510) return "Kẹp thẻ";
  if (stage === "open" && ms >= 2440) return "Xòe kính";
  return steps[stage];
}

// On a selection change, first retract the exposed card. While the slot
// is shut every bay looks the same and we can replace its inscription.
// Repeated clicks during retraction only replace the pending destination.
export class Extraction {
  time = 0;
  playing = false;
  returning = false;
  index = 0;
  private next = 0;
  private previous: number | null = null;

  select(index: number, instant = false) {
    this.next = index;
    this.previous = null;
    this.returning = !instant && this.time > align;
    if (!this.returning) {
      this.index = index;
      // A new request while the closed rack is still moving only
      // replaces the inscription. Never teleport it back to frame zero.
      if (instant) this.time = duration;
      else if (this.time === align) this.time = 0;
    }
    this.playing = !instant;
  }
  seek(ms: number) {
    this.index = this.next;
    this.time = Math.max(0, Math.min(ms, duration));
    this.returning = false;
    this.playing = false;
    this.previous = null;
  }
  toggle() {
    if (!this.playing && this.time === duration && !this.returning)
      this.select(this.next);
    else this.playing = !this.playing;
    this.previous = null;
  }
  suspend() {
    this.previous = null;
  }
  tick(now: number, rate = 1) {
    if (!this.playing) return;
    let dt =
      this.previous === null ? 0 : Math.max(0, now - this.previous) * rate;
    this.previous = now;
    if (this.returning) {
      const wait = (this.time - align) / 3.6;
      if (dt < wait) {
        this.time -= dt * 3.6;
        return;
      }
      dt -= wait;
      this.returning = false;
      this.index = this.next;
      this.time = 0;
    }
    this.time = Math.min(duration, this.time + dt);
    if (this.time === duration) this.playing = false;
  }
}
