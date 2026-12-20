import { archiveLayer, galleryVisibility, repeatAround } from "./bays";
import { partitionBy } from "./plaza-batches";
import {
  clerestory,
  windowSky,
  openBay,
  balconyRing,
  windowSector,
} from "./clerestory";
import * as T from "three";
import { bake, rigidTools, group, lit, metal, part, radial } from "./parts";

// Curved enamel panels on a recessed steel frame. Leave the crown and
// foot open for the vertical pipework and the shaft below the archive.
function arch(
  gallery: T.Group,
  steel: T.Material,
  copper: T.Material,
  dark: T.Material,
  light: T.Material,
  enamel: T.Material,
) {
  const { box } = rigidTools();
  const frame = group(gallery, -1.1, 0, 6.4);
  frame.rotation.y = -0.17;
  const step = Math.PI / 12;
  const half = step / 2 - 0.005;
  const plate = new T.Shape();
  plate.absarc(0, 0, 9.93, -half, half, false);
  plate.absarc(0, 0, 8.8, half, -half, true);
  plate.closePath();
  const panel = new T.ExtrudeGeometry(plate, {
    depth: 0.93,
    bevelThickness: 0.038,
    bevelSize: 0.035,
    bevelSegments: 1,
    curveSegments: 3,
  });
  for (const side of [0, Math.PI]) {
    for (let i = -4; i <= 4; i++) {
      const bay = group(frame);
      bay.rotation.z = side + i * step;
      part(bay, panel, enamel, 0, 0, -0.45);
      box(bay, steel, 9.73, 0, -0.61, 1.49, 2.58, 0.41);
      box(bay, copper, 10.16, 0, -0.12, 0.12, 2.7, 0.17);
      box(bay, steel, 10.46, 0, 0, 0.36, 2.75, 0.93);
      box(bay, dark, 9.35, 0, 0.54, 0.31, 1.34, 0.08);
      box(bay, i % 2 ? light : copper, 9.35, 0, 0.6, 0.15, 1.13, 0.06);
      // Segmented ribs meet across a dark gasket. The outer conduit
      // sits behind a row of small retaining tabs.
      for (const y of [-1, 1]) {
        box(bay, steel, 9.331, 1.195 * y, 0.496, 0.975, 0.046, 0.026);
        box(bay, copper, 9.331, 1.161 * y, 0.502, 0.964, 0.016, 0.02);
        box(bay, dark, 9.35, 0.73 * y, 0.493, 0.29, 0.106, 0.048);
        for (let k = 0; k < 4; k++)
          box(
            bay,
            steel,
            9.245 + k * 0.066,
            0.73 * y,
            0.521,
            0.028,
            0.082,
            0.016,
          ).rotation.z = -0.18;
      }
      box(bay, steel, 8.943, 0, 0.504, 0.025, 1.941, 0.021);
      box(bay, copper, 9.815, 0, 0.504, 0.038, 2.26, 0.049);
      for (const y of [-1, 1]) {
        box(bay, steel, 9.1, y, 0.52, 0.057, 0.057, 0.042);
        box(bay, steel, 9.65, y, 0.52, 0.057, 0.057, 0.042);
      }
    }
  }
}

// Keep the two arch ribs, skylight and distant balconies separate.
// The lens often sees a wall through the arch without seeing the arch
// itself. Put the polar seam behind the usual extraction shot (+Z).
function vaultSector(a: T.Vector3, b: T.Vector3, c: T.Vector3) {
  const x = (a.x + b.x + c.x) / 3;
  const y = (a.y + b.y + c.y) / 3;
  const z = (a.z + b.z + c.z) / 3;
  const wall = x * x + z * z > 23 * 23;
  if (!wall && y < 11) return Math.floor((x + 24) * 3) * 2 + Number(y >= 0);
  const sector = Math.floor(40 * (1 + Math.atan2(x, -z) / Math.PI));
  if (!wall) return 300 + sector;
  return 400 + 10 * sector + Math.floor((y + 20) / 4.6);
}

