import * as T from "three";
import { scatter } from "./plaza-deck";

function paper(width: number, height: number) {
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = height;
  return sheet.getContext("2d")!;
}

// Each bank reuses the same feathered, sunlit brush. Painting a handful of
// small stamps once avoids gradients, noise and alpha sorting in the scene.
function billow(rand: () => number, shade: string) {
  const c = paper(192, 128);
  function dab(x: number, y: number, r: number) {
    const g = c.createLinearGradient(x - r * 0.2, y - r, x + r * 0.2, y + r);
    g.addColorStop(0, "#fffefd");
    g.addColorStop(0.32, "#fff8eddd");
    g.addColorStop(0.74, shade + "65");
    g.addColorStop(1, shade + "2a");
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 0.88;
  for (let j = 0; j < 38; j++) {
    const x = rand() * 2 - 1;
    const y = 72 + 14 * x * x + rand() * 11;
    dab(96 + x * 58, y, (16 + rand() * 22) * (1 - 0.45 * x * x));
  }
  for (let j = 0; j < 33; j++) {
    const x = rand() * 2 - 1;
    dab(
      95 + x * 70,
      45 + 38 * x * x + rand() * 16,
      (8 + rand() * 22) * (1 - 0.32 * x * x),
    );
  }
  // Broken bright edges along the top of the cloud.
  for (let j = 0; j < 64; j++) {
    const x = rand() * 2 - 1;
    c.globalAlpha = 0.14 + rand() * 0.38;
    dab(96 + x * 78, 30 + 47 * x * x + rand() * 26, 3 + rand() * 11);
  }
  return c.canvas;
}

function panorama() {
  const c = paper(3072, 512);
  const w = c.canvas.width;
  const rand = scatter(602);
  // Equirectangular horizon strip, with -Z at three quarters of the width.
  const sky = c.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#347acb");
  sky.addColorStop(0.28, "#65b2ef");
  sky.addColorStop(0.46, "#abd8f8");
  sky.addColorStop(0.53, "#ffe2bf");
  sky.addColorStop(0.72, "#aecde4");
  sky.addColorStop(1, "#8cb7db");
  c.fillStyle = sky;
  c.fillRect(0, 0, w, 512);

  // A translucent satellite, textured only on its illuminated face.
  c.save();
  c.translate(w * 0.683, 167);
  const lunar = c.createRadialGradient(15, 14, 1, -3, -3, 38);
  lunar.addColorStop(0, "#e4f4ff0c");
  lunar.addColorStop(0.62, "#e2f6ff48");
  lunar.addColorStop(1, "#fff9e8ce");
  c.beginPath();
  c.arc(0, 0, 35, 0, 2 * Math.PI);
  c.fillStyle = lunar;
  c.fill();
  c.clip();
  for (let i = 0; i < 340; i++) {
    c.fillStyle = i % 3 ? "#5f8bce1f" : "#eaf7ff55";
    c.beginPath();
    c.arc(
      rand() * 70 - 35,
      rand() * 70 - 35,
      0.4 + rand() ** 4 * 3,
      0,
      2 * Math.PI,
    );
    c.fill();
  }
  c.restore();

  // Light from the same side as the sun above the station.
  const sun = c.createRadialGradient(2620, 118, 0, 2620, 118, 340);
  sun.addColorStop(0, "#fffef5");
  sun.addColorStop(0.04, "#fffddc");
  sun.addColorStop(0.1, "#fff0c3d2");
  sun.addColorStop(0.4, "#ffedcc56");
  sun.addColorStop(1, "#fff2ce00");
  c.fillStyle = sun;
  c.fillRect(2280, 0, 680, 512);

  for (let i = 0; i < 56; i++) {
    const x = rand() * (w - 220) + 80,
      y = 32 + 158 * rand();
    c.fillStyle = "#fff8ef16";
    for (let j = 0; j < 6; j++) {
      c.beginPath();
      c.ellipse(
        x + rand() * 72,
        y + rand() * 9,
        15 + rand() * 63,
        0.5 + rand() * 1.7,
        -0.12,
        0,
        2 * Math.PI,
      );
      c.fill();
    }
  }
  const clouds = ["#d6dfec", "#c1cee6", "#a6bcde", "#90abd2"].map((color) =>
    billow(rand, color),
  );
  function bank(level: number, size: number, step: number, alpha: number) {
    c.globalAlpha = alpha;
    for (let x = 0; x < w; x += step) {
      const b = (x * 2 * Math.PI) / w;
      const y =
        level +
        size *
          (0.16 * Math.sin(11 * b) + 0.09 * Math.cos(18 * b) + rand() * 0.26);
      const width = size * (0.79 + rand() * 0.69);
      const height = width * (0.28 + rand() * 0.38);
      const stamp = clouds[Math.floor(rand() * clouds.length)];
      // Wrap large cloud clusters so the join behind the western garden is invisible.
      for (const left of [
        x - width / 2,
        x - width / 2 + w,
        x - width / 2 - w,
      ]) {
        if (left < w && left + width > 0)
          c.drawImage(stamp, left, y - height * 0.64, width, height);
      }
    }
    c.globalAlpha = 1;
  }
  bank(240, 77, 26, 0.73);
  bank(272, 139, 56, 0.88);
  bank(315, 176, 66, 0.94);
  bank(365, 235, 85, 0.9);
  bank(437, 316, 110, 0.79);
  const mist = c.createLinearGradient(0, 305, 0, 512);
  mist.addColorStop(0, "#b3d6ed00");
  mist.addColorStop(1, "#b3d6ed");
  c.fillStyle = mist;
  c.fillRect(0, 305, w, 207);
  return c.canvas;
}

export function addSky(scene: T.Scene): void {
  const map = new T.CanvasTexture(panorama());
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  // 60 degrees around the horizon; clamp the rest to the zenith and haze.
  map.repeat.y = 3;
  map.offset.y = -1;
  const dome = new T.Mesh(
    new T.SphereGeometry(145, 72, 30),
    new T.MeshBasicMaterial({
      map,
      side: T.BackSide,
      fog: false,
      depthWrite: false,
    }),
  );
  // Draw last among opaque objects to shade only uncovered sky pixels.
  dome.renderOrder = 100;
  dome.onBeforeRender = (_renderer, _scene, camera) => {
    dome.matrixWorld.copyPosition(camera.matrixWorld);
  };
  scene.add(dome);
}
