import * as T from "three";

const width = 256;
const height = 128;
const tau = Math.PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => v * v * (3 - 2 * v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Repeat the lattice at the meridian, even where the wind distorts the UVs.
const lattice = Float32Array.from({ length: 256 * 256 }, random(421));
function noise(u: number, v: number, cells: number) {
  const x = u * cells,
    y = v * cells * 0.5;
  const i = Math.floor(x),
    j = Math.floor(y);
  const a = i & (cells - 1),
    b = (i + 1) & (cells - 1);
  const c = (j & 255) << 8,
    d = ((j + 1) & 255) << 8;
  const dx = smooth(x - i);
  return mix(
    mix(lattice[c + a], lattice[c + b], dx),
    mix(lattice[d + a], lattice[d + b], dx),
    smooth(y - j),
  );
}

function terrain(u: number, v: number) {
  return (
    0.5 * noise(u, v, 8) +
    0.26 * noise(u, v, 16) +
    0.14 * noise(u, v, 32) +
    0.07 * noise(u, v, 64) +
    0.03 * noise(u, v, 128)
  );
}

// Palette stops from deep shadow to ice, cloud or fire.
const palettes = [
  [
    0x051937, 0x103b76, 0x17679c, 0x48c2c2, 0xd8c488, 0x799654, 0x356652,
    0xce9b55, 0xfff5db,
  ],
  [0x463946, 0x897474, 0xbda898, 0xe6d6c2, 0xfff3d5],
  [0x61281c, 0x9f4726, 0xda7f40, 0xf0b366, 0xffe8b7, 0xffffff],
  [0x051f3a, 0x005174, 0x008097, 0x32cfc0, 0xd0ffff],
  [0x491f2c, 0x803126, 0xc64920, 0xf68a48, 0xffdc9d],
  [0x281846, 0x473986, 0x9472ce, 0xdacbff, 0xfdf5ff],
  [0xa42400, 0xe64a00, 0xff8206, 0xffbe16, 0xffe064, 0xfffbc5],
];
function paint(
  bytes: Uint8Array,
  offset: number,
  palette: number[],
  value: number,
  frost: number,
) {
  const p = clamp(value) * (palette.length - 1);
  const i = Math.min(Math.floor(p), palette.length - 2);
  for (let k = 0; k < 3; k++) {
    const shift = 16 - k * 8;
    const base = mix(
      (palette[i] >> shift) & 255,
      (palette[i + 1] >> shift) & 255,
      p - i,
    );
    bytes[offset + k] = mix(base, 255, frost);
  }
  bytes[offset + 3] = 255;
}

function craters(data: Uint8Array) {
  const next = random(641);
  for (let i = 0; i < 115; i++) {
    const x = next() * width,
      y = (0.08 + 0.84 * next()) * height;
    const r = 1.5 + next() ** 3 * 8;
    const stretch = Math.sin((y / height) * Math.PI);
    for (let j = Math.ceil(y - r); j <= y + r; j++) {
      for (let k = Math.ceil(x - r / stretch); k <= x + r / stretch; k++) {
        const dx = ((k - x) * stretch) / r,
          dy = (j - y) / r;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= 1) continue;
        const shade =
          d < 0.72 ? 0.77 + 0.18 * (dx - dy) : 1.02 + 0.2 * (dy - dx);
        const pixel = 4 * (j * width + (k & (width - 1)));
        for (let c = 0; c < 3; c++)
          data[pixel + c] = Math.min(255, data[pixel + c] * shade);
      }
    }
  }
}

