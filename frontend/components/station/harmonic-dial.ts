import * as T from "three";

// A circle of fifths, set into both faces of the tilted lid. The outer
// brass scale is static. Only the twelve stones change with the notes.
export function harmonicDial() {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const gold = new T.Color(0xdca762),
    fine = new T.Color(0x9a6c45),
    ivory = new T.Color(0xffe7a5);
  const dark = new T.Color(0x287883),
    echo = new T.Color(0x679bfa),
    lit = new T.Color(0x9efaff);
  const tau = 2 * Math.PI;
  let inset = 0;
  function quad(
    side: number,
    c: T.Color,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    cx: number,
    cz: number,
    dx: number,
    dz: number,
  ) {
    const vertex = positions.length / 3,
      y = (side > 0 ? -0.001 : 0.044) - side * inset;
    positions.push(ax, y, az, bx, y, bz, cx, y, cz, dx, y, dz);
    for (let i = 0; i < 4; i++) colors.push(c.r, c.g, c.b);
    if (side > 0)
      indices.push(
        vertex,
        vertex + 1,
        vertex + 2,
        vertex,
        vertex + 2,
        vertex + 3,
      );
    else
      indices.push(
        vertex,
        vertex + 2,
        vertex + 1,
        vertex,
        vertex + 3,
        vertex + 2,
      );
  }
  function gem(
    side: number,
    a: number,
    r: number,
    h: number,
    w: number,
    c: T.Color,
  ) {
    const x = Math.cos(a),
      z = Math.sin(a);
    quad(
      side,
      c,
      x * (r + h),
      z * (r + h),
      x * r - z * w,
      z * r + x * w,
      x * (r - h),
      z * (r - h),
      x * r + z * w,
      z * r - x * w,
    );
  }
  for (const side of [1, -1]) {
    inset = 0;
    for (const [r, w] of [
      [0.354, 0.006],
      [0.242, 0.0035],
      [0.084, 0.005],
    ]) {
      const count = r > 0.1 ? 48 : 24;
      for (let i = 0; i < count; i++) {
        const a = (i * tau) / count,
          b = ((i + 1) * tau) / count;
        const x = Math.cos(a),
          z = Math.sin(a),
          u = Math.cos(b),
          v = Math.sin(b);
        quad(
          side,
          r === 0.242 ? fine : gold,
          x * r,
          z * r,
          u * r,
          v * r,
          u * (r - w),
          v * (r - w),
          x * (r - w),
          z * (r - w),
        );
      }
    }
    for (let i = 0; i < 48; i++) {
      const a = (i * tau) / 48;
      if (i % 4) gem(side, a, 0.33, i % 2 ? 0.008 : 0.015, 0.003, fine);
      else gem(side, a, 0.292, 0.049, 0.022, gold);
    }
    inset = 0.001;
    // Four long compass points and the short intermediate rays.
    for (let i = 0; i < 8; i++)
      gem(
        side,
        (i * tau) / 8,
        0.114,
        i % 2 ? 0.036 : 0.112,
        i % 2 ? 0.007 : 0.016,
        i % 2 ? fine : ivory,
      );
    gem(side, 0, 0, 0.037, 0.032, ivory);
  }
  inset = 0.0015;
  const first = positions.length / 3;
  for (let i = 0; i < 12; i++)
    for (const side of [1, -1]) {
      gem(side, (i * tau) / 12, 0.292, 0.032, 0.013, dark);
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  const colors16 = new T.Uint16BufferAttribute(colors.length, 3, true);
  for (let i = 0; i < colors.length; i += 3)
    colors16.setXYZ(i / 3, colors[i], colors[i + 1], colors[i + 2]);
  geometry.setAttribute("color", colors16);
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // The dial shares the grand's existing lamp draw. Remember only its
  // contiguous strip of gems in the merged colour attribute.
  let channel: T.BufferAttribute,
    offset = 0,
    previous = 0;
  function bind(out: T.BufferGeometry, sources: T.BufferGeometry[]) {
    const index = sources.indexOf(geometry);
    if (index < 0) return;
    offset = first;
    for (let j = 0; j < index; j++)
      offset += sources[j].attributes.position.count;
    channel = out.attributes.color as T.BufferAttribute;
    channel.setUsage(T.DynamicDrawUsage);
  }
  function play(keys: readonly number[], reduced: boolean, ringing = 0) {
    // Pitch-class masks are in chromatic order. The gem itself sits
    // seven semitones further round the dial at each successive step.
    let held = 0;
    if (!reduced) for (const n of keys) held |= 1 << n % 12;
    const tail = reduced ? 0 : ringing & ~held;
    const state = held | (tail << 12);
    const changed = previous ^ state;
    if (!changed) return;
    previous = state;
    for (let i = 0; i < 12; i++) {
      const bit = 1 << (7 * i) % 12;
      if (!(changed & (bit | (bit << 12)))) continue;
      const tint = held & bit ? lit : tail & bit ? echo : dark;
      for (let j = 0; j < 8; j++)
        channel.setXYZ(offset + 8 * i + j, tint.r, tint.g, tint.b);
    }
    channel.clearUpdateRanges();
    channel.addUpdateRange(offset * 3, 12 * 8 * 3);
    channel.needsUpdate = true;
  }
  return { geometry, bind, play };
}
