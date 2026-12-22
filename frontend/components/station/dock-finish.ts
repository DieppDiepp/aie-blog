import * as T from "three";

// One packed finish, with a half-panel gap between adjacent fittings.
// Moving surfaces share a static atlas and the original instance stream.
export const channel = { id: 9, width: 1.5 } as const;
export const aperture = { y: 1.46, travel: 2.04 } as const;
export const trim = {
  ivory: 0,
  belt: 1,
  cells: 2,
  glass: 3,
  exhaust: 4,
  grate: 5,
  bulkhead: 6,
  rim: 7,
  gate: 8,
  guide: 9,
  blade: 10,
  hub: 11,
  brace: 12,
  throat: 13,
} as const;

const decode = /* glsl */ `
 float fitting(float u){
   return floor((u+.25)/${channel.width});
 }
`;

// journey loops every 48 units and pauses in reduced motion and photos.
// Six inspection cycles and eighteen turns close exactly at the wrap.
export const dockMotion = /* glsl */ `
 ${decode}
 void dockPose(inout vec3 point,inout vec3 axis,vec2 panel,float clockTime){
   if(panel.y<${channel.id * 2}. || panel.y>${channel.id * 2 + 1}.)return;
   float part=fitting(panel.x);
   if(part<${trim.gate}. || part>${trim.hub}.)return;
   if(part<=${trim.guide}.){
     float gate=cos(clockTime*.7853981634);
     float open=smoothstep(-.88,-.14,gate);
     point.z+=sign(point.z)*${aperture.travel}*open;
   }else{
     float angle=clockTime*2.35619449;
     vec2 pair=vec2(cos(angle),sin(angle));
     mat2 spin=mat2(pair,-pair.y,pair.x);
     vec2 pivot=vec2(${aperture.y},0.);
     point.yz=pivot+spin*(point.yz-pivot);
     axis.yz=spin*axis.yz;
   }
 }
`;

