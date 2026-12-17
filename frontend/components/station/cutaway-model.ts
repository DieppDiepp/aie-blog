import * as T from "three";
import type { Topic } from "./cutaway";
import { miniature } from "./miniature";
import { relayModel } from "./relay-model";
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
  disposeScene,
} from "./parts";

function turntable(root: T.Group) {
  const tray = group(root);
  const enamel = metal(0x183644, 0.64),
    brass = metal(0xc88447, 0.74),
    dark = metal(0x142631, 0.17, 0.8),
    cyan = lit(0x70f0ef),
    lamp = lit(0xffb350);
  drum(tray, dark, 0, -0.205, 0, 1.92, 0.15, 96);
  drum(tray, enamel, 0, -0.11, 0, 2.04, 0.14, 96);
  drum(tray, dark, 0, -0.04, 0, 1.91, 0.076, 96);
  ring(tray, brass, 2.024, -0.043, 0.024);
  ring(tray, cyan, 1.936, -0.173, 0.012);
  ring(tray, brass, 1.63, 0, 0.009);
  ring(tray, cyan, 1.61, 0, 0.004);
  for (const r of [0.64, 1.12, 1.42]) ring(tray, enamel, r, 0, 0.008);
  radial(tray, 120, (g, i) => {
    const major = i % 5 === 0;
    box(
      g,
      major ? lamp : brass,
      0,
      0.002,
      1.803,
      0.014,
      0.01,
      major ? 0.142 : 0.064,
    );
    if (!major) return;
    box(g, brass, 0, -0.114, 2.02, 0.216, 0.108, 0.064);
    box(g, dark, 0, -0.114, 2.055, 0.18, 0.068, 0.016);
    box(g, i % 15 ? cyan : lamp, 0, -0.115, 2.066, 0.12, 0.022, 0.012);
  });
  bake(tray, "compact");
  // A small, feathered contact shadow without a shadow map or extra pass.
  const values = new Uint8Array(64 * 64 * 4);
  for (let j = 0; j < 64; j++)
    for (let i = 0; i < 64; i++) {
      const r = Math.hypot(j - 31.5, i - 31.5) / 31.5;
      values[4 * (64 * j + i) + 3] =
        150 * (1 - T.MathUtils.smoothstep(r, 0.46, 1));
    }
  const map = new T.DataTexture(values, 64, 64);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  const shade = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
  });
  part(root, new T.CircleGeometry(1.67, 64), shade, 0, 0.016, 0).rotation.x =
    -Math.PI / 2;
}

