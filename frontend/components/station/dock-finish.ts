import * as T from "three";
import { baySize as size, workshopSheet, workshopGlass } from "./dock-gallery";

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

// The metal tiles encode the square root of the linear albedo in RGB
// and lamp strength in A. Two pairs of cells are reserved for glazing.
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
  // The long white shoulder uses both cells at the top of the atlas.
  // Paired half-panels retain the vertical seams and shadowed vent fins.
  for (const half of [0, 1]) {
    const { rect, fill } = cell(half);
    const line = (x: number, y: number, w: number, h: number, c: number) =>
      rect(half ? size - x - w : x, y, w, h, c);
    fill(alloy);
    rect(0, 0, size, 10, ink);
    rect(0, 10, size, 1, 0x958b8000);
    rect(0, 43, size, 2, iron);
    rect(0, 46, size, 2, 0xddcdb800);
    line(0, 11, 1, 32, 0x827d7200);
    line(1, 11, 2, 32, 0xddd0bf00);
    line(3, 14, 1, 2, 0x59463100);
    line(3, 37, 1, 2, 0x59463100);
    line(7, 31, 5, 5, 0xbfa16e00);
    line(8, 32, 3, 3, iron);
    line(7, 31, 5, 1, gold);
    line(30, 11, 1, 32, 0xb7ada100);
    line(31, 11, 1, 32, 0xfffdf700);
    for (let i = 8; i < 27; i += 4) {
      line(i, 11, 2, 11, ink);
      line(i, 21, 2, 2, iron);
      line(i + 2, 11, 1, 11, 0xc4bfb500);
    }
    line(15, 3, 33, 5, 0x60514300);
    line(16, 4, 32, 3, light);
    line(3, 4, 7, 2, 0xf3a14761);
  }
  workshopSheet(bytes);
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
 ${workshopGlass}
`;

export const dockPaint = /* glsl */ `
   frame=1.;
   groove=0.;
   float part=fitting(u);
   float repeatU=part<=${trim.exhaust}. ? 8. : part==${trim.rim}. ? 16. : 1.;
   float bay=(u-part*${channel.width})*repeatU;
   if(part==${trim.cells}.||part==${trim.glass}.){
     glow=workshopWindow(vec2(bay,v),vec2(aa.x*8.,aa.y),n,view,ray,
                         part==${trim.cells}.,light,shell);
   }else{
     bool fascia=part<=${trim.belt}.;
     float id=fascia?0.:part;
     vec2 tile=vec2(mod(id,4.),floor(id*.25));
     // Stop at the last mip that still has six texels per tile.
     // Inset by half a texel at the coarser of the two sampled levels.
     float span=fascia?2.:1.;
     float lod=clamp(log2(max(aa.x*repeatU*span,aa.y)*(fascia?53.:80.)),0.,3.);
     float limit=.501*exp2(ceil(lod))/${size}.;
     float across=fract(bay);
     // The lintel widens by 9% at the upper edge. Undo the change of
     // slope at the diagonal to keep the flight marks straight.
     if(part==${trim.ivory}. && world.y<6.)
       across=(across+.09*max(0.,across+v-1.))/(1.+.09*v);
     vec2 st=clamp(vec2(across*span,v),vec2(limit),vec2(span,1.)-limit);
     vec4 metal=textureLod(dockSheet,.25*(tile+st),lod);
     shell=metal.rgb*metal.rgb;
     bool blue=part==${trim.throat}.||part==${trim.blade}.||part==${trim.hub}.;
     glow=(blue?vec3(.04,1.,1.86):vec3(1.81,.72,.17))*metal.a;
     if(part==${trim.belt}.){
       shell=mix(shell,vec3(.955,.132,.025),strip(v-.6,.047,aa.y));
     }else if(part==${trim.ivory}. && world.y>6.){
       shell*=vec3(.09,.14,.24);
     }else if(part==${trim.ivory}. && mod(floor(bay),2.)>.5){
       // The fascia is up to ten times wider than it is high. Filter
       // each stroke across its own slope instead of stretching a decal.
       float y=v-.545;
       float x=across-.5-.09*y;
       float pixel=aa.x*8.+aa.y*.09;
       float bars=strip(x,.016,pixel)+strip(x-.049,.016,pixel)+strip(x+.049,.016,pixel);
       shell=mix(shell,vec3(.985,.124,.016),min(1.,bars)*strip(y,.262,aa.y));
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
   }
`;
