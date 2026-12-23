import * as T from "three";
import { entranceYaw } from "./atlas";
import { outerDrain } from "./court-paint";
import { stageLights } from "./rail-contact";
import { lookoutLights } from "./lookout-border";
import { piano } from "./piano-place";
import { lightTrack, traceCourse } from "./stage-inlay";
import { table } from "./chess-place";
import { bridges } from "./archipelago";
import { clearings, tarn } from "./terrain";
import { deckRadius, islandRadius, lampRadius } from "./deck-bounds";
import { zones } from "./zones";
import { surface } from "./plaza-deck";

// The plaza shares one outdoor reflection probe. At 64px per cube face,
// the broad shapes and changes of radiance matter more than fine geometry.
// A warm deck below, cool sky and cloud line above, then the four gardens
// and their strips of window light around the horizon. Values are linear.
export function plazaProbe() {
  const w = 256,
    h = 128;
  const data = new Uint16Array(w * h * 4);
  const half = T.DataUtils.toHalfFloat;
  const sun = new T.Vector3(-16, 24, -9).normalize();
  const opaque = half(1);
  const bearing = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    const az = ((x + 0.5) / w - 0.5) * 2 * Math.PI;
    bearing[x] = sun.x * Math.cos(az) + sun.z * Math.sin(az);
  }
  let i = 0;
  for (let y = 0; y < h; y++) {
    const theta = ((y + 0.5) / h - 0.5) * Math.PI;
    const up = Math.sin(theta),
      side = Math.cos(theta);
    const clouds = Math.max(0, 1 - Math.abs(up - 0.13) * 4.4);
    for (let x = 0; x < w; x++) {
      const ray = Math.max(0, side * bearing[x] + sun.y * up);
      // Narrow highlight and diffuse halo share powers of the same cosine.
      const r2 = ray * ray,
        r4 = r2 * r2,
        r8 = r4 * r4,
        r16 = r8 * r8,
        r32 = r16 * r16,
        r64 = r32 * r32,
        r128 = r64 * r64,
        r256 = r128 * r128;
      const glint = r256 * r64 * 59 + r8 * r4 * 1.8;
      const arc = x % 64;
      const wall = arc >= 17 && arc < 47 && up > -0.17 && up < 0.32;
      const trim = wall && (y === 64 || arc === 18 || arc === 45);
      const pane = wall && y > 65 && y < 74 && arc % 6 !== 2;
      const sky = wall ? 0.055 : up > 0 ? 0.66 + 1.7 * clouds : 0;
      const deck = up <= 0 && !wall ? 0.45 : 0;
      const warm = glint + deck + (trim ? 6.5 : 0);
      const blue = sky + (pane ? 0.84 : 0);
      data[i++] = half(0.05 + warm + blue * (0.47 + 0.43 * clouds));
      data[i++] = half(0.045 + 0.75 * warm + blue * (0.73 + 0.19 * clouds));
      data[i++] = half(0.06 + 0.45 * warm + blue);
      data[i++] = opaque;
    }
  }
  const texture = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType);
  texture.mapping = T.EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// One small light map in the deck's existing UV space. Walkway lighting
// does not introduce point lights or duplicate the ground geometry.
export function nightDeck() {
  const map = surface(512, (c) => {
    c.translate(256, 256);
    c.scale(256 / deckRadius, 256 / deckRadius);
    c.fillStyle = "#000";
    c.fillRect(-deckRadius, -deckRadius, 2 * deckRadius, 2 * deckRadius);
    c.globalCompositeOperation = "lighter";
    function pool(x: number, z: number, rx: number, rz: number, color: string) {
      c.save();
      c.translate(x, z);
      c.scale(rx, rz);
      const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      gradient.addColorStop(0, color + "d6");
      gradient.addColorStop(0.3, color + "97");
      gradient.addColorStop(0.68, color + "41");
      gradient.addColorStop(1, color + "00");
      c.fillStyle = gradient;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    function arc(r: number, width: number, color: string) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      traceCourse(c, r);
      c.stroke();
    }
    for (let i = 0; i < 24; i++) {
      c.save();
      c.rotate((-i * Math.PI) / 12);
      pool(2.82, lampRadius, 3.15, 4.5, "#ffac50");
      pool(2.82, lampRadius - 0.26, 0.44, 2.25, "#ffd57c");
      c.restore();
    }
    for (const zone of zones) {
      c.save();
      c.translate(zone.x, zone.z);
      const warm = zone.id !== "sky" && zone.id !== "lab";
      const color = warm ? "#ff943b" : "#53dcff";
      c.rotate(-entranceYaw(zone));
      const r = zone.radius;
      for (let j = 0; j < 18; j++) {
        const t = (j * Math.PI) / 9;
        pool(
          Math.sin(t) * (r - 0.18),
          Math.cos(t) * (r - 0.18),
          2.3,
          2.3,
          warm ? "#693611" : "#125568",
        );
      }
      if (zone.id !== "core") {
        const rim = {
          desk: "#ee8284",
          lab: "#38ceac",
          sky: "#60aeff",
          plaza: "#eca34c",
        }[zone.id];
        const bridge = bridges.find(({ site }) => site.id === zone.id)!;
        for (const spot of clearings(bridge)) {
          const dx = spot.x - zone.x,
            dz = spot.z - zone.z;
          const u = dz * bridge.x - dx * bridge.z;
          const v = -dx * bridge.x - dz * bridge.z;
          pool(u, v, spot.radius + 1.5, spot.radius + 1.5, rim);
        }
        const spring = tarn(bridge);
        pool(spring.x, spring.z, spring.rx * 1.2, spring.rz * 1.2, "#157989");
        for (const side of [-1, 1])
          pool(2.64 * side, islandRadius - 1, 1.65, 2.35, rim);
        pool(0, r, 1.75, 4.8, color);
        pool(0, r, 0.82, 3.1, warm ? "#ffdb93" : "#83e6fc");
      } else {
        for (let i = 0; i < 12; i++) {
          c.rotate(Math.PI / 6);
          pool(0, r, 0.39, 2.54, "#ff9c32");
        }
      }
      arc(r, 0.18, color);
      c.restore();
    }
    for (const { x, z } of [...stageLights, ...lookoutLights]) {
      pool(x, z, 2.55, 2.55, "#a54b17");
      pool(x, z, 1.25, 1.25, "#ffe7af");
    }
    // Piano marquetry and the two colours of the board's corner gems.
    // Local +Z on the board points east after the quarter turn.
    c.save();
    c.translate(piano.x, piano.z);
    arc(1.73, 0.48, "#6a300e");
    arc(1.76, 0.16, "#ffbd68");
    c.restore();
    for (const x of [-1.54, 1.54])
      for (const z of [-1.54, 1.54])
        pool(table.x + x, table.z + z, 1.45, 1.45, x < 0 ? "#267477" : "#aa5b20");
    // This sheet carries only indirect light from the two channels.
    // The grilles and step lights resolve at the actual lens footprint.
    for (const r of [outerDrain, lightTrack]) {
      const halo = c.createRadialGradient(0, 0, r - 1, 0, 0, r + 1);
      halo.addColorStop(0, "#000000");
      halo.addColorStop(0.5, "#804418");
      halo.addColorStop(1, "#000000");
      c.strokeStyle = halo;
      c.lineWidth = 2;
      c.beginPath();
      traceCourse(c, r);
      c.stroke();
    }
  });
  // Smooth pools do not need four anisotropic samples at grazing angles.
  map.anisotropy = 1;
  return map;
}

