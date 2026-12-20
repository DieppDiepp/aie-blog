import { MathUtils, Vector4 } from "three";
import { type Crosswind, windStrength, windBearing } from "./crosswind";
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
  // Air and fabric continue moving after the last step. The two
  // components of ripple phase travel down each lock in the shader.
  private breeze = new SpringPair(5.8, 7.6);
  private flutter = new SpringPair(6, 10);
  private clock = 0;
  readonly flow = new Vector4(0, 0, 0, 0);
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
    this.breeze.clear();
    this.flutter.clear();
    this.clock = 0;
    this.flow.set(0, 0, 0, 0);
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
    facing?: number,
    pivot = 0,
    air?: Crosswind,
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
    if (facing !== undefined) {
      // Resolve a wandering crosswind in the actor's frame. Use only
      // simulated time so pausing, tab switches and photos freeze the gust.
      this.clock += Math.min(dt, 0.1);
      const t = this.clock;
      const wind = air?.strength ?? windStrength(t);
      const angle = facing + (air?.bearing ?? windBearing(t));
      this.breeze.step(wind * Math.sin(angle), wind * Math.cos(angle), dt);
      this.flutter.step(
        clamp(spin * 0.08, -1, 1),
        wind * 0.53 + 0.53 * run + 0.24 * dash,
        dt,
      );
      const phase = t * 4.2 + 0.62 * Math.sin(t * 2.07);
      const energy = clamp(
        this.flutter.y + 0.32 * Math.abs(this.flutter.x),
        0,
        1,
      );
      this.flow.set(
        this.breeze.x,
        this.flutter.x,
        energy * Math.cos(phase),
        energy * Math.sin(phase),
      );
    }
    // Only the planted pirouette casts the locks out behind the nape.
    // Feed angular speed squared into the tie first so the tips catch up
    // after takeoff and keep turning briefly as the foot comes down.
    const cast = pivot * (spin / 7) ** 2;
    const pull =
      0.18 * cast +
      0.063 * Math.max(0, this.breeze.y) +
      0.245 * run +
      0.28 * dash +
      0.052 * fall +
      0.14 * landing;
    const side =
      0.078 * this.breeze.x +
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
      0.044 * spin - 0.085 * swing + 0.107 * this.breeze.x,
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
