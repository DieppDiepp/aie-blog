import * as T from "three";
import { part } from "./parts";
import { RUN, SPRINT, type Walker } from "./movement";
import { explorer } from "./visitorModel";

// Ankle targets in the sagittal plane. One cycle starts at heel strike.
// Time, forward distance, clearance above rest, toe-down pitch.
const gait = [
  [0, 0.37, 0.012, -0.16],
  [0.105, 0.03, 0, 0],
  [0.19, -0.24, 0.032, 0.26],
  [0.26, -0.45, 0.097, 0.67],
  [0.43, -0.64, 0.32, 1.26],
  [0.55, -0.52, 0.501, 1.51],
  [0.69, -0.091, 0.411, 1.06],
  [0.815, 0.31, 0.242, 0.29],
  [0.938, 0.465, 0.09, -0.19],
  [1, 0.37, 0.012, -0.16],
];

export function visitor(scene: T.Scene) {
  const { body, torso, head, bag, limbs, bot } = explorer(scene);
  const circle = new T.CircleGeometry(0.51, 32);
  const colors = new T.BufferAttribute(
    new Float32Array(circle.attributes.position.count * 4),
    4,
  );
  for (let i = 0; i < colors.count; i++)
    colors.setXYZW(i, 1, 1, 1, i === 0 ? 1 : 0);
  circle.setAttribute("color", colors);
  const shade = new T.MeshBasicMaterial({
    color: 0x2e1f1c,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  });
  const shadow = part(scene, circle, shade, 0, -0.04, 0);
  shadow.rotation.x = -Math.PI / 2;
  let run = 0,
    sprint = 0,
    dash = 0,
    bank = 0,
    previousHeading: number | undefined;
  return (walker: Walker, now: number, dt: number, reduce: boolean) => {
    const { x, z, heading, yaw } = walker.pose;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const difference = heading - (previousHeading ?? heading);
    previousHeading = heading;
    const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
    bank +=
      (T.MathUtils.clamp((turn / Math.max(dt, 0.001)) * 0.03, -0.24, 0.24) -
        bank) *
      ease(11);
    run += (Math.min(1, walker.speed / 4.5) - run) * ease(19);
    sprint +=
      (T.MathUtils.smoothstep(walker.speed, RUN, SPRINT) - sprint) * ease(12);
    dash +=
      (Number(walker.dashing && walker.speed > 0.5) - dash) *
      ease(walker.dashing ? 29 : 14);

    const phase = (walker.stride / (2 * Math.PI)) % 1;
    const swing = Math.cos(walker.stride + 0.925) * run;
    const loading = Math.cos(2 * walker.stride - 1.22);
    const breath = reduce ? 0 : Math.sin(now * 0.0026) * (1 - run);
    const lean = reduce ? 0 : bank * run;
    // Hips settle on the support foot and rise through flight.
    const height =
      1.004 -
      0.107 * run -
      (reduce ? 0.02 : 0.05) * loading * run -
      0.132 * dash;
    body.position.set(x, -0.055, z);
    body.rotation.y = heading;
    shadow.position.set(x, -0.041, z);
    shade.opacity = 0.42 + 0.095 * loading * run;
    torso.position.set(0.015 * swing, height, 0);
    torso.rotation.set(
      0.035 + 0.175 * run + 0.095 * sprint + 0.39 * dash + 0.01 * breath,
      0.166 * swing,
      -0.043 * swing - lean,
    );
    head.rotation.set(
      -torso.rotation.x * 0.74,
      -0.137 * swing + 0.88 * lean + 0.064 * breath,
      lean * 0.42,
    );
    bag.rotation.z = -0.289 + 0.084 * swing;
    bag.position.y =
      0.174 + (reduce ? 0 : 0.018 * run * Math.sin(2 * walker.stride - 0.67));
    bag.rotation.x = -0.079 - 0.116 * dash;

    for (const { s, thigh, calf, boot, arm, forearm } of limbs) {
      const t = (phase + (s === 1 ? 0 : 0.5)) % 1;
      let i = 1;
      while (t > gait[i][0]) i++;
      const a = gait[i - 1],
        b = gait[i];
      const f = (t - a[0]) / (b[0] - a[0]);
      const track = (j: number) => T.MathUtils.lerp(a[j], b[j], f);
      // Solve the knee for two 45 cm segments. The ankle compensates for
      // both joint rotations, keeping the sole level throughout contact.
      const forward =
        T.MathUtils.lerp(0.04 * s, track(1), run) * (1 - dash) +
        dash * (s * 0.439 - 0.18);
      const lift = track(2) * run * (1 - dash) + dash * (s > 0 ? 0.028 : 0.285);
      const drop = height - 0.112 - lift;
      const knee =
        2 * Math.acos(Math.min(0.999, Math.hypot(drop, forward) / 0.9));
      thigh.position.y = height;
      thigh.rotation.x = -Math.atan2(forward, drop) - knee * 0.5;
      thigh.rotation.z = s * (0.042 - 0.034 * run);
      calf.rotation.x = knee;
      boot.rotation.x =
        track(3) * run * (1 - dash) +
        (s < 0 ? 1.24 : 0.08) * dash -
        thigh.rotation.x -
        knee;
      boot.rotation.y = 0.103 * s * (1 - run);
      const pump = s * swing;
      arm.rotation.z = s * (0.108 + 0.086 * run);
      arm.rotation.x =
        (0.073 + 0.138 * run + (0.84 + 0.129 * sprint) * pump) * (1 - dash) +
        dash * (0.58 + s * 0.67);
      forearm.rotation.x = -0.174 - 0.824 * run + 0.067 * pump + 0.51 * dash;
    }

    const hover = reduce ? 0 : Math.sin(now * 0.003);
    const side = 0.756 + 0.064 * hover;
    const trail = run * 0.229 + dash * 0.404;
    // Keep the guide clear of the leading shoulder on sideways dashes.
    const lag = Math.max(-0.11, trail * Math.sin(heading - yaw));
    const depth = trail * Math.cos(heading - yaw);
    bot.position.set(
      x - (side + lag) * Math.cos(yaw) - depth * Math.sin(yaw),
      1.557 + 0.064 * hover - 0.16 * dash,
      z + (side + lag) * Math.sin(yaw) - depth * Math.cos(yaw),
    );
    bot.rotation.set(
      0.058 * hover + 0.147 * run,
      yaw + 0.594 + 0.101 * hover,
      -0.23 * lean - 0.124 * dash,
    );
  };
}
