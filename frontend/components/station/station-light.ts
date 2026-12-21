import * as T from "three";

// A WebGL2 device may sample HDR but be unable to attach an RGBA16F
// texture to a framebuffer. Use the same radiance maps on these devices.
// Box-filter in panorama space first so even one-column lamps contribute.
// The two source maps are 256x128 and 512x256, in linear half floats.
function pyramid(source: T.DataTexture) {
  const { width, data } = source.image;
  const step = width / 128;
  const linear = T.DataUtils.fromHalfFloat;
  let panorama = new Float32Array(128 * 64 * 3);
  for (let y = 0, i = 0; y < width / 2; y++) {
    let dst = Math.floor(y / step) * 128 * 3;
    for (let x = 0; x < width; x += step, dst += 3)
      for (let n = 0; n < step; n++, i += 4) {
        panorama[dst] += linear(data[i]);
        panorama[dst + 1] += linear(data[i + 1]);
        panorama[dst + 2] += linear(data[i + 2]);
      }
  }
  const area = step * step;
  for (let i = 0; i < panorama.length; i++) panorama[i] /= area;
  const levels = [panorama];
  for (let w = 64; w >= 16; w /= 2) {
    const prev = panorama;
    panorama = new Float32Array(((w * w) / 2) * 3);
    for (let y = 0, i = 0; y < w / 2; y++) {
      for (let x = 0; x < w; x++) {
        let a = (y * 4 * w + 2 * x) * 3;
        for (let c = 0; c < 3; c++, a++) {
          const b = a + 6 * w;
          panorama[i++] =
            0.25 * (prev[a] + prev[a + 3] + prev[b] + prev[b + 3]);
        }
      }
    }
    levels.push(panorama);
  }
  return levels;
}

// RGB9_E5 is a filterable, four-byte WebGL2 texture format. Both probes
// are strictly positive and bounded by 64 in linear light.
function radiance(r: number, g: number, b: number) {
  const peak = Math.max(r, g, b);
  if (!peak) return 0;
  const e = Math.max(0, 15 + Math.ceil(Math.log2((peak * 512) / 511)));
  const k = 1 << (24 - e);
  return (
    (e << 27) |
    (Math.round(b * k) << 18) |
    (Math.round(g * k) << 9) |
    Math.round(r * k)
  );
}

// Approximate a spherical lobe with a separable tent. Include latitude
// in the vertical weights, otherwise bright polar skylights bleed into
// surfaces that face the floor.
function spread(input: Float32Array, w: number, k: number) {
  const h = w >> 1,
    smear = new Float32Array(input.length),
    out = new Float32Array(input.length);
  const latitude = (y: number) =>
    Math.max(0, Math.sin((Math.PI * (y + 0.5)) / h));
  for (let y = 0; y < h; y++) {
    const stride = Math.min(w / 4, Math.round(1 / latitude(y)));
    const edge = Math.min(0.38, k / (stride * latitude(y)) ** 2);
    const start = 3 * y * w;
    for (let x = 0; x < w; x++) {
      const a = start + 3 * ((x - stride) & (w - 1)),
        b = start + 3 * ((x + stride) & (w - 1));
      for (let c = 0; c < 3; c++) {
        const i = start + 3 * x + c;
        smear[i] =
          input[i] * (1 - 2 * edge) + edge * (input[a + c] + input[b + c]);
      }
    }
  }
  for (let y = 0; y < h; y++) {
    const a = latitude(y - 1) * k,
      b = latitude(y + 1) * k,
      m = latitude(y) * (1 - 2 * k);
    const prev = y === 0 ? 0 : 3 * w,
      next = y === h - 1 ? 0 : 3 * w;
    for (let i = y * 3 * w; i < (y + 1) * 3 * w; i++)
      out[i] =
        (smear[i - prev] * a + smear[i] * m + smear[i + next] * b) /
        (a + m + b);
  }
  return out;
}

