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
} from "../station/parts";
import { createGlobe, createSun } from "./globes";
import { pitch, plate, planet, radius } from "./orbits";

function mechanism(scene: T.Scene) {
  const base = group(scene);
  const gold = metal(0xbd7130, 0.53, 0.33);
  const goldLight = metal(0xf6c58a, 0.32, 0.29);
  const light = lit(0xffcb79);
  const dark = metal(0x483337, 0.6, 0.31);
  const enamel = metal(0x172333, 0.34, 0.4);
  const star = lit(0xfff2cb);
  // Graduated brass limb and the fine rails on which the six topics travel.
  const rails = group(base, 0, -0.77);
  ring(rails, gold, 6.54, -0.06, 0.045);
  ring(rails, light, 6.48, -0.06, 0.012);
  ring(rails, goldLight, 6.33, -0.06, 0.014);
  ring(rails, gold, 6.11, -0.06, 0.014);
  radial(rails, 180, (g, i) => {
    const length = i % 15 === 0 ? 0.26 : i % 5 === 0 ? 0.17 : 0.085;
    box(
      g,
      i % 5 === 0 ? light : goldLight,
      0,
      -0.055,
      6.42 - length / 2,
      0.019,
      0.018,
      length,
    );
    if (i % 15 === 0)
      part(g, new T.OctahedronGeometry(0.065), star, 0, -0.055, 6.02);
  });
  ring(rails, gold, radius, -0.026, 0.043);
  ring(rails, light, radius, 0.02, 0.013);
  ring(rails, goldLight, radius - 0.19, 0, 0.009);
  ring(base, light, 3.62, 0, 0.015);
  ring(base, gold, 3.55, -0.025, 0.013);
  ring(base, goldLight, 2.84, 0, 0.009);
  radial(base, 60, (g, i) => {
    box(
      g,
      i % 5 === 0 ? light : gold,
      0,
      0,
      3.44,
      0.019,
      0.018,
      i % 5 === 0 ? 0.17 : 0.09,
    );
  });
  // A central pivot anchors the sun above the inset metal dial.
  drum(base, dark, 0, -1.8, 0, 1.09, 0.19);
  drum(base, enamel, 0, -1.68, 0, 0.89, 0.12);
  drum(base, gold, 0, -1.58, 0, 0.58, 0.13);
  ring(base, goldLight, 1.09, -1.7, 0.055);
  ring(base, light, 0.93, -1.67, 0.023);
  ring(base, gold, 0.65, -1.6, 0.05);
  drum(base, goldLight, 0, -1.21, 0, 0.095, 0.85, 12);
  drum(base, goldLight, 0, 1.42, 0, 0.025, 1.01, 12);
  ring(base, gold, 0.89, 1.62, 0.028);
  ring(base, light, 0.66, 1.62, 0.012);
  ring(base, goldLight, 0.38, 1.84, 0.024);
  for (const y of [1.27, 1.62, 1.84, 1.98])
    part(base, new T.OctahedronGeometry(0.108), light, 0, y, 0);
  radial(base, 12, (g) =>
    part(g, new T.OctahedronGeometry(0.05), star, 0, 1.62, 0.89),
  );
  bake(base);
}

function dispose(scene: T.Scene) {
  const mats = new Set<T.Material>();
  const maps = new Set<T.Texture>();
  scene.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Sprite) {
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        mats.add(m);
    }
  });
  for (const m of mats) {
    for (const v of Object.values(m)) if (v instanceof T.Texture) maps.add(v);
    m.dispose();
  }
  maps.forEach((m) => m.dispose());
}

export function createOrrery(canvas: HTMLCanvasElement, count: number) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!gl) throw Error("WebGL unavailable");
  const renderer = new T.WebGLRenderer({
    canvas,
    context: gl,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(
    -plate.width / 2,
    plate.width / 2,
    plate.height / 2,
    -plate.height / 2,
    0.1,
    60,
  );
  camera.position.set(0, 20 * Math.sin(pitch), 20 * Math.cos(pitch));
  camera.lookAt(0, 0, 0);
  const sun = createSun();
  sun.scale.setScalar(1.02);
  scene.add(sun, new T.AmbientLight(0xe4eeff, 0.77));
  const key = new T.DirectionalLight(0xffead1, 2.65);
  key.position.set(-4, 4, 3);
  const rim = new T.DirectionalLight(0xffc987, 1.45);
  rim.position.set(2, 2, -4);
  scene.add(key, rim);
  const fill = new T.PointLight(0xffbe67, 19, 10);
  scene.add(fill);
  mechanism(scene);
  const globes = Array.from({ length: count }, (_, i) => {
    const globe = createGlobe(i);
    scene.add(globe);
    return globe;
  });
  let width = 0;
  return {
    draw(position: number) {
      const next = Math.max(
        1,
        Math.min(
          1536,
          Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio, 2)),
        ),
      );
      if (next !== width) {
        width = next;
        renderer.setSize(
          width,
          Math.round((width * plate.height) / plate.width),
          false,
        );
      }
      globes.forEach((globe, i) => {
        const { x, z, size } = planet(i, position, count);
        globe.position.set(x, 0, z);
        globe.scale.setScalar(size);
        globe.children[0].rotation.y = 0.39 * position;
      });
      sun.rotation.y = position * 0.17;
      renderer.render(scene, camera);
    },
    dispose() {
      dispose(scene);
      renderer.dispose();
    },
  };
}
