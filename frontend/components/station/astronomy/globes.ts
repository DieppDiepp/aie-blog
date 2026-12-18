import * as T from "three";
import { assembly } from "../assembly";

import {
  width,
  height,
  paintPlanet,
  planetBands,
  globeCount,
  paint,
  clamp,
} from "./planet-paint";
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
let unfinished:
  | { index: number; work: ReturnType<typeof assembly<Uint8Array>> }
  | undefined;
export function globesReady() {
  return pixels.length === globeCount && Array.from(pixels).every(Boolean);
}
export function acceptGlobes(maps: Uint8Array[]) {
  if (
    maps.length !== globeCount ||
    !Array.from(maps).every(
      (a) => a instanceof Uint8Array && a.length === width * height * 4,
    )
  )
    return;
  unfinished = undefined;
  maps.forEach((data, i) => {
    pixels[i] ??= data;
  });
}
function surfacePixels(index: number) {
  if (unfinished?.index === index) {
    pixels[index] = unfinished.work.finish();
    unfinished = undefined;
  }
  return (pixels[index] ??= paintPlanet(index));
}
// A worker normally supplies all seven maps. With no worker, let the
// entrance and idle jobs share the same incremental surface painter.
export function prepareGlobes(until: number) {
  for (let i = 0; i < globeCount; i++) {
    if (pixels[i]) continue;
    unfinished ??= { index: i, work: assembly(planetBands(i)) };
    while (!unfinished.work.advance()) {
      if (performance.now() >= until) return false;
    }
    surfacePixels(i);
    if (performance.now() >= until) return false;
  }
  return true;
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
