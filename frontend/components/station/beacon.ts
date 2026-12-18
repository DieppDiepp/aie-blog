import { terrainHeight } from "./terrain";
import * as T from "three";
import type { Walker } from "./movement";

// The same amber diamond as on the chart. Draw the entire light column
// on a single plane. The depth test keeps it behind buildings on bends.
export function beacon(scene: T.Object3D) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 384;
  const c = canvas.getContext("2d")!;
  const light = c.createLinearGradient(16, 0, 112, 0);
  light.addColorStop(0, "#ffab2700");
  light.addColorStop(0.42, "#ffbc474d");
  light.addColorStop(0.5, "#fff1a9e6");
  light.addColorStop(0.58, "#ffbc474d");
  light.addColorStop(1, "#ffab2700");
  c.fillStyle = light;
  c.fillRect(16, 66, 96, 318);
  const halo = c.createRadialGradient(64, 64, 22, 64, 64, 64);
  halo.addColorStop(0, "#ffbd53");
  halo.addColorStop(1, "#ffb83300");
  c.fillStyle = halo;
  c.fillRect(0, 0, 128, 128);
  c.lineJoin = "round";
  const outline = new Path2D(
    "M64 121C61 109 21 81 21 55a43 43 0 1 1 86 0c0 26-39 54-43 66Z",
  );
  c.fillStyle = "#102f3d";
  c.fill(outline);
  c.lineWidth = 6;
  c.strokeStyle = "#fff1c6";
  c.stroke(outline);
  const jewel = new Path2D("M64 24 88 55 64 86 40 55Z");
  c.fillStyle = "#ff8024";
  c.fill(jewel);
  c.lineWidth = 4;
  c.strokeStyle = "#ffdb83";
  c.stroke(jewel);
  c.fillStyle = "#fff8cd";
  c.fill(new Path2D("M64 33 79 54 64 50 49 54Z"));
  c.fillRect(62, 126, 4, 258);
  for (const y of [140, 156, 216, 336]) {
    c.fill(new Path2D(`M48 ${y}l16 9 16-9v6l-16 10-16-10Z`));
  }

  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const lightColumn = new T.Mesh(
    new T.PlaneGeometry(1, 3).translate(0, 1.5, 0),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  lightColumn.visible = false;
  scene.add(lightColumn);
  return (walker: Walker, freePoint: boolean) => {
    const end = walker.waypoints.at(-1);
    if (!freePoint || !end) {
      lightColumn.visible = false;
      return;
    }
    const { x, z, yaw } = walker.pose;
    const distance = Math.hypot(x - end.x, z - end.z);
    lightColumn.visible = distance > 1.7;
    if (!lightColumn.visible) return;
    lightColumn.material.opacity = T.MathUtils.smoothstep(distance, 1.7, 4.2);
    lightColumn.position.set(end.x, terrainHeight(end.x, end.z) - 0.04, end.z);
    lightColumn.rotation.y = yaw;
    lightColumn.scale.setScalar(Math.min(1.55, 0.78 + distance * 0.025));
  };
}