export function* vault(
  scene: T.Scene,
  wake: () => void,
  onEntry?: (load: () => void) => void,
) {
  const { box, ring } = rigidTools();
  const gallery = group(scene);
  gallery.name = "Archive shell";
  const steel = metal(0x242932, 0.7, 0.39),
    sill = metal(0x605755, 0.57, 0.35),
    copper = metal(0xbc743d, 0.7, 0.34),
    dark = metal(0x0e131e, 0.36, 0.55),
    warm = lit(0xffac46),
    light = lit(0xffffe2);
  const enamel = metal(0xeadbc8, 0.22, 0.36);
  // Contact in the recess behind each balcony, with a cool grazing
  // light from the skylight. The steel is already baked in room space.
  steel.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 galleryPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ngalleryPoint=position;",
      );
    shader.fragmentShader =
      "varying vec3 galleryPoint;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      float r=length(galleryPoint.xz);
      float recess=smoothstep(24.,27.8,r);
      float lintel=abs(mod(galleryPoint.y-1.26,4.6)-2.3);
      float shadow=mix(.22,.82,smoothstep(.14,1.75,lintel));
      outgoingLight*=mix(1.,shadow,recess);
      outgoingLight+=vec3(.046,.068,.097)*smoothstep(3.,13.,galleryPoint.y);
      #include <opaque_fragment>
    `,
      );
  };
  arch(gallery, steel, copper, dark, light, enamel);
  yield;
  // Skylight above the galleries. Keep the panes bright through distant fog.
  const glass = lit(0xd9ecff);
  glass.fog = false;
  const roof = group(gallery, 0, 12.8, 0);
  part(roof, new T.RingGeometry(6, 21, 96), glass, 0, 0, 0).rotation.x =
    Math.PI / 2;
  radial(roof, 72, (g, i) => {
    box(g, steel, 0, -0.14, 13.5, i % 6 ? 0.09 : 0.42, 0.29, 15);
  });
  for (const radius of [6, 11, 16, 21])
    ring(roof, steel, radius, -0.25, radius === 21 ? 0.44 : 0.11);
  const post = new T.PlaneGeometry(0.043, 0.71);
  const pin = new T.PlaneGeometry(0.069, 0.067);
  function wall(g: T.Group, cut: boolean) {
    // Keep the wall continuous above the opening. Reuse the gallery
    // materials for these three shorter sections in the static batch.
    const bottom = cut ? -2 : -18;
    box(g, steel, 0, (18 + bottom) / 2, 28, 7.42, 18 - bottom, 0.65);
    box(
      g,
      cut ? steel : sill,
      3.4,
      (18 + bottom) / 2,
      26.52,
      0.51,
      16 - bottom,
      1.26,
    );
    box(g, copper, 3.2, (18 + bottom) / 2, 25.87, 0.06, 16 - bottom, 0.05);
    for (let deck = cut ? 0 : -3; deck <= 2; deck++) {
      const y = deck * 4.6;
      box(g, dark, 0, y, 27.53, 6.4, 3.32, 0.32);
      box(g, steel, 0, y - 1.24, 26.4, 7.08, 0.22, 2.33);
      box(g, cut ? light : warm, 0, y - 1.24, 25.19, 1.42, 0.034, 0.05);
      box(g, copper, 0, y - 0.51, 25.35, 6.7, 0.058, 0.05);
      for (let j = 0; j < 8; j++) {
        const x = (j - 3.5) * 0.84;
        // Thin posts face inwards. Their backs never face the visitor.
        part(g, post, steel, x, y - 0.84, 25.32).rotation.y = Math.PI;
      }
    }
  }
  const stack = new T.Group();
  wall(stack, false);
  const walls = repeatAround(scene, 24, stack, [0], windowSector);
  archiveLayer(walls, "wall");
  const clip = galleryVisibility(walls);
  yield;
  // Window lights are baked into the bookcase atlas. Keep only the
  // pin lights on the balcony rail in front of those panes.
  radial(gallery, 24, (g, bay) => {
    if (windowSector(bay)) wall(g, true);
    for (let deck = -3; deck <= 2; deck++) {
      if (openBay(bay, deck * 4.6)) continue;
      for (let j = 0; j < 8; j++) {
        if ((bay * 91 + deck * 43 + j * 19) % 3) continue;
        part(
          g,
          pin,
          light,
          (j - 3.5) * 0.84,
          deck * 4.6 - 0.49,
          25.25,
        ).rotation.y = Math.PI;
      }
    }
  });
  yield;
  for (let i = -3; i <= 2; i++) {
    const rail = i < 0 ? balconyRing : ring;
    rail(gallery, steel, 25.31, i * 4.6 - 1.64, 0.34);
    rail(gallery, copper, 25.04, i * 4.6 - 1.57, 0.09);
  }
  clerestory(
    gallery,
    steel,
    copper,
    light,
    enamel,
    windowSky(wake, undefined, onEntry),
  );
  yield;
  bake(gallery, "compact");
  archiveLayer(gallery.children, "wall");
  yield;
  // Stage the largest sort separately. Reserve extra draw calls for
  // large gaps between the visible parts of the gallery.
  const ranges: ((view: T.Frustum) => void)[] = [];
  for (const mesh of gallery.children) {
    if (
      !(mesh instanceof T.Mesh) ||
      mesh.material.transparent ||
      (mesh.geometry.index?.count ?? 0) < 1800 * 3
    )
      continue;
    const update = partitionBy(mesh.geometry, vaultSector, {
      gapTriangles: 4096,
    });
    if (update) {
      mesh.material = [mesh.material];
      ranges.push(update);
    }
    if (mesh.geometry.index.count > 10000 * 3) yield;
  }
  // Transparency is depth tested against the mechanism. Noise-free falloff
  // avoids texture downloads and full-screen blur on mobile.
  const rays = group(scene);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader:
      "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec2 v; void main(){
      float x=abs(v.x-.5)*2.;
      float a=pow(1.-smoothstep(.0,1.,x),1.6)*smoothstep(.05,.92,v.y);
      gl_FragColor=vec4(.76,.86,1.,.27*a);
    }`,
  });
  for (const [x, z, w] of [
    [-6, -4, 7.5],
    [-6.3, -4, 0.9],
    [-7.8, -4, 1.5],
    [11, -9, 8],
    [10, -9, 1.4],
    [13, -9, 2.5],
    [20, -4, 5.7],
    [21.8, -4, 0.84],
  ]) {
    const ray = part(rays, new T.PlaneGeometry(w, 24), material, x, 3, z);
    ray.rotation.z = -0.34;
  }
  bake(rays, "compact");
  return (view: T.Frustum) => {
    clip(view);
    for (const update of ranges) update(view);
  };
}
