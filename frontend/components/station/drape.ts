import { MathUtils } from "three";
const { clamp } = MathUtils;

// Exact underdamped oscillator for a piecewise constant load. Each pair
// shares its coefficients, including on the 24 Hz idle cadence.
class SpringPair {
  x = 0;
  y = 0;
  private vx = 0;
  private vy = 0;
  constructor(
    private decay: number,
    private frequency: number,
  ) {}
  clear() {
    this.x = this.y = this.vx = this.vy = 0;
  }
  step(x: number, y: number, dt: number) {
    const a = this.decay,
      w = this.frequency;
    const f = Math.exp(-a * dt);
    const c = f * Math.cos(w * dt),
      s = (f * Math.sin(w * dt)) / w;
    const dx = this.x - x,
      dy = this.y - y;
    this.x = x + (c + a * s) * dx + s * this.vx;
    this.y = y + (c + a * s) * dy + s * this.vy;
    this.vx = (c - a * s) * this.vx - (a * a + w * w) * s * dx;
    this.vy = (c - a * s) * this.vy - (a * a + w * w) * s * dy;
  }
}

// Decorative motion reads the resolved pose only. Its velocities never
// feed the walker, camera, colliders or step clock. The second joint lags
// the tie, with a shorter lever on the weighted coat panels.
export class Drape {
  private tie = new SpringPair(11, 14);
  private end = new SpringPair(8, 12);
  private hem = new SpringPair(13, 17);
  private height = 0;
  private ready = false;
  pitch = 0;
  roll = 0;
  curl = 0;
  sway = 0;
  lift = 0;
  twist = 0;
  clear() {
    this.tie.clear();
    this.end.clear();
    this.hem.clear();
    this.ready = false;
    this.pitch = this.roll = this.curl = this.sway = this.lift = this.twist = 0;
  }
  step(
    dt: number,
    reduce: boolean,
    altitude: number,
    turn: number,
    run: number,
    dash: number,
    landing: number,
    swing: number,
    breath: number,
    headTurn = 0,
  ) {
    if (reduce) {
      if (this.ready) this.clear();
      return;
    }
    if (dt <= 0) return;
    const fall = this.ready ? clamp((this.height - altitude) / dt, -6, 6) : 0;
    this.height = altitude;
    this.ready = true;
    const spin = clamp(turn / dt, -7, 7);
    const pull = 0.245 * run + 0.28 * dash + 0.052 * fall + 0.14 * landing;
    const side =
      0.054 * spin +
      0.135 * swing +
      0.034 * breath +
      0.043 * clamp(headTurn / dt, -3, 3);
    this.tie.step(pull, side, dt);
    this.end.step(
      this.tie.x + 0.12 * run + 0.1 * dash,
      this.tie.y + 0.1 * swing,
      dt,
    );
    this.hem.step(
      0.175 * run + 0.165 * dash + 0.024 * fall + 0.12 * landing,
      0.044 * spin - 0.085 * swing,
      dt,
    );
    // Keep the hair off the collar at takeoff and the flaps out of
    // the legs at touchdown, even when turning and dashing together.
    this.pitch = clamp(this.tie.x, -0.062, 0.68);
    this.roll = clamp(this.tie.y, -0.49, 0.49);
    this.curl = clamp(this.end.x - 0.75 * this.tie.x, -0.18, 0.36);
    this.sway = clamp(this.end.y - 0.6 * this.tie.y, -0.37, 0.37);
    this.lift = clamp(this.hem.x, -0.04, 0.48);
    this.twist = clamp(this.hem.y, -0.31, 0.31);
  }
}