// Fine alignment marks follow each pair of mating surfaces as the lift opens.
function guides(parent: T.Group, topic: Topic, stages: T.Group[]) {
  const signal = lit(0x69efff);
  const links = [0, 1].map((i) => {
    const g = group(parent);
    for (const side of [-1, 1]) {
      for (let row = 0; row < 6; row++) {
        const u = (row + 0.5) / 6;
        if (topic === "storage") {
          for (const z of [-0.61, 0.61])
            box(g, signal, side * 0.86, u, z, 0.022, 0.094, 0.022);
        } else if (topic === "docker") {
          box(
            g,
            signal,
            side * 0.98,
            u,
            i ? -0.32 : -0.59,
            0.022,
            0.094,
            0.022,
          );
        } else {
          box(g, signal, u, 0, side * 0.29, 0.11, 0.032, 0.032);
        }
      }
    }
    bake(g, "compact");
    return g;
  });
  return () => {
    links.forEach((g, i) => {
      const left = stages[i].position,
        right = stages[i + 1].position;
      const dy = right.y - left.y;
      if (topic === "storage" || topic === "docker") {
        const height =
          topic === "storage" ? (i ? 1.495 : 0.68) : i ? 1.08 : 0.015;
        g.position.y = height + left.y;
        g.scale.y = dy;
      } else {
        const gap = right.x - left.x;
        g.position.set(i * 1.12 - 0.56 + left.x, left.y + 0.165, 0);
        g.rotation.z = Math.atan2(dy, gap);
        g.scale.x = Math.hypot(gap, dy);
      }
      g.visible = dy > 0.001 || right.x - left.x > 0.001;
    });
  };
}
export type CutawayModel = ReturnType<typeof cutawayModel>;
export function cutawayModel(
  topic: Topic,
  env: T.Texture | null,
  trace?: (x: number, y: number, fromX: number, fromY: number) => void,
) {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-3, 3, 3, -3, 0.1, 60);
  scene.background = new T.Color(0x081520);
  scene.environment = env;
  scene.environmentIntensity = 0.78;
  const key = new T.DirectionalLight(0xffe5c5, 2.24),
    rim = new T.DirectionalLight(0x79deff, 1.9);
  key.position.set(4, 7, 5);
  rim.position.set(-6, 4, -1.4);
  scene.add(key, rim, new T.HemisphereLight(0xcce9ff, 0x706756, 1.14));
  const body = group(scene);
  turntable(body);
  const stages = [group(body), group(body), group(body)];
  const palette = {
    ink: metal(0x1b2934),
    ivory: metal(0xffe3bc, 0.24),
    copper: metal(0x965031, 0.62),
    gold: metal(0xe5a857, 0.71),
    orange: metal(0xe85015, 0.28),
    teal: metal(0x028993, 0.3),
    glass: metal(0x092337, 0.43, 0.21),
    light: lit(0xffde87),
  };
  const stacked = topic === "docker" || topic === "storage";
  if (stacked) miniature(topic, stages, palette);
  else relayModel(topic, stages, palette);
  // Each independently moving assembly has its own finishes, allowing
  // the other two to dim without duplicating any meshes.
  const finishes = stages.map((stage) => {
    bake(stage, "compact");
    return stage.children.map((o) => {
      const mesh = o as T.Mesh<
        T.BufferGeometry,
        T.MeshStandardMaterial | T.MeshBasicMaterial
      >;
      const m = (mesh.material = mesh.material.clone());
      return { m, original: m.color.clone() };
    });
  });
  Object.values(palette).forEach((m) => m.dispose());
  const ray = new T.Raycaster(),
    cursor = new T.Vector2();
  let selected = 0,
    previous = -1,
    open = true,
    amount = 0,
    yaw = 0,
    pitch = 0;
  const intensity = [0, 0, 0];
  const centers = stages.map((g) =>
    new T.Box3().setFromObject(g).getCenter(new T.Vector3()),
  );
  const mark = new T.Vector3();
  const align = guides(body, topic, stages);
  let pixelsX = 1,
    pixelsY = 1;
  let pixelWidth = 1,
    pixelHeight = 1,
    centerX = 0,
    centerY = 0,
    screenW = 1,
    screenH = 1;
  function pose() {
    const elevation = (stacked ? 0.405 : 0.38) + pitch;
    const rot = (stacked ? 0.59 : 0.36) + yaw;
    const y = stacked ? 0.85 + 0.46 * amount : 0.61;
    // At high angles a row of relays can project vertically. Allow room
    // for its projected length without shrinking the initial front view.
    const reach =
      2.12 * Math.abs(Math.sin(rot)) + 0.54 * Math.abs(Math.cos(rot));
    const vertical = stacked
      ? 5.28
      : Math.max(
          3.82,
          2 * (1.37 * Math.cos(elevation) + reach * Math.sin(elevation)) + 0.14,
          2 * (0.9 * Math.cos(elevation) + 2.12 * Math.sin(elevation)) + 0.1,
        );
    const unit = Math.max(
      (stacked ? 4.66 : 5.04) / pixelWidth,
      vertical / pixelHeight,
    );
    pixelsX = 1 / (unit * pixelWidth);
    pixelsY = 1 / (unit * pixelHeight);
    camera.left = -centerX * unit;
    camera.right = (screenW - centerX) * unit;
    camera.top = centerY * unit;
    camera.bottom = (centerY - screenH) * unit;
    camera.updateProjectionMatrix();
    camera.position.set(
      10 * Math.sin(rot) * Math.cos(elevation),
      y + 10 * Math.sin(elevation),
      10 * Math.cos(rot) * Math.cos(elevation),
    );
    camera.lookAt(0, y, 0);
    camera.updateMatrixWorld();
  }
  function advance(seconds: number, instant: boolean) {
    const gain = instant
      ? 1
      : 1 - Math.exp(-Math.min(0.1, Math.max(0, seconds)) * 10);
    function approach(a: number, b: number) {
      const v = a + (b - a) * gain;
      return Math.abs(v - b) < 0.002 ? b : v;
    }
    amount = approach(amount, Number(open));
    let moving = amount !== Number(open);
    stages.forEach((stage, i) => {
      const target = Number(i === selected);
      const k = (intensity[i] = approach(intensity[i], target));
      if (k !== target) moving = true;
      stage.position.y = amount * ((stacked ? i * 0.59 : 0) + 0.12 * k);
      if (!stacked) stage.position.x = (i - 1) * 0.44 * amount;
      for (const { m, original } of finishes[i]) {
        m.color.copy(original).multiplyScalar(0.44 + 0.67 * k);
        if (m instanceof T.MeshStandardMaterial)
          m.emissive.setHex(0xff8322).multiplyScalar(0.035 * k);
      }
    });
    align();
    pose();
    if (trace) {
      mark
        .copy(centers[selected])
        .add(stages[selected].position)
        .applyMatrix4(camera.matrixWorldInverse);
      const x = 0.5 + mark.x * pixelsX,
        y = 0.5 - mark.y * pixelsY;
      if (previous >= 0 && previous !== selected) {
        mark
          .copy(centers[previous])
          .add(stages[previous].position)
          .applyMatrix4(camera.matrixWorldInverse);
        trace(x, y, 0.5 + mark.x * pixelsX, 0.5 - mark.y * pixelsY);
      } else trace(x, y, x, y);
    }
    return moving;
  }
  return {
    scene,
    camera,
    advance,
    layout(
      w: number,
      h: number,
      x: number,
      y: number,
      width: number,
      height: number,
    ) {
      // Offset the frustum to the clear region of the same full-screen canvas.
      pixelWidth = Math.max(1, width);
      pixelHeight = Math.max(1, height);
      screenW = w;
      screenH = h;
      centerX = x + width / 2;
      centerY = y + height / 2;
      pose();
    },
    configure(index: number, separate: boolean, from = -1) {
      previous = from;
      selected = index;
      open = separate;
    },
    rotate(dx: number, dy: number) {
      yaw -= dx;
      pitch = T.MathUtils.clamp(pitch + dy, -0.23, 0.58);
    },
    reset() {
      yaw = 0;
      pitch = 0;
    },
    pick(u: number, v: number) {
      scene.updateMatrixWorld();
      ray.setFromCamera(cursor.set(u * 2 - 1, 1 - v * 2), camera);
      const hit = ray.intersectObjects(stages, true)[0];
      return hit ? stages.findIndex((s) => s === hit.object.parent) : -1;
    },
    dispose() {
      disposeScene(scene);
    },
  };
}
