import { spawn, Walker, type Pose } from "./movement";
import { visitor } from "./visitor";
import * as T from "three";
import {
  bake,
  box,
  drum,
  group,
  lit,
  metal,
  part,
  radial,
  ring,
} from "./parts";
import { zones } from "./zones";

export function plaza(scene: T.Scene, camera: T.PerspectiveCamera, pose: Pose) {
  const ivory = metal(0xd7c9b3, 0.12),
    tile = metal(0xd9ddd4, 0.1),
    orange = metal(0xf45b18),
    ink = metal(0x253244),
    glass = metal(0x256476, 0.51, 0.21);
  const copper = metal(0xd2863e),
    amber = lit(0xffb127),
    grey = metal(0x607582);
  const green = [0x276254, 0x4a8a51, 0x7eb54e, 0xed5a23].map((v) =>
    metal(v, 0),
  );
  scene.fog = new T.FogExp2(0xfff2e3, 0.012);
  scene.background = new T.Color(0x8ecdea);
  const sun = new T.DirectionalLight(0xffecd1, 1.36);
  sun.position.set(14, 26, 5);
  scene.add(sun);
  const land = group(scene);
  const sky = new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader:
      "varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 dir;
    void main(){
     vec3 d=normalize(dir);
     vec3 col=mix(vec3(1.,.94,.8),vec3(.11,.52,.88),smoothstep(-.07,.5,d.y));
     col+=vec3(.9,.64,.32)*pow(max(0.,dot(d,normalize(vec3(-.8,.24,-1.)))),30.);
     gl_FragColor=vec4(col,1.);
     #include <colorspace_fragment>
    }`,
  });
  part(scene, new T.SphereGeometry(145, 32, 20), sky, 0, 0, 0);
  const cloud = metal(0xe4eee9, 0, 1);
  radial(land, 55, (g, i) => {
    part(
      g,
      new T.IcosahedronGeometry(1, 1),
      cloud,
      0,
      -6 + Math.sin(i * 11) * 4,
      43 + (i % 6) * 5,
    ).scale.set(12, 6 + (i % 7), 10);
  });
  drum(land, ivory, 0, -0.58, 0, 24, 1, 96);
  for (let i = 0; i < 10; i++) ring(land, tile, 5 + i * 2, -0.08, 0.032);
  ring(land, orange, 23.7, -0.055, 0.077);
  radial(land, 72, (g) => {
    box(g, grey, 0, 0.45, 23.9, 0.07, 1.14, 0.07);
    box(g, ivory, 0, 1.05, 23.9, 2.1, 0.09, 0.12);
  });
  const ball = (
    p: T.Group,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
  ) => part(p, new T.IcosahedronGeometry(r, 1), m, x, y, z);
  radial(land, 31, (g, i) => {
    const tree = group(g, 0, 0, 21.97);
    drum(tree, ivory, 0, 0.21, 0, 1.55, 0.55, 16);
    drum(tree, green[0], 0, 0.5, 0, 1.42, 0.17, 16);
    drum(tree, copper, 0, 1.84, 0, 0.13, 2.9, 8);
    for (let j = 0; j < 5; j++) {
      const leaf = ball(
        tree,
        green[i % 3 === 0 ? 3 : j % 3],
        Math.sin(5 * j),
        3.1 + j * 0.32,
        Math.cos(5 * j),
        1.52,
      );
      leaf.scale.y = 0.72;
    }
  });
  for (const { id, x, z, radius } of zones) {
    const p = group(land, x, 0, z);
    p.rotation.y = Math.atan2(-x, 10 - z);
    drum(p, grey, 0, 0.12, 0, radius - 0.3, 0.38);
    ring(p, orange, radius - 0.15, -0.065, 0.056);
    if (id === "core") {
      drum(p, amber, 0, 4, 0, 0.52, 8);
      for (let i = 0; i < 4; i++) {
        const y = 1 + i * 1.57;
        drum(p, ink, 0, y, 0, 3.7, 0.24);
        ring(p, copper, 3.73, y, 0.08);
        ring(p, amber, 3.76, y + 0.12, 0.025);
        if (i < 3)
          radial(p, 36, (g) => {
            box(g, glass, 0, y + 0.78, 3.23, 0.5, 1.22, 0.64);
            box(g, orange, 0, y + 0.43, 3.6, 0.19, 0.17, 0.09);
            box(g, copper, 0, y + 0.88, 1.3, 0.12, 1.5, 0.12);
          });
      }
      for (let i = 0; i < 3; i++) {
        const f = box(p, ivory, (i - 1) * 1.24, 8.85 + i, 0, 1, 7 + 2 * i, 2.4);
        f.rotation.x = -0.22;
        box(
          p,
          orange,
          (i - 1) * 1.24,
          10 + i,
          0.93,
          0.16,
          1.3,
          0.2,
        ).rotation.z = -0.3;
      }
    } else if (id === "sky") {
      part(
        p,
        new T.SphereGeometry(3.4, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2),
        glass,
        0,
        0.52,
        0,
      );
      radial(p, 8, (g) => {
        part(
          g,
          new T.TorusGeometry(3.42, 0.052, 5, 24, Math.PI),
          ivory,
          0,
          0.52,
          0,
        );
      });
      const tube = group(p, 0, 2.7, 1.12);
      tube.rotation.x = 0.96;
      drum(tube, ivory, 0, 1, 0, 0.62, 5.5);
      drum(tube, ink, 0, 3.7, 0, 0.7, 0.38);
    } else {
      drum(p, glass, 0, 1.72, 0, 3.15, 3.12, 16);
      drum(p, ivory, 0, 3.32, 0, 3.56, 0.4, 16);
      radial(p, 16, (g) => box(g, ivory, 0, 1.74, 3.09, 0.13, 3.3, 0.18));
      box(p, orange, 0, 1.49, 3, 1.65, 2.5, 0.43);
      box(p, ink, 0, 1.55, 3.26, 1.29, 2.46, 0.12);
      if (id === "plaza")
        for (let i = 0; i < 7; i++)
          ball(p, green[i % 3], Math.sin(i) * 2, 3.8, Math.cos(i) * 2, 1.4);
      if (id === "lab")
        for (let i = 0; i < 3; i++) {
          drum(p, ivory, (i - 1) * 1.58, 4.1, 0, 0.71, 1.5 + i);
          drum(p, orange, (i - 1) * 1.58, 4.75 + i * 0.5, 0, 0.74, 0.21);
        }
      if (id === "desk")
        part(p, new T.ConeGeometry(3.72, 1.75, 16), copper, 0, 4.31, 0);
    }
    radial(p, 4, (g) => {
      for (let j = 0; j < 4; j++)
        box(
          g,
          j ? tile : orange,
          0,
          -0.06,
          radius + 0.4 + j * 0.47,
          0.64,
          0.03,
          0.17,
        );
    });
  }
  bake(land);

  const walker = new Walker(pose);
  const update = visitor(scene);
  const target = new T.Vector3();
  const offset = new T.Vector3();
  const marker = part(
    scene,
    new T.RingGeometry(0.19, 0.245, 24),
    lit(0xff6516),
    0,
    -0.04,
    0,
  );
  marker.rotation.x = -Math.PI / 2;
  let distance = 6;
  let pitch = 0.38,
    desiredPitch = pitch,
    desiredYaw = pose.yaw;
  let boost = 0;
  function steer(x: number, z: number) {
    walker.walkTo({ x, z });
  }
  function rotate(dx: number, dy: number) {
    desiredYaw -= dx * 0.0035;
    desiredPitch = T.MathUtils.clamp(desiredPitch + dy * 0.0035, 0.04, 1.18);
  }
  function render(dt: number, now: number, reduce: boolean) {
    const aim = reduce ? 1 : 1 - Math.exp(-dt * 52);
    walker.pose.yaw += (desiredYaw - walker.pose.yaw) * aim;
    pitch += (desiredPitch - pitch) * aim;
    walker.step(dt);
    const targetBoost = !reduce && walker.dashing && walker.speed > 1 ? 1 : 0;
    boost +=
      (targetBoost - boost) * (1 - Math.exp(-dt * (targetBoost ? 22 : 10)));
    const fov = 53 + 5 * boost;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    update(walker, now, dt, reduce);
    const { x, z, yaw } = walker.pose;
    marker.visible = !!walker.goal;
    if (walker.goal) marker.position.set(walker.goal.x, -0.04, walker.goal.z);
    target.set(x, 1.66, z);
    const ux = Math.sin(yaw),
      uz = Math.cos(yaw);
    // Intersect the camera boom with inflated collider bounds. Shorten it
    // immediately on entry, ease back out once the obstruction clears.
    let limit = (camera.aspect < 1 ? 7.25 : 6.4) * Math.cos(pitch);
    const dot = x * ux + z * uz;
    limit = Math.min(
      limit,
      -dot + Math.sqrt(dot * dot + 20.35 ** 2 - x * x - z * z),
    );
    for (const zone of zones) {
      const dx = zone.x - x,
        dz = zone.z - z;
      const along = dx * ux + dz * uz,
        cross = dx * uz - dz * ux;
      const radius = zone.radius - 0.12;
      if (along > 0 && Math.abs(cross) < radius) {
        limit = Math.min(
          limit,
          along - Math.sqrt(radius * radius - cross * cross),
        );
      }
    }
    distance = Math.min(
      limit,
      distance + (limit - distance) * (1 - Math.exp(-dt * 6)),
    );
    offset.set(
      ux * distance,
      Math.sin(pitch) * 6.4 + Math.max(0, 3.4 - distance) * 0.79,
      uz * distance,
    );
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    return walker.active;
  }
  function reset() {
    walker.stop();
    walker.pose = { ...spawn };
    desiredYaw = spawn.yaw;
    pitch = desiredPitch = 0.38;
    boost = 0;
    distance = 6;
  }
  return { walker, rotate, steer, render, reset };
}