// Paint the finish once. Each 48 × 48 cell holds the square root of
// the linear albedo in RGB and lamp strength in A. Leave anti-aliasing
// to the mip chain instead of evaluating dozens of strips per fragment.
const size = 48;
export function dockSheet() {
  const width = 4 * size;
  const bytes = new Uint8Array(width * width * 4);
  const ink = 0x17233900,
    alloy = 0xfbf7ed00,
    iron = 0x4c5d6d00,
    gold = 0xc8975400;
  const orange = 0xf7662000,
    rust = 0xa73c1100,
    light = 0x8a5a22e0,
    cool = 0x16416fff;
  const glass = 0x07132000;
  function cell(part: number) {
    const x = (part % 4) * size,
      y = Math.floor(part / 4) * size;
    function paint(i: number, j: number, color: number) {
      const k = ((y + j) * width + x + i) * 4;
      bytes[k] = color >>> 24;
      bytes[k + 1] = color >>> 16;
      bytes[k + 2] = color >>> 8;
      bytes[k + 3] = color;
    }
    function rect(x: number, y: number, w: number, h: number, color: number) {
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) paint(i, j, color);
    }
    function pair(x: number, y: number, w: number, h: number, color: number) {
      rect(x, y, w, h, color);
      rect(size - x - w, y, w, h, color);
    }
    function fill(color: number) {
      rect(0, 0, size, size, color);
    }
    // Baked contact shadows fade out from the inside of each reveal.
    // Do not dim the lamps: A is emitted light, independent of albedo.
    function shade(
      left: number,
      bottom: number,
      w: number,
      h: number,
      radius: number,
    ) {
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const d = Math.min(i, w - 1 - i, j, h - 1 - j);
          if (d >= radius) continue;
          const factor = 1 - 0.43 * (1 - d / radius) ** 2;
          const k = ((y + bottom + j) * width + x + left + i) * 4;
          for (let c = 0; c < 3; c++)
            bytes[k + c] = Math.round(bytes[k + c] * factor);
        }
      }
    }
    return { paint, rect, pair, fill, shade };
  }
  // The cap uses a spare cell, with the same vents as the white belt.
  for (const kind of [trim.ivory, trim.belt, 15]) {
    const { fill, rect, pair } = cell(kind);
    fill(kind === 15 ? iron : alloy);
    rect(0, 0, 48, 11, ink);
    rect(0, 43, 48, 2, iron);
    pair(3, 31, 2, 8, gold);
    pair(17, 11, 1, 32, 0xc2bca900);
    for (let i = 4; i < 14; i += 2) pair(i, 11, 1, 12, ink);
    rect(9, 5, 30, 3, light);
    if (kind === trim.belt) rect(0, 27, 48, 4, orange);
  }
  for (const kind of [trim.glass, trim.cells]) {
    const { fill, rect, pair, shade } = cell(kind);
    fill(ink);
    pair(0, 3, 3, 42, alloy);
    rect(4, 4, 40, 39, glass);
    if (kind === trim.cells) {
      pair(4, 4, 7, 39, orange);
      pair(5, 11, 4, 26, rust);
      for (let y = 11; y < 37; y += 5) {
        pair(5, y, 4, 1, ink);
        pair(5, y - 1, 4, 1, 0xdd632300);
      }
      pair(4, 5, 1, 37, 0xff985200);
      pair(5, 8, 4, 1, iron);
      pair(5, 38, 4, 1, iron);
    }
    shade(3, 3, 42, 42, 7);
    pair(0, 6, 3, 2, gold);
    pair(0, 38, 3, 2, gold);
    rect(9, 43, 30, 2, light);
    for (let i = 13; i < 36; i += 5) rect(i, 7, 2, 4, 0x85401b52);
  }
  {
    const { rect, fill } = cell(trim.exhaust);
    fill(ink);
    rect(0, 24, 48, 16, orange);
    for (let i = 2; i < 48; i += 12) rect(i, 7, 8, 14, light);
    rect(0, 43, 48, 3, light);
  }
  {
    const { rect, fill } = cell(trim.grate);
    fill(ink);
    for (let i = 0; i < 48; i += 3) rect(i, 0, 1, 48, iron);
    for (let j = 0; j < 48; j += 12) rect(0, j, 48, 1, iron);
  }
  {
    const { fill, rect, pair, shade } = cell(trim.bulkhead);
    fill(ink);
    for (let j = 1; j < 48; j += 4) rect(0, j, 48, 2, 0x33435500);
    pair(9, 0, 1, 48, light);
    shade(0, 0, 48, 48, 12);
  }
  {
    const { fill, rect, pair } = cell(trim.rim);
    fill(iron);
    rect(0, 28, 48, 14, alloy);
    pair(0, 0, 3, 48, ink);
    pair(0, 29, 3, 11, light);
    rect(0, 45, 48, 3, light);
  }
  {
    const { fill, pair, rect, paint, shade } = cell(trim.gate);
    fill(orange);
    pair(2, 0, 2, 48, ink);
    for (let y = 5; y < 47; y += 7) pair(5, y, 1, 2, ink);
    for (const y of [0, 44]) {
      rect(0, y, 48, 4, ink);
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 48; i++) if ((i + j) % 6 < 3) paint(i, j + y, gold);
    }
    for (const y of [6, 38]) {
      rect(13, y, 22, 4, ink);
      for (let i = 15; i < 35; i += 4) rect(i, y, 2, 4, light);
    }
    for (let j = 0; j < 48; j++) {
      const d = Math.abs(j - 23.5);
      if (d > 11) continue;
      const x = 10 + Math.max(0, Math.floor(d) - 6);
      if (d > 10) rect(x, j, 48 - 2 * x, 1, rust);
      else {
        pair(x, j, 1, 1, rust);
        pair(x + 1, j, 1, 1, 0xff9d4a00);
      }
    }
    rect(20, 32, 8, 2, ink);
    rect(20, 31, 8, 1, gold);
    pair(4, 9, 1, 30, 0xffae6900);
    shade(0, 0, 48, 48, 8);
    shade(12, 14, 24, 20, 4);
  }
  {
    const { fill, rect } = cell(trim.guide);
    fill(ink);
    for (let i = 0; i < 48; i += 6) rect(0, i, 48, 1, iron);
    rect(22, 0, 4, 48, light);
  }
  {
    const { rect } = cell(trim.blade);
    for (let j = 0; j < 48; j++) rect(0, j, 48, 1, 0x24364700 + j * 0x01010100);
    rect(0, 3, 48, 4, alloy);
    rect(38, 0, 3, 48, cool);
  }
  {
    const { paint } = cell(trim.hub);
    for (let j = 0; j < 48; j++)
      for (let i = 0; i < 48; i++) {
        const r = Math.sqrt((i - 23.5) ** 2 + (j - 23.5) ** 2);
        paint(
          i,
          j,
          r < 8 ? cool : r < 13 ? ink : r < 15 ? iron : r < 17 ? alloy : orange,
        );
      }
  }
  {
    const { fill, rect } = cell(trim.brace);
    fill(ink);
    rect(20, 0, 8, 48, alloy);
    for (const y of [0, 42]) {
      rect(0, y, 48, 6, orange);
      rect(0, y ? 42 : 5, 48, 1, light);
    }
    rect(0, 16, 48, 3, orange);
  }
  const throat = cell(trim.throat);
  throat.fill(ink);
  throat.rect(0, 5, 48, 3, cool);
  const sheet = new T.DataTexture(bytes, width, width);
  sheet.magFilter = T.LinearFilter;
  sheet.minFilter = T.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.needsUpdate = true;
  return sheet;
}