// Keep references to the existing materials, including the leaf cutouts,
// so a change of light never needs another pass or a scene traversal.
export function plazaLighting(s: {
  scene: T.Scene;
  sun: T.DirectionalLight;
  fill: T.DirectionalLight;
  source: T.PointLight;
  ambient: T.HemisphereLight;
  floor: T.MeshStandardMaterial;
  lamp: T.MeshStandardMaterial;
  foliage: T.MeshBasicMaterial[];
  glass: T.MeshStandardMaterial;
  inlay: T.MeshBasicMaterial;
  sky: (d: number, n: number) => void;
  lanterns: (d: number, n: number) => void;
  water: (d: number, n: number) => void;
  traveller: (d: number, n: number) => void;
}) {
  const { sun, fill, ambient, source, scene } = s;
  const fog = scene.fog as T.FogExp2;
  const palettes: Array<(day: number, dusk: number, night: number) => void> =
    [];
  function tint(target: T.Color, sunset: number, stars: number) {
    const a = target.clone(),
      b = new T.Color(sunset),
      c = new T.Color(stars);
    palettes.push((day, dusk, night) => {
      target.setRGB(
        a.r * day + b.r * dusk + c.r * night,
        a.g * day + b.g * dusk + c.g * night,
        a.b * day + b.b * dusk + c.b * night,
      );
    });
  }
  tint(fog.color, 0xfab899, 0x283569);
  tint(sun.color, 0xffa654, 0x94cfff);
  tint(fill.color, 0xffc4b2, 0xa4cfff);
  tint(ambient.color, 0xffd8d2, 0xa2adff);
  tint(ambient.groundColor, 0xa05855, 0x5f5c96);
  tint(s.inlay.color, 0xffcca6, 0xcba582);
  tint(s.floor.color, 0xffddc8, 0x879fce);
  tint(s.glass.emissive, 0x6f391d, 0x124573);
  tint(s.lamp.emissive, 0xffa445, 0xffbf72);
  for (const leaf of s.foliage) tint(leaf.color, 0xffb479, 0x637bb0);
  s.floor.emissiveMap = nightDeck();
  s.floor.emissive.setRGB(1, 1, 1);
  return (d: number, n: number) => {
    const day = 1 - d - n;
    for (const apply of palettes) apply(day, d, n);
    // A warm key and cooler bounce separate the sunlit rim from the
    // shaded hull without another light, shadow map or screen pass.
    sun.intensity = day * 2.08 + d * 2.34 + n * 0.85;
    fill.intensity = day * 0.34 + d * 0.37 + n * 0.61;
    ambient.intensity = day * 0.65 + d * 0.67 + n * 0.5;
    source.intensity = day * 18 + d * 24 + n * 32;
    scene.environmentIntensity = day * 0.52 + d * 0.27 + n * 0.085;
    // Keep the opposite shore legible at the 64–90 m crossing distance.
    fog.density = day * 0.00645 + d * 0.00715 + n * 0.0082;
    s.floor.emissiveIntensity = d * 0.26 + n * 0.81;
    s.lamp.emissiveIntensity = d * 1.6 + n * 2.15;
    s.sky(d, n);
    s.lanterns(d, n);
    s.water(d, n);
    s.traveller(d, n);
  };
}
