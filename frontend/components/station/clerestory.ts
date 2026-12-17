import * as T from "three";
import { box, group, part } from "./parts";

// The same sector boundaries trim the gallery walls, shelves and rails.
const first = 6,
  count = 3;
export const windowSector = (sector: number) =>
  sector >= first && sector < first + count;
export const openBay = (sector: number, height: number) =>
  windowSector(sector) && height < 0;

// Paint the cloud bank once. A low relief of overlapping ellipsoids gives
// small sunlit edges without marching rays in the fragment shader.
function cloudBank() {
  const w = 576,
    h = 384;
  const relief = new Float32Array(w * h);
  let state = 131;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  function billow(
    x: number,
    y: number,
    r: number,
    depth: number,
    level: number,
  ) {
    const ry = r * 0.67;
    for (
      let j = Math.max(0, Math.ceil(y - ry));
      j <= Math.min(h - 1, y + ry);
      j++
    ) {
      const row = 1 - ((j - y) / ry) ** 2;
      for (
        let i = Math.max(0, Math.ceil(x - r));
        i <= Math.min(w - 1, x + r);
        i++
      ) {
        const d = row - ((i - x) / r) ** 2;
        if (d <= 0) continue;
        const k = j * w + i;
        relief[k] = Math.max(relief[k], depth + r * Math.sqrt(d));
      }
    }
    if (level)
      for (let i = 0; i < 6; i++) {
        const a = rand() * Math.PI * 2;
        billow(
          x + Math.sin(a) * r * 0.72,
          y + Math.cos(a) * ry * 0.75,
          r * (0.26 + 0.3 * rand()),
          depth + r * 0.49,
          level - 1,
        );
      }
  }
  for (let row = 0; row < 7; row++) {
    const radius = 11 + row * 7;
    for (let x = -radius; x < w + radius; x += radius * (0.55 + rand())) {
      const y = 130 + row * (14 + row * 4.6) + radius * (rand() - 0.5);
      billow(x, y, radius * (0.8 + 0.7 * rand()), row * 24 + 1, 3);
    }
  }

  // Break up the circular edges and diffuse the resulting ridges before
  // estimating the sunlight from the change in depth at each pixel.
  const tmp = new Float32Array(w * h);
  const ripple = Float32Array.from(
    { length: 2 * w },
    (_, i) =>
      0.5 * Math.sin(i * 0.19) +
      0.45 * Math.cos(i * 0.32) +
      0.66 * Math.sin(i * 0.09),
  );
  tmp.set(relief);
  for (let y = 110; y < h - 5; y++)
    for (let x = 4; x < w - 4; x++) {
      const k = y * w + x;
      const offset =
        Math.round(ripple[x + y] + ripple[x] + rand()) * w +
        Math.round(ripple[w + x - y] + ripple[y]);
      tmp[k] = relief[k + offset] + rand() * 1.1;
    }
  relief.set(tmp);
  for (let pass = 0; pass < 5; pass++) {
    for (let i = 1; i < tmp.length - 1; i++)
      tmp[i] = (relief[i - 1] + 2 * relief[i] + relief[i + 1]) * 0.25;
    for (let i = w; i < tmp.length - w; i++)
      relief[i] = (tmp[i - w] + 2 * tmp[i] + tmp[i + w]) * 0.25;
  }
  const pixels = new Uint8Array(w * h * 4);
  const sky = [
    [88, 135, 183],
    [185, 182, 199],
    [253, 218, 185],
    [255, 177, 120],
    [130, 143, 178],
  ];
  const shadow = [74, 93, 128],
    rim = [255, 225, 189],
    haze = [85, 61, 40];
  const shaft = [28, 34, 44];
  for (let y = 0; y < h; y++) {
    const v = Math.min(3.999, y / 39);
    const band = Math.floor(v);
    const air = sky[band].map((tone, c) =>
      T.MathUtils.lerp(tone, sky[band + 1][c], v - band),
    );
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const z = relief[k];
      const dx = z - relief[Math.max(0, k - 1)],
        dy = z - relief[Math.max(0, k - w)];
      const sun = Math.max(
        0,
        (dx * 0.64 + dy * 0.8 + 0.32) / Math.sqrt(1 + dx * dx + dy * dy),
      );
      const glow =
        Math.max(0, 1 - ((x - w * 0.44) ** 2 + (y - 115) ** 2) / 22000) ** 3;
      // At the extremes of an orbit the panorama recedes into the shaft.
      const fade = T.MathUtils.smoothstep(
        Math.min(x, w - 1 - x, (h - 1 - y) / 3),
        0,
        24,
      );
      const pixel = ((h - 1 - y) * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const cloud = T.MathUtils.lerp(shadow[c], rim[c], sun);
        const f = T.MathUtils.lerp(air[c], cloud, Math.min(0.94, z / 93));
        pixels[pixel + c] = Math.min(
          255,
          T.MathUtils.lerp(shaft[c], f + haze[c] * glow, fade),
        );
      }
      pixels[pixel + 3] = 255;
    }
  }
  const skyMap = new T.DataTexture(pixels, w, h);
  skyMap.colorSpace = T.SRGBColorSpace;
  skyMap.magFilter = T.LinearFilter;
  skyMap.minFilter = T.LinearMipmapLinearFilter;
  skyMap.generateMipmaps = true;
  skyMap.needsUpdate = true;
  return skyMap;
}

