import * as T from "three";
import { archiveLayer, galleryVisibility, repeatAround } from "./bays";
import { openBay } from "./clerestory";
import { bake, rigidTools, group, lit, metal, part } from "./parts";

// Two book stacks, the lift glazing and the balcony fascia share an atlas.
// Paint the light on the back wall so it survives downsampling to a few pixels.
function galleryAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const c = canvas.getContext("2d")!;
  let seed = 893;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function rect(
    x: number,
    y: number,
    w: number,
    h: number,
    paint: string | CanvasGradient,
  ) {
    c.fillStyle = paint;
    c.fillRect(x, y, w, h);
  }
  function shade(y: number, h: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((color, i) =>
      g.addColorStop(i / (colors.length - 1), color),
    );
    return g;
  }
  function pool(x: number, y: number, w: number, h: number, color: string) {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    rect(-1, -1, 2, 2, g);
    c.restore();
  }

  rect(0, 0, 512, 512, "#111720");
  const bindings = [
    "#a24e2a",
    "#465971",
    "#bd8252",
    "#6d412e",
    "#416162",
    "#cbad82",
  ];
  for (let row = 0; row < 2; row++) {
    c.save();
    c.translate(0, row * 200);
    c.beginPath();
    c.rect(0, 0, 512, 200);
    c.clip();
    for (let col = 0; col < 6; col++) {
      const x = 16 + col * 80;
      const active = row ? col === 1 || col === 4 : col === 2 || col === 3;
      rect(x, 19, 76, 168, "#090b0e");
      for (let shelf = 0; shelf < 5; shelf++) {
        const y = 54 + shelf * 31;
        for (let p = x + 2; p < x + 69; ) {
          const w = 3 + Math.floor(random() * 5);
          const h = 16 + Math.floor(random() * 12);
          rect(
            p,
            y - h,
            w,
            h,
            bindings[Math.floor(random() * bindings.length)],
          );
          rect(p, y - h, 1, h, "#ffffff45");
          rect(p, y - h + 3, w, 2, "#ffce76");
          if (random() < 0.42) rect(p, y - 6, w, 3, "#ffdec5");
          p += w + (random() < 0.1 ? 7 : 1);
        }
        rect(x, y, 76, 3, "#805634");
        rect(
          x,
          y - 28,
          76,
          28,
          shade(y - 28, 28, "#080c1699", "#090d1600", "#090d16aa"),
        );
      }
      rect(x, 18, 76, 174, active ? "#0f101951" : "#0d1421ba");
      rect(x - 4, 14, 3, 175, "#594736");
      rect(x - 4, 15, 1, 168, "#b7804d");
      if (active) {
        pool(x + 38, 22, 92, 156, "#ff922e99");
        pool(x + 38, 23, 61, 34, "#ffb946d9");
        rect(x + 10, 20, 56, 5, "#fff4cf");
      }
    }
    rect(0, 153, 512, 47, shade(153, 47, "#07081000", "#070810"));
    for (const x of [9, 249, 489]) {
      rect(x, 5, 14, 191, "#171a20");
      rect(x + 2, 15, 2, 163, "#846343");
      rect(x - 3, 27, 20, 5, "#45392d");
      rect(x - 3, 154, 20, 5, "#45392d");
    }
    c.restore();
  }

  // Reflected skylight on the glass and amber light below the handrail.
  rect(
    0,
    404,
    96,
    108,
    shade(404, 108, "#fff6d7", "#936439", "#363841", "#c28142", "#ffd887"),
  );
  for (const x of [5, 45, 86]) {
    rect(x, 406, 4, 103, "#483522");
    rect(x + 3, 406, 1, 103, "#ffebbe");
  }
  rect(0, 467, 96, 4, "#402a1a");
  rect(0, 467, 96, 1, "#ffd785");
  c.save();
  c.transform(1, 0, -0.34, 1, 0, 404);
  rect(43, 2, 16, 101, "#c6ecff48");
  rect(62, 2, 4, 101, "#c6ecff66");
  c.restore();
  pool(46, 493, 49, 29, "#ffaf32ce");
  rect(18, 409, 60, 5, "#ffffff");

  rect(
    112,
    412,
    400,
    42,
    shade(412, 42, "#30333a", "#837971", "#544f4c", "#252731"),
  );
  for (let x = 112; x < 512; x += 80) {
    rect(x, 412, 2, 42, "#1b1e24");
    rect(x + 5, 425, 9, 7, "#26232a");
    rect(x + 5, 425, 9, 1, "#c59871");
  }
  pool(312, 422, 99, 32, "#ff9c3c88");
  rect(283, 419, 58, 5, "#ffe8b3");
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function galleryDetail(scene: T.Scene) {
  const { box } = rigidTools();
  const panels = new Map<string, T.PlaneGeometry>();
  const details = group(scene);
  const wall = new T.MeshBasicMaterial({
    map: galleryAtlas(),
    vertexColors: true,
  });
  // Each panel faces the centre. Keep colour variation per panel in the
  // vertex buffer so all six levels and the glass merge into one mesh.
  function panel(
    parent: T.Group,
    y: number,
    z: number,
    w: number,
    h: number,
    u: number,
    v: number,
    tw: number,
    th: number,
    gain = 1,
  ) {
    // A panel can move to another bay without changing its cut,
    // atlas rectangle or the light behind the glass.
    const key = [w, h, u, v, tw, th, gain].join("/");
    let geo = panels.get(key);
    if (!geo) {
      geo = new T.PlaneGeometry(w, h);
      const uv = geo.attributes.uv;
      for (let i = 0; i < 4; i++)
        uv.setXY(
          i,
          (u + uv.getX(i) * tw) / 512,
          1 - (v + (1 - uv.getY(i)) * th) / 512,
        );
      geo.setAttribute(
        "color",
        new T.BufferAttribute(new Float32Array(12).fill(gain), 3),
      );
      panels.set(key, geo);
    }
    const mesh = part(parent, geo, wall, 0, y, z);
    mesh.rotation.y = Math.PI;
    return mesh;
  }

  const steel = metal(0x232630, 0.54);
  const porcelain = metal(0xbcae9d, 0.31);
  const brass = metal(0xd39850, 0.56);
  const light = lit(0xffe3aa);
  // A soft halo around the glass only, depth-tested against the machine.
  const halo = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 p;
      void main() {
        p = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec2 p;
      void main() {
        float a = 1.0 - smoothstep(0.0, 1.0, length(p));
        gl_FragColor = vec4(1., .54, .16, .24 * a * a);
      }`,
  });
  const levels = [-3, -2, -1, 0, 1, 2].map((i) => i * 4.6);
  const brace = new T.Group();
  box(brace, steel, 0, -0.87, 25.32, 6.7, 0.04, 0.05);
  box(brace, brass, 0, -0.47, 25.35, 6.7, 0.034, 0.07);
  for (const s of [-1, 1]) {
    box(brace, steel, s * 3, -1.91, 26.38, 0.16, 0.22, 2.56);
    box(brace, porcelain, s * 3, -2.53, 26.78, 0.14, 0.18, 1.84).rotation.x =
      0.81;
  }
  const braces = repeatAround(scene, 24, brace, levels, openBay);
  archiveLayer(braces, "balcony");
  const clip = galleryVisibility(braces);
  for (let i = 0; i < 24; i++) {
    const bay = group(details);
    bay.rotation.y = (i * Math.PI) / 12;
    for (const [j, y] of levels.entries()) {
      if (openBay(i, y)) continue;
      const pattern = (i * 37 + j * 13 + i * j * 5) % 17;
      const gain = [0.19, 0.43, 0.66, 1.1, 0.31][pattern % 5];
      panel(
        bay,
        y + 0.13,
        27.08,
        6.24,
        2.56,
        4,
        3 + (pattern % 2) * 200,
        504,
        194,
        gain,
      );
      panel(bay, y - 1.58, 24.72, 6.5, 0.53, 115, 414, 394, 38, 0.63);
    }
  }

  // Mount the guides just ahead of the balcony edges.
  for (const [angle, upper, lower] of [
    [204, 1.1, -8.4],
    [136, 4.9, -4.7],
  ]) {
    const shaft = group(details);
    shaft.rotation.y = T.MathUtils.degToRad(angle);
    box(shaft, steel, 0, -1.4, 24.41, 2.14, 30, 0.57);
    for (const s of [-1, 1]) {
      box(shaft, porcelain, s * 1.09, -1.4, 24.35, 0.26, 30, 0.96);
      box(shaft, brass, s * 0.89, -1.4, 23.91, 0.07, 30, 0.19);
      box(shaft, porcelain, s * 0.7, -1.4, 24, 0.045, 30, 0.15);
      box(shaft, brass, s * 0.19, -1.4, 24, 0.032, 30, 0.15);
      for (const y of levels) {
        box(shaft, brass, s * 0.94, y - 1.5, 23.86, 0.44, 0.22, 0.23);
        box(shaft, light, s * 0.94, y - 1.5, 23.73, 0.11, 0.075, 0.05);
      }
    }
    for (const y of [upper, lower]) {
      const car = group(shaft, 0, y, 23.21);
      box(car, steel, 0, 0, 0, 1.48, 2.16, 1.32);
      panel(car, 0, -0.67, 1.47, 2.04, 2, 407, 92, 100, 1.5);
      part(car, new T.PlaneGeometry(4, 4), halo, 0, -0.51, -0.79).rotation.y =
        Math.PI;
      for (const s of [-1, 1]) {
        const side = panel(car, 0, 0, 1.28, 2.04, 2, 407, 92, 100, 0.69);
        side.position.x = s * 0.75;
        side.rotation.y = (s * Math.PI) / 2;
        box(car, brass, s * 0.74, 0, -0.66, 0.1, 2.14, 0.11);
        box(car, porcelain, 0, s * 1.13, 0, 1.72, 0.28, 1.51);
        box(car, brass, 0, s * 1.29, 0, 1.61, 0.09, 1.42);
        box(car, light, 0, s * 0.98, -0.71, 1.12, 0.06, 0.06);
      }
    }
  }
  bake(details, "compact");
  archiveLayer(details.children, "balcony");
  return clip;
}
