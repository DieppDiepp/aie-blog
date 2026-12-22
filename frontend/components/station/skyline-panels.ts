import * as T from "three";

// The hull has byte UVs, with the finish code embedded in V. Districts
// also need fractional panel numbers on curved ribs and planted mounds.
// Use the upper U range to distinguish them in the same shader.
const start = 256;
const scale = 480;
const span = 4096;

export function skylineUV(coords: number[]) {
  const packed = new Uint16Array(coords.length);
  for (let i = 0; i < coords.length; i += 2) {
    const u = start + Math.round(scale * coords[i]);
    const v = coords[i + 1];
    const kind = Math.floor(0.5 * v + 0.1);
    const across = Math.round((v - 2 * kind) * (span - 1));
    if (
      !(
        u >= start &&
        u <= 65535 &&
        kind >= 0 &&
        kind < 16 &&
        across >= 0 &&
        across < span
      )
    )
      throw new RangeError("Invalid skyline panel");
    packed[i] = u;
    packed[i + 1] = kind * span + across;
  }
  return new T.BufferAttribute(packed, 2);
}

export const panelCoordinates = /* glsl */ `
  vec2 panelCoordinates(vec2 value) {
    if(value.x<${start}.)return vec2(value.x/6.,value.y);
    float kind=floor(value.y/${span}.);
    return vec2((value.x-${start}.)/${scale * 6}.,
                2.*kind+(value.y-kind*${span}.)/${span - 1}.);
  }
`;