function texture(data: Uint8Array, w: number, h: number) {
  const map = new T.DataTexture(data, w, h);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// Retain at most seven uncompressed 256×128 maps (896 KiB). Each scene
// still owns its own textures and releases the GPU copies on exit.
const pixels: Uint8Array[] = [];
function surfacePixels(index: number) {
  if (pixels[index]) return pixels[index];
  const data = new Uint8Array(width * height * 4);
  const palette = palettes[index];
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const lat = Math.abs(2 * v - 1);
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const n =
        index === 0
          ? terrain(u * 2, v * 2) + 0.085 * (noise(u, v, 128) - 0.5)
          : terrain(u, v + index * 5);
      const wind = 0.12 * (n - 0.5);
      let value = (n - 0.5) * 1.78 + 0.54;
      let frost = 0;
      if (index === 0) {
        // A narrow strip of pale sand separates water from the highlands.
        value =
          n < 0.51
            ? 0.36 - clamp((0.51 - n) * 3) * 0.35
            : 0.51 + clamp((n - 0.51) * 3) * 0.49;
        const cloud = terrain(
          u * 2 + 0.09 * Math.sin(14 * v) + wind,
          v * 4 + 12,
        );
        frost = Math.max(
          clamp((lat + wind * 3 - 0.79) * 7),
          clamp((cloud - 0.525) * 4.2) * 0.86,
        );
      } else if (index === 2) {
        const dx = (u - 0.29) * 1.6,
          dy = v - 0.405;
        const eye = Math.sqrt(dx * dx + dy * dy * 3);
        const band = v + 0.55 * wind + 0.08 * clamp(1 - eye * 7);
        value =
          0.52 +
          0.21 * Math.sin(tau * band * 6) +
          0.12 * Math.cos(tau * band * 18) +
          0.08 * Math.sin(tau * band * 40) +
          wind * 3;
        if (eye < 0.081) value = eye < 0.063 ? 0.16 + eye * 3 : 0.78;
      } else if (index === 3) {
        value += 0.15 * Math.sin(tau * (v + wind) * 12);
        frost = clamp((lat + wind - 0.67) * 3);
      } else if (index === 4) {
        value += 0.14 * Math.sin(tau * (wind + v) * 4);
        frost = clamp((lat + wind - 0.9) * 9);
      } else if (index === 5) {
        frost = clamp(1 - Math.abs(n - 0.46) * 48) * 0.72;
      } else if (index === 6) {
        const fire = noise(u + wind, v, 64) * 0.6 + noise(u, v, 128) * 0.4;
        value = 0.61 + wind * 8 + (fire - 0.5) * 0.78;
      }
      paint(data, 4 * (y * width + x), palette, value, frost);
    }
  }
  if (index === 1) craters(data);
  return (pixels[index] = data);
}
export function prepareGlobes() {
  if (typeof requestIdleCallback !== "function") return;
  let index = 0,
    id = 0;
  function one() {
    while (index < 7 && pixels[index]) index++;
    if (index === 7) return;
    surfacePixels(index++);
    if (index < 7) id = requestIdleCallback(one);
  }
  id = requestIdleCallback(one);
  return () => cancelIdleCallback(id);
}
function surface(index: number) {
  const map = texture(surfacePixels(index), width, height);
  map.wrapS = T.RepeatWrapping;
  return map;
}

function dustBelt() {
  // Radial UVs let a single transparent disc carry all the bands and gaps.
  const ring = new T.RingGeometry(1.11, 1.65, 96);
  const p = ring.attributes.position;
  for (let i = 0; i < p.count; i++)
    ring.attributes.uv.setXY(
      i,
      (Math.hypot(p.getX(i), p.getY(i)) - 1.11) / 0.54,
      0.5,
    );
  const bytes = new Uint8Array(128 * 4);
  for (let i = 0; i < 128; i++) {
    paint(
      bytes,
      i * 4,
      [0xb17a42, 0xffdfa0, 0xfff9ce],
      0.55 + 0.25 * Math.sin(i * 1.8) + 0.18 * Math.sin(i * 0.21),
      0,
    );
    bytes[i * 4 + 3] =
      i < 20
        ? i * 5
        : i < 70
          ? 222
          : i < 79
            ? 0
            : i < 112
              ? 172
              : i < 122
                ? 0
                : 210;
  }
  const belt = new T.Mesh(
    ring,
    new T.MeshBasicMaterial({
      map: texture(bytes, 128, 1),
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
    }),
  );
  belt.rotation.set(0.69, 0, 0.31, "ZXY");
  return belt;
}

function rim(hex: number) {
  return new T.Mesh(
    new T.SphereGeometry(1.004, 32, 20),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { tint: { value: new T.Color(hex) } },
      vertexShader: `
      varying float edge;
      void main(){
        vec4 at = modelViewMatrix * vec4(position,1.);
        vec3 eye = isOrthographic ? vec3(0.,0.,1.) : normalize(-at.xyz);
        edge = pow(1.-clamp(dot(normalize(normalMatrix*normal),eye),0.,1.),3.);
        gl_Position = projectionMatrix * at;
      }`,
      fragmentShader: `
      uniform vec3 tint;
      varying float edge;
      void main(){
        gl_FragColor=vec4(tint,0.85*edge);
        #include <colorspace_fragment>
      }`,
    }),
  );
}

export function createGlobe(index: number): T.Group {
  const i = ((index % 6) + 6) % 6;
  const globe = new T.Group();
  globe.add(
    new T.Mesh(
      new T.SphereGeometry(1, 40, 24),
      new T.MeshStandardMaterial({
        map: surface(i),
        roughness: i === 0 || i === 3 ? 0.43 : 0.82,
        metalness: 0.02,
      }),
    ),
  );
  globe.add(
    rim([0x6fd9ff, 0xffefcd, 0xffbc6b, 0x4fffea, 0xff804a, 0xcbbaff][i]),
  );
  if (i === 2) globe.add(dustBelt());
  return globe;
}

export function createSun(): T.Group {
  const sun = new T.Group();
  sun.add(
    new T.Mesh(
      new T.SphereGeometry(1, 40, 24),
      new T.MeshBasicMaterial({ map: surface(6), toneMapped: false }),
    ),
    rim(0xffdb55),
  );
  const pixels = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < 128 * 128; i++) {
    const r = Math.hypot((i % 128) - 63.5, Math.floor(i / 128) - 63.5) / 64;
    const intensity = clamp((1 - r) * 1.85);
    pixels.set([255, 148, 36, Math.round(185 * intensity ** 4)], 4 * i);
  }
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      map: texture(pixels, 128, 128),
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  glow.raycast = () => {};
  glow.scale.setScalar(4.5);
  sun.add(glow);
  return sun;
}