const step = Math.PI / 12;

// TorusGeometry starts at +X. After tipping it into the horizontal plane
// its winding runs opposite to the gallery sector numbers.
export function balconyRing(
  p: T.Group,
  paint: T.Material,
  r: number,
  y: number,
  t: number,
) {
  const arc = new T.TorusGeometry(
    r,
    t,
    t > 0.1 ? 8 : 6,
    70,
    (24 - count) * step,
  );
  arc.rotateZ(Math.PI / 2 - (first - 0.5) * step).rotateX(Math.PI / 2);
  part(p, arc, paint, 0, y, 0);
}

export function clerestory(
  p: T.Group,
  steel: T.Material,
  copper: T.Material,
  light: T.Material,
  ivory: T.Material,
) {
  const sky = new T.MeshBasicMaterial({
    map: cloudBank(),
    fog: false,
    toneMapped: false,
    side: T.BackSide,
  });
  part(
    p,
    new T.CylinderGeometry(42, 42, 36, 28, 1, true, 5 * step, 5 * step),
    sky,
    0,
    -17,
    0,
  );

  // Taper the intermediate piers into the cloud layer. Keep the outer pair
  // square to land the cut ends of the balcony rails and the shelf lights.
  for (let i = 0; i <= count; i++) {
    const pier = group(p);
    pier.rotation.y = (first - 0.5 + i) * step;
    if (i === 0 || i === count) {
      box(pier, steel, 0, -9.8, 26.36, 0.85, 16.4, 3.45);
      box(pier, ivory, 0, -9.8, 24.6, 0.54, 16.4, 0.12);
      box(pier, copper, 0, -9.8, 24.51, 0.16, 16.4, 0.085);
    } else {
      const taper = new T.CylinderGeometry(0.88, 0.11, 10.9, 4).rotateY(
        Math.PI / 4,
      );
      part(pier, taper, steel, 0, -7.25, 26).scale.z = 1.36;
      const plate = new T.CylinderGeometry(0.51, 0.08, 9.48, 4).rotateY(
        Math.PI / 4,
      );
      const face = part(pier, plate, ivory, 0, -6.59, 25.47);
      face.scale.z = 0.37;
      face.rotation.x = -0.068;
      box(pier, copper, 0, -5.23, 25.19, 0.16, 6.5, 0.12).rotation.x = -0.081;
      box(pier, light, 0, -3.02, 24.93, 0.067, 1.37, 0.085).rotation.x = -0.081;
    }
    for (const side of [-1, 1]) {
      if ((i === 0 && side < 0) || (i === count && side > 0)) continue;
      const brace = group(pier, 0, 0, 25.47);
      brace.rotation.y = (side * step) / 2;
      box(brace, steel, side * 1.09, -2.95, 0, 0.44, 3.03, 0.81).rotation.z =
        -side * 0.82;
      box(
        brace,
        ivory,
        side * 1.09,
        -2.95,
        -0.43,
        0.24,
        3.03,
        0.09,
      ).rotation.z = -side * 0.82;
      box(
        brace,
        copper,
        side * 1.09,
        -2.95,
        -0.5,
        0.076,
        3.03,
        0.058,
      ).rotation.z = -side * 0.82;
    }
  }
}
