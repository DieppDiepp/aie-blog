import * as T from "three";

// A single panoramic light probe for the rotating archive. The glass roof,
// rows of tungsten lamps and tall side windows produce long highlights in
// the brass and enamel without another render of the scene or a download.
// Linear radiance, packed as half floats for filtered WebGL2 sampling.
export function foundryProbe() {
  const w = 512,
    h = 256,
    data = new Uint16Array(w * h * 4);
  const half = T.DataUtils.toHalfFloat;
  const opaque = half(1);
  // Only the zone and the active light banks vary between scanlines.
  // Reuse fully packed rows locally, so each texture can be disposed independently.
  const rows = new Map<string, number>();
  const stride = w * 4;
  for (let y = 0; y < h; y++) {
    const elevation = (y + 0.5) / h - 0.5;
    const roof = elevation > 0.21 && elevation < 0.42;
    const balcony = Math.abs(elevation) < 0.29 && y % 19 < 2;
    const strip = y === 115 || y === 116 || y === 151;
    const ambient = roof ? 0.2 : elevation > 0 ? 0.056 : 0.022;
    const skylight = roof && y % 15 > 1;
    const windows = y > 93 && y < 181;
    const rim = y > 87 && y < 180;
    const columns = Math.abs(elevation) < 0.26;
    const lamps = y > 60 && y < 162;
    const key = [
      ambient,
      skylight,
      windows,
      rim,
      balcony,
      strip,
      columns,
      lamps,
    ].join(",");
    let i = y * stride;
    const previous = rows.get(key);
    if (previous !== undefined) {
      data.copyWithin(i, previous, previous + stride);
      continue;
    }
    rows.set(key, i);
    // Adjacent texels in a band usually see the same lamps and windows.
    // Convert a new colour to half-float only at their boundaries.
    let lastCool = -1,
      lastWarm = -1,
      r = 0,
      g = 0,
      b = 0;
    for (let x = 0; x < w; x++) {
      const sector = x % 64;
      const panes = skylight && sector % 16 > 1;
      const window =
        ((x > 277 && x < 311) || (x > 67 && x < 89)) && windows && x % 14 > 1;
      const cool =
        (panes ? (x < 247 ? 1.25 : 2.6) : 0) +
        (window ? 2.65 : 0) +
        (x === 303 && rim ? 19 : 0);
      const warm =
        (balcony && sector < 46 ? 1.1 : 0) +
        (strip && sector < 37 ? 5.6 : 0) +
        (columns && (sector === 8 || sector === 9) ? 4.8 : 0) +
        (((x > 414 && x < 434) || (x > 166 && x < 175)) && lamps ? 2.9 : 0);
      if (cool !== lastCool || warm !== lastWarm) {
        lastCool = cool;
        lastWarm = warm;
        r = half(ambient + cool * 0.76 + warm);
        g = half(ambient + cool * 0.89 + warm * 0.48);
        b = half(ambient * 1.22 + cool + warm * 0.155);
      }
      data[i++] = r;
      data[i++] = g;
      data[i++] = b;
      data[i++] = opaque;
    }
  }
  const hdr = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType);
  hdr.mapping = T.EquirectangularReflectionMapping;
  hdr.minFilter = hdr.magFilter = T.LinearFilter;
  hdr.needsUpdate = true;
  return hdr;
}
