import * as T from "three";
import { waveField, type Waves } from "./pool-waves";
import { scatter } from "./plaza-deck";

const tau = 2 * Math.PI;
// One red channel for the soft contact line around each pad. Stamp only
// its bounding box, once. No reflection camera or per-frame texture upload.
function contactMap() {
  const n = 384,
    field = new Uint8Array(n * n);
  const texture = new T.DataTexture(field, n, n, T.RedFormat);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  function stamp(x: number, z: number, r: number) {
    const cx = ((x + 0.018) * n) / 10 + n / 2,
      cy = ((z + 0.012) * n) / 10 + n / 2;
    const radius = (r * n) / 10;
    const reach = radius + 4;
    const core2 = (radius - 1) ** 2,
      outer2 = (radius + 3.5) ** 2;
    for (let i = Math.floor(cx - reach); i <= cx + reach; i++)
      for (let j = Math.floor(cy - reach); j <= cy + reach; j++) {
        const d2 = (i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2;
        if (d2 >= outer2) continue;
        const k = i + j * n;
        if (d2 <= core2) field[k] = 255;
        else {
          const fade =
            1 - T.MathUtils.smoothstep(Math.sqrt(d2), radius - 1, radius + 3.5);
          field[k] = Math.max(field[k], Math.round(255 * fade));
        }
      }
  }
  return { texture, stamp };
}

const gardenVertex = /* glsl */ `
  uniform float phase;
  ${waveField}
  attribute vec3 petal;
  attribute vec3 albedo;
  varying vec3 vWorld;
  varying vec3 blade;
  varying vec3 pigment;
  void main(){
    vWorld=(modelMatrix*vec4(position,1.)).xyz;
    if(petal.z>.5){
      vec2 p=vWorld.xz;
      vWorld.y+=.005*disturbance(p).z;
      vWorld.y+=.004*sin(4.1*p.x+3.7*p.y+phase)+.003*sin(2.7*p.x-5.*p.y-phase*2.);
    }
    blade=vec3(petal.xy*(1./127.),petal.z);
    pigment=1.25*albedo*albedo;
    gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
  }`;
const gardenFragment = /* glsl */ `
  uniform vec2 lighting;
  varying vec3 vWorld;
  varying vec3 blade;
  varying vec3 pigment;
  void main(){
    vec3 c=pigment;
    if(blade.z>.5 && blade.z<1.5){
      // Raised veins fan out from the stem. Soften subpixel ribs.
      vec2 p=blade.xy;
      float r=length(p);
      float a=atan(p.y,p.x+.0001);
      float ridge=abs(sin(7.*a+.56*r+.13*sin(17.*r)));
      float vein=(1.-smoothstep(.02,.14+fwidth(ridge),ridge))*smoothstep(.07,.35,r);
      float near=1.-smoothstep(.035,.15,fwidth(r));
      float rib=sin(85.*r+7.*sin(7.*a));
      float edge=smoothstep(.91,1.,r);
      c*=.79+.19*p.y-.13*p.x+.065*near*rib;
      c+=vec3(.084,.097,.014)*(vein*near+edge);
      c+=vec3(.032,.071,.058)*smoothstep(.4,.92,r)*max(0.,p.y-p.x);
    }else if(blade.z>2.5){
      // The seed head moves with the petals. A ring of pollen follows
      // the taper, filtered at the same projected size as its centre.
      float r=length(blade.xy);
      float fine=1.-smoothstep(.12,.5,fwidth(r));
      float grains=sin(8.*atan(blade.x,blade.y+.0001));
      c*=.85+.16*fine*grains*smoothstep(.24,.48,r);
      c+=vec3(.39,.14,.025)*fine*(1.-smoothstep(.0,.24,abs(r-.72)));
    }else if(blade.z>1.5){
      float across=abs(blade.x),tip=blade.y;
      float fine=1.-smoothstep(.08,.33,fwidth(blade.x));
      float fibres=cos(21.*across+2.8*tip);
      float ridge=1.-smoothstep(.0,.29,across);
      float rim=smoothstep(.74,.98,tip);
      // Warm light through the base, cool folds and fine radial ribs.
      c*=mix(vec3(.58,.31,.28),vec3(.98,.93,.97),smoothstep(.08,.85,tip));
      c*=.91+.1*across+.044*fine*fibres;
      c+=vec3(.17,.093,.035)*ridge*tip+vec3(.06,.078,.096)*rim;
    }
    c*=1.-lighting.x*vec3(.08,.21,.35)-lighting.y*vec3(.67,.55,.35);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// All flower heads, leaves, the bronze rim and the bed share one draw.
export function waterGarden(
  land: T.Group,
  level: number,
  phase: { value: number },
  lighting: { value: T.Vector2 },
  waves: Waves,
) {
  const contact = contactMap();
  const position: number[] = [],
    color: number[] = [],
    detail: number[] = [];
  const indices: number[] = [];
  // Convert each swatch from sRGB once. Encode while writing the vertex
  // to keep signed coordinates and highlights without a second pass.
  const swatches = new Map<number, T.Color>();
  const encode = (v: number) =>
    Math.round(255 * Math.sqrt(Math.min(1, v / 1.25)));
  function vertex(
    x: number,
    y: number,
    z: number,
    hex: number,
    light = 1,
    u = 0,
    v = 0,
    kind = 0,
  ) {
    let tint = swatches.get(hex);
    if (!tint) {
      tint = new T.Color(hex);
      swatches.set(hex, tint);
    }
    color.push(
      encode(tint.r * light),
      encode(tint.g * light),
      encode(tint.b * light),
    );
    position.push(x, level + y, z);
    detail.push(Math.round(127 * u), Math.round(127 * v), kind);
    return position.length / 3 - 1;
  }
  function quad(a: number, b: number, c: number, d: number) {
    indices.push(a, b, c, a, c, d);
  }
  // The liner closes the annulus on both sides. Its bronze rim replaces
  // the old outer flange that was hidden entirely inside the stone curb.
  const profile = [
    [2.973, -0.18, 0x0e2632],
    [2.973, 0.013, 0xffdfa1],
    [3.02, 0.013, 0xb87336],
    [3.09, -0.46, 0x08374c],
    [3.76, -0.46, 0x129ca9],
    [4.54, -0.46, 0x0f5564],
    [4.56, 0.013, 0xb87336],
    [4.61, 0.013, 0xffdfa1],
  ];
  for (let i = 0; i <= 96; i++) {
    const a = (i * tau) / 96;
    const start = position.length / 3;
    for (const [r, y, hex] of profile) {
      const k = vertex(
        r * Math.sin(a),
        y,
        r * Math.cos(a),
        hex,
        y < -0.4 ? 0.86 + 0.14 * Math.cos(13 * a) : 1,
      );
      if (i && k > start)
        quad(k - profile.length - 1, k - profile.length, k, k - 1);
    }
  }
  function pad(
    x: number,
    z: number,
    r: number,
    a: number,
    shade: number,
    blooming: boolean,
  ) {
    contact.stamp(x, z, r);
    const root = vertex(x, 0.013, z, 0x245932, blooming ? 0.28 : 1, 0, 0, 1);
    for (let j = 0; j <= 16; j++) {
      const b = a + (j * (tau - 0.33)) / 16;
      const w = 1 + 0.047 * Math.cos(b * 3 + a) + 0.027 * Math.sin(7 * b);
      const dx = Math.sin(b),
        dz = Math.cos(b);
      const rim = vertex(
        x + r * dx * w,
        0.024 + 0.011 * Math.sin(b * 4 + a),
        z + r * dz * w * 0.93,
        shade,
        0.98 - 0.22 * Math.sin(b),
        dx,
        dz,
        1,
      );
      if (j) indices.push(root, rim - 1, rim);
    }
  }
  function lotus(x: number, z: number, size: number, blush: boolean) {
    const heart = vertex(x, 0.13 * size, z, 0xffdb43, 1, 0, 0, 3);
    for (let i = 0; i < 8; i++) {
      const a = (tau * i) / 8;
      const dx = size * Math.cos(a),
        dz = size * Math.sin(a);
      const k = vertex(
        x + dx * 0.05,
        0.08 * size,
        z + dz * 0.05,
        0xff971e,
        1,
        Math.cos(a),
        Math.sin(a),
        3,
      );
      if (i) indices.push(heart, k - 1, k);
    }
    indices.push(heart, heart + 8, heart + 1);
    for (const count of [8, 5]) {
      const inner = count === 5;
      for (let i = 0; i < count; i++) {
        const a = (tau * i) / count + (inner ? 0.39 : 0);
        const dx = size * Math.cos(a),
          dz = size * Math.sin(a);
        const reach = inner ? 0.093 : 0.169;
        const h = inner ? 0.188 : 0.116;
        const width = inner ? 0.039 : 0.053;
        const petal = blush ? 0xffb7b0 : 0xfff9e7;
        const tilt = 0.016 * Math.sin(4 * a + size);
        function blade(
          t: number,
          y: number,
          w: number,
          hex: number,
          tint: number,
        ) {
          return vertex(
            x + dx * reach * t + dz * width * w,
            size * (y + t * tilt),
            z + dz * reach * t - dx * width * w,
            hex,
            tint,
            w,
            t,
            2,
          );
        }
        // The sides curl above a sunken rib and taper into a pale tip.
        const k = blade(0.04, 0.034, 0, 0xf49c33, 0.77);
        blade(0.48, h * 0.49, 0, blush ? 0xff867f : 0xffe5a9, 0.93);
        for (const side of [-1, 1]) {
          blade(0.39, h * 0.61, side, petal, 0.89 + 0.09 * side);
          blade(0.79, h * 0.83, 0.68 * side, petal, 1.03 + 0.11 * side);
        }
        blade(1, h, 0, 0xfffdf5, 1.08);
        indices.push(
          k,
          k + 2,
          k + 1,
          k + 1,
          k + 2,
          k + 3,
          k + 1,
          k + 3,
          k + 6,
          k,
          k + 1,
          k + 4,
          k + 1,
          k + 5,
          k + 4,
          k + 1,
          k + 6,
          k + 5,
        );
      }
    }
  }
  // Leave long stretches of open water, with the densest groups at
  // the near bank and the observatory. Smaller pads fill the gaps.
  const random = scatter(5416);
  const occupied: number[][] = [];
  const shades = [0x799f48, 0x59833b, 0x94a547, 0x428254, 0x7d9133];
  for (const [angle, radius, size, count] of [
    [0.29, 3.69, 0.238, 6],
    [0.68, 4.1, 0.204, 3],
    [1.64, 4.04, 0.217, 5],
    [2.26, 3.57, 0.176, 2],
    [3.21, 3.66, 0.256, 6],
    [3.52, 4.18, 0.186, 3],
    [4.43, 3.84, 0.211, 4],
    [5.92, 3.93, 0.244, 6],
  ]) {
    const x = radius * Math.sin(angle),
      z = radius * Math.cos(angle);
    pad(x, z, size, angle + 0.77, 0x7ca040, count > 2);
    occupied.push([x, z, size]);
    if (count > 2) lotus(x - 0.03, z + 0.012, 4.88 * size, count === 3);
    let placed = 0;
    for (let attempt = 0; attempt < 26 && placed < count; attempt++) {
      const b = random() * tau;
      const w = 0.105 + random() * 0.088;
      const reach = size + w + 0.012 + random() ** 2 * 0.33;
      const u = x + reach * Math.sin(b),
        v = z + reach * Math.cos(b);
      const r = Math.hypot(u, v);
      if (r - w < 3.09 || r + w > 4.51) continue;
      if (
        occupied.some(
          ([px, pz, pw]) => Math.hypot(u - px, v - pz) < pw + w + 0.008,
        )
      )
        continue;
      occupied.push([u, v, w]);
      pad(
        u,
        v,
        w,
        b + random() * 0.6,
        shades[Math.floor(random() * shades.length)],
        placed === 0 && count >= 4,
      );
      if (placed === 0 && count >= 4) lotus(u, v, 4.35 * w, true);
      placed++;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geo.setAttribute("petal", new T.Int8BufferAttribute(detail, 3));
  geo.setAttribute("albedo", new T.Uint8BufferAttribute(color, 3, true));
  geo.setIndex(indices);
  const paint = new T.ShaderMaterial({
    uniforms: { ...waves, phase, lighting },
    side: T.DoubleSide,
    vertexShader: gardenVertex,
    fragmentShader: gardenFragment,
  });
  paint.addEventListener("dispose", () => contact.texture.dispose());
  land.add(new T.Mesh(geo, paint));
  return { flowers: paint, shadow: contact.texture };
}
