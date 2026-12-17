import * as T from "three";
import { labBench } from "./lab-bench";
import { disposeScene } from "./parts";
import type { Flight, Layout } from "./physics";

export function createLabScene(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!gl) throw new Error("WebGL unavailable");
  const renderer = new T.WebGLRenderer({
    canvas,
    context: gl,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-7.75, 7.75, 4.45, -4.45, 0.1, 60);
  const key = new T.DirectionalLight(0xffedd0, 2.5);
  key.position.set(-4, 6, 3);
  const rim = new T.DirectionalLight(0xbbddff, 1.15);
  rim.position.set(3, 3, -4);
  scene.add(new T.AmbientLight(0xf3f6ff, 1.2), key, rim);
  const drawBench = labBench(scene);
  let width = 0;
  return {
    draw(
      f: Flight,
      other: Flight | undefined,
      fit: Layout,
      time: number,
      yaw: number,
    ) {
      const next = Math.min(
        1440,
        Math.max(
          1,
          Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)),
        ),
      );
      if (next !== width) {
        width = next;
        renderer.setSize(width, Math.round((width * 8.9) / 15.5), false);
      }
      drawBench(f, other, fit, time);
      const target = 1.74;
      camera.position.set(
        Math.sin(yaw) * 20,
        target + 6.74,
        Math.cos(yaw) * 20,
      );
      camera.lookAt(0, target, 0);
      renderer.render(scene, camera);
    },
    dispose() {
      disposeScene(scene);
      renderer.dispose();
    },
  };
}
