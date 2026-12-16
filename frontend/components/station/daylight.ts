export const periods = ["day", "dusk", "night"] as const;
export type Period = (typeof periods)[number];
export const lightName = {
  day: "Ban ngày",
  dusk: "Hoàng hôn",
  night: "Đêm sao",
} as const;
export function cyclePeriod(current: Period): Period {
  return periods[(periods.indexOf(current) + 1) % periods.length];
}
const storeKey = "aie.plaza.light.v1";
export function recallPeriod(): Period {
  try {
    const choice = localStorage.getItem(storeKey);
    if (choice === "dusk" || choice === "night") return choice;
  } catch {}
  return "day";
}
export function rememberPeriod(value: Period) {
  try {
    localStorage.setItem(storeKey, value);
  } catch {}
}

// Blend three absolute states. A second tap starts from the currently
// displayed mix, even before the previous fade has settled.
export class Daylight {
  private fromDusk = 0;
  private fromNight = 0;
  private dusk = 0;
  private night = 0;
  private target: Period;
  private elapsed = 1;
  constructor(
    initial: Period,
    private apply: (dusk: number, night: number) => void,
  ) {
    this.target = initial;
    this.dusk = +(initial === "dusk");
    this.night = +(initial === "night");
    this.apply(this.dusk, this.night);
  }
  get moving() {
    return this.elapsed < 1;
  }
  choose(value: Period) {
    if (value === this.target) return;
    this.fromDusk = this.dusk;
    this.fromNight = this.night;
    this.target = value;
    this.elapsed = 0;
  }
  advance(seconds: number, reduce: boolean) {
    if (!this.moving) return;
    this.elapsed = reduce
      ? 1
      : Math.min(1, this.elapsed + Math.max(0, seconds) / 0.92);
    const t = this.elapsed * this.elapsed * (3 - 2 * this.elapsed);
    this.dusk = this.fromDusk * (1 - t) + (this.target === "dusk" ? t : 0);
    this.night = this.fromNight * (1 - t) + (this.target === "night" ? t : 0);
    this.apply(this.dusk, this.night);
  }
}