function sample(
  p: Float32Array,
  w: number,
  longitude: number,
  latitude: number,
) {
  const s = w * longitude - 0.5;
  const t = T.MathUtils.clamp(w * latitude - 0.5, 0, w / 2 - 1);
  const ix = Math.floor(s),
    iy = Math.floor(t);
  const fx = s - ix,
    fy = t - iy;
  const a = 3 * (iy * w + (ix & (w - 1))),
    b = 3 * (iy * w + ((ix + 1) & (w - 1)));
  const next = iy < w / 2 - 1 ? 3 * w : 0;
  const tl = (1 - fy) * (1 - fx),
    tr = (1 - fy) * fx,
    bl = fy * (1 - fx),
    br = fy * fx;
  return radiance(
    tl * p[a] + tr * p[b] + bl * p[a + next] + br * p[b + next],
    tl * p[a + 1] + tr * p[b + 1] + bl * p[a + next + 1] + br * p[b + next + 1],
    tl * p[a + 2] + tr * p[b + 2] + bl * p[a + next + 2] + br * p[b + next + 2],
  );
}

function compactProbe(source: T.DataTexture) {
  const levels = pyramid(source);
  // Three's CubeUV layout. Six 32px faces on two rows, then seven
  // increasingly diffuse 16px banks. Continue directions one texel past
  // each face so bilinear sampling can cross the seam.
  const width = 7 * 3 * 16,
    height = 4 * 32;
  const pixels = new Uint32Array(width * height);
  const dir = new T.Vector3();

  // Side weights of the tents, matched to the eight roughness bands.
  // The last four lobes spread the preceding 16x8 panorama in place of
  // shrinking the panorama below the angular resolution of the lamps.
  const bands = [0.086, 0.105, 0.15, 0.105, 0.235, 0.225, 0.225, 0.205];
  const filtered: Float32Array[] = [];
  for (let i = 0; i < bands.length; i++)
    filtered.push(
      spread(levels[i] ?? filtered[i - 1], 128 >> Math.min(3, i), bands[i]),
    );
  for (const size of [32, 16]) {
    for (let face = 0; face < 6; face++) {
      const left = (face % 3) * size;
      const top = 4 * (32 - size) + (face >= 3 ? size : 0);
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const u = (2 * x + 1 - size) / (size - 2),
            v = (2 * y + 1 - size) / (size - 2);
          switch (face) {
            case 0:
              dir.set(1, v, u);
              break;
            case 1:
              dir.set(-u, 1, -v);
              break;
            case 2:
              dir.set(-u, v, 1);
              break;
            case 3:
              dir.set(-1, v, -u);
              break;
            case 4:
              dir.set(-u, -1, v);
              break;
            case 5:
              dir.set(u, v, -1);
              break;
          }

          const longitude = 0.5 + Math.atan2(dir.z, dir.x) / (2 * Math.PI);
          const latitude =
            0.25 + Math.asin(dir.y / dir.length()) / (2 * Math.PI);
          const index = (top + y) * width + left + x;
          if (size === 32)
            pixels[index] = sample(filtered[0], 128, longitude, latitude);
          else
            for (let i = 1; i < bands.length; i++)
              pixels[index + 48 * (i - 1)] = sample(
                filtered[i],
                128 >> Math.min(3, i),
                longitude,
                latitude,
              );
        }
    }
  }
  const texture = new T.DataTexture(
    pixels,
    width,
    height,
    T.RGBFormat,
    T.UnsignedInt5999Type,
  );
  texture.mapping = T.CubeUVReflectionMapping;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.colorSpace = T.LinearSRGBColorSpace;
  texture.needsUpdate = true;
  return { texture, dispose: () => texture.dispose() };
}

export function stationLight(renderer: T.WebGLRenderer, source: T.DataTexture) {
  let gen: T.PMREMGenerator | undefined;
  try {
    if (!renderer.extensions.has("EXT_color_buffer_float"))
      return compactProbe(source);
    gen = new T.PMREMGenerator(renderer);
    return gen.fromEquirectangular(source);
  } finally {
    source.dispose();
    gen?.dispose();
  }
}
