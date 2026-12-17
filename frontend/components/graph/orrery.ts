import * as T from "three";
import { pitch, plate } from "../station/astronomy/orbits";
import { assembleOrrery } from "../station/astronomy/model";
import { disposeScene } from "../station/parts";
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

  const turn = assembleOrrery(scene, count);
  scene.add(new T.AmbientLight(0xe4eeff, 0.77));
  const key = new T.DirectionalLight(0xffead1, 2.65);
  key.position.set(-4, 4, 3);
  const rim = new T.DirectionalLight(0xffc987, 1.45);
  rim.position.set(2, 2, -4);
  scene.add(key, rim);
  const fill = new T.PointLight(0xffbe67, 19, 10);
  scene.add(fill);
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
      turn(position);
      renderer.render(scene, camera);
    },
    dispose() {
      disposeScene(scene);
      renderer.dispose();
    },
  };
}
