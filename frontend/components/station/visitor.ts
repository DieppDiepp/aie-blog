import * as T from "three";
import { bake, box, drum, group, lit, metal, part } from "./parts";
import type { Walker } from "./movement";

// All joints are in local metres. Arms swing opposite the leading foot.
export function visitor(scene: T.Scene) {
  const body = group(scene),
    torso = group(body, 0, 0.95, 0);
  const chalk = metal(0xfff3d9, 0.04),
    black = metal(0x222633, 0.1),
    strap = metal(0x473b30, 0.15),
    orange = metal(0xff6516, 0.14),
    skin = metal(0xc98e63, 0);
  const jacket = group(torso);
  function capsule(
    parent: T.Group,
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    len: number,
  ) {
    return part(parent, new T.CapsuleGeometry(r, len, 4, 10), mat, x, y, z);
  }
  capsule(jacket, chalk, 0, 0.31, 0, 0.265, 0.29).scale.z = 0.8;
  capsule(jacket, black, 0, 0.01, 0, 0.211, 0.09).scale.z = 0.75;
  const face = capsule(jacket, skin, 0, 0.8, 0.022, 0.176, 0.114);
  face.scale.z = 0.94;
  capsule(jacket, black, 0, 0.87, -0.029, 0.2, 0.082);
  for (let i = 0; i < 8; i++) {
    const a = i * 0.78;
    part(
      jacket,
      new T.IcosahedronGeometry(0.085, 0),
      black,
      0.146 * Math.cos(a),
      0.977 + 0.044 * Math.sin(i * 9),
      0.137 * Math.sin(a) - 0.03,
    );
  }
  const hood = capsule(jacket, chalk, 0, 0.53, -0.138, 0.206, 0.056);
  hood.scale.set(1.16, 0.65, 0.69);
  box(jacket, strap, 0, 0.305, -0.223, 0.052, 0.68, 0.03).rotation.z = -0.72;
  box(jacket, orange, -0.065, 0.13, -0.269, 0.462, 0.26, 0.17).rotation.z =
    0.14;
  box(jacket, strap, -0.065, 0.161, -0.359, 0.43, 0.02, 0.02).rotation.z = 0.14;
  for (let i = -1; i <= 1; i++)
    box(jacket, black, i * 0.046, 0.51, -0.28, 0.025, 0.085, 0.01).rotation.z =
      -0.4;
  bake(jacket);
  const limbs = [-1, 1].map((s) => {
    const upper = group(body, 0.132 * s, 0.96, 0);
    capsule(upper, black, 0, -0.207, 0, 0.118, 0.263);
    box(upper, strap, 0.105 * s, -0.258, 0, 0.064, 0.18, 0.16);
    const shin = group(upper, 0, -0.408, 0);
    capsule(shin, black, 0, -0.203, 0, 0.094, 0.257);
    box(shin, strap, 0, -0.457, 0.047, 0.203, 0.164, 0.332);
    box(shin, orange, 0, -0.405, -0.091, 0.187, 0.035, 0.053);
    bake(shin);
    const arm = group(torso, 0.299 * s, 0.469, 0);
    capsule(arm, chalk, 0, -0.156, 0, 0.103, 0.24);
    drum(arm, orange, 0, -0.164, 0, 0.108, 0.052, 10);
    const elbow = group(arm, 0, -0.349, 0);
    capsule(elbow, chalk, 0, -0.115, 0, 0.086, 0.193);
    capsule(elbow, black, 0, -0.321, 0, 0.082, 0.078);
    bake(elbow);
    return { s, upper, shin, arm, elbow };
  });
  const bot = group(scene);
  const lens = lit(0x9ffbff);
  part(bot, new T.SphereGeometry(0.24, 18, 12), chalk, 0, 0, 0);
  drum(bot, black, 0, 0, 0.177, 0.167, 0.14, 16).rotation.x = Math.PI / 2;
  drum(bot, lens, 0, 0, 0.25, 0.098, 0.02, 16).rotation.x = Math.PI / 2;
  box(bot, orange, 0, 0.245, 0, 0.06, 0.205, 0.135).rotation.x = -0.4;
  drum(bot, black, 0, -0.225, 0, 0.117, 0.083, 12);
  bake(bot);
  const shadow = part(
    scene,
    new T.CircleGeometry(0.45, 20),
    new T.MeshBasicMaterial({
      color: 0x34251c,
      transparent: true,
      opacity: 0.23,
    }),
    0,
    -0.04,
    0,
  );
  shadow.rotation.x = -Math.PI / 2;
  let walking = 0,
    dash = 0;
  return (walker: Walker, now: number, dt: number, reduce: boolean) => {
    const { x, z, heading, yaw } = walker.pose;
    body.position.set(x, -0.055, z);
    body.rotation.y = heading;
    shadow.position.set(x, -0.04, z);
    walking +=
      (Math.min(1, walker.speed / 4) - walking) * (1 - Math.exp(-dt * 16));
    dash +=
      (Number(walker.dashing && walker.speed > 0.5) - dash) *
      (1 - Math.exp(-dt * 25));
    torso.rotation.x = (reduce ? 0.06 : 0.14) * walking + 0.46 * dash;
    const swing = Math.sin(walker.stride) * walking;
    torso.position.y =
      0.95 - 0.13 * dash + (reduce ? 0 : 0.028 * Math.abs(swing));
    torso.rotation.y = 0.12 * swing;
    limbs.forEach(({ s, upper, shin, arm, elbow }) => {
      const lead = s * swing,
        lift = Math.max(0, -s * Math.cos(walker.stride)) * walking;
      upper.rotation.x = -0.74 * lead - 0.36 * lift + dash * (0.42 + 0.36 * s);
      shin.rotation.x = 0.055 + 1.06 * lift + 0.26 * dash;
      arm.rotation.z = 0.1 * s;
      arm.rotation.x = 0.64 * lead + 0.79 * dash;
      elbow.rotation.x = -0.18 - 0.65 * walking;
    });
    bot.position.set(
      x - 0.88 * Math.cos(yaw),
      1.49 + (reduce ? 0 : 0.09 * Math.sin(now * 0.003)),
      z + 0.88 * Math.sin(yaw),
    );
    bot.rotation.y = yaw + 0.48;
  };
}