export const dockTools = /* glsl */ `
 ${decode}
 uniform sampler2D dockSheet;
`;

export const dockPaint = /* glsl */ `
   frame=1.;
   groove=0.;
   float part=fitting(u);
   float repeatU=part<=${trim.exhaust}. ? 8. : part==${trim.rim}. ? 16. : 1.;
   float bay=(u-part*${channel.width})*repeatU;
   float id=part;
   if(part==${trim.ivory}. && world.y>6.)id=15.;
   vec2 tile=vec2(mod(id,4.),floor(id*.25));
   // Stop at the last mip that still has six texels per tile.
   // Inset by half a texel at the coarser of the two sampled levels.
   float lod=clamp(log2(max(aa.x*repeatU,aa.y)*80.),0.,3.);
   float limit=.501*exp2(ceil(lod))/${size}.;
   vec2 st=clamp(vec2(fract(bay),v),limit,1.-limit);
   vec4 metal=textureLod(dockSheet,.25*(tile+st),lod);
   shell=metal.rgb*metal.rgb;
   bool blue=part==${trim.throat}.||part==${trim.blade}.||part==${trim.hub}.;
   glow=(blue?vec3(.04,1.,1.86):vec3(1.81,.72,.17))*metal.a;
   if(part==${trim.cells}.||part==${trim.glass}.){
     // Keep the reflective opening fixed as shaded metal changes mip.
     float halfWidth=part==${trim.cells}. ? 13. : 20.;
     float pane=strip(fract(bay)-.5,halfWidth/${size}.,aa.x*8.);
     pane*=strip(v-23.5/${size}.,19.5/${size}.,aa.y);
     glow+=gallery(vec2(bay,1.-v),vec2(aa.x*8.,aa.y),n,view,ray)*vec3(.47,.71,.74)*pane;
   }else if(id==${trim.ivory}. && mod(floor(bay),2.)>.5){
     // The fascia is up to ten times wider than it is high. Filter
     // each stroke across its own slope instead of stretching a decal.
     float y=v-.545;
     float x=fract(bay)-.5-.079*y;
     float pixel=aa.x*8.+aa.y*.079;
     float bars=strip(x,.016,pixel)+strip(x-.049,.016,pixel)+strip(x+.049,.016,pixel);
     shell=mix(shell,vec3(.953,.114,.012),min(1.,bars)*strip(y,.257,aa.y));
   }else if(part==${trim.gate}.){
     // Apply the seal in panel space so it rides the sliding leaves.
     float distanceToSeal=abs(bay-.5)+1.41*abs(v-.476)-.186;
     float pixel=aa.x+1.41*aa.y;
     float rim=strip(distanceToSeal,.021,pixel);
     float lip=strip(distanceToSeal+.036,.008,pixel);
     shell=mix(shell*(.74+.32*v),vec3(.99,.913,.765),rim);
     shell*=1.-.49*lip;
   }else if(part==${trim.bulkhead}.){
     float r=length(world.yz-vec2(${aperture.y},0.));
     float width=aa.x*8.+aa.y*2.76;
     glow+=vec3(.04,.86,1.79)*(.12*strip(r,1.,width)+strip(r-.91,.054,width));
   }
`;
