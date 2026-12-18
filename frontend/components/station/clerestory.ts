import * as T from "three";
import { box, group, part } from "./parts";

// The same sector boundaries trim the gallery walls, shelves and rails.
const first = 6,
  count = 3;
export const windowSector = (sector: number) =>
  sector >= first && sector < first + count;
export const openBay = (sector: number, height: number) =>
  windowSector(sector) && height < 0;

// The sun and self-shadowing in the volume are integrated offline.
// Only a cylindrical colour map is sampled in WebGL. A small twilight
// gradient stays in place if the local panorama is unavailable.
export function windowSky(
  wake: () => void,
  loader: Pick<T.TextureLoader, "load"> = new T.TextureLoader(),
  onEntry: (load: () => void) => void = (load) => load(),
) {
  const air = new T.DataTexture(
    new Uint8Array([
      28, 34, 44, 255, 70, 91, 129, 255, 116, 131, 169, 255, 170, 165, 178, 255,
      248, 206, 174, 255, 137, 168, 195, 255,
    ]),
    1,
    6,
  );
  air.colorSpace = T.SRGBColorSpace;
  air.magFilter = T.LinearFilter;
  air.needsUpdate = true;
  const sky = new T.MeshBasicMaterial({
    map: air,
    fog: false,
    toneMapped: false,
    side: T.BackSide,
  });
  let disposed = false;
  sky.addEventListener("dispose", () => {
    disposed = true;
  });
  // A detached hall may be discarded before F. Keep its gradient
  // local and wait for an actual visit to fetch the panorama.
  onEntry(() =>
    loader.load("/station/cloud-deck.webp", (texture) => {
      if (disposed) {
        texture.dispose();
        return;
      }
      texture.colorSpace = T.SRGBColorSpace;
      sky.map = texture;
      air.dispose();
      wake();
    }),
  );
  return sky;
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
  sky: T.MeshBasicMaterial,
) {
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
